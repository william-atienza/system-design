// Reduced-motion stills of the B1 scene (#157 items 1 and 3 to 6). The B1 runs are the
// committed golden traces of lessons/b1-idempotency-keys, drawn on the B1 scene of
// docs/design/scenes/b1-idempotency-keys.md (its 56 px app-to-gateway and gateway-to-app pair),
// each with the steps its part plays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sceneTree } from '../../src/render/svg/scene.ts';
import { stageTree } from '../../src/render/svg/motion.ts';
import { restingPackets } from '../../src/render/svg/rest.ts';
import { orderBadges, edgeBadgeSpots } from '../../src/render/svg/scene.ts';
import { makeContext } from '../../src/render/svg/context.ts';
import { packetBoxes, stackResting } from '../../src/render/svg/packet.ts';
import { tableColumns } from '../../src/render/svg/store-table.ts';
import { keyTagWidth } from '../../src/glyphs/key-tag.ts';
import { stampWidth } from '../../src/glyphs/stamps.ts';
import {
  ARROWHEAD_LENGTH,
  EDGE_BADGE_SIZE,
  PACKET_HEIGHT,
  STAMP_SIZE,
  TAG_GAP,
} from '../../src/render/svg/constants.ts';
import { attr, walk, type VNode } from '../../src/render/svg/vtree.ts';
import { PACKETS_VISIBLE_MAX, type MotionMode } from '../../src/scheduler/motion.ts';
import { buildTimeline, type Timeline, type TimelineStep } from '../../src/scheduler/timeline.ts';
import { nodeBox, type Box } from '../../src/render/svg/edge-router.ts';
import type { Lesson, Trace } from '../../src/types/index.ts';
import { lesson } from '../helpers.ts';
import { faulted, frameAt, transitionAt } from './cases.ts';

/** Design's ruling on #180: the distance past which a free slot is replaced, in scene px. */
const ATTACH_DISTANCE = 24;
const SCALES = [0.72, 0.8, 0.86, 1];
const golden = new URL('../../../../lessons/b1-idempotency-keys/golden/', import.meta.url);

function b1Trace(scenario: string): Trace {
  return JSON.parse(readFileSync(new URL(`${scenario}.snap.json`, golden), 'utf8')) as Trace;
}

/** The B1 scene (scene spec, Actors and Edges). */
const SCENE = {
  actors: [
    { id: 'app', name: 'Mobile app', icon: 'mobile-app', zone: 'customer', x: 168, y: 64 },
    { id: 'gateway', name: 'API gateway', icon: 'api-gateway', zone: 'services', x: 168, y: 184 },
    {
      id: 'payments',
      name: 'Payments service',
      icon: 'payments-service',
      zone: 'services',
      x: 648,
      y: 184,
    },
    { id: 'ledger', name: 'Payment records', icon: 'database', zone: 'data', x: 200, y: 336 },
    { id: 'keys', name: 'Idempotency keys', icon: 'database', zone: 'data', x: 1000, y: 336 },
    {
      id: 'core-banking',
      name: 'Core banking ledger',
      icon: 'core-banking',
      zone: 'external',
      x: 648,
      y: 552,
    },
  ],
  edges: [
    ['app-to-gateway', 'app', 'gateway'],
    ['gateway-to-app', 'gateway', 'app'],
    ['gateway-to-payments', 'gateway', 'payments'],
    ['payments-to-gateway', 'payments', 'gateway'],
    ['payments-to-core', 'payments', 'core-banking'],
    ['core-to-payments', 'core-banking', 'payments'],
  ].map(([id, from, to]) => ({ id, from, to, style: 'sync' })),
};

/** Each B1 run with the steps its part plays (lesson.toml, `[[steps]]`). */
const RUNS: Record<string, [string, string, string][]> = {
  'naive-happy': [
    ['one-tap', 'naive', 'forwarded'],
    ['good-day', 'naive', 'charged'],
  ],
  'naive-reply-lost': [
    ['reply-lost', 'break', 'app-timeout'],
    ['charged-twice', 'break', 'app-retry'],
  ],
  'keyed-reply-lost': [
    ['key-sent', 'fix', 'start'],
    ['key-inserted', 'fix', 'key-inserted'],
    ['reply-stored', 'fix', 'debit-sent'],
    ['replayed', 'fix', 'app-retry'],
  ],
  'unique-reference-reply-lost': [['alt-unique-reference', 'alternatives', 'app-retry']],
};

function b1(scenario: string, motion: MotionMode = 'reduce'): Timeline {
  const base = lesson('b1-lesson.json');
  const l = {
    ...base,
    scene: SCENE,
    invariants: [{ id: 'charged-once', label: 'Customer charged exactly once' }],
    steps: (RUNS[scenario] ?? []).map(([id, part, marker]) => ({
      id,
      part,
      card: 'mechanism',
      marker,
    })),
  } as unknown as Lesson;
  return buildTimeline({ trace: b1Trace(scenario), lesson: l, motion });
}

