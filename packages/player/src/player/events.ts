// The events the player sends out. The core keeps its own listener lists, so it needs no DOM
// EventTarget; the <sd-player> element re-dispatches each as a CustomEvent.
import type { PlayerError } from '../errors.ts';

export interface PlayerEventMap {
  /** A trace (and lesson) loaded; the player is paused on the first frame. */
  load: { readonly steps: number };
  /** A step started to play. */
  'step-start': { readonly index: number };
  /**
   * A step finished. P0-26's checklist ticks on this. The scene shows its end frame, except in
   * continuous play in full motion, where the next step's staging replaces it in the same task
   * (#188).
   */
  'step-complete': { readonly index: number };
  /**
   * The scene moved to another scenario's timeline (#146): sent before the `seek` or
   * `step-start` that crossed into it. `player.timeline` is already the new one.
   */
  design: { readonly scenario: string; readonly position: number };
  /** The scene jumped to a position (steps completed). */
  seek: { readonly position: number };
  play: { readonly position: number };
  pause: { readonly position: number };
  /** The last step completed. */
  finish: { readonly position: number };
  speed: { readonly speed: number };
  /** A failure the player recovered from by stopping; the scene keeps its last frame. */
  error: { readonly error: PlayerError };
}

export type PlayerEventType = keyof PlayerEventMap;
export type PlayerListener<K extends PlayerEventType> = (detail: PlayerEventMap[K]) => void;

export class Emitter {
  private readonly listeners = new Map<PlayerEventType, Set<(detail: never) => void>>();

  on<K extends PlayerEventType>(type: K, listener: PlayerListener<K>): () => void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
    return () => {
      set.delete(listener);
    };
  }

  emit<K extends PlayerEventType>(type: K, detail: PlayerEventMap[K]): void {
    const set = this.listeners.get(type);
    if (!set) return;
    for (const listener of [...set]) (listener as PlayerListener<K>)(detail);
  }

  clear(): void {
    this.listeners.clear();
  }
}
