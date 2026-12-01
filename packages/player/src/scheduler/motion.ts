// Motion tokens and player constants from the Ledger Sheet specification (P0-05,
// docs/design-language/tokens.md, "Motion" and "Player constants"). The values are copied here
// because the Web Animations API takes a duration in ms and an easing string, and cannot read a
// CSS custom property. test/motion-tokens.test.ts parses tokens.md and fails on any drift.

/** Duration tokens, in ms at 1x. */
export interface DurationTokens {
  readonly instant: number;
  readonly quick: number;
  readonly travelMin: number;
  readonly travelMax: number;
  readonly settle: number;
  readonly scene: number;
  readonly gap: number;
}

/** `--ls-motion-*` at normal motion. */
export const MOTION: DurationTokens = {
  instant: 120,
  quick: 240,
  travelMin: 320,
  travelMax: 900,
  settle: 480,
  scene: 720,
  gap: 80,
};

/** `--ls-motion-*` under reduced motion (A11Y-1, A11Y-2): no travel, nothing over 120 ms. */
export const MOTION_REDUCED: DurationTokens = {
  instant: 120,
  quick: 120,
  travelMin: 0,
  travelMax: 0,
  settle: 120,
  scene: 120,
  gap: 80,
};

/** Easing token names (`--ls-ease-*`). */
export type EasingToken = 'travel' | 'arrive' | 'stop' | 'fade';

/** `--ls-ease-*` curves at normal motion. */
export const EASING: Readonly<Record<EasingToken, string>> = {
  travel: 'cubic-bezier(0.4, 0, 0.2, 1)',
  arrive: 'cubic-bezier(0, 0, 0.2, 1)',
  stop: 'cubic-bezier(0.4, 0, 1, 1)',
  fade: 'linear',
};

/** Reduced motion: every easing is linear (tokens.md, Motion). */
export const EASING_REDUCED: Readonly<Record<EasingToken, string>> = {
  travel: 'linear',
  arrive: 'linear',
  stop: 'linear',
  fade: 'linear',
};

/** Normal motion, or the reduced-motion equivalents of A11Y-1. */
export type MotionMode = 'full' | 'reduce';

/** The playback speeds (MOT-11). A speed scales every duration and the gap. */
export const SPEEDS = [0.5, 1, 2] as const;
export type Speed = (typeof SPEEDS)[number];

/** Scene limits (NEP-31, NEP-32, PERF-1, MOT-13). */
export const NODES_MAX = 9;
export const EDGES_MAX = 12;
export const PACKETS_VISIBLE_MAX = 4;
export const PACKETS_TRAVELLING_MAX = 2;
export const SVG_ELEMENTS_MAX = 400;
export const ANIMATING_MAX = 12;
/** The 1200 by 675 scene grid (ID-2). */
export const SCENE_WIDTH = 1200;
export const SCENE_HEIGHT = 675;
/** Continuous play in reduced motion holds each step at least this long (A11Y-6). */
export const REDUCED_STEP_HOLD_MIN = 2000;

export function durations(mode: MotionMode): DurationTokens {
  return mode === 'reduce' ? MOTION_REDUCED : MOTION;
}

export function easings(mode: MotionMode): Readonly<Record<EasingToken, string>> {
  return mode === 'reduce' ? EASING_REDUCED : EASING;
}

/**
 * Packet travel time over one whole route (MOT-2): 320 ms plus twice the simulated latency,
 * clamped to 900 ms. A latency below zero cannot happen in a valid trace; it is treated as 0.
 * In reduced motion nothing travels, so the time is 0.
 */
export function travelTime(latencyMs: number, mode: MotionMode): number {
  const d = durations(mode);
  if (d.travelMax === 0) return 0;
  const latency = Math.max(0, latencyMs);
  return Math.min(d.travelMax, d.travelMin + 2 * latency);
}
