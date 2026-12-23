// The A1 Anatomy of a payment request page in real Chromium (P1-18.A1, #223). A1 is published as
// `unreviewed`, so its badge shows; every step plays the scenario of its part (the stakes and the
// walk play `happy-path`; the alternatives and the parts after them keep the run's last frame);
// the T-account on Core banking ledger shows the two legs of the one entry at `money-moves`; the
// bar has two cells, `charged-once` (money) and `reply-in-budget` (a quantity in ms), and neither
// is read as money; and the page has no axe violation at 1280, 768 and 375 px in both themes and
// both motion modes. The page plays build-time traces: it makes no request and loads no module.
// The bar's quantity wording belongs to the invariant bar's own tests, not to this page.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { companionTests } from '../support/companions.ts';
import { expect, fast, test } from '../support/fixtures.ts';

const PAGE = '/en/lessons/a1-anatomy-of-a-payment-request/';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const THEMES = ['sheet', 'vault'] as const;
const MOTION = ['no-preference', 'reduce'] as const;
const WIDTHS = [1280, 768, 375] as const;

/** Each step of the lesson, in order (lesson.toml). */
const STEPS = [
  'stakes',
  'front-door',
  'recorded',
  'debit-sent',
  'money-moves',
  'captured',
  'budget',
  'alt-nested-timeouts',
  'alt-flat-timeouts',
  'costs',
  'when-not',
  'audit',
  'book-of-record',
  'decide-source',
  'decide-timeouts',
  'decide-new-hop',
  'decide-batch-rail',
] as const;
/** The position that shows the end of a step: `step index + 1` (the player counts steps done). */
const at = (id: (typeof STEPS)[number]): number => STEPS.indexOf(id) + 1;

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

test('the page shows the unreviewed badge, the player and the steps', async ({
  page,
  external,
}) => {
  await open(page);
  const badge = page.locator('.lesson-head .badge[data-status="unreviewed"]');
  await expect(badge).toBeVisible();
  await expect(badge).toContainText('Review status:');
  await expect(badge).toContainText('Unreviewed');
  await expect(page.locator('h1')).toHaveText('Anatomy of a payment request');
  await expect(page.locator('.lesson-steps .step')).toHaveCount(STEPS.length);
  await expect(page.locator('.player-fallback')).toHaveCount(0);
  // Build-time traces only: no module reference, no .wasm, no request off the site.
  const mount = page.locator('[data-player-mount]');
  const keys = await mount.evaluate((el) => Object.keys(el.dataset));
  expect(keys).not.toContain('module');
  expect(external).toEqual([]);
});

test('every step plays the happy path in single view', async ({ page }) => {
  await open(page);
  expect(await scenario(page)).toBe('happy-path');
  for (const id of STEPS) {
    await seek(page, at(id));
    expect(await scenario(page), `step ${id}`).toBe('happy-path');
  }
});

