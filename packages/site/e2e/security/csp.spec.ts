// Browser test of the meta CSP (P0-51) and of the verified WASM load (#145), on the built site
// (`pnpm e2e`). Every page type loads with zero `securitypolicyviolation` events. On the toy
// lesson page a WASM re-run of the default scenario at seed 42 gives the committed golden trace
// byte for byte, from a bundle served as application/wasm; with the bundle tampered with or
// blocked, the prebuilt trace plays, every part keeps its own scenario (#167), and the notice
// shows in a polite live region. The same rules hold statically in `pnpm csp:check` and in
// test/csp.test.ts.
//
// Page types to cover: the catalogue, a lesson page (carries 'wasm-unsafe-eval') and, once P0-32
// lands, the search page. `PAGES` lists them; a new route adds its URL here.
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';

const PAGES = ['/', '/en/', '/en/lessons/toy-request-response/'];
const LESSON = '/en/lessons/toy-request-response/';
const GOLDEN = new URL('../../../../lessons/toy-request-response/golden/', import.meta.url);

interface Seen {
  __csp: string[];
  __rerun?:
    ((seed?: string) => Promise<{ source: string; text?: string; reason?: string }>) | undefined;
}

/** Records every CSP violation and keeps the mount's `rerun` from the event of the re-run script. */
async function watch(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as Seen;
    w.__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      w.__csp.push(`${e.violatedDirective} ${e.blockedURI}`);
    });
    document.addEventListener('sda-player-rerun-ready', (e) => {
      w.__rerun = (e as CustomEvent<{ rerun: Seen['__rerun'] }>).detail.rerun;
    });
  });
}

async function violations(page: Page, url: string): Promise<string[]> {
  await watch(page);
  await page.goto(url);
  await page.waitForLoadState('networkidle');
  return page.evaluate(() => (window as unknown as Seen).__csp);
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
  expect(await policy(LESSON)).toContain('wasm-unsafe-eval');
});

