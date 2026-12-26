// The hop list and the run meters (P1-153; LSN-8, LSN-9) in real Chromium. The expected rows are
// the golden traces' messages. Covers: newest first and at most five; a lost message has a cross
// and the word "lost"; seek back, Restart and replay; a step in play shows only when it ends;
// compare mode; no live region; a new row moves nothing below the list; 375 px and 200% zoom;
// both themes with axe; reduced motion; no script. Captures are written when HOPS_CAPTURES names
// a folder.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';
import { pressCompare } from '../support/more.ts';

const B1 = '/en/lessons/b1-idempotency-keys/';
const TOY = '/en/lessons/toy-request-response/';
const LESSONS = {
  a1: '/en/lessons/a1-anatomy-of-a-payment-request/',
  a2: '/en/lessons/a2-timeouts-retries-unknown-outcome/',
  b1: B1,
};
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const CAPTURES = process.env['HOPS_CAPTURES'];

/** B1 at step 4: the naive design loses the reply to the app. */
const LOST = [
  '06 API gateway → Mobile app PAID 120.00 EUR lost',
  '05 Payments service → API gateway PAID 120.00 EUR 5 ms',
  '04 Core banking ledger → Payments service OK 30 ms',
  '03 Payments service → Core banking ledger DEBIT 120.00 EUR 30 ms',
  '02 API gateway → Payments service PAY 120.00 EUR 5 ms',
];
const FIRST = ['01 Mobile app → API gateway PAY 120.00 EUR 20 ms'];

async function open(page: Page, url = B1, width = 1280, height = 800): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.goto(url);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
  await expect(page.locator('[data-hops]')).toBeVisible();
}

const seek = (page: Page, position: number) =>
  page.evaluate((p) => {
    (document.querySelector('sd-player') as HTMLElement & { seek(n: number): void }).seek(p);
  }, position);

const rows = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-hops] li[data-row]:not([hidden])')].map((li) =>
      [...li.querySelectorAll('[data-t]')].map((c) => c.textContent).join(' '),
    ),
  );
const meters = (page: Page) => page.locator('[data-hops] .meter-value');
const shares = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-hops] rect')].map((r) => r.getAttribute('transform')),
  );
/** The height of the block: a new row must not move what comes after it. */
const height = async (page: Page) => (await page.locator('[data-hops]').boundingBox())?.height;

test('seek, back, Restart and replay show only the messages of the steps played', async ({
  page,
}) => {
  await open(page);
  const empty = page.getByText('This run has no messages yet.');
  await expect(empty).toBeVisible();
  await expect.poll(() => rows(page)).toEqual([]);
  await expect(meters(page)).toHaveText(['0 ms', '0', '0.00 EUR']);
  const before = await height(page);

  await seek(page, 4);
  await expect.poll(() => rows(page)).toEqual(LOST);
  await expect(empty).toBeHidden();
  await expect(meters(page)).toHaveText(['2\u202f000 ms', '6', '120.00 EUR']);
  expect((await shares(page))[2]).toBe('scale(0.5 1)');
  const lost = page.locator('[data-hops] li[data-lost]');
  await expect(lost).toHaveCount(1);
  await expect(lost.locator('svg')).toBeVisible();
  expect(await height(page)).toBe(before);

  await seek(page, 1);
  await expect.poll(() => rows(page)).toEqual(FIRST);
  await expect(meters(page)).toHaveText(['20 ms', '1', '0.00 EUR']);

  await page.locator('sd-player [data-control="restart"]').click();
  await expect.poll(() => rows(page)).toEqual([]);
  await expect(meters(page)).toHaveText(['0 ms', '0', '0.00 EUR']);
  expect(await shares(page)).toEqual(['scale(0 1)', 'scale(0 1)', 'scale(0 1)']);

  await seek(page, 4);
  await expect.poll(() => rows(page)).toEqual(LOST);
  expect(await height(page)).toBe(before);
});

test('the word "lost" sits on the baseline of its row', async ({ page }) => {
  await open(page);
  await seek(page, 4);
  await expect.poll(() => rows(page)).toEqual(LOST);
  // The same font and line height, so the same bottom means the same baseline. A new row drops 6 px
  // as it fades in (M14), so the two places are read in one task: the row moves between two reads.
  const [word, what] = await page.evaluate(() =>
    ['.hop-end [data-t]', '.hop-what'].map(
      (part) =>
        document.querySelector(`[data-hops] li[data-lost] ${part}`)?.getBoundingClientRect().bottom,
    ),
  );
  expect(word).toBeGreaterThan(0);
  expect(Math.abs((word ?? 0) - (what ?? 0))).toBeLessThan(1);
});

test('the toy page has no hop list and no meters', async ({ page }) => {
  await page.goto(TOY);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
  await expect(page.locator('[data-hops]')).toHaveCount(0);
});

test('a step in play shows its messages when it ends', async ({ page }) => {
  await open(page);
  await page.locator('sd-player [data-control="next"]').click();
  // In the same task as the step's start, the list is as it was.
  expect(await rows(page)).toEqual([]);
  await expect.poll(() => rows(page)).toEqual(FIRST);
});

test('compare mode shows the run of design A, and says so', async ({ page }) => {
  await open(page);
  await seek(page, 4);
  await expect.poll(() => rows(page)).toEqual(LOST);
  const tags = page.getByText('Design A only');
  const headings = page.locator('[data-hops] h2');
  await expect(tags).toHaveCount(2);
  for (const tag of await tags.all()) await expect(tag).toBeHidden();
  await pressCompare(page);
  await expect(headings).toHaveText([/Design A only/, /Design A only/]);
  for (const tag of await tags.all()) await expect(tag).toBeVisible();
  await seek(page, 2);
  await expect
    .poll(async () => (await rows(page))[0])
    .toBe('03 Payments service → Core banking ledger DEBIT 120.00 EUR 30 ms');
  await pressCompare(page);
  for (const tag of await tags.all()) await expect(tag).toBeHidden();
  await expect.poll(async () => (await rows(page)).length).toBe(3);
});

