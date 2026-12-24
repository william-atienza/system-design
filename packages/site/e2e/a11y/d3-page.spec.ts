// The D3 Saga for transfers page in real Chromium (P1-18.D3). support/lesson-page.ts says what it
// checks. The lesson has no app view. Its scene cannot show the choreographed run
// (docs/design/scenes/d3-saga-for-transfers.md), so compare mode offers the naive and the fixed
// design only: the second alternative step has the naive design at the right.
import { lessonPageTests } from '../support/lesson-page.ts';

const GOOD = 'no-saga-good';
const BREAK = 'no-saga-crash';
const FIX = 'saga-crash';
const REFUSED = 'saga-refused';
const LATE = 'saga-late-credit';
const REPAIR = 'saga-repair';

lessonPageTests({
  page: '/en/lessons/d3-saga-for-transfers/',
  title: 'Saga for transfers',
  steps: [
    ['stakes', GOOD, 'Request'],
    ['two-commits', GOOD, 'Ledger write'],
    ['debit-crash', BREAK, 'Ledger write'],
    ['partial', BREAK, 'Ledger write'],
    ['saga-log', FIX, 'Record'],
    ['continues', FIX, 'Ledger write'],
    ['alt-events', FIX, null],
    ['alt-one-place', FIX, null],
    ['refused', REFUSED, 'Authorise'],
    ['refund', REFUSED, 'Reverse'],
    ['costs', REFUSED, null],
    ['no-reply', LATE, 'Request'],
    ['cancel-first', LATE, 'Reverse'],
    ['late-credit', LATE, 'Authorise'],
    ['when-not', LATE, null],
    ['refund-fails', REPAIR, 'Reverse'],
    ['alarm', REPAIR, 'Timeout'],
    ['retries', REPAIR, 'Retry'],
    ['needs-repair', REPAIR, 'Record'],
    ['audit', REPAIR, null],
    ['decide-refund-fails', FIX, null],
    ['decide-five-services', FIX, null],
    ['decide-deadline', FIX, null],
  ],
  runs: [
    ['debit-crash', 'the naive design'],
    ['saga-log', 'the fixed design'],
  ],
  violated: { partial: 'vv' },
  discrepancy: ['partial', 1, 'Violated · 120.00 EUR, expected 0.00 EUR (+120.00 EUR)'],
  compare: {
    naive: [['partial', 'vv']],
    alternatives: { 'alt-one-place': ['Naive design', 'vv'] },
    missing: [
      'refund',
      'costs',
      'cancel-first',
      'late-credit',
      'when-not',
      'alarm',
      'retries',
      'needs-repair',
      'audit',
    ],
  },
  scene: [
    { step: 'two-commits', node: 'ledger', shows: ['wallet a', 'clearing', 'wallet b'] },
    { step: 'debit-crash', node: 'transfers', shows: ['CRASHED'] },
    { step: 'partial', node: 'ledger', shows: ['wallet a', 'clearing'], not: ['wallet b'] },
    { step: 'partial', node: 'receiver', shows: [], not: ['tr-1'] },
    { step: 'saga-log', node: 'saga-log', shows: ['tr-1', 'crediting', '120.00 EUR'] },
    { step: 'continues', node: 'saga-log', shows: ['completed'] },
    { step: 'refused', node: 'receiver', shows: ['rejected'] },
    { step: 'refund', node: 'sender', shows: ['refunded'] },
    { step: 'refund', node: 'saga-log', shows: ['compensated'] },
    { step: 'refund', node: 'app', shows: ['FAILED'] },
    { step: 'cancel-first', node: 'receiver', shows: ['cancelled'] },
    { step: 'late-credit', node: 'ledger', shows: ['wallet a'], not: ['wallet b'] },
    { step: 'refund-fails', node: 'sender', shows: ['CRASHED', 'posted'] },
    { step: 'alarm', node: 'saga-log', shows: ['refunding', 'STUCK'] },
    { step: 'needs-repair', node: 'saga-log', shows: ['needs-repair', 'NEEDS REPAIR'] },
  ],
  hops: [
    {
      step: 'partial',
      count: 3,
      newest: 'Sender wallet → Transfers service OK 120.00 EUR 20 ms',
      meters: ['560 ms', '120.00 EUR'],
    },
    {
      step: 'refund',
      count: 8,
      newest: 'Transfers service → Mobile app FAI 120.00 EUR 20 ms',
      meters: ['160 ms', '240.00 EUR'],
    },
    {
      step: 'late-credit',
      count: 10,
      newest: 'Receiver wallet → Transfers service VOID 120.00 EUR 20 ms',
      meters: ['3 100 ms', '240.00 EUR'],
    },
    {
      step: 'needs-repair',
      count: 7,
      newest: 'Transfers service → Sender wallet REF 120.00 EUR lost',
      meters: ['172 800 100 ms', '120.00 EUR'],
    },
  ],
  axe: ['partial', 'continues', 'needs-repair', 'decide-deadline'],
  questions: [
    {
      step: 2,
      reveal: 3,
      question: 'The transfers service restarts. What happens to the 120.00 EUR in clearing?',
      answer: 'It stays in clearing.',
      other: 'The database gives it back.',
      reason: 'The crash removed the memory of the transfer.',
    },
    {
      step: 8,
      reveal: 9,
      question:
        'The credit cannot post, and 120.00 EUR is in clearing. What does the coordinator do?',
      answer: 'It requests a refund.',
      other: 'It deletes the debit entry.',
      reason: 'A committed entry stays in the ledger.',
    },
    {
      step: 11,
      reveal: 12,
      question: 'At 1 060 ms the timer of the step runs out. What does the coordinator do first?',
      answer: 'It requests a cancel.',
      other: 'It requests the refund.',
      reason: 'The credit can still arrive.',
    },
  ],
});
