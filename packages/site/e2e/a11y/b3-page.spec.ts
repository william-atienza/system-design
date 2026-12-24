// The B3 Isolation levels page in real Chromium (P1-18.B3). support/lesson-page.ts says what it
// checks. The lesson has no app view: the app gets one reply for each withdrawal. The second
// invariant is about two wallets, so the runs with one wallet do not check it.
import { lessonPageTests } from '../support/lesson-page.ts';

const GOOD = 'read-committed-serial';
const BREAK = 'read-committed-pair';
const FIX = 'snapshot-pair';
const LOCK = 'row-lock-pair';
const SKEW = 'snapshot-skew';
const REFUSED = 'serializable-snapshot-skew';

lessonPageTests({
  page: '/en/lessons/b3-isolation-levels-and-balances/',
  title: 'Isolation levels and balances',
  steps: [
    ['stakes', GOOD, 'Ledger write'],
    ['one-at-a-time', GOOD, 'Ledger write'],
    ['good-day', GOOD, 'Ledger write'],
    ['both-read', BREAK, 'Record'],
    ['second-waits', BREAK, 'Ledger write'],
    ['replaced', BREAK, 'Ledger write'],
    ['lost-update', BREAK, 'Reply'],
    ['snapshot', FIX, 'Record'],
    ['first-writer', FIX, 'Ledger write'],
    ['version-check', FIX, 'Ledger write'],
    ['retry', FIX, 'Ledger write'],
    ['alt-row-lock', LOCK, 'Record'],
    ['alt-deadlock', LOCK, 'Ledger write'],
    ['alt-lock-cost', LOCK, 'Ledger write'],
    ['alt-serializable', LOCK, 'Reply'],
    ['two-wallets', SKEW, 'Ledger write'],
    ['both-check', SKEW, 'Record'],
    ['skew', SKEW, 'Ledger write'],
    ['limit-broken', SKEW, 'Reply'],
    ['costs', SKEW, null],
    ['serializable-aborts', REFUSED, 'Ledger write'],
    ['serializable-rejects', REFUSED, 'Reply'],
    ['when-not', REFUSED, null],
    ['level-names', REFUSED, null],
    ['audit', FIX, null],
    ['decide-combined-limit', FIX, null],
    ['decide-no-retry', FIX, null],
    ['decide-fee-account', FIX, null],
    ['decide-level-name', FIX, null],
  ],
  runs: [
    ['both-read', 'the naive design'],
    ['snapshot', 'the fixed design'],
    ['alt-row-lock', 'the row lock design'],
  ],
  rows: 'hu',
  violated: {
    'lost-update': 'vu',
    'two-wallets': 'hh',
    'both-check': 'hh',
    skew: 'hh',
    'limit-broken': 'hv',
    costs: 'hv',
    'serializable-aborts': 'hh',
    'serializable-rejects': 'hh',
    'when-not': 'hh',
    'level-names': 'hh',
  },
  discrepancy: ['lost-update', 0, 'Violated · 420.00 EUR, expected 300.00 EUR (+120.00 EUR)'],
  compare: {
    naive: [['lost-update', 'vu']],
    alternatives: {
      'alt-row-lock': ['Row lock design', 'hu'],
      'alt-deadlock': ['Row lock design', 'hu'],
      'alt-lock-cost': ['Row lock design', 'hu'],
      'alt-serializable': ['Serializable snapshot design', 'hu'],
    },
    missing: [
      'retry',
      'alt-lock-cost',
      'serializable-rejects',
      'when-not',
      'level-names',
      'audit',
      'decide-combined-limit',
      'decide-no-retry',
      'decide-fee-account',
      'decide-level-name',
    ],
  },
  scene: [
    { step: 'stakes', node: 'ledger', shows: ['bank', 'wallet', '500.00 EUR'] },
    { step: 'good-day', node: 'accounts', shows: ['wallet300.00 EURv3'] },
    // READ with its version, then WRITE, of each withdrawal (P1-255).
    {
      step: 'both-read',
      node: 'accounts',
      shows: ['KEYBALANCEVERSION', 'KEYREADWRITE', 'w-2500.00 EUR v1—'],
    },
    {
      step: 'lost-update',
      node: 'accounts',
      shows: ['w-1500.00 EUR v1380.00 EUR', 'w-2500.00 EUR v1420.00 EUR'],
    },
    { step: 'second-waits', node: 'tx-2', shows: ['BLOCKED'] },
    { step: 'replaced', node: 'accounts', shows: ['420.00 EUR'] },
    { step: 'version-check', node: 'tx-2', shows: ['ABORTED'] },
    {
      step: 'version-check',
      node: 'accounts',
      shows: ['wallet380.00 EURv2', 'w-2500.00 EUR v1—'],
    },
    {
      step: 'retry',
      node: 'accounts',
      shows: ['wallet300.00 EURv3', 'w-2380.00 EUR v2300.00 EUR'],
      not: ['420.00 EUR'],
    },
    { step: 'alt-deadlock', node: 'tx-1', shows: ['BLOCKED'] },
    { step: 'alt-deadlock', node: 'tx-2', shows: ['ABORTED'] },
    { step: 'limit-broken', node: 'accounts', shows: ['wallet-1', '0.00 EUR', '−100.00 EUR'] },
    { step: 'serializable-aborts', node: 'tx-2', shows: ['ABORTED'] },
    { step: 'serializable-rejects', node: 'tx-2', shows: ['REJECTED'] },
    { step: 'level-names', node: 'accounts', shows: ['wallet-2', '200.00 EUR'] },
  ],
  hops: [
    {
      step: 'lost-update',
      count: 2,
      newest: 'Withdrawal w-2 → Mobile app DONE 80.00 EUR 20 ms',
      meters: ['20 ms', '200.00 EUR'],
    },
    {
      step: 'serializable-rejects',
      count: 2,
      newest: 'Withdrawal w-2 → Mobile app REJ 300.00 EUR 20 ms',
      meters: ['70 ms', '300.00 EUR'],
    },
  ],
  axe: ['lost-update', 'limit-broken', 'decide-level-name'],
  questions: [
    {
      step: 4,
      reveal: 5,
      question: 'w-1 commits 380.00 EUR, and then w-2 gets the lock. What does w-2 write?',
      answer: '420.00 EUR: it uses the 500.00 EUR that it read.',
      other: '300.00 EUR: it reads the new balance first.',
      reason: 'Read committed has no check before a write.',
    },
    {
      step: 8,
      reveal: 9,
      question:
        'w-1 commits version v2, but w-2 read version v1. What does the database do with w-2?',
      answer: 'It aborts w-2.',
      other: 'It lets w-2 write 420.00 EUR.',
      reason: 'The row has a newer version than the snapshot of w-2.',
    },
    {
      step: 11,
      reveal: 12,
      question: 'Both withdrawals hold the shared lock, and each must now write. What occurs?',
      answer: 'Each waits for the other, and the database aborts one.',
      other: 'w-2 waits, and then it writes 300.00 EUR.',
      reason: 'A writer waits until no other transaction holds the shared lock.',
    },
  ],
});
