// How a screenshot is taken (P0-43 slice 2, docs/visual-testing.md): one fixed state of the page,
// and no picture of a frame that moves.
import type { Page } from '@playwright/test';
import { expect } from './fixtures.ts';
import type { Theme } from './visual.ts';

/** A time in the project's own past. No page shows a time today; a later page gets this one. */
const NOW = new Date('2026-12-01T09:00:00Z');

async function open(page: Page, url: string, width: number, theme: Theme): Promise<void> {
  await page.clock.setFixedTime(NOW);
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript((t) => {
    window.localStorage.setItem('sda-theme', t);
  }, theme);
  // A machine with no network must show the same page: without this, the offline banner opens.
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'onLine', { get: () => true });
    window.addEventListener('offline', (event) => {
      event.stopImmediatePropagation();
    });
  });
  await page.emulateMedia({
    reducedMotion: 'reduce',
    colorScheme: theme === 'vault' ? 'dark' : 'light',
  });
  await page.goto(url);
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await expect(page.locator('[data-player-mount]').first()).toHaveAttribute('data-state', 'ready');
}

/** Wait until the fonts are loaded and no animation runs, with the page at its top. */
async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    window.scrollTo(0, 0);
    await document.fonts.ready;
  });
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== 'running'),
  );
}

export async function openHome(page: Page, width: number, theme: Theme): Promise<void> {
  await open(page, '/en/', width, theme);
  await settle(page);
}

export async function openLesson(
  page: Page,
  id: string,
  width: number,
  theme: Theme,
): Promise<void> {
  await open(page, `/en/lessons/${id}/`, width, theme);
}

/** Show the scene after `position` steps, at rest. */
export async function showStep(page: Page, position: number): Promise<void> {
  await page.evaluate((to) => {
    (document.querySelector('sd-player') as unknown as { seek(p: number): void }).seek(to);
  }, position);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (document.querySelector('sd-player') as unknown as { player: { position: number } })
            .player.position,
      ),
    )
    .toBe(position);
  await settle(page);
}

/** Turn compare mode on, and show both runs after `position` steps, at rest. */
export async function showCompare(page: Page, position: number): Promise<void> {
  await page.evaluate(() => {
    (
      document.querySelector('sd-player') as unknown as {
        compare: { toggle(on: boolean): boolean };
      }
    ).compare.toggle(true);
  });
  await showStep(page, position);
  // Side B commits its step some frames after side A.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            document.querySelector('sd-player') as unknown as {
              compare: { side: { position: number } | null };
            }
          ).compare.side?.position,
      ),
    )
    .toBe(position);
  await settle(page);
}

/** Add one CSS rule to the page. A constructed style sheet keeps the page's CSP as it is served. */
export async function addRule(page: Page, rule: string): Promise<void> {
  await page.evaluate((css) => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  }, rule);
}
