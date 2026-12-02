// Browser test of the meta CSP (P0-51): every page type loads, the toy lesson plays and search runs
// with zero `securitypolicyviolation` events. The Playwright runner arrives with P0-43 (`pnpm e2e`);
// this spec is written against its API and runs there. The same rules hold statically today in
// `pnpm csp:check` and in test/csp.test.ts.
//
// Page types to cover: the catalogue, a lesson page (carries 'wasm-unsafe-eval') and, once P0-32
// lands, the search page. `PAGES` lists them; a new route adds its URL here.
import { expect, test, type Page } from '@playwright/test';

const PAGES = ['/', '/en/', '/en/lessons/toy-request-response/'];

async function violations(page: Page, url: string): Promise<string[]> {
  await page.addInitScript(() => {
    const w = window as unknown as { __csp: string[] };
    w.__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      w.__csp.push(`${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  await page.goto(url);
  await page.waitForLoadState('networkidle');
  return page.evaluate(() => (window as unknown as { __csp: string[] }).__csp);
}

for (const url of PAGES) {
  test(`no CSP violation on ${url}`, async ({ page }) => {
    expect(await violations(page, url)).toEqual([]);
  });
}

test('the catalogue has no wasm-unsafe-eval and a lesson page has it', async ({ page }) => {
  const policy = async (url: string): Promise<string> => {
    await page.goto(url);
    return page
      .locator('meta[http-equiv="content-security-policy"]')
      .getAttribute('content') as Promise<string>;
  };
  expect(await policy('/en/')).not.toContain('wasm-unsafe-eval');
  expect(await policy('/en/lessons/toy-request-response/')).toContain('wasm-unsafe-eval');
});

test('the theme switch works under the policy and a string sink is blocked', async ({ page }) => {
  const seen = await violations(page, '/en/lessons/toy-request-response/');
  expect(seen).toEqual([]);
  await page.getByLabel('Vault').check();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'vault');
  const blocked = await page.evaluate(() => {
    try {
      document.createElement('div').innerHTML = '<b>x</b>';
      return false;
    } catch {
      return true; // Trusted Types: a string sink throws
    }
  });
  expect(blocked).toBe(true);
});
