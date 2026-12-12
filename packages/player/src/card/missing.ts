// A step whose marker is missing from the run on screen (P1-23, batch 10 ruling 4). A re-run with
// a fault switched off can lack the marker a lesson step binds to (no `retry` without the fault).
// That step is not bound to a nearby event: binding it would make the card state something the
// trace does not show. It holds no events, so the scene holds, and its card, its live-region
// title and its transcript entry say one fixed sentence in place of the authored prose.
import type { Timeline, TimelineStep } from '../scheduler/timeline.ts';
import type { CardContent, StepProse } from './types.ts';

/** The one sentence a step shows when its marker is not in this run. */
export const MISSING_STEP_SENTENCE = 'This did not happen in this run.';

/** Whether `step` is a lesson step whose marker the timeline's trace does not hold. */
export function stepMissing(timeline: Timeline, step: TimelineStep): boolean {
  return step.id !== null && timeline.unbound.includes(step.id);
}

/**
 * The prose of `step`: the authored prose, or for a step whose marker is missing a neutral title
 * and the fixed sentence. Undefined when the lesson has no prose for the step.
 */
export function proseOf(
  timeline: Timeline,
  step: TimelineStep,
  content: CardContent | undefined,
): StepProse | undefined {
  if (stepMissing(timeline, step)) {
    const stage = step.id === null ? undefined : content?.steps[step.id]?.stage;
    return {
      ...(stage !== undefined && { stage }),
      title: `Step ${String(step.index + 1)}`,
      body: [{ kind: 'paragraph', children: [{ kind: 'text', text: MISSING_STEP_SENTENCE }] }],
    };
  }
  return step.id === null ? undefined : content?.steps[step.id];
}