for (const theme of THEMES) {
  for (const motion of MOTION) {
    test(`the T-account shows the two legs of one entry: ${theme} ${motion}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: motion });
      await open(page, theme);
      const legs = page.locator('sd-player [data-id^="leg:core-banking/"]');
      await seek(page, at('debit-sent'));
      await expect(legs).toHaveCount(0);
      await seek(page, at('money-moves'));
      await expect(legs).toHaveCount(2);
      await expect(legs.nth(0)).toHaveAttribute('aria-label', /debit 120\.00 EUR to customer/);
      await expect(legs.nth(1)).toHaveAttribute('aria-label', /credit 120\.00 EUR to merchant/);
      // The row lags the entry: the money has moved and the record still says pending.
      await expect(page.locator('sd-player [data-id^="row:ledger/"]').first()).toHaveAttribute(
        'aria-label',
        /status pending/,
      );
      await seek(page, at('captured'));
      await expect(legs).toHaveCount(2);
      await expect(page.locator('sd-player [data-id^="row:ledger/"]').first()).toHaveAttribute(
        'aria-label',
        /status captured/,
      );
    });

    test(`the bar has two cells; the state diff never reads a time as money: ${theme} ${motion}`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: motion });
      await open(page, theme);
      const cells = page.locator('.ls-inv[data-status]');
      await expect(cells).toHaveCount(2);
      await seek(page, at('money-moves'));
      await expect(cells).toHaveCount(2);
      await expect(cells.nth(0)).toHaveAttribute('data-status', 'holds');
      await expect(cells.nth(0)).toContainText('120.00 EUR');
      await seek(page, at('budget'));
      await expect(cells).toHaveCount(2);
      // The quantity reads against its bound in its own unit (INV-5 as amended by #220), in the
      // second cell and in the state diff, never as money.
      await expect(cells.nth(1)).toHaveAttribute('data-status', 'holds');
      await expect(cells.nth(1)).toContainText('110 of 500 ms');
      await expect(page.locator('sd-player')).toContainText(
        'Customer gets a reply within the budget: holds, 110 of 500 ms.',
      );
    });
  }
}

for (const width of WIDTHS) {
  for (const theme of THEMES) {
    for (const motion of MOTION) {
      test(`axe WCAG 2.2 AA at the money and the budget steps: ${String(width)} px ${theme} ${motion}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ reducedMotion: motion });
        await open(page, theme);
        for (const id of ['money-moves', 'budget'] as const) {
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

/**
 * The stage of each step, in lesson order (schema 1.2, P1-146): every playing step has one, and a
 * step that shows an earlier moment again has none, except the second alternative, which is
 * tagged as its twin is.
 */
const STAGES: readonly (readonly [id: string, stage: string | null])[] = [
  ['stakes', 'Request'],
  ['front-door', 'Request'],
  ['recorded', 'Record'],
  ['debit-sent', 'Request'],
  ['money-moves', 'Ledger write'],
  ['captured', 'Reply'],
  ['budget', 'Reply'],
  ['alt-nested-timeouts', null],
  ['alt-flat-timeouts', null],
  ['costs', null],
  ['when-not', null],
  ['audit', null],
  ['book-of-record', null],
  ['decide-source', null],
  ['decide-timeouts', null],
  ['decide-new-hop', null],
  ['decide-batch-rail', null],
];

test('every playing step says its stage, in the static steps and on the card', async ({ page }) => {
  await open(page);
  const total = String(STAGES.length);
  const said = STAGES.map(([, stage], i) =>
    stage === null
      ? `Step ${String(i + 1)} of ${total}`
      : `Step ${String(i + 1)} of ${total}, stage: ${stage}`,
  );
  // The static step list (STG-13): the label's accessible text, one per step.
  expect(
    await page.locator('.lesson-steps .step-label .visually-hidden').allTextContents(),
  ).toEqual(said);
  // The card of the player says the same at every step.
  for (const [i, text] of said.entries()) {
    await seek(page, i + 1);
    await expect(page.locator('sd-player .ls-card-step .ls-sr-only')).toHaveText(text);
  }
});

companionTests({
  page: PAGE,
  steps: 17,
  questions: [
    {
      step: 2,
      reveal: 3,
      question:
        'Row p-1 says pending, and no money has moved. What does the payments service do next?',
      answer: 'It requests a debit from core banking.',
      other: "It lowers the customer's balance in its own table.",
      reason: 'Only core banking holds the account.',
    },
    {
      step: 4,
      reveal: 5,
      question: 'The journal entry is posted. When does the service mark row p-1 captured?',
      answer: "When core banking's reply arrives.",
      other: 'When the entry posts.',
      reason: "The row is the service's own record.",
    },
  ],
  screens: [
    'idle',
    'sending',
    'sending',
    'sending',
    'sending',
    'sending',
    'done',
    'done',
    'done',
    'done',
    'done',
    'done',
    'done',
    'done',
    'done',
    'done',
    'done',
  ],
});
