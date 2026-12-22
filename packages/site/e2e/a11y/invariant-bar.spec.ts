// The invariant bar on the toy lesson page (P1-22), in real Chromium: it sits above the scene,
// states the break as money, and passes
// axe in both themes with motion normal and reduced. The page plays the fix scenario; the break
// is loaded from the committed naive trace, so the run makes no request.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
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
const MOTION = ['no-preference', 'reduce'] as const;
const WIDTHS = [1280, 768, 375] as const;
const SENTENCE =
  /Customer charged exactly once: violated\. 240\.00 EUR, expected 120\.00 EUR \(\+120\.00 EUR\)\./;
/** The row's value line (INV-3): the label is said once, above it. */
const VALUE_LINE = /Violated · 240\.00 EUR, expected 120\.00 EUR \(\+120\.00 EUR\)/;

/** The computed colour of an element, as the browser resolves it. */
function colourOf(locator: Locator): Promise<string> {
  return locator.evaluate((el) => getComputedStyle(el).color);
}

/** The muted and ink tokens as computed rgb(): the raw token value painted on a canvas pixel. */
function tokenColours(page: Page): Promise<{ muted: string; ink: string }> {
  return page.evaluate(() => {
    const ctx = document.createElement('canvas').getContext('2d');
    const resolve = (token: string): string => {
      const raw = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
      if (!ctx || raw === '') return `unresolved ${token}`;
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = raw;
      ctx.fillRect(0, 0, 1, 1);
      const [r = 0, g = 0, b = 0] = ctx.getImageData(0, 0, 1, 1).data;
      return `rgb(${String(r)}, ${String(g)}, ${String(b)})`;
    };
    return { muted: resolve('--ls-color-muted'), ink: resolve('--ls-color-ink') };
  });
}

async function open(page: Page, theme: (typeof THEMES)[number]): Promise<void> {
  await page.addInitScript((t) => {
    window.localStorage.setItem('sda-theme', t);
  }, theme);
  await page.emulateMedia({ colorScheme: theme === 'vault' ? 'dark' : 'light' });
  await page.goto(PAGE);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
}

/** Replace the page's fix trace with the naive one and play to the end: the break is on screen. */
async function showBreak(page: Page): Promise<void> {
  const trace: unknown = JSON.parse(readFileSync(NAIVE, 'utf8'));
  await page.evaluate((t) => {
    const el = document.querySelector('sd-player') as unknown as {
      player: { stepCount: number };
      load(input: { lesson: unknown; trace: unknown }): void;
      seek(position: number): void;
    };
    const mount = document.querySelector<HTMLElement>('[data-player-mount]');
    const lesson: unknown = JSON.parse(mount?.dataset['lesson'] ?? 'null');
    el.load({ lesson, trace: t });
    el.seek(el.player.stepCount);
  }, trace);
}

test('the bar sits above the scene and shows the invariant before any step', async ({ page }) => {
  await open(page, 'sheet');
  const bar = page.locator('sd-player .ls-inv-bar');
  await expect(bar).toBeVisible();
  await expect(bar).toContainText('Customer charged exactly once');
  await expect(bar).toContainText('Not checked yet');
  // An unchecked row is muted: the glyph and the word take the muted token, not the ink.
  const unknownRow = page.locator('.ls-inv[data-status="unknown"]');
  const tokens = await tokenColours(page);
  expect(await colourOf(unknownRow.locator('.ls-inv-icon'))).toBe(tokens.muted);
  expect(await colourOf(unknownRow.locator('.ls-inv-value'))).toBe(tokens.muted);
  const barBox = await bar.boundingBox();
  const sceneBox = await page.locator('sd-player .ls-scene-scroll').boundingBox();
  expect(barBox).not.toBeNull();
  expect(sceneBox).not.toBeNull();
  expect((barBox?.y ?? 0) + (barBox?.height ?? 0)).toBeLessThanOrEqual((sceneBox?.y ?? 0) + 1);
  // Reading order: the bar comes before the scene in the DOM, so a screen reader meets it first.
  const order = await page.evaluate(() =>
    [...(document.querySelector('sd-player .ls-stage')?.children ?? [])]
      .map((c) => c.className)
      .filter((c) => /^ls-(inv-bar|scene-scroll|transport)$/.test(c)),
  );
  expect(order).toEqual(['ls-inv-bar', 'ls-scene-scroll', 'ls-transport']);
});

