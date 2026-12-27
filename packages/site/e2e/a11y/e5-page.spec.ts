// The E5 Stand-in processing page in real Chromium (P1-110.E5). support/lesson-page.ts says what it
// checks. The lesson has a view of the customer's app. The break and the fix have the same outage and
// the same 4 payments. So compare mode lines them up. The amounts are those of docs/models/stand-in.md.
import type { Page } from '@playwright/test';
import type { SdPlayerElement } from '@sda/player/element';
import { expect, test } from '../support/fixtures.ts';
import { lessonPageTests } from '../support/lesson-page.ts';

const PAGE = '/en/lessons/e5-stand-in-processing/';
const GOOD = 'quiet';
const REFUSE = 'refuse-all-core-down';
const BREAK = 'approve-all-core-down';
const FIX = 'stand-in-core-down';
const LIVE = 'stand-in-live-first';
const WAITS = 'stand-in-replay-first';

const QUIET_LINES =
  'account activity: payment taken 120.00 EUR; payment taken 40.00 EUR; payment taken 30.00 EUR.';
const REPLAYED = 'account activity: payment taken 120.00 EUR; payment taken 30.00 EUR.';
const LIVE_LINES =
  'account activity: payment taken 200.00 EUR; payment taken 120.00 EUR; payment taken 30.00 EUR.';

lessonPageTests({
  page: PAGE,
  title: 'Stand-in processing',
  steps: [
    ['stakes', GOOD, 'Authorise'],
    ['no-reply', REFUSE, 'Timeout'],
    ['all-refused', REFUSE, 'Reverse'],
    ['fail-open', BREAK, 'Authorise'],
    ['below-zero', BREAK, 'Ledger write'],
    ['stand-in', FIX, 'Timeout'],
    ['in-limit', FIX, 'Record'],
    ['limit-reached', FIX, 'Authorise'],
    ['fits', FIX, 'Authorise'],
    ['replay', FIX, 'Ledger write'],
    ['live-first', LIVE, 'Authorise'],
    ['live-return', LIVE, 'Authorise'],
    ['old-balance', LIVE, 'Ledger write'],
    ['options', LIVE, null],
    ['live-waits', WAITS, 'Authorise'],
    ['same-return', WAITS, 'Authorise'],
    ['live-refused', WAITS, 'Ledger write'],
    ['costs', WAITS, null],
    ['when-not', FIX, null],
    ['audit', FIX, null],
    ['decide-no-limit', FIX, null],
    ['decide-return', FIX, null],
    ['decide-low-balance', FIX, null],
    ['decide-stores', FIX, null],
  ],
  runs: [
    ['no-reply', 'the naive design'],
    ['fail-open', 'the naive design'],
    ['stand-in', 'the fixed design'],
    ['live-first', 'live payments before the replay'],
    ['live-waits', 'the replay before live payments'],
    ['when-not', 'the fixed design'],
  ],
  // The rows: the exposure and its limit, and the one posting of each approval.
  rows: 'hh',
  violated: { 'fail-open': 'vh', 'below-zero': 'vh' },
  discrepancy: ['below-zero', 0, 'Violated · 310.00 EUR, expected 150.00 EUR (+160.00 EUR)'],
  compare: {
    naive: [['all-refused', 'vh']],
    alternatives: {
      'live-first': ['Live payments before the replay', 'hh'],
      'live-return': ['Live payments before the replay', 'hh'],
      'old-balance': ['Live payments before the replay', 'hh'],
      options: ['Replay before live payments', 'hh'],
    },
    // The naive run has no limit to take.
    missing: ['in-limit'],
  },
  scene: [
    { step: 'stakes', node: 'core-banking', shows: ['balanceposted10.00 EUR'] },
    { step: 'no-reply', node: 'core-banking', shows: ['balanceposted200.00 EUR', 'DOWN'] },
    { step: 'all-refused', node: 'terminal', shows: ['REFUSED 4'] },
    { step: 'all-refused', node: 'core-banking', shows: ['balanceposted200.00 EUR', 'UP'] },
    { step: 'below-zero', node: 'core-banking', shows: ['balanceposted−110.00 EUR'] },
    { step: 'in-limit', node: 'log', shows: ['pay-1pending120.00 EUR'], not: ['k:', 'pay-4'] },
    { step: 'limit-reached', node: 'log', shows: ['pay-1pending'], not: ['pay-2', 'pay-3'] },
    { step: 'fits', node: 'log', shows: ['pay-4pending30.00 EUR'] },
    { step: 'fits', node: 'payments', shows: ['HALF OPEN'] },
    { step: 'replay', node: 'log', shows: ['pay-1posted120.00 EUR', 'pay-4posted30.00 EUR'] },
    { step: 'replay', node: 'core-banking', shows: ['balanceposted50.00 EUR'] },
    { step: 'old-balance', node: 'core-banking', shows: ['balanceposted−150.00 EUR'] },
    { step: 'live-refused', node: 'core-banking', shows: ['balanceposted50.00 EUR'] },
    { step: 'live-refused', node: 'terminal', shows: ['REFUSED 3'] },
  ],
  hops: [
    {
      step: 'below-zero',
      count: 20,
      newest: 'Core banking ledger → Payments service POSTED 30.00 EUR 20 ms',
      meters: ['1 920 ms', '0'],
    },
    {
      step: 'in-limit',
      count: 5,
      newest: 'Payments service → Card terminal APPROVED 120.00 EUR 20 ms',
      meters: ['280 ms', '0'],
    },
    {
      step: 'replay',
      count: 26,
      newest: 'Stand-in service → Payments service DONE 20 ms',
      meters: ['2 080 ms', '0'],
    },
    {
      step: 'live-refused',
      count: 30,
      newest: 'Payments service → Card terminal REFUSED 200.00 EUR 20 ms',
      meters: ['2 140 ms', '0'],
    },
  ],
  axe: ['below-zero', 'replay', 'old-balance', 'decide-stores'],
  questions: [
    {
      step: 3,
      reveal: 4,
      question:
        'Core banking gets 4 approved payments, 310.00 EUR. The balance is 200.00 EUR. What does core banking do?',
      answer: 'It posts all 4 payments.',
      other: 'It refuses all 4 payments.',
      reason: 'An approval binds the issuing bank.',
    },
    {
      step: 7,
      reveal: 8,
      question: 'Payment 4 is 30.00 EUR. What does the stand-in service do?',
      answer: 'It approves the payment.',
      other: 'It refuses the payment.',
      reason: '120.00 + 30.00 EUR is 150.00 EUR, and that is the limit.',
      options: 2,
    },
    {
      step: 11,
      reveal: 12,
      question: 'What does core banking do with the live payment of 200.00 EUR?',
      answer: 'It approves the payment.',
      other: 'It refuses the payment.',
      reason: 'Core banking does not have the 2 approvals.',
    },
  ],
  screens: [
    QUIET_LINES,
    'failed',
    'failed',
    'done',
    'done',
    'sending',
    'done',
    'failed',
    'done',
    REPLAYED,
    'done',
    'done',
    LIVE_LINES,
    LIVE_LINES,
    'done',
    'done',
    'failed',
    'failed',
    ...Array<typeof REPLAYED>(6).fill(REPLAYED),
  ],
  // Each screen of the page, in the order in which it first appears.
  // prettier-ignore
  amounts: [
    '120.00 EUR', '40.00 EUR', '30.00 EUR', '120.00 EUR', '30.00 EUR', '30.00 EUR', '120.00 EUR',
    '120.00 EUR', '40.00 EUR', '120.00 EUR', '30.00 EUR', '200.00 EUR', '120.00 EUR', '30.00 EUR',
    '200.00 EUR',
  ],
});

