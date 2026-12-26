// The E1 Circuit breaker and bulkhead page in real Chromium (P1-18.E1). support/lesson-page.ts says
// what it checks.
import { lessonPageTests } from '../support/lesson-page.ts';

const GOOD = 'shared-pool-quiet';
const BREAK = 'shared-pool-slow';
const FIX = 'breaker-bulkhead-slow';

lessonPageTests({
  page: '/en/lessons/e1-circuit-breaker-bulkhead/',
  title: 'Circuit breaker and bulkhead',
  steps: [
    ['stakes', GOOD, 'Request'],
    ['good-day', GOOD, 'Request'],
    ['slow-core', BREAK, 'Request'],
    ['wallet-waits', BREAK, 'Request'],
    ['deadline-missed', BREAK, 'Timeout'],
    ['paid-late', BREAK, 'Reply'],
    ['own-pools', FIX, 'Request'],
    ['rejected-full', FIX, 'Reply'],
    ['wallet-on-time', FIX, 'Request'],
    ['breaker-open', FIX, 'Timeout'],
    ['rejected-open', FIX, 'Reply'],
    ['half-open', FIX, 'Request'],
    ['probe', FIX, 'Reply'],
    ['alt-bulkhead-only', FIX, null],
    ['alt-larger-pool', FIX, null],
    ['costs', FIX, null],
    ['when-not', FIX, null],
    ['records', FIX, null],
    ['rules', FIX, null],
    ['decide-limit', FIX, null],
    ['decide-open-reply', FIX, null],
    ['decide-no-reply', FIX, null],
    ['decide-probe-count', FIX, null],
  ],
  runs: [
    ['slow-core', 'the naive design'],
    ['own-pools', 'the fixed design'],
  ],
  violated: { 'deadline-missed': 'vh', 'paid-late': 'vh' },
  discrepancy: ['deadline-missed', 0, 'Violated · 1 payment, expected 0 payments (+1 payment)'],
  compare: {
    naive: [['deadline-missed', 'vh']],
    alternatives: {
      'alt-bulkhead-only': ['Bulkhead only design', 'hh'],
      'alt-larger-pool': ['Larger pool design', 'hh'],
    },
    missing: ['rejected-full', 'rejected-open', 'half-open', 'probe'],
  },
  scene: [
    { step: 'good-day', node: 'wallet', shows: ['payer', 'payee', '120.00 EUR'] },
    { step: 'slow-core', node: 'shared-pool', shows: ['IN USE 2'] },
    { step: 'slow-core', node: 'core-banking', shows: ['SLOW'] },
    // The breaker is closed from the start of the run, before its first event.
    { step: 'own-pools', node: 'breaker', shows: ['CLOSED'] },
    { step: 'breaker-open', node: 'breaker', shows: ['OPEN'], not: ['HALF', 'CLOSED'] },
    // The timeout is over when the next payment comes.
    { step: 'breaker-open', node: 'payments', shows: ['TIMEOUT'] },
    { step: 'rejected-open', node: 'payments', shows: ['UP'], not: ['TIMEOUT'] },
    { step: 'half-open', node: 'breaker', shows: ['HALF OPEN'] },
    { step: 'probe', node: 'breaker', shows: ['CLOSED'] },
  ],
  hops: [
    {
      step: 'stakes',
      count: 4,
      newest: 'Payments service → Mobile app PAID 10 ms',
      meters: ['60 ms', '120.00 EUR'],
    },
    {
      step: 'rejected-full',
      count: 5,
      newest: 'Payments service → Mobile app REJECTED 10 ms',
      meters: ['220 ms', '120.00 EUR'],
    },
  ],
  axe: ['deadline-missed', 'breaker-open', 'decide-probe-count'],
  // The app has more than one payment: each screen is of the payment that the card speaks about.
  screens: [
    'done',
    'done',
    'sending',
    'sending',
    'sending',
    'unknown',
    'sending',
    'failed',
    'done',
    'unknown',
    'failed',
    'sending',
    ...Array<'done'>(9).fill('done'),
    'unknown',
    'unknown',
  ],
  amounts: ['120.00 EUR', '120.00 EUR', '120.00 EUR', '120.00 EUR'],
  questions: [
    {
      step: 2,
      reveal: 3,
      question: 'The app now sends a wallet payment. The wallet is fast. What happens?',
      answer: 'It waits for a free slot.',
      other: 'The wallet pays it in 60 ms.',
      reason: 'Both slots hold calls to core banking.',
    },
    {
      step: 7,
      reveal: 8,
      question: 'The app now sends the wallet payment. What happens?',
      answer: 'The wallet pays it in 60 ms.',
      other: 'It waits for a free slot.',
      reason: 'The wallet has its own pool.',
    },
    {
      step: 9,
      reveal: 10,
      question:
        'The core banking slot is free again. What does the service do with account payment 3?',
      answer: 'It rejects it at once.',
      other: 'It sends it to core banking.',
      reason: 'The breaker is open, so the service rejects each account payment at once.',
    },
  ],
});