/** The position after the step `id` of a run. */
function after(scenario: string, id: string): number {
  return (RUNS[scenario] ?? []).findIndex(([s]) => s === id) + 1;
}

function all(tree: VNode, test: (n: VNode) => boolean): VNode[] {
  const out: VNode[] = [];
  walk(tree, (n) => {
    if (test(n)) out.push(n);
  });
  return out;
}

const classOf = (n: VNode) => (attr(n, 'class') ?? '').split(' ');
const byId = (tree: VNode, id: string) => all(tree, (n) => attr(n, 'data-id') === id)[0];

function translate(n: VNode | undefined): [number, number] {
  const m = /translate\(([-\d.]+) ([-\d.]+)\)/.exec((n && attr(n, 'transform')) ?? '');
  return [Number(m?.[1] ?? NaN), Number(m?.[2] ?? NaN)];
}

function texts(n: VNode | undefined): string {
  const out: string[] = [];
  if (n)
    walk(n, (c) => {
      if (typeof c.text === 'string' && c.text.trim() !== '') out.push(c.text.trim());
    });
  return out.join(' ');
}

/** The packets drawn, by scene id; a stage's failed twins are left out. */
function packets(tree: VNode): string[] {
  return all(tree, (n) => classOf(n).includes('ls-packet'))
    .map((n) => attr(n, 'data-id') ?? '')
    .filter((id) => id.startsWith('packet:'))
    .map((id) => id.slice('packet:'.length));
}

function overlaps(a: Box, b: Box): boolean {
  const e = 0.01;
  return (
    a.x < b.x + b.width - e &&
    b.x < a.x + a.width - e &&
    a.y < b.y + b.height - e &&
    b.y < a.y + a.height - e
  );
}

void test('item 5: each packet of the step rests at its to end with its amount and key tags', () => {
  const timeline = b1('keyed-reply-lost');
  for (const scale of SCALES) {
    const tree = sceneTree(frameAt(timeline, after('keyed-reply-lost', 'key-sent')), { scale });
    assert.deepEqual(packets(tree), ['m1', 'm2']);
    // m1 ends at the API gateway's top port, m2 at the payments service's left port; each rests
    // short of its port (A11Y-33): the arrowhead, a gap and the packet's own half height for m1,
    // and the whole of the packet and its tags for m2.
    const k = Math.round((1 / scale) * 1000) / 1000;
    assert.deepEqual(translate(byId(tree, 'packet:m1')), [
      160,
      Math.round((152 - (ARROWHEAD_LENGTH + TAG_GAP + PACKET_HEIGHT / 2) * k) * 100) / 100,
    ]);
    const m2 = translate(byId(tree, 'packet:m2'));
    assert.equal(m2[1], 176);
    assert.ok(
      m2[0] < 512 - (ARROWHEAD_LENGTH + TAG_GAP) * k,
      `m2 rests short of the arrowhead at ${String(scale)}`,
    );
    for (const id of ['packet:m1', 'packet:m2']) {
      const text = texts(byId(tree, id));
      assert.match(text, /120\.00 EUR/, `${id} amount tag at ${String(scale)}`);
      assert.match(text, /k:1578/, `${id} key tag at ${String(scale)}`);
    }
  }
});

void test('item 5: at most four packets rest (NEP-32), the last four messages keep theirs', () => {
  const timeline = b1('naive-reply-lost');
  const tree = sceneTree(frameAt(timeline, after('naive-reply-lost', 'reply-lost')), {});
  // Six messages: the dropped m6 stays at the midpoint, m3 to m5 rest at their to ends.
  assert.deepEqual(packets(tree).sort(), ['m3', 'm4', 'm5', 'm6']);
  assert.deepEqual(translate(byId(tree, 'packet:m6')), [176, 124]);
  assert.ok(classOf(byId(tree, 'packet:m6') ?? tree).includes('ls-packet--failed'));
  for (const [run, positions] of Object.entries(RUNS)) {
    const t = b1(run);
    for (let p = 1; p <= positions.length; p++)
      assert.ok(
        packets(sceneTree(frameAt(t, p), {})).length <= PACKETS_VISIBLE_MAX,
        `${run} ${String(p)}`,
      );
  }
});

