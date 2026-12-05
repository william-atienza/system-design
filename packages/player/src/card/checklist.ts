// The learning checklist (CARD-7): "You will be able to" items, each ticked when the step that
// teaches it completes. The state is a pure function of the position, so a seek or a restart
// resets it the same way playing does.
import type { Timeline } from '../scheduler/timeline.ts';
import type { Outcome } from './types.ts';

/**
 * The outcomes whose step is among the first `position` steps. A step whose marker is missing from
 * the run on screen did not happen in it (batch 10 ruling 4), so it teaches nothing there and its
 * outcomes stay unticked.
 */
export function tickedOutcomes(
  outcomes: readonly Outcome[],
  timeline: Timeline | null,
  position: number,
  /** The timeline a step plays on, when steps play several (#146); default: `timeline`. */
  owner: (index: number) => Timeline | null = () => timeline,
): ReadonlySet<string> {
  const done = new Set<string>();
  if (timeline === null) return done;
  const stepIndex = new Map<string, number>();
  for (const s of timeline.steps) if (s.id !== null) stepIndex.set(s.id, s.index);
  for (const o of outcomes) {
    const at = stepIndex.get(o.step);
    if (at === undefined || at >= position) continue;
    if (!(owner(at) ?? timeline).unbound.includes(o.step)) done.add(o.id);
  }
  return done;
}
