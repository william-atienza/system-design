// The camera's plan (P1-147): the view of each step is a function of the lesson and of the
// viewport's size only. The views of the built lessons are in packages/site/e2e/a11y/camera.spec.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMERA_AUTO_LEVELS,
  CAMERA_MANUAL_LEVELS,
  CROP_PADDING,
} from '../../src/camera/constants.ts';
import {
  cropped,
  home,
  lookAt,
  nodesArea,
  pan,
  plan,
  planner,
  shows,
  zoomOf,
  type Area,
  type Frame,
} from '../../src/camera/plan.ts';
import { Player } from '../../src/player/player.ts';
import { SCENE_HEIGHT, SCENE_WIDTH, type MotionMode } from '../../src/scheduler/motion.ts';
import { example, lesson } from '../helpers.ts';

const WORLD = [SCENE_WIDTH, SCENE_HEIGHT] as const;
/** A viewport of `width` px at its real ratio (RSP-3), as camera.ts measures it. */
function frame(width: number, more: Partial<Frame> = {}): Frame {
  const scale = Math.max(0.72, Math.min(1, width / SCENE_WIDTH));
  const height = width < 640 ? (width * 17) / 20 : (width * 9) / 16;
  return { size: [width / scale, height / scale], world: WORLD, scale, ...more };
}
const PHONE = frame(375);
const STAGE = frame(869);

function player(motion: MotionMode = 'full'): Player {
  const p = new Player({ motion });
  p.load({ trace: example('idempotent-retry.json'), lesson: lesson('b1-lesson.json') });
  return p;
}
const area = (x: number, y: number, width: number, height: number): Area => [
  [x, x + width],
  [y, y + height],
];

void test('at 375 px the window is 520 by 442 scene px (RSP-3, RSP-5)', () => {
  assert.deepEqual(PHONE.size.map(Math.floor), [520, 442]);
  assert.ok(cropped(PHONE));
  assert.ok(!cropped(STAGE));
  assert.ok(cropped(frame(860)));
});

void test('a pan moves the view by its distance, and stops at the edge of the scene (CAM-4)', () => {
  const [[x0, x1], [y0, y1]] = pan(PHONE, home(PHONE), [100, 50]);
  assert.deepEqual([x0, y0].map(Math.round), [100, 50]);
  assert.deepEqual([x1 - x0, y1 - y0].map(Math.round), PHONE.size.map(Math.round));
  const far = pan(PHONE, home(PHONE), [9999, 9999]);
  assert.deepEqual([Math.round(far[0][1]), Math.round(far[1][1])], [SCENE_WIDTH, SCENE_HEIGHT]);
  // The zoom stays, and the whole scene has no other place to go.
  const near = lookAt(STAGE, 1.5, area(500, 300, 100, 64));
  assert.ok(Math.abs(zoomOf(STAGE, pan(STAGE, near, [-40, 10])) - 1.5) < 1e-9);
  const whole = pan(STAGE, home(STAGE), [80, -80]);
  assert.ok(whole.every(([from]) => Math.abs(from) < 1e-9));
});

void test('a view is centred on its target and never leaves the scene (CAM-4)', () => {
  assert.ok(shows(PHONE, lookAt(PHONE, 1, area(32, 32, 272, 64)), home(PHONE)));
  for (const f of [PHONE, STAGE, frame(320), frame(768)]) {
    for (const z of [...CAMERA_AUTO_LEVELS, ...CAMERA_MANUAL_LEVELS]) {
      for (const x of [0, 400, 1100]) {
        const [[left, right], [top, bottom]] = lookAt(f, z, area(x, x / 2, 100, 64));
        assert.ok(left >= 0 && top >= 0);
        assert.ok(right <= SCENE_WIDTH + 1e-6 && bottom <= SCENE_HEIGHT + 1e-6);
        assert.ok(
          Math.abs(
            zoomOf(f, [
              [left, right],
              [top, bottom],
            ]) - z,
          ) < 1e-9,
        );
      }
    }
  }
});

void test('a pan is the smallest that shows the whole node (CAM-9)', () => {
  const node = area(464, 200, 272, 64);
  const now = home(PHONE);
  const view = lookAt(PHONE, 1, now, node);
  assert.ok(shows(PHONE, view, node));
  assert.equal(view[0][1], 736, 'the node touches the edge it came from');
  assert.equal(view[1][0], 0, 'no move down');
});

void test('the hero may show its empty sides, and only the hero', () => {
  const left = area(-40, 0, 200, 60);
  assert.ok(lookAt({ ...PHONE, hero: true }, 1, left)[0][0] < 0);
  assert.equal(Math.abs(lookAt(PHONE, 1, left)[0][0]), 0);
});

void test('the plan is a pure function: twice gives the same, and a seek changes nothing', () => {
  const p = player();
  for (const f of [PHONE, STAGE]) {
    const first = plan(p, f);
    p.seek(2);
    assert.deepEqual(plan(p, f), first);
    p.seek(0);
  }
});

