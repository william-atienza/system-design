// The G1 Reconciliation page in real Chromium (P1-18.G1). support/lesson-page.ts says what it
// checks. The lesson has no app view: the model has no customer app.
import { lessonPageTests } from '../support/lesson-page.ts';

const GOOD = 'tolerance-good-day';
const BREAK = 'tolerance-three-faults';
const FIX = 'zero-tolerance-three-faults';
const LINE = 'Payment processor → Reconciler LINE 120.00 EUR';

lessonPageTests({
  page: '/en/lessons/g1-reconciliation/',
  title: 'Reconciliation',
  steps: [
    ['stakes', GOOD, 'Request'],
    ['good-day', GOOD, 'Reconcile'],
    ['three-faults', BREAK, 'Request'],
    ['hidden', BREAK, 'Reconcile'],
    ['zero-tolerance', FIX, 'Settle'],
    ['mismatch', FIX, 'Reconcile'],
    ['duplicate', FIX, 'Reconcile'],
    ['day-1-close', FIX, 'Reconcile'],
    ['late-line', FIX, 'Settle'],
    ['cleared', FIX, 'Reconcile'],
    ['alt-no-reconciliation', FIX, null],
    ['alt-gross-settlement', FIX, null],
    ['costs', FIX, null],
    ['when-not', FIX, null],
    ['evidence', FIX, null],
    ['rules', FIX, null],
    ['decide-small-tolerance', FIX, null],
    ['decide-no-line', FIX, null],
    ['decide-no-reply', FIX, null],
  ],
  runs: [
    ['three-faults', 'the naive design'],
    ['zero-tolerance', 'the fixed design'],
  ],
  violated: { hidden: 'hv' },
  discrepancy: ['hidden', 1, 'Violated · 0.50 EUR, expected 0.00 EUR (+0.50 EUR)'],
  compare: {
    naive: [['hidden', 'hv']],
    alternatives: {
      'alt-no-reconciliation': ['No reconciliation design', 'vv'],
      'alt-gross-settlement': ['Gross settlement design', 'hh'],
    },
    missing: ['mismatch'],
  },
  scene: [
    { step: 'good-day', node: 'reconciler', shows: ['DONE'] },
    { step: 'hidden', node: 'breaks', shows: ['twice', 'late'], not: ['0.50 EUR'] },
    { step: 'mismatch', node: 'breaks', shows: ['DISCREPANCY', 'amount', '0.50 EUR'] },
    { step: 'duplicate', node: 'ledger', shows: ['suspense', '120.00 EUR'] },
    { step: 'day-1-close', node: 'breaks', shows: ['in-2', 'no-line'] },
    { step: 'cleared', node: 'breaks', shows: ['in-2', 'late'], not: ['no-line'] },
  ],
  hops: [
    {
      step: 'mismatch',
      count: 10,
      newest: `${LINE} 20 ms`,
      meters: ['1 020 ms', '599.50 EUR'],
    },
    {
      step: 'cleared',
      count: 11,
      newest: `${LINE} 20 ms`,
      meters: ['2 040 ms', '839.50 EUR'],
    },
  ],
  axe: ['hidden', 'cleared', 'decide-no-reply'],
  questions: [
    {
      step: 2,
      reveal: 3,
      question:
        'Line 1 is 0.50 EUR less than its posting. The tolerance is 1.00 EUR. What does the reconciler do?',
      answer: 'It matches the line and records nothing.',
      other: 'It records a break of 0.50 EUR.',
      reason: '0.50 EUR is below the tolerance, so the line matches.',
    },
    {
      step: 4,
      reveal: 5,
      question:
        'Line 1 is again 0.50 EUR less than its posting. Now the tolerance is zero. What does the reconciler do?',
      answer: 'It records a break of 0.50 EUR.',
      other: 'It reverses the posting of line 1.',
      reason: 'With zero tolerance, each difference is a break.',
    },
    {
      step: 8,
      reveal: 9,
      question: 'The late line agrees with payment 2. How many breaks stay open?',
      answer: '2 breaks: the 0.50 EUR and the duplicate.',
      other: '1 break: the duplicate.',
      reason: 'The reconciler clears only the late break.',
    },
  ],
});
