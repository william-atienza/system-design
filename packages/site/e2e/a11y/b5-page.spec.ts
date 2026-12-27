// The B5 Holds page in real Chromium (P1-110.B5). support/lesson-page.ts says what it checks. The
// lesson has a view of the customer's app. The break and the fix have the same
// authorisation, capture and transfer, and the same day between the capture and its arrival. So
// compare mode lines them up. The amounts are those of docs/models/holds.md.
import { expect, test } from '../support/fixtures.ts';
import { lessonPageTests } from '../support/lesson-page.ts';

const PAGE = '/en/lessons/b5-holds-and-available-balance/';
const GOOD = 'no-hold-quiet';
const BREAK = 'no-hold-two-channels';
const FIX = 'hold-two-channels';
const AMOUNT = 'hold-amount-match';
const LATE = 'hold-late-capture';

const HELD = 'account activity: pending 120.00 EUR.';
const TAKEN = 'account activity: payment taken 118.40 EUR.';
const TWO_LINES = 'account activity: payment taken 118.40 EUR; pending 120.00 EUR.';
const BOTH = 'account activity: payment taken 450.00 EUR; payment taken 118.40 EUR.';

lessonPageTests({
  page: PAGE,
  title: 'Holds, authorisations and available balance',
  steps: [
    ['stakes', GOOD, 'Authorise'],
    ['reads', GOOD, 'Authorise'],
    ['good-day', GOOD, 'Ledger write'],
    ['no-record', BREAK, 'Authorise'],
    ['capture-late', BREAK, 'Request'],
    ['transfer-passes', BREAK, 'Request'],
    ['overdrawn', BREAK, 'Ledger write'],
    ['hold', FIX, 'Record'],
    ['refused', FIX, 'Request'],
    ['captured', FIX, 'Ledger write'],
    ['by-amount', AMOUNT, 'Record'],
    ['orphan', AMOUNT, 'Ledger write'],
    ['options', AMOUNT, null],
    ['expiry', LATE, 'Record'],
    ['swept', LATE, 'Record'],
    ['late-transfer', LATE, 'Request'],
    ['late-capture', LATE, 'Ledger write'],
    ['costs', LATE, null],
    ['when-not', FIX, null],
    ['audit', FIX, null],
    ['decide-fuel', FIX, null],
    ['decide-two-balances', FIX, null],
    ['decide-old-holds', FIX, null],
    ['decide-late-capture', FIX, null],
  ],
  runs: [
    ['no-record', 'the naive design'],
    ['hold', 'the fixed design'],
    ['by-amount', 'the hold found by its amount'],
    ['expiry', 'the fixed design'],
    ['when-not', 'the fixed design'],
  ],
  // The rows: the available balance, and the end of each hold.
  rows: 'hh',
  violated: {
    overdrawn: 'vh',
    orphan: 'hv',
    options: 'hv',
    'late-capture': 'vh',
    costs: 'vh',
  },
  discrepancy: ['orphan', 1, 'Violated · 120.00 EUR, expected 0.00 EUR (+120.00 EUR)'],
  compare: {
    naive: [['overdrawn', 'vh']],
    // Compare mode plays one pair of runs with the markers of all the steps. `good-day` has the
    // capture first, so the two runs are complete at each step of this part.
    alternatives: {
      'by-amount': ['Hold found by its amount', 'hv'],
      orphan: ['Hold found by its amount', 'hv'],
      options: ['Hold found by its reference', 'hh'],
    },
    // The steps that one of the two runs in view does not have.
    // No run of this pair has a capture with no hold.
    missing: ['late-capture', 'costs'],
  },
  scene: [
    {
      step: 'stakes',
      node: 'ledger',
      shows: ['bank cash500.00 EUR', 'customer500.00 EUR'],
      not: ['cards'],
    },
    { step: 'stakes', node: 'holds', shows: ['balancecalculated500.00 EUR'], not: ['auth-1'] },
    { step: 'reads', node: 'merchant', shows: ['AUTHORISED'] },
    { step: 'good-day', node: 'ledger', shows: ['customer118.40 EUR', 'cards118.40 EUR'] },
    { step: 'good-day', node: 'holds', shows: ['balancecalculated381.60 EUR'] },
    {
      step: 'no-record',
      node: 'holds',
      shows: ['availablecalculated500.00 EUR'],
      not: ['auth-1'],
    },
    {
      step: 'transfer-passes',
      node: 'ledger',
      shows: ['customer450.00 EUR', 'transfers450.00 EUR'],
    },
    { step: 'transfer-passes', node: 'holds', shows: ['availablecalculated50.00 EUR'] },
    { step: 'transfer-passes', node: 'app', shows: ['DONE'] },
    // The table shows the last 4 entries. The opening posting is in the count.
    { step: 'overdrawn', node: 'ledger', shows: ['+2', 'customer450.00 EUR', 'cards118.40 EUR'] },
    { step: 'overdrawn', node: 'holds', shows: ['availablecalculated−68.40 EUR'] },
    // A hold is a record: the ledger has only its opening posting.
    { step: 'hold', node: 'ledger', shows: ['customer500.00 EUR'], not: ['120.00 EUR'] },
    {
      step: 'hold',
      node: 'holds',
      shows: [
        'balancecalculated500.00 EUR',
        'heldcalculated120.00 EUR',
        'availablecalculated380.00 EUR',
        'auth-1held120.00 EUR',
      ],
    },
    { step: 'refused', node: 'app', shows: ['REJECTED'] },
    { step: 'refused', node: 'ledger', shows: ['customer500.00 EUR'], not: ['450.00 EUR'] },
    { step: 'refused', node: 'holds', shows: ['availablecalculated380.00 EUR'] },
    // The capture adds a posting, and the opening posting does not change.
    {
      step: 'captured',
      node: 'ledger',
      shows: ['bank cash500.00 EUR', 'customer118.40 EUR', 'cards118.40 EUR'],
    },
    {
      step: 'captured',
      node: 'holds',
      shows: ['availablecalculated381.60 EUR', 'auth-1captured120.00 EUR'],
    },
    {
      step: 'orphan',
      node: 'holds',
      shows: [
        'balancecalculated381.60 EUR',
        'availablecalculated261.60 EUR',
        'auth-1held120.00 EUR',
      ],
    },
    {
      step: 'swept',
      node: 'holds',
      shows: ['availablecalculated500.00 EUR', 'auth-1expired120.00 EUR'],
    },
    { step: 'late-transfer', node: 'holds', shows: ['availablecalculated50.00 EUR'] },
    { step: 'late-capture', node: 'holds', shows: ['availablecalculated−68.40 EUR'] },
  ],
  hops: [
    {
      step: 'good-day',
      count: 8,
      newest: 'Card processor → Account ledger CAPTURE 118.40 EUR 20 ms',
      meters: ['560 ms', '118.40 EUR'],
    },
    {
      step: 'capture-late',
      count: 7,
      newest: 'Merchant → Card processor CAPTURE 118.40 EUR 20 ms',
      meters: ['540 ms', '0.00 EUR'],
    },
    {
      step: 'overdrawn',
      count: 12,
      newest: 'Authorisation → Mobile app DONE 20 ms',
      meters: ['960 ms', '568.40 EUR'],
    },
    {
      step: 'swept',
      count: 9,
      newest: 'Hold sweeper → Holds and balances RELEASE 20 ms',
      meters: ['2 880 ms', '0.00 EUR'],
    },
  ],
  axe: ['overdrawn', 'captured', 'orphan', 'decide-late-capture'],
  questions: [
    {
      step: 4,
      reveal: 5,
      question: 'The app now sends a transfer of 450.00 EUR. What does the ledger do?',
      answer: 'It posts the transfer.',
      other: 'It rejects the transfer.',
      reason: 'The ledger has no record of the authorisation.',
      options: 2,
    },
    {
      step: 10,
      reveal: 11,
      question: 'The capture is 118.40 EUR. The hold is 120.00 EUR. What does the ledger do?',
      answer: 'It posts the capture, and the hold stays.',
      other: 'It posts the capture and ends the hold.',
      reason: 'No hold has the amount 118.40 EUR, and the bank approved the payment.',
    },
    {
      step: 14,
      reveal: 16,
      question: 'The capture arrives after the expiry. What does the ledger do?',
      answer: 'It posts the capture with no hold.',
      other: 'It rejects the capture.',
      reason: 'The expiry ends the hold, not the promise of the bank.',
      options: 2,
    },
  ],
  screens: [
    'idle',
    'idle',
    TAKEN,
    'idle',
    'idle',
    'done',
    BOTH,
    HELD,
    'failed',
    TAKEN,
    HELD,
    TWO_LINES,
    TWO_LINES,
    HELD,
    'idle',
    'done',
    BOTH,
    BOTH,
    ...Array<typeof TAKEN>(6).fill(TAKEN),
  ],
  // The last statement, and the screens that stay in the page.
  amounts: [
    '118.40 EUR',
    '450.00 EUR',
    '450.00 EUR',
    '118.40 EUR',
    '120.00 EUR',
    '450.00 EUR',
    '118.40 EUR',
    '120.00 EUR',
  ],
});

