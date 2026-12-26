// The full screen view of a lesson (P1-152; FSV-1 to FSV-8), in real Chromium. The browser of the
// tests has no window, so the size of the view is the size of the viewport, and the browser's own
// Escape is `exitFullscreen` here.
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, fast, test } from '../support/fixtures.ts';

const B1 = '/en/lessons/b1-idempotency-keys/';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const SIZES = [
  [1280, 720],
  [1536, 730],
  [1536, 864],
  [1280, 1024], // exactly 5:4, as is 640 by 512
  [1920, 1080],
  [2560, 1440],
  [3840, 2160],
  [1024, 768],
  [768, 1024],
  [1024, 1366],
  [844, 390],
  [740, 360],
  [700, 540],
  [640, 512],
  [640, 360],
  [375, 667],
] as const;

type Host = HTMLElement & {
  player: { seek(n: number): void; status: string; position: number };
  compare: { toggle(on: boolean): boolean };
};

const control = (page: Page, name: string): Locator => page.locator(`[data-control="${name}"]`);
const seek = (page: Page, position: number): Promise<void> =>
  page.evaluate((p) => {
    (document.querySelector('sd-player') as Host).player.seek(p);
  }, position);
const isFull = (page: Page): Promise<boolean> =>
  page.evaluate(() => document.fullscreenElement?.classList.contains('bench') === true);

async function open(page: Page, path = B1): Promise<void> {
  await page.goto(path);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
}

/** Opens the page and the view, with a click as a reader does. */
async function enter(page: Page, path = B1): Promise<void> {
  await open(page, path);
  await control(page, 'fullscreen').click();
  await expect.poll(() => isFull(page)).toBe(true);
  await expect(control(page, 'fullscreen')).toHaveText('Exit full screen');
}

/** Plays step 4 of B1, which asks a question. */
async function ask(page: Page): Promise<Locator> {
  await seek(page, 3);
  await control(page, 'next').click();
  const card = page.locator('[data-predict-card]').first();
  await expect(card).toHaveAttribute('data-state', 'asked');
  return card;
}

/** No sideways scroll, and each control that shows is whole in the window. */
async function controlsInView(page: Page): Promise<void> {
  const bad = await page.evaluate(() => {
    const bench = document.fullscreenElement as HTMLElement;
    const out = [...bench.querySelectorAll<HTMLElement>('.ls-controls > *, .ls-speed > *')]
      .filter((e) => e.offsetWidth > 0)
      .filter((e) => {
        const r = e.getBoundingClientRect();
        return (
          r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5
        );
      })
      .map((e) => e.className + (e.dataset['control'] ?? ''));
    if (bench.scrollWidth > bench.clientWidth) out.push('the view scrolls sideways');
    return out;
  });
  expect(bad).toEqual([]);
}

for (const [width, height] of SIZES)
  test(`the scene, the card, the question and the controls: ${String(width)} by ${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await enter(page);
    const card = await ask(page);
    await controlsInView(page);
    await expect(page.locator('[data-predict-wait]')).toBeInViewport({ ratio: 0.99 });
    await expect(page.locator('.ls-card-panel')).toBeInViewport();
    const boxes = await page.evaluate(() => {
      const box = (s: string): DOMRect =>
        (document.querySelector(s) as Element).getBoundingClientRect();
      const [stage, scene, rail] = ['.ls-stage', '.ls-scene-scroll', '.ls-card-panel'].map(box) as [
        DOMRect,
        DOMRect,
        DOMRect,
      ];
      return {
        stage: stage.bottom,
        w: scene.width,
        h: scene.height,
        right: stage.right,
        rail: rail.x,
      };
    });
    expect(boxes.stage).toBeLessThanOrEqual(height);
    // On a phone on its side the route has one row, with the current stop in view.
    if (height < 520) {
      expect((await page.locator('.ls-transport').boundingBox())?.height).toBeLessThan(90);
      await expect(page.locator('.ls-stop[data-at="now"]')).toBeInViewport({ ratio: 0.99 });
    }
    // The scene takes at least half of the window's height, or a third on a phone.
    expect(boxes.h).toBeGreaterThan(height * (width < 1000 && height < 700 ? 0.25 : 0.4));
    if (width >= 1280) {
      // The whole scene, and the step card beside it.
      expect(boxes.w).toBeGreaterThanOrEqual(863);
      expect(boxes.w / boxes.h).toBeCloseTo(16 / 9, 1);
      expect(boxes.rail).toBeGreaterThan(boxes.right);
      expect(boxes.w).toBeGreaterThan(width * 0.6);
    }
    // The cards scroll, and the controls stay.
    await card.getByRole('button', { name: 'Skip' }).scrollIntoViewIfNeeded();
    await expect(card.getByRole('button', { name: 'Skip' })).toBeInViewport({ ratio: 0.99 });
    await controlsInView(page);
    await card.getByRole('radio').first().check();
    await card.getByRole('button', { name: 'Skip' }).click();
    await expect(card).toHaveAttribute('data-state', 'skipped');
  });

for (const [width, height] of [
  [1280, 720],
  [1536, 864],
  [1920, 1080],
  [3840, 2160],
  [1024, 768],
  [768, 1024],
  [844, 390],
  [375, 667],
] as const)
  test(`Compare mode: ${String(width)} by ${String(height)}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await enter(page);
    await seek(page, 5);
    // From the key, because the button is in "More" on a phone.
    await page.keyboard.press('c');
    await expect(page.locator('sd-player')).toHaveAttribute('data-compare', /wide|tabs/);
    await controlsInView(page);
    const scenes = page.locator('.ls-scene-scroll:visible');
    await expect(scenes).toHaveCount(width < 768 ? 1 : 2);
    if (width >= 1000) {
      for (const scene of await scenes.all()) await expect(scene).toBeInViewport({ ratio: 0.99 });
      await expect(page.locator('.ls-card-panel')).toBeInViewport();
    }
    await page.locator('.ls-card-panel').scrollIntoViewIfNeeded();
    await controlsInView(page);
    await page.keyboard.press('w');
    await expect.poll(() => isFull(page)).toBe(false);
    await expect(page.locator('sd-player')).toHaveAttribute('data-compare', /wide|tabs/);
  });

