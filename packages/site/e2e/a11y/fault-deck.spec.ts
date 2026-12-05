// Browser test of the fault deck (P1-23 slice 2, docs/url-state.md) on the built site: on the toy
// lesson a toggle re-runs the scenario of the step in view with the same seed and writes the
// fragment, and a reload or a shared link gives the same bytes; in both themes, with reduced
// motion and at 375 px, with no axe violation. On B1, which may not re-run (batch 9 ruling 4), the
// deck is disabled with its reason.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';

const LESSON = '/en/lessons/toy-request-response/';
const B1 = '/en/lessons/b1-idempotency-keys/';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

interface Run {
  source: string;
  seed: string | null;
  text: string;
}

async function open(page: Page, url: string): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __runs: Run[] };
    w.__runs = [];
    document.addEventListener('sda-player-rerun', (e) => {
      w.__runs.push((e as CustomEvent<Run>).detail);
    });
  });
  await page.goto(url);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
}

async function nthRun(page: Page, n: number): Promise<Run> {
  const runs = (): Promise<Run[]> =>
    page.evaluate(() => (window as unknown as { __runs: Run[] }).__runs);
  await expect.poll(async () => (await runs()).length).toBeGreaterThanOrEqual(n);
  return (await runs())[n - 1] as Run;
}

/** Show the step whose scenario is `naive-reply-lost` (position 2), and say what is in view. */
async function seek(page: Page, position: number): Promise<void> {
  await page.evaluate((to) => {
    (document.querySelector('sd-player') as unknown as { seek(n: number): void }).seek(to);
  }, position);
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== 'running'),
  );
}

const deck = (page: Page) => page.locator('[data-fault-deck]');
const toggle = (page: Page) => page.getByRole('button', { name: 'Fault deck' });
const fault = (page: Page) =>
  page.getByRole('checkbox', { name: 'lose-reply: drop on service-to-client' });

/** The drop events of the naive scenario's trace as the player holds it, and its seed. */
function naive(page: Page) {
  return page.evaluate(() => {
    const el = document.querySelector('sd-player') as unknown as {
      player: {
        position: number;
        timelineAt(i: number): {
          checked: { trace: { scenario: string; seed: string; events: { kind: string }[] } };
        };
      };
    };
    const t = el.player.timelineAt(1).checked.trace;
    return {
      scenario: t.scenario,
      seed: t.seed,
      drops: t.events.filter((e) => e.kind === 'drop').length,
      position: el.player.position,
    };
  });
}

test('F opens the deck only while the player has focus; toggle, re-run, share, reload', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page, LESSON);
  await seek(page, 2);
  await expect(toggle(page)).toBeEnabled();
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');

  // Focus outside the player: F does nothing.
  await page.getByLabel('Seed', { exact: true }).focus();
  await page.keyboard.press('f');
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
  await page.locator('body').click({ position: { x: 1, y: 1 } });
  await page.keyboard.press('F');
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');

  // Focus on a player control: F opens the deck and moves focus to its first toggle.
  await page.locator('sd-player [data-control="next"]').focus();
  await page.keyboard.press('F');
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(fault(page)).toBeFocused();
  await expect(fault(page)).toBeChecked();
  // Only the declared faults are listed, each target 44 px.
  await expect(deck(page).getByRole('checkbox')).toHaveCount(1);
  for (const box of [
    await fault(page).boundingBox(),
    await page.locator('.deck-fault').boundingBox(),
  ]) {
    expect(box?.height).toBeGreaterThanOrEqual(44);
    expect(box?.width).toBeGreaterThanOrEqual(44);
  }
  expect(await naive(page)).toMatchObject({ scenario: 'naive-reply-lost', seed: '42', drops: 1 });

  // Toggle with the keyboard: the scenario re-runs at the same seed, the step stays in view.
  await page.keyboard.press('Space');
  const first = await nthRun(page, 1);
  expect(first.source).toBe('wasm');
  await expect(fault(page)).not.toBeChecked();
  await expect(fault(page)).toBeFocused();
  expect(await naive(page)).toEqual({
    scenario: 'naive-reply-lost',
    seed: '42',
    drops: 0,
    position: 2,
  });
  expect(page.url()).toMatch(/#v=1&s=naive-reply-lost&f=$/);

  // Share and reload: the same bytes, the same toggle state.
  await page.getByRole('button', { name: 'Copy link to this run' }).click();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toBe(page.url());
  await page.reload();
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
  expect(await nthRun(page, 1)).toEqual(first);
  expect((await naive(page)).drops).toBe(0);
  await seek(page, 2);
  await toggle(page).click();
  await expect(fault(page)).not.toBeChecked();
  const other = await context.newPage();
  await open(other, link);
  expect(await nthRun(other, 1)).toEqual(first);
  await other.close();

  // F closes the deck again and returns focus to its button.
  await page.locator('sd-player [data-control="next"]').focus();
  await page.keyboard.press('F');
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle(page)).toBeFocused();

  // Switching the fault on again restores the authored run.
  await toggle(page).click();
  await fault(page).check();
  await nthRun(page, 2);
  expect((await naive(page)).drops).toBe(1);
  expect(page.url()).toMatch(/#v=1&s=naive-reply-lost&f=lose-reply$/);
});

test('the first step lists the faults of its own scenario', async ({ page }) => {
  await open(page, LESSON);
  await seek(page, 0);
  await toggle(page).click();
  await expect(deck(page).getByRole('checkbox')).toHaveCount(1);
});

for (const width of [1280, 375]) {
  for (const theme of ['sheet', 'vault'] as const) {
    for (const motion of ['no-preference', 'reduce'] as const) {
      test(`deck at ${String(width)} px, ${theme}, ${motion}: toggle and no axe violation`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.addInitScript((t) => {
          window.localStorage.setItem('sda-theme', t);
        }, theme);
        await page.emulateMedia({ reducedMotion: motion });
        await open(page, LESSON);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await seek(page, 2);
        await toggle(page).click();
        await fault(page).uncheck();
        await nthRun(page, 1);
        await expect(fault(page)).not.toBeChecked();
        expect((await naive(page)).drops).toBe(0);
        const box = await fault(page).boundingBox();
        expect(box?.height).toBeGreaterThanOrEqual(44);
        const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
        expect(
          results.violations.map((v) => ({
            rule: v.id,
            nodes: v.nodes.map((n) => n.target.join(' ')),
          })),
        ).toEqual([]);
        if (width === 375) {
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          );
          expect(overflow).toBeLessThanOrEqual(0);
        }
      });
    }
  }
}

test('B1 may not re-run: the deck is disabled with its reason, and F opens nothing', async ({
  page,
}) => {
  await open(page, B1);
  await expect(toggle(page)).toBeDisabled();
  await expect(page.locator('[data-deck-note]')).toHaveText(
    'This lesson plays its authored run, so its faults cannot be switched. Re-running it is not available yet.',
  );
  await page.locator('sd-player [data-control="next"]').focus();
  await page.keyboard.press('F');
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(deck(page).getByRole('checkbox')).toHaveCount(0);
  const axe = await new AxeBuilder({ page }).include('[data-fault-deck]').withTags(TAGS).analyze();
  expect(axe.violations).toEqual([]);
});

test('with no WebAssembly the deck is disabled with its reason', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'WebAssembly', { value: undefined, configurable: true });
  });
  await open(page, LESSON);
  await expect(toggle(page)).toBeDisabled();
  await expect(page.locator('[data-deck-note]')).toHaveText(
    'This browser cannot run the simulation, so the faults cannot be switched. The authored run plays.',
  );
});
