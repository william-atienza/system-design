// The lesson route at the end of every lesson page (P1-252, LSN-14). It is built from the lessons
// that are published, so nothing here counts them: the home page says which lessons have a page.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';
import { builtPages, LESSON_PAGE } from '../support/pages.ts';

const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
const pages = builtPages(resolve(REPO, process.env['E2E_DIST'] ?? 'packages/site/dist')).filter(
  (p) => LESSON_PAGE.test(p),
);
const planned = (
  JSON.parse(
    readFileSync(resolve(REPO, 'packages/site/src/data/planned-lessons.json'), 'utf8'),
  ) as { lessons: { id: string; code: string }[] }
).lessons;
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const idOf = (url: string): string => /lessons\/([a-z0-9]+)-/.exec(url)?.[1] ?? '';
const urlOf = (id: string): string | undefined => pages.find((p) => idOf(p) === id);
/** The ten planned lessons, and each published lesson after them (B5, B7, C1, C2, C4, D2, D4, D7, E5, G3, G4, G5) at its place by its id. */
const plan = [
  ...planned,
  ...pages
    .map(idOf)
    .filter((id) => /^[a-z]\d+$/.test(id) && !planned.some((p) => p.id === id))
    .map((id) => ({ id, code: id.toUpperCase() })),
].sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
/** The published lessons in the order of the plan. */
const line = plan.map((p) => p.id).filter((id) => urlOf(id) !== undefined);
const B1 = urlOf('b1') ?? '';

const route = (page: Page) => page.getByRole('navigation', { name: 'Lesson route' });

for (const url of pages) {
  test(`${url}: the route has every stop, and the cards go to the neighbours`, async ({ page }) => {
    await page.goto(url);
    const id = idOf(url);
    const at = line.indexOf(id);
    const nav = route(page);
    await expect(nav).toHaveCount(1);
    const stops = nav.getByRole('listitem');
    await expect(stops).toHaveCount(plan.length);
    for (const [i, { id: stop, code }] of plan.entries()) {
      const item = stops.nth(i);
      await expect(item.locator('.route-code')).toHaveText(code);
      const href = urlOf(stop);
      await expect(item.locator('[aria-current="page"]')).toHaveCount(stop === id ? 1 : 0);
      if (stop === id || href === undefined) {
        await expect(item.getByRole('link')).toHaveCount(0);
        await expect(item).toContainText(stop === id ? 'This lesson' : 'Planned');
      } else {
        await expect(item.getByRole('link')).toHaveAttribute('href', href);
      }
    }
    // The cards go past a planned lesson. The sample lesson is not on the route.
    for (const [name, near] of [
      ['Previous lesson', at < 0 ? undefined : line[at - 1]],
      ['Next lesson', line[at + 1]],
    ] as const) {
      const card = nav.getByRole('link', { name: new RegExp(`^${name}`) });
      await expect(card).toHaveCount(near === undefined ? 0 : 1);
      if (near !== undefined) await expect(card).toHaveAttribute('href', urlOf(near) ?? '');
    }
  });
}

test('the keyboard follows the route: the next card, then the stops in order', async ({ page }) => {
  await page.goto(B1);
  const links = route(page).getByRole('link');
  await links.first().focus();
  for (let i = 1; i < (await links.count()); i += 1) {
    await page.keyboard.press('Tab');
    await expect(links.nth(i)).toBeFocused();
  }
  await route(page)
    .getByRole('link', { name: /^Next lesson/ })
    .focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`${urlOf('b2') ?? ''}$`));
});

for (const theme of ['light', 'dark'] as const) {
  for (const width of [320, 375, 640, 768, 1200, 1280]) {
    test(`${String(width)} px, ${theme}: nothing is cut, targets are 44 px, axe is clean`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await page.goto(B1);
      await route(page).scrollIntoViewIfNeeded();
      const seen = await route(page).evaluate((nav) => {
        const wide = document.documentElement.clientWidth;
        return {
          page: document.documentElement.scrollWidth - wide,
          out: [...nav.querySelectorAll('*')]
            .filter((e) => {
              const r = e.getBoundingClientRect();
              // The line of a stop goes on into the next one, so only its text is measured.
              const cut = e.matches('.route-stop, .route-rail') ? 0 : e.scrollWidth - e.clientWidth;
              return r.left < -0.5 || r.right > wide + 0.5 || cut > 1;
            })
            // An inline box has no client width.
            .filter((e) => getComputedStyle(e).display !== 'inline')
            .map((e) => e.className),
          small: [...nav.querySelectorAll('.route-card, .route-stop:has(a)')].filter((e) => {
            const r = e.getBoundingClientRect();
            return r.width < 44 || r.height < 44;
          }).length,
        };
      });
      expect(seen).toEqual({ page: 0, out: [], small: 0 });
      const axe = await new AxeBuilder({ page }).include('.lesson-route').withTags(TAGS).analyze();
      expect(axe.violations).toEqual([]);
    });
  }
}

