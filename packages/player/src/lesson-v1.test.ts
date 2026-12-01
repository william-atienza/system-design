// Checks the generated lesson types (P0-18) against the plan's fixed lists.
// The type checks run under `pnpm typecheck`; the runtime checks under `pnpm test`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMinorUnits } from './money.ts';
import {
  CARD_TYPES,
  FAULT_KINDS,
  ICONS,
  PART_NAMES,
  type Lesson,
  type ParamValue,
} from './generated/lesson-v1.ts';

void test('the fixed lists match the plan', () => {
  assert.equal(ICONS.length, 21);
  assert.equal(CARD_TYPES.length, 6);
  assert.equal(PART_NAMES.length, 9);
  assert.deepEqual(PART_NAMES.slice(0, 4), ['stakes', 'naive', 'break', 'fix']);
  assert.ok(FAULT_KINDS.includes('drop'));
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
