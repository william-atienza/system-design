// The D1 Dual writes page in real Chromium (P1-18.D1). support/lesson-page.ts says what it checks.
// The lesson has no stage: the closed list has no stage for a publish (#307).
import { expect, test } from '../support/fixtures.ts';
import { lessonPageTests } from '../support/lesson-page.ts';

const PAGE = '/en/lessons/d1-dual-writes-outbox-cdc/';
const GOOD = 'dual-write-good';
const BREAK = 'dual-write-crash';
const FIX = 'outbox-crash';
const POLLING = 'polling-relay-crash';
const RELAY = 'outbox-relay-crash';
const LOST = 'outbox-publish-lost';

lessonPageTests({
  page: PAGE,
  title: 'Dual writes, the transactional outbox and CDC',
  steps: [
    ['stakes', GOOD, null],
    ['dual-write', GOOD, null],
    ['commit-crash', BREAK, null],
    ['event-lost', BREAK, null],
    ['publish-first', BREAK, null],
    ['one-transaction', FIX, null],
    ['relay-reads', FIX, null],
    ['relay-publishes', FIX, null],
    ['notified', FIX, null],
    ['alt-polling', POLLING, null],
    ['relay-crash', RELAY, null],
    ['published-again', RELAY, null],
    ['costs', RELAY, null],
    ['when-not', FIX, null],
    ['publish-lost', LOST, null],
    ['late-not-lost', LOST, null],
    ['audit', LOST, null],
    ['decide-lost-notices', FIX, null],
    ['decide-same-database', FIX, null],
    ['decide-relay-down', FIX, null],
    ['decide-two-messages', FIX, null],
  ],
  runs: [
    ['commit-crash', 'the naive design'],
    ['one-transaction', 'the fixed design'],
    ['alt-polling', 'the polling relay design'],
    ['relay-crash', 'the fixed design'],
    ['when-not', 'the fixed design'],
    ['publish-lost', 'the fixed design'],
  ],
  violated: { 'event-lost': 'vh', 'publish-first': 'vh' },
  discrepancy: ['event-lost', 0, 'Violated · 1 posting, expected 0 postings (+1 posting)'],
  compare: {
    naive: [['event-lost', 'vh']],
    alternatives: { 'alt-polling': ['Polling relay design', 'hh'] },
    missing: [
      'relay-reads',
      'relay-publishes',
      'notified',
      'published-again',
      'costs',
      'when-not',
      'late-not-lost',
      'audit',
      'decide-lost-notices',
      'decide-same-database',
      'decide-relay-down',
      'decide-two-messages',
    ],
  },
  scene: [
    { step: 'event-lost', node: 'payments', shows: ['CRASHED'] },
    { step: 'event-lost', node: 'ledger', shows: ['wallet a', 'wallet b', '120.00 EUR'] },
    { step: 'one-transaction', node: 'outbox', shows: ['pending'], not: ['published'] },
    { step: 'relay-publishes', node: 'outbox', shows: ['published'] },
    { step: 'notified', node: 'notifications', shows: ['1 message'] },
    { step: 'relay-crash', node: 'outbox', shows: ['pending'] },
    { step: 'relay-crash', node: 'relay', shows: ['CRASHED'] },
    { step: 'published-again', node: 'notifications', shows: ['2 messages'] },
    { step: 'late-not-lost', node: 'notifications', shows: ['1 message'], not: ['2 messages'] },
  ],
  hops: [
    {
      step: 'notified',
      count: 6,
      newest: 'Notifications → Message broker CONFIRM 20 ms',
      meters: ['120 ms', '120.00 EUR'],
    },
    {
      step: 'alt-polling',
      count: 6,
      newest: 'Notifications → Message broker CONFIRM 20 ms',
      meters: ['1 080 ms', '120.00 EUR'],
    },
  ],
  axe: ['event-lost', 'relay-publishes', 'decide-two-messages'],
  screens: [
    'sending',
    'done',
    ...Array<'sending'>(8).fill('sending'),
    'done',
    'done',
    'done',
    'sending',
    'done',
    'done',
    'done',
    ...Array<'sending'>(4).fill('sending'),
  ],
  amounts: [],
  questions: [
    {
      step: 2,
      reveal: 3,
      question:
        'The service crashed after its commit and before it published the event. What do the other services learn?',
      answer: 'Nothing: no event exists.',
      other: 'The service publishes the event after its restart.',
      reason: 'The event was only in the memory of the service, and the crash removed it.',
    },
    {
      step: 5,
      reveal: 6,
      question:
        'The service crashed again, and it published no event. What happens to the outbox row?',
      answer: 'A different process reads it.',
      other: 'The crash removes it.',
      reason: 'The row committed with the posting, so the crash did not remove it.',
    },
    {
      step: 10,
      reveal: 11,
      question: 'The relay restarts, and the row still says pending. What does the relay do?',
      answer: 'It publishes the event again.',
      other: 'It asks the broker, then skips the row.',
      reason: 'The checkpoint is the only record of what the relay published.',
    },
  ],
});

test('only the polling relay shows a wait of 1,000 ms for the row', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(PAGE);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
  const badge = page.locator('sd-player [data-id="badge:outbox-to-relay"]');
  for (const [position, wait] of [
    [7, '40 ms'],
    [10, '1\u202f000 ms'],
    [11, '40 ms'],
  ] as const) {
    await page.evaluate((p) => {
      (document.querySelector('sd-player') as unknown as { seek(p: number): void }).seek(p);
    }, position);
    await expect(badge, `step ${String(position)}`).toHaveText(wait);
  }
});