test('the theme switch works under the policy and a string sink is blocked', async ({ page }) => {
  const seen = await violations(page, LESSON);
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

// ---- #145: the verified WASM load ----

/** Opens the toy lesson with the watchers on, and waits for the mount to be ready. */
async function openLesson(page: Page): Promise<void> {
  await watch(page);
  await page.goto(LESSON);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
}

/** One re-run through the mount, at `seed`. */
function rerun(page: Page, seed: string) {
  return page.evaluate(async (s) => {
    // The re-run script runs after the mount is ready, so the re-run may come a moment later.
    const w = window as unknown as Seen;
    for (let i = 0; i < 100 && w.__rerun === undefined; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const run = w.__rerun;
    if (run === undefined) throw new Error('the mount gave no rerun');
    const r = await run(s);
    return { source: r.source, text: r.text ?? null, reason: r.reason ?? null };
  }, seed);
}

/** The scenario each lesson step plays, read from the player's timelines. */
function stepScenarios(page: Page): Promise<(string | null)[]> {
  return page.evaluate(() => {
    const el = document.querySelector('sd-player') as unknown as {
      player: {
        stepCount: number;
        timelineAt(i: number): { checked: { trace: { scenario: string } } } | null;
      };
    };
    const out: (string | null)[] = [];
    for (let i = 0; i < el.player.stepCount; i++) {
      out.push(el.player.timelineAt(i)?.checked.trace.scenario ?? null);
    }
    return out;
  });
}

const notice = (page: Page) => page.locator('[data-player-mount] [data-player-notice]');

test('a WASM re-run of the default scenario at seed 42 equals the golden trace byte for byte', async ({
  page,
  external,
}) => {
  await openLesson(page);
  const mount = page.locator('[data-player-mount]');
  const scenario = await mount.getAttribute('data-scenario');
  const src = await mount.getAttribute('data-wasm-src');
  expect(scenario).toBe('fixed-reply-lost');
  expect(src).toMatch(/^\/_astro\/toy\.[A-Za-z0-9_-]{16}\.wasm$/);
  expect(await mount.getAttribute('data-wasm-integrity')).toMatch(/^sha384-[A-Za-z0-9+/]{64}$/);
  const before = await stepScenarios(page);

  const served = page.waitForResponse((r) => r.url().endsWith('.wasm'));
  const result = await rerun(page, '42');
  const response = await served;
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toBe('application/wasm');
  expect(new URL(response.url()).pathname).toBe(src);

  expect(result.source).toBe('wasm');
  expect(result.text).toBe(readFileSync(new URL(`${String(scenario)}.snap.json`, GOLDEN), 'utf8'));
  // The re-run replaced the default trace only: each part still plays its own scenario.
  expect(await stepScenarios(page)).toEqual(before);
  await expect(notice(page)).toHaveText('');
  expect(await page.evaluate(() => (window as unknown as Seen).__csp)).toEqual([]);
  expect(external).toEqual([]);
});

for (const [name, reason, text, route] of [
  [
    'tampered with',
    'bad-module',
    'Re-running is unavailable: the simulation file is not valid. The default run is shown.',
    'tamper',
  ],
  [
    'blocked',
    'fetch-failed',
    'Re-running is unavailable: the simulation could not be loaded. The default run is shown.',
    'block',
  ],
] as const) {
  test(`with the bundle ${name}, the prebuilt trace plays and a polite notice shows`, async ({
    page,
  }) => {
    await page.route('**/*.wasm', async (r) => {
      if (route === 'block') {
        await r.abort();
        return;
      }
      const real = await r.fetch();
      const body = await real.body();
      body[body.length - 1] = (body[body.length - 1] ?? 0) ^ 1;
      await r.fulfill({ response: real, body });
    });
    await openLesson(page);
    const before = await stepScenarios(page);
    expect(new Set(before).size).toBeGreaterThan(1);

    await expect(notice(page)).toHaveAttribute('role', 'status');
    await expect(notice(page)).toHaveAttribute('aria-live', 'polite');
    await expect(notice(page)).toHaveText('');
    const result = await rerun(page, '42');
    expect(result).toEqual({ source: 'default', text: null, reason });
    await expect(notice(page)).toHaveText(text);
    await expect(notice(page)).toBeVisible();
    // The prebuilt traces play, with every part's own scenario (#167).
    expect(await stepScenarios(page)).toEqual(before);
    await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
    // The failure is remembered: a second re-run falls back the same way, without a new load.
    let loads = 0;
    page.on('request', (q) => {
      if (q.url().endsWith('.wasm')) loads += 1;
    });
    expect((await rerun(page, '42')).reason).toBe(reason);
    expect(loads).toBe(0);
    await expect(notice(page)).toHaveText(text);
    expect(await page.evaluate(() => (window as unknown as Seen).__csp)).toEqual([]);
    // The notice meets WCAG 2.2 AA in both themes.
    for (const theme of ['Sheet', 'Vault']) {
      await page.getByLabel(theme).check();
      const axe = await new AxeBuilder({ page })
        .include('[data-player-mount]')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(axe.violations, theme).toEqual([]);
    }
  });
}

test('the home hero names no bundle and offers no re-run', async ({ page }) => {
  await watch(page);
  await page.goto('/en/');
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
  await expect(page.locator('[data-wasm-src]')).toHaveCount(0);
  await expect(page.locator('[data-player-notice]')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as Seen).__rerun)).toBeUndefined();
});

test('only the toy lesson page carries a module reference (batch 9 ruling 4)', async ({ page }) => {
  await page.goto('/en/');
  const hrefs = await page
    .locator('a[href*="/lessons/"]')
    .evaluateAll((links) => [...new Set(links.map((a) => (a as HTMLAnchorElement).pathname))]);
  expect(hrefs).toContain(LESSON);
  for (const href of hrefs) {
    await page.goto(href);
    const refs = await page.locator('[data-wasm-src]').count();
    expect(refs, href).toBe(href === LESSON ? 1 : 0);
  }
});
