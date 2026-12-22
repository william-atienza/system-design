// Browser test of the seed control and the URL fragment (P1-23, docs/url-state.md), on the built
// site (`pnpm e2e`): change the seed on the toy lesson with the keyboard alone, share the link,
// reload, and get the same trace bytes; hostile fragments change nothing in the page; a lesson
// with no module reference (B1) has no control (FLT-9), and a browser with no WebAssembly keeps it
// disabled with its reason, while the authored traces play.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';
import { openMore } from '../support/more.ts';

const LESSON = '/en/lessons/toy-request-response/';
const B1 = '/en/lessons/b1-idempotency-keys/';

interface Run {
  source: string;
  seed: string | null;
  text: string;
}
interface Seen {
  __csp: string[];
  __runs: Run[];
}

/** Records CSP violations and every re-run of the mount (the bytes the module wrote). */
async function watch(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as Seen;
    w.__csp = [];
    w.__runs = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      w.__csp.push(`${e.violatedDirective} ${e.blockedURI}`);
    });
    document.addEventListener('sda-player-rerun', (e) => {
      w.__runs.push((e as CustomEvent<Run>).detail);
    });
  });
}

const runs = (page: Page) => page.evaluate(() => (window as unknown as Seen).__runs);

/** Wait for the n-th re-run of this page load, and return it. */
async function nthRun(page: Page, n: number): Promise<Run> {
  await expect.poll(async () => (await runs(page)).length).toBeGreaterThanOrEqual(n);
  return (await runs(page))[n - 1] as Run;
}

const mount = (page: Page) => page.locator('[data-player-mount]');
const seed = (page: Page) => page.getByLabel('Seed', { exact: true });
const notice = (page: Page) => page.locator('[data-player-notice]');

/** The scenario each lesson step plays, and the trace the player holds now, as JSON. */
function played(page: Page) {
  return page.evaluate(() => {
    const el = document.querySelector('sd-player') as unknown as {
      player: {
        stepCount: number;
        timeline: { checked: { trace: unknown } } | null;
        timelineAt(i: number): { checked: { trace: { scenario: string; seed: string } } } | null;
      };
    };
    const lines: { scenario: string; seed: string }[] = [];
    for (let i = 0; i < el.player.stepCount; i++) {
      const t = el.player.timelineAt(i)?.checked.trace;
      if (t) lines.push({ scenario: t.scenario, seed: t.seed });
    }
    return lines;
  });
}

async function open(page: Page, url: string): Promise<void> {
  await watch(page);
  await page.goto(url);
  await expect(mount(page)).toHaveAttribute('data-state', 'ready');
}

test('change the seed with the keyboard, share, reload: the same trace bytes', async ({
  page,
  context,
  external,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page, LESSON);

  // The control is labelled, enabled and 44 px; the keyboard is the whole path.
  await openMore(page);
  await expect(seed(page)).toBeEnabled();
  await expect(seed(page)).toHaveValue('42');
  for (const box of [
    await seed(page).boundingBox(),
    await page.getByRole('button', { name: 'Re-run at this seed' }).boundingBox(),
    await page.getByRole('button', { name: 'Copy link to this run' }).boundingBox(),
  ]) {
    expect(box?.height).toBeGreaterThanOrEqual(44);
    expect(box?.width).toBeGreaterThanOrEqual(44);
  }
  const before = await played(page);
  expect(new Set(before.map((l) => l.scenario)).size).toBeGreaterThan(1);

  await seed(page).focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('43');
  await page.keyboard.press('Enter');
  const first = await nthRun(page, 1);
  expect(first.source).toBe('wasm');
  expect(first.seed).toBe('43');
  // Every scenario the steps use now runs at seed 43, and each part still has its own.
  const after = await played(page);
  expect(after.map((l) => l.scenario)).toEqual(before.map((l) => l.scenario));
  expect(after.every((l) => l.seed === '43')).toBe(true);
  expect(page.url()).toMatch(/#v=1&seed=43$/);
  await expect(page.locator('[data-seed-status]')).toHaveText(
    'Showing every scenario of this lesson at seed 43.',
  );
  await expect(notice(page)).toHaveText('');

  // Share: Tab to the copy button and press Enter; the clipboard holds this page's link.
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Copy link to this run' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-seed-status]')).toHaveText(
    'Link copied. Anyone who opens it sees this run.',
  );
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toBe(page.url());

  // Reload, and open the shared link in a fresh page: the module writes the same bytes.
  await page.reload();
  await expect(mount(page)).toHaveAttribute('data-state', 'ready');
  const reloaded = await nthRun(page, 1);
  expect(reloaded).toEqual(first);
  expect(await played(page)).toEqual(after);
  await expect(seed(page)).toHaveValue('43');
  const other = await context.newPage();
  await watch(other);
  await other.goto(link);
  expect(await nthRun(other, 1)).toEqual(first);
  await other.close();

  // The seed is part of the run: another seed gives other bytes, and 42 gives the first ones.
  expect(first.text).toContain('"seed":"43"');
  await openMore(page);
  await seed(page).fill('42');
  await seed(page).press('Enter');
  const back = await nthRun(page, 2);
  expect(back.text).not.toBe(first.text);
  expect(back.text).toContain('"seed":"42"');

  expect(await page.evaluate(() => (window as unknown as Seen).__csp)).toEqual([]);
  expect(external).toEqual([]);
});

