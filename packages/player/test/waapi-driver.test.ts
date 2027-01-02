// The WAAPI driver against a fake clock: delays place animations in the step, pause and cancel
// reach every animation, and only transform and opacity may be animated (MOT-8).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWaapiDriver, documentClock } from '../src/anim/waapi-driver.ts';
import { nullDriver } from '../src/anim/null-driver.ts';
import { isPlayerError } from '../src/errors.ts';
import type { MotionKeyframe } from '../src/anim/driver.ts';
import type { MotionSpec } from '../src/render/renderer.ts';
import { FakeTimeline, flush } from './helpers.ts';

function spec(
  clock: FakeTimeline,
  delay: number,
  duration: number,
  keyframes: MotionKeyframe[] = [{ opacity: 0 }, { opacity: 1 }],
): MotionSpec {
  return {
    intent: 0,
    target: clock.element(),
    keyframes,
    timing: { delay, duration, easing: 'linear' },
  };
}

void test('a batch finishes when its last animation and the step clock finish', async () => {
  const clock = new FakeTimeline();
  const batch = createWaapiDriver({ clock: clock.clock }).play(
    [spec(clock, 0, 100), spec(clock, 180, 120)],
    400,
    1,
  );
  let outcome = '';
  void batch.finished.then((o) => (outcome = o));
  clock.advance(300);
  await flush();
  assert.equal(outcome, '', 'the step clock still runs');
  clock.advance(100);
  await flush();
  assert.equal(outcome, 'finished');
  // Finished animations are released, so the renderer's end frame is what shows.
  assert.equal(clock.count('idle'), 3);
});

void test('pause, resume and cancel reach every animation', async () => {
  const clock = new FakeTimeline();
  const batch = createWaapiDriver({ clock: clock.clock }).play(
    [spec(clock, 0, 100), spec(clock, 50, 100)],
    150,
    1,
  );
  batch.pause();
  assert.equal(batch.paused, true);
  assert.equal(clock.count('paused'), 3);
  batch.resume();
  assert.equal(clock.count('running'), 3);
  batch.cancel();
  assert.equal(await batch.finished, 'cancelled');
  assert.equal(clock.count('idle'), 3);
});

void test('a keyframe on any property but transform and opacity is refused (MOT-8)', () => {
  const clock = new FakeTimeline();
  const driver = createWaapiDriver({ clock: clock.clock });
  const bad = [{ opacity: 0 }, { fill: 'red' }] as unknown as MotionKeyframe[];
  assert.throws(
    () => driver.play([spec(clock, 0, 100, bad)], 100, 1),
    (e: unknown) => isPlayerError(e, 'animated-property'),
  );
  assert.equal(clock.animations.length, 0, 'nothing started');
});

void test('more than 12 elements animating at once is refused (MOT-13)', () => {
  const clock = new FakeTimeline();
  const driver = createWaapiDriver({ clock: clock.clock });
  const thirteen = Array.from({ length: 13 }, () => spec(clock, 0, 100));
  assert.throws(
    () => driver.play(thirteen, 100, 1),
    (e: unknown) => isPlayerError(e, 'scale-limit'),
  );
  // Thirteen in sequence is fine.
  const sequential = Array.from({ length: 13 }, (_, n) => spec(clock, n * 100, 100));
  assert.doesNotThrow(() => {
    driver.play(sequential, 1300, 1).cancel();
  });
});

void test('the null driver has always finished', async () => {
  assert.equal(await nullDriver.play([], 500, 1).finished, 'finished');
  assert.equal(await nullDriver.hold(2000, 1).finished, 'finished');
});

void test('MOT-13 counts elements, not specs: 7 elements with two specs each play, 13 elements do not', () => {
  const clock = new FakeTimeline();
  const driver = createWaapiDriver({ clock: clock.clock });
  const pairs = (n: number): MotionSpec[] =>
    Array.from({ length: n }, () => clock.element()).flatMap((target) => [
      {
        intent: 0,
        target,
        keyframes: [{ opacity: 0 }, { opacity: 1 }],
        timing: { delay: 0, duration: 100, easing: 'linear' },
      },
      {
        intent: 1,
        target,
        keyframes: [{ transform: 'translate(0px, 0px)' }, { transform: 'translate(8px, 0px)' }],
        timing: { delay: 0, duration: 100, easing: 'linear' },
      },
    ]);
  const seven = pairs(7);
  assert.equal(seven.length, 14, 'more specs than ANIMATING_MAX');
  assert.doesNotThrow(() => {
    driver.play(seven, 100, 1).cancel();
  });
  assert.throws(
    () => driver.play(pairs(13), 100, 1),
    (e: unknown) => isPlayerError(e, 'scale-limit'),
  );
});

void test('what joins a batch takes its rate and its clock, pauses and resumes with it, and ends with it (P1-148)', async () => {
  const tl = new FakeTimeline();
  const batch = createWaapiDriver({ clock: tl.clock }).play([], 1000, 2);
  const [clock] = tl.animations;
  assert.ok(clock);
  clock.startTime = 40;
  const late = tl.make(400);
  batch.add?.(late);
  assert.equal(late.playbackRate, 2);
  assert.equal(late.startTime, 40, 'on the time of the step, not a frame behind it');
  batch.setRate(1);
  assert.equal(late.playbackRate, 1);
  batch.pause();
  assert.equal(late.playState, 'paused');
  const paused = tl.make(400);
  batch.add?.(paused);
  assert.equal(paused.playState, 'paused', 'it joins a paused batch paused');
  assert.equal(paused.playbackRate, 1);
  batch.resume();
  assert.equal(late.playState, 'running');
  tl.advance(1000);
  assert.equal(await batch.finished, 'finished');
  assert.equal(tl.count('running') + tl.count('finished'), 0, 'nothing is left on an element');
  const after = tl.make(400);
  batch.add?.(after);
  assert.equal(after.playState, 'idle', 'a batch that is over cancels what comes late');
});

