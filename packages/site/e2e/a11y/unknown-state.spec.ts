// The Unknown state in real Chromium (P0-05, K-13, K-25, K-26). The toy page plays a copy of its
// naive trace whose client ends in `unknown` instead of `waiting`: the chip draws the
// question-mark glyph and the long-dash-short outline, the node's accessible name and the
// transcript say "unknown", and the page passes axe in both themes. Captures go to CAPTURE_DIR.
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';

const PAGE = '/en/lessons/toy-request-response/';
const NAIVE = fileURLToPath(
  new URL(
    '../../../../lessons/toy-request-response/golden/naive-reply-lost.snap.json',
    import.meta.url,
  ),
);
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const THEMES = ['sheet', 'vault'] as const;
const CAPTURES = process.env['CAPTURE_DIR'];

/** Play the naive trace with the client's `waiting` state changed to `unknown`, at the last step. */
async function showUnknown(page: Page, theme: (typeof THEMES)[number]): Promise<void> {
  await page.addInitScript((t) => {
    window.localStorage.setItem('sda-theme', t);
  }, theme);
  await page.emulateMedia({ colorScheme: theme === 'vault' ? 'dark' : 'light' });
  await page.goto(PAGE);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
  const trace = JSON.parse(readFileSync(NAIVE, 'utf8')) as {
    events: { kind: string; payload: { to?: string } }[];
  };
  for (const e of trace.events)
    if (e.kind === 'state' && e.payload.to === 'waiting') e.payload.to = 'unknown';
  await page.evaluate((t) => {
    const el = document.querySelector('sd-player') as unknown as {
      player: { stepCount: number };
      load(input: { lesson: unknown; trace: unknown }): void;
      seek(position: number): void;
    };
    const mount = document.querySelector<HTMLElement>('[data-player-mount]');
    const lesson: unknown = JSON.parse(mount?.dataset['lesson'] ?? 'null');
    el.load({ lesson, trace: t });
    el.seek(1);
  }, trace);
}

for (const theme of THEMES) {
  test(`unknown draws its glyph, outline and word, and says "unknown" (${theme})`, async ({
    page,
  }) => {
    await showUnknown(page, theme);
    const chip = page.locator('sd-player .ls-chip.ls-role--unknown').first();
    await expect(chip).toBeVisible();
    await expect(chip.locator('.ls-chip__word')).toHaveText('UNKNOWN');
    // Not colour alone: a glyph, and an outline that differs from every other role's.
    await expect(chip.locator('use.ls-chip__glyph')).toHaveAttribute('href', /glyph-unknown$/);
    const dash = await chip
      .locator('.ls-chip__box')
      .evaluate((el) => getComputedStyle(el).strokeDasharray.replaceAll(' ', ''));
    expect(dash).toBe('8px,3px,2px,3px');
    // The glyph symbol exists in the page's sprite, so the `use` is not an empty box.
    await expect(page.locator('symbol[id$="glyph-unknown"]')).toHaveCount(1);
    // The accessible name of the node and the transcript.
    const node = page.locator('sd-player .ls-node[aria-label$="state: unknown"]');
    await expect(node).toHaveCount(1);
    await page
      .getByRole('button', { name: /transcript/i })
      .first()
      .click();
    await expect(page.getByRole('dialog')).toContainText(/changes from idle to unknown/);
    await page.keyboard.press('Escape');
    if (CAPTURES) {
      mkdirSync(CAPTURES, { recursive: true });
      await page.locator('sd-player').screenshot({ path: `${CAPTURES}/unknown-chip-${theme}.png` });
    }
    const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(results.violations).toEqual([]);
  });
}
