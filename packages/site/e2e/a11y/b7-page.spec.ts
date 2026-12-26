// The B7 Decimals and rounding in ledgers page in real Chromium (P1-110.B7). support/lesson-page.ts
// says what it checks. The lesson has no app view. Part 5 compares its two rounding modes with each
// other, because the fix plays a different day.
import { lessonPageTests } from '../support/lesson-page.ts';

const BATCH = 'fee-batch-naive';
const GOOD = 'fee-whole-cents-naive';
const BREAK = 'fee-lines-naive';
const FIX = 'fee-lines-fixed';
const EVEN = 'statement-half-even';
const FLOAT = 'payment-float-naive';
const REFUND = 'refund-sign-naive';

lessonPageTests({
  page: '/en/lessons/b7-decimals-and-rounding-in-ledgers/',
  title: 'Decimals and rounding in ledgers',
  steps: [
    ['stakes', BATCH, 'Reconcile'],
    ['round-each', GOOD, 'Record'],
    ['good-day', GOOD, 'Reconcile'],
    ['fee-rounds', BREAK, 'Record'],
    ['two-more', BREAK, 'Ledger write'],
    ['cent-missing', BREAK, 'Reconcile'],
    ['money-type', FIX, 'Request'],
    ['exact-fees', FIX, 'Record'],
    ['round-once', FIX, 'Record'],
    ['last-cent', FIX, 'Record'],
    ['parts-sum', FIX, 'Ledger write'],
    ['alt-half-even', EVEN, 'Record'],
    ['alt-two-cents', EVEN, 'Ledger write'],
    ['float-boundary', FLOAT, 'Request'],
    ['costs', FLOAT, null],
    ['refund', REFUND, 'Reverse'],
    ['when-not', REFUND, null],
    ['currency-digits', REFUND, null],
    ['audit', FIX, null],
    ['decide-split', FIX, null],
    ['decide-interest', FIX, null],
    ['decide-new-currency', FIX, null],
  ],
  runs: [
    ['round-each', 'the naive design'],
    ['fee-rounds', 'the naive design'],
    ['money-type', 'the fixed design'],
    ['alt-half-even', 'the half even design'],
    ['float-boundary', 'the binary float design'],
    ['refund', 'the signed rounding design'],
    ['audit', 'the fixed design'],
  ],
  violated: {
    stakes: 'vh',
    'two-more': 'vh',
    'cent-missing': 'vh',
    'float-boundary': 'vh',
    costs: 'vh',
    refund: 'hv',
    'when-not': 'hv',
    'currency-digits': 'hv',
  },
  discrepancy: ['cent-missing', 0, 'Violated · 0.75 EUR, expected 0.76 EUR (−0.01 EUR)'],
  compare: {
    naive: [['good-day', 'vh']],
    first: ['Half up design', 'vh'],
    alternatives: {
      'alt-half-even': ['Half even design', 'hh'],
      'alt-two-cents': ['Half even design', 'hh'],
    },
    missing: ['exact-fees', 'round-once', 'last-cent', 'float-boundary', 'costs'],
  },
  scene: [
    { step: 'stakes', node: 'calculator', shows: ['rest', '499\u202f999.25 EUR', '507999.238'] },
    { step: 'stakes', node: 'control', shows: ['BREAK'] },
    // The amounts are wide, and the account names stay whole (MON-7).
    { step: 'stakes', node: 'ledger', shows: ['merchant', 'fees', '499\u202f999.25 EUR'] },
    { step: 'round-each', node: 'calculator', shows: ['fee-1', '2.00 EUR', 'EXACT EUR'] },
    { step: 'good-day', node: 'control', shows: ['DONE'] },
    { step: 'fee-rounds', node: 'calculator', shows: ['0.25 EUR', '0.254'], not: ['fee-2'] },
    { step: 'two-more', node: 'ledger', shows: ['merchant', 'fees', '0.25 EUR'] },
    { step: 'two-more', node: 'calculator', shows: ['fee-2'], not: ['fee-3'] },
    { step: 'cent-missing', node: 'control', shows: ['BREAK'] },
    { step: 'exact-fees', node: 'calculator', shows: ['fee-3', '0.254'], not: ['POSTED'] },
    // The last cent goes to fee-1 in `last-cent`, not before.
    { step: 'round-once', node: 'calculator', shows: ['0.25 EUR'], not: ['0.26 EUR'] },
    { step: 'last-cent', node: 'calculator', shows: ['0.26 EUR', '0.25 EUR'] },
    { step: 'last-cent', node: 'ledger', shows: [], not: ['EUR'] },
    { step: 'parts-sum', node: 'control', shows: ['DONE'] },
    { step: 'alt-two-cents', node: 'calculator', shows: ['0.00 EUR', '0.02 EUR', '0.04 EUR'] },
    { step: 'float-boundary', node: 'calculator', shows: ['19.98 EUR', '19.989999'] },
    { step: 'refund', node: 'calculator', shows: ['0.03 EUR', '−0.02 EUR', '−0.025'] },
  ],
  hops: [
    {
      step: 'stakes',
      count: 9,
      newest: 'Fee ledger → Reconciler TOTAL 500 000.00 EUR 20 ms',
      meters: ['360 ms', '500 000.00 EUR'],
    },
    {
      step: 'cent-missing',
      count: 7,
      newest: 'Fee ledger → Reconciler TOTAL 0.75 EUR 20 ms',
      meters: ['260 ms', '0.75 EUR'],
    },
    {
      step: 'last-cent',
      count: 3,
      newest: 'Payments service → Fee service LINE 12.70 EUR 20 ms',
      meters: ['220 ms', '0.00 EUR'],
    },
    {
      step: 'alt-two-cents',
      count: 9,
      newest: 'Fee ledger → Reconciler TOTAL 0.08 EUR 20 ms',
      meters: ['360 ms', '0.08 EUR'],
    },
  ],
  axe: ['stakes', 'cent-missing', 'parts-sum', 'costs', 'decide-new-currency'],
  questions: [
    {
      step: 3,
      reveal: 5,
      question:
        'A day has 3 payments of 12.70 EUR. The contract fee is 0.76 EUR. What does the ledger hold?',
      answer: '0.75 EUR: 0.01 EUR is missing.',
      other: '0.78 EUR: each fee rounds up.',
      reason: 'Each fee of 0.254 EUR rounds down to 0.25 EUR.',
    },
    {
      step: 8,
      reveal: 9,
      question:
        'Each of the 3 fees has 0.25 EUR, and the total is 0.76 EUR. What does the service post for the 3 fees?',
      answer: '0.26 EUR for fee-1, and 0.25 EUR for the others.',
      other: '0.26 EUR for one fee, which the service selects.',
      reason: 'The policy has a tie rule',
    },
    {
      step: 11,
      reveal: 12,
      question:
        'The 4 exact fees are 0.08 EUR together, and half-up posts 0.10 EUR. What does half-even post?',
      answer: '0.08 EUR: 2 fees go down, and 2 go up.',
      other: '0.06 EUR: each fee goes down.',
      reason: '0.005 and 0.025 EUR go down.',
    },
  ],
});
