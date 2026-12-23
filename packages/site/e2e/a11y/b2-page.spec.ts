// The B2 Money types and the double-entry ledger page in real Chromium (P1-18.B2). B2 is published
// as `unreviewed`, so its badge shows; each part plays its own scenario; the second run of the fix
// (the refused set) is called the fixed design, and the alternative its own name; both rows of the
// invariant bar turn red at the crash, with the discrepancy as money, and hold in the fix; compare
// mode pairs the right designs at every step; the deck is whole at 1280 by 800; and the page has no
// axe violation at 1280, 768 and 375 px. The hop list shows the messages of each run, and "Money moved"
// leaves out the opening entry. The page plays build-time traces: it makes no request.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { companionTests } from '../support/companions.ts';
import { expect, fast, test } from '../support/fixtures.ts';

const PAGE = '/en/lessons/b2-money-types-double-entry-ledger/';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const THEMES = ['sheet', 'vault'] as const;
const MOTION = ['no-preference', 'reduce'] as const;
const WIDTHS = [1280, 768, 375] as const;
const GOOD = 'single-entry-happy';
const CRASH = 'single-entry-crash';
const FIX = 'double-entry-crash';
const ONE = 'one-transaction-crash';
const REFUSED = 'double-entry-fee-leg-missing';

/** Each step in order: its scenario, its stage and its marker (lesson.toml). */
const STEPS: readonly (readonly [
  id: string,
  scenario: string,
  stage: string | null,
  marker: string,
])[] = [
  ['stakes', GOOD, 'Ledger write', 'opening'],
  ['money-type', GOOD, 'Request', 'start'],
  ['two-writes', GOOD, 'Ledger write', 'debit-written'],
  ['good-day', GOOD, 'Ledger write', 'credit-written'],
  ['debit-commits', CRASH, 'Ledger write', 'debit-written'],
  ['money-gone', CRASH, 'Ledger write', 'service-crashed'],
  ['no-trail', CRASH, null, 'service-crashed'],
  ['accounts', FIX, 'Ledger write', 'opening'],
  ['posting-set', FIX, 'Request', 'start'],
  ['one-entry', FIX, 'Ledger write', 'posted'],
  ['crash-holds', FIX, 'Reply', 'service-crashed'],
  ['alt-one-transaction', ONE, 'Request', 'start'],
  ['alt-no-journal', ONE, 'Ledger write', 'balances-written'],
  ['alt-reconcile', ONE, 'Reconcile', 'service-crashed'],
  ['fee-leg', REFUSED, 'Request', 'start'],
  ['refused', REFUSED, 'Ledger write', 'rejected'],
  ['fails-closed', REFUSED, 'Reply', 'app-rejected'],
  ['costs', REFUSED, null, 'app-rejected'],
  ['when-not', FIX, null, 'service-crashed'],
  ['not-covered', FIX, null, 'service-crashed'],
  ['audit', FIX, null, 'service-crashed'],
  ['customer-funds', FIX, null, 'service-crashed'],
  ['decide-correction', FIX, null, 'service-crashed'],
  ['decide-fee', FIX, null, 'service-crashed'],
  ['decide-two-systems', FIX, null, 'service-crashed'],
  ['decide-report-copy', FIX, null, 'service-crashed'],
];
const TOTAL = STEPS.length;
/** The position that shows the end of a step: `step index + 1` (the player counts steps done). */
const at = (id: string): number => {
  const index = STEPS.findIndex(([step]) => step === id);
  if (index < 0) throw new Error(`no step ${id}`);
  return index + 1;
};

async function open(page: Page, theme: (typeof THEMES)[number] = 'sheet'): Promise<void> {
  await page.addInitScript((t) => {
    window.localStorage.setItem('sda-theme', t);
  }, theme);
  await page.emulateMedia({ colorScheme: theme === 'vault' ? 'dark' : 'light' });
  await page.goto(PAGE);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await fast(page);
}

/** Show the scene after `position` steps, then wait for any fade to settle. */
async function seek(page: Page, position: number): Promise<void> {
  await page.evaluate((to) => {
    (document.querySelector('sd-player') as unknown as { seek(p: number): void }).seek(to);
  }, position);
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== 'running'),
  );
}

async function scenario(page: Page): Promise<string | null> {
  return page.evaluate(
    () =>
      (document.querySelector('sd-player') as unknown as { player: { scenario: string | null } })
        .player.scenario,
  );
}

const rows = (page: Page) => page.locator('.ls-inv[data-status]');

test('the page shows the unreviewed badge, the player and the steps, and makes no request', async ({
  page,
  external,
}) => {
  await open(page);
  const badge = page.locator('.lesson-head .badge[data-status="unreviewed"]');
  await expect(badge).toBeVisible();
  await expect(badge).toContainText('Unreviewed');
  await expect(page.locator('h1')).toHaveText('Money types and the double-entry ledger');
  await expect(page.locator('.lesson-steps .step')).toHaveCount(TOTAL);
  await expect(page.locator('.player-fallback')).toHaveCount(0);
  expect(external).toEqual([]);
});

