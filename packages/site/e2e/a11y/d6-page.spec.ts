// The D6 Batch versus real time page in real Chromium (P1-110.D6). support/lesson-page.ts says what
// it checks. The lesson has a view of the customer's app. The break and the fix have the same late
// clock and the same 4 payments, so compare mode lines them up. The 2 limit runs have the same 2
// payments. The amounts and the dates are those of docs/models/batch-cutoff.md.
import { lessonPageTests } from '../support/lesson-page.ts';

const GOOD = 'before-cut-off-quiet';
const BREAK = 'own-clock-skew';
const FIX = 'stored-date-skew';
const UTC = 'utc-date-limit';
const LIMIT = 'business-date-limit';
const FLIGHT = 'in-flight-at-cut-off';

const DATE_FROM_UTC = 'Date from the UTC clock';
const order = (n: number, day: number, amount = '120.00') =>
  `p-${String(n)}${amount} EUR2027-06-${String(day)}`;
const calendar = (day: number) => `EUR17:002027-06-${String(day)}`;
const FILE = 'file-143 payments360.00 EUR';
// An order keeps its amount and its business date. It has no status.
const STATUS = ['STATUS', 'posted', 'done'];

lessonPageTests({
  page: '/en/lessons/d6-batch-real-time-cut-off-end-of-day/',
  title: 'Batch versus real time, cut-off and end of day',
  // No step has a stage: the closed list has no stage for the end of a day.
  steps: [
    ['stakes', GOOD, null],
    ['good-day', GOOD, null],
    ['end-of-day', GOOD, null],
    ['late-clock', BREAK, null],
    ['wrong-day', BREAK, null],
    ['app-says-done', BREAK, null],
    ['no-file', BREAK, null],
    ['one-date', FIX, null],
    ['close-and-change', FIX, null],
    ['next-day', FIX, null],
    ['utc-day', UTC, null],
    ['two-pass', UTC, null],
    ['options', UTC, null],
    ['limit-day', LIMIT, null],
    ['limit-refused', LIMIT, null],
    ['holiday', LIMIT, null],
    ['costs', LIMIT, null],
    ['in-flight', FLIGHT, null],
    ['when-not', FLIGHT, null],
    ['audit', FIX, null],
    ['decide-authority', FIX, null],
    ['decide-after-cut-off', FIX, null],
    ['decide-late-events', FIX, null],
    ['decide-limit-day', FIX, null],
  ],
  runs: [
    ['late-clock', 'the naive design'],
    ['one-date', 'the fixed design'],
    ['utc-day', 'the date from the UTC clock'],
    ['limit-day', 'the limit for one business date'],
    ['in-flight', 'a payment in flight at the cut-off'],
    ['audit', 'the fixed design'],
  ],
  // The rows: each payment of a closed day is in its file, and the limit counts one business day.
  rows: 'hh',
  violated: {
    'wrong-day': 'vh',
    'app-says-done': 'vh',
    'no-file': 'vh',
    'two-pass': 'hv',
    options: 'hv',
  },
  discrepancy: ['no-file', 0, 'Violated · 360.00 EUR, expected 480.00 EUR (−120.00 EUR)'],
  compare: {
    naive: [['wrong-day', 'vh']],
    first: ['Limit for one business date', 'hh'],
    alternatives: {
      'utc-day': [DATE_FROM_UTC, 'hh'],
      'two-pass': [DATE_FROM_UTC, 'hv'],
      options: [DATE_FROM_UTC, 'hv'],
    },
    // The break has one payment of our customer, and it comes after the cut-off.
    missing: ['good-day', 'limit-refused', 'holiday', 'costs'],
  },
  scene: [
    { step: 'stakes', node: 'orders', shows: [order(1, 14), order(2, 14)], not: STATUS },
    { step: 'good-day', node: 'orders', shows: [order(3, 14)] },
    { step: 'end-of-day', node: 'orders', shows: [order(4, 15)] },
    { step: 'end-of-day', node: 'job', shows: [FILE, 'CLOSED'] },
    { step: 'late-clock', node: 'payments-2', shows: ['SKEWED'] },
    { step: 'late-clock', node: 'job', shows: [FILE] },
    { step: 'wrong-day', node: 'orders', shows: [order(4, 14)] },
    { step: 'app-says-done', node: 'app', shows: ['DONE'] },
    { step: 'one-date', node: 'calendar', shows: [calendar(14)], not: STATUS },
    { step: 'one-date', node: 'job', shows: ['PAYMENTS'], not: ['file-14', 'CLOSED'] },
    { step: 'close-and-change', node: 'calendar', shows: [calendar(15)] },
    { step: 'close-and-change', node: 'job', shows: [FILE, 'CLOSED'] },
    { step: 'next-day', node: 'orders', shows: [order(3, 14), order(4, 15)] },
    { step: 'next-day', node: 'payments-2', shows: ['SKEWED'] },
    { step: 'utc-day', node: 'orders', shows: [order(1, 14, '450.00')] },
    { step: 'two-pass', node: 'orders', shows: [order(1, 14, '450.00'), order(2, 15, '450.00')] },
    { step: 'limit-day', node: 'orders', shows: [order(1, 15, '450.00')] },
    { step: 'limit-refused', node: 'orders', shows: [order(1, 15, '450.00')], not: ['p-2'] },
    { step: 'limit-refused', node: 'app', shows: ['FAILED'] },
    { step: 'in-flight', node: 'orders', shows: [order(3, 14), order(4, 15)] },
  ],
  hops: [
    {
      step: 'good-day',
      count: 3,
      newest: 'Payments service 2 → Mobile app BALANCE 380.00 EUR 2 ms',
      meters: ['188 ms', '0'],
    },
    {
      step: 'wrong-day',
      count: 1,
      newest: 'Mobile app → Payments service 2 PAY 120.00 EUR 2 ms',
      meters: ['342 ms', '0'],
    },
    {
      step: 'app-says-done',
      count: 2,
      newest: 'Payments service 2 → Mobile app DONE 120.00 EUR 2 ms',
      meters: ['344 ms', '0'],
    },
    {
      step: 'two-pass',
      count: 6,
      newest: 'Payments service 2 → Mobile app BALANCE 100.00 EUR 2 ms',
      meters: ['1 268 ms', '0'],
    },
    {
      step: 'limit-refused',
      count: 6,
      newest: 'Payments service 2 → Mobile app BALANCE 550.00 EUR 2 ms',
      meters: ['1 268 ms', '0'],
    },
    {
      step: 'in-flight',
      count: 3,
      newest: 'Payments service 2 → Mobile app BALANCE 380.00 EUR 2 ms',
      meters: ['305 ms', '0'],
    },
  ],
  axe: ['no-file', 'next-day', 'options', 'limit-refused', 'decide-limit-day'],
  questions: [
    {
      step: 3,
      reveal: 4,
      question: 'Service 2 is 90 s late and gets a payment at 17:00:40. Which date does it give?',
      answer: '14 June: its clock is before the cut-off.',
      other: '15 June: the day changed at 17:00.',
      reason: 'That clock reads 16:59:12, which is before 17:00.',
    },
    {
      step: 5,
      reveal: 6,
      question: 'The file of 14 June is closed. Where is this payment?',
      answer: 'In no file.',
      other: 'In the file of 15 June.',
      reason: 'The job built the file of 14 June at 17:00, before this order.',
    },
    {
      step: 10,
      reveal: 11,
      question: 'The count starts at 00:00 UTC. Does the payment at 08:10 local time pass?',
      answer: 'Yes: it is the first payment of a new UTC day.',
      other: 'No: 900.00 EUR is more than the limit.',
      reason: '08:10 local time is 00:10 UTC, so the UTC date is new.',
      options: 2,
    },
  ],
  screens: [
    'idle',
    'done',
    'Balance, 380.00 EUR.',
    'idle',
    'sending',
    'done',
    'Balance, 380.00 EUR.',
    'idle',
    'idle',
    'done',
    'done',
    'Balance, 100.00 EUR.',
    'Balance, 100.00 EUR.',
    'done',
    'failed',
    'Balance, 550.00 EUR.',
    'Balance, 550.00 EUR.',
    ...Array<'done'>(7).fill('done'),
  ],
  // Each different screen of the page, in the order in which it first appears.
  // prettier-ignore
  amounts: [
    '120.00 EUR', '380.00 EUR', '120.00 EUR', '450.00 EUR', '100.00 EUR', '450.00 EUR', '550.00 EUR',
  ],
});
