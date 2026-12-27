// A pair of rails with one bend (P1-256 and P1-14, NEP-18 rules 3a and 3c): the route, the packets on it, the badges
// and the camera. crates/sdc has the same route, and its test reads the same table.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { labels } from '../../src/accents/labels.ts';
import { accents } from '../../src/anim/accents.ts';
import { nodesArea, plan, shows, type Area, type Frame as Window } from '../../src/camera/plan.ts';
import { makeContext } from '../../src/render/svg/context.ts';
import {
  along,
  ease,
  nodeBox,
  route,
  type Box,
  type Point,
} from '../../src/render/svg/edge-router.ts';
import { motionKeyframes, stageTree } from '../../src/render/svg/motion.ts';
import { packetBoxes, stackResting } from '../../src/render/svg/packet.ts';
import { restingPackets } from '../../src/render/svg/rest.ts';
import { edgeBadgeSpots } from '../../src/render/svg/scene.ts';
import type { Player } from '../../src/player/player.ts';
import type { EdgeSpec, NodeSpec } from '../../src/scene/types.ts';
import type { MotionMode } from '../../src/scheduler/motion.ts';
import { buildTimeline, type Timeline } from '../../src/scheduler/timeline.ts';
import type { Lesson } from '../../src/types/index.ts';
import { example, lesson } from '../helpers.ts';
import { frameAt, transitionAt } from './cases.ts';

type Place = readonly [x: number, y: number, rows?: number];
interface Row {
  readonly name: string;
  readonly from: Place;
  readonly to: Place;
  readonly shift: EdgeSpec['shift'];
  readonly busy?: boolean;
  readonly points: readonly [number, number][];
}
const TABLE = JSON.parse(
  readFileSync(new URL('../../../../crates/sdc/tests/routes.json', import.meta.url), 'utf8'),
) as Row[];

const node = ([x, y, rows]: Place): NodeSpec =>
  ({ id: 'n', x, y, kind: rows === undefined ? 'node' : 'store', rows: rows ?? 0 }) as NodeSpec;

void test('each route of the table that sdc checks has the same points (NEP-18)', () => {
  assert.ok(TABLE.some((r) => r.points.length === 3));
  for (const row of TABLE) {
    const r = route(node(row.from), node(row.to), row.shift, row.busy);
    assert.deepEqual(
      r.points.map((p) => [p.x, p.y]),
      row.points,
      row.name,
    );
    const [a, b] = r.points as [Point, Point];
    const bend = r.points.length === 3 ? Math.abs(b.x - a.x) + Math.abs(b.y - a.y) : 0;
    assert.equal(r.bend, bend, row.name);
  }
});

/** The upper node, the lower one, and whether another pair is on the top of the lower one. */
type Layout = readonly [upper: Place, lower: Place, busy?: boolean];
/** Wide, tall, and each way. */
const LAYOUTS: readonly Layout[] = [
  [
    [200, 184],
    [816, 368, 2],
  ],
  [
    [816, 184],
    [200, 368, 2],
  ],
  [
    [200, 64],
    [460, 600],
  ],
  [
    [816, 64],
    [556, 600],
  ],
];

/** Rule 3c: into the right side of the lower node, and into its left side. */
const SIDES: readonly Layout[] = [
  [[784, 64], [200, 264], true],
  [[200, 64], [784, 264], true],
];
const WIDE = [...LAYOUTS.slice(0, 2), ...SIDES];

const near = (p: Point, points: readonly Point[]): number =>
  Math.min(
    ...points.slice(1).map((b, i) => {
      const a = points[i] as Point;
      const x = Math.max(Math.min(a.x, b.x), Math.min(p.x, Math.max(a.x, b.x)));
      const y = Math.max(Math.min(a.y, b.y), Math.min(p.y, Math.max(a.y, b.y)));
      return Math.hypot(p.x - x, p.y - y);
    }),
  );

void test('the two directions of a bent pair are 16 px apart at every place', () => {
  for (const [upper, lower, busy] of [...LAYOUTS, ...SIDES])
    for (const shift of [-1, 1] as const) {
      const there = route(node(upper), node(lower), shift, busy);
      const back = route(node(lower), node(upper), shift === 1 ? -1 : 1, busy);
      assert.equal(there.points.length, 3);
      for (let s = 0; s <= there.length; s += 4)
        assert.ok(near(along(there.points, s).p, back.points) >= 16);
    }
});

