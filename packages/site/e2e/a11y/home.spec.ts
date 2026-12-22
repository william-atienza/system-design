// Browser test of the home page (P1-140), run by the Playwright runner of P0-43 (`pnpm e2e`). The hero plays the sample flow, autoplays only without reduced motion, always
// has a pause control, and the static sequence shows when motion is reduced.
import { expect, test } from '../support/fixtures.ts';

const HOME = '/en/';

test.describe('motion allowed', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('the hero autoplays and the pause control works from the keyboard', async ({ page }) => {
    await page.goto(HOME);
    const mount = page.locator('[data-hero] [data-player-mount]');
    await expect(mount).toHaveAttribute('data-state', 'ready');
    // The flow starts once the whole transport bar is in view, so the Pause control is reachable.
    await page.locator('[data-hero] .ls-transport').scrollIntoViewIfNeeded();
    const toggle = page.locator('[data-hero] sd-player button', { hasText: /^(Pause|Play)$/ });
    await expect(toggle).toHaveText('Pause');
    // Autoplay is not a learner's action: the live regions stay silent until one.
    const live = page.locator('[data-hero] sd-player [aria-live]');
    await expect(live.first()).toHaveAttribute('aria-live', 'off');
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(toggle).toHaveText('Play');
    await expect(toggle).toBeFocused();
    await expect(live.first()).toHaveAttribute('aria-live', 'polite');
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
  // A1, A2, B1 and B2 are built (P1-18), so six of the ten R1 rows are still planned.
  await expect(planned).toHaveCount(6);
  await expect(planned.locator('a')).toHaveCount(0);
  await expect(page.locator('[data-lesson="b1"][data-planned]')).toHaveCount(0);
  await expect(page.locator('[data-lesson="a1"][data-planned]')).toHaveCount(0);
  await expect(page.locator('[data-lesson="a2"][data-planned]')).toHaveCount(0);
  await expect(page.locator('[data-lesson="b2"][data-planned]')).toHaveCount(0);
});

test('the A1 row links to the lesson and carries its unreviewed badge', async ({ page }) => {
  await page.goto(HOME);
  const card = page.locator('.lesson-grid [data-lesson="a1"]');
  await expect(card).toHaveCount(1);
  await expect(card.getByRole('link', { name: 'Anatomy of a payment request' })).toHaveAttribute(
    'href',
    '/en/lessons/a1-anatomy-of-a-payment-request/',
  );
  await expect(card.locator('.badge[data-status="unreviewed"]')).toContainText('Unreviewed');
  await expect(card).not.toContainText('Planned');
});

test('the B1 row links to the lesson and carries its unreviewed badge', async ({ page }) => {
  await page.goto(HOME);
  const card = page.locator('.lesson-grid [data-lesson="b1"]');
  await expect(card).toHaveCount(1);
  await expect(card.getByRole('link', { name: 'Idempotency keys' })).toHaveAttribute(
    'href',
    '/en/lessons/b1-idempotency-keys/',
  );
  await expect(card.locator('.badge[data-status="unreviewed"]')).toContainText('Unreviewed');
  await expect(card).not.toContainText('Planned');
});

test('the B2 row links to the lesson and carries its unreviewed badge', async ({ page }) => {
  await page.goto(HOME);
  const card = page.locator('.lesson-grid [data-lesson="b2"]');
  await expect(card).toHaveCount(1);
  await expect(
    card.getByRole('link', { name: 'Money types and the double-entry ledger' }),
  ).toHaveAttribute('href', '/en/lessons/b2-money-types-double-entry-ledger/');
  await expect(card.locator('.badge[data-status="unreviewed"]')).toContainText('Unreviewed');
  await expect(card).not.toContainText('Planned');
});

test('the A2 row links to the lesson and carries its unreviewed badge', async ({ page }) => {
  await page.goto(HOME);
  const card = page.locator('.lesson-grid [data-lesson="a2"]');
  await expect(card).toHaveCount(1);
  await expect(
    card.getByRole('link', { name: 'Timeouts, retries and the unknown outcome' }),
  ).toHaveAttribute('href', '/en/lessons/a2-timeouts-retries-unknown-outcome/');
  await expect(card.locator('.badge[data-status="unreviewed"]')).toContainText('Unreviewed');
  await expect(card).not.toContainText('Planned');
});
