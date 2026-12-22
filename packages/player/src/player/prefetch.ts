// The next step, worked out while a step plays (P0-41 slice 4, #201). At a step change in play,
// the scene's staging used to build the next step's stage tree and keyframes in the frame where
// the last step ends. The player now asks the renderer to `prepare` step p + 1 once step p has
// started, and this queue runs that preparation one unit per frame, on the same FrameSource as the
// region queue (frames.ts): no timer and no idle callback (MOT-7). The commit frame then only
// patches and binds (`stage(transition, prepared)`). With the SVG renderer in a browser, a third unit
// builds the animations' effects, so the commit only plays them (#234), and a last unit builds the
// elements that the step adds, so the commit only puts them in place.
//
// Bounds: at most PREFETCH_ENTRIES entries, and one unit in flight (one frame request at a time).
// Latest wins (#209): an entry carries the player's generation when it was queued, and a unit whose
// generation is no longer the player's is dropped with its whole entry. Paused, the queue requests
// no frame (`pause` cancels the request and keeps what is built), so the idle check stays clean.
// With no frame source (Node) nothing is prefetched and every step stages on demand.
import type { PreparedStage } from '../render/renderer.ts';
import type { Timeline } from '../scheduler/timeline.ts';
import { STEP_FRAMES, type FrameSource } from './frames.ts';

/** The most entries the queue holds. */
export const PREFETCH_ENTRIES = 2;

/**
 * Frames after `schedule` before the first unit runs: past the frames in which the card, the
 * timeline and the bar draw a step change (STEP_FRAMES), so no unit lands on a region's frame.
 */
export const PREFETCH_DELAY = Math.max(...Object.values(STEP_FRAMES)) + 1;

interface Entry {
  /** The timeline of the step, `timelineAt(index)`: rebuilt by every load and motion change. */
  readonly timeline: Timeline;
  readonly index: number;
  generation: number;
  /** Builds the preparation: the first unit. Null once it has run. */
  make: (() => PreparedStage | undefined) | null;
  prepared: PreparedStage | null;
}

export class PrefetchQueue {
  readonly #source: FrameSource | null;
  readonly #current: () => number;
  #entries: Entry[] = [];
  #handle: number | null = null;
  #wait = 0;

  /** `current` reads the player's generation; a unit of another generation is dropped. */
  constructor(source: FrameSource | null, current: () => number) {
    this.#source = source;
    this.#current = current;
  }

  /** The step indexes held, oldest first. */
  get indexes(): readonly number[] {
    return this.#entries.map((e) => e.index);
  }

  /** True while a frame is requested for the next unit. */
  get requested(): boolean {
    return this.#handle !== null;
  }

  /**
   * Prepare step `index` of `timeline`, a unit per frame, from PREFETCH_DELAY frames on. `make`
   * builds the preparation (it runs as the first unit, never here). An entry for the same step is
   * kept and takes the new generation. Does nothing without a frame source.
   */
  schedule(
    timeline: Timeline,
    index: number,
    generation: number,
    make: () => PreparedStage | undefined,
  ): void {
    if (this.#source === null) return;
    let entry = this.#find(timeline, index);
    if (entry) entry.generation = generation;
    else {
      entry = { timeline, index, generation, make, prepared: null };
      this.#entries.push(entry);
      while (this.#entries.length > PREFETCH_ENTRIES) this.#entries.shift();
    }
    this.#stop();
    if (entry.prepared?.done !== true) {
      this.#wait = PREFETCH_DELAY;
      this.#handle = this.#source.request(this.#tick);
    }
  }

  /** The preparation of step `index` of `timeline`, if one was made; it leaves the queue. */
  take(timeline: Timeline, index: number): PreparedStage | undefined {
    const entry = this.#find(timeline, index);
    if (!entry) return undefined;
    this.#entries = this.#entries.filter((e) => e !== entry);
    return entry.prepared ?? undefined;
  }

  /** Request no more frames; what is built stays. */
  pause(): void {
    this.#stop();
  }

  /** Request no more frames and drop every entry. */
  clear(): void {
    this.#stop();
    this.#entries = [];
  }

  #find(timeline: Timeline, index: number): Entry | undefined {
    return this.#entries.find((e) => e.timeline === timeline && e.index === index);
  }

  #stop(): void {
    if (this.#handle !== null) this.#source?.cancel(this.#handle);
    this.#handle = null;
  }

  readonly #tick = (): void => {
    this.#handle = null;
    if (this.#wait > 1) {
      this.#wait -= 1;
      this.#handle = this.#source?.request(this.#tick) ?? null;
      return;
    }
    this.#wait = 0;
    const entry = this.#entries.find((e) => e.prepared?.done !== true);
    if (!entry) return;
    if (entry.generation !== this.#current()) {
      // Latest wins: a unit queued before a pause, seek or load is dropped whole.
      this.#entries = this.#entries.filter((e) => e !== entry);
      return;
    }
    if (entry.make) {
      const make = entry.make;
      entry.make = null;
      const prepared = make();
      if (prepared === undefined) {
        this.#entries = this.#entries.filter((e) => e !== entry);
        return;
      }
      entry.prepared = prepared;
    } else {
      entry.prepared?.advance();
    }
    if (entry.prepared?.done !== true) this.#handle = this.#source?.request(this.#tick) ?? null;
  };
}
