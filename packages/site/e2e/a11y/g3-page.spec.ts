// The G3 Active-passive disaster recovery page in real Chromium (P1-110.G3). support/lesson-page.ts
// says what it checks. The lesson has no app view. The alternatives part plays a run with one
// payment (`long-wait-one`), and compare mode keeps the run with three payments (`long-wait-slow`).
import { lessonPageTests } from '../support/lesson-page.ts';

const GOOD = 'good';
const BREAK = 'slow-unfenced';
const FIX = 'slow-fenced';
const WAIT = 'long-wait-one';
const BACK = 'region-back';
const TEST = 'long-wait';

lessonPageTests({
  page: '/en/lessons/g3-active-passive-disaster-recovery/',
  title: 'Active-passive disaster recovery',
  steps: [
    ['stakes', GOOD, 'Request'],
    ['two-regions', GOOD, 'Reply'],
    ['slow-link', BREAK, 'Request'],
    ['failover', BREAK, 'Timeout'],
    ['two-primaries', BREAK, 'Ledger write'],
    ['fence', FIX, 'Request'],
    ['fence-first', FIX, 'Timeout'],
    ['refused', FIX, 'Reply'],
    ['retried', FIX, 'Retry'],
    ['alt-long-wait', WAIT, 'Request'],
    ['alt-no-failover', WAIT, 'Reply'],
    ['alt-person', WAIT, null],
    ['before-crash', BACK, 'Ledger write'],
    ['lost', BACK, 'Timeout'],
    ['back', BACK, 'Retry'],
    ['recovered', BACK, 'Reconcile'],
    ['costs', BACK, null],
    ['when-not', FIX, null],
    ['failover-test', TEST, 'Ledger write'],
    ['test-result', TEST, 'Timeout'],
    ['audit', TEST, null],
    ['decide-fence', FIX, null],
    ['decide-wait', FIX, null],
    ['decide-return', FIX, null],
  ],
  // Each run after the break has the fence. The lesson names the runs with the wait of 600 ms.
  runs: [
    ['slow-link', 'the naive design'],
    ['fence', 'the fixed design'],
    ['alt-long-wait', 'the longer wait'],
    ['before-crash', 'the fixed design'],
    ['when-not', 'the fixed design'],
    ['failover-test', 'the longer wait'],
    ['decide-fence', 'the fixed design'],
  ],
  // The first row is the paid payment, the second one is the RTO.
  violated: {
    'two-primaries': 'vh',
    lost: 'vh',
    back: 'vh',
    'test-result': 'vv',
    audit: 'vv',
  },
  discrepancy: ['two-primaries', 0, 'Violated · 240.00 EUR, expected 360.00 EUR (−120.00 EUR)'],
  compare: {
    naive: [['two-primaries', 'vh']],
    alternatives: {
      'alt-long-wait': ['Longer wait', 'hh'],
      'alt-no-failover': ['Longer wait', 'hh'],
      'alt-person': ['Longer wait', 'hh'],
    },
    missing: ['retried', 'lost', 'back', 'recovered', 'costs', 'test-result', 'audit'],
  },
  scene: [
    { step: 'two-regions', node: 'region-b', shows: ['pay-1', '380.00 EUR'] },
    { step: 'failover', node: 'region-b', shows: ['PRIMARY'] },
    { step: 'failover', node: 'region-a', shows: ['pay-1'], not: ['FENCED'] },
    { step: 'two-primaries', node: 'region-a', shows: ['pay-2', '260.00 EUR'] },
    { step: 'two-primaries', node: 'region-b', shows: ['pay-3', '260.00 EUR'], not: ['pay-2'] },
    { step: 'fence-first', node: 'region-a', shows: ['FENCED'] },
    { step: 'refused', node: 'region-a', shows: ['FENCED'], not: ['pay-2'] },
    { step: 'refused', node: 'region-b', shows: ['pay-3'], not: ['pay-2'] },
    { step: 'retried', node: 'region-b', shows: ['PRIMARY', 'pay-2', '140.00 EUR'] },
    { step: 'alt-no-failover', node: 'region-b', shows: ['pay-1'], not: ['PRIMARY'] },
    { step: 'before-crash', node: 'region-a', shows: ['CRASHED', 'pay-2'] },
    { step: 'lost', node: 'router', shows: ['TIMEOUT'] },
    { step: 'lost', node: 'region-b', shows: ['PRIMARY', 'pay-1'], not: ['pay-2'] },
    { step: 'back', node: 'region-a', shows: ['UP'] },
    { step: 'back', node: 'region-b', shows: ['pay-3'], not: ['pay-2'] },
    { step: 'recovered', node: 'region-a', shows: ['FENCED'] },
    { step: 'recovered', node: 'region-b', shows: ['pay-2', '140.00 EUR'] },
    { step: 'test-result', node: 'region-b', shows: ['PRIMARY', 'pay-3'], not: ['pay-2'] },
    { step: 'decide-return', node: 'region-b', shows: ['pay-2', '140.00 EUR'] },
  ],
  hops: [
    {
      step: 'two-regions',
      count: 6,
      newest: 'Region B → Region A ACK 120.00 EUR 40 ms',
      meters: ['420 ms', '0'],
    },
    {
      step: 'refused',
      count: 13,
      newest: 'Region A → Payment router NO 120.00 EUR 20 ms',
      meters: ['610 ms', '0'],
    },
    {
      step: 'retried',
      count: 17,
      newest: 'Payment router → Mobile app PAID 120.00 EUR 20 ms',
      meters: ['730 ms', '0'],
    },
    {
      step: 'alt-no-failover',
      count: 6,
      newest: 'Region B → Region A ACK 120.00 EUR 40 ms',
      meters: ['720 ms', '0'],
    },
    {
      step: 'recovered',
      count: 18,
      newest: 'Region B → Region A ACK 120.00 EUR 40 ms',
      meters: ['1 600 ms', '0'],
    },
  ],
  axe: ['two-primaries', 'retried', 'test-result', 'decide-return'],
  questions: [
    {
      step: 3,
      reveal: 4,
      question: 'The late pay-2 arrives at region A. What does region A do?',
      answer: 'It posts pay-2.',
      other: 'It refuses pay-2.',
      reason: 'No system told region A of the failover',
    },
    {
      step: 6,
      reveal: 8,
      question: 'The late pay-2 arrives at region A. What occurs with pay-2?',
      answer: 'The app retries it, and region B posts it.',
      other: 'It is lost.',
      reason: 'A fenced region refuses each write.',
    },
  ],
});
