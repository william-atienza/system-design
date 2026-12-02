// Which scenario each lesson step plays (P0-30 follow-up, #146). A lesson tells its story on more
// than one design: the naive and break parts run the naive scenario, the fix part the fixed one.
// The rule is pure and DOM-free, so the site build (which embeds the traces) and the player (which
// plays them) read the same answer. See docs/player-architecture.md, "Part scenarios".
import type { Lesson } from '../types/index.ts';

/** The scenario a part names: `parts.naive`, `parts.break` and `parts.fix` have one. */
function partScenario(lesson: Lesson, part: string): string | undefined {
  const p = (lesson.parts as Readonly<Record<string, { readonly scenario?: string } | undefined>>)[
    part
  ];
  return p?.scenario;
}

/**
 * The scenario of each step, in step order. A step plays its part's scenario. A part without one
 * (stakes, alternatives, trade-offs and the rest) keeps the scenario in force, so every part after
 * the fix plays the fix scenario; steps before the first part with a scenario play that first
 * scenario. With no part scenario at all, every entry is null: the host's default trace plays.
 */
export function stepScenarios(lesson: Lesson | undefined): (string | null)[] {
  if (!lesson) return [];
  const own = lesson.steps.map((s) => partScenario(lesson, s.part) ?? null);
  let current = own.find((id) => id !== null) ?? null;
  return own.map((id) => (current = id ?? current));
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
