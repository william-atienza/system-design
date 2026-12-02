// Which scenario each lesson step plays (P0-30 follow-up, #146). A lesson tells its story on more
// than one design: the naive and break parts run the naive scenario, the fix part the fixed one.
// The rule is pure and DOM-free, so the site build (which embeds the traces) and the player (which
// plays them) read the same answer. See docs/player-architecture.md, "Part scenarios".
import type { Lesson } from '../types/index.ts';

/** The scenario a part names itself: `parts.naive` (unless it links), `break` and `fix`. */
function partScenario(lesson: Lesson, part: string): string | undefined {
  const p = (lesson.parts as Readonly<Record<string, { readonly scenario?: string } | undefined>>)[
    part
  ];
  return p?.scenario;
}

/**
 * The scenario of each step, in step order: the part's own scenario (naive, break, fix), else the
 * fix scenario, else the break scenario, else the lesson's first scenario by id (sorted, as the
 * site's default trace in lib/lessons.ts). This is the order of
 * `played_scenario` in crates/sdc/src/build/bind.rs (#146, #154), so a step that passes SDC071
 * plays the trace it was checked against. A lesson with no scenario gives nulls: the host's
 * default trace plays.
 */
export function stepScenarios(lesson: Lesson | undefined): (string | null)[] {
  if (!lesson) return [];
  const fallback =
    partScenario(lesson, 'fix') ??
    partScenario(lesson, 'break') ??
    lesson.scenarios.map((s) => s.id).sort()[0] ??
    null;
  return lesson.steps.map((s) => partScenario(lesson, s.part) ?? fallback);
}

/**
 * How the learner hears a design. Only the naive, break and fix parts name a scenario, and the
 * naive and break parts both run the naive design, so a scenario is the fixed design when the fix
 * part names it, else the naive design.
 */
export function designName(lesson: Lesson | undefined, scenario: string): string {
  return lesson && partScenario(lesson, 'fix') === scenario
    ? 'the fixed design'
    : 'the naive design';
}
