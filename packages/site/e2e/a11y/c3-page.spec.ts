// The C3 Partitioning page in real Chromium (P1-110.C3). support/lesson-page.ts says what it checks.
// The lesson has a view of the customer's app. The break and the fix have the same 9 payments, so
// compare mode lines them up. The amounts are those of docs/models/partitioning.md.
import { lessonPageTests } from '../support/lesson-page.ts';

const GOOD = 'spread-quiet';
const BREAK = 'hot-merchant';
const FIX = 'hot-sub-accounts';
const SIX = 'hot-six-partitions';
const ONE_PART = 'payout-one-part';
const SWEEP = 'payout-after-sweep';

const ONE_ROW = '3 partitions, one row';
const PAID = 'Balance, 380.00 EUR, updated now.';

lessonPageTests({
  page: '/en/lessons/c3-partitioning-accounts-and-hot-keys/',
  title: 'Partitioning accounts and hot keys',
  // No step has a stage: the closed list has no stage for the line of one row (#307).
  steps: [
    ['stakes', GOOD, null],
    ['good-day', GOOD, null],
    ['two-rows', GOOD, null],
    ['one-merchant', BREAK, null],
    ['one-row', BREAK, null],
    ['late', BREAK, null],
    ['parts', FIX, null],
    ['payment-id', FIX, null],
    ['in-time', FIX, null],
    ['six-partitions', SIX, null],
    ['same-line', SIX, null],
    ['same-late', SIX, null],
    ['options', SIX, null],
    ['payout', ONE_PART, null],
    ['payout-refused', ONE_PART, null],
    ['costs', ONE_PART, null],
    ['sweep', SWEEP, null],
    ['payout-posted', SWEEP, null],
    ['when-not', SWEEP, null],
    ['audit', FIX, null],
    ['decide-which', FIX, null],
    ['decide-part', FIX, null],
    ['decide-payout', FIX, null],
    ['decide-fee', FIX, null],
  ],
  runs: [
    ['one-merchant', ONE_ROW],
    ['parts', 'the fixed design'],
    ['six-partitions', '6 partitions, one row'],
    ['payout', 'a payout from one part'],
    ['sweep', 'a sweep, then the payout'],
    ['audit', 'the fixed design'],
  ],
  // The rows: each payment gets its reply before the timeout, and the total is the sum of its credits.
  rows: 'hh',
  violated: { late: 'vh', 'same-late': 'vh', options: 'vh' },
  discrepancy: ['late', 0, 'Violated · 2 payments, expected 0 payments (+2 payments)'],
  compare: {
    left: ONE_ROW,
    naive: [['late', 'vh']],
    // The run with 3 partitions has no marker of the run with 6, so it is at its end.
    first: [ONE_ROW, 'vh'],
    alternatives: {
      'six-partitions': ['6 partitions, one row', 'hh'],
      'same-line': ['6 partitions, one row', 'hh'],
      'same-late': ['6 partitions, one row', 'vh'],
      options: ['6 partitions, one row', 'vh'],
    },
    // The naive run of compare mode has no quiet day, no 6 partitions, no payout and no sweep.
    // prettier-ignore
    missing: [
      'stakes', 'good-day', 'two-rows', 'six-partitions', 'same-line', 'same-late', 'options',
      'payout', 'payout-refused', 'costs', 'sweep', 'payout-posted', 'when-not',
    ],
  },
  scene: [
    { step: 'stakes', node: 'partition-2', shows: ['c1500.00 EUR'] },
    { step: 'good-day', node: 'partition-3', shows: ['m1120.00 EUR', 'm4120.00 EUR'] },
    { step: 'two-rows', node: 'partition-1', shows: ['m5120.00 EUR'] },
    { step: 'two-rows', node: 'partition-2', shows: ['c1380.00 EUR'] },
    { step: 'one-row', node: 'partition-3', shows: ['m70.00 EUR', 'IN LINE 8'] },
    { step: 'one-row', node: 'partition-1', shows: ['m2'], not: ['IN LINE'] },
    { step: 'one-row', node: 'partition-2', shows: ['m3'], not: ['IN LINE'] },
    { step: 'late', node: 'partition-3', shows: ['m71\u202f080.00 EUR'] },
    { step: 'late', node: 'app', shows: ['UNKNOWN'] },
    { step: 'payment-id', node: 'partition-1', shows: ['m7/2', 'IN LINE 2'] },
    { step: 'payment-id', node: 'partition-2', shows: ['m7/3', 'IN LINE 2'] },
    { step: 'payment-id', node: 'partition-3', shows: ['m7/1', 'IN LINE 2'] },
    { step: 'in-time', node: 'partition-1', shows: ['m7/2360.00 EUR'] },
    { step: 'in-time', node: 'partition-2', shows: ['m7/3360.00 EUR', 'c1380.00 EUR'] },
    { step: 'in-time', node: 'partition-3', shows: ['m7/1360.00 EUR'] },
    { step: 'in-time', node: 'app', shows: ['DONE'] },
    { step: 'same-line', node: 'partitions-1-to-3', shows: ['m70.00 EUR', 'IN LINE 8'] },
    { step: 'same-line', node: 'partitions-4-to-6', shows: ['c1'], not: ['IN LINE'] },
    { step: 'same-late', node: 'app', shows: ['UNKNOWN'] },
    { step: 'payout-refused', node: 'partition-3', shows: ['m7/1360.00 EUR', 'm70.00 EUR'] },
    { step: 'sweep', node: 'partition-3', shows: ['m71\u202f080.00 EUR', 'm7/10.00 EUR'] },
    { step: 'payout-posted', node: 'partition-3', shows: ['m7180.00 EUR'] },
  ],
  hops: [
    {
      step: 'two-rows',
      count: 15,
      newest: 'Payments service → Mobile app BALANCE 380.00 EUR 4 ms',
      meters: ['80 ms', '0'],
    },
    {
      step: 'one-row',
      count: 10,
      newest: 'Payments service → Partition 3 POST 4 ms',
      meters: ['40 ms', '0'],
    },
    {
      step: 'late',
      count: 19,
      newest: 'Partition 3 → Payments service POSTED 4 ms',
      meters: ['372 ms', '0'],
    },
    {
      step: 'in-time',
      count: 21,
      newest: 'Payments service → Mobile app BALANCE 380.00 EUR 4 ms',
      meters: ['144 ms', '0'],
    },
    {
      step: 'payout-refused',
      count: 2,
      newest: 'Partition 3 → Payments service REFUSED 360.00 EUR 4 ms',
      meters: ['68 ms', '0'],
    },
    {
      step: 'payout-posted',
      count: 8,
      newest: 'Partition 3 → Payments service PAID OUT 900.00 EUR 4 ms',
      meters: ['124 ms', '0'],
    },
  ],
  axe: ['late', 'in-time', 'options', 'decide-fee'],
  questions: [
    {
      step: 3,
      reveal: 4,
      question: '9 payments go to one merchant. How many partitions get a credit?',
      answer: '1: each credit goes to the row of m7.',
      other: '3: the hash divides the payments.',
      reason:
        'The hash uses the account key. Each of the 9 credits has the key m7, so each one goes to the same row.',
    },
    {
      step: 9,
      reveal: 11,
      question: 'The ledger has 6 partitions now. How many payments are late?',
      answer: 'The same number: the line is the same.',
      other: 'None: each partition has less work.',
      reason: 'The hash of one key selects one partition. The 9 credits go to the same row again.',
    },
    {
      step: 13,
      reveal: 14,
      question:
        'Each part has 360.00 EUR. Does the ledger accept a payout of 900.00 EUR from part m7/1?',
      answer: 'No: the part has 360.00 EUR.',
      other: 'Yes: the total is 1\u202f080.00 EUR.',
      reason:
        'The debit goes to one row, and that row has 360.00 EUR. The row does not know the other parts.',
      options: 2,
    },
  ],
  screens: [
    'idle',
    'sending',
    PAID,
    'idle',
    'sending',
    'unknown',
    'idle',
    'sending',
    PAID,
    'idle',
    'sending',
    'unknown',
    'unknown',
    ...Array<'none'>(6).fill('none'),
    ...Array<typeof PAID>(5).fill(PAID),
  ],
  // Each screen of the page, in the order in which it first appears.
  amounts: ['120.00 EUR', '380.00 EUR', '120.00 EUR'],
});