test('the deck is whole at 1280 by 800 at load', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page);
  await expect(page.locator('.ls-controls')).toBeInViewport({ ratio: 1 });
});

test('every step plays the scenario of its part and says its stage', async ({ page }) => {
  await open(page);
  for (const [i, [id, scenarioId, stage]] of STEPS.entries()) {
    await seek(page, i + 1);
    expect(await scenario(page), `step ${id}`).toBe(scenarioId);
    const step = `Step ${String(i + 1)} of ${String(TOTAL)}`;
    await expect(page.locator('sd-player .ls-card-step .ls-sr-only')).toHaveText(
      stage === null ? step : `${step}, stage: ${stage}`,
    );
  }
});

test('each change of run says the right design, and the refused set plays on the fixed design', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  const next = page.locator('sd-player [data-control="next"]');
  const polite = page.locator('sd-player [aria-live="polite"]');
  for (const [id, name] of [
    ['debit-commits', 'naive'],
    ['accounts', 'fixed'],
    ['alt-one-transaction', 'one transaction'],
    ['fee-leg', 'fixed'],
    ['when-not', 'fixed'],
  ] as const) {
    await seek(page, at(id) - 1);
    await next.click();
    await expect(polite).toContainText(
      `Now showing the ${name} design. Step ${String(at(id))} of ${String(TOTAL)}.`,
    );
  }
});

test('Wallet accounts shows a lone debit after the crash, and one entry with two legs in the fix', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  const ledger = page.locator('sd-player [data-id="node:ledger"]');
  await seek(page, at('money-gone'));
  await expect(ledger).toContainText('120.00 EUR');
  await expect(ledger).not.toContainText('wallet b');
  await expect(page.locator('sd-player [data-id="chip:transfers"]')).toContainText('CRASHED');
  await seek(page, at('one-entry'));
  await expect(ledger).toContainText('wallet b');
  // The one-transaction design keeps balances and no journal, so the table has no Dr and Cr.
  await seek(page, at('alt-no-journal'));
  await expect(ledger).toContainText('BALANCE');
  await expect(ledger).toContainText('380.00 EUR');
  await expect(ledger).not.toContainText('Dr');
});

for (const theme of THEMES) {
  for (const motion of MOTION) {
    test(`both rows turn red at the crash, with the discrepancy as money, and hold in the fix: ${theme} ${motion}`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: motion });
      await open(page, theme);
      await expect(rows(page)).toHaveCount(2);
      for (const id of ['good-day', 'debit-commits']) {
        await seek(page, at(id));
        for (const n of [0, 1])
          await expect(rows(page).nth(n), `step ${id}`).toHaveAttribute('data-status', 'holds');
      }
      await seek(page, at('money-gone'));
      for (const [n, line] of [
        /Violated · 620\.00 EUR, expected 500\.00 EUR \(\+120\.00 EUR\)/,
        /Violated · 380\.00 EUR, expected 500\.00 EUR \(\u2212120\.00 EUR\)/,
      ].entries()) {
        await expect(rows(page).nth(n)).toHaveAttribute('data-status', 'violated');
        await expect(rows(page).nth(n)).toContainText(line);
        await expect(rows(page).nth(n).locator('.ls-mark-cross')).toHaveCount(1);
      }
      await expect(page.locator('sd-player [role="alert"]')).toContainText(
        'Total money in the system is unchanged by a transfer: violated. 380.00 EUR, expected 500.00 EUR',
      );
      for (const id of ['posting-set', 'one-entry', 'crash-holds', 'alt-no-journal', 'refused']) {
        await seek(page, at(id));
        for (const n of [0, 1])
          await expect(rows(page).nth(n), `step ${id}`).toHaveAttribute('data-status', 'holds');
      }
      await seek(page, at('crash-holds'));
      await expect(rows(page).first()).toContainText('Holds · 620.00 EUR, expected 620.00 EUR');
    });
  }
}

test('compare mode pairs the right designs at every step, and its card shows where side A has the marker', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  /** The markers of the run on side A: the naive run, and the fix in the alternatives. */
  const naive = ['opening', 'start', 'debit-written', 'service-crashed'];
  const fixed = ['opening', 'start', 'posted', 'service-crashed'];
  const toggle = (on: boolean): Promise<void> =>
    page.evaluate((to) => {
      (
        document.querySelector('sd-player') as unknown as {
          compare: { toggle(on: boolean): boolean };
        }
      ).compare.toggle(to);
    }, on);
  for (const [i, [id, , , marker]] of STEPS.entries()) {
    await toggle(false);
    await seek(page, i + 1);
    await toggle(true);
    const alternative = id.startsWith('alt-');
    const pair = !alternative
      ? ['Naive design', 'Fixed design']
      : id === 'alt-reconcile'
        ? ['Fixed design', 'Naive design']
        : ['Fixed design', 'One transaction design'];
    const sides = page.locator('.ls-cmp-side');
    for (const n of [0, 1])
      await expect(sides.nth(n), `step ${id}`).toHaveAttribute('aria-label', pair[n] ?? '');
    const card = page.locator('sd-player .ls-card');
    const missing = 'This did not happen in this run.';
    if ((alternative ? fixed : naive).includes(marker))
      await expect(card, `step ${id}`).not.toContainText(missing);
    else await expect(card, `step ${id}`).toContainText(missing);
    // After the crash the naive side is violated and every other side holds.
    if (i + 1 < at('money-gone')) continue;
    for (const n of [0, 1]) {
      const status = pair[n] === 'Naive design' ? 'violated' : 'holds';
      await expect(sides.nth(n).locator(`.ls-inv[data-status="${status}"]`)).toHaveCount(2);
    }
  }
});

