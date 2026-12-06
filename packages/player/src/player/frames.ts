// A step change split over frames (#188, P0-41 slice 3). At a step change in play, the scene
// draws the step's end and stages the next one in the frame where the step ends; the card draws
// in the next frame, and the timeline and the invariant bar in the frame after (STEP_FRAMES). Each
// frame then holds one region's script, style, layout and paint instead of all four.
//
// Only the events of a step in play wait: `step-complete`, `step-start` and `design` while the
// player is playing. Any other event (seek, pause, finish, load and the rest) first runs every
// call still waiting, in order, then is delivered at once, so a player that stops leaves no frame
// pending and the idle check stays clean (no animation frame is requested while paused).
import type { Player } from './player.ts';
import type { PlayerEventMap, PlayerEventType, PlayerListener } from './events.ts';

/** The frame, after the one where a step changes, in which each region draws its part. */
export const STEP_FRAMES = { card: 1, timeline: 2, bar: 2 } as const;

/** Events that may wait for a later frame while the player plays. */
const WAITING: ReadonlySet<PlayerEventType> = new Set(['step-complete', 'step-start', 'design']);

/** How the queue waits for the next frame; a host without one runs everything at once. */
export interface FrameSource {
  request(callback: () => void): number;
  cancel(handle: number): void;
}

/**
 * The part of the Web Animations API the frame source uses, read off the global object, so the
 * player core (tsconfig.core.json, no DOM types) can hold a frame source too (P0-41 slice 4).
 */
interface FrameAnimation {
  readonly finished: Promise<unknown>;
  play(): void;
  cancel(): void;
}
interface FrameGlobals {
  readonly Animation?: new (effect: unknown, timeline: unknown) => FrameAnimation;
  readonly KeyframeEffect?: new (
    target: null,
    keyframes: [],
    options: { duration: number; fill: 'none' },
  ) => unknown;
  readonly document?: { readonly timeline: unknown };
}

/**
 * The next frame, by the document timeline: a target-less 1 ms animation finishes at the next
 * animation update, as the driver's step clock does. No timer and no animation-frame callback.
 */
export function documentFrames(): FrameSource | null {
  const g = globalThis as unknown as FrameGlobals;
  const Anim = g.Animation;
  const Effect = g.KeyframeEffect;
  const doc = g.document;
  if (typeof Anim !== 'function' || typeof Effect !== 'function' || doc === undefined) {
    return null;
  }
  const running = new Map<number, FrameAnimation>();
  let next = 1;
  return {
    request(callback) {
      const handle = next++;
      const animation = new Anim(new Effect(null, [], { duration: 1, fill: 'none' }), doc.timeline);
      running.set(handle, animation);
      animation.finished.then(
        () => {
          if (running.delete(handle)) callback();
        },
        () => undefined,
      );
      animation.play();
      return handle;
    },
    cancel(handle) {
      running.get(handle)?.cancel();
      running.delete(handle);
    },
  };
}

/** Calls that wait a given number of frames, run in the order they were due and queued. */
export class FrameQueue {
  readonly #source: FrameSource | null;
  #items: { frames: number; run: () => void }[] = [];
  #handle: number | null = null;

  constructor(source: FrameSource | null = documentFrames()) {
    this.#source = source;
  }

  /** Calls still waiting. */
  get pending(): number {
    return this.#items.length;
  }

  /** Run `run` after `frames` frames; at once when there is no frame source or `frames` is 0. */
  later(frames: number, run: () => void): void {
    if (this.#source === null || frames <= 0) {
      this.flush();
      run();
      return;
    }
    this.#items.push({ frames, run });
    this.#handle ??= this.#source.request(this.#tick);
  }

  /** Run every waiting call now, in order, and drop the frame request. */
  flush(): void {
    if (this.#handle !== null) this.#source?.cancel(this.#handle);
    this.#handle = null;
    this.#drain(Infinity);
  }

  readonly #tick = (): void => {
    this.#handle = null;
    for (const item of this.#items) item.frames -= 1;
    this.#drain(0);
    if (this.#items.length > 0) this.#handle = this.#source?.request(this.#tick) ?? null;
  };

  /** Run the calls due by `upTo` frames left, earliest due first, queue order among equals. */
  #drain(upTo: number): void {
    while (this.#items.length > 0) {
      let next = -1;
      for (let i = 0; i < this.#items.length; i++) {
        const item = this.#items[i];
        if (
          item &&
          item.frames <= upTo &&
          (next < 0 || item.frames < (this.#items[next]?.frames ?? 0))
        )
          next = i;
      }
      if (next < 0) return;
      const [item] = this.#items.splice(next, 1);
      item?.run();
    }
  }
}

/** What a region reads of the player, as it was when a step's event was sent. */
const SNAPSHOT = ['position', 'timeline', 'stepCount', 'status', 'scene', 'scenario'] as const;
type Snapshot = Partial<Record<(typeof SNAPSHOT)[number], unknown>>;

/**
 * The player as a region sees it: the same player, whose step events reach that region's
 * listeners `frames` frames late while it plays (STEP_FRAMES). While a late listener runs, the
 * player reads as it was when the event was sent: by then the next step may have moved the scene
 * to another scenario's timeline (#146), and the region must draw the step it was told about.
 */
export function inFrame(player: Player, queue: FrameQueue, frames: number): Player {
  let then: Snapshot | null = null;
  const on = <K extends PlayerEventType>(type: K, listener: PlayerListener<K>): (() => void) =>
    player.on(type, (detail: PlayerEventMap[K]) => {
      if (WAITING.has(type) && player.status === 'playing') {
        const seen: Snapshot = {};
        for (const key of SNAPSHOT) seen[key] = player[key];
        queue.later(frames, () => {
          then = seen;
          try {
            listener(detail);
          } finally {
            then = null;
          }
        });
        return;
      }
      queue.flush();
      listener(detail);
    });
  return new Proxy(player, {
    get(target, key) {
      if (key === 'on') return on;
      if (then !== null && typeof key === 'string' && key in then) {
        return then[key as keyof Snapshot];
      }
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === 'function'
        ? (value as (...a: unknown[]) => unknown).bind(target)
        : value;
    },
  });
}
