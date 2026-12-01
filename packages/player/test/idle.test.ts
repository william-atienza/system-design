// The idle test (P0-23 acceptance; MOT-7): with fake timers installed, a paused player and a
// finished player have zero pending timers, zero animation-frame callbacks and no running
// animation. The player runs the real WAAPI driver against a fake Web Animations clock.
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createWaapiDriver } from '../src/anim/waapi-driver.ts';
import { Player } from '../src/player/player.ts';
import { FakeTimeline, RecordingRenderer, example, flush, lesson } from './helpers.ts';

/** Fake timers that count what is pending. Restored after each test. */
const pending = { timeouts: 0, intervals: 0, immediates: 0, frames: 0 };
const real = {
  setTimeout: globalThis.setTimeout,
  setInterval: globalThis.setInterval,
  setImmediate: globalThis.setImmediate,
};
const host = globalThis as { requestAnimationFrame?: unknown; cancelAnimationFrame?: unknown };

beforeEach(() => {
  pending.timeouts = pending.intervals = pending.immediates = pending.frames = 0;
  Object.assign(globalThis, {
    setTimeout: () => {
      pending.timeouts += 1;
      return 0;
    },
    setInterval: () => {
      pending.intervals += 1;
      return 0;
    },
    setImmediate: () => {
      pending.immediates += 1;
      return 0;
    },
  });
  host.requestAnimationFrame = () => {
    pending.frames += 1;
    return 0;
  };
  host.cancelAnimationFrame = () => undefined;
});

afterEach(() => {
  Object.assign(globalThis, real);
  delete host.requestAnimationFrame;
  delete host.cancelAnimationFrame;
});

function assertIdle(clock: FakeTimeline, label: string): void {
  assert.deepEqual(
    pending,
    { timeouts: 0, intervals: 0, immediates: 0, frames: 0 },
    `${label}: timers`,
  );
  assert.equal(clock.count('running'), 0, `${label}: running animations`);
}

function setup(motion: 'full' | 'reduce' = 'full') {
  const clock = new FakeTimeline();
  const player = new Player({
    renderer: new RecordingRenderer(clock),
    driver: createWaapiDriver({ clock: clock.clock }),
    motion,
  });
  player.load({ trace: example('idempotent-retry.json'), lesson: lesson('b1-lesson.json') });
  return { clock, player };
}

async function runToEnd(clock: FakeTimeline, player: Player): Promise<void> {
  for (let i = 0; i < 10_000 && player.status === 'playing'; i++) {
    clock.advance(20);
    await flush();
  }
}

void test('paused mid-step: no timer, no frame callback, every animation paused', async () => {
  const { clock, player } = setup();
  void player.play();
  await flush();
  clock.advance(200);
  await flush();
  assert.ok(clock.count('running') > 0, 'something was animating');
  player.pause();
  await flush();
  assertIdle(clock, 'paused');
  assert.ok(clock.count('paused') > 0);
  // Time passing changes nothing while paused.
  const before = player.position;
  clock.advance(10_000);
  await flush();
  assert.equal(player.position, before);
  assertIdle(clock, 'still paused');
  // Resuming continues the same step.
  void player.play();
  await flush();
  assert.equal(clock.count('paused'), 0);
  await runToEnd(clock, player);
  assert.equal(player.status, 'finished');
  assertIdle(clock, 'finished');
});

void test('after the last step: nothing runs and nothing is pending', async () => {
  const { clock, player } = setup();
  void player.play();
  await runToEnd(clock, player);
  assert.equal(player.status, 'finished');
  assert.equal(player.position, player.stepCount);
  assertIdle(clock, 'finished');
  assert.equal(clock.count('paused'), 0, 'no paused animation is left behind');
});

void test('step by step, seek and restart leave the player idle', async () => {
  const { clock, player } = setup();
  void player.step();
  await runToEnd(clock, player);
  assert.equal(player.status, 'paused');
  assert.equal(player.position, 1);
  assertIdle(clock, 'after one step');
  void player.play();
  clock.advance(100);
  await flush();
  player.seek(3);
  await flush();
  assertIdle(clock, 'after a seek during play');
  assert.equal(clock.count('paused'), 0, 'a seek cancels the step it interrupts');
  player.seek(0);
  assertIdle(clock, 'after restart');
});

void test('reduced motion holds each step with an animation, not a timer (A11Y-6)', async () => {
  const { clock, player } = setup('reduce');
  void player.play();
  await runToEnd(clock, player);
  assert.equal(player.status, 'finished');
  assertIdle(clock, 'reduced, finished');
  // Every step but the last was held, by a target-less clock animation, until 2 seconds had
  // passed since it began.
  const steps = player.timeline?.steps ?? [];
  const clocks = clock.animations.filter((a) => a.keyframes.length === 0).map((a) => a.end);
  const expected: number[] = [];
  for (const s of steps.slice(0, -1)) {
    expected.push(s.duration);
    if (s.duration < 2000) expected.push(2000 - s.duration);
  }
  expected.push(steps.at(-1)?.duration ?? 0);
  assert.deepEqual(clocks, expected);
});

void test('the reduced-motion hold is wall clock at 2x: at least 2 s per step, rate 1 (A11Y-6)', async () => {
  const { clock, player } = setup('reduce');
  player.setSpeed(2);
  void player.play();
  await runToEnd(clock, player);
  assert.equal(player.status, 'finished');
  const steps = player.timeline?.steps ?? [];
  const clocks = clock.animations.filter((a) => a.keyframes.length === 0);
  // Each step clock plays at 2x; each hold tops the step up to 2 s of wall clock, at rate 1.
  const expected: [number, number][] = [];
  for (const s of steps.slice(0, -1)) {
    expected.push([s.duration, 2]);
    const rest = 2000 - s.duration / 2;
    if (rest > 0) expected.push([rest, 1]);
  }
  expected.push([steps.at(-1)?.duration ?? 0, 2]);
  assert.deepEqual(
    clocks.map((a) => [a.end, a.playbackRate]),
    expected,
  );
});

void test('a speed change leaves a running hold at rate 1 (A11Y-6)', async () => {
  const { clock, player } = setup('reduce');
  void player.play();
  // Run until a hold is the newest clock, then change speed.
  for (let i = 0; i < 1000; i++) {
    clock.advance(20);
    await flush();
    const last = clock.animations.filter((a) => a.keyframes.length === 0).at(-1);
    const steps = player.timeline?.steps ?? [];
    if (last && last.playState === 'running' && !steps.some((s) => s.duration === last.end)) break;
  }
  const hold = clock.animations.filter((a) => a.keyframes.length === 0).at(-1);
  assert.ok(hold);
  player.setSpeed(2);
  assert.equal(hold.playbackRate, 1);
  player.pause();
});
