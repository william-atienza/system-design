// Browser test of compare mode (P1-24) on the built B1 page: key C turns it on only while the
// player has focus; naive and fixed play in lock-step from one transport bar, side B committing
// three frames after side A on every step; the strip matches both traces, and in each published lesson its count of violated invariants is that
// of the bars; the layout follows CMP-2 at
// 1280, 900 and 375 px with the document order of each (side by side from 768 px, P1-257); each bar has its own name and a side's
// violation is announced with its design's name; both themes and reduced motion, no axe violation.
// Captures for the PR are written when CMP_CAPTURES names a folder.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, fast, test } from '../support/fixtures.ts';
import { pressCompare, setCompare } from '../support/more.ts';
import { visualLessons } from '../support/visual.ts';

const B1 = '/en/lessons/b1-idempotency-keys/';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const THEMES = ['sheet', 'vault'] as const;
const WIDTHS = { wide: 1280, tabs: 375 } as const;
/** CMP-2: side by side from 768 px, tabs below. */
const LAYOUTS = [
  ['wide', 1280],
  ['wide', 900],
  ['tabs', 375],
] as const;
const CAPTURES = process.env['CMP_CAPTURES'];

async function open(page: Page, theme: (typeof THEMES)[number], width: number): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript((t) => {
    window.localStorage.setItem('sda-theme', t);
  }, theme);
  await page.emulateMedia({ colorScheme: theme === 'vault' ? 'dark' : 'light' });
  await page.goto(B1);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
}

/** Play the player from where it is to the end, and wait until both sides are still. */
async function playToEnd(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const el = document.querySelector('sd-player') as unknown as {
      player: { setSpeed(s: number): void; play(): Promise<void> };
    };
    el.player.setSpeed(2);
    await el.player.play();
  });
  await page.waitForFunction(() => {
    const el = document.querySelector('sd-player') as unknown as {
      compare: { side: { status: string } | null };
    };
    return el.compare.side?.status === 'finished';
  });
}

test('C turns compare mode on only with the player focused; the toggle button says its state', async ({
  page,
}) => {
  await open(page, 'sheet', WIDTHS.wide);
  const player = page.locator('sd-player');
  await page.locator('body').press('c');
  await expect(player).not.toHaveAttribute('data-compare');
  await page.getByRole('button', { name: 'Next', exact: true }).focus();
  await page.keyboard.press('c');
  await expect(player).toHaveAttribute('data-compare', 'wide');
  const button = page.getByRole('button', { name: 'Compare', exact: true });
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('status').filter({ hasText: 'Compare mode on' })).toHaveText(
    'Compare mode on. Compare: Naive design and Fixed design.',
  );
  // The selector is a field: C there does not leave compare mode.
  await page.getByRole('combobox', { name: 'Design A' }).focus();
  await page.keyboard.press('c');
  await expect(player).toHaveAttribute('data-compare', 'wide');
  await button.click();
  await expect(player).not.toHaveAttribute('data-compare');
  await expect(button).toHaveAttribute('aria-pressed', 'false');
});

for (const motion of ['no-preference', 'reduce'] as const) {
  test(`naive and fixed play in lock-step: B commits after A, never in the same frame: ${motion}`, async ({
    page,
  }) => {
    // Reduced motion holds each step 2 s of active playback (A11Y-6), 19 steps at speed 2.
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: motion });
    await open(page, 'sheet', WIDTHS.wide);
    await setCompare(page);
    const result = await page.evaluate(async () => {
      type P = {
        position: number;
        stepCount: number;
        on(t: string, f: (d: { index: number }) => void): () => void;
        play(): Promise<void>;
        setSpeed(s: number): void;
      };
      const el = document.querySelector('sd-player') as unknown as {
        player: P;
        compare: { side: (P & { status: string }) | null };
      };
      const side = el.compare.side;
      if (!side) throw new Error('no side B');
      // Frames counted by the document timeline, as the clock's frame queue counts them.
      let frame = 0;
      const count = (): void => {
        frame += 1;
        requestAnimationFrame(count);
      };
      requestAnimationFrame(count);
      const at = { a: [] as number[], b: [] as number[] };
      el.player.on('step-start', ({ index }) => (at.a[index] = frame));
      side.on('step-start', ({ index }) => (at.b[index] = frame));
      el.player.setSpeed(2);
      await el.player.play();
      while (side.status !== 'finished') await new Promise((r) => requestAnimationFrame(r));
      return { at, steps: el.player.stepCount, a: el.player.position, b: side.position };
    });
    expect(result.a).toBe(result.steps);
    expect(result.b).toBe(result.steps);
    for (let i = 0; i < result.steps; i++) {
      const a = result.at.a[i] ?? -1;
      const b = result.at.b[i] ?? -1;
      expect(a, `A starts step ${String(i)}`).toBeGreaterThanOrEqual(0);
      expect(b, `B starts step ${String(i)} in a later frame than A`).toBeGreaterThan(a);
    }
  });
}