void test('864 px and wider: one move for each step, at an automatic level (CAM-2, CAM-14)', () => {
  for (const f of [STAGE, frame(1200)]) {
    for (const { moves, to } of plan(player(), f)) {
      assert.equal(moves.length, 1);
      assert.equal(moves[0]?.start, 0);
      assert.ok(CAMERA_AUTO_LEVELS.some((z) => Math.abs(zoomOf(f, to) - z) < 1e-9));
    }
  }
});

for (const motion of ['full', 'reduce'] as const)
  for (const width of [375, 320, 768])
    void test(`${String(width)} px, ${motion}: moves in order, at zoom 1, inside the step`, () => {
      const f = frame(width);
      const p = player(motion);
      let moved = 0;
      plan(p, f).forEach(({ moves, to }, index) => {
        const duration = p.timelineAt(index)?.steps[index]?.duration ?? 0;
        let last = 0;
        for (const m of moves) {
          assert.ok(m.start >= last && m.end >= m.start, `step ${String(index + 1)}`);
          assert.ok(m.end <= Math.max(duration, 480) + 1e-6, `step ${String(index + 1)}`);
          assert.ok(Math.abs(zoomOf(f, m.view) - 1) < 1e-9);
          last = m.end;
          moved += 1;
        }
        if (moves.length > 0) assert.deepEqual(moves.at(-1)?.view, to);
      });
      assert.ok(moved > 0);
    });

void test('at a phone each packet that arrives last ends on its receiving node (CAM-14)', () => {
  const p = player();
  let seen = 0;
  for (const width of [375, 320])
    plan(p, frame(width)).forEach(({ to }, index) => {
      const line = p.timelineAt(index);
      const last = line?.steps[index]?.intents.findLast((i) =>
        /travel|chip|row|post|timeout/.test(i.kind),
      );
      if (!line || last?.kind !== 'travel' || last.to !== 'to') return;
      const message = line.frames[index + 1]?.messages.get(last.target.replace('packet:', ''));
      const edge = line.spec.edges.find((e) => e.id === message?.edge);
      const node = line.spec.nodes.filter((n) => n.id === edge?.to);
      assert.equal(node.length, 1);
      assert.ok(
        shows(frame(width), to, nodesArea(node, CROP_PADDING)),
        `step ${String(index + 1)}`,
      );
      seen += 1;
    });
  assert.ok(seen > 0);
});

/**
 * The plan at 375 px of one step in which `turns` change in turn, 100 ms apart, with the first
 * three nodes of B1 at `places`. The step starts from a window at the other side of the scene.
 */
function windowOf(
  places: readonly (readonly [x: number, y: number])[],
  turns: readonly number[],
  roles: readonly (string | undefined)[] = [],
) {
  const line = player().timelineAt(0);
  const step = line?.steps[0];
  const lit = line?.frames.find((s) => s.lit.size > 0);
  assert.ok(line && step && lit);
  const nodes = places.map(([x, y], n) => {
    const node = line.spec.nodes[n];
    assert.ok(node);
    return { ...node, kind: 'node' as const, x, y };
  });
  const state = {
    ...lit,
    nodes: new Map(nodes.map((n, k) => [n.id, { chip: roles[k] ? { role: roles[k] } : null }])),
  };
  const intents = turns.map((n, k) => ({
    seq: k,
    kind: 'chip' as const,
    target: `node:${nodes[n]?.id ?? ''}`,
    start: 500 + 100 * k,
    duration: 100,
    easing: 'linear' as const,
  }));
  const stub = {
    stepCount: 1,
    timelineAt: () => ({
      ...line,
      spec: { ...line.spec, nodes },
      steps: [{ ...step, intents, duration: 1000 }],
      frames: [state, state],
    }),
  } as unknown as Player;
  const [only] = plan(stub, PHONE);
  assert.ok(only);
  assert.equal(only.moves.length, 1, 'one move, for the first change');
  return { to: only.to, rooms: nodes.map((n) => nodesArea([n], CROP_PADDING)) };
}

void test('a window also holds the place that changes next, where both fit (CAM-14)', () => {
  // 300 px apart: the window with the first node in the middle does not touch the second one.
  const places = [
    [900, 200],
    [900, 500],
  ] as const;
  const alone = windowOf(places, [0]);
  assert.ok(!shows(PHONE, alone.to, alone.rooms[1] as Area));
  const both = windowOf(places, [0, 1]);
  for (const room of both.rooms) assert.ok(shows(PHONE, both.to, room));
});

void test('a window holds a node that its edge would cut, where both fit (CAM-14)', () => {
  // The second node changes nothing. The window with the first one in the middle would cut it.
  const { to, rooms } = windowOf(
    [
      [900, 200],
      [900, 420],
    ],
    [0],
  );
  const [first, second] = rooms as [Area, Area];
  assert.ok(!shows(PHONE, lookAt(PHONE, 1, first), second));
  for (const room of rooms) assert.ok(shows(PHONE, to, room));
});