for (const width of WIDTHS) {
  for (const theme of THEMES) {
    for (const motion of MOTION) {
      test(`axe WCAG 2.2 AA at a break and a fix step: ${String(width)} px ${theme} ${motion}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ reducedMotion: motion });
        await open(page, theme);
        for (const id of ['money-gone', 'crash-holds', 'refused']) {
          await seek(page, at(id));
          const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
          expect(
            results.violations.map((v) => ({ rule: v.id, nodes: v.nodes.map((n) => n.target) })),
            `axe violations at ${id}`,
          ).toEqual([]);
        }
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
      });
    }
  }
}

companionTests({
  page: PAGE,
  steps: TOTAL,
  // Sending and Paid on the good day (the refused run sends the same amount), then Payment failed.
  amounts: ['120.00 EUR', '120.00 EUR', '120.00 EUR'],
  questions: [
    {
      step: 4,
      reveal: 5,
      question: 'The service crashed before its second write. What do the wallets hold now?',
      answer: '380.00 EUR: the debit stays and no credit comes.',
      other: '500.00 EUR: the crash undoes the debit.',
      reason: 'The debit committed alone, so a crash cannot undo it.',
    },
    {
      step: 8,
      reveal: 9,
      question: "The service crashes after the ledger's first commit. What does the journal hold?",
      answer: 'Both legs: wallet A 380.00 EUR, wallet B 120.00 EUR.',
      other: 'Neither leg: the crash undoes the entry.',
      reason: 'The entry is one commit, so both legs stay.',
    },
    {
      step: 11,
      reveal: 12,
      question: 'The service crashes after the one commit. What do the wallets hold?',
      answer: '500.00 EUR: wallet A 380.00 EUR, wallet B 120.00 EUR.',
      other: '380.00 EUR: the debit stays and no credit comes.',
      reason: 'Both writes are in one commit, so a crash cannot divide them.',
    },
  ],
  screens: [
    'idle',
    'sending',
    'sending',
    'done',
    'sending',
    'sending',
    'sending',
    'idle',
    ...Array<'sending'>(8).fill('sending'),
    'failed',
    'failed',
    ...Array<'sending'>(8).fill('sending'),
  ],
});

/** The rows of the hop list that show, newest first, and the numbers of the three run meters. */
const hops = (page: Page) =>
  page.evaluate(() => {
    const text = (n: Element): string => n.textContent;
    return {
      rows: [...document.querySelectorAll('[data-hops] li[data-row]:not([hidden])')].map((row) =>
        [...row.querySelectorAll('[data-t]')].map(text).join(' '),
      ),
      meters: [...document.querySelectorAll('[data-hops] .meter-value')].map(text),
    };
  });

test('the hop list shows the messages of each run, and "Money moved" does not count the opening entry', async ({
  page,
}) => {
  await open(page);
  await expect(page.locator('[data-hops]')).toBeVisible();
  const request = '01 Mobile app → Transfers service TRA 120.00 EUR';
  for (const [id, rows, meters] of [
    // The opening entry debits 500.00 EUR before the first message.
    ['stakes', [], ['0 ms', '0', '0.00 EUR']],
    ['money-type', [`${request} 20 ms`], ['20 ms', '1', '0.00 EUR']],
    [
      'good-day',
      ['02 Transfers service → Mobile app DONE 120.00 EUR 20 ms', `${request} 20 ms`],
      ['40 ms', '2', '120.00 EUR'],
    ],
    ['money-gone', [`${request} 20 ms`], ['20 ms', '1', '120.00 EUR']],
    ['accounts', [], ['0 ms', '0', '0.00 EUR']],
    ['crash-holds', [`${request} 20 ms`], ['20 ms', '1', '120.00 EUR']],
    [
      'fails-closed',
      ['02 Transfers service → Mobile app REJ 120.00 EUR 20 ms', `${request} 20 ms`],
      ['40 ms', '2', '0'],
    ],
  ] as const) {
    await seek(page, at(id));
    await expect.poll(() => hops(page), `step ${id}`).toEqual({ rows, meters });
  }
});

// 640 by 400 px is a 1280 by 800 window at 200% zoom.
for (const [width, height] of [
  [375, 800],
  [640, 400],
] as const) {
  test(`the hop list at ${String(width)} px: rows fit, and a new row moves nothing below`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    const tall = async () => (await page.locator('[data-hops]').boundingBox())?.height;
    const before = await tall();
    await seek(page, at('good-day'));
    await expect.poll(async () => (await hops(page)).rows.length).toBe(2);
    expect(await tall()).toBe(before);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });
}
