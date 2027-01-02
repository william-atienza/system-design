// The E3 Backpressure and load shedding page in real Chromium (P1-110.E3). support/lesson-page.ts says
// what it checks. The lesson has a view of the customer's app. The break and the fix have the same slow
// ledger and the same 6 payments, so compare mode lines them up. The amounts are those of
// docs/models/backpressure.md.
import { expect, test } from '../support/fixtures.ts';
import { lessonPageTests } from '../support/lesson-page.ts';

const PAGE = '/en/lessons/e3-backpressure-and-load-shedding/';
const GOOD = 'quiet';
const BREAK = 'no-limit-slow-ledger';
const FIX = 'shed-slow-ledger';
const READS = 'shed-reads-first';
const PAYMENTS = 'shed-payments-first';
const JOB = 'job-backpressure';

const PAID = 'Balance, 380.00 EUR, updated now.';
const NOT_CHARGED = 'Balance, 500.00 EUR, updated now.';

lessonPageTests({
  page: PAGE,
  title: 'Backpressure and load shedding',
  // No step has a stage: the closed list has no stage for a line of requests.
  steps: [
    ['stakes', GOOD, null],
    ['good-day', GOOD, null],
    ['payday', BREAK, null],
    ['unknown', BREAK, null],
    ['late-debit', BREAK, null],
    ['limit', FIX, null],
    ['refused', FIX, null],
    ['accepted', FIX, null],
    ['not-charged', FIX, null],
    ['reads-first', READS, null],
    ['payments-refused', READS, null],
    ['options', READS, null],
    ['old-balance', PAYMENTS, null],
    ['payments-first', PAYMENTS, null],
    ['job', JOB, null],
    ['job-waits', JOB, null],
    ['when-not', JOB, null],
    ['audit', FIX, null],
    ['decide-before-debit', FIX, null],
    ['decide-sender', FIX, null],
    ['decide-send-again', FIX, null],
    ['decide-slow-hour', FIX, null],
  ],
  runs: [
    ['payday', 'the naive design'],
    ['limit', 'the fixed design'],
    ['reads-first', 'one line for all requests'],
    ['old-balance', 'payments first, reads from a kept value'],
    ['job', 'backpressure for the payroll job'],
    ['audit', 'the fixed design'],
  ],
  // The rows: no refused request moves money, and each accepted payment gets its reply in time.
  rows: 'hh',
  violated: { unknown: 'hv', 'late-debit': 'hv' },
  discrepancy: ['unknown', 1, 'Violated · 3 requests, expected 0 requests (+3 requests)'],
  compare: {
    naive: [['unknown', 'hv']],
    first: ['Payments first, reads from a kept value', 'hh'],
    alternatives: {
      'reads-first': ['One line for all requests', 'hh'],
      'payments-refused': ['One line for all requests', 'hh'],
      options: ['One line for all requests', 'hh'],
    },
    // The naive design refuses no payment, and its run has no job that waits.
    missing: ['refused', 'accepted', 'job-waits', 'when-not'],
  },
  scene: [
    { step: 'stakes', node: 'ledger', shows: ['wallet500.00 EUR'], not: ['SLOW', 'STATUS'] },
    { step: 'good-day', node: 'app', shows: ['DONE'] },
    { step: 'good-day', node: 'ledger', shows: ['wallet120.00 EUR'] },
    { step: 'payday', node: 'payments', shows: ['IN LINE 5'] },
    { step: 'payday', node: 'ledger', shows: ['SLOW'] },
    { step: 'unknown', node: 'app', shows: ['UNKNOWN'] },
    { step: 'late-debit', node: 'app', shows: ['TIMEOUT'], not: ['DONE'] },
    { step: 'late-debit', node: 'ledger', shows: ['wallet120.00 EUR'] },
    { step: 'limit', node: 'payments', shows: ['IN LINE 2'] },
    { step: 'refused', node: 'payments', shows: ['IN LINE 2'] },
    { step: 'accepted', node: 'app', shows: ['REJECTED'] },
    { step: 'not-charged', node: 'ledger', shows: ['others120.00 EUR'], not: ['wallet'] },
    { step: 'payments-refused', node: 'app', shows: ['REJECTED'] },
    { step: 'payments-refused', node: 'ledger', shows: ['wallet500.00 EUR'], not: ['merchant'] },
    { step: 'old-balance', node: 'payments', shows: [], not: ['IN LINE'] },
    { step: 'payments-first', node: 'app', shows: ['DONE'] },
    { step: 'job', node: 'payroll', shows: ['WAITING'] },
    { step: 'job-waits', node: 'payroll', shows: ['DONE'] },
    { step: 'job-waits', node: 'ledger', shows: ['employer120.00 EUR', 'staff120.00 EUR'] },
  ],
  hops: [
    {
      step: 'good-day',
      count: 12,
      newest: 'Payments service → Mobile app BALANCE 380.00 EUR 5 ms',
      meters: ['195 ms', '240.00 EUR'],
    },
    {
      step: 'unknown',
      count: 19,
      newest: 'Payments service → Mobile app DONE 120.00 EUR in flight',
      meters: ['405 ms', '480.00 EUR'],
    },
    {
      step: 'refused',
      count: 9,
      newest: 'Payments service → Mobile app TRY LATER 120.00 EUR 5 ms',
      meters: ['58 ms', '120.00 EUR'],
    },
    {
      step: 'not-charged',
      count: 22,
      newest: 'Payments service → Mobile app BALANCE 500.00 EUR 5 ms',
      meters: ['455 ms', '360.00 EUR'],
    },
    {
      step: 'payments-first',
      count: 12,
      newest: 'Payments service → Mobile app OLD BALANCE 380.00 EUR 5 ms',
      meters: ['191 ms', '120.00 EUR'],
    },
    {
      step: 'job-waits',
      count: 16,
      newest: 'Payments service → Payroll job DONE 120.00 EUR 5 ms',
      meters: ['410 ms', '480.00 EUR'],
    },
  ],
  axe: ['unknown', 'refused', 'options', 'decide-slow-hour'],
  questions: [
    {
      step: 2,
      reveal: 3,
      question: '6 payments arrive, and core banking is slow. What does customer 5 see?',
      answer: '"Unknown": no reply comes in 300 ms.',
      other: '"Done": the line keeps each request.',
      reason: 'The service accepts each request, so payment 5 waits behind 4 others.',
    },
    {
      step: 5,
      reveal: 6,
      question: 'The line is full. What does the service do with the next payment?',
      answer: 'It refuses the payment at once, and no money moves.',
      other: 'It keeps the payment until the line has room.',
      reason: 'A refusal before the debit is fast and true.',
    },
    {
      step: 9,
      reveal: 10,
      question: 'Balance reads fill the line. Which request does the service refuse?',
      answer: 'A payment.',
      other: 'A balance read.',
      reason: 'The line has one limit for all requests.',
    },
  ],
  screens: [
    'Balance, 500.00 EUR.',
    PAID,
    'sending',
    'unknown',
    PAID,
    'none',
    'sending',
    'failed',
    NOT_CHARGED,
    'none',
    'failed',
    'failed',
    'none',
    'done',
    'none',
    'none',
    'none',
    ...Array<typeof NOT_CHARGED>(5).fill(NOT_CHARGED),
  ],
  // Each screen of the page, in the order in which it first appears.
  // prettier-ignore
  amounts: [
    '500.00 EUR', '380.00 EUR', '120.00 EUR', '120.00 EUR', '120.00 EUR', '500.00 EUR', '120.00 EUR',
  ],
});

