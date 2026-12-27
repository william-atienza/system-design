// The G3 Active-passive disaster recovery page in real Chromium (P1-110.G3). support/lesson-page.ts
// says what it checks. The alternatives part plays a run with one payment
// (`long-wait-one`), and compare mode keeps the run with three payments (`long-wait-slow`).
// The payment router is its parts: the forwarder, the failover controller and the lease store.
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
    ['router-parts', GOOD, null],
    ['slow-link', BREAK, 'Request'],
    ['failover', BREAK, 'Timeout'],
    ['two-primaries', BREAK, 'Ledger write'],
    ['fence', FIX, 'Request'],
    ['fence-first', FIX, 'Timeout'],
    ['promote', FIX, 'Request'],
    ['refused', FIX, 'Reply'],
    ['retried', FIX, 'Retry'],
    ['build', FIX, null],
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
    missing: ['retried', 'lost', 'back', 'recovered', 'costs'],
  },
  scene: [
    { step: 'two-regions', node: 'region-b', shows: ['pay-1', '380.00 EUR'] },
    { step: 'failover', node: 'region-b', shows: ['PRIMARY'] },
    { step: 'failover', node: 'region-a', shows: ['pay-1'], not: ['FENCED'] },
    { step: 'two-primaries', node: 'region-a', shows: ['pay-2', '260.00 EUR'] },
    { step: 'two-primaries', node: 'region-b', shows: ['pay-3', '260.00 EUR'], not: ['pay-2'] },
    { step: 'failover', node: 'forwarder', shows: ['region-b', '2'] },
    { step: 'failover', node: 'lease-store', shows: ['EPOCH 2'] },
    { step: 'fence', node: 'lease-store', shows: ['EPOCH 1'] },
    { step: 'fence', node: 'forwarder', shows: ['region-a', '1'] },
    // The fence is in place, and region B is not the primary yet.
    { step: 'fence-first', node: 'region-a', shows: ['FENCED'] },
    { step: 'fence-first', node: 'lease-store', shows: ['EPOCH 2'] },
    { step: 'fence-first', node: 'forwarder', shows: ['region-a'], not: ['region-b'] },
    { step: 'fence-first', node: 'region-b', shows: ['pay-1'], not: ['PRIMARY'] },
    { step: 'promote', node: 'region-b', shows: ['PRIMARY'] },
    { step: 'promote', node: 'forwarder', shows: ['region-b', '2'] },
    { step: 'refused', node: 'region-a', shows: ['FENCED'], not: ['pay-2'] },
    { step: 'refused', node: 'region-b', shows: ['pay-3'], not: ['pay-2'] },
    { step: 'retried', node: 'region-b', shows: ['PRIMARY', 'pay-2', '140.00 EUR'] },
    { step: 'alt-no-failover', node: 'region-b', shows: ['pay-1'], not: ['PRIMARY'] },
    { step: 'before-crash', node: 'region-a', shows: ['CRASHED', 'pay-2'] },
    { step: 'lost', node: 'forwarder', shows: ['TIMEOUT'] },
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
      newest: 'Region B → Region A CONFIRM 120.00 EUR 40 ms',
      meters: ['420 ms', '0'],
    },
    {
      step: 'fence-first',
      count: 10,
      newest: 'Failover controller → Region A DENY 0 ms',
      meters: ['470 ms', '0'],
    },
    {
      step: 'refused',
      count: 16,
      newest: 'Region A → Forwarder NO 120.00 EUR 20 ms',
      meters: ['610 ms', '0'],
    },
    {
      step: 'retried',
      count: 20,
      newest: 'Forwarder → Mobile app PAID 120.00 EUR 20 ms',
      meters: ['730 ms', '0'],
    },
    {
      step: 'alt-no-failover',
      count: 6,
      newest: 'Region B → Region A CONFIRM 120.00 EUR 40 ms',
      meters: ['720 ms', '0'],
    },
    {
      step: 'recovered',
      count: 22,
      newest: 'Region B → Region A CONFIRM 120.00 EUR 40 ms',
      meters: ['1 600 ms', '0'],
    },
  ],
  axe: [
    'router-parts',
    'two-primaries',
    'fence-first',
    'retried',
    'build',
    'test-result',
    'decide-return',
  ],
  // `two-primaries` and `lost` show "Paid" while the primary does not have the payment.
  screens: [
    'sending',
    'done',
    'done',
    'sending',
    'sending',
    'done',
    ...Array<'sending'>(4).fill('sending'),
    'done',
    'done',
    'sending',
    ...Array<'done'>(8).fill('done'),
    'sending',
    ...Array<'done'>(5).fill('done'),
  ],
  amounts: ['120.00 EUR', '120.00 EUR'],
  questions: [
    {
      step: 4,
      reveal: 5,
      question: 'The late pay-2 arrives at region A. What does region A do?',
      answer: 'It posts pay-2.',
      other: 'It refuses pay-2.',
      reason: 'No system told region A of the failover',
    },
    {
      step: 7,
      reveal: 10,
      question: 'The late pay-2 arrives at region A. What occurs with pay-2?',
      answer: 'The app retries it, and region B posts it.',
      other: 'It is lost.',
      reason: 'A fenced region refuses each write from an old epoch.',
    },
  ],
});
