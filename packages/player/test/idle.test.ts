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

void test('the reduced-motion hold is playback time at 2x: at least 2 s per step, rate 1 (A11Y-6)', async () => {
  const { clock, player } = setup('reduce');
  player.setSpeed(2);
  void player.play();
  await runToEnd(clock, player);
  assert.equal(player.status, 'finished');
  const steps = player.timeline?.steps ?? [];
  const clocks = clock.animations.filter((a) => a.keyframes.length === 0);
  // Each step clock plays at 2x; each hold tops the step up to 2 s of playback, at rate 1.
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

/**
 * Play step 1 (1520 ms at 1x) in reduced motion from `from` speed, change to `to` once the step
 * clock passes the fraction `at`, and return the playback ms until step 2 begins (no pauses).
 */
async function wallWithSpeedChange(from: 1 | 2, to: 0.5, at = 0.5): Promise<number> {
  const { clock, player } = setup('reduce');
  player.seek(1);
  player.setSpeed(from);
  const duration = player.timeline?.steps[1]?.duration ?? 0;
  assert.equal(duration, 1520);
  const seen = { next: false };
  player.on('step-start', ({ index }) => {
    if (index === 2) seen.next = true;
  });
  void player.play();
  await flush();
  const stepClock = clock.animations.find((a) => a.keyframes.length === 0);
  assert.ok(stepClock);
  let wall = 0;
  let changed = false;
  for (let i = 0; i < 1000 && !seen.next; i++) {
    clock.advance(10);
    wall += 10;
    await flush();
    if (!changed && stepClock.currentTime >= duration * at) {
      player.setSpeed(to);
      changed = true;
    }
  }
  assert.ok(seen.next, 'step 2 began');
  player.pause();
  return wall;
}

void test('a speed drop mid-step still holds the step 2 s of playback: 2x to 0.5x (A11Y-6)', async () => {
  // 760 step ms at 2x (380 wall) and 760 at 0.5x (1520 wall): 1900 ms, so a 100 ms hold follows.
  const wall = await wallWithSpeedChange(2, 0.5);
  assert.ok(wall >= 2000, `${String(wall)} ms of playback`);
  assert.ok(wall <= 2020, `no more hold than needed: ${String(wall)} ms`);
});

void test('a speed drop late in a step still holds the step 2 s of playback: 1x to 0.5x (A11Y-6)', async () => {
  // Switch at 1330 step ms: 1330 ms at 1x and 190 step ms at 0.5x (380 ms) is 1710 ms, so a hold
  // of about 290 ms follows. The old formula (2000 - 1520 / 0.5 < 0) held nothing: 1710 ms.
  const wall = await wallWithSpeedChange(1, 0.5, 0.875);
  assert.ok(wall >= 2000, `${String(wall)} ms of playback`);
  assert.ok(wall <= 2020, `no more hold than needed: ${String(wall)} ms`);
});