// The window at 768 px is smaller than the scene. It goes to the ledger when the debit of our customer
// posts, so the 2 lines of the entry show whole, with their amounts.
test('at 768 px the lines of the late debit are whole when they post', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto(PAGE);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
  const whole = await page.evaluate(async () => {
    const el = document.querySelector('sd-player') as unknown as HTMLElement & {
      seek(p: number): void;
      step(): Promise<void>;
      player: { status: string };
    };
    el.seek(4);
    void el.step();
    let most = 0;
    while (el.player.status === 'playing') {
      await new Promise(requestAnimationFrame);
      const frame = el.querySelector('.ls-scene-scroll')?.getBoundingClientRect();
      const box = el.querySelector('[data-id="node:ledger"] .ls-node__box');
      const at = box?.getBoundingClientRect();
      if (!frame || !at || !box?.parentElement?.textContent.includes('wallet')) continue;
      if (at.left >= frame.left && at.right <= frame.right && at.bottom <= frame.bottom) most++;
    }
    return most;
  });
  // Half a second or more, at 30 frames or more in a second.
  expect(whole).toBeGreaterThan(15);
});

// The main picture: the line grows to 5 in the break, and it stops at 2 in the fix. The chip of the
// service is whole in the window, in order, while the step plays.
for (const width of [1280, 375])
  test(`at ${String(width)} px the line of each design is whole when it changes`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width, height: 812 });
    await page.goto(PAGE);
    await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
    for (const [from, longest] of [
      [2, 5],
      [5, 2],
    ] as const) {
      const seen = await page.evaluate(async (start) => {
        const el = document.querySelector('sd-player') as unknown as HTMLElement & {
          seek(p: number): void;
          step(): Promise<void>;
          player: { status: string };
        };
        el.seek(start);
        const whole: string[] = [];
        void el.step();
        while (el.player.status === 'playing') {
          await new Promise(requestAnimationFrame);
          const frame = el.querySelector('.ls-scene-scroll')?.getBoundingClientRect();
          // A chip that a later value replaces has the same id after one or more "old:".
          const chip = [...el.querySelectorAll<SVGElement>('[data-id$="chip:payments"]')].find(
            (c) => Number(getComputedStyle(c).opacity) === 1,
          );
          if (!frame || !chip) continue;
          const box = chip.getBoundingClientRect();
          const inside = box.left >= frame.left && box.right <= frame.right;
          if (!inside || box.top < frame.top || box.bottom > frame.bottom) continue;
          if (whole.at(-1) !== chip.textContent) whole.push(chip.textContent);
        }
        return whole;
      }, from);
      expect(seen).toEqual(Array.from({ length: longest }, (_, i) => `IN LINE ${String(i + 1)}`));
    }
  });