void test('item 3: a resend keeps its rest with stamp 2, on its lit route', () => {
  for (const [run, step] of [
    ['naive-reply-lost', 'charged-twice'],
    ['keyed-reply-lost', 'replayed'],
  ] as const) {
    const tree = sceneTree(frameAt(b1(run), after(run, step)), {});
    const resend = byId(tree, 'packet:m7');
    assert.ok(resend, `${step}: the resend rests`);
    assert.deepEqual(translate(resend), [
      160,
      152 - ARROWHEAD_LENGTH - TAG_GAP - PACKET_HEIGHT / 2,
    ]);
    const stamp = all(resend, (n) => classOf(n).includes('ls-stamp'))[0];
    assert.equal(texts(stamp), '2', `${step}: attempt stamp`);
    assert.ok(packets(tree).length <= PACKETS_VISIBLE_MAX);
    const edge = byId(tree, 'edge:app-to-gateway');
    assert.ok(classOf(edge ?? tree).includes('ls-role--in-flight'), `${step}: route lit`);
  }
  // charged-twice has six messages: the resend first, then the last three.
  const tree = sceneTree(frameAt(b1('naive-reply-lost'), 2), {});
  assert.deepEqual(packets(tree), ['m7', 'm10', 'm11', 'm12']);
});

void test('item 3: a ghost route is lit with the ghost cue and its ghost packet rests at the to end', () => {
  const f = faulted();
  const events = [
    ...f.trace.events,
    {
      seq: f.trace.events.length,
      t: 600,
      kind: 'receive',
      actor: 'api',
      edge: 'client-to-api',
      payload: { msg: 'm5' },
    },
  ];
  const trace = { ...f.trace, events } as unknown as Trace;
  const timeline = buildTimeline({ trace, lesson: f.lesson, motion: 'reduce' });
  const last = timeline.steps.length;
  const tree = sceneTree(frameAt(timeline, last), {});
  const edge = byId(tree, 'edge:client-to-api');
  assert.ok(edge);
  assert.ok(classOf(edge).includes('ls-edge--ghost'), 'ghost cue on the route');
  assert.equal(all(edge, (n) => classOf(n).includes('ls-edge__chevrons')).length, 1);
  // The line keeps its channel's style (PAL-16): the class names the style, not the ghost.
  assert.ok(classOf(edge).includes('ls-edge--sync'));
  const ghost = byId(tree, 'packet:m5');
  assert.ok(ghost && classOf(ghost).includes('ls-packet--ghost'));
  const ctx = makeContext(timeline.spec, frameAt(timeline, last).state, 'reduce', null, 'ls-', 1);
  const r = ctx.routes.get('client-to-api');
  // A11Y-33: it rests short of the route's end, clear of the arrowhead and a gap.
  const end = r?.points.at(-1);
  const [gx, gy] = translate(ghost);
  assert.ok(
    Math.hypot(gx - (end?.x ?? NaN), gy - (end?.y ?? NaN)) >= ARROWHEAD_LENGTH + TAG_GAP,
    'the ghost rests clear of the node',
  );
  // In full motion the route is lit until the next step begins too (NEP-22), and nothing rests.
  const full = buildTimeline({ trace, lesson: f.lesson, motion: 'full' });
  const fullTree = sceneTree(frameAt(full, last), {});
  assert.ok(classOf(byId(fullTree, 'edge:client-to-api') ?? fullTree).includes('ls-edge--ghost'));
  assert.equal(byId(fullTree, 'packet:m5'), undefined);
});

void test('item 4: each order badge sits at its own route from end on the 56 px pair', () => {
  for (const [run, positions] of Object.entries(RUNS)) {
    const timeline = b1(run);
    for (let p = 1; p <= positions.length; p++) {
      for (const scale of SCALES) {
        const tree = sceneTree(frameAt(timeline, p), { scale });
        const step = timeline.steps[p - 1];
        for (const i of step?.intents ?? []) {
          if (i.kind !== 'appear' || i.order === undefined) continue;
          const msg = i.target.slice('packet:'.length);
          const edge = timeline.frames[p]?.messages.get(msg)?.edge;
          const at = translate(byId(tree, `order:${i.target}`));
          const where = `${run} step ${String(p)} ${msg} at ${String(scale)}`;
          const half = STAMP_SIZE / scale / 2;
          if (edge === 'app-to-gateway') {
            // Down from the app (x 160, y 96): left of its line, away from x 176. Round 3: or on
            // the tag row of its own packet when the free slot sat level with the reply's row
            // (B1 steps 5 and 9, "1 PAID" read as one badge), then before its stamp.
            const o = orders(timeline, p, scale);
            const own = o.shown.find((q) => q.id === msg);
            const row = own ? packetBoxes(o.ctx, own)[0] : undefined;
            const onRow = row !== undefined && Math.abs(at[1] - (row.y + row.height / 2)) < 0.01;
            // A11Y-3: a badge on its own row may be at either end of it.
            if (!onRow) {
              assert.ok(at[0] + half <= 160, `${where}: ${String(at)} left of its line`);
              assert.ok(at[1] <= 130, `${where}: at the from end, in the from half`);
            }
          }
          if (edge === 'gateway-to-app') {
            // Up from the gateway (x 176, y 152): right of its line, away from x 160.
            assert.ok(at[0] - half >= 176, `${where}: ${String(at)} right of its line`);
            // Except on the tag row of its own packet (attached, below): its dropped packet at the
            // midpoint, or its resting packet when the request's row crowds the slots (A11Y-33).
            const o = orders(timeline, p, scale);
            const own = o.shown.find((q) => q.id === msg);
            const row = own ? packetBoxes(o.ctx, own)[0] : undefined;
            const onRow = row !== undefined && Math.abs(at[1] - (row.y + row.height / 2)) < 0.01;
            if (!onRow)
              assert.ok(at[1] >= 110, `${where}: ${String(at)} at the from end, past the midpoint`);
          }
        }
      }
    }
  }
});

