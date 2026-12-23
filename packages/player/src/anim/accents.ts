// The one hook of the motion accents (P1-148, PERF-8). The accents are a script of their own, which
// a page emits only where they fit its size: that script fills this object, and the core asks it
// for the rail badges of a frame and tells it when a step starts. Empty, the scene is the core's.
import type { StepTransition } from '../render/renderer.ts';
import type { DrawContext } from '../render/svg/context.ts';
import type { Point } from '../render/svg/edge-router.ts';
import type { VNode } from '../render/svg/vtree.ts';
import type { AnimationBatch } from './driver.ts';

/** A badge with a word in it, in scene px: the core finds its place, and it draws itself there. */
export interface BadgeLabel {
  readonly width: number;
  readonly height: number;
  /** From the rail to the badge's centre on the side it takes first: right of or below is above 0. */
  readonly across: number;
  draw(centre: Point): VNode;
}

export interface Accents {
  /** The latency and "lost" badges of a frame (NEP-34), by edge, in place of its glyph badge. */
  labels?(ctx: DrawContext): ReadonlyMap<string, BadgeLabel>;
  /**
   * A step has started: `batch` plays it on the scene of `renderer`, the player's own. The scene
   * camera (P1-147) puts its own play around the accents'.
   */
  play?: (transition: StepTransition, batch: AnimationBatch, renderer: unknown) => void;
}

export const accents: Accents = {};
