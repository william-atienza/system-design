// The fault deck's model (P1-23 slice 2, docs/url-state.md). Pure functions: which faults a
// scenario declares, which of them are on, and what one toggle changes. The deck lists only what
// the lesson declares; a fault id from anywhere else never gets this far (the fragment parser and
// `fitProblem` refuse it first).
import type { CompiledLesson } from '../types/index.ts';
import type { UrlState } from '../url-state/fragment.ts';

/** One fault the lesson declares for a scenario. */
export interface DeckFault {
  readonly id: string;
  readonly kind: string;
  readonly target: string;
}

/** The faults the lesson declares for `scenario`, in the order of `lesson.toml`. */
export function declaredFaults(lesson: CompiledLesson, scenario: string): DeckFault[] {
  const s = lesson.scenarios.find((x) => x.id === scenario);
  return (s?.faults ?? []).map((f) => ({
    id: f.id,
    kind: f.kind,
    target: f.target,
  }));
}

/**
 * The ids that are on for `scenario` under `state`: the fragment's list when it names this
 * scenario, else every declared fault (the authored run).
 */
export function faultsOn(lesson: CompiledLesson, scenario: string, state: UrlState): string[] {
  const declared = declaredFaults(lesson, scenario).map((f) => f.id);
  if (state.scenario === scenario && state.faults !== undefined) {
    const on = new Set(state.faults);
    return declared.filter((id) => on.has(id));
  }
  return declared;
}

/** The ids that are on after one toggle, in declaration order. */
export function afterToggle(
  lesson: CompiledLesson,
  scenario: string,
  state: UrlState,
  id: string,
  on: boolean,
): string[] {
  const now = new Set(faultsOn(lesson, scenario, state));
  if (on) now.add(id);
  else now.delete(id);
  return declaredFaults(lesson, scenario)
    .map((f) => f.id)
    .filter((x) => now.has(x));
}