void test('what joins a paused batch, or one that has just resumed, takes the position of its clock (P1-148)', () => {
  const tl = new FakeTimeline();
  const batch = createWaapiDriver({ clock: tl.clock }).play([], 1000, 1);
  const [clock] = tl.animations;
  assert.ok(clock);
  clock.startTime = 40;
  tl.advance(300);
  // Web Animations: a paused animation has no start time, and `play` gives it one a frame later.
  batch.pause();
  clock.startTime = null;
  const paused = tl.make(400);
  batch.add?.(paused);
  assert.equal(paused.currentTime, 300, 'not at its first frame');
  batch.resume();
  const resumed = tl.make(400);
  batch.add?.(resumed);
  assert.equal(resumed.currentTime, 300);
  tl.advance(50);
  assert.deepEqual([paused.currentTime, resumed.currentTime, clock.currentTime], [350, 350, 350]);
});

void test('the batch does not wait for what joined it', async () => {
  const tl = new FakeTimeline();
  const batch = createWaapiDriver({ clock: tl.clock }).play([], 100, 1);
  const long = tl.make(5000);
  batch.add?.(long);
  tl.advance(100);
  assert.equal(await batch.finished, 'finished');
  assert.equal(long.playState, 'idle');
});

void test('resume does not play again an animation that has ended', () => {
  const tl = new FakeTimeline();
  const batch = createWaapiDriver({ clock: tl.clock }).play(
    [
      {
        intent: 0,
        target: tl.element(),
        keyframes: [{ opacity: 1 }, { opacity: 0 }],
        timing: { delay: 0, duration: 100, easing: 'linear' },
      },
    ],
    1000,
    1,
  );
  const [clock, fade] = tl.animations;
  assert.ok(clock && fade);
  let replayed = 0;
  // Web Animations: `play` on a finished animation starts it from its first frame.
  fade.play = () => {
    replayed++;
  };
  tl.advance(200);
  assert.equal(fade.playState, 'finished');
  batch.pause();
  batch.resume();
  assert.equal(replayed, 0);
  assert.equal(clock.playState, 'running');
});

void test('the browser clock waits in its delay, so it asks for no frame before its end (#250)', () => {
  const g = globalThis as unknown as Record<string, unknown>;
  const saved = ['KeyframeEffect', 'Animation', 'document'].map((k) => [k, g[k]] as const);
  const made: unknown[] = [];
  let played = 0;
  g['KeyframeEffect'] = function (...args: unknown[]): void {
    made.push(args);
  };
  g['Animation'] = class {
    play(): void {
      played++;
    }
  };
  g['document'] = { timeline: {} };
  try {
    documentClock(400);
    assert.deepEqual(made, [[null, [], { delay: 400, duration: 0 }]]);
    assert.equal(played, 1);
  } finally {
    for (const [k, v] of saved)
      if (v === undefined) Reflect.deleteProperty(g, k);
      else g[k] = v;
  }
});

/** A driver on a fake timeline whose clocks tell their end, as a real Animation does. */
function timed(rate = 1) {
  const timeline = new FakeTimeline();
  const waits: { at: number; onfinish?: (() => void) | null; readonly playState: string }[] = [];
  const driver = createWaapiDriver({
    clock: (ms) => {
      const a = timeline.make(ms);
      waits.push(Object.assign(a, { at: ms }));
      return a;
    },
  });
  const batch = driver.play([], 1000, rate);
  const told = new Set<unknown>();
  const advance = (ms: number): void => {
    timeline.advance(ms);
    for (const w of waits)
      if (w.playState === 'finished' && !told.has(w)) {
        told.add(w);
        w.onfinish?.();
      }
  };
  return { batch, advance };
}

void test('at: a call waits for its time in the step, at the speed of the step, and through a pause', () => {
  const { batch, advance } = timed(2);
  const seen: string[] = [];
  batch.at?.(300, () => seen.push('event'));
  advance(100);
  assert.deepEqual(seen, [], '200 ms of the step have played');
  batch.pause();
  advance(1000);
  assert.deepEqual(seen, [], 'no time passes in a pause');
  batch.resume();
  batch.setRate(0.5);
  advance(100);
  assert.deepEqual(seen, []);
  advance(100);
  assert.deepEqual(seen, ['event']);
  advance(100);
  assert.deepEqual(seen, ['event'], 'once');
});

void test('at: a step that is left, or that has ended, calls nothing', async () => {
  const left = timed();
  const seen: string[] = [];
  left.batch.at?.(300, () => seen.push('left'));
  left.batch.cancel();
  left.advance(1000);
  const ended = timed();
  ended.advance(1000);
  await ended.batch.finished;
  ended.batch.at?.(0, () => seen.push('ended'));
  ended.advance(10);
  await flush();
  assert.deepEqual(seen, []);
  // A driver that plays nothing has no event to wait for.
  assert.ok(!('at' in nullDriver.play([], 500, 1)));
});
