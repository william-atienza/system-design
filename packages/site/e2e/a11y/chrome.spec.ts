// Browser test of the page chrome (P1-149): the brand mark, the buttons, the header, the theme
// values and the page transition, with motion normal and reduced.
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';

const HOME = '/en/';

/** The computed values of some properties of the first element that matches `selector`. */
function styles(page: Page, selector: string, names: string[]): Promise<Record<string, string>> {
  return page
    .locator(selector)
    .first()
    .evaluate(
      (el, props) =>
        Object.fromEntries(props.map((p) => [p, getComputedStyle(el).getPropertyValue(p)])),
      names,
    );
}

/**
 * Opens the first lesson from the home page and says if the page change started a view transition.
 * It reads `pageswap`, in the page that is left. The new page's `pagereveal` is not stable here:
 * Chromium drops the transition when a slow machine does not take the old page's picture in time.
 */
async function navigatesWithTransition(page: Page): Promise<boolean> {
  await page.addInitScript(() => {
    window.addEventListener('pageswap', (event) => {
      window.sessionStorage.setItem('swap', String(event.viewTransition !== null));
    });
  });
  await page.goto(HOME);
  await page.locator('.lesson-card a').first().click();
  await page.waitForURL(/\/lessons\//);
  const swap = await page.evaluate(() => sessionStorage.getItem('swap'));
  expect(swap, 'the page that is left fires pageswap').not.toBeNull();
  return swap === 'true';
}

test.describe('motion allowed', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('the dot of the brand mark crosses once and then rests (HOME-11)', async ({ page }) => {
    await page.goto(HOME);
    expect(
      await styles(page, '.brand-dot', [
        'animation-name',
        'animation-duration',
        'animation-iteration-count',
      ]),
    ).toEqual({
      'animation-name': 'brand-dot-cross',
      'animation-duration': '0.72s',
      'animation-iteration-count': '1',
    });
    const running = () =>
      page.locator('.brand-dot').evaluate((el) => el.getAnimations({ subtree: true }).length);
    await expect.poll(running).toBe(0);
    expect(await styles(page, '.brand-dot', ['transform'])).toEqual({ transform: 'none' });
  });

  test('a button lifts under the pointer and goes down onto its plate (HOME-10)', async ({
    page,
  }) => {
    await page.goto(HOME);
    const button = page.locator('.button-primary');
    await expect(button).toHaveCSS('box-shadow', /0px 3px 0px 0px$/);
    await button.hover();
    await expect(button).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, -1)');
    await page.mouse.down();
    await expect(button).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 3)');
    await expect(button).toHaveCSS('box-shadow', 'none');
    expect(await styles(page, '.button-primary', ['transition-property'])).toEqual({
      'transition-property': 'transform',
    });
  });

  test('a move to another page is a view transition (HOME-13)', async ({ page }) => {
    expect(await navigatesWithTransition(page)).toBe(true);
  });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the brand mark is still and a button does not move', async ({ page }) => {
    await page.goto(HOME);
    expect(await styles(page, '.brand-dot', ['animation-name', 'transform'])).toEqual({
      'animation-name': 'none',
      transform: 'none',
    });
    const button = page.locator('.button-primary');
    await button.hover();
    await expect(button).toHaveCSS('text-decoration-line', 'underline');
    await expect(button).toHaveCSS('transform', 'none');
    await page.mouse.down();
    await expect(button).toHaveCSS('transform', 'none');
  });

  test('a move to another page has no view transition', async ({ page }) => {
    expect(await navigatesWithTransition(page)).toBe(false);
  });
});

test('a part of a page can take the Vault values in Sheet (ID-26)', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(HOME);
  await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(238, 241, 236)');
  const read = (theme: string) =>
    page.evaluate((value) => {
      const part = document.createElement('div');
      part.setAttribute('data-theme', value);
      document.querySelector('main')?.append(part);
      return getComputedStyle(part).getPropertyValue('--ls-color-paper').trim();
    }, theme);
  expect(await read('vault')).toBe('#091412');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(9, 20, 18)');
  expect(await read('sheet')).toBe('#eef1ec');
});

for (const width of [320, 375, 768, 1280]) {
  test(`the header fits at ${String(width)} px and its controls are 44 px high`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(HOME);
    await expect(page.locator('.theme-switch')).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    // The lessons link is in the footer at every width, and in the header from 640 px (LSN-1).
    await expect(page.locator('.footer-links').getByText('Lessons', { exact: true })).toBeVisible();
    const phone = width < 640;
    await expect(page.locator('.site-nav')).toBeVisible({ visible: !phone });
    await expect(page.locator('.brand-name')).toBeVisible({ visible: width >= 360 });
    if (phone) {
      const header = await page.locator('.site-header').boundingBox();
      expect(header?.height ?? 0, 'one row').toBeLessThanOrEqual(65);
    }
    for (const part of ['.brand', ...(phone ? [] : ['.site-nav a']), '.theme-option']) {
      const box = await page.locator(part).first().boundingBox();
      expect(box?.height ?? 0, part).toBeGreaterThanOrEqual(44);
      expect((box?.x ?? 0) + (box?.width ?? 0), part).toBeLessThanOrEqual(width);
    }
  });
}

test('at 320 px the home link is the mark alone and still 44 by 44 px (A11Y-27)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/en/');
  const box = await page.locator('.brand').boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);
});