/** The order badges of a frame as sceneTree draws them, with and without the step's packets. */
function orders(timeline: Timeline, position: number, scale: number) {
  const frame = frameAt(timeline, position);
  const ctx = makeContext(frame.spec, frame.state, 'reduce', frame.step, 'ls-', scale);
  const shown = [
    ...frame.state.packets.values(),
    ...stackResting(ctx, restingPackets(frame.state, frame.step, 'reduce'), [
      ...frame.state.packets.values(),
    ]),
  ];
  const boxes = shown.flatMap((p) => packetBoxes(ctx, p));
  const travelling = new Map(shown.filter((p) => !p.ghost).map((p) => [p.edge, p.role] as const));
  const size = EDGE_BADGE_SIZE * ctx.sprite;
  const obstacles = [
    ...boxes,
    ...[...edgeBadgeSpots(ctx, boxes, travelling).values()].map((p) => ({
      x: p.x - size / 2,
      y: p.y - size / 2,
      width: size,
      height: size,
    })),
  ];
  const place = (list: readonly VNode[]) =>
    new Map(list.map((n) => [attr(n, 'data-id') ?? '', translate(n)] as const));
  return {
    ctx,
    shown,
    boxes,
    obstacles,
    attached: place(orderBadges(ctx, obstacles, shown)),
    plain: place(orderBadges(ctx, obstacles)),
  };
}

void test('item 4: a badge whose packet covers its slots sits on the packet tag row (ruling on #180)', () => {
  for (const [run, step, msg] of [
    ['naive-reply-lost', 'reply-lost', 'm6'],
    ['keyed-reply-lost', 'reply-stored', 'm6'],
  ] as const) {
    const timeline = b1(run);
    for (const scale of SCALES) {
      const o = orders(timeline, after(run, step), scale);
      const where = `${step} at ${String(scale)}`;
      const packet = o.shown.find((p) => p.id === msg);
      assert.ok(packet, `${where}: the dropped packet rests`);
      const boxes = packetBoxes(o.ctx, packet);
      const last = boxes.at(-1);
      assert.ok(last);
      const [x, y] = o.attached.get(`order:packet:${msg}`) ?? [NaN, NaN];
      const half = STAMP_SIZE / scale / 2;
      // Centred on the row, one TAG_GAP after the last tag.
      assert.ok(Math.abs(y - (last.y + last.height / 2)) < 0.01, `${where}: centred on the row`);
      assert.ok(
        Math.abs(x - half - (last.x + last.width + TAG_GAP / scale)) < 0.01,
        `${where}: ${String(x)} one gap after the last tag`,
      );
      // The slot it replaces was far from the route's line.
      const [px] = o.plain.get(`order:packet:${msg}`) ?? [NaN];
      assert.ok(Math.abs(px - 176) > ATTACH_DISTANCE, `${where}: the free slot was far`);
      // It covers nothing: no packet or tag, no edge badge, no node, no other order badge.
      const box = { x: x - half, y: y - half, width: 2 * half, height: 2 * half };
      for (const b of o.obstacles)
        assert.ok(!overlaps(box, b), `${where}: covers ${JSON.stringify(b)}`);
      for (const n of o.ctx.nodes.values())
        assert.ok(!overlaps(box, nodeBox(n)), `${where}: covers node ${n.id}`);
      for (const [id, [qx, qy]] of o.attached)
        if (id !== `order:packet:${msg}`)
          assert.ok(
            !overlaps(box, { x: qx - half, y: qy - half, width: 2 * half, height: 2 * half }),
            `${where}: covers ${id}`,
          );
    }
  }
});

