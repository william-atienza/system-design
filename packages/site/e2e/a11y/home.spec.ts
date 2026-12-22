// Browser test of the home page (P1-139; HOME-1 to HOME-12), run by the Playwright runner of P0-43
// (`pnpm e2e`): the loop and its Pause, the off-screen and hidden-tab stops, the reduced form, the
// title's mark, the previews, the cards and the planned list.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';

const HOME = '/en/';
const hero = (page: Page) => page.locator('[data-hero]');
const toggle = (page: Page) => page.locator('[data-hero-toggle]');

async function open(page: Page): Promise<void> {
  await page.goto(HOME);
  await expect(page.locator('[data-hero] [data-player-mount]')).toHaveAttribute(
    'data-state',
    'ready',
  );
  await expect(toggle(page)).toBeVisible();
}

/** The animations that run now, in the hero or in the previews. */
const running = (page: Page, scope: string): Promise<number> =>
  page.evaluate(
    (selector) =>
      document.getAnimations().filter((a) => {
        const target = (a.effect as KeyframeEffect | null)?.target;
        return a.playState === 'running' && target?.closest(selector) != null;
      }).length,
    scope,
  );

test.describe('motion allowed', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('the hero starts by itself, and Pause stops it and every preview', async ({ page }) => {
    await open(page);
    await hero(page).scrollIntoViewIfNeeded();
    await expect(hero(page)).toHaveAttribute('data-motion', 'run');
    await expect(toggle(page)).toHaveText('Pause');
    const box = await toggle(page).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    // The loop is not an action of the learner: its captions are not read out.
    await expect(page.locator('[data-hero-bar]')).toHaveAttribute('aria-live', 'off');

    await toggle(page).focus();
    await page.keyboard.press('Enter');
    await expect(toggle(page)).toHaveText('Play');
    await expect(toggle(page)).toBeFocused();
    await expect(hero(page)).toHaveAttribute('data-motion', 'stop');
    await expect.poll(() => running(page, 'sd-player')).toBe(0);

    // The previews stay still too, in view and under the pointer.
    const card = page.locator('.lesson-card').first();
    await card.scrollIntoViewIfNeeded();
    await card.hover();
    await expect(card.locator('[data-preview]')).toHaveAttribute('data-run', '');
    expect(await running(page, '[data-preview]')).toBe(0);

    await toggle(page).click();
    await expect(toggle(page)).toHaveText('Pause');
    await card.scrollIntoViewIfNeeded();
    await expect.poll(() => running(page, '[data-preview]')).toBeGreaterThan(0);
  });

  test('the loop goes to its second chunk', async ({ page }) => {
    await open(page);
    await hero(page).scrollIntoViewIfNeeded();
    await expect(page.locator('[data-chunk]:not([hidden])')).toHaveCount(1);
    await expect(page.locator('[data-chunk]').nth(1)).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-chunk]').first()).toBeHidden();
  });

  test('the loop stops off screen, and goes on in view', async ({ page }) => {
    await open(page);
    await page.locator('.line').scrollIntoViewIfNeeded();
    await page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
    });
    await expect(hero(page)).toHaveAttribute('data-motion', 'stop');
    await expect.poll(() => running(page, 'sd-player')).toBe(0);
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    await hero(page).scrollIntoViewIfNeeded();
    await expect(hero(page)).toHaveAttribute('data-motion', 'run');
  });

  test('the loop stops in a hidden tab', async ({ page }) => {
    await open(page);
    await hero(page).scrollIntoViewIfNeeded();
    await expect(hero(page)).toHaveAttribute('data-motion', 'run');
    const hide = (hidden: boolean): Promise<void> =>
      page.evaluate((value) => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
        document.dispatchEvent(new Event('visibilitychange'));
      }, hidden);
    await hide(true);
    await expect(hero(page)).toHaveAttribute('data-motion', 'stop');
    expect(await running(page, 'sd-player')).toBe(0);
    await hide(false);
    await expect(hero(page)).toHaveAttribute('data-motion', 'run');
  });

  test('each section shows once it is in view', async ({ page }) => {
    await open(page);
    for (const part of await page.locator('[data-reveal]').all()) {
      await part.scrollIntoViewIfNeeded();
      await expect(part).not.toHaveAttribute('data-reveal', 'wait');
      await expect(part).toHaveCSS('opacity', '1');
    }
  });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the hero shows the last still, and "Next still" goes through the four', async ({
    page,
  }) => {
    await open(page);
    await expect(hero(page)).toHaveAttribute('data-motion', 'still');
    await expect(toggle(page)).toHaveText('Next still');
    const captions = page.locator('[data-chunk]');
    await expect(captions).toHaveCount(4);
    await expect(captions.nth(3)).toBeVisible();
    for (let i = 0; i < 4; i += 1) {
      await toggle(page).click();
      await expect(captions.nth(i)).toBeVisible();
      await expect(page.locator('[data-chunk]:not([hidden])')).toHaveCount(1);
    }
    // Nothing moves on the page, also with a card in view and under the pointer.
    const card = page.locator('.lesson-card').first();
    await card.scrollIntoViewIfNeeded();
    await card.hover();
    expect(await running(page, 'main')).toBe(0);
    await expect(page.locator('[data-reveal="wait"]')).toHaveCount(0);
  });
});

