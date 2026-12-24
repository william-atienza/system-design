// Which scenario each lesson step plays (P0-30 follow-up, #146; P0-82, #161, #166). A lesson tells
// its story on more than one design: the naive and break parts run the naive scenario, the fix part
// the fixed one, and any part may name a scenario of its own. The rule lives in one place, `sdc
// build` (crates/sdc/src/build/bind.rs, `played_scenario`), which writes the answer into
// lesson.json as `steps[].scenario`. This module only reads it, so the site build (which embeds
// the traces) and the player (which plays them) cannot disagree with the build that checked each
// step's marker against that trace. See docs/player-architecture.md, "Part scenarios".
import { words } from '../scene/vocabulary.ts';
import type { LessonJson } from '../generated/lesson-v1.ts';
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
 * How the learner hears a design. The fix part's scenario is the fixed design. Any other scenario
 * is named by where the lesson first plays it, against the first fix step (P1-18.B2):
 * - before it, the naive design, also when an alternative keeps that run ("reconcile later");
 * - else an alternative of part 5 by its id, hyphens as spaces ("the unique reference design");
 * - after it, the fixed design: a second run of the fix, such as another fault or a bad input.
 * The rule looks at the place only: a second run of the fix that a step plays before the first fix
 * step would be called the naive design. No lesson does that.
 * A scenario that no step plays, and a lesson with no fix part, keep "the naive design".
 *
 * A lesson can give a scenario its own name (P1-105): `design_names.en.<scenario>` of lesson.json,
 * from the `## Designs` section of the steps file. That name replaces the rule above. The player's
 * own sentences are English, so it reads the English names.
 */
export function designName(lesson: Lesson | undefined, scenario: string): string {
  const own = (lesson as Pick<LessonJson, 'design_names'> | undefined)?.design_names?.en?.[
    scenario
  ];
  if (own) return own;
  if (lesson?.parts.fix?.scenario === scenario) return 'the fixed design';
  const fix = lesson?.steps.findIndex((s) => s.part === 'fix') ?? -1;
  const at = stepScenarios(lesson).indexOf(scenario);
  if (at < 0 || at > fix) {
    const alternative = lesson?.parts.alternatives?.designs.find((d) => d.scenario === scenario);
    if (alternative) return `the ${words(alternative.id)} design`;
    if (at >= 0 && fix >= 0) return 'the fixed design';
  }
  return 'the naive design';
}

/**
 * A design's name as a heading or a side of compare mode (P1-24): "Fixed design". It is the name
 * with no "the " at its start, and with a capital: "JSON with a schema", "Longer wait".
 */
export function sideName(lesson: Lesson | undefined, scenario: string): string {
  const name = designName(lesson, scenario).replace(/^the /, '');
  return name.charAt(0).toUpperCase() + name.slice(1);
}