void test('A11Y-3, A11Y-33: a reply badge the request row crowds out stays on the reply side (B1 steps 5 and 9)', () => {
  // B1 steps 5 and 9: the request rests at the app and the reply at the gateway end of the 56 px
  // pair, the request's tags across every slot beside the reply's line.
  for (const [run, step, reply] of [
    ['naive-reply-lost', 'charged-twice', 'm12'],
    ['keyed-reply-lost', 'replayed', 'm10'],
  ] as const) {
    const timeline = b1(run);
    for (const scale of SCALES) {
      const o = orders(timeline, after(run, step), scale);
      const where = `${run} ${step} at ${String(scale)}`;
      const own = o.shown.find((p) => p.id === reply);
      const request = o.shown.find((p) => p.edge === 'app-to-gateway');
      assert.ok(own && request, `${where}: both packets rest`);
      const [x, y] = o.attached.get(`order:packet:${reply}`) ?? [NaN, NaN];
      const ownRow = packetBoxes(o.ctx, own)[0];
      const requestRow = packetBoxes(o.ctx, request)[0];
      assert.ok(ownRow && requestRow);
      const centreY = (b: Box) => b.y + b.height / 2;
      // Within 20 px of its own line (x 176) or on its own packet's row, never on the request's.
      const nearLine = Math.abs(x - 176) <= 20;
      const onOwnRow = Math.abs(y - centreY(ownRow)) < 0.01;
      assert.ok(nearLine || onOwnRow, `${where}: ${String([x, y])} is by its own line or row`);
      assert.ok(
        Math.abs(y - centreY(ownRow)) < Math.abs(y - centreY(requestRow)),
        `${where}: ${String([x, y])} is nearer its own row than the request's`,
      );
    }
  }
});

void test('A11Y-3, A11Y-33: the request badge is not on another packet row (B1 steps 5 and 9, round 3)', () => {
  // The request's order badge sits on its own line or on its own packet's row, never level with
  // the PAID reply's tag row (steps 5 and 9 read "1 PAID ... 6/4" over "2 PAY").
  for (const [run, step] of [
    ['naive-reply-lost', 'charged-twice'],
    ['keyed-reply-lost', 'replayed'],
  ] as const) {
    const timeline = b1(run);
    for (const scale of [1, 0.72]) {
      const o = orders(timeline, after(run, step), scale);
      const where = `${run} ${step} at ${String(scale)}`;
      for (const p of o.shown.filter((q) => q.edge === 'app-to-gateway')) {
        const [x, y] = o.attached.get(`order:packet:${p.id}`) ?? [NaN, NaN];
        assert.ok(Number.isFinite(x), `${where}: ${p.id} has an order badge`);
        const half = STAMP_SIZE / scale / 2;
        const rows = o.shown
          .filter((r) => r.id !== p.id)
          .filter((q) => {
            const row = packetBoxes(o.ctx, q)[0];
            assert.ok(row);
            const level = y >= row.y - 0.5 && y <= row.y + row.height + 0.5;
            const along = Math.max(row.x - (x + half), x - half - (row.x + row.width));
            return level && along < 28 / scale;
          })
          .map((q) => q.id);
        assert.deepEqual(
          rows,
          [],
          `${where}: badge of ${p.id} at ${String([x, y])} is on the tag row of ${rows.join()}`,
        );
      }
    }
  }
});

void test('A11Y-33: the retry reply badge is on its own row, not the dropped reply row (alt-unique-reference m10)', () => {
  // m6 is the dropped reply at the route midpoint; m10 the retry's reply, at rest by the app. The
  // badge of m10 once sat on m6's tag row (dx +142 at scale 1, +197 at 0.72): a defect, not the
  // pair exception.
  const run = 'unique-reference-reply-lost';
  const timeline = b1(run);
  for (const scale of SCALES) {
    const o = orders(timeline, after(run, 'alt-unique-reference'), scale);
    const where = `${run} at ${String(scale)}`;
    const own = o.shown.find((p) => p.id === 'm10');
    const dropped = o.shown.find((p) => p.id === 'm6');
    assert.ok(own && dropped && dropped.place === 'mid', `${where}: m10 and the dropped m6 rest`);
    const [x, y] = o.attached.get('order:packet:m10') ?? [NaN, NaN];
    const ownRow = packetBoxes(o.ctx, own)[0];
    const droppedRow = packetBoxes(o.ctx, dropped)[0];
    assert.ok(ownRow && droppedRow);
    const centreY = (b: Box) => b.y + b.height / 2;
    assert.ok(Math.abs(y - centreY(ownRow)) < 0.01, `${where}: ${String([x, y])} on its own row`);
    assert.ok(
      Math.abs(y - centreY(droppedRow)) > droppedRow.height / 2,
      `${where}: ${String([x, y])} off the dropped packet's row`,
    );
  }
});

