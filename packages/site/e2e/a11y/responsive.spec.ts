// Pages outside compare mode fit phones, tablets, laptops and large monitors (P1-258; RSP-1 to
// RSP-3, RSP-10, RSP-11, LSN-2): the home page and each lesson, in ten windows. Nothing goes past
// the side of the window, and no box but the scene and a phone's route scrolls sideways. From 1280
// by 800 px the strip, the scene, the deck and the step card are in the first view. In a lower
// window, as the bars of a browser leave it, they are in one view when the header is scrolled away.
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';
import { builtPages } from '../support/pages.ts';

const DIST = process.env['E2E_DIST'] ?? 'packages/site/dist';
const PAGES = builtPages(join(import.meta.dirname, '../../../..', DIST)).filter((url) =>
  /^\/en\/(lessons\/([^/]+|a[12]-[^/]+\/aws|b3-[^/]+\/azure)\/)?$/.test(url),
);
const WINDOWS = [
  [360, 660],
  [360, 800],
  [768, 1024],
  [1024, 768],
  [1280, 680],
  [1536, 730],
  [1280, 800],
  [1536, 864],
  [1920, 1080],
  [2560, 1440],
] as const;

/** What goes past the side of the window, and the boxes that scroll sideways. */
const sideways = (page: Page): Promise<{ past: string[]; scrolls: string[]; page: number }> =>
  page.evaluate(() => {
    const root = document.documentElement;
    const seen = [...document.querySelectorAll('body *')].filter(
      (e) =>
        e.checkVisibility() &&
        // A viewport cuts what it holds: the scene, the hero, and the route of a phone.
        !e.closest('svg, .visually-hidden') &&
        !e.parentElement?.closest('.ls-scene-scroll, .hero-view, .ls-route'),
    );
    const name = (e: Element): string => `${e.tagName.toLowerCase()}.${e.className}`;
    return {
      past: seen
        .filter((e) => {
          const box = e.getBoundingClientRect();
          return box.width > 1 && (box.right > root.clientWidth + 1 || box.left < -1);
        })
        .map(name),
      scrolls: seen
        .filter(
          (e) =>
            ['auto', 'scroll'].includes(getComputedStyle(e).overflowX) &&
            e.scrollWidth > e.clientWidth + 1,
        )
        .map(name),
      page: root.scrollWidth - root.clientWidth,
    };
  });

test('the home page and the lessons are in the build', () => {
  expect(PAGES.length).toBeGreaterThan(10);
});

for (const url of PAGES) {
  test(`${url} fits ten windows`, async ({ page }) => {
    const lesson = url !== '/en/';
    await page.goto(url);
    if (lesson)
      await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
    const camera = (await page.locator('.ls-scene-scroll[data-camera]').count()) > 0;
    for (const [width, height] of WINDOWS) {
      const at = `${String(width)} by ${String(height)}`;
      await page.setViewportSize({ width, height });
      await page.evaluate(
        () =>
          new Promise((done) => {
            requestAnimationFrame(() => requestAnimationFrame(done));
          }),
      );
      const found = await sideways(page);
      expect(found.page, `${at}: the page scrolls sideways`).toBe(0);
      expect(found.past, `${at}: past the side`).toEqual([]);
      // The route of a phone scrolls inside itself (LSN-5). A scene with no camera scrolls when it
      // is cropped (RSP-5): only the sample lesson has one.
      const mayScroll = /ls-scene-scroll|ls-route/;
      expect(
        found.scrolls
          .filter((n) => !(width < 640 && mayScroll.test(n)))
          .filter((n) => camera || !/ls-scene-scroll/.test(n)),
        `${at}: a box scrolls sideways`,
      ).toEqual([]);

      if (lesson && width >= 640) {
        const route = await page.evaluate(() => ({
          small: [...document.querySelectorAll('.ls-stop')].filter((e) => {
            const box = e.getBoundingClientRect();
            return box.width < 24 || box.height < 24;
          }).length,
          cut: [...document.querySelectorAll('.ls-route-name')]
            .filter((e) => e.scrollWidth > e.clientWidth || e.clientHeight < 16)
            .map((e) => e.textContent),
        }));
        expect(route, `${at}: a stop is 24 px, a part shows its name`).toEqual({
          small: 0,
          cut: [],
        });
      }

      if (width < 1280 && (!lesson || !camera)) continue;
      // The height that the scene and its controls take. For less than 800 px, the header is away.
      const [top, bottom] = lesson
        ? ['.ls-inv-bar', '.ls-transport']
        : ['.hero-stage', '.hero-bar'];
      const block = await page.evaluate(
        ([a, b]) =>
          (document.querySelector(b) as Element).getBoundingClientRect().bottom -
          (document.querySelector(a) as Element).getBoundingClientRect().top,
        [top, bottom] as const,
      );
      expect(block, `${at}: the scene and its controls are in one view`).toBeLessThanOrEqual(
        height,
      );
      if (width < 1280) continue;
      if (!lesson) {
        const bar = await page
          .locator('.hero-bar')
          .evaluate((e) => e.getBoundingClientRect().bottom);
        if (height >= 730)
          expect(bar, `${at}: the hero and its bar are in the first view`).toBeLessThanOrEqual(
            height,
          );
        continue;
      }
      const view = await page.evaluate(() => {
        const box = (s: string): DOMRect =>
          (document.querySelector(s) as Element).getBoundingClientRect();
        return {
          strip: box('.ls-inv-bar').top,
          deck: box('.ls-transport').bottom,
          card: box('.ls-card-panel').bottom,
          scene: box('.ls-scene-scroll').width,
          rail: box('.ls-card-panel').width,
          shell: box('.lesson').width,
        };
      });
      expect(view.strip, at).toBeGreaterThan(0);
      // The part of the header and the head that scrolls away: at most their own height.
      const away = height < 768 ? view.strip : 0;
      expect(view.deck - away, `${at}: the deck is in the view`).toBeLessThanOrEqual(height);
      expect(view.card, `${at}: the step card is in the first view`).toBeLessThanOrEqual(height);
      expect(view.scene, `${at}: the scene is whole`).toBeGreaterThanOrEqual(864);
      expect(view.rail, at).toBeGreaterThanOrEqual(320);
      expect(view.rail, at).toBeLessThanOrEqual(481);
      // The bench takes the window: at least nine tenths of it, up to 2560 px.
      expect(view.shell, `${at}: the shell grows`).toBeGreaterThan(width * 0.9);
    }
  });
}

for (const [url, step] of [
  ['/en/lessons/a2-timeouts-retries-unknown-outcome/', 5],
  ['/en/lessons/b1-idempotency-keys/', 5],
  ['/en/lessons/toy-request-response/', 3],
] as const)
  test(`${url} at 768 px: the failure step shows the whole ledger (RSP-3)`, async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(url);
    await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
    await page.evaluate((to) => {
      (document.querySelector('sd-player') as unknown as { seek(p: number): void }).seek(to);
    }, step);
    const cut = () =>
      page.evaluate(() => {
        const view = document.querySelector('.ls-scene-scroll')?.getBoundingClientRect();
        const ledger = [...document.querySelectorAll('.ls-scene .ls-node')]
          .find((n) => n.querySelector('.ls-taccount__rule'))
          ?.querySelector('.ls-node__box')
          ?.getBoundingClientRect();
        return view && ledger
          ? Math.max(0, ledger.bottom - view.bottom, ledger.right - view.right)
          : NaN;
      });
    await expect.poll(cut).toBe(0);
  });