/** All animations but one that has ended on the scene: the scene camera holds its view with it. */
const unfinished = (): number =>
  document
    .getAnimations()
    .filter(
      (a) =>
        a.playState !== 'finished' ||
        !(a.effect as KeyframeEffect | null)?.target?.matches('.ls-scene'),
    ).length;

test('no live region, and nothing runs at rest', async ({ page }) => {
  await open(page);
  await seek(page, 4);
  await expect.poll(() => rows(page)).toEqual(LOST);
  await expect(page.locator('[data-hops] :is([aria-live], [role="status"])')).toHaveCount(0);
  await expect.poll(() => page.evaluate(unfinished), { timeout: 5_000 }).toBe(0);
});

/** The stylesheet and script animations of the hop list and meters on a seek to step 4. */
const played = (page: Page) =>
  page.evaluate(async () => {
    const seen: string[] = [];
    const animate = Object.getOwnPropertyDescriptor(Element.prototype, 'animate')
      ?.value as Element['animate'];
    Element.prototype.animate = function (frames, options) {
      if (this.closest('[data-hops]')) seen.push(JSON.stringify(frames));
      return animate.call(this, frames, options);
    };
    document.querySelector('[data-hops]')?.addEventListener('animationstart', (e) => {
      seen.push((e as AnimationEvent).animationName);
    });
    (document.querySelector('sd-player') as HTMLElement & { seek(n: number): void }).seek(4);
    await new Promise((done) => setTimeout(done, 500));
    return seen;
  });

test('full motion: each new row drops in, and no bar animates', async ({ page }) => {
  await open(page);
  const moved = await played(page);
  expect(moved.filter((f) => f === 'hop-in')).toHaveLength(5);
  expect(moved.filter((f) => f.includes('scaleX') || f.includes('scale('))).toEqual([]);
});

test('a new message moves one row to the top, and only that row drops in', async ({ page }) => {
  await open(page);
  await seek(page, 4);
  await expect.poll(() => rows(page)).toEqual(LOST);
  await seek(page, 2);
  await expect.poll(async () => (await rows(page)).length).toBe(3);
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState === 'finished'),
  );
  // Step 4 adds three messages to the three of step 2.
  const moved = await played(page);
  expect(moved.filter((f) => f === 'hop-in')).toHaveLength(3);
});

test('reduced motion: a row only fades, and the bars do not move', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  const moved = await played(page);
  expect(moved.filter((f) => f === 'hop-fade')).toHaveLength(5);
  expect(moved.filter((f) => /hop-in|scaleX|scale\(|translate/.test(f))).toEqual([]);
});

for (const [name, url] of Object.entries(LESSONS)) {
  // 640 by 400 px is a 1280 by 800 window at 200% zoom.
  for (const [width, tall] of [
    [375, 800],
    [640, 400],
  ] as const) {
    test(`${name} at ${String(width)} px: rows fit, and a new row moves nothing below`, async ({
      page,
    }) => {
      await open(page, url, width, tall);
      const before = await height(page);
      const count = await page.evaluate(
        () =>
          (document.querySelector('sd-player') as HTMLElement & { player: { stepCount: number } })
            .player.stepCount,
      );
      await seek(page, count);
      await expect.poll(async () => (await rows(page)).length).toBeGreaterThan(1);
      expect(await height(page)).toBe(before);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBe(0);
    });
  }

  test(`${name} at 1280 by 800: the deck's row of controls stays whole at load`, async ({
    page,
  }) => {
    await open(page, url);
    const box = await page.locator('.ls-controls').boundingBox();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(800);
  });
}

for (const theme of ['light', 'dark'] as const) {
  test(`axe finds nothing in the hop list and meters (${theme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await open(page);
    await seek(page, 4);
    await expect.poll(() => rows(page)).toEqual(LOST);
    const found = await new AxeBuilder({ page }).withTags(TAGS).include('[data-hops]').analyze();
    expect(found.violations).toEqual([]);
  });
}

test('without script, the hop list and the meters do not show', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL: baseURL ?? '' });
  const page = await context.newPage();
  await page.goto(B1);
  await expect(page.locator('[data-hops]')).toBeHidden();
  await context.close();
});

if (CAPTURES !== undefined) {
  for (const name of ['a1', 'a2', 'b1'] as const) {
    for (const width of [1280, 768, 375]) {
      for (const theme of ['light', 'dark'] as const) {
        for (const motion of ['no-preference', 'reduce'] as const) {
          test(`capture ${name} ${String(width)} ${theme} ${motion}`, async ({ page }) => {
            await page.emulateMedia({ colorScheme: theme, reducedMotion: motion });
            await open(page, LESSONS[name], width);
            await seek(page, 4);
            await expect.poll(async () => (await rows(page)).length).toBeGreaterThan(1);
            await page.waitForFunction(() =>
              document.getAnimations().every((a) => a.playState === 'finished'),
            );
            const id = `${name}-${String(width)}-${theme === 'dark' ? 'vault' : 'sheet'}-${motion === 'reduce' ? 'reduced' : 'motion'}`;
            await page.locator('[data-hops]').screenshot({ path: `${CAPTURES}/${id}-hops.png` });
            await page.screenshot({ path: `${CAPTURES}/${id}-page.png`, fullPage: true });
          });
        }
      }
    }
  }
}