test('at 375 px the changed records are in the window, reduce', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(PAGE);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
  // Each step whose text says a new posting, hold or balance, but `transfer-passes` and
  // `late-transfer`, which end at the app. The window cuts no text of the 2 tables. At `swept`
  // the ledger does not change, and the window has the full table of the holds only. `by-amount` and
  // `expiry` end at the merchant: there the window has the last 2 rows of the holds.
  for (const position of [3, 7, 8, 10, 11, 12, 14, 15, 17]) {
    const cut = await page.evaluate((p) => {
      (document.querySelector('sd-player') as unknown as { seek(p: number): void }).seek(p);
      const frame = document.querySelector('.ls-scene-scroll')?.getBoundingClientRect();
      const of = (id: string) => [
        ...document.querySelectorAll(`.ls-scene [data-id="node:${id}"] text`),
      ];
      const holds = p === 11 || p === 14 ? of('holds').slice(-6) : of('holds');
      const texts = p === 15 ? holds : [...of('ledger'), ...holds];
      // The slip of the release is whole too. The figures come before the slip of the capture.
      const tags = [...document.querySelectorAll('.ls-scene .ls-packet')]
        .filter((e) => /RELEASE/.test(e.textContent))
        .filter((e) => {
          const box = e.getBoundingClientRect();
          return (
            frame && box.left < frame.right && box.top < frame.bottom && box.bottom > frame.top
          );
        });
      return [...texts, ...tags]
        .filter((e) => {
          const box = e.getBoundingClientRect();
          return (
            !frame ||
            box.left < frame.left - 0.5 ||
            box.right > frame.right + 0.5 ||
            box.top < frame.top - 0.5 ||
            box.bottom > frame.bottom + 0.5
          );
        })
        .map((e) => e.textContent);
    }, position);
    expect(cut, `step ${String(position)}`).toEqual([]);
  }
});
