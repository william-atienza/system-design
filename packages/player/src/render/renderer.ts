// The renderer interface. P0-24 implements it for SVG; P0-21 runs that implementation in Node.
// The player core calls only these methods, so the core never touches the DOM itself.
import type { MotionMode } from '../scheduler/motion.ts';
import type { Timeline, TimelineStep } from '../scheduler/timeline.ts';
import type { SceneSpec, SceneState } from '../scene/types.ts';
import type { Animatable, MotionKeyframe, MotionTiming } from '../anim/driver.ts';

/** Everything needed to draw one still frame. */
export interface Frame {
  readonly spec: SceneSpec;
  readonly state: SceneState;
  readonly motion: MotionMode;
  /** The step the frame belongs to, or null for the first frame before any step. */
  readonly step: TimelineStep | null;
}

/** One step about to play: the scene before it (step already begun) and after it. */
export interface StepTransition {
  readonly timeline: Timeline;
  readonly step: TimelineStep;
  /** The scene at the start of the step, after `beginStep`. */
  readonly before: SceneState;
  /** The scene at the end of the step. */
  readonly after: SceneState;
  readonly motion: MotionMode;
}

/** One element's animation for one intent: transform and opacity keyframes only (MOT-8). */
export interface MotionSpec {
  /** The index of the intent in `step.intents` that this animation draws. */
  readonly intent: number;
  readonly target: Animatable;
  readonly keyframes: readonly MotionKeyframe[];
  readonly timing: MotionTiming;
}

/**
 * A step's staging, worked out ahead of the step (P0-41 slice 4), in small units: what `stage`
 * needs and can have before its frame, with nothing drawn. Opaque to the player, which only runs
 * its units and hands it back to `stage`.
 */
export interface PreparedStage {
  /** The transition it was prepared for. */
  readonly transition: StepTransition;
  /** True once every unit has run. */
  readonly done: boolean;
  /** Run the next unit of work; false when there was none left. */
  advance(): boolean;
}

export interface Renderer {
  /** Draw a still frame, replacing whatever is drawn. Used for load, seek and each step's end. */
  render(frame: Frame): void;
  /**
   * Prepare a step for animation: draw what the step needs on screen at its start (including
   * packets that will appear and later leave) and return one MotionSpec per animated element.
   * The returned specs are played by the animation driver; afterwards the player calls `render`
   * with the end frame.
   */
  stage(transition: StepTransition, prepared?: PreparedStage): readonly MotionSpec[];
  /**
   * Start the work of `stage` for a later step, to run a unit at a time (P0-41 slice 4). No unit
   * changes the scene; one may build elements that `stage` then puts in place.
   * `stage(transition, prepared)` runs the units it cannot do without, then draws and binds. It
   * ignores a preparation made for other renderer options. A renderer without it stages directly.
   */
  prepare?(transition: StepTransition): PreparedStage;
  /** Release DOM nodes and references. */
  destroy(): void;
}

/** A renderer that draws nothing. The core's default until a renderer is attached. */
export const nullRenderer: Renderer = {
  render(): void {
    /* draws nothing */
  },
  stage(): readonly MotionSpec[] {
    return [];
  },
  destroy(): void {
    /* holds nothing */
  },
};