/** What one side shows: the rows of its bar, and its cell in the invariant row of the strip. */
interface Side {
  readonly bar: string[];
  readonly cell: string;
}

for (const { id } of visualLessons())
  test(`the strip counts the violated rows of the bars: ${id}`, async ({ page }) => {
    await page.setViewportSize({ width: WIDTHS.wide, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`/en/lessons/${id}/`);
    const mount = page.locator('[data-player-mount]');
    await expect(mount).toHaveAttribute('data-state', 'ready');
    // The toy lesson has one design, so its page has no compare mode.
    if ((await mount.getAttribute('data-compare')) === null) {
      expect(id).toBe('toy-request-response');
      return;
    }
    await setCompare(page);
    // Each design, at each step. The bar and the strip draw in the frames after a seek.
    const seen = await page.evaluate(async () => {
      const el = document.querySelector('sd-player') as unknown as HTMLElement & {
        player: { stepCount: number };
        seek(p: number): void;
        compare: { choose(k: 0 | 1, scenario: string): void };
      };
      const settle = async (): Promise<void> => {
        for (let i = 0; i < 6; i++) await new Promise((r) => requestAnimationFrame(r));
      };
      const options = [...(el.querySelector('select')?.options ?? [])].map((o) => o.value);
      const all: { at: string; sides: { bar: string[]; cell: string }[]; diff: string }[] = [];
      for (const design of options) {
        el.compare.choose(0, design);
        for (let p = 0; p <= el.player.stepCount; p++) {
          el.seek(p);
          await settle();
          const cells = [...el.querySelectorAll('.ls-cmp-strip tbody tr:last-child td')].map(
            (c) => c.textContent,
          );
          const sides = [...el.querySelectorAll('.ls-cmp-side')].map((s, k) => ({
            bar: [...s.querySelectorAll<HTMLElement>('.ls-inv[data-status]')].map(
              (r) => r.dataset['status'] ?? '',
            ),
            cell: cells[k] ?? '',
          }));
          all.push({ at: `${design}, position ${String(p)}`, sides, diff: cells[2] ?? '' });
        }
      }
      return { options: options.length, all };
    });
    expect(seen.options).toBeGreaterThanOrEqual(2);
    const count = ({ bar }: Side): number => bar.filter((s) => s === 'violated').length;
    const words = (s: Side): string =>
      s.bar.every((r) => r === 'unknown')
        ? 'Not checked yet'
        : count(s)
          ? `${String(count(s))} violated`
          : 'Holds';
    let violated = 0;
    for (const { at, sides, diff } of seen.all) {
      const [a, b] = sides;
      if (!a || !b) throw new Error(`${at}: compare mode has no two sides`);
      expect(a.bar.length, at).toBeGreaterThan(0);
      expect([a.cell, b.cell], at).toEqual([words(a), words(b)]);
      const d = count(b) - count(a);
      expect(diff, at).toBe(
        d === 0 ? 'Same' : `${d > 0 ? '+' : '\u2212'}${String(Math.abs(d))} violated`,
      );
      violated += count(a) + count(b);
    }
    // A1 is the only lesson with no broken rule. In each other lesson the test must see one.
    expect(violated > 0, 'a run of the lesson violates a rule').toBe(!id.startsWith('a1-'));
  });

test('the strip matches both traces at the end of the run', async ({ page }) => {
  await open(page, 'sheet', WIDTHS.wide);
  await fast(page);
  await setCompare(page);
  await playToEnd(page);
  const strip = page.getByRole('table', { name: /Compare: Naive design and Fixed design/ });
  await expect(strip.getByRole('row', { name: /Latency/ })).toContainText(
    /2\s110 ms.*2\s050 ms.*60 ms/,
  );
  await expect(strip.getByRole('row', { name: /Messages/ })).toContainText(
    '12 messages10 messages',
  );
  await expect(strip.getByRole('row', { name: /Storage writes/ })).toContainText(
    '8 writes6 writes',
  );
  await expect(strip.getByRole('row', { name: /Invariants/ })).toContainText('1 violatedHolds');
  // Each bar has its own name (#164), and the naive side's violation is said with its name.
  await expect(page.getByRole('region', { name: 'Invariants: Naive design' })).toContainText(
    'Violated · 240.00 EUR',
  );
  await expect(page.getByRole('region', { name: 'Invariants: Fixed design' })).toContainText(
    'Holds',
  );
  await expect(page.getByRole('alert').filter({ hasText: 'Naive design: ' })).toHaveCount(1);
});

for (const width of [WIDTHS.tabs, 360, 320])
  test(`at ${String(width)} px a word of the strip breaks only below 360 px, at a soft hyphen`, async ({
    page,
  }) => {
    await open(page, 'sheet', width);
    await setCompare(page);
    const words = await page.locator('.ls-cmp-strip th').evaluateAll((cells) =>
      cells.flatMap((cell) => {
        const text = cell.firstChild;
        if (!text?.textContent?.includes('\u00ad')) return [];
        const value = text.textContent;
        const top = (i: number): number => {
          const range = document.createRange();
          range.setStart(text, i);
          range.setEnd(text, i + 1);
          // The first character of a line also has an empty box at the end of the line before.
          return Array.from(range.getClientRects()).at(-1)?.top ?? 0;
        };
        const bad = Array.from(value).flatMap((c, i) =>
          i > 0 && c !== '\u00ad' && value[i - 1] !== '\u00ad' && top(i) > top(i - 1) + 4
            ? [value.slice(0, i)]
            : [],
        );
        const broken = top(value.length - 1) > top(0) + 4;
        return [{ word: value.replaceAll('\u00ad', ''), bad, broken }];
      }),
    );
    expect(words.map(({ word, bad }) => ({ word, bad }))).toEqual([
      { word: 'Difference', bad: [] },
      { word: 'Messages', bad: [] },
      { word: 'Invariants', bad: [] },
    ]);
    if (width >= 360) expect(words.filter((w) => w.broken)).toEqual([]);
  });

for (const theme of THEMES) {
  for (const motion of ['no-preference', 'reduce'] as const) {
    for (const [layout, width] of LAYOUTS) {
      test(`layout ${layout} at ${String(width)} px: order, names, axe: ${theme} ${motion}`, async ({
        page,
      }) => {
        await page.emulateMedia({ reducedMotion: motion });
        await open(page, theme, width);
        await pressCompare(page);
        const player = page.locator('sd-player');
        await expect(player).toHaveAttribute('data-compare', layout);
        // CMP-11: the document order is the visual order of the layout.
        const order = await player
          .locator('.ls-stage')
          .evaluate((el) =>
            [...el.children]
              .map((c) =>
                c.matches('.ls-cmp-side')
                  ? `side-${c.getAttribute('data-side') ?? ''}`
                  : c.matches('.ls-cmp-strip')
                    ? 'strip'
                    : c.matches('.ls-cmp-summary')
                      ? 'summary'
                      : c.matches('.ls-cmp-tabs')
                        ? 'tabs'
                        : '',
              )
              .filter(Boolean),
          );
        expect(order).toEqual(
          layout === 'wide'
            ? ['side-a', 'side-b', 'strip']
            : ['tabs', 'side-a', 'side-b', 'summary'],
        );
        await expect(page.getByRole('region', { name: 'Naive design', exact: true })).toBeVisible();
        if (layout === 'tabs') {
          // One scene at a time, then the deck, then the summary, which holds the strip and both bars.
          await expect(
            page.getByRole('region', { name: 'Fixed design', exact: true }),
          ).toBeHidden();
          await expect(page.locator('.ls-cmp-summary .ls-inv-bar')).toHaveCount(2);
          await page.getByRole('button', { name: 'Fixed design', exact: true }).click();
          await expect(
            page.getByRole('region', { name: 'Fixed design', exact: true }),
          ).toBeVisible();
          await expect(
            page.getByRole('region', { name: 'Naive design', exact: true }),
          ).toBeHidden();
        } else {
          await expect(
            page.getByRole('region', { name: 'Fixed design', exact: true }),
          ).toBeVisible();
        }
        await page.evaluate(() => {
          const el = document.querySelector('sd-player') as unknown as {
            player: { stepCount: number; seek(p: number): void };
          };
          el.player.seek(el.player.stepCount);
        });
        await page.waitForFunction(() =>
          document.getAnimations().every((a) => a.playState !== 'running'),
        );
        if (CAPTURES && layout !== 'tabs' ? true : CAPTURES !== undefined) {
          await page.screenshot({
            path: `${String(CAPTURES)}/compare-${layout}-${String(width)}-${theme}-${motion}.png`,
            fullPage: true,
          });
        }
        const axe = await new AxeBuilder({ page }).withTags(TAGS).include('sd-player').analyze();
        expect(axe.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
      });
    }
  }
}

test('a selector picks another design; picking the other side’s design swaps the sides', async ({
  page,
}) => {
  await open(page, 'sheet', WIDTHS.wide);
  await pressCompare(page);
  await page
    .getByRole('combobox', { name: 'Design B' })
    .selectOption('unique-reference-reply-lost');
  await expect(
    page.getByRole('region', { name: 'Unique reference design', exact: true }),
  ).toBeVisible();
  await page
    .getByRole('combobox', { name: 'Design A' })
    .selectOption('unique-reference-reply-lost');
  await expect(page.getByRole('combobox', { name: 'Design A' })).toHaveValue(
    'unique-reference-reply-lost',
  );
  await expect(page.getByRole('combobox', { name: 'Design B' })).toHaveValue('naive-reply-lost');
  // Leaving restores the lesson's own runs at the same step.
  await pressCompare(page);
  const scenarios = await page.evaluate(() => {
    const el = document.querySelector('sd-player') as unknown as {
      player: { traces: { scenario: string }[] };
    };
    return el.player.traces.length;
  });
  expect(scenarios).toBeGreaterThan(2);
});

test('at 320 px compare mode does not scroll sideways (A11Y-30)', async ({ page }) => {
  await open(page, 'sheet', 320);
  await pressCompare(page);
  await expect(page.locator('sd-player')).toHaveAttribute('data-compare', 'tabs');
  for (const position of [0, 5]) {
    const over = await page.evaluate((p) => {
      (document.querySelector('sd-player') as unknown as { seek(n: number): void }).seek(p);
      const root = document.documentElement;
      return root.scrollWidth - root.clientWidth;
    }, position);
    expect(over, `position ${String(position)}`).toBe(0);
  }
});

// The mode is a script of its own, which loads at the first press (ADR-014).
const MODE = '**/_astro/mode.*.js';
const FAILED = 'Compare mode did not load. Load the page again.';
/** Holds the script of the mode back until the result is called. */
async function holdMode(page: Page): Promise<() => void> {
  let go = (): void => undefined;
  const free = new Promise<void>((resolve) => {
    go = resolve;
  });
  await page.route(MODE, async (route) => {
    await free;
    await route.continue();
  });
  return () => {
    go();
  };
}
const loaded = (page: Page): string[] => {
  const seen: string[] = [];
  page.on('request', (r) => {
    if (/\/_astro\/mode\./.test(r.url())) seen.push(r.url());
  });
  return seen;
};

for (const [name, width] of [
  ['the button in the deck', 1280],
  ['the entry in "More"', 375],
] as const)
  test(`first press: ${name} opens the mode, and two presses in a slow load are one`, async ({
    page,
  }) => {
    const seen = loaded(page);
    const go = await holdMode(page);
    await open(page, 'sheet', width);
    const player = page.locator('sd-player');
    // The region is in the page, empty, before the mode writes its first text.
    const region = page.locator('[data-compare-status]');
    await expect(region).toHaveText('');
    expect(seen).toEqual([]);
    await pressCompare(page);
    const focused = page.locator(':focus');
    const at = await focused.getAttribute('data-control');
    await pressCompare(page);
    await page.locator('[data-control="play"]').focus();
    await page.keyboard.press('c');
    await expect(player).not.toHaveAttribute('data-compare');
    go();
    await expect(player).toHaveAttribute('data-compare', width < 768 ? 'tabs' : 'wide');
    await expect(region).toHaveText('Compare mode on. Compare: Naive design and Fixed design.');
    await expect(page.locator('sd-player [data-compare-status]')).toHaveCount(1);
    // The focus stays where the reader has it: also when the parts move.
    await expect(page.locator('[data-control="play"]')).toBeFocused();
    if (width < 640) expect(at).toBe('more');
    expect(seen).toHaveLength(1);
    // After the load each press acts at once.
    await page.keyboard.press('c');
    await expect(player).not.toHaveAttribute('data-compare');
    await expect(region).toHaveText('Compare mode off.');
    await page.keyboard.press('c');
    await expect(player).toHaveAttribute('data-compare', /wide|tabs/);
    expect(seen).toHaveLength(1);
  });

for (const width of [WIDTHS.wide, WIDTHS.tabs])
  test(`first press: a script that does not load leaves a sentence in view: ${String(width)} px`, async ({
    page,
  }) => {
    await page.route(MODE, (route) => route.abort());
    await open(page, 'sheet', width);
    const next = page.locator('[data-control="next"]');
    await next.focus();
    await page.keyboard.press('c');
    const notice = page.locator('[data-player-notice]');
    await expect(notice).toHaveText(FAILED);
    await expect(notice).toBeInViewport({ ratio: 1 });
    await expect(notice).toHaveAttribute('role', 'status');
    await expect(next).toBeFocused();
    await expect(page.locator('[data-compare-toggle]').first()).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    if (CAPTURES)
      await page.screenshot({ path: `${CAPTURES}/compare-failed-${String(width)}.png` });
    await next.press('Enter');
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (document.querySelector('sd-player') as unknown as { player: { position: number } })
              .player.position,
        ),
      )
      .toBe(1);
    // The next press tries again. In Chromium it works. A new load of the page works in each browser.
    await page.unroute(MODE);
    await next.press('c');
    await expect(page.locator('sd-player')).toHaveAttribute('data-compare', /wide|tabs/);
    await expect(notice).toHaveText('');
    await page.reload();
    await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
    await expect(notice).toHaveText('');
    await pressCompare(page);
    await expect(page.locator('sd-player')).toHaveAttribute('data-compare', /wide|tabs/);
  });

