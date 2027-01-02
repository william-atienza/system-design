// The player core: load a lesson and a trace, seek, play, pause and change speed. It owns the
// timeline and the scene and drives a renderer and an animation driver through their
// interfaces, so it runs unchanged in a browser and in Node.
//
// Position: the number of steps completed, from 0 (the first frame, before any step) to the step
// count (the end of the run). `seek(p)` shows `timeline.frames[p]`. Playing step p animates it
// and moves the position to p + 1.
//
// No timer and no animation frame: steps are sequenced by the driver's `finished` promises.
// Pausing pauses the running animations; a paused or finished player has nothing running.
//
// Part scenarios (#146): with `scenarios`, each lesson step plays the trace of its part's scenario
// (stepScenarios). Every trace has its own timeline, built at load, all with the lesson's steps,
// so a position means the same step on each; on a timeline, only the steps that play its trace
// hold events (TimelineInput.plays). The current timeline is the one of the step the scene shows:
// step p - 1 at position p, step 0 at position 0. A seek or a step that crosses to another
// scenario cuts to that timeline's frame and emits `design` first.
import { ERROR_TEXT, PlayerError } from '../errors.ts';
import { accents } from '../anim/accents.ts';
import { nullDriver } from '../anim/null-driver.ts';
import type { AnimationBatch, AnimationDriver, BatchOutcome } from '../anim/driver.ts';
import {
  nullRenderer,
  type Frame,
  type PreparedStage,
  type Renderer,
  type StepTransition,
} from '../render/renderer.ts';
import { beginStep } from '../scene/reducer.ts';
import type { SceneState } from '../scene/types.ts';
import { REDUCED_STEP_HOLD_MIN, SPEEDS, type MotionMode, type Speed } from '../scheduler/motion.ts';
import { buildTimeline, type Timeline } from '../scheduler/timeline.ts';
import type { Lesson, Trace } from '../types/index.ts';
import { stepScenarios } from '../scheduler/scenarios.ts';
import { NO_RUN_VALUES, runValueTable, type RunValueTable } from '../run-values.ts';
import { Emitter, type PlayerEventType, type PlayerListener } from './events.ts';
import { documentFrames, type FrameSource } from './frames.ts';
import { PrefetchQueue } from './prefetch.ts';

export type PlayerStatus = 'empty' | 'paused' | 'playing' | 'finished';

export interface PlayerOptions {
  readonly renderer?: Renderer;
  /** Defaults to the null driver; the <sd-player> element passes the WAAPI driver. */
  readonly driver?: AnimationDriver;
  readonly motion?: MotionMode;
  readonly speed?: Speed;
  /**
   * The frames the next step is prepared on while a step plays (P0-41 slice 4, prefetch.ts).
   * Defaults to the document timeline; null, or a host without one (Node), prefetches nothing.
   */
  readonly frames?: FrameSource | null;
}

interface Active {
  readonly kind: 'step' | 'hold';
  readonly index: number;
  readonly batch: AnimationBatch;
  /**
   * A step's active-playback account for the A11Y-6 hold (pauses excluded): the ms its finished rate segments
   * took, and where (in step ms) and at what rate the current segment began.
   */
  readonly pace: { active: number; at: number; rate: number };
}

/** Close the current rate segment of a step at step time `at` and open one at `rate`. */
function closeSegment(pace: Active['pace'], at: number, rate: number): void {
  // A driver that reports no usable time (NaN) counts as 0: the hold then falls back to the
  // step's duration at its rate (#90).
  const t = Math.max(pace.at, Number.isFinite(at) ? at : 0);
  pace.active += (t - pace.at) / pace.rate;
  pace.at = t;
  pace.rate = rate;
}

export function isSpeed(value: number): value is Speed {
  return (SPEEDS as readonly number[]).includes(value);
}

