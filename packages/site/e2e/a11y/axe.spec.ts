// Automated accessibility check (P0-43): axe-core with the WCAG 2.2 AA rule tags on every page of
// the build, in both themes (Sheet, Vault) and with motion normal and reduced. Any violation fails.
// An exclusion or a disabled rule needs a linked issue and is not used here.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { builtPages } from '../support/pages.ts';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';

const DIST = process.env['E2E_DIST'] ?? 'packages/site/dist';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const THEMES = ['sheet', 'vault'] as const;
const MOTION = ['no-preference', 'reduce'] as const;

const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
const pages = builtPages(resolve(REPO, DIST));

/**
 * Rewrites the document at `url` on the local origin: any `<meta http-equiv="refresh">` is removed,
 * so a redirect page (the root forwards to /en/) is audited as its own markup, and `mutate` can
 * rewrite the HTML further (the negative controls plant a violation). Only the same origin is
 * matched; any other document falls back to the context route that aborts and records it.
 */
async function rewriteDocument(
  page: Page,
  origin: string,
  url: string,
  mutate: (html: string) => string = (html) => html,
): Promise<void> {
  await page.route(
    (u) => u.origin === origin && u.pathname === url,
    async (route) => {
      if (route.request().resourceType() !== 'document') {
        await route.fallback();
        return;
      }
      const response = await route.fetch();
      const html = (await response.text()).replace(
        /<meta[^>]+http-equiv=["']refresh["'][^>]*>/i,
        '',
      );
      await route.fulfill({ response, body: mutate(html) });
    },
  );
}

/** Opens `url` with the refresh suppressed and checks the page stayed where it was sent. */
async function openWithoutRefresh(
  page: Page,
  baseURL: string | undefined,
  url: string,
  mutate?: (html: string) => string,
): Promise<void> {
  const origin = new URL(baseURL ?? '').origin;
  await rewriteDocument(page, origin, url, mutate);
  await page.goto(url);
  await page.waitForLoadState('networkidle');
  expect(page.url(), 'the page must not navigate away').toBe(origin + url);
}

/** The one axe configuration of this suite: WCAG 2.2 AA tags, no rule disabled, nothing excluded. */
const axeFor = (page: Page): AxeBuilder => new AxeBuilder({ page }).withTags(TAGS);

// Negative control: the same axe configuration must flag a known violation, so a green run means
// axe really ran and not that it silently checked nothing.
test('axe flags an image with no alt text (negative control)', async ({ page }) => {
  await page.setContent(
    '<!doctype html><html lang="en"><head><title>control</title></head>' +
      '<body><main><h1>control</h1><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></main></body></html>',
  );
  const results = await axeFor(page).analyze();
  expect(results.violations.map((v) => v.id)).toContain('image-alt');
});

test('axe flags a missing alt on the root page itself (negative control)', async ({
  page,
  baseURL,
}) => {
  await openWithoutRefresh(page, baseURL, '/', (html) =>
    html.replace('<main', '<img src="/favicon.svg"><main'),
  );
  const results = await axeFor(page).analyze();
  expect(results.violations.map((v) => v.id)).toContain('image-alt');
});

// The rewrite route must not widen what the page may reach: a document on another origin with the
// same path is still aborted and recorded by the fixture, never fetched.
test('an off-origin navigation to the same path is aborted and recorded', async ({
  page,
  baseURL,
  external,
}) => {
  await rewriteDocument(page, new URL(baseURL ?? '').origin, '/');
  await page.goto('https://example.invalid/').catch(() => undefined);
  expect(external).toEqual(['https://example.invalid/']);
});

test('the build has pages to check', () => {
  expect(pages).toContain('/');
  expect(pages.length).toBeGreaterThanOrEqual(3);
});

for (const url of pages) {
  for (const theme of THEMES) {
    for (const motion of MOTION) {
      test(`axe WCAG 2.2 AA: ${url} ${theme} ${motion}`, async ({ page, baseURL, external }) => {
        await page.addInitScript((t) => {
          window.localStorage.setItem('sda-theme', t);
        }, theme);
        await page.emulateMedia({
          colorScheme: theme === 'vault' ? 'dark' : 'light',
          reducedMotion: motion,
        });
        await openWithoutRefresh(page, baseURL, url);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        expect(
          await page.evaluate(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches),
          'reduced motion emulation',
        ).toBe(motion === 'reduce');

        const results = await axeFor(page).analyze();
        if (results.incomplete.length > 0) {
          test.info().annotations.push({
            type: 'axe needs review',
            description: results.incomplete.map((v) => v.id).join(', '),
          });
        }
        const report = results.violations.map((v) => ({
          rule: v.id,
          impact: v.impact,
          help: v.help,
          nodes: v.nodes.map((n) => n.target.join(' ')),
        }));
        expect(report, `axe violations on ${url}`).toEqual([]);
        expect(external, 'requests to an external origin').toEqual([]);
      });
    }
  }
}
