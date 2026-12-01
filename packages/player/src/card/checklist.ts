// The learning checklist (CARD-7): "You will be able to" items, each ticked when the step that
// teaches it completes. The state is a pure function of the position, so a seek or a restart
// resets it the same way playing does.
import type { Timeline } from '../scheduler/timeline.ts';
import type { Outcome } from './types.ts';

/** The outcomes whose step is among the first `position` steps. */
export function tickedOutcomes(
  outcomes: readonly Outcome[],
  timeline: Timeline | null,
  position: number,
): ReadonlySet<string> {
  const done = new Set<string>();
  if (timeline === null) return done;
  const stepIndex = new Map<string, number>();
  for (const s of timeline.steps) if (s.id !== null) stepIndex.set(s.id, s.index);
  for (const o of outcomes) {
    const at = stepIndex.get(o.step);
    if (at !== undefined && at < position) done.add(o.id);
  }
  return done;
}
