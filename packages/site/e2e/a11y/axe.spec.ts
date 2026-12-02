// Automated accessibility check (P0-43): axe-core with the WCAG 2.2 AA rule tags on every page of
// the build, in both themes (Sheet, Vault) and with motion normal and reduced. Any violation fails.
// An exclusion or a disabled rule needs a linked issue and is not used here.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { builtPages } from '../support/pages.ts';
import { expect, test } from '../support/fixtures.ts';

const DIST = process.env['E2E_DIST'] ?? 'packages/site/dist';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const THEMES = ['sheet', 'vault'] as const;
const MOTION = ['no-preference', 'reduce'] as const;

const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
const pages = builtPages(resolve(REPO, DIST));

// Negative control: the same axe configuration must flag a known violation, so a green run means
// axe really ran and not that it silently checked nothing.
test('axe flags an image with no alt text (negative control)', async ({ page }) => {
  await page.setContent(
    '<!doctype html><html lang="en"><head><title>control</title></head>' +
      '<body><main><h1>control</h1><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></main></body></html>',
  );
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(results.violations.map((v) => v.id)).toContain('image-alt');
});

test('the build has pages to check', () => {
  expect(pages).toContain('/');
  expect(pages.length).toBeGreaterThanOrEqual(3);
});

for (const url of pages) {
  for (const theme of THEMES) {
    for (const motion of MOTION) {
      test(`axe WCAG 2.2 AA: ${url} ${theme} ${motion}`, async ({ page, external }) => {
        await page.addInitScript((t) => {
          window.localStorage.setItem('sda-theme', t);
        }, theme);
        await page.emulateMedia({
          colorScheme: theme === 'vault' ? 'dark' : 'light',
          reducedMotion: motion,
        });
        await page.goto(url);
        await page.waitForLoadState('networkidle');
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        expect(
          await page.evaluate(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches),
          'reduced motion emulation',
        ).toBe(motion === 'reduce');

        const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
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