test('at 768 px no box, tag or packet is cut, reduce', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto(PAGE);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
  for (let position = 1; position <= 24; position++)
    expect(await cut(page, position, 'cut'), `step ${String(position)}`).toEqual([]);
});

test('at 375 px the last reply of core banking is whole, reduce', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(PAGE);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
  for (const position of [1, 5, 17])
    expect(await cut(page, position, 'reply'), `step ${String(position)}`).toEqual([]);
});

test('at 375 px the used amount is whole when it changes, with motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(PAGE);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
  // Step 7. The window follows the stand-in service, and the limits are below it.
  const whole = await page.evaluate(async () => {
    const el = document.querySelector('sd-player') as unknown as SdPlayerElement & HTMLElement;
    el.seek(6);
    const seen = new Set<string>();
    void el.step();
    while (el.player.status === 'playing') {
      await new Promise(requestAnimationFrame);
      const frame = el.querySelector('.ls-scene-scroll')?.getBoundingClientRect();
      for (const row of el.querySelectorAll<SVGElement>('[data-id*="row:limits/limits/"]')) {
        const box = row.getBoundingClientRect();
        if (!frame || Number(getComputedStyle(row).opacity) < 1) continue;
        const inside = box.left >= frame.left - 1 && box.right <= frame.right + 1;
        if (inside && box.bottom <= frame.bottom) seen.add(row.textContent);
      }
    }
    return [...seen];
  });
  expect(whole).toContain('account150.00 EUR120.00 EUR');
  expect(whole).toContain('total1\u202f000.00 EUR120.00 EUR');
});

/** The text that the window cuts at a step: of each box and packet, or of the replies of core. */
function cut(page: Page, position: number, what: 'cut' | 'reply'): Promise<string[]> {
  return page.evaluate(
    ([p, kind]) => {
      (document.querySelector('sd-player') as unknown as { seek(p: number): void }).seek(p);
      const scene = document.querySelector('.ls-scene');
      const frame = document.querySelector('.ls-scene-scroll')?.getBoundingClientRect();
      if (!scene || !frame) return ['no scene'];
      const all = [...scene.querySelectorAll('.ls-node__box, .ls-packet')];
      return all
        .filter((e) => kind === 'cut' || /^(APPROVED|REFUSED|POSTED)\d/.test(e.textContent))
        .filter((e) => {
          const box = e.getBoundingClientRect();
          return (
            box.left < frame.left - 0.5 ||
            box.right > frame.right + 0.5 ||
            box.top < frame.top - 0.5 ||
            box.bottom > frame.bottom + 0.5
          );
        })
        .map((e) => e.closest('[data-id]')?.getAttribute('data-id') ?? e.textContent);
    },
    [position, what] as const,
  );
}
