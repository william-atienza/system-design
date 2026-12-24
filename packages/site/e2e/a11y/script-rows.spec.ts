// The two script rows of `pnpm budget:size` agree with the browser (ADR-014). The size check puts a
// script that is reached only through `import()` in row 2. It reads files, so it cannot see when
// the call runs. This test loads each page with a player and lists the scripts it asks for before
// the reader does anything: they are the files of row 1, no more and no fewer.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { loadParser, measurePage, pagesOf } from '../../../../tools/budget/lib.mjs';
import { expect, test } from '../support/fixtures.ts';

const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
const DIST = resolve(REPO, process.env['E2E_DIST'] ?? 'packages/site/dist');
const parser = await loadParser(REPO);
const pages = pagesOf(DIST)
  .map((page) => measurePage(parser, DIST, '/', page))
  .filter((page) => page !== null);

/** The scripts the page at `path` asks for until the network is quiet, sorted. */
async function scriptsAtStart(page: Page, path: string): Promise<string[]> {
  const seen = new Set<string>();
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (/\.m?js$/.test(pathname)) seen.add(pathname.slice(1));
  });
  await page.goto(`/${path}`);
  await page.waitForLoadState('networkidle');
  return [...seen].sort();
}

test('the build has pages with a player', () => {
  expect(pages.length).toBeGreaterThan(0);
});

for (const { page: path, js } of pages) {
  test(`${path} loads the scripts of row 1 at the start`, async ({ page }) => {
    expect(await scriptsAtStart(page, path)).toEqual(js.map((f) => f.file));
  });
}

test('a feature script that the page asks for at the start is seen', async ({ page }) => {
  const [first] = pages;
  if (first === undefined) throw new Error('no page with a player');
  const feature = pages.flatMap((p) => p.js).find((f) => first.js.every((g) => g.file !== f.file));
  if (feature === undefined) throw new Error('all pages load the same scripts');
  await page.addInitScript((url) => void import(url), `/${feature.file}`);
  expect(await scriptsAtStart(page, first.page)).toContain(feature.file);
});