void test('a step that ends with a failure ends on that node, where the window cannot hold both (CAM-14)', () => {
  const places = [
    [200, 500],
    [900, 100],
  ] as const;
  for (const role of ['failed', 'unknown']) {
    const { to, rooms } = windowOf(places, [0, 1], [undefined, role]);
    assert.ok(shows(PHONE, to, rooms[1] as Area), role);
    assert.ok(!shows(PHONE, to, rooms[0] as Area), role);
  }
  // Another state stays with the place that changes first, as CAM-14 says for places in turn.
  const { to, rooms } = windowOf(places, [0, 1], [undefined, 'committed']);
  assert.ok(shows(PHONE, to, rooms[0] as Area));
  // Where the window can hold both, it holds both.
  const near = windowOf(
    [
      [900, 200],
      [900, 500],
    ],
    [0, 1],
    [undefined, 'failed'],
  );
  for (const room of near.rooms) assert.ok(shows(PHONE, near.to, room));
});

/** The two runs of compare mode on B1: the naive design and the fixed one. */
function runs(): [Player, Player] {
  const b1 = lesson('b1-lesson.json');
  return ['duplicate-without-key.json', 'idempotent-retry.json'].map((name) => {
    const p = new Player({ motion: 'full' });
    p.load({ trace: example(name), lesson: b1 });
    return p;
  }) as [Player, Player];
}

/** The node that receives last in a step of a run, with the space around it. */
function receiver(p: Player, index: number): Area | undefined {
  const line = p.timelineAt(index);
  const last = line?.steps[index]?.intents.findLast((i) => i.kind === 'travel' && i.to !== 'mid');
  const message = line?.frames[index + 1]?.messages.get(last?.target.split(/[:/#]/)[1] ?? '');
  const to = line?.spec.edges.find((e) => e.id === message?.edge)?.to;
  const node = line?.spec.nodes.find((n) => n.id === to);
  return node && nodesArea([node], CROP_PADDING);
}

void test('compare mode: one window for the two runs holds the receiver of each (CAM-12)', () => {
  const [a, b] = runs();
  // A side of compare mode in a window of 1280 by 800 px: 607 by 480 px at scale 0.72.
  const side: Frame = { size: [607 / 0.72, 480 / 0.72], world: WORLD, scale: 0.72 };
  assert.ok(cropped(side));
  const steps = plan(a, side, b);
  assert.deepEqual(plan(a, side, b), steps, 'a function of the two runs and of the size');
  let seen = 0;
  steps.forEach(({ moves, to }, index) => {
    // One move, at the start of the step: the window does not follow one of the two runs.
    assert.equal(moves.length, 1);
    assert.equal(moves[0]?.start, 0);
    assert.equal(Math.round(zoomOf(side, to) * 100), 100);
    assert.ok(to[0][0] >= 0 && to[0][1] <= SCENE_WIDTH + 0.5);
    for (const p of [a, b]) {
      const room = receiver(p, index);
      if (!room) continue;
      seen += 1;
      assert.ok(shows(side, to, room), `step ${String(index + 1)}`);
    }
  });
  assert.ok(seen >= 3, 'the runs have messages');
  // The two runs differ, and so do their plans: the shared one is not the plan of one run.
  assert.notDeepEqual(steps, plan(a, side));
});

void test('compare mode: a new size costs the plan of one step, not of all of them (P0-41)', () => {
  const [a, b] = runs();
  const side: Frame = { size: [607 / 0.72, 480 / 0.72], world: WORLD, scale: 0.72 };
  const all = plan(a, side, b);
  const asked: number[] = [];
  const spy = (p: Player): Player =>
    new Proxy(p, {
      get: (target, key) =>
        key === 'timelineAt'
          ? (index: number) => {
              asked.push(index);
              return target.timelineAt(index);
            }
          : (Reflect.get(target, key, target) as unknown),
    });
  const at = planner(spy(a), side, spy(b));
  assert.deepEqual(asked, [], 'no plan before the first question');
  const last = a.stepCount - 1;
  assert.deepEqual(at(last), all[last]);
  assert.deepEqual(asked, [last, last], 'one step of each of the two runs');
  at(last);
  assert.equal(asked.length, 2, 'a plan is made once');
  assert.deepEqual(at(-1).to, home(side), 'before the first step: the first view');
});

void test('compare mode: where a side shows the whole scene, the view holds what both runs light', () => {
  const [a, b] = runs();
  const steps = plan(a, STAGE, b);
  assert.equal(steps.length, a.stepCount);
  for (const { moves, to } of steps) {
    assert.equal(moves.length, 1);
    assert.ok(CAMERA_AUTO_LEVELS.includes((Math.round(zoomOf(STAGE, to) * 100) / 100) as 1));
  }
});
