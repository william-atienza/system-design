// Browser test of the fault deck (P1-23 slice 2, docs/url-state.md) on the built site: on the toy
// lesson a toggle re-runs the scenario of the step in view with the same seed and writes the
// fragment, and a reload or a shared link gives the same bytes; in both themes, with reduced
// motion and at 375 px, with no axe violation. B1 ships on build-time traces with no re-run (batch
// 9 ruling 4, "B1 ships on build-time traces, no re-run"), so its deck is disabled with its reason;
// the B1 toggle test is a carry-over for the batch that lets B1 re-run.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';
import { openMore } from '../support/more.ts';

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
/** The deck's entry in "More" (FLT-11). */
const toggle = (page: Page) => page.locator('[data-deck-toggle]');
/** Focus comes back here when the deck closes: the entry is hidden with its menu. */
const more = (page: Page) => page.locator('sd-player [data-control="more"]');
const close = (page: Page) => page.locator('[data-deck-close]');
async function pressDeck(page: Page): Promise<void> {
  await openMore(page);
  await page.getByRole('button', { name: 'Fault deck' }).click();
}
const fault = (page: Page) => page.getByRole('button', { name: 'Drop', pressed: true });
const faultOff = (page: Page) => page.getByRole('button', { name: 'Drop', pressed: false });
const anyFault = (page: Page) => page.locator('[data-fault="lose-reply"]');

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
  await page.locator('h1').click();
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
  await expect(fault(page)).toHaveAttribute('aria-pressed', 'true');
  // Only the declared faults are listed, each target 44 px.
  await expect(deck(page).getByRole('button', { name: 'Drop' })).toHaveCount(1);
  const target = await fault(page).boundingBox();
  expect(target?.height).toBeGreaterThanOrEqual(44);
  expect(target?.width).toBeGreaterThanOrEqual(44);
  // FLT-4: the label is the fault kind in words, not the lesson's id; FLT-3: 44 px, pressed.
  await expect(fault(page)).toHaveText('Drop');
  await expect(deck(page).getByRole('group', { name: 'Fault deck' })).toBeVisible();
  expect(await naive(page)).toMatchObject({ scenario: 'naive-reply-lost', seed: '42', drops: 1 });

  // Toggle with the keyboard: the scenario re-runs at the same seed, the step stays in view.
  await page.keyboard.press('Space');
  const first = await nthRun(page, 1);
  expect(first.source).toBe('wasm');
  // The first step plays another scenario, whose toggle of the same fault id has its own state,
  // so focus goes to Close and never to a toggle the learner did not press.
  await expect(close(page)).toBeFocused();
  // FLT-7: the new run starts at the first step, paused.
  expect(await naive(page)).toEqual({
    scenario: 'naive-reply-lost',
    seed: '42',
    drops: 0,
    position: 0,
  });
  await seek(page, 2);
  await expect(faultOff(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(close(page)).toBeFocused();
  // FLT-8: announced once in the deck's status region, with the invariant verdict.
  await expect(page.locator('[data-deck-status]')).toHaveText(
    /^Scenario re-run with no faults\. \d+ events\. .+: (holds|violated)\.$/,
  );
  expect(page.url()).toMatch(/#v=1&s=naive-reply-lost&f=$/);

  // Share and reload: the same bytes, the same toggle state.
  await openMore(page);
  await page.getByRole('button', { name: 'Copy link to this run' }).click();
  await page.keyboard.press('Escape');
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toBe(page.url());
  await page.reload();
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
  expect(await nthRun(page, 1)).toEqual(first);
  expect((await naive(page)).drops).toBe(0);
  await seek(page, 2);
  await pressDeck(page);
  await expect(faultOff(page)).toHaveAttribute('aria-pressed', 'false');
  const other = await context.newPage();
  await open(other, link);
  expect(await nthRun(other, 1)).toEqual(first);
  await other.close();

  // F closes the deck again and returns focus to "More".
  await page.locator('sd-player [data-control="next"]').focus();
  await page.keyboard.press('F');
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(more(page)).toBeFocused();

  // Switching the fault on again restores the authored run.
  await pressDeck(page);
  await faultOff(page).click();
  await nthRun(page, 2);
  expect((await naive(page)).drops).toBe(1);
  expect(page.url()).toMatch(/#v=1&s=naive-reply-lost&f=lose-reply$/);
});

test('the first step lists the faults of its own scenario', async ({ page }) => {
  await open(page, LESSON);
  await seek(page, 0);
  await pressDeck(page);
  await expect(deck(page).getByRole('button', { name: 'Drop' })).toHaveCount(1);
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
        await pressDeck(page);
        await fault(page).click();
        await nthRun(page, 1);
        await seek(page, 2);
        await expect(faultOff(page)).toHaveAttribute('aria-pressed', 'false');
        expect((await naive(page)).drops).toBe(0);
        const box = await faultOff(page).boundingBox();
        expect(box?.height).toBeGreaterThanOrEqual(44);
        // FLT-11: a bottom sheet below 640 px, in flow above it, and a Close button at every width.
        const sheet = await page.locator('[data-deck-panel]').evaluate((el) => {
          const r = el.getBoundingClientRect();
          return { position: getComputedStyle(el).position, bottom: r.bottom, h: innerHeight };
        });
        if (width === 375) {
          expect(sheet.position).toBe('fixed');
          expect(sheet.bottom).toBeCloseTo(sheet.h, 0);
        } else expect(sheet.position).not.toBe('fixed');
        const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
        expect(
          results.violations.map((v) => ({
            rule: v.id,
            nodes: v.nodes.map((n) => n.target.join(' ')),
          })),
        ).toEqual([]);
        await page.getByRole('button', { name: 'Close' }).click();
        await expect(page.locator('[data-deck-panel]')).toBeHidden();
        await expect(more(page)).toBeFocused();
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
  await openMore(page);
  await expect(toggle(page)).toBeDisabled();
  // The reason is tied to the disabled button.
  await expect(toggle(page)).toHaveAccessibleDescription(
    'You cannot switch faults in this lesson yet.',
  );
  await expect(page.locator('[data-deck-note]')).toHaveText(
    'You cannot switch faults in this lesson yet.',
  );
  await page.locator('sd-player [data-control="next"]').focus();
  await page.keyboard.press('F');
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(deck(page).getByRole('button', { name: 'Drop' })).toHaveCount(0);
  const axe = await new AxeBuilder({ page }).include('.ls-menu').withTags(TAGS).analyze();
  expect(axe.violations).toEqual([]);
});

test('a step change keeps focus on the toggle and the fieldset keeps its name', async ({
  page,
}) => {
  await open(page, LESSON);
  await seek(page, 2);
  await pressDeck(page);
  await anyFault(page).focus();
  const same = page.locator('[data-deck-list] legend');
  await expect(same).toHaveText('Fault deck');
  // Seeking within the same scenario, and playing a step, update the toggle in place.
  const node = await anyFault(page).elementHandle({ timeout: 5000 });
  await seek(page, 3);
  await seek(page, 2);
  await expect(anyFault(page)).toBeFocused();
  expect(await node.evaluate((el) => el.isConnected)).toBe(true);
  await page.evaluate(() => {
    (document.querySelector('sd-player') as unknown as { player: { step(): Promise<void> } }).player
      .step()
      .catch(() => undefined);
  });
  await expect(anyFault(page)).toBeFocused();
  // The legend is still the fieldset's name after every update.
  await expect(same).toHaveCount(1);
  await expect(page.getByRole('group', { name: 'Fault deck' })).toBeVisible();
  // A seek to another scenario rebuilds the list while open; focus goes to Close,
  // not to the body and not to a toggle of the other scenario.
  await seek(page, 0);
  await expect(close(page)).toBeFocused();
});

test('with no WebAssembly the deck is disabled with its reason', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'WebAssembly', { value: undefined, configurable: true });
  });
  await open(page, LESSON);
  await expect(toggle(page)).toBeDisabled();
  await expect(page.locator('[data-deck-note]')).toHaveText(
    'This browser cannot run the simulation. You cannot switch faults.',
  );
});

