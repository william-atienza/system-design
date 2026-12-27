// The D2 Queues and logs page in real Chromium (P1-110.D2). support/lesson-page.ts says what it
// checks. The lesson has no stage and no app view: the closed list has no stage for a publish
// (#307), and the model has no app. The break, the fix, the log with the event as key and the
// log that delivers again have the same payment, reversal and late delivery, so compare mode
// lines them up.
import { expect, test } from '../support/fixtures.ts';
import { lessonPageTests } from '../support/lesson-page.ts';

const PAGE = '/en/lessons/d2-queues-and-logs/';
const GOOD = 'queue-good';
const BREAK = 'queue-late';
const FIX = 'log-late';
const RETRY = 'log-retry-late';
const POISON = 'log-poison';
const DISCARD = 'queue-discard';

lessonPageTests({
  page: PAGE,
  title: 'Queues and logs',
  steps: [
    ['stakes', GOOD, null],
    ['queue', GOOD, null],
    ['late', BREAK, null],
    ['ignored', BREAK, null],
    ['not-reversed', BREAK, null],
    ['account-key', FIX, null],
    ['waits', FIX, null],
    ['in-order', FIX, null],
    ['event-key', RETRY, null],
    ['retry', RETRY, null],
    ['cannot-read', POISON, null],
    ['blocked', POISON, null],
    ['dead-letter', POISON, null],
    ['costs', POISON, null],
    ['which', FIX, null],
    ['when-not', FIX, null],
    ['no-store', DISCARD, null],
    ['deleted', DISCARD, null],
    ['audit', DISCARD, null],
    ['decide-refunds', FIX, null],
    ['decide-emails', FIX, null],
    ['decide-stopped', FIX, null],
    ['decide-dead-letters', FIX, null],
  ],
  // The lesson names the runs of `event-key` and `no-store` (`## Designs`).
  runs: [
    ['late', 'the naive design'],
    ['account-key', 'the fixed design'],
    ['event-key', 'the log that delivers again'],
    ['cannot-read', 'the fixed design'],
    ['no-store', 'the queue with no dead letters'],
    ['decide-refunds', 'the fixed design'],
  ],
  // The first row is the count of postings in the wrong order, the second one is the money.
  violated: {
    ignored: 'vv',
    'not-reversed': 'vv',
    deleted: 'hv',
    audit: 'hv',
  },
  discrepancy: ['not-reversed', 1, 'Violated · 120.00 EUR, expected 240.00 EUR (−120.00 EUR)'],
  compare: {
    naive: [['ignored', 'vv']],
    // The alternatives part plays the second alternative, so its steps put the two alternatives
    // side by side. The run with the event as key is complete at `event-key`.
    first: ['Log with the event as key', 'vv'],
    alternatives: {
      'event-key': ['Log that delivers again', 'hh'],
      retry: ['Log that delivers again', 'hh'],
    },
    // The steps that one of the two runs in view does not have: no partition, no second delivery,
    // no event that a worker cannot read.
    missing: [
      'waits',
      'retry',
      'cannot-read',
      'blocked',
      'dead-letter',
      'costs',
      'no-store',
      'deleted',
      'audit',
    ],
  },
  scene: [
    { step: 'queue', node: 'broker', shows: ['p1', 'r1', 'deleted'], not: ['STATUS'] },
    { step: 'queue', node: 'ledger', shows: ['wallet a', 'merchant', '120.00 EUR'] },
    { step: 'late', node: 'worker-2', shows: ['WORKING'] },
    { step: 'late', node: 'ledger', shows: [], not: ['120.00 EUR'] },
    { step: 'ignored', node: 'worker-1', shows: ['WORKING'] },
    { step: 'not-reversed', node: 'broker', shows: ['p1', 'r1', 'deleted'], not: ['time'] },
    {
      step: 'waits',
      node: 'broker',
      shows: ['PARTITION', 'OFFSET', 'p100', 'r110'],
      not: ['STATUS'],
    },
    { step: 'in-order', node: 'broker', shows: ['p100', 'r110'], not: ['deleted'] },
    { step: 'event-key', node: 'worker-2', shows: ['FAILED'] },
    { step: 'retry', node: 'broker', shows: ['k:p100', 'k:r101'], not: ['deleted'] },
    { step: 'cannot-read', node: 'worker-1', shows: ['FAILED'] },
    { step: 'blocked', node: 'broker', shows: ['p100', 'p201', 'p310'] },
    {
      step: 'dead-letter',
      node: 'broker',
      shows: ['p100', 'p201', 'p310'],
      not: ['deleted'],
    },
    { step: 'dead-letter', node: 'dead-letters', shows: ['p1', '120.00 EUR', '3 times'] },
    { step: 'no-store', node: 'worker-1', shows: ['FAILED'] },
    { step: 'deleted', node: 'broker', shows: ['p1', 'deleted'], not: ['3 times', 'STATUS'] },
  ],
  hops: [
    {
      step: 'not-reversed',
      count: 8,
      newest: 'Worker 1 → Message broker CONFIRM 20 ms',
      meters: ['300 ms', '120.00 EUR'],
    },
    {
      step: 'in-order',
      count: 8,
      newest: 'Worker 1 → Message broker COMMIT 20 ms',
      meters: ['380 ms', '240.00 EUR'],
    },
    {
      step: 'retry',
      count: 9,
      newest: 'Worker 2 → Message broker COMMIT 20 ms',
      meters: ['660 ms', '240.00 EUR'],
    },
    {
      step: 'dead-letter',
      count: 15,
      newest: 'Worker 1 → Message broker COMMIT 20 ms',
      meters: ['1 200 ms', '240.00 EUR'],
    },
    {
      step: 'deleted',
      count: 13,
      newest: 'Message broker → Worker 1 PAY 120.00 EUR 20 ms',
      meters: ['1 520 ms', '240.00 EUR'],
    },
  ],
  axe: ['not-reversed', 'in-order', 'dead-letter', 'decide-dead-letters'],
  questions: [
    {
      step: 2,
      reveal: 3,
      question:
        'Worker 2 has a reversal, and the ledger has no payment for it. What does worker 2 do?',
      answer: 'It posts nothing and confirms the event.',
      other: 'It waits for the payment.',
      reason: 'The worker cannot know that the payment is late.',
      options: 2,
    },
    {
      step: 10,
      reveal: 12,
      question:
        'Payment 3 is in partition 0, behind payment 1. Worker 2 is free. Which worker posts payment 3?',
      answer: 'Worker 1, after payment 1 leaves the partition.',
      other: 'Worker 2, immediately.',
      reason: 'A partition has one worker, which reads it in order.',
    },
  ],
});

test('the log ends at 380 ms, and the log that delivers again at 660 ms', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(PAGE);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
  const time = page.locator('[data-hops] .meter-value').first();
  for (const [position, end] of [
    [8, '380 ms'],
    [10, '660 ms'],
  ] as const) {
    await page.evaluate((p) => {
      (document.querySelector('sd-player') as unknown as { seek(p: number): void }).seek(p);
    }, position);
    await expect(time).toHaveText(end);
  }
});
