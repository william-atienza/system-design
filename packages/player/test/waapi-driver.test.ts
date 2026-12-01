// The WAAPI driver against a fake clock: delays place animations in the step, pause and cancel
// reach every animation, and only transform and opacity may be animated (MOT-8).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWaapiDriver } from '../src/anim/waapi-driver.ts';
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
