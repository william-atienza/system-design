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
 * at a time", docs/authoring-guide.md). When part 5 has more steps than alternatives, the extra
 * steps belong to the first one, whose run the part plays. Only designs of `designs` are chosen.
 *
 * A part that plays an alternative other than the first pairs the first with the one that it plays
 * (B7: two rounding modes, on a day that the fix does not play).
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
  const runs = lesson?.parts.alternatives?.designs ?? [];
  const k = step ? steps.indexOf(step) : -1;
  const alt = k < 0 ? undefined : runs[Math.max(0, k - Math.max(0, steps.length - runs.length))];
  const played = lesson?.parts.alternatives?.scenario;
  const first = runs[0]?.scenario;
  if (alt && has(first) && has(played) && runs.findIndex((d) => d.scenario === played) > 0)
    return [first, played];
  if (has(fix) && has(alt?.scenario) && fix !== alt.scenario) return [fix, alt.scenario];
  return [designs[0]?.scenario ?? '', designs[1]?.scenario ?? ''];
}
