// The C4 Caching page in real Chromium (P1-110.C4). support/lesson-page.ts says what it checks. The
// lesson has a view of the customer's app, with the age of a balance. The break and the fix have the
// same rent and the same payment, and the two herds have the same time for the payment. So compare
// mode lines them up. The amounts and the counts are those of docs/models/caching.md.
import type { Page } from '@playwright/test';
import type { SdPlayerElement } from '@sda/player/element';
import { expect, test } from '../support/fixtures.ts';
import { lessonPageTests } from '../support/lesson-page.ts';

const PAGE = '/en/lessons/c4-caching-what-must-never-be-cached/';
const GOOD = 'cache-quiet';
const BREAK = 'cache-debit-old';
const FIX = 'ledger-debit-old';
const HERD = 'herd-same-expiry';
const SPREAD = 'herd-spread-expiry';
const GATE = 'gateway-key-cache';

// A cache keeps a key, a value and an expiry time. It has no status.
const at = (ms: string) => `500.00 EUR${ms} ms`;
const STATUS = ['STATUS', 'cached', 'old', 'empty'];
const SAME = 'One expiry time for all keys';

lessonPageTests({
  page: PAGE,
  title: 'Caching, and what must never be cached',
  steps: [
    ['stakes', GOOD, 'Inquiry'],
    ['check', GOOD, 'Authorise'],
    ['debit', GOOD, 'Ledger write'],
    ['next-read', GOOD, 'Inquiry'],
    ['rent', BREAK, 'Ledger write'],
    ['approved', BREAK, 'Authorise'],
    ['below-zero', BREAK, 'Inquiry'],
    ['display-only', FIX, 'Ledger write'],
    ['age', FIX, 'Inquiry'],
    ['refused', FIX, 'Authorise'],
    ['true-balance', FIX, 'Inquiry'],
    ['restart', HERD, 'Inquiry'],
    ['herd', HERD, 'Inquiry'],
    ['late', HERD, 'Timeout'],
    ['spread', SPREAD, 'Inquiry'],
    ['one-fill', SPREAD, 'Reply'],
    ['in-time', SPREAD, 'Ledger write'],
    ['options', SPREAD, null],
    ['first-key', GATE, 'Request'],
    ['copy-refused', GATE, 'Retry'],
    ['reply-stored', GATE, 'Ledger write'],
    ['many-copies', GATE, 'Retry'],
    ['key-lost', GATE, 'Ledger write'],
    ['other-customers', GATE, null],
    ['when-not', GATE, null],
    ['audit', FIX, null],
    ['decide-values', FIX, null],
    ['decide-hot-key', FIX, null],
    ['decide-cache-down', FIX, null],
  ],
  runs: [
    ['rent', 'the naive design'],
    ['display-only', 'the fixed design'],
    ['restart', 'one expiry time for all keys'],
    ['spread', 'random expiry times and one fill'],
    ['first-key', 'a gateway with a cache of keys'],
    ['audit', 'the fixed design'],
  ],
  // The rows: the balance of the wallet, and the reads at the ledger at one time.
  rows: 'hh',
  violated: { approved: 'vh', 'below-zero': 'vh', herd: 'hv', late: 'hv' },
  discrepancy: ['below-zero', 0, 'Violated · −70.00 EUR, expected 0.00 EUR (−70.00 EUR)'],
  compare: {
    naive: [['approved', 'vh']],
    // The herd is at the right, and the two rules are at the left.
    first: ['Random expiry times and one fill', 'hh'],
    alternatives: { restart: [SAME, 'hh'], herd: [SAME, 'hv'], late: [SAME, 'hv'] },
    // The break has no good day, no herd and no gateway.
    missing: [
      'stakes',
      'check',
      'debit',
      'next-read',
      'spread',
      'one-fill',
      'in-time',
      'options',
      'first-key',
      'copy-refused',
      'reply-stored',
      'many-copies',
      'key-lost',
      'other-customers',
      'when-not',
    ],
  },
  scene: [
    {
      step: 'stakes',
      node: 'cache',
      shows: ['KEYBALANCEEXPIRY', `wallet-a${at('1\u202f200')}`],
      not: STATUS,
    },
    { step: 'debit', node: 'ledger', shows: ['wallet-a380.00 EUR'] },
    { step: 'debit', node: 'cache', shows: ['wallet-anonenone'], not: ['500.00', '380.00'] },
    { step: 'next-read', node: 'cache', shows: ['wallet-a380.00 EUR'] },
    { step: 'rent', node: 'ledger', shows: ['wallet-a50.00 EUR'] },
    { step: 'rent', node: 'cache', shows: [`wallet-a${at('1\u202f000')}`] },
    { step: 'approved', node: 'ledger', shows: ['wallet-a−70.00 EUR'] },
    { step: 'age', node: 'cache', shows: [`wallet-a${at('1\u202f000')}`] },
    { step: 'refused', node: 'app', shows: ['FAILED'] },
    { step: 'refused', node: 'ledger', shows: ['wallet-a50.00 EUR'] },
    { step: 'true-balance', node: 'cache', shows: ['wallet-a50.00 EUR'] },
    {
      step: 'restart',
      node: 'cache',
      // One expiry time for all keys.
      shows: ['a', 'b', 'c', 'd'].map((w) => `wallet-${w}${at('130')}`),
      not: STATUS,
    },
    { step: 'herd', node: 'ledger', shows: ['IN LINE 5'] },
    { step: 'late', node: 'ledger', shows: ['wallet-a500.00 EUR', 'IN LINE 2'] },
    { step: 'late', node: 'app', shows: ['UNKNOWN'] },
    {
      step: 'late',
      node: 'cache',
      shows: [`wallet-a${at('1\u202f390')}`, `wallet-d${at('1\u202f420')}`],
    },
    {
      step: 'spread',
      node: 'cache',
      shows: [
        `wallet-a${at('130')}`,
        `wallet-b${at('132')}`,
        `wallet-c${at('381')}`,
        `wallet-d${at('262')}`,
      ],
    },
    { step: 'in-time', node: 'ledger', shows: ['wallet-a380.00 EUR'], not: ['IN LINE'] },
    { step: 'in-time', node: 'app', shows: ['DONE'] },
    // The gateway: the value of the key, the requests that go on, and the copies that stop.
    { step: 'first-key', node: 'keys', shows: ['KEYVALUE', 'in progress'], not: ['STATUS'] },
    { step: 'first-key', node: 'payments', shows: ['REQUESTS 1'] },
    { step: 'copy-refused', node: 'gateway', shows: ['STOPPED 1'] },
    { step: 'copy-refused', node: 'payments', shows: ['REQUESTS 1'] },
    { step: 'reply-stored', node: 'keys', shows: ['200 paid'], not: ['in progress'] },
    { step: 'reply-stored', node: 'ledger', shows: ['wallet-a380.00 EUR', 'posted120.00 EUR'] },
    { step: 'many-copies', node: 'gateway', shows: ['STOPPED 4'] },
    { step: 'many-copies', node: 'payments', shows: ['REQUESTS 1'] },
    { step: 'key-lost', node: 'keys', shows: ['RESTARTED', '200 paid'] },
    { step: 'key-lost', node: 'payments', shows: ['REQUESTS 2'] },
    { step: 'key-lost', node: 'ledger', shows: ['wallet-a380.00 EUR'], not: ['260.00'] },
  ],
  hops: [
    {
      step: 'below-zero',
      count: 19,
      newest: 'Payments service → Mobile app BALANCE −70.00 EUR 10 ms',
      meters: ['820 ms', '0'],
    },
    {
      step: 'refused',
      count: 10,
      newest: 'Payments service → Mobile app NO 120.00 EUR 10 ms',
      meters: ['550 ms', '0'],
    },
    {
      step: 'herd',
      count: 9,
      newest: 'Payments service → Wallet ledger LOAD 10 ms',
      meters: ['260 ms', '0'],
    },
    {
      step: 'in-time',
      count: 13,
      newest: 'Payments service → Mobile app PAID 120.00 EUR 10 ms',
      meters: ['505 ms', '0'],
    },
    {
      step: 'copy-refused',
      count: 7,
      newest: 'API gateway → Mobile app CONFLICT 10 ms',
      meters: ['100 ms', '0'],
    },
    {
      step: 'key-lost',
      count: 28,
      newest: 'API gateway → Mobile app PAID 120.00 EUR 10 ms',
      meters: ['640 ms', '0'],
    },
  ],
  axe: ['below-zero', 'true-balance', 'herd', 'late', 'first-key', 'key-lost', 'decide-cache-down'],
  questions: [
    {
      step: 4,
      reveal: 5,
      question:
        'The cache has 500.00 EUR after the rent. The customer pays 120.00 EUR. What does the service do?',
      answer: 'It approves the payment.',
      other: 'It reads the ledger first.',
      reason: 'The cache has a value',
    },
    {
      step: 8,
      reveal: 9,
      question:
        'The debit asks the ledger, and the app shows 500.00 EUR. What does the customer get?',
      answer: 'A refusal.',
      other: 'The payment.',
      reason: 'The ledger decides, and it has 50.00 EUR.',
      options: 2,
    },
    {
      step: 11,
      reveal: 12,
      question:
        '9 keys expire together, and 9 customers open the app. How many reads reach the ledger?',
      answer: '9: one for each key.',
      other: '4: the ledger works on 4 at one time.',
      reason: 'Each key is a different wallet.',
    },
  ],
  screens: [
    'Balance, 500.00 EUR.',
    'sending',
    'done',
    'Balance, 380.00 EUR.',
    'Balance, 500.00 EUR.',
    'done',
    'Balance, −70.00 EUR.',
    'none',
    'Balance, 500.00 EUR, updated 300 ms ago.',
    'failed',
    'Balance, 50.00 EUR, updated now.',
    'none',
    'none',
    'unknown',
    'none',
    'Balance, 500.00 EUR, updated 200 ms ago.',
    'done',
    'done',
    'sending',
    'sending',
    'done',
    'done',
    'done',
    'done',
    'done',
    ...Array<'Balance, 50.00 EUR, updated now.'>(4).fill('Balance, 50.00 EUR, updated now.'),
  ],
  // Each screen of the page, in the order in which it first appears.
  // prettier-ignore
  amounts: [
    '500.00 EUR', '120.00 EUR', '120.00 EUR', '380.00 EUR', '−70.00 EUR', '500.00 EUR',
    '120.00 EUR', '50.00 EUR', '120.00 EUR', '500.00 EUR',
  ],
});