void test('item 4: a badge keeps its free slot unless that slot is far from its route', () => {
  let attachedCount = 0;
  for (const [run, positions] of Object.entries(RUNS)) {
    const timeline = b1(run);
    for (let p = 1; p <= positions.length; p++)
      for (const scale of SCALES) {
        const o = orders(timeline, p, scale);
        for (const [id, at] of o.attached) {
          const where = `${run} step ${String(p)} ${id} at ${String(scale)}`;
          const was = o.plain.get(id);
          assert.ok(was);
          if (was[0] === at[0] && was[1] === at[1]) continue;
          attachedCount++;
          // Moved: only from a slot more than 24 px off both lines of the pair (x 160 and 176),
          // to the tag row of its own packet (the dropped reply, or a packet that rests in the
          // 56 px corridor, A11Y-33).
          // Round 3: or from a slot level with another packet's tag row (the request's badge
          // beside the PAID reply at B1 steps 5 and 9).
          const own = o.shown.find((q) => `order:packet:${q.id}` === id);
          const rows = o.shown
            .filter((q) => q !== own)
            .flatMap((q) => packetBoxes(o.ctx, q))
            .filter((b) => was[1] >= b.y - 0.5 && was[1] <= b.y + b.height + 0.5);
          assert.ok(
            Math.min(Math.abs(was[0] - 160), Math.abs(was[0] - 176)) > ATTACH_DISTANCE ||
              rows.length > 0,
            where,
          );
        }
      }
  }
  // reply-lost and reply-stored, at four scales each.
  assert.ok(attachedCount >= 8, `${String(attachedCount)} badges moved onto a tag row`);
});

void test('item 4: an order badge whose free slot is near its line is not attached', () => {
  const timeline = b1('keyed-reply-lost');
  for (const scale of SCALES) {
    // key-sent: m2 rests at payments; its badge sits by its from end, as without the packets.
    const o = orders(timeline, after('keyed-reply-lost', 'key-sent'), scale);
    assert.deepEqual(o.attached.get('order:packet:m2'), o.plain.get('order:packet:m2'));
  }
});

void test('item 6: cross and hourglass badges stay visible beside a resting packet', () => {
  for (const [run, step] of [
    ['naive-reply-lost', 'reply-lost'],
    ['keyed-reply-lost', 'reply-stored'],
  ] as const) {
    const timeline = b1(run);
    const frame = frameAt(timeline, after(run, step));
    for (const scale of SCALES) {
      const tree = sceneTree(frame, { scale });
      const ctx = makeContext(frame.spec, frame.state, 'reduce', frame.step, 'ls-', scale);
      const shown = [
        ...frame.state.packets.values(),
        ...stackResting(ctx, restingPackets(frame.state, frame.step, 'reduce'), [
          ...frame.state.packets.values(),
        ]),
      ];
      const boxes = shown.flatMap((p) => packetBoxes(ctx, p));
      const badges = all(tree, (n) => classOf(n).includes('ls-edge__badge'));
      assert.equal(badges.length, 2, `${step}: cross and hourglass`);
      const size = EDGE_BADGE_SIZE / scale;
      const placed: Box[] = [];
      for (const b of badges) {
        const [x, y] = translate(b);
        const box = { x: x - size / 2, y: y - size / 2, width: size, height: size };
        for (const p of boxes)
          assert.ok(
            !overlaps(box, p),
            `${step} at ${String(scale)}: badge ${String([x, y])} covered`,
          );
        for (const q of placed) assert.ok(!overlaps(box, q), `${step}: badges overlap`);
        placed.push(box);
        // Beside the packet: within a few badge steps of the dropped packet at (176, 124).
        // On the 56 px pair at 0.72 the corridor holds the packets, so a badge may go further.
        if (scale >= 1)
          assert.ok(Math.hypot(x - 176, y - 124) < 5 * size, `${step}: ${String([x, y])} beside`);
      }
      const cross = badges.find((b) => attr(b, 'data-id') === 'badge:gateway-to-app');
      const hourglass = badges.find((b) => attr(b, 'data-id') === 'badge:app-to-gateway');
      const d = (b: VNode | undefined) => Math.hypot(translate(b)[0] - 176, translate(b)[1] - 124);
      assert.ok(d(cross) <= d(hourglass), 'the cross, at the break, sits nearest the packet');
    }
  }
  // Full motion (#215): a badge stays at its midpoint unless a packet there would cover it; the
  // dropped reply rests on the midpoint, so the cross moves aside and the hourglass stays.
  const full = b1('naive-reply-lost', 'full');
  const fullFrame = frameAt(full, 1);
  const fullTree = sceneTree(fullFrame, {});
  const fullCtx = makeContext(fullFrame.spec, fullFrame.state, 'full', fullFrame.step, 'ls-', 1);
  const fullBoxes = [...fullFrame.state.packets.values()].flatMap((p) => packetBoxes(fullCtx, p));
  for (const id of ['badge:gateway-to-app', 'badge:app-to-gateway']) {
    const [x, y] = translate(byId(fullTree, id));
    const box = { x: x - 8, y: y - 8, width: 16, height: 16 };
    for (const p of fullBoxes) assert.ok(!overlaps(box, p), `full motion: ${id} covered`);
  }
});

