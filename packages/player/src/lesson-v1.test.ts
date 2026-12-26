// Checks the generated lesson types (P0-18) against the plan's fixed lists.
// The type checks run under `pnpm typecheck`; the runtime checks under `pnpm test`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMinorUnits } from './money.ts';
import {
  APP_SCREENS,
  CARD_TYPES,
  FAULT_KINDS,
  ICONS,
  LENS_KINDS,
  PART_NAMES,
  STAGES,
  type Lesson,
  type LessonJson,
  type ParamValue,
} from './generated/lesson-v1.ts';

void test('the fixed lists match the plan', () => {
  assert.equal(ICONS.length, 21);
  assert.equal(CARD_TYPES.length, 6);
  assert.equal(PART_NAMES.length, 9);
  assert.deepEqual(PART_NAMES.slice(0, 4), ['stakes', 'naive', 'break', 'fix']);
  assert.ok(FAULT_KINDS.includes('drop'));
});

void test('the schema 1.2 closed lists match the plan (P0-83, batch 13 rulings 2 and 4)', () => {
  const stages: readonly string[] = STAGES;
  assert.ok(stages.length <= 12);
  assert.ok(STAGES.includes('ledger-write'));
  assert.equal(new Set(STAGES).size, STAGES.length);
  assert.ok(APP_SCREENS.includes('statement'));
  assert.ok(APP_SCREENS.includes('done-both'));
  assert.deepEqual(LENS_KINDS, ['attacker', 'scope', 'audit']);
});

void test('a 1.2 step with every companion type-checks', () => {
  type Step = LessonJson['steps'][number];
  const step: Step = {
    id: 'reply-lost',
    part: 'break',
    card: 'failure',
    marker: 'reply-lost',
    scenario: 'naive-reply-lost',
    stage: 'reply',
    predict: { options: ['retry', 'wait'], answer: 'retry', reveal: 'charged-twice' },
    app: { screen: 'statement', amounts: ['charged', 'charged'] },
    lens: [
      { kind: 'attacker', id: 'replayed-request' },
      { kind: 'audit', id: 'key-log', control: 'ledger-reconciliation' },
    ],
  };
  const texts: LessonJson['predict_texts'] = {
    en: {
      'reply-lost': {
        question: 'What next?',
        options: { retry: 'Retry', wait: 'Wait' },
        reason: 'The key makes the retry safe.',
      },
    },
  };
  assert.equal(step.lens?.[1]?.control, 'ledger-reconciliation');
  const question = texts.en?.['reply-lost'];
  assert.ok(question);
  assert.equal(question.options.retry, 'Retry');
  assert.equal(question.reason, 'The key makes the retry safe.');
});

void test('a lesson literal type-checks against the generated types', () => {
  const minor = parseMinorUnits('12000');
  const amount: ParamValue = { minor, currency: 'EUR' };
  const lesson: Lesson = {
    schema_version: '1.0',
    id: 'toy',
    slug: 'request-response',
    title: 'Request and response',
    kind: 'concept',
    status: 'draft',
    duration_minutes: 5,
    difficulty: 'introductory',
    scene: {
      actors: [
        { id: 'client', name: 'Client', icon: 'mobile-app', zone: 'customer', x: 96, y: 96 },
      ],
    },
    scenarios: [{ id: 'happy', model: 'toy', seed: '42', params: { amount } }],
    invariants: [{ id: 'charged-once', label: 'Customer charged exactly once' }],
    parts: { stakes: { amount: { minor, currency: 'EUR' } }, 'trade-offs': {} },
    steps: [{ id: 'stakes', part: 'stakes', card: 'situation', marker: 'start' }],
  };
  assert.equal(lesson.steps.length, 1);
});
