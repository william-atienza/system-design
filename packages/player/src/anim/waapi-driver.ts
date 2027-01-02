// The Web Animations API driver. Each MotionSpec becomes one `element.animate()` call whose
// delay places it in the step, and one target-less "clock" animation spans the whole step, so a
// step lasts its scheduled duration even when no element moves. The step ends when every
// animation's `finished` promise settles. No timer and no animation frame callback is used:
// pausing pauses every animation, and a paused or finished batch leaves nothing running.
import { ERROR_TEXT, PlayerError } from '../errors.ts';
import type { MotionSpec } from '../render/renderer.ts';
import { ANIMATING_MAX } from '../scheduler/motion.ts';
import { INTENTS_PER_STEP_MAX } from '../scheduler/budgets.ts';
import { maxOverlap } from '../scheduler/timeline.ts';
import {
  animatedPropertyError,
  type AnimationBatch,
  type AnimationDriver,
  type AnimationHandle,
  type BatchOutcome,
  type BatchPart,
  type MotionKeyframe,
} from './driver.ts';

/** Makes a target-less animation of `duration` ms that only keeps time. */
export type ClockFactory = (duration: number) => AnimationHandle;

/**
 * The browser clock: `new Animation(new KeyframeEffect(null, [], { delay: duration, duration: 0 }))`.
 * The time passes in the delay, not in the active phase (#250). An active animation with no element
 * asks for a main-thread frame on every vsync, and each of those frames also samples, styles and
 * lays out the packets that the compositor moves by itself. That was about 13 MB of browser heap
 * for each play in compare mode, enough for a full garbage collection near its end. In its delay
 * an animation needs no frame until it ends. It finishes, pauses and keeps time the same way.
 */
export const documentClock: ClockFactory = (duration) => {
  const effect = new KeyframeEffect(null, [], { delay: duration, duration: 0 });
  const animation = new Animation(effect, document.timeline);
  animation.play();
  return animation;
};

export interface WaapiDriverOptions {
  /** Defaults to `documentClock`. Tests pass a fake. */
  readonly clock?: ClockFactory;
}

/** `clock` spans the whole step; `handles` holds it too, and takes what joins later (`add`). */
function batchOf(
  timer: ClockFactory,
  clock: AnimationHandle,
  started: AnimationHandle[],
  rate: number,
): AnimationBatch {
  const handles: BatchPart[] = started;
  for (const h of handles) h.playbackRate = rate;
  let paused = false;
  let settled = false;
  let stop: (outcome: BatchOutcome) => void = () => undefined;
  const cancelled = new Promise<BatchOutcome>((resolve) => {
    stop = resolve;
  });
  const all = Promise.all(started.map((h) => h.finished)).then(
    (): BatchOutcome => 'finished',
    (): BatchOutcome => 'cancelled',
  );
  const release = () => {
    // A finished animation with fill holds its last frame as an effect. Cancel it, so the
    // renderer's end frame is what shows and nothing is left attached to the element.
    for (const h of handles) h.cancel();
  };
  const finished = Promise.race([all, cancelled]).then((outcome) => {
    if (!settled) {
      settled = true;
      release();
    }
    return outcome;
  });
  return {
    finished,
    pause() {
      if (settled || paused) return;
      paused = true;
      // An animation that has ended stays ended: `play` would start it again from its first frame.
      for (const h of handles) if (h.playState !== 'finished') h.pause();
    },
    resume() {
      if (settled || !paused) return;
      paused = false;
      for (const h of handles) if (h.playState !== 'finished') h.play();
    },
    cancel() {
      if (settled) return;
      settled = true;
      paused = false;
      release();
      stop('cancelled');
    },
    setRate(r: number) {
      for (const h of handles) h.playbackRate = r;
    },
    add(h) {
      handles.push(h);
      h.playbackRate = clock.playbackRate;
      // On the clock's own time: a new animation would otherwise start a frame behind it.
      // A clock that is paused, or that has just resumed, has no start time: then take its position.
      // At 0 there is nothing to take: the accents that join as a step starts cost it nothing.
      if (clock.startTime) h.startTime = clock.startTime;
      else if (clock.currentTime) h.currentTime = clock.currentTime;
      if (settled) h.cancel();
      else if (paused) h.pause();
    },
    at(ms, run) {
      const wait = timer(ms);
      wait.onfinish = () => {
        if (!settled) run();
      };
      this.add?.(wait);
    },
    get currentTime() {
      const t = clock.currentTime;
      return typeof t === 'number' ? t : 0;
    },
    get paused() {
      return paused;
    },
  };
}

export function createWaapiDriver(options: WaapiDriverOptions = {}): AnimationDriver {
  const clock = options.clock ?? documentClock;
  return {
    play(specs: readonly MotionSpec[], duration: number, rate: number): AnimationBatch {
      if (specs.length > 2 * INTENTS_PER_STEP_MAX) {
        throw new PlayerError(
          'scale-limit',
          ERROR_TEXT
            ? `a step plays at most ${String(2 * INTENTS_PER_STEP_MAX)} animations, not ${String(specs.length)}`
            : '',
        );
      }
      const bad = animatedPropertyError(specs);
      if (bad !== null) {
        throw new PlayerError(
          'animated-property',
          ERROR_TEXT ? `only transform and opacity may be animated, not ${bad}` : '',
        );
      }
      // MOT-13 counts elements: an element's opacity and transform animations count once.
      const spans = new Map<MotionSpec['target'], { start: number; end: number }>();
      for (const s of specs) {
        const end = s.timing.delay + s.timing.duration;
        const span = spans.get(s.target);
        spans.set(
          s.target,
          span
            ? { start: Math.min(span.start, s.timing.delay), end: Math.max(span.end, end) }
            : { start: s.timing.delay, end },
        );
      }
      const overlap = maxOverlap(
        [...spans.values()].map((s) => ({ start: s.start, duration: s.end - s.start })),
      );
      if (overlap > ANIMATING_MAX) {
        throw new PlayerError(
          'scale-limit',
          ERROR_TEXT
            ? `at most ${String(ANIMATING_MAX)} elements may animate at once, not ${String(overlap)}`
            : '',
        );
      }
      const time = clock(duration);
      const handles = [time];
      for (const spec of specs) {
        handles.push(
          spec.target.animate(spec.keyframes as MotionKeyframe[], {
            ...spec.timing,
            fill: 'both',
          }),
        );
      }
      return batchOf(clock, time, handles, rate);
    },
    hold(ms: number, rate: number): AnimationBatch {
      const time = clock(ms);
      return batchOf(clock, time, [time], rate);
    },
  };
}
