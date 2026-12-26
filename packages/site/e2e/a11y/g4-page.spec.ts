// The G4 Active-active regions page in real Chromium (P1-110.G4). support/lesson-page.ts says what it
// checks. The model has no run for the two alternatives, so their steps are stills of
// the fix, and compare mode has the naive and the fixed design only.
import { lessonPageTests } from '../support/lesson-page.ts';

const GOOD = 'good';
const BREAK = 'two-debits';
const FIX = 'home-region';
const DOWN = 'home-down';

lessonPageTests({
  page: '/en/lessons/g4-active-active-regions/',
  title: 'Active-active regions',
  steps: [
    ['stakes', GOOD, 'Request'],
    ['two-regions', GOOD, 'Reply'],
    ['first-debit', BREAK, 'Ledger write'],
    ['second-debit', BREAK, 'Ledger write'],
    ['overdrawn', BREAK, 'Reconcile'],
    ['home', FIX, 'Request'],
    ['sent-home', FIX, 'Authorise'],
    ['agree', FIX, null],
    ['alt-one-writer', FIX, null],
    ['alt-split-limit', FIX, null],
    ['home-down', DOWN, 'Request'],
    ['other-home', DOWN, 'Ledger write'],
    ['no-reply', DOWN, 'Retry'],
    ['unknown', DOWN, 'Timeout'],
    ['costs', DOWN, null],
    ['when-not', FIX, null],
    ['audit', FIX, null],
    ['decide-debit', FIX, null],
    ['decide-home-down', FIX, null],
    ['decide-read', FIX, null],
  ],
  runs: [
    ['first-debit', 'the naive design'],
    ['home', 'the fixed design'],
    ['home-down', 'the fixed design'],
    ['when-not', 'the fixed design'],
  ],
  // The first row is the balance of the account, the second one is the reply on time.
  violated: {
    'second-debit': 'vh',
    overdrawn: 'vh',
    unknown: 'hv',
    costs: 'hv',
  },
  discrepancy: ['second-debit', 0, 'Violated · 600.00 EUR, expected 500.00 EUR (+100.00 EUR)'],
  compare: {
    naive: [
      ['second-debit', 'vh'],
      ['agree', 'vh'],
    ],
    alternatives: {},
    missing: ['no-reply', 'unknown', 'costs'],
  },
  scene: [
    { step: 'two-regions', node: 'region-b', shows: ['pay-1', '200.00 EUR'] },
    { step: 'first-debit', node: 'region-a', shows: ['pay-1', '200.00 EUR'] },
    { step: 'first-debit', node: 'region-b', shows: [], not: ['pay-1', 'pay-2'] },
    { step: 'second-debit', node: 'region-b', shows: ['pay-2', 'pay-1', '−100.00 EUR'] },
    { step: 'second-debit', node: 'region-a', shows: ['pay-1'], not: ['pay-2'] },
    { step: 'overdrawn', node: 'region-a', shows: ['pay-2', '−100.00 EUR'] },
    { step: 'overdrawn', node: 'region-b', shows: ['pay-1', '−100.00 EUR'] },
    { step: 'overdrawn', node: 'forwarder', shows: ['all', 'nearest'] },
    { step: 'sent-home', node: 'forwarder', shows: ['acc-1', 'region-a', 'acc-2', 'region-b'] },
    { step: 'sent-home', node: 'region-a', shows: ['pay-2', 'rejected', '200.00 EUR'] },
    { step: 'agree', node: 'region-b', shows: ['pay-1', '200.00 EUR'], not: ['pay-2'] },
    { step: 'home-down', node: 'region-a', shows: ['DOWN'] },
    { step: 'other-home', node: 'region-b', shows: ['pay-3', '300.00 EUR'] },
    { step: 'no-reply', node: 'region-a', shows: ['DOWN'], not: ['pay-1', 'pay-2'] },
    { step: 'unknown', node: 'app', shows: ['UNKNOWN'] },
    { step: 'unknown', node: 'region-a', shows: ['UP', 'pay-3'], not: ['pay-1', 'pay-2'] },
    { step: 'decide-debit', node: 'region-a', shows: ['pay-2', 'rejected'] },
  ],
  hops: [
    {
      step: 'two-regions',
      count: 6,
      newest: 'Region B → Region A CONFIRM 300.00 EUR 40 ms',
      meters: ['270 ms', '0'],
    },
    {
      step: 'second-debit',
      count: 9,
      newest: 'Forwarder → Mobile app PAID 300.00 EUR 20 ms',
      meters: ['230 ms', '0'],
    },
    {
      step: 'sent-home',
      count: 10,
      newest: 'Forwarder → Mobile app NO 300.00 EUR 20 ms',
      meters: ['300 ms', '0'],
    },
    {
      step: 'no-reply',
      count: 13,
      newest: 'Forwarder → Region A POST 200.00 EUR lost',
      meters: ['1 380 ms', '0'],
    },
    {
      step: 'unknown',
      count: 15,
      newest: 'Region A → Region B CONFIRM 200.00 EUR 40 ms',
      meters: ['1 670 ms', '0'],
    },
  ],
  axe: ['overdrawn', 'agree', 'unknown', 'decide-read'],
  // `second-debit` shows "Both paid" while the account is below zero.
  screens: [
    'sending',
    'done',
    'sending',
    'both',
    'both',
    'sending',
    ...Array<'failed'>(4).fill('failed'),
    'sending',
    'done',
    'sending',
    'unknown',
    'unknown',
    ...Array<'failed'>(5).fill('failed'),
  ],
  amounts: ['300.00 EUR', '300.00 EUR', '300.00 EUR', '200.00 EUR', '200.00 EUR', '200.00 EUR'],
  questions: [
    {
      step: 2,
      reveal: 3,
      question: 'pay-2 arrives at region B, which does not have pay-1. What does region B do?',
      answer: 'It posts pay-2.',
      other: 'It rejects pay-2.',
      reason: 'Region B reads its own balance',
      options: 2,
    },
  ],
});