// CMP-13 (#404). The last step of each run is written by hand from the goldens: G3 naive 6, fixed 11;
// G4 naive 5, fixed 4.
for (const width of [1280, 768, 375, 320])
  test(`a run that has not ended has a mark, and the strip does not move: ${String(width)} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const [url, ends] of [
      ['/en/lessons/g3-active-passive-disaster-recovery/', [6, 11]],
      ['/en/lessons/g4-active-active-regions/', [5, 4]],
    ] as const) {
      await page.goto(url);
      await setCompare(page);
      const heads = page.locator('.ls-cmp-strip thead th');
      const height = async () => (await heads.first().boundingBox())?.height ?? 0;
      let before = 0;
      for (const step of [1, 4, 5, 6, 8, 10, 11, 12]) {
        await page.evaluate((n) => {
          (document.querySelector('sd-player') as unknown as { seek(n: number): void }).seek(n);
        }, step);
        for (const [k, name] of ['Naive design', 'Fixed design'].entries()) {
          const ended = step >= (ends[k] ?? 0);
          const head = heads.nth(k + 1);
          await expect(head).toHaveAccessibleName(`${name} ${ended ? 'Ended' : 'Not ended'}`);
          // The sign: a full disc, or a disc that is half clear.
          const sign = await head
            .locator('.ls-cmp-mark')
            .evaluate((el) => getComputedStyle(el, '::before').backgroundImage);
          expect(sign.includes('50%'), `${url} step ${String(step)}`).toBe(!ended);
        }
        const now = await height();
        if (before) expect(now, `${url} step ${String(step)}`).toBe(before);
        before = now;
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      ).toBe(0);
    }
  });

test('the mark of a part run is clear in both themes and in forced colours', async ({ page }) => {
  for (const theme of [...THEMES, 'forced'] as const) {
    await page.emulateMedia({ forcedColors: theme === 'forced' ? 'active' : 'none' });
    await open(page, theme === 'forced' ? 'sheet' : theme, WIDTHS.wide);
    await setCompare(page);
    const mark = page.locator('.ls-cmp-mark').first();
    await expect(mark).toHaveText('Not ended');
    const [word, edge] = await mark.evaluate((el) => {
      const s = getComputedStyle(el, '::before');
      return [getComputedStyle(el).color, s.borderTopColor, s.borderTopWidth];
    });
    expect(edge).toBe(word);
    const axe = await new AxeBuilder({ page }).include('.ls-cmp-strip').withTags(TAGS).analyze();
    expect(axe.violations).toEqual([]);
  }
});
