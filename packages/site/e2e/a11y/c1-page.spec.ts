// The C1 Replication and RPO page in real Chromium (P1-103.C1). support/lesson-page.ts says what it
// checks. The lesson has no app view. The two alternatives are in words only: the
// model has one replica, so compare mode offers the naive and the fixed design.
import { lessonPageTests } from '../support/lesson-page.ts';

const GOOD = 'async-good';
const BREAK = 'async-crash';
const FIX = 'sync-crash';
const DOWN = 'sync-replica-down';

lessonPageTests({
  page: '/en/lessons/c1-replication-and-rpo/',
  title: 'Replication and RPO',
  steps: [
    ['stakes', GOOD, 'Request'],
    ['two-databases', GOOD, 'Reply'],
    ['reply-first', BREAK, 'Reply'],
    ['crash', BREAK, 'Ledger write'],
    ['lost', BREAK, 'Timeout'],
    ['rpo', BREAK, null],
    ['waits', FIX, 'Record'],
    ['confirmed', FIX, 'Ledger write'],
    ['crash-again', FIX, 'Record'],
    ['kept', FIX, 'Timeout'],
    ['sends-again', FIX, 'Retry'],
    ['alt-one-of-two', FIX, null],
    ['alt-timeout', FIX, null],
    ['replica-down', DOWN, 'Request'],
    ['writes-stop', DOWN, 'Timeout'],
    ['replica-back', DOWN, 'Reply'],
    ['costs', DOWN, null],
    ['when-not', FIX, null],
    ['reference', BREAK, 'Retry'],
    ['audit', BREAK, null],
    ['decide-ledger', FIX, null],
    ['decide-timeout', FIX, null],
    ['decide-reference', FIX, null],
  ],
  runs: [
    ['reply-first', 'the naive design'],
    ['waits', 'the fixed design'],
    ['replica-down', 'the fixed design'],
    ['when-not', 'the fixed design'],
    ['reference', 'the naive design'],
    ['decide-ledger', 'the fixed design'],
  ],
  // The first row is the paid payment, the second one is the reply on time.
  violated: {
    lost: 'vh',
    rpo: 'vh',
    'writes-stop': 'hv',
    'replica-back': 'hv',
    costs: 'hv',
    reference: 'vh',
    audit: 'vh',
  },
  discrepancy: ['lost', 0, 'Violated · 0.00 EUR, expected 120.00 EUR (−120.00 EUR)'],
  compare: {
    naive: [['lost', 'vh']],
    alternatives: {},
    missing: ['confirmed', 'replica-back', 'costs'],
  },
  scene: [
    { step: 'two-databases', node: 'replica', shows: ['pay-1', 'posted'] },
    { step: 'reply-first', node: 'primary', shows: ['pay-1', 'posted'] },
    { step: 'reply-first', node: 'replica', shows: [], not: ['pay-1'] },
    { step: 'crash', node: 'primary', shows: ['CRASHED', 'pay-2'] },
    { step: 'lost', node: 'payments', shows: ['TIMEOUT'] },
    { step: 'lost', node: 'replica', shows: ['PRIMARY'], not: ['pay-1', 'pay-2'] },
    { step: 'waits', node: 'primary', shows: ['pay-1', 'pending'] },
    { step: 'confirmed', node: 'replica', shows: ['pay-1'] },
    { step: 'kept', node: 'replica', shows: ['PRIMARY', 'pay-1'], not: ['pay-2'] },
    { step: 'sends-again', node: 'replica', shows: ['pay-1', 'pay-2'] },
    { step: 'replica-down', node: 'replica', shows: ['DOWN'] },
    { step: 'writes-stop', node: 'app', shows: ['UNKNOWN'] },
    { step: 'writes-stop', node: 'primary', shows: ['pending'] },
    { step: 'replica-back', node: 'replica', shows: ['UP', 'pay-1'] },
    { step: 'reference', node: 'replica', shows: ['pay-2'], not: ['pay-1'] },
  ],
  hops: [
    {
      step: 'two-databases',
      count: 6,
      newest: 'Replica database → Primary database ACK 120.00 EUR 20 ms',
      meters: ['230 ms', '0'],
    },
    {
      step: 'confirmed',
      count: 5,
      newest: 'Primary database → Payments service OK 120.00 EUR 20 ms',
      meters: ['100 ms', '0'],
    },
    {
      step: 'writes-stop',
      count: 3,
      newest: 'Primary database → Replica database COPY 120.00 EUR lost',
      meters: ['1 500 ms', '0'],
    },
    {
      step: 'reference',
      count: 10,
      newest: 'Payments service → Mobile app PAID 120.00 EUR 20 ms',
      meters: ['600 ms', '0'],
    },
  ],
  axe: ['lost', 'kept', 'writes-stop', 'decide-reference'],
  questions: [
    {
      step: 3,
      reveal: 4,
      question: 'The replica becomes the primary. What does it have for pay-1?',
      answer: 'Nothing.',
      other: 'The payment of 120.00 EUR.',
      reason: 'The copy did not leave the primary.',
    },
    {
      step: 8,
      reveal: 9,
      question: 'The replica becomes the primary. What does it have for pay-1 now?',
      answer: 'The payment of 120.00 EUR.',
      other: 'Nothing.',
      reason: 'The primary replied only after the replica confirmed.',
      options: 2,
    },
    {
      step: 13,
      reveal: 14,
      question: 'The replica is down, so no confirmation can come. What does the primary do?',
      answer: 'It waits, and sends no reply.',
      other: 'It replies: paid.',
      reason: 'A reply before the confirmation is asynchronous replication.',
    },
  ],
});