for (const width of [640, 768, 800, 1024, 1200, 1280, 1920])
  test(`${String(width)} px: no name of the route breaks inside a word (LSN-14)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(B1);
    await page.evaluate(() => document.fonts.ready);
    const broken = await route(page).evaluate((nav) =>
      [...nav.querySelectorAll('.route-title')].flatMap((e) => {
        const text = e.firstElementChild?.firstChild ?? e.firstChild;
        if (!(text instanceof Text)) return ['no text'];
        return [...text.data.matchAll(/\S+/g)].flatMap((m) => {
          const range = document.createRange();
          range.setStart(text, m.index);
          range.setEnd(text, m.index + m[0].length);
          return range.getClientRects().length > 1 && !m[0].includes('-') ? [m[0]] : [];
        });
      }),
    );
    expect(broken).toEqual([]);
  });

test('the next card lights the line to its stop, one time, and at rest nothing moves', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  // The last published lesson before a planned one if there is one, else B1.
  const at = plan.findIndex((p, i) => urlOf(p.id) !== undefined && !urlOf(plan[i + 1]?.id ?? ''));
  const start = at < 0 || line.at(-1) === plan[at]?.id ? B1 : (urlOf(plan[at]?.id ?? '') ?? B1);
  await page.goto(start);
  const next = route(page).getByRole('link', { name: /^Next lesson/ });
  await next.scrollIntoViewIfNeeded();
  const seen = () =>
    page.evaluate(() => ({
      moving: document
        .getAnimations()
        .filter((a) => (a.effect as KeyframeEffect | null)?.target?.closest('.lesson-route'))
        .length,
      lit: [...document.querySelectorAll('.route-stop')].filter(
        (e) => getComputedStyle(e, '::after').height === '3px',
      ).length,
    }));
  const ids = plan.map((p) => p.id);
  const here = ids.indexOf(idOf(start));
  const there = ids.indexOf(line[line.indexOf(idOf(start)) + 1] ?? '');
  await page.mouse.move(0, 0);
  await expect.poll(seen).toEqual({ moving: 0, lit: here });
  await next.focus();
  expect((await seen()).moving).toBeGreaterThan(0);
  await expect.poll(seen).toEqual({ moving: 0, lit: there });
  const grown = page.locator('[data-near="next"] .route-mark');
  await expect(grown).toHaveCSS('transform', 'matrix(1.2, 0, 0, 1.2, 0, 0)');
});

test('in reduced motion the line lights at once and nothing lifts or grows', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(B1);
  const next = route(page).getByRole('link', { name: /^Next lesson/ });
  await next.hover();
  await expect(next).toHaveCSS('transform', 'none');
  await expect(page.locator('[data-near="next"] .route-mark')).toHaveCSS('transform', 'none');
  const line = await page
    .locator('[data-ahead]')
    .first()
    .evaluate((e) => [
      getComputedStyle(e, '::after').height,
      getComputedStyle(e, '::after').animationName,
    ]);
  expect(line).toEqual(['3px', 'none']);
});

test('without colour the current stop is still the largest and has its own fill', async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await page.goto(B1);
  const [here, open] = await Promise.all(
    ['here', 'open'].map((state) =>
      page
        .locator(`[data-stop="${state}"] .route-mark`)
        .first()
        .evaluate((e) => [e.getBoundingClientRect().width, getComputedStyle(e).backgroundColor]),
    ),
  );
  expect(here?.[0]).toBe(30);
  expect(open?.[0]).toBe(20);
  expect(here?.[1]).not.toBe(open?.[1]);
});

test('the route works without script and stays out of print', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL: baseURL ?? '' });
  const page = await context.newPage();
  await page.goto(B1);
  await expect(route(page).getByRole('link', { name: /^Next lesson/ })).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.lesson-route')).toBeHidden();
  await context.close();
});
