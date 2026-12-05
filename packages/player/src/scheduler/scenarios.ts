// Which scenario each lesson step plays (P0-30 follow-up, #146; P0-82, #161, #166). A lesson tells
// its story on more than one design: the naive and break parts run the naive scenario, the fix part
// the fixed one, and any part may name a scenario of its own. The rule lives in one place, `sdc
// build` (crates/sdc/src/build/bind.rs, `played_scenario`), which writes the answer into
// lesson.json as `steps[].scenario`. This module only reads it, so the site build (which embeds
// the traces) and the player (which plays them) cannot disagree with the build that checked each
// step's marker against that trace. See docs/player-architecture.md, "Part scenarios".
import type { Lesson } from '../types/index.ts';

/** A step as `sdc build` writes it: the lesson's step, plus the scenario its part plays. */
interface PlayedStep {
  readonly id: string;
  readonly scenario?: string;
}

/**
 * The scenario of each step, in step order, as the build resolved it. A step with none (a
 * lesson.json written before P0-82, or a hand-made fixture) gives null: the host's default trace
 * plays. No lesson gives no steps.
 */
export function stepScenarios(
  lesson: Lesson | { readonly steps: readonly PlayedStep[] } | undefined,
): (string | null)[] {
  if (!lesson) return [];
  return (lesson.steps as readonly PlayedStep[]).map((s) => s.scenario ?? null);
}

/**
 * How the learner hears a design. Only the naive, break and fix parts name the design a scenario
 * runs, and the naive and break parts both run the naive design, so a scenario is the fixed design
 * when the fix part names it, else the naive design.
 */
export function designName(lesson: Lesson | undefined, scenario: string): string {
  return lesson?.parts.fix?.scenario === scenario ? 'the fixed design' : 'the naive design';
}