export class Player {
  readonly #emitter = new Emitter();
  #renderer: Renderer;
  #driver: AnimationDriver;
  #motion: MotionMode;
  #speed: Speed;
  #lesson: Lesson | undefined;
  #trace: Trace | null = null;
  /** Extra traces, one per scenario, that steps may play (#146). */
  #scenarios: readonly Trace[] = [];
  /** The lesson's run values as this run carries them (#173); empty at the default seed. */
  #runValues: RunValueTable = NO_RUN_VALUES;
  /** The timeline each step plays on; with no lesson, none: the one timeline plays. */
  #lines: Timeline[] = [];
  #timeline: Timeline | null = null;
  #scene: SceneState | null = null;
  #position = 0;
  #status: PlayerStatus = 'empty';
  #active: Active | null = null;
  #continuous = false;
  /** Bumped by pause, seek, load and destroy: a play loop of an older generation stops. */
  #generation = 0;
  #interrupt: () => void = () => undefined;
  /**
   * A frame not drawn yet because the next staging draws over it in the same task: the end frame
   * of the step that just finished, or the frame of the scenario a step switches to.
   */
  #endFrame: Frame | null = null;
  #interrupted: Promise<'interrupted'> = this.#nextInterrupt();
  /** Step p + 1, prepared while step p plays (P0-41 slice 4). Only that step is ever queued. */
  readonly #prefetch: PrefetchQueue;
  /**
   * Compare mode's one clock (P1-24): in play, before step `index` begins, the loop waits for the
   * promise this returns, if any. A pause, seek or load ends the wait. Null: no wait.
   */
  gate: ((index: number) => Promise<void> | undefined) | null = null;
  /**
   * The hold of a predict question (P1-143, PRD-10, PRD-11): true while the page holds the player
   * at the end of a step. Asked with `request: false` after a step completes (and after `step-complete`),
   * it stops continuous play there as a pause; asked with `request: true` when a call to step or play would
   * advance, it refuses the call. The site script owns the answer; the player knows nothing else.
   */
  hold: ((ask: { request: boolean }) => boolean) | null = null;