test('below 640 px a fault toggled from the keyboard keeps the sheet open and focus in view', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 640 });
  await open(page, LESSON);
  await seek(page, 2);
  await pressDeck(page);
  await expect(fault(page)).toBeFocused();
  await page.keyboard.press('Space');
  await nthRun(page, 1);
  // The new run starts at the first step, whose own faults replace the toggle that had focus.
  await expect(page.locator('[data-deck-status]')).toHaveText(/^Scenario re-run with no faults\./);
  await expect(close(page)).toBeFocused();
  await expect(page.locator('[data-deck-panel]')).toBeVisible();
  const at = await page.evaluate(() => {
    const e = document.activeElement as Element;
    const r = e.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return {
      ring: e.matches(':focus-visible') && getComputedStyle(e).outlineStyle !== 'none',
      inWindow: r.top >= 0 && r.bottom <= innerHeight && r.height > 0,
      clear: top !== null && e.contains(top),
    };
  });
  expect(at).toEqual({ ring: true, inWindow: true, clear: true });
});

test('below 640 px the sheet closes when focus goes on to the page behind it (A11Y-26)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 640 });
  await open(page, LESSON);
  await pressDeck(page);
  const panel = page.locator('[data-deck-panel]');
  await expect(panel).toBeVisible();
  await page.locator('[data-deck-close]').focus();
  await expect(panel).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(panel).toBeHidden();
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
  // Focus stays where Tab put it, and nothing covers it.
  const at = await page.evaluate(() => {
    const e = document.activeElement as Element;
    const r = e.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return {
      body: e === document.body,
      clear: top !== null && (e.contains(top) || top.contains(e)),
    };
  });
  expect(at).toEqual({ body: false, clear: true });
  // Wider, the panel is in the page and stays open.
  await page.setViewportSize({ width: 768, height: 800 });
  await pressDeck(page);
  await page.locator('[data-deck-close]').focus();
  await page.keyboard.press('Tab');
  await expect(panel).toBeVisible();
});
