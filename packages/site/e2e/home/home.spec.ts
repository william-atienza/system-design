// Browser test of the home page (P1-140), written against the Playwright runner of P0-43
// (`pnpm e2e`). The hero plays the sample flow, autoplays only without reduced motion, always
// has a pause control, and the static sequence shows when motion is reduced.
import { expect, test } from '@playwright/test';

const HOME = '/en/';

test.describe('motion allowed', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('the hero autoplays and the pause control works from the keyboard', async ({ page }) => {
    await page.goto(HOME);
    const mount = page.locator('[data-hero] [data-player-mount]');
    await expect(mount).toHaveAttribute('data-state', 'ready');
    const toggle = page.locator('[data-hero] sd-player button', { hasText: /^(Pause|Play)$/ });
    await expect(toggle).toHaveText('Pause');
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(toggle).toHaveText('Play');
    await expect(toggle).toBeFocused();
    await expect(page.locator('.flow-static')).toBeHidden();
  });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the hero never autoplays and the static sequence shows', async ({ page }) => {
    await page.goto(HOME);
    await expect(page.locator('[data-hero] [data-player-mount]')).toHaveAttribute(
      'data-state',
      'ready',
    );
    await page.waitForTimeout(2000);
    await expect(
      page.locator('[data-hero] sd-player button', { hasText: /^(Pause|Play)$/ }),
    ).toHaveText('Play');
    const steps = page.locator('.flow-step');
    await expect(steps).toHaveCount(4);
    await expect(page.locator('.flow-static')).toContainText('120.00 EUR');
    await expect(page.locator('.flow-static')).toContainText('reply is lost');
    await expect(page.locator('.flow-static')).toContainText('The app retries');
    await expect(page.locator('.flow-static')).toContainText('without a second charge');
  });
});

test('the caption shows in every mode', async ({ page }) => {
  await page.goto(HOME);
  await expect(page.locator('.sample-caption')).toContainText('charged once');
});

test('one primary action, and planned lessons have no link', async ({ page }) => {
  await page.goto(HOME);
  await expect(page.locator('.button-primary')).toHaveCount(1);
  await expect(page.locator('.button-primary')).toHaveText(/Open the sample lesson/);
  const planned = page.locator('[data-planned]');
  await expect(planned).toHaveCount(10);
  await expect(planned.locator('a')).toHaveCount(0);
});
