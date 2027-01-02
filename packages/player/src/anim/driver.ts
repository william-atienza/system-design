// The animation driver interface. A driver plays a step's MotionSpecs and reports, through one
// promise, when the step has finished. Sequencing between steps uses that promise; sequencing
// inside a step uses each animation's delay. No driver may use a timer or an animation frame
// callback (MOT-7): a paused or finished player runs nothing.
import type { MotionSpec } from '../render/renderer.ts';

/** A keyframe that may change only transform and opacity (MOT-8). */
export interface MotionKeyframe {
  readonly transform?: string;
  readonly opacity?: number;
  readonly offset?: number;
  readonly easing?: string;
}

/** Timing of one animation, in ms at 1x. The driver applies the speed as a playback rate. */
export interface MotionTiming {
  readonly delay: number;
  readonly duration: number;
  readonly easing: string;
}

/**
 * The part of the Web Animations API `Animation` the driver uses. A DOM `Animation` satisfies
 * it, and so does a test fake.
 */
export interface AnimationHandle {
  readonly finished: Promise<unknown>;
  playbackRate: number;
  /**
   * Position in the animation's own time, in ms at 1x. The DOM types it CSSNumberish or null;
   * only a number is read.
   */
  readonly currentTime: unknown;
  play(): void;
  pause(): void;
  cancel(): void;
  /** What it does now, where the host says so: only what runs is paused, only that is resumed. */
  readonly playState?: string;
  /** When it began on the document's timeline, or null while it waits or is paused. */
  startTime?: unknown;
  /** Called when it ends by itself, in the frame of its end. */
  onfinish?: unknown;
}

/** What a batch needs of an animation it did not start (`add`). */
export type BatchPart = Omit<AnimationHandle, 'finished' | 'currentTime'> & {
  /** Its own time, which a batch with no start time (paused, or about to resume) sets. */
  currentTime?: unknown;
};

/**
 * The options the driver passes to `animate`: the part of the DOM's `KeyframeAnimationOptions`
 * it uses, declared here so the core type-checks with no DOM library.
 */
export interface MotionAnimationOptions {
  readonly delay: number;
  readonly duration: number;
  readonly easing: string;
  readonly fill: 'both';
}

/** Something that can be animated: a DOM `Element` (through the renderer), or a test fake. */
export interface Animatable {
  animate(keyframes: MotionKeyframe[], options: MotionAnimationOptions): AnimationHandle;
}

/** How a running batch ended. */
export type BatchOutcome = 'finished' | 'cancelled';

/** The animations of one step (or one hold), controlled together. */
export interface AnimationBatch {
  /** Resolves when every animation has finished, or with 'cancelled' after `cancel`. Never rejects. */
  readonly finished: Promise<BatchOutcome>;
  pause(): void;
  resume(): void;
  /** Stop and remove every animation. The renderer then draws the frame the player chose. */
  cancel(): void;
  setRate(rate: number): void;
  /**
   * Take one more animation into the batch (P1-148): it takes the batch's rate, and pauses, resumes
   * and is cancelled with it. The batch does not wait for it.
   */
  add?(handle: BatchPart): void;
  /**
   * Call `run` when the step has played for `ms` (1x). The wait pauses, changes speed and is
   * cancelled with the batch. A driver that plays nothing has no `at`: the step ends at once.
   */
  at?(ms: number, run: () => void): void;
  /** How far the step has played, in step ms (1x), so a rate change can be accounted for. */
  readonly currentTime: number;
  /** true while paused. */
  readonly paused: boolean;
}

export interface AnimationDriver {
  /**
   * Start a step. `duration` is the step's length at 1x: the batch finishes no earlier than
   * that, even when no spec has an element to animate.
   */
  play(specs: readonly MotionSpec[], duration: number, rate: number): AnimationBatch;
  /** A pause of `ms` at 1x that is itself an animation, so it pauses and cancels like one. */
  hold(ms: number, rate: number): AnimationBatch;
}

const ALLOWED = new Set(['transform', 'opacity', 'offset', 'easing']);

/** MOT-8: refuse a keyframe that animates anything but transform and opacity. */
export function animatedPropertyError(specs: readonly MotionSpec[]): string | null {
  for (const spec of specs) {
    for (const frame of spec.keyframes) {
      for (const key of Object.keys(frame)) {
        if (!ALLOWED.has(key)) return key;
      }
    }
  }
  return null;
}
