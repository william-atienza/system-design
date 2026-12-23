// The A2 Timeouts, retries and the unknown outcome page in real Chromium (P1-18.A2, #224). A2 is
// published as `unreviewed`, so its badge shows; each part plays its own scenario; the stakes step
// plays `naive-happy` (#161); the row of Payment records reads `unknown` with the question mark in
// its gutter while the bar reads "Holds" (K-25, NEP-15), and the bar turns red only at the double
// charge; the TIMEOUT chip clears when the service learns the outcome, and no packet at rest
// covers it in reduced motion at scale 1 and 0.72 (#216); and the page has no axe violation at
// 1280, 768 and 375 px. The page plays build-time traces: it makes no request and loads no module.
// Captures go to CAPTURE_DIR when it is set.
import { mkdirSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { companionTests } from '../support/companions.ts';
import { expect, fast, test } from '../support/fixtures.ts';

const PAGE = '/en/lessons/a2-timeouts-retries-unknown-outcome/';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const THEMES = ['sheet', 'vault'] as const;
const MOTION = ['no-preference', 'reduce'] as const;
const WIDTHS = [1280, 768, 375] as const;
const CAPTURES = process.env['CAPTURE_DIR'];
const SENTENCE =
  'Customer charged exactly once: violated. 240.00 EUR, expected 120.00 EUR (+120.00 EUR).';
/** The row's value line (INV-3): the label is said once, above it. */
const VALUE_LINE = /Violated · 240\.00 EUR, expected 120\.00 EUR \(\+120\.00 EUR\)/;
const FIX = 'unknown-aware-answer-lost';

/** Each step of the lesson, in order, with the scenario its part plays (lesson.toml). */
const PLAYS: readonly (readonly [id: string, scenario: string])[] = [
  ['stakes', 'naive-happy'],
  ['timer-rule', 'naive-happy'],
  ['good-day', 'naive-happy'],
  ['answer-lost', 'blind-answer-lost'],
  ['charged-twice', 'blind-answer-lost'],
  ['held-unknown', FIX],
  ['inquire', FIX],
  ['found', FIX],
  ['paid-once', FIX],
  ['alt-give-up', FIX],
  ['alt-long-timeout', FIX],
  ['costs', FIX],
  ['when-not', FIX],
  ['audit', FIX],
  ['resolve-unknown', FIX],
  ['decide-timeout', FIX],
  ['decide-refund', FIX],
  ['decide-spent', FIX],
  ['decide-balance-read', FIX],
];
/** The position that shows the end of a step: `step index + 1` (the player counts steps done). */
const at = (id: string): number => {
  const index = PLAYS.findIndex(([step]) => step === id);
  if (index < 0) throw new Error(`no step ${id}`);
  return index + 1;
};

async function open(
  page: Page,
  theme: (typeof THEMES)[number] = 'sheet',
  width?: number,
): Promise<void> {
  if (width) await page.setViewportSize({ width, height: 900 });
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

/** The `charged-once` row of the bar. */
const row = (page: Page) => page.locator('.ls-inv[data-status]').first();
const chip = (page: Page) => page.locator('sd-player [data-id="chip:payments"]');
/** Row `p-1` of Payment records. */
const ledgerRow = (page: Page) => page.locator('sd-player [data-id$="/payments/p-1"]');

test('the page shows the unreviewed badge, the player and the steps', async ({
  page,
  external,
}) => {
  await open(page);
  const badge = page.locator('.lesson-head .badge[data-status="unreviewed"]');
  await expect(badge).toBeVisible();
  await expect(badge).toContainText('Review status:');
  await expect(badge).toContainText('Unreviewed');
  await expect(page.locator('h1')).toHaveText('Timeouts, retries and the unknown outcome');
  await expect(page.locator('.lesson-steps .step')).toHaveCount(PLAYS.length);
  await expect(page.locator('.player-fallback')).toHaveCount(0);
  // Build-time traces only: no module reference, no .wasm, no request off the site (ruling 4).
  const mount = page.locator('[data-player-mount]');
  expect(await mount.evaluate((el) => Object.keys(el.dataset).sort())).toEqual([
    // The lesson has two designs or more: compare mode (P1-24).
    'camera',
    'compare',
    'lang',
    'lesson',
    'playerMount',
    'scenario',
    'scenarios',
    'sprite',
    // Schema 1.2 (P1-146): the stage labels of the steps.
    'stages',
    'state',
    'trace',
  ]);
  expect(external).toEqual([]);
});

test('the stakes, naive, break and fix steps each play their own scenario', async ({ page }) => {
  await open(page);
  expect(await scenario(page)).toBe('naive-happy');
  for (const [id, expected] of PLAYS) {
    await seek(page, at(id));
    expect(await scenario(page), `step ${id}`).toBe(expected);
  }
});

for (const theme of THEMES) {
  for (const motion of MOTION) {
    test(`the row reads unknown with the question mark while the bar holds: ${theme} ${motion}`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: motion });
      await open(page, theme);

      // `held-unknown` and `inquire`: the row's status cell says unknown, the gutter holds the
      // question mark in Muted and no tick, and the bar says Holds with the one charge.
      for (const id of ['held-unknown', 'inquire']) {
        await seek(page, at(id));
        const r = ledgerRow(page);
        await expect(r, `step ${id}`).toHaveAttribute('aria-label', /status unknown/);
        await expect(r.locator('.ls-table__cell', { hasText: /^unknown$/ })).toHaveCount(1);
        const glyphs = r.locator('use.ls-table__glyph');
        await expect(glyphs).toHaveCount(1);
        await expect(glyphs).toHaveAttribute('href', /glyph-unknown$/);
        await expect(r.locator('use[href$="glyph-tick"]')).toHaveCount(0);
        // The Muted token as the scene resolves it (the scene scopes its own tokens).
        const colours = await glyphs.evaluate((g) => {
          const ctx = document.createElement('canvas').getContext('2d');
          const resolve = (value: string): string => {
            if (!ctx) return value;
            ctx.clearRect(0, 0, 1, 1);
            ctx.fillStyle = value;
            ctx.fillRect(0, 0, 1, 1);
            const [r = 0, g2 = 0, b = 0] = ctx.getImageData(0, 0, 1, 1).data;
            return `rgb(${String(r)}, ${String(g2)}, ${String(b)})`;
          };
          const token = getComputedStyle(g).getPropertyValue('--ls-color-muted').trim();
          return {
            glyph: getComputedStyle(g).color,
            muted: token === '' ? 'unresolved' : resolve(token),
          };
        });
        expect(colours.muted).not.toBe('unresolved');
        expect(colours.glyph).toBe(colours.muted);
        await expect(row(page)).toHaveAttribute('data-status', 'holds');
        await expect(row(page)).toContainText('Holds');
        // The transcript and the accessible name say "unknown", never "pending" or "failed".
        await expect(r).not.toHaveAttribute('aria-label', /status (pending|failed)/);
        if (id === 'held-unknown' && CAPTURES) {
          mkdirSync(CAPTURES, { recursive: true });
          await page
            .locator('sd-player')
            .screenshot({ path: `${CAPTURES}/a2-unknown-gutter-${theme}-${motion}.png` });
        }
      }

      // `found`: the row is captured, the question mark is gone, the bar still holds.
      await seek(page, at('found'));
      await expect(ledgerRow(page)).toHaveAttribute('aria-label', /status captured/);
      await expect(ledgerRow(page).locator('use[href$="glyph-unknown"]')).toHaveCount(0);
      await expect(row(page)).toHaveAttribute('data-status', 'holds');
    });

    test(`the bar turns red only at the double charge: ${theme} ${motion}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: motion });
      await open(page, theme);
      // Two declared invariants, as in A1 (#241): `charged-once`, then `reply-in-budget`.
      await expect(page.locator('.ls-inv[data-status]')).toHaveCount(2);
      await expect(page.locator('.ls-inv[data-status]').nth(1)).toContainText(
        'Customer gets a reply within the budget',
      );
      for (const id of ['good-day', 'answer-lost']) {
        await seek(page, at(id));
        await expect(row(page), `step ${id}`).toHaveAttribute('data-status', 'holds');
      }
      // The first answer is lost after the debit: the row reads retrying, and the bar still holds.
      await expect(ledgerRow(page)).toHaveAttribute('aria-label', /status retrying/);
      await expect(ledgerRow(page).locator('use[href$="glyph-unknown"]')).toHaveCount(0);

      await seek(page, at('charged-twice'));
      const violated = row(page);
      await expect(violated).toHaveAttribute('data-status', 'violated');
      await expect(violated).toContainText(VALUE_LINE);
      await expect(violated.locator('.ls-mark-cross')).toHaveCount(1);
      await expect(page.locator('sd-player [role="alert"]')).toContainText(SENTENCE);

      for (const id of ['held-unknown', 'inquire', 'found', 'paid-once']) {
        await seek(page, at(id));
        await expect(row(page), `step ${id}`).toHaveAttribute('data-status', 'holds');
      }
    });
  }
}

test('the TIMEOUT chip clears to the outcome the service learns', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await seek(page, at('timer-rule'));
  await expect(chip(page)).toHaveCount(0);
  for (const id of ['answer-lost', 'held-unknown', 'inquire']) {
    await seek(page, at(id));
    await expect(chip(page), `step ${id}`).toContainText('TIMEOUT');
  }
  // The blind retry moves it on, and so does the answer to the inquiry.
  await seek(page, at('charged-twice'));
  await expect(chip(page)).not.toContainText('TIMEOUT');
  await seek(page, at('found'));
  await expect(chip(page)).toContainText('CAPTURED');
  await seek(page, at('paid-once'));
  await expect(chip(page)).toContainText('CAPTURED');
});

for (const theme of THEMES) {
  for (const width of [1920, 375] as const) {
    test(`no reduced-motion step has a packet over the TIMEOUT chip: ${theme} ${String(width)} px`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await open(page, theme, width);
      let seen = 0;
      for (let position = 1; position <= PLAYS.length; position++) {
        await seek(page, position);
        const found = await page.evaluate(() => {
          const svg = document.querySelector('sd-player svg.ls-scene');
          const c = svg?.querySelector('[data-id="chip:payments"]');
          if (!svg || !c || !c.textContent.includes('TIMEOUT')) return null;
          const box = c.getBoundingClientRect();
          const covers: string[] = [];
          // The packet's shape, label, tags and stamp: every part a reader sees.
          for (const p of svg.querySelectorAll('.ls-packet')) {
            if (/^(old|failed):/.test(p.getAttribute('data-id') ?? '')) continue;
            if (Number(getComputedStyle(p).opacity) === 0) continue;
            for (const part of p.querySelectorAll(
              '.ls-packet__shape, .ls-packet__label, .ls-tag, .ls-stamp',
            )) {
              const r = part.getBoundingClientRect();
              if (r.width === 0 && r.height === 0) continue;
              const e = 0.5;
              if (
                r.x < box.right - e &&
                box.x < r.right - e &&
                r.y < box.bottom - e &&
                box.y < r.bottom - e
              )
                covers.push(
                  `${p.getAttribute('data-id') ?? 'packet'} ${part.getAttribute('class') ?? ''}`,
                );
            }
          }
          return covers;
        });
        if (found === null) continue;
        seen++;
        expect(found, `step ${String(position)} (${PLAYS[position - 1]?.[0] ?? ''})`).toEqual([]);
      }
      // The chip reads TIMEOUT at answer-lost (break), held-unknown and inquire (fix). At found it
      // has cleared to CAPTURED (#221), so three steps are checked.
      expect(seen).toBe(3);
    });
  }
}

for (const width of WIDTHS) {
  for (const theme of THEMES) {
    for (const motion of MOTION) {
      test(`axe WCAG 2.2 AA at a break and a fix step: ${String(width)} px ${theme} ${motion}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ reducedMotion: motion });
        await open(page, theme);
        for (const id of ['charged-twice', 'held-unknown', 'paid-once']) {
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
  ['timer-rule', 'Request'],
  ['good-day', 'Reply'],
  ['answer-lost', 'Reply'],
  ['charged-twice', 'Retry'],
  ['held-unknown', 'Timeout'],
  ['inquire', 'Inquiry'],
  ['found', 'Reply'],
  ['paid-once', 'Reply'],
  ['alt-give-up', 'Timeout'],
  ['alt-long-timeout', 'Timeout'],
  ['costs', null],
  ['when-not', null],
  ['audit', null],
  ['resolve-unknown', null],
  ['decide-timeout', null],
  ['decide-refund', null],
  ['decide-spent', null],
  ['decide-balance-read', null],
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
  steps: 19,
  questions: [
    {
      step: 3,
      reveal: 4,
      question: 'The timer runs out with no reply. What does this service do?',
      answer: 'It sends a new debit with a new reference.',
      other: 'It marks the payment unknown and sends nothing.',
      reason: 'Its rule reads no reply as a failure.',
    },
    {
      step: 5,
      reveal: 6,
      question: 'The payment is unknown. What does the service send to core banking next?',
      answer: 'An inquiry about reference p-1.',
      other: 'The same debit again, at once.',
      reason: 'The money may already have moved, and an inquiry only reads.',
    },
  ],
  screens: [
    'idle',
    'sending',
    'done',
    'sending',
    'done',
    'unknown',
    'unknown',
    'unknown',
    'done',
    'unknown',
    'unknown',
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
