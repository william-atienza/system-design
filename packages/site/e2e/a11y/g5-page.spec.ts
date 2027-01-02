// The G5 Safe schema migration page in real Chromium (P1-110.G5). support/lesson-page.ts says what it
// checks. The lesson has a view of the customer's app. The break and the fix have the same 2 payments
// at the same times, so compare mode lines them up. The good day has its own marker names, so it does
// not play the break there. The amounts are those of docs/models/schema-migration.md.
import { expect, test } from '../support/fixtures.ts';
import { lessonPageTests } from '../support/lesson-page.ts';

const PAGE = '/en/lessons/g5-safe-schema-migration-expand-contract/';
const GOOD = 'one-version-quiet';
const BREAK = 'in-place-two-versions';
const FIX = 'expand-two-versions';
const OLD = 'expand-old-writer';
const EARLY = 'contract-early';
const LAST = 'contract-after-check';

lessonPageTests({
  page: PAGE,
  title: 'Safe schema migration with expand and contract',
  // No step has a stage: the closed list has no stage for a change of a table.
  steps: [
    ['stakes', GOOD, null],
    ['good-day', GOOD, null],
    ['one-unit', GOOD, null],
    ['in-place', BREAK, null],
    ['wrong-amount', BREAK, null],
    ['short', BREAK, null],
    ['expand', FIX, null],
    ['two-columns', FIX, null],
    ['old-column', FIX, null],
    ['fill', FIX, null],
    ['check', FIX, null],
    ['options', BREAK, null],
    ['old-writer', OLD, null],
    ['check-finds', OLD, null],
    ['costs', OLD, null],
    ['early-contract', EARLY, null],
    ['payments-stop', EARLY, null],
    ['when-not', EARLY, null],
    ['audit', LAST, null],
    ['decide-first', FIX, null],
    ['decide-contract', FIX, null],
    ['decide-window', FIX, null],
    ['decide-posted-rows', FIX, null],
  ],
  runs: [
    ['in-place', 'the naive design'],
    ['expand', 'the fixed design'],
    ['options', 'the naive design'],
    ['old-writer', 'expand, with an old writer'],
    ['early-contract', 'the early contract'],
    ['audit', 'the contract after the check'],
    ['decide-first', 'the fixed design'],
  ],
  // The rows: each posting has the amount that the customer paid, and no version uses a removed column.
  rows: 'hh',
  violated: {
    'wrong-amount': 'vh',
    short: 'vh',
    options: 'vh',
    'payments-stop': 'hv',
    'when-not': 'hv',
  },
  discrepancy: ['short', 0, 'Violated · 121.20 EUR, expected 240.00 EUR (−118.80 EUR)'],
  compare: {
    naive: [['wrong-amount', 'vh']],
    alternatives: { options: ['Naive design', 'vh'] },
    // The change in place has no good day, no fill and no check, and its readers do not read again.
    // prettier-ignore
    missing: [
      'good-day', 'one-unit', 'fill', 'check', 'check-finds', 'costs', 'when-not', 'decide-first',
      'decide-contract', 'decide-window', 'decide-posted-rows',
    ],
  },
  scene: [
    {
      step: 'stakes',
      node: 'ledger',
      shows: ['IN EUROS', 'open-1500.00w-1', 'open-2500.00w-2'],
      not: ['AMOUNT MINOR', 'STATUS'],
    },
    { step: 'good-day', node: 'ledger', shows: ['p-41120.00m-1'] },
    {
      step: 'in-place',
      node: 'ledger',
      shows: ['IN CENTS', 'open-150000w-1', 'open-250000w-2'],
    },
    {
      step: 'wrong-amount',
      node: 'ledger',
      shows: ['p-4012000m-1', 'p-41120m-1'],
      not: ['120.00'],
    },
    { step: 'short', node: 'app', shows: ['DONE'] },
    { step: 'expand', node: 'ledger', shows: ['IN EUROS', 'AMOUNT MINOR', 'open-1500.00—'] },
    { step: 'two-columns', node: 'ledger', shows: ['p-40120.0012000', 'p-41120.00—'] },
    {
      step: 'fill',
      node: 'ledger',
      shows: ['open-1500.0050000', 'open-2500.0050000', 'p-41120.0012000'],
      not: ['—'],
    },
    { step: 'check', node: 'job', shows: ['DIFFER 0'] },
    { step: 'old-writer', node: 'ledger', shows: ['p-40120.0012000', 'p-41120.00—'] },
    { step: 'check-finds', node: 'ledger', shows: ['p-41120.0012000'], not: ['—'] },
    { step: 'early-contract', node: 'ledger', shows: ['AMOUNT REMOVED', 'p-40—12000'] },
    { step: 'payments-stop', node: 'ledger', shows: ['open-1—50000'], not: ['p-41'] },
    { step: 'payments-stop', node: 'app', shows: ['FAILED'] },
    { step: 'audit', node: 'ledger', shows: ['AMOUNT REMOVED', 'p-42—12000'] },
    { step: 'audit', node: 'job', shows: ['DIFFER 0'] },
  ],
  hops: [
    {
      step: 'one-unit',
      count: 5,
      newest: 'Payments v1 → Mobile app BALANCE 380.00 EUR 4 ms',
      meters: ['40 ms', '0'],
    },
    {
      step: 'wrong-amount',
      count: 7,
      newest: 'Wallet ledger → Payments v1 POSTED 1.20 EUR 4 ms',
      meters: ['72 ms', '0'],
    },
    {
      step: 'short',
      count: 9,
      newest: 'Payments v1 → Mobile app BALANCE 498.80 EUR 4 ms',
      meters: ['80 ms', '0'],
    },
    {
      step: 'old-column',
      count: 7,
      newest: 'Payments v1 → Mobile app BALANCE 380.00 EUR 4 ms',
      meters: ['80 ms', '0'],
    },
    {
      step: 'when-not',
      count: 9,
      newest: 'Payments v1 → Mobile app BALANCE 500.00 EUR 4 ms',
      meters: ['68 ms', '0'],
    },
  ],
  axe: ['wrong-amount', 'two-columns', 'options', 'payments-stop', 'decide-posted-rows'],
  questions: [
    {
      step: 3,
      reveal: 4,
      question:
        'The column is in cents now, and version 1 sends 120.00. How much does the ledger record?',
      answer: '1.20 EUR: the ledger reads 120 as cents.',
      other: '120.00 EUR: the ledger converts the amount.',
      reason: 'Version 1 does not know the new unit.',
    },
    {
      step: 12,
      reveal: 13,
      question:
        'Version 2 writes the 2 columns, and version 1 writes one. What does the check find?',
      answer: '1 row where the 2 columns differ.',
      other: '0 rows: the fill is complete.',
      reason: 'Version 1 wrote its row after the fill.',
    },
    {
      step: 15,
      reveal: 16,
      question:
        'The job removes AMOUNT while version 1 is in service. What does the customer of version 1 see?',
      answer: 'Failed: the write of version 1 gets an error.',
      other: 'Done: the ledger ignores the old column.',
      reason: 'Version 1 names a column that the table does not have.',
    },
  ],
  screens: [
    'idle',
    'sending',
    'Balance, 380.00 EUR.',
    'idle',
    'sending',
    'Balance, 498.80 EUR.',
    'idle',
    'sending',
    'Balance, 380.00 EUR.',
    'Balance, 380.00 EUR.',
    'Balance, 380.00 EUR.',
    'Balance, 498.80 EUR.',
    'done',
    'done',
    'done',
    'idle',
    'failed',
    'Balance, 500.00 EUR.',
    'none',
    ...Array<'Balance, 380.00 EUR.'>(4).fill('Balance, 380.00 EUR.'),
  ],
  // Each different screen of the page, in the order in which it first appears.
  // prettier-ignore
  amounts: ['120.00 EUR', '380.00 EUR', '498.80 EUR', '120.00 EUR', '120.00 EUR', '500.00 EUR'],
});

// The lesson has the inspector at one step: the writes of the 2 versions, one after the other.
test('the inspector shows the write of each version', async ({ page }) => {
  await page.goto(PAGE);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
  await page.evaluate(() => {
    (document.querySelector('sd-player') as unknown as { seek(p: number): void }).seek(5);
  });
  await page.getByRole('button', { name: 'Inspect message' }).click();
  const panel = page.locator('.inspect');
  const amount = panel.locator('tbody tr').filter({ hasText: 'posting.amount' }).first();
  await expect(panel.locator('.inspect-route')).toContainText('From Payments v2 to Wallet ledger');
  await expect(amount).toContainText('12000');
  const next = page.getByRole('button', { name: 'Next message' });
  const route = panel.locator('.inspect-route');
  for (let i = 0; i < 4; i++) {
    if ((await route.textContent())?.includes('From Payments v1 to Wallet ledger')) break;
    await next.click();
  }
  await expect(route).toContainText('From Payments v1 to Wallet ledger');
  await expect(amount).toContainText('120.00');
});