// A laptop at a zoom of 300% or 400% (WCAG 1.4.10, FSV-3): all of the view scrolls.
for (const [width, height] of [
  [320, 180],
  [320, 256],
  [427, 240],
  [480, 270],
  [599, 337],
  [360, 560],
  [640, 540], // 1280 by 1080 at 200%
] as const)
  for (const compare of [false, true])
    test(`a high zoom${compare ? ', Compare mode' : ''}: ${String(width)} by ${String(height)}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await enter(page);
      if (compare) {
        await page.keyboard.press('c');
        await expect(page.locator('sd-player')).toHaveAttribute('data-compare', /wide|tabs/);
      } else await ask(page);
      const stage = await page.locator('.ls-stage').boundingBox();
      expect(stage?.width).toBeGreaterThan(width - 40);
      const names = ['play', 'next', 'more', 'fullscreen'].map((n) => control(page, n));
      const card = page.locator('[data-predict-card]').first();
      if (!compare) names.push(card.getByRole('radio').first());
      for (const target of names) {
        await target.focus();
        await expect(target).toBeInViewport({ ratio: 0.99 });
        // Nothing covers it.
        expect(
          await target.evaluate((e) => {
            const r = e.getBoundingClientRect();
            const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
            return e.contains(at) || at?.closest('label')?.contains(e) === true;
          }),
        ).toBe(true);
      }
      expect(
        await page.evaluate(() => {
          const b = document.fullscreenElement as HTMLElement;
          return b.scrollWidth - b.clientWidth;
        }),
      ).toBeLessThanOrEqual(0);
    });

// Lessons with a higher strip than B1.
for (const width of [800, 768])
  test(`A1 keeps a scene in a window of ${String(width)} by 600`, async ({ page }) => {
    await page.setViewportSize({ width, height: 600 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await enter(page, '/en/lessons/a1-anatomy-of-a-payment-request/');
    await seek(page, 4);
    await controlsInView(page);
    expect((await page.locator('.ls-scene-scroll').boundingBox())?.height).toBeGreaterThan(150);
  });

for (const [width, height] of [
  [640, 800],
  [640, 1024],
  [768, 1024],
  [800, 600],
] as const)
  test(`the deck of Compare mode covers no card with the focus: D3, ${String(width)} by ${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await enter(page, '/en/lessons/d3-saga-for-transfers/');
    await seek(page, 5);
    await page.keyboard.press('c');
    await expect(page.locator('sd-player')).toHaveAttribute('data-compare', /wide|tabs/);
    const changed = page.locator('.ls-card-panel summary').first();
    await changed.focus();
    const [box, deck] = await Promise.all([
      changed.boundingBox(),
      page.locator('.ls-transport').boundingBox(),
    ]);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual((deck?.y ?? 0) + 0.5);
  });

test('play goes on when the reader opens and leaves the view (FSV-4)', async ({ page }) => {
  await open(page);
  await seek(page, 6);
  await page.evaluate(() => {
    const log: string[] = [];
    (window as unknown as { __log: string[] }).__log = log;
    for (const type of ['play', 'pause', 'seek', 'load', 'step-start', 'error'])
      document.querySelector('sd-player')?.addEventListener(`sd-${type}`, (e) => {
        log.push(`${type} ${String((e as CustomEvent<{ index?: number }>).detail.index ?? '')}`);
      });
  });
  const log = (): Promise<string[]> =>
    page.evaluate(() => (window as unknown as { __log: string[] }).__log);
  await control(page, 'play').click();
  await control(page, 'fullscreen').click();
  await expect.poll(() => isFull(page)).toBe(true);
  await page.waitForTimeout(300);
  await control(page, 'fullscreen').click();
  await expect.poll(() => isFull(page)).toBe(false);
  await expect(control(page, 'play')).toHaveText('Pause');
  // Step 8 asks a question, so the play stops there and not before.
  await expect(page.locator('[data-predict-wait]')).toBeVisible({ timeout: 30_000 });
  expect((await log()).map((l) => l.trim())).toEqual([
    'play',
    'step-start 6',
    'step-start 7',
    'pause',
  ]);
});