void test('item 1: the key table keeps its key tag at every scale from 0.72 to 1', () => {
  for (const motion of ['full', 'reduce'] as const) {
    const timeline = b1('keyed-reply-lost', motion);
    const frame = frameAt(timeline, after('keyed-reply-lost', 'key-inserted'));
    for (let s = 72; s <= 100; s++) {
      const scale = s / 100;
      const tree = sceneTree(frame, { scale });
      const keys = byId(tree, 'node:keys');
      assert.ok(keys);
      const tags = all(keys, (n) => classOf(n).includes('ls-tag--key'));
      assert.equal(tags.length, 1, `${motion} at ${String(scale)}: key tag in the key table`);
      // Below 0.84 the key column is sized to the tag and can come out a hair short of it.
      const ctx = makeContext(frame.spec, frame.state, motion, frame.step, 'ls-', scale);
      const key = tableColumns(ctx, frame.state.rows.get('keys') ?? []).width[0] ?? 0;
      assert.ok(key > keyTagWidth('k:1578') + 4 - 1e-6, `${String(key)} at ${String(scale)}`);
    }
  }
});

void test('full motion: no packet rests and every frame draws only the packets of its state', () => {
  for (const run of Object.keys(RUNS)) {
    const timeline = b1(run, 'full');
    for (let p = 0; p < timeline.frames.length; p++) {
      const frame = frameAt(timeline, p);
      assert.deepEqual(restingPackets(frame.state, frame.step, 'full'), []);
      // Order badges are a reduced-motion cue: the attach rule has nothing to change here.
      assert.equal(all(sceneTree(frame, {}), (n) => classOf(n).includes('ls-order')).length, 0);
      assert.deepEqual(
        packets(sceneTree(frame, {})).sort(),
        [...frame.state.packets.keys()].sort(),
      );
    }
  }
});

void test('a reduced step stages the packets its still keeps, and none fades out at its end', () => {
  for (const run of Object.keys(RUNS)) {
    const timeline = b1(run);
    for (let i = 0; i < timeline.steps.length; i++) {
      const tr = transitionAt(timeline, i);
      const { tree, segments } = stageTree(tr, {});
      const still = sceneTree(frameAt(timeline, i + 1), {});
      // The stage shows the still's packets (a dropped one also has its failed twin).
      const staged = packets(tree);
      assert.deepEqual(staged.sort(), packets(still).sort(), `${run} step ${String(i)}`);
      for (const id of packets(still)) {
        const fades = (segments.get(`packet:${id}`) ?? []).filter((s) => s.kind === 'opacity');
        const lastFade = fades.sort((a, b) => a.start - b.start).at(-1);
        if (frameAt(timeline, i + 1).state.packets.get(id)?.form === 'failed') continue;
        assert.notEqual(lastFade?.to, 0, `${run} step ${String(i)}: ${id} stays`);
      }
    }
  }
});

void test('A11Y-33: a packet at rest is clear of the receiving node, and no two packets share a spot', () => {
  for (const [run, positions] of Object.entries(RUNS)) {
    const timeline = b1(run);
    for (let p = 1; p <= positions.length; p++)
      for (const scale of SCALES) {
        const frame = frameAt(timeline, p);
        const ctx = makeContext(frame.spec, frame.state, 'reduce', frame.step, 'ls-', scale);
        const shown = [
          ...frame.state.packets.values(),
          ...stackResting(ctx, restingPackets(frame.state, frame.step, 'reduce'), [
            ...frame.state.packets.values(),
          ]),
        ];
        const where = `${run} step ${String(p)} at ${String(scale)}`;
        for (let i = 0; i < shown.length; i++)
          for (let j = i + 1; j < shown.length; j++) {
            const a = shown[i];
            const b = shown[j];
            if (!a || !b) continue;
            assert.ok(
              !packetBoxes(ctx, a).some((x) => packetBoxes(ctx, b).some((y) => overlaps(x, y))),
              `${where}: ${a.id} and ${b.id} share a spot`,
            );
          }
      }
  }
  // key-sent: m2 rests short of the payments service's left port (x 512), tags included.
  const timeline = b1('keyed-reply-lost');
  for (const scale of SCALES) {
    const frame = frameAt(timeline, after('keyed-reply-lost', 'key-sent'));
    const ctx = makeContext(frame.spec, frame.state, 'reduce', frame.step, 'ls-', scale);
    const [m2] = stackResting(
      ctx,
      restingPackets(frame.state, frame.step, 'reduce').filter((q) => q.id === 'm2'),
    );
    assert.ok(m2);
    const right = Math.max(...packetBoxes(ctx, m2).map((b) => b.x + b.width));
    assert.ok(right <= 512 - ARROWHEAD_LENGTH, `m2 rests clear of the node at ${String(scale)}`);
  }
});