  constructor(options: PlayerOptions = {}) {
    this.#renderer = options.renderer ?? nullRenderer;
    this.#driver = options.driver ?? nullDriver;
    this.#motion = options.motion ?? 'full';
    this.#speed = options.speed ?? 1;
    this.#prefetch = new PrefetchQueue(
      options.frames === undefined ? documentFrames() : options.frames,
      () => this.#generation,
    );
  }

  // ---- state ----

  get status(): PlayerStatus {
    return this.#status;
  }
  /** Steps completed: 0 is the first frame, `stepCount` the end of the run. */
  get position(): number {
    return this.#position;
  }
  /**
   * The step the card shows, 0-based, or -1 before the first step. While a step is in progress
   * (playing, or paused in the middle of it) that is the step itself, whose position has not
   * advanced yet; otherwise it is the last completed step, position - 1.
   */
  get shownStep(): number {
    return this.#active?.kind === 'step' ? this.#active.index : this.#position - 1;
  }
  /** Whether play is continuous (the site's hold reads it when a step completes, to resume it). */
  get continuous(): boolean {
    return this.#continuous;
  }
  get stepCount(): number {
    return this.#timeline?.steps.length ?? 0;
  }
  get speed(): Speed {
    return this.#speed;
  }
  get motion(): MotionMode {
    return this.#motion;
  }
  get timeline(): Timeline | null {
    return this.#timeline;
  }
  /** The timeline step `index` plays on: its part's scenario, else the default trace. */
  timelineAt(index: number): Timeline | null {
    return this.#lines[index] ?? this.#timeline;
  }
  /** The scenario of the current timeline, from its trace. */
  get scenario(): string | null {
    return this.#timeline?.checked.trace.scenario ?? null;
  }
  get lesson(): Lesson | undefined {
    return this.#lesson;
  }
  /** The default trace, then the scenario traces, as loaded. */
  get traces(): readonly Trace[] {
    return this.#trace ? [this.#trace, ...this.#scenarios] : [];
  }
  /**
   * The run's value for each run value the lesson declares (P0-82, #173): the literal its cards
   * use, to the value the loaded traces carry. Only values that differ are in it, so at the
   * default seed it is empty. The shell shows it in the card text with `swapRunValues`.
   */
  get runValues(): RunValueTable {
    return this.#runValues;
  }
  /** The scene the renderer shows at the current position (between steps). */
  get scene(): SceneState | null {
    return this.#scene;
  }

  on<K extends PlayerEventType>(type: K, listener: PlayerListener<K>): () => void {
    return this.#emitter.on(type, listener);
  }

  // ---- loading ----

  /**
   * Load a lesson and its trace together. `scenarios` are more traces, named by their `scenario`:
   * a step whose part names one of them plays it (#146). Throws a PlayerError and keeps the old
   * state on failure.
   */
  load(input: {
    readonly lesson?: Lesson | undefined;
    readonly trace: Trace;
    readonly scenarios?: readonly Trace[] | undefined;
  }): void {
    this.#setup(input.lesson, input.trace, input.scenarios ?? [], this.#motion, 0);
    this.#emitter.emit('load', { steps: this.stepCount });
  }

  /** Set the lesson. If a trace is loaded, the timelines are rebuilt for it. */
  loadLesson(lesson: Lesson): void {
    if (this.#trace) this.load({ lesson, trace: this.#trace, scenarios: this.#scenarios });
    else this.#lesson = lesson;
  }

  /**
   * Load one trace for the current lesson, if any (a re-run after a fault or seed change). The
   * extra scenario traces stay, so each part keeps its own scenario (#167, #173).
   */
  loadTrace(trace: Trace): void {
    this.load({ lesson: this.#lesson, trace, scenarios: this.#scenarios });
  }

  /** Swap the renderer (the element attaches the SVG renderer once it is connected). */
  setRenderer(renderer: Renderer): void {
    this.#stopActive();
    this.#prefetch.clear();
    this.#renderer.destroy();
    this.#renderer = renderer;
    if (this.#timeline) this.#show(this.#position);
  }

  /** Switch between normal and reduced motion. Rebuilds the timeline and keeps the position. */
  setMotion(motion: MotionMode, driver?: AnimationDriver): void {
    if (driver) this.#driver = driver;
    if (motion === this.#motion && !driver) return;
    this.#motion = motion;
    if (!this.#trace) return;
    this.#setup(this.#lesson, this.#trace, this.#scenarios, motion, this.#position);
  }

  // ---- transport ----

  /** Show the scene after `position` steps, paused. Never re-simulates: it reads a frame. */
  seek(position: number): void {
    const timeline = this.#require();
    if (!Number.isInteger(position) || position < 0 || position > timeline.steps.length) {
      throw new PlayerError(
        'invalid-call',
        ERROR_TEXT
          ? `seek position must be an integer from 0 to ${String(timeline.steps.length)}`
          : '',
      );
    }
    this.#stopActive();
    // A seek (a scrub, Previous) stages on demand: nothing prepared survives it.
    this.#prefetch.clear();
    this.#switch(position > 0 ? position - 1 : 0, position);
    this.#status = position >= timeline.steps.length ? 'finished' : 'paused';
    this.#emitter.emit('seek', { position });
  }

  /** Seek to the marker's step start, or throw `invalid-call` for a marker not in the trace. */
  seekMarker(marker: string): void {
    const step = this.#require().markers.get(marker);
    if (step === undefined)
      throw new PlayerError('invalid-call', ERROR_TEXT ? `no marker ${marker} in the trace` : '');
    this.seek(step);
  }

  /** Play continuously to the end. Resolves when playback stops: finished, paused or seeked. */
  play(): Promise<void> {
    return this.#start(true);
  }

  /** Play one step, then pause (MOT-12: step by step is the default). */
  step(): Promise<void> {
    return this.#start(false);
  }

  /** Pause at once. The running animations are paused where they are; nothing keeps running. */
  pause(): void {
    if (this.#status !== 'playing') return;
    this.#drawEndFrame();
    this.#active?.batch.pause();
    this.#bump();
    this.#status = 'paused';
    this.#emitter.emit('pause', { position: this.#position });
  }

  setSpeed(speed: number): void {
    if (!isSpeed(speed)) {
      throw new PlayerError(
        'invalid-call',
        ERROR_TEXT ? `speed must be one of ${SPEEDS.join(', ')}` : '',
      );
    }
    this.#speed = speed;
    // A running A11Y-6 hold is active playback time and keeps rate 1.
    if (this.#active?.kind === 'step') {
      closeSegment(this.#active.pace, this.#active.batch.currentTime, speed);
      this.#active.batch.setRate(speed);
    }
    this.#emitter.emit('speed', { speed });
  }

  /**
   * Call `run` when the step that plays now reaches `ms` (1x): a region then shows a state at its
   * event. In reduced motion the scene has the end of the step from its start, so it calls
   * `run` at once. A step that ends or is left before that time does not call it, so a region draws the end
   * of a step too.
   */
  at(ms: number, run: () => void): void {
    if (this.#motion === 'full') this.#active?.batch.at?.(ms, run);
    else run();
  }

  destroy(): void {
    this.#endFrame = null;
    this.#stopActive();
    this.#prefetch.clear();
    this.#renderer.destroy();
    this.#renderer = nullRenderer;
    this.#timeline = null;
    this.#scene = null;
    this.#status = 'empty';
    this.#emitter.clear();
  }

  // ---- internals ----

  #require(): Timeline {
    if (!this.#timeline)
      throw new PlayerError('invalid-call', ERROR_TEXT ? 'no trace is loaded' : '');
    return this.#timeline;
  }

  #nextInterrupt(): Promise<'interrupted'> {
    return new Promise((resolve) => {
      this.#interrupt = () => {
        resolve('interrupted');
      };
    });
  }

  #bump(): void {
    // Every bump leaves play or restarts it: no unit runs until a step schedules it again.
    this.#prefetch.pause();
    this.#generation += 1;
    this.#interrupt();
    this.#interrupted = this.#nextInterrupt();
  }

  #stopActive(): void {
    this.#active?.batch.cancel();
    this.#active = null;
    this.#bump();
  }

  /**
   * Build one timeline per trace a step plays, and the default's, then show `position`. A
   * failure throws before anything changes. The default trace wins over an extra trace of the
   * same scenario.
   */
  #setup(
    lesson: Lesson | undefined,
    trace: Trace,
    scenarios: readonly Trace[],
    motion: MotionMode,
    position: number,
  ): void {
    const byId = new Map([...scenarios, trace].map((t) => [t.scenario, t] as const));
    const traces = stepScenarios(lesson).map(
      (id) => (id === null ? undefined : byId.get(id)) ?? trace,
    );
    const built = new Map<Trace, Timeline>();
    for (const t of [trace, ...traces])
      if (!built.has(t))
        built.set(
          t,
          buildTimeline({ trace: t, lesson, motion, plays: traces.map((x) => x === t) }),
        );
    this.#stopActive();
    // New timelines: no preparation keyed on the old ones can be used.
    this.#prefetch.clear();
    this.#lesson = lesson;
    this.#trace = trace;
    this.#scenarios = scenarios;
    this.#runValues = runValueTable(lesson?.run_values, [...byId.values()]);
    this.#lines = traces.map((t) => built.get(t) as Timeline);
    this.#timeline = built.get(trace) as Timeline;
    const p = Math.min(position, this.stepCount);
    this.#timeline = this.timelineAt(p > 0 ? p - 1 : 0);
    this.#show(p);
    this.#status = p >= this.stepCount ? 'finished' : 'paused';
  }

  /**
   * Show `position` on the timeline of step `index`. When that is another scenario's timeline,
   * the scene cuts to its frame and `design` goes out before the caller's own event. With `draw`
   * false the frame is kept undrawn (see #show).
   */
  #switch(index: number, position: number, draw = true): void {
    const next = this.timelineAt(index) ?? this.#require();
    const changed = next !== this.#timeline;
    this.#timeline = next;
    this.#show(position, draw);
    if (changed) this.#emitter.emit('design', { scenario: next.checked.trace.scenario, position });
  }

  #frame(position: number): SceneState {
    const timeline = this.#require();
    const scene = timeline.frames[position];
    if (!scene)
      throw new PlayerError('invalid-call', ERROR_TEXT ? `no frame ${String(position)}` : '');
    return scene;
  }

  /** Draw the end frame that a step left undrawn, if any (#188). */
  #drawEndFrame(): void {
    const frame = this.#endFrame;
    this.#endFrame = null;
    if (frame) this.#renderer.render(frame);
  }

  /**
   * Move to `position` and draw its frame. With `draw` false the frame is kept as the undrawn
   * frame instead, for a caller that draws over it in the same task: every way out that does not
   * draw over it draws it (#drawEndFrame).
   */
  #show(position: number, draw = true): void {
    this.#endFrame = null;
    const timeline = this.#require();
    this.#position = position;
    this.#scene = this.#frame(position);
    const frame: Frame = {
      spec: timeline.spec,
      state: this.#scene,
      motion: this.#motion,
      step: position > 0 ? (timeline.steps[position - 1] ?? null) : null,
    };
    if (draw) this.#renderer.render(frame);
    else this.#endFrame = frame;
  }

  #start(continuous: boolean): Promise<void> {
    const timeline = this.#require();
    if (this.hold?.({ request: true })) return Promise.resolve();
    if (this.#status === 'playing') {
      this.#continuous = continuous;
      return Promise.resolve();
    }
    if (this.#position >= timeline.steps.length && !this.#active) return Promise.resolve();
    this.#continuous = continuous;
    this.#bump();
    this.#status = 'playing';
    this.#emitter.emit('play', { position: this.#position });
    return this.#loop(this.#generation);
  }

  #beginStep(index: number): Active | null {
    // A step of another scenario starts from that scenario's frame (#146). The staging below draws
    // over that frame in this same task, before anything paints, so it is kept undrawn, as a step's
    // end frame is (#188): building and patching a whole scene nobody sees was most of the commit
    // frame at a scenario switch (#234). A staging that fails draws it (#fail).
    if (this.timelineAt(index) !== this.#timeline) this.#switch(index, index, false);
    const timeline = this.#require();
    const step = timeline.steps[index];
    const scene = this.#scene;
    if (!step || !scene) return null;
    // Prepared while the last step played, if it was (P0-41 slice 4); otherwise built here, on
    // demand: after a seek, a load, a pause before it was queued, or with no frame source.
    const prepared = this.#prefetch.take(timeline, index);
    const transition: StepTransition = prepared?.transition ?? {
      timeline,
      step,
      before: beginStep(scene, index),
      after: this.#frame(index + 1),
      motion: this.#motion,
    };
    try {
      const specs = prepared
        ? this.#renderer.stage(transition, prepared)
        : this.#renderer.stage(transition);
      // The staging drew over the last step's end frame.
      this.#endFrame = null;
      const batch = this.#driver.play(specs, step.duration, this.#speed);
      accents.play?.(transition, batch, this.#renderer);
      // Before the event: a region that hears it can wait for a time of this step (`at`).
      const active = (this.#active = {
        kind: 'step',
        index,
        batch,
        pace: { active: 0, at: 0, rate: this.#speed },
      });
      this.#emitter.emit('step-start', { index });
      this.#prefetchNext(index);
      return active;
    } catch (e) {
      this.#fail(e);
      return null;
    }
  }

  /**
   * While step `index` plays, prepare step `index + 1`, and only that step, on its own timeline.
   * Its scene before is that timeline's frame, which play shows at the end of the step before, and
   * from which a step of another scenario starts (#146).
   */
  #prefetchNext(index: number): void {
    const next = index + 1;
    const timeline = this.timelineAt(next);
    const renderer = this.#renderer;
    if (this.#status !== 'playing' || !timeline || next >= timeline.steps.length) return;
    if (!renderer.prepare) return;
    const motion = this.#motion;
    this.#prefetch.schedule(timeline, next, this.#generation, (): PreparedStage | undefined => {
      const step = timeline.steps[next];
      const before = timeline.frames[next];
      const after = timeline.frames[next + 1];
      // The renderer or the motion changed without a bump: nothing to prepare.
      if (!step || !before || !after || renderer !== this.#renderer || motion !== this.#motion)
        return undefined;
      return renderer.prepare?.({
        timeline,
        step,
        before: beginStep(before, next),
        after,
        motion,
      });
    });
  }

  #fail(e: unknown): void {
    this.#status = 'paused';
    this.#bump();
    const error =
      e instanceof PlayerError
        ? e
        : new PlayerError('invalid-call', e instanceof Error ? e.message : 'failure');
    this.#show(this.#position);
    this.#emitter.emit('error', { error });
  }

  async #loop(generation: number): Promise<void> {
    try {
      await this.#steps(generation);
    } finally {
      // However the loop ends, the scene shows the frame of the position it stopped at.
      if (generation === this.#generation) this.#drawEndFrame();
    }
  }

  async #steps(generation: number): Promise<void> {
    while (generation === this.#generation) {
      let active = this.#active;
      if (!active) {
        if (this.#position >= this.stepCount) {
          this.#drawEndFrame();
          this.#status = 'finished';
          this.#emitter.emit('finish', { position: this.#position });
          return;
        }
        const wait = this.gate?.(this.#position);
        if (wait) {
          // The other side is not ready: show this step's end while waiting (#188 kept it undrawn).
          this.#drawEndFrame();
          await Promise.race([wait, this.#interrupted]);
          if (generation !== this.#generation) return;
        }
        active = this.#beginStep(this.#position);
        if (!active) return;
      } else if (active.batch.paused) {
        active.batch.resume();
        // Resumed mid-step: carry on preparing the next step, keeping what is built.
        this.#prefetchNext(active.index);
      }
      const outcome: BatchOutcome | 'interrupted' = await Promise.race([
        active.batch.finished,
        this.#interrupted,
      ]);
      if (generation !== this.#generation || outcome !== 'finished') return;
      this.#active = null;
      if (active.kind === 'hold') continue;
      const timeline = this.#require();
      // The same precomputed frame that a seek reads, so a seek after play never jumps, and what the
      // next step's staging drew from it is drawn again as it is (#250, render/svg/reuse.ts).
      this.#scene = this.#frame(active.index + 1);
      this.#position = active.index + 1;
      const step = timeline.steps[active.index] ?? null;
      // In continuous play in full motion the next step's staging replaces this end frame in the
      // same task, before anything paints: drawing it would be work nobody sees, and the elements
      // it removes the staging adds back (#188). It is kept, and drawn on every other way out.
      this.#endFrame = {
        spec: timeline.spec,
        state: this.#scene,
        motion: this.#motion,
        step,
      };
      if (!this.#continuous || this.#motion !== 'full') this.#drawEndFrame();
      this.#emitter.emit('step-complete', { index: active.index });
      if (this.#position >= timeline.steps.length) {
        this.#drawEndFrame();
        this.#prefetch.pause();
        this.#status = 'finished';
        this.#emitter.emit('finish', { position: this.#position });
        return;
      }
      if (this.hold?.({ request: false })) this.#continuous = false;
      if (!this.#continuous) {
        this.#drawEndFrame();
        this.#prefetch.pause();
        this.#status = 'paused';
        this.#emitter.emit('pause', { position: this.#position });
        return;
      }
      if (this.#motion === 'reduce' && step) {
        // A11Y-6: in reduced motion, continuous play holds each step at least 2 seconds of active
        // playback time (pauses excluded). The step's active playback time is the sum of each
        // rate segment's step ms over its rate,
        // so a speed change during the step counts; the hold is a minimum and does not scale.
        closeSegment(active.pace, step.duration, active.pace.rate);
        const rest = Math.max(0, REDUCED_STEP_HOLD_MIN - active.pace.active);
        if (rest > 0)
          this.#active = {
            kind: 'hold',
            index: active.index,
            batch: this.#driver.hold(rest, 1),
            pace: { active: 0, at: 0, rate: 1 },
          };
      }
    }
  }
}
