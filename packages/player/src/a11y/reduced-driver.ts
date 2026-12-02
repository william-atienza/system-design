// The reduced-motion driver (A11Y-1, A11Y-2). Under `prefers-reduced-motion` or the learner's
// override the player swaps its WAAPI driver for this one; it does not just shorten durations. It
// plays only opacity: a transform is dropped, so nothing changes position, and an animation
// lasts at most 120 ms. A motion with no opacity in it has no reduced equivalent and is
// not played: the timeline's reduced step already ends each of those at rest with its route lit
// and its order badge shown.
import type { AnimationDriver, MotionKeyframe } from '../anim/driver.ts';
import type { MotionSpec } from '../render/renderer.ts';

/** The longest an animation may run in reduced motion (A11Y-2). */
export const REDUCED_MAX_MS = 120;

function opacityOnly(keyframes: readonly MotionKeyframe[]): MotionKeyframe[] | null {
  const kept: MotionKeyframe[] = [];
  for (const k of keyframes) {
    if (k.opacity === undefined) continue;
    kept.push(
      k.offset === undefined ? { opacity: k.opacity } : { opacity: k.opacity, offset: k.offset },
    );
  }
  return kept.length >= 2 ? kept : null;
}

export function reduceSpecs(specs: readonly MotionSpec[]): MotionSpec[] {
  const out: MotionSpec[] = [];
  for (const spec of specs) {
    const keyframes = opacityOnly(spec.keyframes);
    if (keyframes === null) continue;
    out.push({
      ...spec,
      keyframes,
      timing: {
        delay: spec.timing.delay,
        duration: Math.min(REDUCED_MAX_MS, spec.timing.duration),
        easing: 'linear',
      },
    });
  }
  return out;
}

export function createReducedDriver(inner: AnimationDriver): AnimationDriver {
  return {
    play: (specs, duration, rate) => inner.play(reduceSpecs(specs), duration, rate),
    hold: (ms, rate) => inner.hold(ms, rate),
  };
}
