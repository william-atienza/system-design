// Browser test of the toy lesson page (#146, P0-30 follow-up; #143, #144), run by the Playwright
// runner of P0-43 (`pnpm e2e`). The page reaches `data-state=ready` and plays; each part plays its
// own scenario, so the break step shows the naive design's second charge and the fix step one
// charge; crossing a part boundary keeps focus and says the change of design once; the page has
// no axe violation at 1280, 768 and 375 px across the boundary; a mount that cannot load hides the
// player and its controls and says so.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';

const LESSON = '/en/lessons/toy-request-response/';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** The player's state, read through the element's public API. */
async function state(page: Page): Promise<{ position: number; scenario: string | null }> {
  return page.evaluate(() => {
    const el = document.querySelector('sd-player') as unknown as {
      player: { position: number; scenario: string | null };
    };
    return { position: el.player.position, scenario: el.player.scenario };
  });
}

/** Journal legs drawn in the scene's ledger: each charge posts two. */
const legs = (page: Page) => page.locator('sd-player .ls-scene-scroll [data-id^="leg:"]');
const polite = (page: Page) => page.locator('sd-player [aria-live="polite"]');

async function open(page: Page): Promise<void> {
  await page.goto(LESSON);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
}

/** Press a transport control from the keyboard and wait until the player rests at `position`. */
async function press(page: Page, control: string, position: number): Promise<void> {
  const button = page.locator(`sd-player [data-control="${control}"]`);
  await button.focus();
  await page.keyboard.press('Enter');
  // The fix step plays the whole fixed run, so it takes a while at full motion.
  await expect.poll(async () => (await state(page)).position, { timeout: 30_000 }).toBe(position);
  await expect(button).toBeFocused();
}

test.describe('motion allowed', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('the toy page reaches data-state=ready and plays (#144)', async ({ page, external }) => {
    await open(page);
    await expect(page.locator('.player-fallback')).toHaveCount(0);
    await expect(page.locator('[data-player-error]')).toBeHidden();
    const toggle = page.locator('sd-player button', { hasText: /^(Pause|Play)$/ });
    await toggle.click();
    // The first step can hold a long run (the toy's stakes step), so allow it time to finish.
    await expect
      .poll(async () => (await state(page)).position, { timeout: 30_000 })
      .toBeGreaterThan(0);
    expect(external, 'the mount makes no request outside the site').toEqual([]);
  });

  test('the break step shows the second charge, the fix step one charge (#146)', async ({
    page,
  }) => {
    await open(page);
    // The stakes step plays the fix scenario (#146, #154); the naive step starts the naive run.
    expect(await state(page)).toEqual({ position: 0, scenario: 'fixed-reply-lost' });
    await press(page, 'next', 1);
    await press(page, 'next', 2);
    expect((await state(page)).scenario).toBe('naive-reply-lost');
    await expect(polite(page)).toHaveText(/^Now showing the naive design\. Step 2 of 9\./);
    await press(page, 'next', 3);
    // After the break step: the naive design charged twice.
    expect((await state(page)).scenario).toBe('naive-reply-lost');
    await expect(legs(page)).toHaveCount(4);
    // Next crosses into the fix part: focus stays on Next, the design change is said once.
    await press(page, 'next', 4);
    expect((await state(page)).scenario).toBe('fixed-reply-lost');
    await expect(legs(page)).toHaveCount(2);
    await expect(polite(page)).toHaveText(/^Now showing the fixed design\. Step 4 of 9\./);
    await press(page, 'next', 5);
    await expect(polite(page)).toHaveText(/^Step 5 of 9\./);
    await expect(legs(page)).toHaveCount(2);
  });
});