test('an invalid seed is refused in words and nothing runs', async ({ page }) => {
  await open(page, LESSON);
  await openMore(page);
  for (const bad of ['', 'abc', '-1', '1.5', '18446744073709551616']) {
    await seed(page).fill(bad);
    await seed(page).press('Enter');
    await expect(page.locator('[data-seed-status]')).toHaveText(
      'Enter a whole number from 0 to 18446744073709551615.',
    );
    await expect(seed(page)).toHaveAttribute('aria-invalid', 'true');
  }
  expect(await runs(page)).toEqual([]);
  expect(page.url()).not.toContain('#v=1');
  const axe = await new AxeBuilder({ page })
    .include('[data-seed-control]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(axe.violations).toEqual([]);
});

const HOSTILE = [
  '#v=1&seed=<img src=x onerror=window.__pwned=1>',
  '#v=1&s=<script>window.__pwned=1</script>',
  '#v=1&s=naive-reply-lost&f=<svg onload=window.__pwned=1>',
  '#v=1&seed=4&seed=5',
  '#v=1&seed=18446744073709551616',
  '#v=1&s=constructor',
  '#v=1&s=naive-reply-lost&f=__proto__',
  '#v=1&s=naive-reply-lost&f=sleep',
  '#v=1&x=1',
  '#v=2&seed=4',
  '#v=1&seed=%3Cb%3E',
  `#v=1&seed=${'9'.repeat(100_000)}`,
];

for (const hash of HOSTILE) {
  test(`hostile fragment ${hash.slice(0, 48)} changes nothing but a fixed notice`, async ({
    page,
  }) => {
    const dialogs: string[] = [];
    page.on('dialog', (d) => {
      dialogs.push(d.message());
      void d.dismiss();
    });
    await watch(page);
    await page.goto(LESSON + hash);
    await expect(mount(page)).toHaveAttribute('data-state', 'ready');
    // The default run plays, as the build wrote it; nothing was re-run.
    await expect(notice(page)).not.toHaveText('');
    const text = (await notice(page).textContent()) ?? '';
    expect(text).toMatch(/The default run is shown\.$/);
    expect(text).not.toMatch(/[<>&%=]|onerror|script|9{5}/);
    expect(await runs(page)).toEqual([]);
    expect((await played(page)).every((l) => l.seed === '42')).toBe(true);
    // The fragment reached no element, attribute or script.
    expect(
      await page.evaluate(() => ({
        pwned: (window as unknown as { __pwned?: number }).__pwned,
        injected: document.querySelectorAll('img[src="x"], svg[onload], [onerror], [onload]')
          .length,
        scripts: document.querySelectorAll('script:not([src])').length,
        value: (document.querySelector('.seed-input') as HTMLInputElement).value,
      })),
    ).toEqual({ pwned: undefined, injected: 0, scripts: 0, value: '42' });
    expect(dialogs).toEqual([]);
    expect(await page.evaluate(() => (window as unknown as Seen).__csp)).toEqual([]);
    // The page still works: the seed control re-runs and the fragment is the learner's now.
    await openMore(page);
    await seed(page).fill('7');
    await seed(page).press('Enter');
    expect((await nthRun(page, 1)).source).toBe('wasm');
    expect(page.url()).toMatch(/#v=1&seed=7$/);
  });
}

test('a step anchor is not a run fragment and is left alone', async ({ page }) => {
  await watch(page);
  await page.goto(`${LESSON}#step-reply-lost`);
  await expect(mount(page)).toHaveAttribute('data-state', 'ready');
  await expect(notice(page)).toHaveText('');
  expect(await runs(page)).toEqual([]);
});

test('a fragment can name a scenario and switch its faults off', async ({ page }) => {
  await open(page, `${LESSON}#v=1&seed=9&s=naive-reply-lost&f=`);
  const run = await nthRun(page, 1);
  expect(run.source).toBe('wasm');
  const lines = await played(page);
  expect(lines.every((l) => l.seed === '9')).toBe(true);
  // The naive scenario ran with its fault off: the reply is not lost, so no `drop` event.
  const dropped = await page.evaluate(() => {
    const el = document.querySelector('sd-player') as unknown as {
      player: {
        stepCount: number;
        timelineAt(i: number): {
          checked: { trace: { scenario: string; events: { kind: string }[] } };
        };
      };
    };
    const naive = el.player.timelineAt(1).checked.trace;
    return {
      scenario: naive.scenario,
      drops: naive.events.filter((e) => e.kind === 'drop').length,
    };
  });
  expect(dropped).toEqual({ scenario: 'naive-reply-lost', drops: 0 });
});

test('B1 has no module reference: it has no seed control, and the authored run plays', async ({
  page,
}) => {
  await open(page, `${B1}#v=1&seed=43`);
  await expect(page.locator('[data-wasm-src]')).toHaveCount(0);
  await expect(page.locator('[data-seed-control]')).toHaveCount(0);
  await expect(notice(page)).toHaveText(
    'This lesson cannot be re-run, so the link’s run is not shown. The default run is shown.',
  );
  expect(await runs(page)).toEqual([]);
  // The authored traces play: the player steps.
  await page.evaluate(async () => {
    const el = document.querySelector('sd-player') as unknown as {
      player: { step(): Promise<void> };
    };
    await el.player.step();
  });
});

// S3 of P0-84 (decision 1 of PR #264): a page with no module loads a stub, not the fragment
// parser, so any `#v=` link, valid or not, shows the one "cannot be re-run" sentence, never the
// invalid link's own sentence. Each case is a link the toy page answers with another sentence.
const NO_RERUN =
  'This lesson cannot be re-run, so the link’s run is not shown. The default run is shown.';
for (const hash of [
  '#v=2&seed=43',
  '#v=1&seed=abc',
  '#v=1&seed=1&s=naive-reply-lost&f=nope',
  '#v=1&x=1',
]) {
  test(`B1, invalid link ${hash}: the "cannot be re-run" sentence, nothing else`, async ({
    page,
  }) => {
    await open(page, `${B1}${hash}`);
    await expect(page.locator('[data-wasm-src]')).toHaveCount(0);
    await expect(notice(page)).toHaveText(NO_RERUN);
    expect(await runs(page)).toEqual([]);
    expect(await page.evaluate(() => (window as unknown as Seen).__csp)).toEqual([]);
  });
}

test('with no WebAssembly the control is disabled with its reason and the authored run plays', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'WebAssembly', { value: undefined, configurable: true });
  });
  await open(page, `${LESSON}#v=1&seed=43`);
  await openMore(page);
  await expect(seed(page)).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Re-run at this seed' })).toBeDisabled();
  await expect(page.locator('[data-seed-note]')).toHaveText(
    'This browser cannot run the simulation. You cannot change the seed.',
  );
  expect(await runs(page)).toEqual([]);
  expect((await played(page)).every((l) => l.seed === '42')).toBe(true);
  await page.evaluate(async () => {
    const el = document.querySelector('sd-player') as unknown as {
      player: { step(): Promise<void> };
    };
    await el.player.step();
  });
});