test('the fix holds with a tick, a word and the measured value', async ({ page }) => {
  await open(page, 'sheet');
  await page.evaluate(() => {
    const el = document.querySelector('sd-player') as unknown as {
      player: { stepCount: number };
      seek(p: number): void;
    };
    el.seek(el.player.stepCount);
  });
  const row = page.locator('.ls-inv[data-status="holds"]');
  await expect(row).toContainText('Holds');
  await expect(row).toContainText('120.00 EUR');
  await expect(row.locator('.ls-mark-tick')).toHaveCount(1);
  // "Holds" is not muted: it reads in the ink, as the muted style is for the unchecked row only.
  const tokens = await tokenColours(page);
  expect(await colourOf(row.locator('.ls-inv-value'))).toBe(tokens.ink);
  expect(await colourOf(row.locator('.ls-inv-value'))).not.toBe(tokens.muted);
});

test('the break reads as money, with a cross, and is announced once', async ({ page }) => {
  await open(page, 'sheet');
  await showBreak(page);
  const row = page.locator('.ls-inv[data-status="violated"]');
  await expect(row).toContainText(VALUE_LINE);
  // The label is said once, on the line above (INV-3).
  await expect(row.getByText('Customer charged exactly once')).toHaveCount(1);
  await expect(row.locator('.ls-mark-cross')).toHaveCount(1);
  // The amounts sit on a second line, in the mono face, not run on after the label.
  const head = await row.locator('.ls-inv-label').boundingBox();
  const detail = await row.locator('.ls-inv-value').boundingBox();
  expect(head).not.toBeNull();
  expect(detail).not.toBeNull();
  expect(detail?.y ?? 0).toBeGreaterThan((head?.y ?? 0) + 1);
  const detailFont = await row
    .locator('.ls-inv-value')
    .evaluate((el) => getComputedStyle(el).fontFamily);
  expect(detailFont).toMatch(/^"?SDA Mono/);
  expect(
    await row.locator('.ls-inv-label').evaluate((el) => getComputedStyle(el).fontFamily),
  ).toMatch(/^"?SDA Sans/);
  // The assertive announcement is the same INV-5 sentence, with the signed difference.
  await expect(page.locator('sd-player [role="alert"]')).toHaveText(
    new RegExp(`^${SENTENCE.source}\\s*$`),
  );
  // One assertive region, and the bar adds none.
  await expect(page.locator('sd-player [aria-live="assertive"]')).toHaveCount(1);
  await expect(page.locator('.ls-inv-bar [aria-live], .ls-inv-bar [role="alert"]')).toHaveCount(0);
});

test('the gauge repeats the value line, with its mark at the half, and is silent (INV-12)', async ({
  page,
}) => {
  await open(page, 'sheet');
  await showBreak(page);
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== 'running'),
  );
  const gauge = page.locator('.ls-gauge');
  await expect(gauge).toHaveAttribute('aria-hidden', 'true');
  const box = await gauge.evaluate((g) => {
    const w = (s: string): number => (g.querySelector(s) as Element).getBoundingClientRect().width;
    return {
      track: w('.ls-gauge-track'),
      fill: w('.ls-gauge-fill'),
      over: w('.ls-gauge-over'),
      styled: g.querySelectorAll('[style]').length,
    };
  });
  // 240.00 EUR against 120.00 EUR: the fill reaches the mark and the overrun the track's end.
  expect(box).toEqual({ track: 240, fill: 120, over: 120, styled: 0 });
});

for (const width of WIDTHS) {
  test(`the bar fits at ${String(width)} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, 'sheet');
    await showBreak(page);
    const bar = page.locator('sd-player .ls-inv-bar');
    await expect(bar).toContainText(VALUE_LINE);
    // Each amount is one line box: it never wraps inside "240.00 EUR".
    const split = await page.evaluate(
      () =>
        [...document.querySelectorAll('.ls-inv-amount')].filter(
          (a) => a.getClientRects().length > 1,
        ).length,
    );
    expect(split).toBe(0);
    const box = await bar.boundingBox();
    expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

for (const theme of THEMES) {
  for (const motion of MOTION) {
    test(`axe WCAG 2.2 AA with the bar violated: ${theme} ${motion}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: motion });
      await open(page, theme);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await showBreak(page);
      await expect(page.locator('.ls-inv[data-status="violated"]')).toContainText(VALUE_LINE);
      // The step card fades in on a step change; axe must read its settled colours, not a frame.
      await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
      const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      expect(
        results.violations.map((v) => ({ rule: v.id, nodes: v.nodes.map((n) => n.target) })),
      ).toEqual([]);
    });
  }
}

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the bar runs no animation or transition after a seek', async ({ page }) => {
    await open(page, 'sheet');
    await showBreak(page);
    await expect(page.locator('.ls-inv[data-status="violated"]')).toContainText(VALUE_LINE);
    const running = await page.evaluate(() =>
      (document.querySelector('.ls-inv-bar') as Element)
        .getAnimations({ subtree: true })
        .filter((a) => a.playState === 'running')
        .map((a) => a.constructor.name),
    );
    expect(running).toEqual([]);
  });
});
