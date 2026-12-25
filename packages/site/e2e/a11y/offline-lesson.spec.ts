// The pane and predict assets are not precached (P0-84, #275). The worker stores them on first use,
// so a lesson visited under the worker still opens offline with both.
import { expect, test } from '../support/fixtures.ts';

const LESSON = '/en/lessons/a1-anatomy-of-a-payment-request/';
const LAZY = /\/_astro\/(app-pane|AppScript|predict)\./i;

test.use({ serviceWorkers: 'allow' });

test('a visited lesson reloads offline with its app pane and predict card', async ({
  page,
  context,
}) => {
  await page.goto(LESSON);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // now controlled
  await expect(page.locator('[data-app-pane]')).toBeVisible();
  const cached = (prefix: string): Promise<string[]> =>
    page.evaluate(async (start) => {
      const names = (await caches.keys()).filter((n) => n.startsWith(start));
      const keys = await Promise.all(names.map(async (n) => (await caches.open(n)).keys()));
      return keys.flat().map((r) => r.url);
    }, prefix);
  expect((await cached('sda-shell-')).filter((u) => LAZY.test(u))).toEqual([]);
  await expect
    .poll(async () => (await cached('sda-runtime-')).filter((u) => LAZY.test(u)).length)
    .toBe(4);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('status').filter({ hasText: 'You are offline' })).toBeVisible();
  await expect(page.locator('[data-app-pane]')).toBeVisible();
  await expect(page.locator('[data-predict-text]').first()).toBeHidden();
});

test('a visited cloud page reloads offline with the icons of its services', async ({
  page,
  context,
}) => {
  await page.goto(`${LESSON}aws/`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // now controlled
  const icons = page.locator('#ls-sprite image');
  await expect(icons).toHaveCount(2);
  const drawn = (): Promise<boolean[]> =>
    icons.evaluateAll((all) =>
      Promise.all(
        all.map(async (el) => {
          const image = new Image();
          image.src = el.getAttribute('href') ?? '';
          return image.decode().then(
            () => true,
            () => false,
          );
        }),
      ),
    );
  // The scene itself loads the icons, and the worker stores them. The test loads nothing online.
  const stored = (): Promise<boolean[]> =>
    icons.evaluateAll((all) =>
      Promise.all(
        all.map(async (el) => (await caches.match(el.getAttribute('href') ?? '')) !== undefined),
      ),
    );
  await expect.poll(stored).toEqual([true, true]);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('status').filter({ hasText: 'You are offline' })).toBeVisible();
  expect(await drawn()).toEqual([true, true]);
});