test('no script: the four captions are a list, and there is no dead button', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL: baseURL ?? '' });
  const page = await context.newPage();
  await page.goto(HOME);
  await expect(page.locator('[data-chunk]')).toHaveCount(4);
  for (const caption of await page.locator('[data-chunk]').all())
    await expect(caption).toBeVisible();
  await expect(toggle(page)).toBeHidden();
  await expect(page.locator('.lesson-card').first()).toBeVisible();
  await context.close();
});

for (const width of [1280, 768, 375]) {
  test(`at ${String(width)} px the mark stays in its line and nothing overflows`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    const m = await page.evaluate(() => {
      const title = document.querySelector<HTMLElement>('.hero-title');
      const mark = document.querySelector<HTMLElement>('.hero-mark');
      if (!title || !mark) throw new Error('no title');
      const size = parseFloat(getComputedStyle(title).fontSize);
      const line = parseFloat(getComputedStyle(title).lineHeight);
      const text = mark.getBoundingClientRect();
      const fill = getComputedStyle(mark, '::before');
      return {
        size,
        line,
        rects: mark.getClientRects().length,
        top: parseFloat(fill.top),
        bottom: parseFloat(fill.bottom),
        height: text.height,
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(m.rects, 'the phrase does not wrap').toBe(1);
    // The font's box is 1.025 em above the baseline and 0.275 em under it (HOME-2).
    expect(m.height / m.size).toBeCloseTo(1.3, 1);
    const above = 1.025 - m.top / m.size;
    const under = 0.275 - m.bottom / m.size;
    expect(above, 'at or under the cap line').toBeLessThanOrEqual(0.7);
    expect(under).toBeLessThanOrEqual(0.245);
    // The descenders of the line above end 0.25 em under its baseline, so the fill is clear of them.
    expect(m.line / m.size - above).toBeGreaterThan(0.25);
    expect(m.overflow).toBeLessThanOrEqual(0);
  });
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`axe finds nothing, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await open(page);
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(violations).toEqual([]);
  });
}

test('one primary action, which opens the lesson that the hero plays', async ({ page }) => {
  await open(page);
  await expect(page.locator('.button-primary')).toHaveCount(1);
  await expect(page.locator('.button-primary')).toHaveText(/Open this lesson/);
  await expect(page.locator('.button-primary')).toHaveAttribute(
    'href',
    '/en/lessons/b1-idempotency-keys/',
  );
});

test('the planned lessons are a list with no link', async ({ page }) => {
  await open(page);
  const planned = page.locator('.line-list [data-planned]');
  // B1, A1 and A2 are built (P1-18.B1, A1, A2), so seven of the ten R1 rows are still planned.
  await expect(planned).toHaveCount(7);
  await expect(planned.locator('a')).toHaveCount(0);
  for (const id of ['a1', 'a2', 'b1']) {
    await expect(page.locator(`[data-lesson="${id}"][data-planned]`)).toHaveCount(0);
  }
});

for (const [id, name, slug] of [
  ['a1', 'Anatomy of a payment request', 'a1-anatomy-of-a-payment-request'],
  ['a2', 'Timeouts, retries and the unknown outcome', 'a2-timeouts-retries-unknown-outcome'],
  ['b1', 'Idempotency keys', 'b1-idempotency-keys'],
] as const) {
  test(`the card of ${id} links to its lesson, with a preview and its badge`, async ({ page }) => {
    await open(page);
    const card = page.locator(`.lesson-grid [data-lesson="${id}"]`);
    await expect(card).toHaveCount(1);
    await expect(card.getByRole('link', { name })).toHaveAttribute('href', `/en/lessons/${slug}/`);
    await expect(card.locator('.badge[data-status="unreviewed"]')).toContainText('Unreviewed');
    await expect(card.locator('[data-preview]')).toHaveAttribute('aria-hidden', 'true');
    await expect(card.locator('[data-preview]')).toContainText('120.00 EUR');
    await expect(card).not.toContainText('Planned');
  });
}