/** B1's example run, with the pair of the app and the API between `upper` and `lower`. */
function bent([upper, lower, busy]: Layout, motion: MotionMode): Timeline {
  const base = lesson('b1-lesson.json');
  const at: Record<string, Place> = { client: upper, api: lower };
  // The other pair of rule 3c: a node in line above the lower one.
  if (busy) at['ledger'] = [lower[0], 64];
  const actors = base.scene.actors.map((a) => ({
    ...a,
    x: at[a.id]?.[0] ?? a.x,
    y: at[a.id]?.[1] ?? a.y,
  }));
  const pair = [
    { id: 'other-to-api', from: 'ledger', to: 'api', style: 'sync' },
    { id: 'api-to-other', from: 'api', to: 'ledger', style: 'sync' },
  ];
  const edges = [...(base.scene.edges ?? []), ...(busy ? pair : [])];
  const l = { ...base, scene: { ...base.scene, actors, edges } } as unknown as Lesson;
  return buildTimeline({ trace: example('idempotent-retry.json'), lesson: l, motion });
}

const matrix = (text: unknown): Point => {
  const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(String(text));
  return { x: Number(m?.[1]), y: Number(m?.[2]) };
};

void test('a packet stays on its rail, and has a frame at the bend (NEP-27)', () => {
  let turns = 0;
  for (const layout of [...LAYOUTS, ...SIDES]) {
    const t = bent(layout, 'full');
    t.steps.forEach((step, i) => {
      const tr = transitionAt(t, i);
      const ctx = makeContext(t.spec, tr.after, 'full', step, 'ls-', 0.72);
      const { segments } = stageTree(tr, { scale: 0.72 });
      for (const a of motionKeyframes(tr, { scale: 0.72 }, segments)) {
        const msg = tr.after.messages.get(a.id.split(/[:#]/)[1] ?? '');
        const r = ctx.routes.get(msg?.edge ?? '');
        const path = a.keyframes.filter((k) => k.transform).map((k) => matrix(k.transform));
        if (!r?.bend || path.length === 0) continue;
        path.slice(1).forEach((b, n) => {
          const from = path[n] as Point;
          const middle = { x: (from.x + b.x) / 2, y: (from.y + b.y) / 2 };
          assert.ok(near(middle, r.points) < 0.02, `${a.id} cuts the corner`);
        });
        const corner = r.points[1] as Point;
        if (path.some((p) => Math.hypot(p.x - corner.x, p.y - corner.y) < 0.02)) turns += 1;
      }
    });
  }
  assert.ok(turns >= 8);
});

const overlap = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width - 0.01 &&
  b.x < a.x + a.width - 0.01 &&
  a.y < b.y + b.height - 0.01 &&
  b.y < a.y + a.height - 0.01;

void test('a packet at rest at the end of a bent rail covers no node, and its tags neither (A11Y-33)', () => {
  let seen = 0;
  for (const layout of WIDE) {
    const t = bent(layout, 'reduce');
    for (const scale of [0.72, 1])
      t.steps.forEach((step, i) => {
        const { state } = frameAt(t, i + 1);
        const ctx = makeContext(t.spec, state, 'reduce', step, 'ls-', scale);
        const fixed = [...state.packets.values()];
        for (const p of stackResting(ctx, restingPackets(state, step, 'reduce'), fixed)) {
          const ends = t.spec.edges.find((e) => e.id === p.edge);
          if (!ctx.routes.get(p.edge)?.bend) continue;
          for (const n of t.spec.nodes.filter((o) => o.id === ends?.from || o.id === ends?.to))
            for (const b of packetBoxes(ctx, p))
              assert.ok(!overlap(b, nodeBox(n)), `${p.id} covers ${n.id}`);
          seen += 1;
        }
      });
  }
  assert.ok(seen > 0);
});

void test('packets in a row at the middle of a bent rail keep their tags apart (MOT-15)', () => {
  let seen = 0;
  // The middle of these two is on the side part, where a row of tags lies along the rail.
  for (const layout of WIDE) {
    const t = bent(layout, 'reduce');
    t.steps.forEach((step, i) => {
      const { state } = frameAt(t, i + 1);
      const ctx = makeContext(t.spec, state, 'reduce', step, 'ls-', 0.72);
      for (const p of restingPackets(state, step, 'reduce')) {
        const r = ctx.routes.get(p.edge);
        if (!r?.bend || p.key === null) continue;
        assert.ok(r.midDir.x);
        const at = (slot: number): Box[] =>
          packetBoxes(ctx, { ...p, amount: null, place: 'mid', slot });
        const [a, b] = [at(0), at(1)];
        assert.ok(a.length > 1 && !a.some((m) => b.some((n) => overlap(m, n))), p.id);
        seen += 1;
      }
    });
  }
  assert.ok(seen > 0);
});

before(() => {
  accents.labels = labels;
});
after(() => {
  delete accents.labels;
});

void test('a latency badge is on the outer side of its rail, off the other one (NEP-34)', () => {
  let seen = 0;
  for (const layout of [...LAYOUTS, ...SIDES]) {
    const t = bent(layout, 'full');
    t.steps.forEach((step, i) => {
      const ctx = makeContext(t.spec, frameAt(t, i + 1).state, 'full', step, 'ls-', 1);
      for (const [id, spot] of edgeBadgeSpots(ctx, [], new Map())) {
        const own = ctx.routes.get(id);
        const other = t.spec.edges.find((e) => e.id !== id && ctx.routes.get(e.id)?.bend);
        const r = ctx.routes.get(other?.id ?? '');
        if (!own?.bend || !r) continue;
        const half = (own.midDir.y ? spot.width : spot.height) / 2;
        assert.ok(near(spot, own.points) >= half);
        assert.ok(near(spot, r.points) > near(spot, own.points), 'the outer side');
        seen += 1;
      }
    });
  }
  assert.ok(seen >= 4);
});

void test('a window follows a packet around the bend (CAM-14)', () => {
  const f: Window = { size: [375 / 0.72, (375 * 17) / 20 / 0.72], world: [1200, 675], scale: 0.72 };
  for (const layout of WIDE) {
    const t = bent(layout, 'full');
    const stub = { stepCount: t.steps.length, timelineAt: () => t } as unknown as Player;
    let from: Area = [
      [0, f.size[0]],
      [0, f.size[1]],
    ];
    let seen = 0;
    plan(stub, f).forEach(({ moves, to }, i) => {
      const step = t.steps[i];
      const state = t.frames[i + 1];
      const travels = (step?.intents ?? []).filter((n) => n.kind === 'travel');
      const [only] = travels;
      const edge = state?.messages.get(only?.target.split(/[:#]/)[1] ?? '')?.edge ?? '';
      const r = state && makeContext(t.spec, state, 'full', null, '', 0.72).routes.get(edge);
      // A step with one message, from a window that has its source.
      const source = t.spec.nodes.filter(
        (n) => n.id === t.spec.edges.find((e) => e.id === edge)?.from,
      );
      if (
        travels.length === 1 &&
        only?.to === 'to' &&
        r?.bend &&
        shows(f, from, nodesArea(source))
      ) {
        for (let u = 0; u <= 1; u += 1 / 64) {
          let view = from;
          for (const m of moves) {
            const part = (only.start + u * only.duration - m.start) / (m.end - m.start || 1);
            if (part <= 0) break;
            const e = ease('travel', Math.min(part, 1));
            const mix = (k: 0 | 1, j: 0 | 1) => view[k][j] + (m.view[k][j] - view[k][j]) * e;
            view = [
              [mix(0, 0), mix(0, 1)],
              [mix(1, 0), mix(1, 1)],
            ];
          }
          const { p } = along(r.points, r.length * ease(only.easing, u));
          assert.ok(
            p.x > view[0][0] + 28 && p.x < view[0][1] - 28,
            `across, step ${String(i + 1)}`,
          );
          assert.ok(p.y > view[1][0] + 11 && p.y < view[1][1] - 11, `down, step ${String(i + 1)}`);
        }
        seen += 1;
      }
      from = to;
    });
    assert.ok(seen > 0);
  }
});
