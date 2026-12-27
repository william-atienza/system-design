// The C2 Consistency for balances page in real Chromium (P1-103.C2). support/lesson-page.ts says
// what it checks. The scene has one replica, so the second alternative has the naive design at the
// right.
import { lessonPageTests } from '../support/lesson-page.ts';

const GOOD = 'replica-good';
const BREAK = 'replica-late';
const FIX = 'own-write-late';
const STRONG = 'primary-late';
const DOWN = 'primary-down';

lessonPageTests({
  page: '/en/lessons/c2-consistency-for-balances/',
  title: 'Consistency for balances',
  steps: [
    ['stakes', GOOD, 'Request'],
    ['read-replica', GOOD, 'Inquiry'],
    ['paid', BREAK, 'Ledger write'],
    ['old-balance', BREAK, 'Inquiry'],
    ['pays-again', BREAK, 'Request'],
    ['double', BREAK, 'Ledger write'],
    ['late-or-wrong', BREAK, 'Inquiry'],
    ['same-payment', FIX, 'Ledger write'],
    ['asks-version', FIX, 'Inquiry'],
    ['own-write', FIX, 'Inquiry'],
    ['alt-primary', STRONG, 'Inquiry'],
    ['alt-fixed-replica', STRONG, null],
    ['primary-down', DOWN, 'Timeout'],
    ['costs', DOWN, null],
    ['when-not', FIX, null],
    ['audit', FIX, null],
    ['decide-debit-check', FIX, null],
    ['decide-statement', FIX, null],
    ['decide-two-devices', FIX, null],
  ],
  runs: [
    ['paid', 'the naive design'],
    ['same-payment', 'the fixed design'],
    ['alt-primary', 'the primary reads design'],
    ['when-not', 'the fixed design'],
  ],
  // The first row is the rent paid one time, the second one is the balance with the own payment.
  violated: {
    'old-balance': 'hv',
    'pays-again': 'hv',
    double: 'vv',
    'late-or-wrong': 'vv',
  },
  discrepancy: ['double', 0, 'Violated · 240.00 EUR, expected 120.00 EUR (+120.00 EUR)'],
  compare: {
    naive: [
      ['old-balance', 'hv'],
      ['double', 'vv'],
    ],
    alternatives: {
      'alt-primary': ['Primary reads design', 'hh'],
      'alt-fixed-replica': ['Naive design', 'vv'],
    },
    missing: [
      'own-write',
      'when-not',
      'audit',
      'decide-debit-check',
      'decide-statement',
      'decide-two-devices',
    ],
  },
  scene: [
    { step: 'read-replica', node: 'replica', shows: ['wallet-a', '380.00 EUR'] },
    { step: 'paid', node: 'primary', shows: ['380.00 EUR'] },
    { step: 'paid', node: 'replica', shows: ['500.00 EUR', 'LAGGING'] },
    { step: 'double', node: 'primary', shows: ['260.00 EUR'] },
    { step: 'double', node: 'replica', shows: ['500.00 EUR'] },
    { step: 'late-or-wrong', node: 'replica', shows: ['260.00 EUR', 'IN SYNC'], not: ['LAGGING'] },
    { step: 'asks-version', node: 'replica', shows: ['500.00 EUR', 'LAGGING'] },
    { step: 'own-write', node: 'primary', shows: ['380.00 EUR'] },
    { step: 'own-write', node: 'replica', shows: ['380.00 EUR'], not: ['LAGGING'] },
    { step: 'primary-down', node: 'primary', shows: ['DOWN'] },
    { step: 'primary-down', node: 'app', shows: ['UNKNOWN'] },
  ],
  hops: [
    {
      step: 'old-balance',
      count: 10,
      newest: 'Payments service → Mobile app BALANCE 500.00 EUR 20 ms',
      meters: ['260 ms', '0'],
    },
    {
      step: 'double',
      count: 16,
      newest: 'Payments service → Mobile app PAID 120.00 EUR 20 ms',
      meters: ['540 ms', '0'],
    },
    {
      step: 'asks-version',
      count: 8,
      newest: 'Payments service → Replica, zone B GET 20 ms',
      meters: ['220 ms', '0'],
    },
    {
      step: 'primary-down',
      count: 8,
      newest: 'Payments service → Primary, zone A GET lost',
      meters: ['1 680 ms', '0'],
    },
  ],
  axe: ['double', 'own-write', 'primary-down', 'decide-two-devices'],
  questions: [
    {
      step: 2,
      reveal: 3,
      question: 'The app reads the balance now. Which balance does it show?',
      answer: '500.00 EUR, the balance before pay-1.',
      other: '380.00 EUR, the balance after pay-1.',
      reason: 'The service reads the replica, and the replica does not have pay-1.',
    },
    {
      step: 4,
      reveal: 5,
      question: 'The second payment arrives. What does the service do?',
      answer: 'It posts a second payment, pay-2.',
      other: 'It finds pay-1 and posts nothing.',
      reason: 'The payment has a new reference, and the wallet has 380.00 EUR.',
    },
    {
      step: 8,
      reveal: 9,
      question: 'The replica does not have version 2. What does the service do?',
      answer: 'It reads the primary.',
      other: 'It gives the old balance.',
      reason: 'The primary has each payment, so no wait is necessary.',
    },
  ],
  screens: [
    'sending',
    'Balance, 380.00 EUR, updated 180 ms ago.',
    'done',
    'Balance, 500.00 EUR, updated 240 ms ago.',
    'sending',
    'both',
    'Balance, 380.00 EUR, updated 60 ms ago.',
    'done',
    'done',
    'Balance, 380.00 EUR, updated now.',
    'Balance, 380.00 EUR, updated now.',
    'Balance, 380.00 EUR, updated now.',
    'done',
    'done',
    ...Array<'Balance, 380.00 EUR, updated now.'>(5).fill('Balance, 380.00 EUR, updated now.'),
  ],
  // Each screen of the page, in the order in which it first appears.
  // prettier-ignore
  amounts: [
    '120.00 EUR', '380.00 EUR', '120.00 EUR', '500.00 EUR', '380.00 EUR', '380.00 EUR',
  ],
});