void test('A11Y-3: attach tries step by the badge width, so a wide badge clears the one it was blocked by', () => {
  const run = 'naive-reply-lost';
  const timeline = b1(run);
  for (const scale of SCALES) {
    const frame = frameAt(timeline, after(run, 'reply-lost'));
    assert.ok(frame.step, 'the frame is after a step');
    const wideStep: TimelineStep = {
      ...frame.step,
      intents: frame.step.intents.map((i) =>
        i.kind === 'appear' && i.target.startsWith('packet:m6') ? { ...i, order: 12 } : i,
      ),
    };
    const ctx = makeContext(frame.spec, frame.state, 'reduce', wideStep, 'ls-', scale);
    const shown = [
      ...frame.state.packets.values(),
      ...stackResting(ctx, restingPackets(frame.state, wideStep, 'reduce'), [
        ...frame.state.packets.values(),
      ]),
    ];
    const boxes = shown.flatMap((p) => packetBoxes(ctx, p));
    const id = 'order:packet:m6';
    const at = (obstacles: readonly Box[]) => {
      const node = orderBadges(ctx, obstacles, shown).find((n) => attr(n, 'data-id') === id);
      assert.ok(node, `${id} at ${String(scale)}`);
      return translate(node);
    };
    const [x0, y0] = at(boxes);
    const wide = stampWidth(12) / scale;
    const half = wide / 2;
    // Block the first attach slot: the badge takes the next one, a full badge and a gap further.
    const blocker = {
      x: x0 - half,
      y: y0 - STAMP_SIZE / scale / 2,
      width: wide,
      height: STAMP_SIZE / scale,
    };
    const [x1, y1] = at([...boxes, blocker]);
    const where = `at ${String(scale)}`;
    assert.ok(Math.abs(y1 - y0) < 0.01, `${where}: still on the row`);
    assert.ok(!overlaps({ ...blocker, x: x1 - half }, blocker), `${where}: clear of the blocker`);
    assert.ok(
      Math.abs(x1 - x0 - (wide + TAG_GAP / scale)) < 0.01,
      `${where}: moved ${String(x1 - x0)}, one badge and a gap`,
    );
  }
});

void test('A11Y-33: a reply rests clear of the chip of its sender (B2 refused, REJECTED)', () => {
  const trace = JSON.parse(
    readFileSync(
      new URL(
        '../../../../lessons/b2-money-types-double-entry-ledger/golden/double-entry-fee-leg-missing.snap.json',
        import.meta.url,
      ),
      'utf8',
    ),
  ) as Trace;
  const l = {
    ...lesson('b1-lesson.json'),
    scene: {
      actors: [
        { id: 'app', name: 'Mobile app', icon: 'mobile-app', zone: 'customer', x: 168, y: 64 },
        {
          id: 'transfers',
          name: 'Transfers service',
          icon: 'payments-service',
          zone: 'services',
          x: 168,
          y: 184,
        },
        { id: 'ledger', name: 'Wallet accounts', icon: 'database', zone: 'data', x: 200, y: 360 },
      ],
      edges: [
        { id: 'app-to-transfers', from: 'app', to: 'transfers', style: 'sync' },
        { id: 'transfers-to-app', from: 'transfers', to: 'app', style: 'sync' },
      ],
    },
    steps: ['start', 'rejected', 'app-rejected'].map((marker) => ({
      id: marker,
      part: 'trade-offs',
      card: 'mechanism',
      marker,
    })),
  } as unknown as Lesson;
  const timeline = buildTimeline({ trace, lesson: l, motion: 'reduce' });
  for (const scale of SCALES) {
    const frame = frameAt(timeline, 2);
    const ctx = makeContext(frame.spec, frame.state, 'reduce', frame.step, 'ls-', scale);
    const [reply] = stackResting(ctx, restingPackets(frame.state, frame.step, 'reduce'));
    assert.equal(reply?.label, 'REJECTED');
    // The chip is 20 px high at device size and hangs on the node's top edge, y 152.
    const top = 152 - 10 / scale;
    for (const b of packetBoxes(ctx, reply))
      assert.ok(b.y + b.height <= top + 0.01, `clear of the chip at ${String(scale)}`);
  }
});
