// The designs compare mode pairs (P1-24, CMP-1). A lesson tells one story on one seed, and only
// `design` changes between its scenarios (docs/authoring-guide.md, "One story, one seed"): the
// break part runs the naive design, the fix part the fixed one, and part 5 names its alternatives.
// So these runs share their inputs, faults and seed, and their steps line up by marker.
import type { Lesson } from '../types/index.ts';
import { sideName } from '../scheduler/scenarios.ts';

export interface CompareDesign {
  readonly scenario: string;
  /** "Naive design", "Fixed design", "Unique reference design" (sideName). */
  readonly name: string;
}

/** The naive, the fixed, then each alternative design, once each. */
export function compareDesigns(lesson: Lesson | undefined): CompareDesign[] {
  const p = lesson?.parts;
  const ids = [
    p?.break?.scenario,
    p?.fix?.scenario,
    ...(p?.alternatives?.designs ?? []).map((d) => d.scenario),
  ];
  return [...new Set(ids)]
    .filter((id): id is string => id !== undefined)
    .map((scenario) => ({ scenario, name: sideName(lesson, scenario) }));
}

/**
 * The pair compare mode opens on at step `index`: the first two designs (naive against fixed),
 * except at the k-th step of part 5, which compares the fix with the k-th alternative ("one pair
 * at a time", docs/authoring-guide.md). Only designs of `designs` are chosen.
 */
export function defaultPair(
  lesson: Lesson | undefined,
  designs: readonly CompareDesign[],
  index: number,
): [string, string] {
  const has = (id: string | undefined): id is string => designs.some((d) => d.scenario === id);
  const steps = lesson?.steps.filter((s) => s.part === 'alternatives') ?? [];
  const step = lesson?.steps[index];
  const fix = lesson?.parts.fix?.scenario;
  const alt = step ? lesson.parts.alternatives?.designs[steps.indexOf(step)]?.scenario : undefined;
  if (has(fix) && has(alt) && fix !== alt) return [fix, alt];
  return [designs[0]?.scenario ?? '', designs[1]?.scenario ?? ''];
}
