// The reduced-motion driver (A11Y-1, A11Y-2). Under `prefers-reduced-motion` or the learner's
// override the player swaps its WAAPI driver for this one; it does not just shorten durations. It
// plays only opacity: a transform is dropped, so nothing changes position, and an animation
// lasts at most 120 ms. A motion with no opacity in it has no reduced equivalent and is
// not played: the renderer's reduced stage already shows each packet where its motion ends (its
// `to` end, or the midpoint for a drop), with its route lit and its order badge shown, and keeps
// it there to the end of the step (render/svg/rest.ts, #157).
import type { AnimationDriver, MotionKeyframe } from '../anim/driver.ts';
import type { MotionSpec } from '../render/renderer.ts';

/** The longest an animation may run in reduced motion (A11Y-2). */
export const REDUCED_MAX_MS = 120;

/**
 * Opacity-only specs of at most 120 ms of real time. Durations are in ms at 1x and the driver
 * plays them at `rate`, so at 0.5x a 120 ms step would take 240 ms: the cap is 120 times the rate.
 *
 * Each change of opacity is an animation of its own. So a value that comes and goes in one step
 * keeps its place between the two. An animation after the first has no start value: until it
 * begins, the element shows what the one before it left.
 */
export function reduceSpecs(specs: readonly MotionSpec[], rate = 1): MotionSpec[] {
  const cap = REDUCED_MAX_MS * Math.max(0, rate);
  const out: MotionSpec[] = [];
  for (const spec of specs) {
    const { delay, duration } = spec.timing;
    let last: MotionKeyframe | undefined;
    let first = true;
    for (const k of spec.keyframes) {
      const { opacity } = k;
      if (opacity === undefined) continue;
      if (last && last.opacity !== opacity) {
        const from = (last.offset ?? 0) * duration;
        out.push({
          ...spec,
          keyframes: first
            ? [{ opacity: last.opacity ?? 1 }, { opacity }]
            : [{ opacity, offset: 1 }],
          timing: {
            delay: delay + from,
            duration: Math.min(cap, (k.offset ?? 1) * duration - from),
            easing: 'linear',
          },
        });
        first = false;
      }
      last = k;
    }
  }
  return out;
}

export function createReducedDriver(inner: AnimationDriver): AnimationDriver {
  return {
    play: (specs, duration, rate) => inner.play(reduceSpecs(specs, rate), duration, rate),
    hold: (ms, rate) => inner.hold(ms, rate),
  };
}