/** Open the page at a width, and wait for the player. */
async function open(page: Page, width: number, height: number, motion: 'reduce' | 'no-preference') {
  await page.emulateMedia({ reducedMotion: motion });
  await page.setViewportSize({ width, height });
  await page.goto(PAGE);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
}

test('at 768 px no box or packet is cut, reduce', async ({ page }) => {
  await open(page, 768, 1024, 'reduce');
  for (let position = 1; position <= 29; position++) {
    const cut = await page.evaluate((p) => {
      (document.querySelector('sd-player') as unknown as { seek(p: number): void }).seek(p);
      const frame = document.querySelector('.ls-scene-scroll')?.getBoundingClientRect();
      if (!frame) return ['no scene'];
      return [...document.querySelectorAll('.ls-scene .ls-node__box, .ls-scene .ls-packet')]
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
    }, position);
    expect(cut, `step ${String(position)}`).toEqual([]);
  }
});

/** The full texts of the parts that match, whole in the window, in the order of their first frame. */
const seen = (page: Page, from: number, parts: string): Promise<string[]> =>
  page.evaluate(
    async ([start, select]) => {
      const el = document.querySelector('sd-player') as unknown as SdPlayerElement & HTMLElement;
      el.seek(start);
      const texts = new Set<string>();
      void el.step();
      while (el.player.status === 'playing') {
        await new Promise(requestAnimationFrame);
        const frame = el.querySelector('.ls-scene-scroll')?.getBoundingClientRect();
        for (const part of el.querySelectorAll(select)) {
          const box = part.getBoundingClientRect();
          if (!frame || !part.checkVisibility({ opacityProperty: true })) continue;
          const across = box.left >= frame.left - 1 && box.right <= frame.right + 1;
          if (across && box.top >= frame.top - 1 && box.bottom <= frame.bottom + 1)
            texts.add(part.textContent);
        }
      }
      return [...texts];
    },
    [from, parts] as const,
  );