const hashOf = (page: Page, hash: string) =>
  page.evaluate((h) => {
    location.hash = h;
  }, hash);

test('after a re-run, a refused fragment shows the default run, not the old one', async ({
  page,
}) => {
  await open(page, `${LESSON}#v=1&seed=43`);
  expect((await nthRun(page, 1)).seed).toBe('43');
  expect((await played(page)).every((l) => l.seed === '43')).toBe(true);
  await hashOf(page, 'v=1&seed=7&s=no-such-scenario');
  await expect(notice(page)).toHaveText(/The default run is shown\.$/);
  const back = await nthRun(page, 2);
  expect(back).toMatchObject({ source: 'wasm', seed: null });
  // The default authored run is on screen and in the field; the old seed is gone.
  expect((await played(page)).every((l) => l.seed === '42')).toBe(true);
  await expect(seed(page)).toHaveValue('42');
});

test('Back to a URL with no fragment shows the default run and shares that run', async ({
  page,
}) => {
  await open(page, LESSON);
  await hashOf(page, 'v=1&seed=43');
  expect((await nthRun(page, 1)).seed).toBe('43');
  await expect(seed(page)).toHaveValue('43');
  await page.goBack();
  expect(page.url()).not.toContain('#');
  expect((await nthRun(page, 2)).seed).toBeNull();
  expect((await played(page)).every((l) => l.seed === '42')).toBe(true);
  await expect(seed(page)).toHaveValue('42');
  await expect(notice(page)).toHaveText('');
});

test('a hashchange to the state already shown re-runs nothing', async ({ page }) => {
  await open(page, `${LESSON}#v=1&seed=43`);
  await nthRun(page, 1);
  await page.evaluate(() => {
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
  // A real change afterwards proves the first event was handled and ignored.
  await hashOf(page, 'v=1&seed=44');
  expect((await nthRun(page, 2)).seed).toBe('44');
  expect(await runs(page)).toHaveLength(2);
});

test('the status line is a rendered, empty live region the field points at', async ({ page }) => {
  await open(page, LESSON);
  await openMore(page);
  const status = page.locator('[data-seed-status]');
  await expect(status).toHaveText('');
  expect(await status.evaluate((el) => getComputedStyle(el).display)).not.toBe('none');
  const describedby = (await seed(page).getAttribute('aria-describedby')) ?? '';
  expect(describedby.split(' ')).toContain(await status.evaluate((el) => el.id));
});

test('"f" typed in Seed goes to the field and opens nothing (A11Y-23)', async ({ page }) => {
  await open(page, LESSON);
  await openMore(page);
  await seed(page).focus();
  await page.keyboard.press('End');
  await page.keyboard.type('f');
  await expect(seed(page)).toHaveValue('42f');
  await expect(seed(page)).toBeFocused();
  await expect(page.locator('[data-deck-panel]')).toBeHidden();
});
