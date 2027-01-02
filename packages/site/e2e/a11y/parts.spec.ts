// The panels of lesson parts 6 to 8 on every built lesson page (P1-26, LSN-13): the trade-off
// table, the cases a design is not for and the compliance note, on the screen and in print. The
// expected words of B1 come from its source text.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';
import { builtPages, LESSON_PAGE } from '../support/pages.ts';

const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
const pages = builtPages(resolve(REPO, process.env['E2E_DIST'] ?? 'packages/site/dist')).filter(
  (p) => LESSON_PAGE.test(p),
);
const B1 = '/en/lessons/b1-idempotency-keys/';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const THEMES = ['sheet', 'vault'] as const;

const squash = (s: string): string => s.replace(/\s+/g, ' ').trim();
const DISCLAIMER = squash(
  /<!-- disclaimer:start -->([^]*)<!-- disclaimer:end -->/.exec(
    readFileSync(resolve(REPO, 'docs/disclaimer.md'), 'utf8'),
  )?.[1] ?? '',
);

/** The steps of B1 as its author wrote them (steps.en.md): the e2e job has no compiled lesson. */
const SOURCE = readFileSync(resolve(REPO, 'lessons/b1-idempotency-keys/steps.en.md'), 'utf8');
/** The title and the lines of one step. */
function authored(id: string): { title: string; lines: string[] } {
  const section = SOURCE.split(/^## /m).find((x) => x.startsWith(`${id}: `));
  if (section === undefined) throw new Error(`no step ${id}`);
  const [head = '', ...lines] = section.split('\n');
  return { title: head.slice(id.length + 2), lines: lines.filter((l) => l !== '') };
}

async function open(
  page: Page,
  url: string,
  {
    width = 1280,
    theme = 'sheet',
    print = false,
  }: { width?: number; theme?: string; print?: boolean } = {},
): Promise<void> {
  await page.setViewportSize({ width, height: 800 });
  await page.addInitScript((t) => {
    window.localStorage.setItem('sda-theme', t);
  }, theme);
  await page.emulateMedia({
    colorScheme: theme === 'vault' ? 'dark' : 'light',
    media: print ? 'print' : 'screen',
  });
  await page.goto(url);
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
}

/** Everything in the panels that is wider than its box or leaves the page, by class or tag. */
const overflow = (page: Page): Promise<{ page: number; out: string[]; panels: number }> =>
  page.evaluate(() => {
    const panels = [...document.querySelectorAll('[data-part-panel]')];
    const wide = document.documentElement.clientWidth;
    const out = panels.flatMap((panel) => {
      const box = panel.getBoundingClientRect();
      return [panel, ...panel.querySelectorAll('*')]
        .filter((e) => {
          if (e.closest('svg, .visually-hidden') || getComputedStyle(e).position === 'absolute')
            return false;
          // An element that is not drawn has no box, so its size says nothing.
          if (e.getClientRects().length === 0) return false;
          const r = e.getBoundingClientRect();
          return r.right > Math.min(box.right, wide) + 0.5 || r.left < Math.max(box.left, 0) - 0.5;
        })
        .map((e) => `${e.tagName} ${e.className}`);
    });
    return {
      page: document.documentElement.scrollWidth - wide,
      out,
      panels: panels.length,
    };
  });

test('there are lesson pages to check', () => {
  expect(pages).toContain(B1);
});

test('B1: the three parts say what the lesson says', async ({ page }) => {
  await open(page, B1);
  const costs = authored('costs');
  const rows = costs.lines
    .filter((l) => l.startsWith('|') && !l.startsWith('| --'))
    .map((l) => l.split('|').slice(1, 3).map(squash));
  expect(rows).toHaveLength(6);
  const table = page.getByRole('table', { name: costs.title, exact: true });
  await expect(table.getByRole('columnheader')).toHaveText(rows[0] ?? []);
  await expect(table.getByRole('rowheader')).toHaveText(rows.slice(1).map((r) => r[0] ?? ''));
  await expect(table.getByRole('cell')).toHaveText(rows.slice(1).map((r) => r[1] ?? ''));
  // The author's note is whole, the label included.
  const note = await page.locator('.trade-off .part-panel-head').textContent();
  expect(squash(note ?? '').replace(' , ', ', ')).toBe(costs.lines[0]);

  const cases = authored('when-not').lines.map((l) => l.replace(/^- /, ''));
  await expect(page.locator('#step-when-not .when-not li')).toHaveText(cases);
  for (const id of ['audit', 'data-scope'])
    await expect(page.locator(`#step-${id} .compliance .prose`)).toHaveText(
      authored(id).lines.join(' '),
    );
});

for (const url of pages) {
  test(`${url}: the compliance part ends with the disclaimer, once, and every table has header cells`, async ({
    page,
  }) => {
    await open(page, url);
    const notes = page.locator('[data-part-panel="compliance"]');
    const panels = await notes.count();
    expect(panels).toBe(await page.locator('.step:has(.compliance)').count());
    await expect(page.locator('[data-note-disclaimer]')).toHaveCount(panels > 0 ? 1 : 0);
    if (panels > 0) {
      const foot = notes.last().locator('> :last-child');
      await expect(foot).toBeVisible();
      await expect(foot).toHaveText(DISCLAIMER);
    }
    // A step of the compliance part is never plain prose.
    const part = page.locator('.part', {
      has: page.getByRole('heading', { name: 'Compliance notes' }),
    });
    expect(await part.locator('.step').count()).toBe(panels);
    for (const table of await page.locator('.trade-off table').all()) {
      const rows = await table.locator('tbody tr').count();
      await expect(table.locator('tbody th[scope="row"]')).toHaveCount(rows);
      await expect(table.locator('thead th[scope="col"]')).toHaveCount(2);
      await expect(table).toHaveAccessibleName(/\S/);
    }
    for (const list of await page.locator('.when-not ul').all())
      await expect(list).toHaveAccessibleName('Do not use it in these cases');
  });

  test(`${url}: a table in the step card of the player has a name and row headers`, async ({
    page,
  }) => {
    await open(page, url);
    await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
    const [at, columns, panel] = await page
      .locator('.step')
      .evaluateAll((steps): [number, number, boolean] => {
        const panel = steps.findIndex((s) => s.querySelector('.trade-off') !== null);
        if (panel >= 0) return [panel, 2, true];
        // A table that does not have 2 columns is plain prose (LSN-13). The card gives it headers too.
        const plain = steps.findIndex((s) => s.querySelector('table') !== null);
        return [plain, steps[plain]?.querySelectorAll('thead th').length ?? 0, false];
      });
    if (at < 0) {
      // Only the toy lesson has no table.
      expect(url).toContain('/toy-');
      return;
    }
    // Only D2, D7 and E3 have no trade-off panel: the table of pros and cons has 3 columns. A lesson with a
    // plain table of 2 columns and no panel fails here.
    if (!panel) {
      expect(url).toMatch(/\/(d[27]|e3)-/);
      expect(columns).toBe(3);
    }
    await page.evaluate((p) => {
      (document.querySelector('sd-player') as unknown as { seek(n: number): void }).seek(p);
    }, at + 1);
    const table = page.locator('.ls-card-body table');
    await expect(table).toHaveAccessibleName(await page.locator('.ls-card-title').innerText());
    const rows = await table.locator('tr').count();
    expect(rows).toBeGreaterThan(1);
    await expect(table.getByRole('rowheader')).toHaveCount(rows - 1);
    await expect(table.getByRole('columnheader')).toHaveCount(columns);
  });

  for (const width of [1280, 768, 375, 320]) {
    test(`${url} at ${String(width)} px: the panels fit, also with text 1.3 times as long`, async ({
      page,
    }) => {
      await open(page, url, { width });
      expect(await overflow(page)).toMatchObject({ page: 0, out: [] });
      const grown = await page.evaluate(() => {
        let n = 0;
        for (const panel of document.querySelectorAll('[data-part-panel]')) {
          const walk = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
          while (walk.nextNode()) {
            const node = walk.currentNode as Text;
            const text = node.data.trim();
            if (text === '') continue;
            // Longer words, not only more of them: a translation makes both.
            node.data = text.replace(/\p{L}+/gu, (w) => w + w.slice(0, Math.ceil(w.length * 0.3)));
            n++;
          }
        }
        return n;
      });
      const after = await overflow(page);
      expect(after).toMatchObject({ page: 0, out: [] });
      expect(grown > 0).toBe(after.panels > 0);
    });
  }

  for (const theme of THEMES) {
    test(`${url} ${theme}: print is black on white, with no axe violation`, async ({ page }) => {
      await open(page, url, { width: 718, theme, print: true });
      const seen = await page.evaluate(() => {
        const colours = new Set<string>();
        for (const e of document.querySelectorAll('.lesson-head *, .lesson-steps *, footer *')) {
          if (e.getClientRects().length === 0 || e.closest('.visually-hidden')) continue;
          const c = getComputedStyle(e);
          colours.add(c.color);
          if (c.borderTopWidth !== '0px') colours.add(c.borderTopColor);
        }
        return [...colours];
      });
      expect(seen).toEqual(['rgb(0, 0, 0)']);
      await expect(page.locator('.site-header')).toBeHidden();
      await expect(page.locator('.bench')).toBeHidden();
      // The compliance notes are not on the card (LSN-16). The disclaimer of the page is.
      await expect(page.locator('[data-disclaimer]')).toBeVisible();
      await expect(page.locator('[data-disclaimer]')).toContainText(DISCLAIMER);
      expect(await overflow(page)).toMatchObject({ page: 0, out: [] });
      const axe = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      expect(axe.violations.map((v) => v.id)).toEqual([]);
    });
  }
}

for (const theme of THEMES) {
  test(`B1 ${theme}: a step and its panel are never cut between two printed pages`, async ({
    page,
  }) => {
    await open(page, B1, { theme, print: true });
    for (const panel of await page.locator('.step, [data-part-panel]').all())
      await expect(panel).toHaveCSS('break-inside', 'avoid');
    // A glyph may not depend on a fill that the browser does not print, or be lost in one that it does.
    for (const tile of await page.locator('.part-tile, .lesson-code').all()) {
      await expect(tile).toHaveCSS('color', 'rgb(0, 0, 0)');
      await expect(tile).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    }
  });
}

test('forced colours: a tile keeps an edge, and no plate is drawn', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(B1);
  await expect(page.locator('.trade-off .part-tile').first()).toHaveCSS('border-top-width', '1px');
  await expect(page.locator('.trade-off')).toHaveCSS('box-shadow', 'none');
  expect(await overflow(page)).toMatchObject({ page: 0, out: [] });
});
