// The printed lesson page (P1-254, LSN-16): each built lesson is a decision card of one page, on A4
// and US Letter, with and without printed backgrounds, and with and without script. A later lesson is covered the day it is built.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';
import { builtPages, LESSON_PAGE } from '../support/pages.ts';

const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
const pages = builtPages(resolve(REPO, process.env['E2E_DIST'] ?? 'packages/site/dist')).filter(
  (p) => LESSON_PAGE.test(p),
);

/** The page count of a PDF: its page objects, which Chromium does not compress. */
const sheets = (pdf: Buffer): number =>
  pdf.toString('latin1').match(/\/Type\s*\/Page(?![A-Za-z])/g)?.length ?? 0;

test('there are lesson pages to print, and the page count of a PDF is right', async ({ page }) => {
  expect(pages.length).toBeGreaterThan(1);
  await page.goto(pages[0] ?? '');
  // On a small sheet the same card needs more pages, so the count can fail.
  expect(sheets(await page.pdf({ format: 'A6' }))).toBeGreaterThan(1);
});

/** What no paper has. Without script, the build does not hide the text forms, so print.css must. */
const GONE = [
  '.site-header',
  '.bench',
  '.footer-links',
  '.outcomes',
  '.lesson-route',
  '.predict-text',
  '.app-text',
];

async function onePage(page: Page): Promise<void> {
  for (const format of ['A4', 'Letter'])
    for (const printBackground of [false, true])
      expect(sheets(await page.pdf({ format, printBackground })), format).toBe(1);
}

async function answersAndNothingElse(page: Page): Promise<void> {
  for (const answer of await page.locator('.decide-answer').all())
    await expect(answer).toBeVisible();
  for (const gone of GONE)
    for (const part of await page.locator(gone).all()) await expect(part).toBeHidden();
}

for (const url of pages) {
  test(`${url}: the lesson prints as one page without script`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL: baseURL ?? '' });
    const page = await context.newPage();
    await page.goto(url);
    await onePage(page);
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.step').first()).toBeVisible();
    await answersAndNothingElse(page);
    await context.close();
  });

  test(`${url}: the lesson prints as one page`, async ({ page }) => {
    await page.goto(url);
    await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
    await onePage(page);

    // A4 less its margins, in CSS pixels.
    await page.setViewportSize({ width: 725, height: 1054 });
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('h1')).toBeVisible();
    const seen = await page.evaluate(() => {
      const shown = (e: Element): boolean => e.checkVisibility({ visibilityProperty: true });
      const steps = [...document.querySelectorAll<HTMLElement>('.step')];
      const of = (part: string) => steps.filter((s) => s.closest(`[data-part="${part}"]`));
      const design = of('fix').length > 0 ? 'fix' : 'naive';
      const due = [
        ...of('stakes'),
        ...of(design),
        ...steps.filter((s) => s.querySelector('.trade-off, .when-not')),
        ...of('decide'),
      ];
      return {
        due: due.map((s) => s.id).sort(),
        steps: steps
          .filter(shown)
          .map((s) => s.id)
          .sort(),
        small: [...document.querySelectorAll('body *')].filter(
          (e) =>
            shown(e) &&
            [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim()) &&
            parseFloat(getComputedStyle(e).fontSize) < 12,
        ).length,
        cut: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    expect(seen.steps).toEqual(seen.due);
    // The sample lesson has no table and no list, so it prints three steps.
    expect(seen.steps.length).toBeGreaterThan(url.includes('/toy-') ? 2 : 4);
    expect(seen).toMatchObject({ small: 0, cut: 0 });
    await answersAndNothingElse(page);
  });
}
