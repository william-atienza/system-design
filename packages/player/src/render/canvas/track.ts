// CANVAS TRIAL, not live (task P1-32). The clock of the canvas: one animation-frame loop moves
// each track and then draws once. A track has the part of the Web Animations API that the driver,
// the accents and the camera use, so the step runs with the same times as with SVG.
//
// The loop asks for a frame only while a track moves. While all tracks wait for their start, a
// target-less animation waits in its delay (#250), so no frame is made.
import type { AnimationHandle } from '../../anim/driver.ts';
import { documentClock } from '../../anim/waapi-driver.ts';

export interface TrackTiming {
  readonly delay?: number;
  readonly duration: number;
}

export class Loop {
  readonly #tracks = new Set<Track>();
  readonly #draw: () => void;
  #frame = 0;
  #wake: AnimationHandle | null = null;
  #dirty = false;
  /** The tracks move now, and this frame draws what they change. */
  #ticking = false;

  constructor(draw: () => void) {
    this.#draw = draw;
  }

  /** Draw in the next frame. */
  invalidate(): void {
    this.#dirty = true;
    if (!this.#ticking) this.#request();
  }

  add(track: Track): void {
    this.#tracks.add(track);
    this.#request();
  }

  remove(track: Track): void {
    this.#tracks.delete(track);
    if (this.#tracks.size === 0) this.#sleep();
  }

  now(): number {
    return document.timeline.currentTime as number;
  }

  stop(): void {
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    this.#sleep();
    this.#tracks.clear();
  }

  #sleep(): void {
    this.#wake?.cancel();
    this.#wake = null;
  }

  #request(): void {
    this.#sleep();
    this.#frame ||= requestAnimationFrame(this.#tick);
  }

  readonly #tick = (): void => {
    this.#frame = 0;
    const now = this.now();
    /** The least time to the start of a track, in ms of the page. 0: one moves now. */
    let wait = Infinity;
    this.#ticking = true;
    for (const track of this.#tracks) wait = Math.min(wait, track.tick(now));
    this.#ticking = false;
    if (this.#dirty) {
      this.#dirty = false;
      this.#draw();
    }
    if (wait === Infinity || this.#frame) return;
    if (wait < 34) this.#request();
    else {
      this.#wake = documentClock(wait - 17);
      (this.#wake as { onfinish?: unknown }).onfinish = () => {
        this.#wake = null;
        this.#request();
      };
    }
  };
}

/** One animation: `apply` gets the time in the active phase, from 0 to the duration. */
export class Track implements AnimationHandle {
  readonly finished: Promise<unknown>;
  onfinish: unknown = null;
  /** The camera gives a move new places while it runs. */
  effect: unknown = null;
  readonly #loop: Loop;
  readonly #delay: number;
  readonly #duration: number;
  readonly #apply: (time: number) => void;
  readonly #reset: (() => void) | undefined;
  #start: number | null = null;
  /** Its own time while it has no start time. */
  #held = 0;
  #rate = 1;
  #state: 'running' | 'paused' | 'finished' | 'idle' = 'running';
  #settle: () => void = () => undefined;

  /** `reset` takes the change away: `cancel` calls it. */
  constructor(loop: Loop, timing: TrackTiming, apply: (time: number) => void, reset?: () => void) {
    this.#loop = loop;
    this.#delay = timing.delay ?? 0;
    this.#duration = timing.duration;
    this.#apply = apply;
    this.#reset = reset;
    this.finished = new Promise<void>((resolve) => {
      this.#settle = resolve;
    });
    loop.add(this);
  }

  get playState(): string {
    return this.#state;
  }

  get currentTime(): number {
    return this.#start === null ? this.#held : (this.#loop.now() - this.#start) * this.#rate;
  }

  set currentTime(time: number) {
    this.#held = time;
    this.#start = null;
  }

  get startTime(): unknown {
    return this.#start;
  }

  set startTime(at: unknown) {
    this.#start = at as number;
  }

  get playbackRate(): number {
    return this.#rate;
  }

  set playbackRate(rate: number) {
    this.#hold();
    this.#rate = rate;
  }

  /** Keep the time that it has, with no start time. */
  #hold(): void {
    this.#held = this.currentTime;
    this.#start = null;
  }

  play(): void {
    if (this.#state !== 'paused') return;
    this.#state = 'running';
    this.#loop.add(this);
  }

  pause(): void {
    if (this.#state !== 'running') return;
    this.#hold();
    this.#state = 'paused';
    this.#loop.remove(this);
  }

  finish(): void {
    this.#apply(this.#duration);
    this.#end();
  }

  cancel(): void {
    this.#state = 'idle';
    this.#loop.remove(this);
    this.#reset?.();
  }

  /** Move to `now`. It gives the ms to its start, 0 while it moves and Infinity at its end. */
  tick(now: number): number {
    this.#start ??= now - this.#held / this.#rate;
    const time = (now - this.#start) * this.#rate - this.#delay;
    if (time < 0) return -time / this.#rate;
    this.#apply(Math.min(time, this.#duration));
    if (time < this.#duration) return 0;
    this.#end();
    return Infinity;
  }

  #end(): void {
    this.#state = 'finished';
    this.#loop.remove(this);
    this.#settle();
    if (typeof this.onfinish === 'function') (this.onfinish as () => void)();
  }
}
