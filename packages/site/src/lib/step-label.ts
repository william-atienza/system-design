// The step label of a lesson page's static prose (STG-1, STG-13): `Step 4 / 18 · Reply` to see,
// "Step 4 of 18, stage: Reply" to hear. Text from the string table, never from the lesson.
import type { Stage } from '../../../player/src/generated/lesson-v1.ts';
import type { StringKey } from '../i18n/index.ts';

type Say = (key: StringKey, vars?: Readonly<Record<string, string>>) => string;

/** The string key of each stage's label (STG-9). */
export const STAGE_KEYS: Readonly<Record<Stage, StringKey>> = {
  request: 'stage.request',
  authorise: 'stage.authorise',
  record: 'stage.record',
  'ledger-write': 'stage.ledger-write',
  reply: 'stage.reply',
  timeout: 'stage.timeout',
  retry: 'stage.retry',
  inquiry: 'stage.inquiry',
  reverse: 'stage.reverse',
  settle: 'stage.settle',
  reconcile: 'stage.reconcile',
};

export interface StepLabel {
  /** The accessible text, visually hidden. */
  readonly said: string;
  /** `Step 4 / 18`. */
  readonly count: string;
  /** The stage's label, or null for a step without one. */
  readonly stage: string | null;
}

/** `index` is the step's 0-based position in the lesson. */
export function stepLabel(say: Say, index: number, total: number, stage?: Stage): StepLabel {
  const vars = { number: String(index + 1), count: String(total) };
  const label = stage === undefined ? null : say(STAGE_KEYS[stage]);
  return {
    said:
      label === null
        ? say('lesson.step', vars)
        : say('lesson.step.stage', { ...vars, stage: label }),
    count: say('lesson.step.count', vars),
    stage: label,
  };
}