for (const width of [1280, 375])
  test(`at ${String(width)} px the line at the ledger grows from 1 to 5, with motion`, async ({
    page,
  }) => {
    await open(page, width, 812, 'no-preference');
    // Step 13. Each count is on the screen, and in this order.
    const chips = await seen(page, 12, '.ls-scene [data-id$="chip:ledger"]');
    const counts = chips.map((t) => t.toUpperCase()).filter((t) => t.startsWith('IN LINE'));
    expect(counts).toEqual([1, 2, 3, 4, 5].map((n) => `IN LINE ${String(n)}`));
  });

// The model also checks "no cached decision", and it is violated on the good day. The page does not
// show that row, so a person with a screen reader must not hear it.
test('the alert and "What changed" name only the invariants on the page', async ({ page }) => {
  await open(page, 1280, 812, 'reduce');
  const next = page.locator('sd-player [data-control="next"]').first();
  const alert = page.locator('sd-player [role="alert"]');
  const label = 'The balance is never below 0.00 EUR';
  const changes = page.locator('.ls-diff li');
  for (const step of [1, 2, 6]) {
    if (step === 6)
      await page.evaluate(() => {
        (document.querySelector('sd-player') as unknown as SdPlayerElement).seek(5);
      });
    await next.click();
    await expect(page.locator('sd-player .ls-live[role="status"]')).toContainText(
      `Step ${String(step)} of`,
    );
    // A violation is said when the step ends.
    await page.waitForFunction(() => {
      const el = document.querySelector('sd-player') as unknown as SdPlayerElement;
      return el.player.status !== 'playing';
    });
    if (step < 6) await expect(alert).toHaveText('');
    await expect(changes).not.toHaveCount(0);
    await expect(changes.filter({ hasText: /no cached decision/i })).toHaveCount(0);
  }
  await expect(alert).toHaveText(
    new RegExp(
      `^${label}: violated\\. \u221270\\.00 EUR, expected 0\\.00 EUR \\(\u221270\\.00 EUR\\)\\.\\s*$`,
    ),
  );
  await page.keyboard.press('t');
  const steps = page.locator('.ls-transcript-steps');
  await expect(steps).toContainText(`${label}: violated.`);
  await expect(steps).not.toContainText(/no cached decision/i);
});

// A run with the gateway has no rail from the app to the service, and no balance cache. The other
// runs have no gateway.
test('each run draws its own boxes and rails only', async ({ page }) => {
  await open(page, 1280, 812, 'reduce');
  const parts = (position: number) =>
    page.evaluate((p) => {
      (document.querySelector('sd-player') as unknown as SdPlayerElement).seek(p);
      const ids = [...document.querySelectorAll('.ls-scene [data-id]')].map((e) =>
        String(e.getAttribute('data-id')),
      );
      return ids.filter((id) => /(^|:)(app-to-|gateway$|keys$|cache$|standing-orders$)/.test(id));
    }, position);
  const [direct, gateway] = [await parts(1), await parts(19)];
  expect(direct.some((id) => id.endsWith('app-to-payments'))).toBe(true);
  expect(direct.some((id) => /gateway|keys/.test(id))).toBe(false);
  expect(gateway.some((id) => id.endsWith('app-to-gateway'))).toBe(true);
  expect(gateway.some((id) => /app-to-payments|cache$|standing-orders/.test(id))).toBe(false);
});