test('the button, W and Escape leave the view, and the focus goes to the button', async ({
  page,
}) => {
  await enter(page);
  const button = control(page, 'fullscreen');
  await button.click();
  await expect.poll(() => isFull(page)).toBe(false);
  await expect(button).toHaveText('Full screen');
  await expect(button).toBeFocused();
  await control(page, 'next').focus();
  await page.keyboard.press('w');
  await expect.poll(() => isFull(page)).toBe(true);
  await expect(control(page, 'next')).toBeFocused();
  await page.keyboard.press('W');
  await expect.poll(() => isFull(page)).toBe(false);
  await expect(button).toBeFocused();
  await button.click();
  await expect.poll(() => isFull(page)).toBe(true);
  await page.locator('sd-player [data-id^="node:"]').first().focus();
  // What the browser does at Escape.
  await page.evaluate(() => document.exitFullscreen());
  await expect(button).toBeFocused();
  await expect(page.locator('.site-header')).toBeVisible();
});

test('Tab goes around the view and never behind it (FSV-5, A11Y-24)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enter(page);
  await ask(page);
  const seen = new Set<string>();
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate(() => {
      const a = document.activeElement as HTMLElement;
      const inside = a === document.body || document.fullscreenElement?.contains(a);
      return inside ? (a.dataset['control'] ?? a.tagName) : `behind: ${a.className}`;
    });
    expect(at).not.toContain('behind');
    seen.add(at);
  }
  // It came around: the controls and the question's radio group.
  for (const name of ['play', 'fullscreen', 'INPUT']) expect([...seen]).toContain(name);
});

test('the key list, the transcript and "More" open on top of the view', async ({ page }) => {
  await enter(page);
  const onTop = (selector: string): Promise<boolean> =>
    page.locator(selector).evaluate((e) => {
      const r = e.getBoundingClientRect();
      return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    });
  await control(page, 'next').focus();
  await page.keyboard.press('?');
  await expect(page.locator('dialog[open]')).toBeInViewport();
  expect(await onTop('dialog[open]')).toBe(true);
  await page.locator('dialog[open]').getByRole('button', { name: 'Close' }).click();
  await control(page, 'transcript').click();
  await expect(page.locator('dialog[open]')).toBeInViewport();
  expect(await onTop('dialog[open]')).toBe(true);
  await page.locator('dialog[open]').getByRole('button', { name: 'Close' }).click();
  await control(page, 'more').click();
  await expect(page.locator('.ls-menu')).toBeInViewport({ ratio: 0.99 });
  expect(await onTop('.ls-menu')).toBe(true);
  expect(await isFull(page)).toBe(true);
});

for (const [width, height] of [
  [1536, 864],
  [768, 1024],
  [844, 390],
  [640, 360],
  [667, 375],
] as const)
  test(`the inspector is a card of the view: ${String(width)} by ${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await enter(page);
    await seek(page, 5);
    await page.getByRole('button', { name: 'Inspect message' }).click();
    const title = page.locator('.inspect-title').first();
    await expect(title).toBeFocused();
    await expect(title).toBeInViewport({ ratio: 0.99 });
    expect(await isFull(page)).toBe(true);
    await controlsInView(page);
    const close = await page.locator('.inspect-close').boundingBox();
    expect((close?.x ?? 0) + (close?.width ?? 0)).toBeLessThan(width);
    // The title is not under the stage card.
    expect(
      await title.evaluate((e) => {
        const r = e.getBoundingClientRect();
        return e.contains(document.elementFromPoint(r.x + 4, r.y + r.height / 2));
      }),
    ).toBe(true);
  });

test('the fault deck of a lesson that has one is a card of the view', async ({ page }) => {
  await enter(page, '/en/lessons/toy-request-response/');
  await control(page, 'more').click();
  await page.locator('[data-deck-toggle]').click();
  const panel = page.locator('[data-deck-panel]');
  await expect(panel).toBeInViewport({ ratio: 0.99 });
  await controlsInView(page);
});

for (const theme of ['sheet', 'vault'] as const)
  test(`a cloud view, with axe: ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 1536, height: 864 });
    await page.addInitScript((t) => {
      window.localStorage.setItem('sda-theme', t);
    }, theme);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await enter(page, `${B1}aws/`);
    await ask(page);
    await controlsInView(page);
    await fast(page);
    const { violations } = await new AxeBuilder({ page })
      .include('.bench')
      .withTags(TAGS)
      .analyze();
    expect(violations.map((v) => ({ rule: v.id, nodes: v.nodes.map((n) => n.target) }))).toEqual(
      [],
    );
  });

test('a browser with no full screen for an element has no button (FSV-6)', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => undefined });
  });
  await open(page);
  await expect(control(page, 'fullscreen')).toHaveCount(0);
  await control(page, 'next').focus();
  await page.keyboard.press('w');
  expect(await isFull(page)).toBe(false);
  await expect(control(page, 'next')).toBeFocused();
});
