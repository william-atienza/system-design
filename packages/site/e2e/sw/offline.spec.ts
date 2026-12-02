// Browser tests of the service worker (P0-33). The Playwright runner and the two-build test server
// arrive with P0-43 (`pnpm e2e`); these specs are written against its API. The worker logic is
// covered today by test/sw/ in a fake scope.
//
// The test server serves build A from `A_URL`, can switch to build B, and can serve a version.json
// with the kill value (`SDA_SW_KILL=1` at build time).
import { expect, test } from '@playwright/test';

const LESSON = '/en/lessons/toy-request-response/';

test('a visited lesson reloads offline from the cache and the indicator shows', async ({
  page,
  context,
}) => {
  await page.goto(LESSON);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // now controlled
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'You are offline' })).toBeVisible();
});

test('an update prompts, and confirming moves every asset to the new build', async ({ page }) => {
  await page.goto(LESSON);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.request.post('/__test/deploy-b');
  await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.update()));
  const prompt = page.locator('[data-update-prompt]');
  await expect(prompt).toBeVisible();
  await prompt.getByRole('button').click();
  await page.waitForLoadState('load');
  const names = await page.evaluate(() => caches.keys());
  expect(names.every((n) => n.endsWith('-B'))).toBe(true);
});

test('the kill switch unregisters the worker and empties the caches', async ({ page }) => {
  await page.goto(LESSON);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.request.post('/__test/kill');
  await page.goto(LESSON);
  await expect
    .poll(() =>
      page.evaluate(() => navigator.serviceWorker.getRegistrations().then((r) => r.length)),
    )
    .toBe(0);
  expect(await page.evaluate(() => caches.keys())).toEqual([]);
});