test('Back, the scrubber and the timeline cross a part boundary and keep focus', async ({
  page,
}) => {
  await open(page);
  await page.evaluate(() => {
    (document.querySelector('sd-player') as unknown as { seek(p: number): void }).seek(4);
  });
  // Back: from the fix step to the break step.
  await press(page, 'back', 3);
  expect((await state(page)).scenario).toBe('naive-reply-lost');
  await expect(polite(page)).toHaveText(/^Now showing the naive design\. Step 3 of 9\./);
  // The scrubber: one step right and back, focus stays on it.
  const scrubber = page.locator('sd-player input[type="range"]');
  await scrubber.focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await state(page)).scenario).toBe('fixed-reply-lost');
  await expect(scrubber).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => (await state(page)).scenario).toBe('naive-reply-lost');
  await expect(scrubber).toBeFocused();
  await expect(polite(page)).toHaveText(/^Now showing the naive design\. Step 3 of 9\./);
  // The timeline: Enter on a mark of the naive run keeps the naive design. A shortcut key from
  // the timeline then crosses to the fixed design: the track is redrawn with the fixed run's
  // marks, and focus moves to the matching stop of the new track, never to the page.
  const mark = page.locator('sd-player .ls-timeline [data-seq][tabindex="0"]');
  await mark.focus();
  await page.keyboard.press('End');
  await expect(page.locator('sd-player .ls-timeline [data-seq]').last()).toBeFocused();
  await page.keyboard.press('Enter');
  expect((await state(page)).scenario).toBe('naive-reply-lost');
  await page.locator('sd-player .ls-timeline [data-seq][tabindex="0"]').focus();
  await page.keyboard.press('5');
  await expect.poll(async () => (await state(page)).scenario).toBe('fixed-reply-lost');
  await expect(page.locator('sd-player .ls-timeline [data-seq][tabindex="0"]')).toBeFocused();
  await expect(polite(page)).toHaveText(/^Now showing the fixed design\. Step 5 of 9\./);
});

for (const width of [1280, 768, 375]) {
  for (const theme of ['sheet', 'vault'] as const) {
    for (const motion of ['no-preference', 'reduce'] as const) {
      test(`axe across the part boundary: ${String(width)} px ${theme} ${motion}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.addInitScript((t) => {
          window.localStorage.setItem('sda-theme', t);
        }, theme);
        await page.emulateMedia({ reducedMotion: motion });
        await open(page);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        for (const p of [3, 4]) {
          await page.evaluate((to) => {
            (document.querySelector('sd-player') as unknown as { seek(n: number): void }).seek(to);
          }, p);
          // The card crossfades on a step change: audit the settled page, not a fade.
          await page.waitForFunction(() =>
            document.getAnimations().every((a) => a.playState !== 'running'),
          );
          const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
          const report = results.violations.map((v) => ({
            rule: v.id,
            nodes: v.nodes.map((n) => n.target.join(' ')),
          }));
          expect(report, `axe violations at position ${String(p)}`).toEqual([]);
        }
      });
    }
  }
}

test('a mount that cannot load hides the player and its controls and says so (#143)', async ({
  page,
  baseURL,
}) => {
  const origin = new URL(baseURL ?? '').origin;
  await page.route(
    (u) => u.origin === origin && u.pathname === LESSON,
    async (route) => {
      const response = await route.fetch();
      // A trace that is not a trace: the player refuses it.
      const html = (await response.text()).replace(/data-trace="[^"]*"/, 'data-trace="{}"');
      await route.fulfill({ response, body: html });
    },
  );
  await page.goto(LESSON);
  const mount = page.locator('[data-player-mount]');
  await expect(mount).toHaveAttribute('data-state', 'failed');
  await expect(page.locator('[data-player-error]')).toBeVisible();
  await expect(page.locator('[data-player-error]')).toContainText('could not load');
  await expect(page.locator('sd-player')).toBeHidden();
  await expect(page.locator('sd-player button:visible')).toHaveCount(0);
  // The static steps still tell the story.
  await expect(page.locator('.lesson-steps .step').first()).toBeVisible();
});

// #153: the P0-07 sprite is on the page, so a scene icon and a card glyph draw, on the lesson page
// and in the home hero.
for (const url of [LESSON, '/en/']) {
  test(`scene icons draw from the sprite: ${url}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(url);
    await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
    await expect(page.locator('#ls-sprite symbol')).not.toHaveCount(0);
    const size = await page
      .locator('sd-player use[href^="#ls-actor-"]')
      .first()
      .evaluate((u) => {
        const box = (u as SVGGraphicsElement).getBBox();
        return box.width * box.height;
      });
    expect(size).toBeGreaterThan(0);
  });
}
