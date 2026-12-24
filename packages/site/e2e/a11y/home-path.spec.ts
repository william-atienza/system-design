// Browser test of the lesson path on the home page (P1-253; HOME-8, HOME-14): the cards on one drawn
// line, in groups. Nothing here counts the published lessons: the expected values come from the page's
// own cards, so a new lesson needs no change to this file.
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';

const HOME = '/en/';

/** The line as pieces, top to bottom, with the group names and the cards. */
const measure = (page: Page) =>
  page.evaluate(() => {
    const box = (el: Element) => {
      const { left, right, top, bottom } = el.getBoundingClientRect();
      return { left, right, top, bottom, x: (left + right) / 2, y: (top + bottom) / 2 };
    };
    const shown = (el: Element) => getComputedStyle(el).display !== 'none';
    const all = (selector: string) =>
      [...document.querySelectorAll(selector)].filter(shown).map(box);
    return {
      lines: all('.path-line').sort((a, b) => a.top - b.top),
      stops: all('.path-stop'),
      cards: all('.lesson-card'),
      names: all('.path-name'),
      path: all('.path')[0],
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });

test.describe('at rest', () => {
  test.use({ reducedMotion: 'reduce' });

  for (const width of [1280, 1000, 999, 768, 640, 639, 375, 320]) {
    test(`at ${String(width)} px the line is whole, and each card is on it`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(HOME);
      const { lines, stops, cards, names, path, overflow } = await measure(page);
      expect(overflow).toBeLessThanOrEqual(0);
      const x = lines[0]?.x ?? 0;
      let end = lines[0]?.top ?? 0;
      for (const line of lines) {
        expect(Math.abs(line.x - x), 'one straight line').toBeLessThan(1);
        expect(line.top - end, 'no gap in the line').toBeLessThan(1);
        end = Math.max(end, line.bottom);
      }
      expect(Math.abs(end - (path?.bottom ?? 0)), 'it goes to its end stop').toBeLessThan(1);
      for (const stop of stops) expect(Math.abs(stop.x - x)).toBeLessThan(1);
      for (const name of names) expect(name.left < x && name.right > x).toBe(true);
      for (const card of cards) {
        const across = card.left < x && card.right > x;
        const joined = stops.some((stop) => stop.y > card.top && stop.y < card.bottom);
        expect(across || joined).toBe(true);
      }
      // No card covers another card or a group name.
      const boxes = [...cards, ...names];
      boxes.forEach((a, i) => {
        for (const b of boxes.slice(i + 1))
          expect(a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom).toBe(
            false,
          );
      });
    });
  }

  test('the groups are in curriculum order, and one card says where to start', async ({ page }) => {
    await page.goto(HOME);
    const ids = await page
      .locator('.path [data-lesson]')
      .evaluateAll((cards) => cards.map((card) => card.getAttribute('data-lesson') ?? ''));
    expect(ids.length).toBeGreaterThan(0);
    expect(ids).toEqual([...ids].sort());
    const letters = await page.locator('.path-letter').allTextContents();
    expect(letters).toEqual([...new Set(ids.map((id) => id.charAt(0).toUpperCase()))]);
    await expect(page.getByText('Start here')).toHaveCount(1);
    await expect(page.locator('.path [data-lesson]').first()).toContainText('Start here');
  });

  test('the Tab key goes along the line, from card to card', async ({ page }) => {
    await page.goto(HOME);
    const links = page.locator('.path .lesson-card a');
    await links.first().focus();
    for (let i = 1; i < (await links.count()); i += 1) {
      await page.keyboard.press('Tab');
      await expect(links.nth(i)).toBeFocused();
    }
  });

  test('nothing on the path moves', async ({ page }) => {
    await page.goto(HOME);
    await page.locator('.path-item').last().scrollIntoViewIfNeeded();
    await page.locator('.path-item').last().hover();
    await expect(page.locator('.path-stop').last()).toHaveCSS('transform', 'none');
    expect(
      await page.evaluate(
        () =>
          document.getAnimations().filter((a) => {
            const target = (a.effect as KeyframeEffect | null)?.target;
            return target?.closest('.path') != null;
          }).length,
      ),
    ).toBe(0);
  });

  test('in forced colours the line and the stops stay', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
    await page.goto(HOME);
    const [line, paper] = await page.evaluate(() => [
      getComputedStyle(document.querySelector('.path-line') as Element, '::after').backgroundColor,
      getComputedStyle(document.body).backgroundColor,
    ]);
    expect(line).not.toBe(paper);
  });
});

test.describe('motion allowed', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('the line draws one time, when it comes into view', async ({ page }) => {
    await page.goto(HOME);
    // The last card with a segment of the line: a card at the right has none (two columns).
    const item = page.locator('.path-item:not([data-side="right"])').last();
    const card = item.locator('.lesson-card');
    const scale = () =>
      item
        .locator('.path-line')
        .evaluate((line) => getComputedStyle(line, '::after').transform.split(/[(,]/)[4]?.trim());
    await expect(card).toHaveAttribute('data-reveal', 'wait');
    expect(await scale()).toBe('0');
    // Every run of the drawing from here on. The event of a pseudo-element comes to its element.
    await item.evaluate((last) => {
      document.documentElement.dataset['drawn'] = '0';
      last.addEventListener('animationstart', (e) => {
        if ((e as AnimationEvent).animationName !== 'path-draw') return;
        const { dataset } = document.documentElement;
        dataset['drawn'] = String(Number(dataset['drawn']) + 1);
      });
    });
    await item.scrollIntoViewIfNeeded();
    await expect(card).toHaveAttribute('data-reveal', 'in');
    await expect.poll(scale).toBeUndefined();
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    await item.scrollIntoViewIfNeeded();
    await expect(card).toBeInViewport();
    await expect(page.locator('html')).toHaveAttribute('data-drawn', '1');
  });
});

test('with script off the whole line is shown', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL: baseURL ?? '' });
  const page = await context.newPage();
  await page.goto(HOME);
  await expect(page.locator('.lesson-card').last()).toHaveCSS('opacity', '1');
  await expect(page.locator('[data-reveal="wait"]')).toHaveCount(0);
  await context.close();
});
