// The decide card on every built lesson page (P1-27 slice 1, LSN-15): the question shows, the answer
// is behind a native disclosure, and paper shows both. The words come from the lesson's source text.
import { readdirSync, readFileSync } from 'node:fs';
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
const B1 = '/en/lessons/b1-idempotency-keys/';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
/** The link of the player after a decide question: the answer is not in the player. */
const WHERE = 'See the answer here';
const squash = (s: string): string => s.replace(/\s+/g, ' ').trim();

/** The authored text of the steps of a lesson page, by step id. */
function authored(url: string): Map<string, string> {
  const folder = url.split('/').at(-2) ?? '';
  const name = readdirSync(resolve(REPO, 'lessons')).find((d) => d === folder) ?? '';
  const source = readFileSync(resolve(REPO, 'lessons', name, 'steps.en.md'), 'utf8');
  return new Map(
    source
      .split(/^## /m)
      .slice(1)
      .map((x) => [/^[\w-]+/.exec(x)?.[0] ?? '', squash(x.slice(x.indexOf('\n')))]),
  );
}

const cards = (page: Page) => page.locator('.decide');
const control = (page: Page) => cards(page).first().locator('summary');
const answer = (page: Page) => cards(page).first().locator('.decide-answer');

for (const url of pages) {
  test(`${url}: each decide step asks first, and its answer opens and prints`, async ({ page }) => {
    await page.goto(url);
    const steps = page.locator('.step:has(.decide)');
    const count = await steps.count();
    // Only the sample lesson has no question.
    if (url.includes('/toy-')) expect(count).toBe(0);
    else expect(count).toBeGreaterThan(0);
    const texts = authored(url);
    for (const step of await steps.all()) {
      const id = ((await step.getAttribute('id')) ?? '').replace(/^step-/, '');
      const text = texts.get(id) ?? '';
      const cut = text.indexOf('?') + 1;
      expect(cut).toBeGreaterThan(0);
      expect(squash((await step.locator('.decide-text').innerText()) || '')).toBe(
        text.slice(0, cut),
      );
      await expect(step.locator('.decide-question')).toHaveText(/\?$/);
      const body = step.locator('.decide-answer > p').last();
      await expect(body).toBeHidden();
      const summary = step.locator('summary');
      const label = async (words: string) => {
        await expect(summary).toHaveAccessibleName(words);
        expect(await summary.innerText()).toBe(words);
      };
      await label('Show the answer');
      await expect(summary).toHaveAccessibleDescription(
        (await step.locator('[data-step-title]').innerText()).trim(),
      );
      await summary.click();
      await expect(body).toBeVisible();
      await expect(body).toHaveText(text.slice(cut).trim());
      await label('Hide the answer');
      await summary.click();
      await expect(body).toBeHidden();
      await label('Show the answer');
    }
    // Paper: every answer, closed or open, with its label and without the control.
    await page.emulateMedia({ media: 'print' });
    for (const card of await cards(page).all()) {
      await expect(card.locator('summary')).toBeHidden();
      await expect(card.getByText('Answer', { exact: true })).toBeVisible();
      const box = await card.locator('.decide-answer > p').last().boundingBox();
      expect(box?.height ?? 0).toBeGreaterThan(0);
    }
  });
}

for (const url of pages) {
  test(`${url}: the player asks each decide question and never gives the answer`, async ({
    page,
  }) => {
    await page.goto(url);
    const mount = page.locator('[data-player-mount]');
    await expect(mount).toHaveAttribute('data-state', 'ready');
    const items = await page
      .locator('.step')
      .evaluateAll((all) =>
        all.flatMap((e, at) =>
          e.querySelector('.decide') ? [{ at, id: e.id.replace(/^step-/, '') }] : [],
        ),
      );
    if (url.includes('/toy-')) expect(items).toEqual([]);
    else expect(items.length).toBeGreaterThan(0);
    const texts = authored(url);
    const data = (await mount.getAttribute('data-lesson')) ?? '';
    const parts = items.map(({ at, id }) => {
      const text = texts.get(id) ?? '';
      const cut = text.indexOf('?') + 1;
      return { at, ask: text.slice(0, cut), answer: text.slice(cut).trim() };
    });
    for (const { at, ask, answer: reply } of parts) {
      await page.evaluate((n) => {
        (document.querySelector('sd-player') as unknown as { seek(n: number): void }).seek(n);
      }, at + 1);
      const card = page.locator('.ls-card');
      await expect(card.locator('.ls-card-title')).toHaveText(
        await page.locator('.step [data-step-title]').nth(at).innerText(),
      );
      expect(squash(await card.locator('.ls-card-body').innerText())).toBe(`${ask} ${WHERE}`);
      // The card, the live regions and the transcript read this data, so none can say the answer.
      const said = await page.locator('sd-player').evaluate((e) => e.textContent);
      expect(squash(said)).not.toContain(reply);
      expect(data).not.toContain(reply);
    }
    if (parts.length === 0) return;
    await page.getByRole('button', { name: 'Transcript' }).click();
    const list = page.locator('.ls-transcript-steps > li');
    for (const { at, ask } of parts) {
      const card = list.nth(at).locator('.ls-transcript-card');
      expect(squash(await card.innerText())).toBe(`${ask} ${WHERE}`);
      // The links have one name. The title of the step tells one from the next.
      await expect(card.getByRole('link', { name: WHERE })).toHaveAccessibleDescription(
        await page.locator('.step [data-step-title]').nth(at).innerText(),
      );
    }
  });
}

const FULL = 'the full screen view';
for (const from of [
  'the card',
  'the keyboard',
  FULL,
  'the transcript',
  `the transcript in ${FULL}`,
]) {
  test(`the link after the question opens the answer and goes to it, from ${from}`, async ({
    page,
  }) => {
    await page.goto(`${B1}#v=1`);
    await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
    const at = await page
      .locator('.step')
      .evaluateAll((all) => all.findIndex((e) => e.querySelector('.decide') !== null));
    await page.evaluate((n) => {
      (document.querySelector('sd-player') as unknown as { seek(n: number): void }).seek(n);
    }, at + 1);
    const address = page.url();
    if (from.includes(FULL)) {
      await page.locator('[data-control="fullscreen"]').click();
      await expect(page.locator('html')).toHaveAttribute('data-full', '');
    }
    if (from.startsWith('the transcript'))
      await page.getByRole('button', { name: 'Transcript' }).click();
    const link = page
      .locator(from.startsWith('the transcript') ? '.ls-transcript-card' : '.ls-card')
      .getByRole('link', { name: WHERE })
      .first();
    await link.scrollIntoViewIfNeeded();
    expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await expect(answer(page)).toBeHidden();
    if (from === 'the keyboard') await link.press('Enter');
    else await link.click();
    await expect(answer(page)).toBeInViewport({ ratio: 1 });
    await expect(answer(page)).toBeFocused();
    await expect(cards(page).first().locator('.decide-question')).toBeInViewport();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    expect(await page.evaluate(() => document.fullscreenElement)).toBeNull();
    // The address can hold a run, so it does not change.
    expect(page.url()).toBe(address);
  });
}

test('the live text of a decide step has its number and title, and no answer', async ({ page }) => {
  await page.goto(B1);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
  const at = await page
    .locator('.step')
    .evaluateAll((all) => all.findIndex((e) => e.querySelector('.decide') !== null));
  await page.evaluate((n) => {
    (document.querySelector('sd-player') as unknown as { seek(n: number): void }).seek(n);
  }, at + 1);
  const live = page.locator('sd-player [role="status"].ls-live');
  await expect(live).toContainText('Decide: how wide is a key?');
  await expect(live).not.toContainText('Per client');
});

test('the keyboard opens and closes the answer, and a screen reader hears the state', async ({
  page,
}) => {
  await page.goto(B1);
  await control(page).focus();
  const state = () =>
    cards(page)
      .first()
      .ariaSnapshot()
      .then((x) => x.includes('Per client.'));
  expect(await state()).toBe(false);
  await page.keyboard.press('Enter');
  await expect(answer(page)).toBeVisible();
  expect(await state()).toBe(true);
  await expect(control(page)).toBeFocused();
  await page.keyboard.press('Space');
  await expect(answer(page)).toBeHidden();
});

for (const theme of ['light', 'dark'] as const) {
  for (const width of [320, 375, 768, 1280]) {
    test(`${String(width)} px, ${theme}: nothing is cut and axe is clean, closed and open`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await page.goto(B1);
      for (const open of [false, true]) {
        if (open) for (const c of await cards(page).locator('summary').all()) await c.click();
        await page.waitForTimeout(200);
        const seen = await page.evaluate(() => {
          const wide = document.documentElement.clientWidth;
          return {
            page: document.documentElement.scrollWidth - wide,
            out: [...document.querySelectorAll('.decide, .decide *:not(svg *)')].filter((e) => {
              const r = e.getBoundingClientRect();
              return r.left < -0.5 || r.right > wide + 0.5;
            }).length,
            low: [...document.querySelectorAll('.decide summary')].filter(
              (e) => e.getBoundingClientRect().height < 44,
            ).length,
          };
        });
        expect(seen).toEqual({ page: 0, out: 0, low: 0 });
        const axe = await new AxeBuilder({ page }).include('.decide').withTags(TAGS).analyze();
        expect(axe.violations).toEqual([]);
      }
    });
  }
}

test('the answer moves one time in full motion and only fades in reduced motion', async ({
  page,
}) => {
  const names = () =>
    page.evaluate(() =>
      document
        .getAnimations()
        .filter((a) => a instanceof CSSAnimation)
        .map((a) => a.animationName)
        .filter((n) => n.startsWith('decide-')),
    );
  for (const [motion, name] of [
    ['no-preference', 'decide-in'],
    ['reduce', 'decide-fade'],
  ] as const) {
    await page.emulateMedia({ reducedMotion: motion });
    await page.goto(B1);
    expect(await names()).toEqual([]);
    await control(page).click();
    await expect(answer(page)).toHaveCSS('animation-name', name);
    await expect.poll(names).toEqual([]);
  }
});

test('the answer opens without script', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL: baseURL ?? '' });
  const page = await context.newPage();
  await page.goto(B1);
  await expect(answer(page)).toBeHidden();
  await control(page).click();
  await expect(answer(page)).toBeVisible();
  await context.close();
});
