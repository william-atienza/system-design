// The transcript at each width (P1-105): no word is cut in the middle, nothing is wider than the
// dialog, and the events are a table with its headers for assistive technology. Below 768 px an
// event is 3 lines (a11y.css). A1 has rows with 2 buttons, and D7 has a card table of 3 columns.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';

const PAGES = ['/en/lessons/a1-anatomy-of-a-payment-request/', '/en/lessons/d7-data-formats/'];
const WIDTHS = [320, 375, 768, 1280];
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function open(page: Page, url: string, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(url);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
  await page.locator('sd-player [data-control="play"]').focus();
  await page.keyboard.press('t');
  await expect(page.locator('.ls-transcript')).toBeVisible();
}

/** Each run of letters and digits that is on 2 lines or more, and what is wider than the dialog. */
const problems = (page: Page): Promise<{ cut: string[]; wide: string[]; scroll: number }> =>
  page.locator('.ls-transcript').evaluate((dialog) => {
    const cut: string[] = [];
    const range = document.createRange();
    const walk = document.createTreeWalker(dialog, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const node = walk.currentNode as Text;
      if (node.parentElement?.closest('table') === null) continue;
      for (const word of node.data.matchAll(/[\p{L}\p{N}]+/gu)) {
        range.setStart(node, word.index);
        range.setEnd(node, word.index + word[0].length);
        const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
        if (lines.size > 1) cut.push(word[0]);
      }
    }
    const box = dialog.getBoundingClientRect();
    const wide = [...dialog.querySelectorAll('table, th, td, button')]
      .filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 1 && (r.right > box.right + 0.5 || r.left < box.left - 0.5);
      })
      .map((e) => `${e.tagName} ${e.textContent.slice(0, 20)}`);
    return { cut, wide, scroll: dialog.scrollWidth - dialog.clientWidth };
  });

for (const url of PAGES) {
  for (const width of WIDTHS) {
    test(`${url} at ${String(width)} px: the transcript cuts no word and has its headers`, async ({
      page,
    }) => {
      await open(page, url, width);
      expect(await problems(page)).toEqual({ cut: [], wide: [], scroll: 0 });
      const events = page.locator('.ls-transcript-steps > li > table').first();
      await expect(events).toHaveAccessibleName('Events of step 1');
      await expect(events.getByRole('columnheader')).toHaveText([
        'No.',
        'Time',
        'Actor',
        'Event',
        'Detail',
        'Invariant',
        'Scene',
      ]);
      const rows = await events.getByRole('row').count();
      expect(rows).toBeGreaterThan(1);
      await expect(events.getByRole('rowheader')).toHaveCount(rows - 1);
      await expect(events.getByRole('cell')).toHaveCount((rows - 1) * 6);
      // Each button is in the window when its row is.
      const show = events.getByRole('button', { name: /^Show event/ }).first();
      await show.scrollIntoViewIfNeeded();
      await expect(show).toBeInViewport({ ratio: 1 });
      const results = await new AxeBuilder({ page })
        .include('.ls-transcript')
        .withTags(TAGS)
        .analyze();
      expect(results.violations).toEqual([]);
    });
  }
}
