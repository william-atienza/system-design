// The step label of the static prose (P1-142, STG-1, STG-9, STG-13) and the fixed
// simplified-model strings (SMP-1, SMP-2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STAGES } from '../../player/src/generated/lesson-v1.ts';
import { strings } from '../src/i18n/index.ts';
import { stepLabel } from '../src/lib/step-label.ts';

const s = strings('en');

void test('a step with a stage reads Step n / N and the stage, with its accessible text', () => {
  assert.deepEqual(stepLabel(s, 1, 5, 'ledger-write'), {
    said: 'Step 2 of 5, stage: Ledger write',
    count: 'Step 2 / 5',
    stage: 'Ledger write',
  });
});

void test('a step without a stage reads Step n / N alone', () => {
  assert.deepEqual(stepLabel(s, 3, 18), {
    said: 'Step 4 of 18',
    count: 'Step 4 / 18',
    stage: null,
  });
});

void test('every stage of the closed list has a label of 14 characters or fewer (STG-10)', () => {
  assert.equal(STAGES.length, 11);
  for (const stage of STAGES) {
    const { stage: label } = stepLabel(s, 0, 1, stage);
    assert.ok(label !== null && label.length >= 1 && label.length <= 14, stage);
  }
});

void test('the simplified-model label and its sentence are the fixed text of the design', () => {
  assert.equal(s('model.label'), 'Simplified model');
  assert.equal(
    s('model.sentence'),
    'This lesson plays a simplified model of a payment system. Real systems have more parties, more states and more rules.',
  );
});
