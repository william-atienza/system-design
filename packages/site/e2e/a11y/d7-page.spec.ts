// The D7 Data formats page in real Chromium (P1-273). support/lesson-page.ts says what it
// checks. The lesson has no stage and no app view. The break, the fix and the two alternatives
// have the same rename, so compare mode lines them up.
import { expect, test } from '../support/fixtures.ts';
import { lessonPageTests } from '../support/lesson-page.ts';

const PAGE = '/en/lessons/d7-data-formats/';
const GOOD = 'json-good';
const BREAK = 'json-rename';
const FIX = 'avro-rename-checked';
const REUSED = 'protobuf-reused-number';
const DOWN = 'avro-registry-down';
const LONG = 'json-long-id';
const OLD = 'avro-old-events';

lessonPageTests({
  page: PAGE,
  title: 'Data formats: JSON, Protobuf and Avro',
  steps: [
    ['stakes', GOOD, null],
    ['json-event', GOOD, null],
    ['rename', BREAK, null],
    ['zero-fee', BREAK, null],
    ['check', FIX, null],
    ['writer-schema', FIX, null],
    ['fee-right', FIX, null],
    ['conditions', FIX, null],
    ['alt-protobuf', REUSED, null],
    ['reused-number', REUSED, null],
    ['registry-down', DOWN, null],
    ['sent-again', DOWN, null],
    ['late-not-lost', DOWN, null],
    ['costs', DOWN, null],
    ['long-id', LONG, null],
    ['same-id', LONG, null],
    ['lost-digits', LONG, null],
    ['places', LONG, null],
    ['limits', LONG, null],
    ['old-events', OLD, null],
    ['audit', OLD, null],
    ['decide-webhook', FIX, null],
    ['decide-internal', FIX, null],
    ['decide-log', FIX, null],
    ['decide-long-id', FIX, null],
  ],
  // The lesson names the runs of `alt-protobuf` and `long-id` (`## Designs` of the steps file).
  runs: [
    ['rename', 'the naive design'],
    ['check', 'the fixed design'],
    ['alt-protobuf', 'Protobuf'],
    ['registry-down', 'the fixed design'],
    ['long-id', 'the naive design'],
    ['old-events', 'the fixed design'],
    ['decide-webhook', 'the fixed design'],
  ],
  // The first row is the fee, the second one is the count of the payments that are wrong.
  violated: {
    'zero-fee': 'vh',
    'reused-number': 'vh',
    'lost-digits': 'hv',
    places: 'hv',
    limits: 'hv',
  },
  discrepancy: ['zero-fee', 0, 'Violated · 0.00 EUR, expected 1.50 EUR (−1.50 EUR)'],
  compare: {
    naive: [['json-event', 'vh']],
    alternatives: {
      'alt-protobuf': ['Protobuf', 'hh'],
      'reused-number': ['JSON with a schema', 'hh'],
    },
    // The naive run has no schema change, no schema from the registry and one payment.
    missing: [
      'check',
      'registry-down',
      'sent-again',
      'late-not-lost',
      'costs',
      'lost-digits',
      'places',
      'limits',
      'old-events',
      'audit',
    ],
  },
  scene: [
    { step: 'stakes', node: 'broker', shows: ['v1', '71 bytes'] },
    { step: 'json-event', node: 'fee-records', shows: ['posted', '1.50 EUR'] },
    { step: 'rename', node: 'broker', shows: ['v2', '78 bytes'] },
    { step: 'zero-fee', node: 'fees', shows: ['fee_amount', 'ignored', 'failed'] },
    { step: 'zero-fee', node: 'fee-records', shows: ['0.00 EUR'] },
    { step: 'check', node: 'registry', shows: ['v1', 'accepted', 'v2', 'rejected'] },
    { step: 'writer-schema', node: 'broker', shows: ['v1', '31 bytes'] },
    { step: 'writer-schema', node: 'fees', shows: ['WAITING'] },
    { step: 'fee-right', node: 'fee-records', shows: ['1.50 EUR'] },
    { step: 'fee-right', node: 'fees', shows: ['delivered'], not: ['failed'] },
    { step: 'alt-protobuf', node: 'broker', shows: ['32 bytes'] },
    { step: 'reused-number', node: 'fees', shows: ['failed', 'ignored'] },
    { step: 'reused-number', node: 'fee-records', shows: ['5.00 EUR'] },
    { step: 'registry-down', node: 'registry', shows: ['v2', 'accepted', 'DOWN'] },
    { step: 'registry-down', node: 'fees', shows: ['WAITING'] },
    { step: 'sent-again', node: 'registry', shows: ['UP'], not: ['DOWN'] },
    { step: 'late-not-lost', node: 'fee-records', shows: ['1.50 EUR'] },
    { step: 'long-id', node: 'broker', shows: ['k:p1', 'k:p2', '69 bytes'] },
    { step: 'same-id', node: 'fees', shows: ['failed'] },
    { step: 'lost-digits', node: 'fee-records', shows: ['k:p1'], not: ['k:p2'] },
    { step: 'old-events', node: 'fees', shows: ['discount', 'empty'] },
    { step: 'old-events', node: 'fee-records', shows: ['1.50 EUR'] },
  ],
  // No message has an amount, so the money meter stays at 0.
  hops: [
    {
      step: 'zero-fee',
      count: 3,
      newest: 'Fee service → Message broker CONFIRM 20 ms',
      meters: ['60 ms', '0'],
    },
    {
      step: 'writer-schema',
      count: 6,
      newest: 'Schema registry → Fee service SCHEMA 20 ms',
      meters: ['120 ms', '0'],
    },
    {
      step: 'registry-down',
      count: 5,
      newest: 'Fee service → Schema registry GET lost',
      meters: ['100 ms', '0'],
    },
    {
      step: 'sent-again',
      count: 7,
      newest: 'Fee service → Schema registry GET 20 ms',
      meters: ['300 ms', '0'],
    },
    {
      step: 'late-not-lost',
      count: 9,
      newest: 'Fee service → Message broker CONFIRM 20 ms',
      meters: ['340 ms', '0'],
    },
  ],
  axe: ['zero-fee', 'fee-right', 'lost-digits', 'decide-long-id'],
  questions: [
    {
      step: 2,
      reveal: 3,
      question: 'The fee service finds no fee in the event. What does it post?',
      answer: 'A fee of 0.00 EUR.',
      other: 'Nothing: it stops with an error.',
      reason: 'The old code knows only the name fee.',
      options: 2,
    },
    {
      step: 8,
      reveal: 9,
      question: 'The old reader gets number 4 with 5.00 EUR. What does it post as the fee?',
      answer: '5.00 EUR, the discount.',
      other: 'Nothing: the decoder gives an error.',
      reason: 'The old reader knows number 4 as fee.',
      options: 2,
    },
  ],
});

test('the count of wrong payments has a label that says what it counts', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(PAGE);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
  const row = page.locator('.ls-inv[data-status]').nth(1);
  const seek = (to: number) =>
    page.evaluate((p) => {
      (document.querySelector('sd-player') as unknown as { seek(p: number): void }).seek(p);
    }, to);
  await seek(2);
  await expect(row).toContainText('Payments not posted once');
  await expect(row).toContainText('Holds · 0 payments, expected 0 payments');
  await seek(17);
  await expect(row).toHaveAttribute('data-status', 'violated');
  await expect(row).toContainText('Violated · 1 payment, expected 0 payments (+1 payment)');
});
