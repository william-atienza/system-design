// The B1 Idempotency keys page in real Chromium (P1-18.B1, #147, #168). B1 is published as
// `unreviewed`, so its badge shows on the page; each part plays its own scenario (naive on the
// good day, the break with its lost reply, the keyed fix); the stakes step plays `naive-happy`, so
// no key tag shows before the `key-sent` card (#161); the invariant bar turns red at the break
// with the INV-5 sentence and holds at the fix, in both themes and under reduced motion; and the
// page has no axe violation at 1280, 768 and 375 px. The page plays build-time traces: it makes no
// request and loads no module.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { companionTests } from '../support/companions.ts';
import { expect, fast, test } from '../support/fixtures.ts';

const PAGE = '/en/lessons/b1-idempotency-keys/';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const THEMES = ['sheet', 'vault'] as const;
const MOTION = ['no-preference', 'reduce'] as const;
const WIDTHS = [1280, 768, 375] as const;
const SENTENCE =
  'Customer charged exactly once: violated. 240.00 EUR, expected 120.00 EUR (+120.00 EUR).';
/** The row's value line (INV-3): the label is said once, above it. */
const VALUE_LINE = /Violated · 240\.00 EUR, expected 120\.00 EUR \(\+120\.00 EUR\)/;

/** Each step of the lesson, in order, with the scenario its part plays (lesson.toml). */
const PLAYS: readonly (readonly [id: string, scenario: string])[] = [
  ['stakes', 'naive-happy'],
  ['one-tap', 'naive-happy'],
  ['good-day', 'naive-happy'],
  ['reply-lost', 'naive-reply-lost'],
  ['charged-twice', 'naive-reply-lost'],
  ['key-sent', 'keyed-reply-lost'],
  ['key-inserted', 'keyed-reply-lost'],
  ['reply-stored', 'keyed-reply-lost'],
  ['replayed', 'keyed-reply-lost'],
  ['alt-unique-reference', 'unique-reference-reply-lost'],
  ['alt-dedupe-window', 'unique-reference-reply-lost'],
  ['costs', 'keyed-reply-lost'],
];
/** The position that shows the end of a step: `step index + 1` (the player counts steps done). */
const at = (id: string): number => {
  const index = PLAYS.findIndex(([step]) => step === id);
  if (index < 0) throw new Error(`no step ${id}`);
  return index + 1;
};

async function open(page: Page, theme: (typeof THEMES)[number] = 'sheet'): Promise<void> {
  await page.addInitScript((t) => {
    window.localStorage.setItem('sda-theme', t);
  }, theme);
  await page.emulateMedia({ colorScheme: theme === 'vault' ? 'dark' : 'light' });
  await page.goto(PAGE);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await fast(page);
}

/** Show the scene after `position` steps, then wait for any fade to settle. */
async function seek(page: Page, position: number): Promise<void> {
  await page.evaluate((to) => {
    (document.querySelector('sd-player') as unknown as { seek(p: number): void }).seek(to);
  }, position);
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== 'running'),
  );
}

async function scenario(page: Page): Promise<string | null> {
  return page.evaluate(
    () =>
      (document.querySelector('sd-player') as unknown as { player: { scenario: string | null } })
        .player.scenario,
  );
}

/** The `charged-once` row of the bar. */
const row = (page: Page) => page.locator('.ls-inv[data-status]').first();

test('the page shows the unreviewed badge, the player and the steps', async ({
  page,
  external,
}) => {
  await open(page);
  const badge = page.locator('.lesson-head .badge[data-status="unreviewed"]');
  await expect(badge).toBeVisible();
  await expect(badge).toContainText('Review status:');
  await expect(badge).toContainText('Unreviewed');
  await expect(page.locator('h1')).toHaveText('Idempotency keys');
  await expect(page.locator('.lesson-steps .step')).toHaveCount(19);
  await expect(page.locator('.player-fallback')).toHaveCount(0);
  // Build-time traces only: no module reference, no .wasm, no request off the site (ruling 4).
  const mount = page.locator('[data-player-mount]');
  expect(await mount.evaluate((el) => Object.keys(el.dataset).sort())).toEqual([
    // The lesson has two designs or more: compare mode (P1-24).
    'camera',
    'compare',
    'lang',
    'lesson',
    'playerMount',
    'scenario',
    'scenarios',
    'sprite',
    // Schema 1.2 (P1-146): the stage labels of the steps.
    'stages',
    'state',
    'trace',
  ]);
  expect(external).toEqual([]);
});

test('naive, break and fix each play their own scenario', async ({ page }) => {
  await open(page);
  expect(await scenario(page)).toBe('naive-happy');
  for (const [id, expected] of PLAYS) {
    await seek(page, at(id));
    expect(await scenario(page), `step ${id}`).toBe(expected);
  }
});

test('no key tag shows before the key-sent card; the card owns its key', async ({ page }) => {
  // Under reduced motion each step rests with its packets and tags, so the tags can be read.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  const keyTags = page.locator('sd-player .ls-tag--key');
  for (const id of ['stakes', 'one-tap', 'good-day', 'reply-lost', 'charged-twice']) {
    await seek(page, at(id));
    await expect(keyTags, `step ${id}`).toHaveCount(0);
  }
  await seek(page, at('key-sent'));
  await expect(keyTags.first()).toHaveText('k:1578');
  // The run value of the key (#173): at the default seed the card says what the run carries.
  await expect(page.locator('sd-player .ls-card')).toContainText('such as k-1578.');
  await expect(page.locator('sd-player [aria-live="polite"]')).toContainText(
    'Now showing the fixed design. Step 6 of 19.',
  );
});

test('the transport crosses from the good day to the break and to the fix', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await seek(page, at('good-day'));
  const next = page.locator('sd-player [data-control="next"]');
  const polite = page.locator('sd-player [aria-live="polite"]');
  await next.focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => scenario(page)).toBe('naive-reply-lost');
  await expect(polite).toContainText('Now showing the naive design');
  await expect(next).toBeFocused();
  await seek(page, at('charged-twice'));
  await page.keyboard.press('Enter');
  await expect.poll(() => scenario(page)).toBe('keyed-reply-lost');
  await expect(polite).toContainText('Now showing the fixed design. Step 6 of 19.');
});

test('the alternatives name their own design and show the refusal on Payments service', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await seek(page, at('replayed'));
  const next = page.locator('sd-player [data-control="next"]');
  const polite = page.locator('sd-player [aria-live="polite"]');
  await next.focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => scenario(page)).toBe('unique-reference-reply-lost');
  await expect(polite).toContainText('Now showing the unique reference design. Step 10 of 19.');
  await expect(polite).not.toContainText('naive design');
  await expect(page.locator('sd-player [data-id="node:payments"]')).toHaveAttribute(
    'aria-label',
    /state: rejected$/,
  );
  await expect(page.locator('sd-player [data-id="chip:payments"]')).toContainText('REJECTED');
});

// Forced colours: a stamp's number is CanvasText, so its ring must be Canvas, whatever the theme and
// the colour scheme (white on white with a dark palette and the Sheet theme).
for (const theme of THEMES) {
  for (const scheme of ['light', 'dark'] as const) {
    test(`stamp numbers are readable on their ring in forced colours: ${theme} ${scheme}`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'active' });
      await open(page, theme);
      await page.emulateMedia({ colorScheme: scheme });
      // Reply lost (first stamps) and charged twice (the seventh stamp, position 5) both sit on a ring.
      const rings: string[] = [];
      for (const id of ['reply-lost', 'charged-twice']) {
        await seek(page, at(id));
        const paint = await page.evaluate(() => {
          const fill = (sel: string): string[] =>
            [...document.querySelectorAll(`sd-player ${sel}`)].map((e) => getComputedStyle(e).fill);
          return { text: fill('.ls-stamp__text'), ring: fill('.ls-stamp__ring') };
        });
        expect(paint.text.length).toBeGreaterThan(0);
        expect(paint.ring).toHaveLength(paint.text.length);
        rings.push(...paint.ring);
        paint.text.forEach((text, i) => {
          expect(paint.ring[i], `stamp ${String(i)} at ${id}`).not.toBe(text);
        });
      }
      // Canvas, as the page's forced palette resolves it (the probe is a plain element's colour).
      const canvas = await page.evaluate(() => {
        const probe = document.createElement('canvas').getContext('2d');
        if (!probe) return 'no 2d context';
        probe.fillStyle = 'Canvas';
        probe.fillRect(0, 0, 1, 1);
        const [r = 0, g = 0, b = 0] = probe.getImageData(0, 0, 1, 1).data;
        return `rgb(${String(r)}, ${String(g)}, ${String(b)})`;
      });
      expect(new Set(rings)).toEqual(new Set([canvas]));
    });
  }
}

for (const theme of THEMES) {
  for (const motion of MOTION) {
    test(`the bar turns red at the break and holds at the fix: ${theme} ${motion}`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: motion });
      await open(page, theme);
      const tokens = await page.evaluate(() => {
        const ctx = document.createElement('canvas').getContext('2d');
        const resolve = (token: string): string => {
          const raw = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
          if (!ctx || raw === '') return `unresolved ${token}`;
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = raw;
          ctx.fillRect(0, 0, 1, 1);
          const [r = 0, g = 0, b = 0] = ctx.getImageData(0, 0, 1, 1).data;
          return `rgb(${String(r)}, ${String(g)}, ${String(b)})`;
        };
        return {
          failed: resolve('--ls-color-failed'),
          committed: resolve('--ls-color-committed'),
        };
      });
      expect(tokens.failed).not.toBe(tokens.committed);

      // The lesson declares one invariant, so the bar has one row: `paid-means-charged` is in the
      // trace but has no cell on purpose (a "Holds 0.00 EUR" row beside a 240.00 EUR charge lies).
      await expect(page.locator('.ls-inv[data-status]')).toHaveCount(1);
      await seek(page, at('charged-twice'));
      await expect(page.locator('.ls-inv[data-status]')).toHaveCount(1);

      // Before the break: the naive design on its good day and the first lost reply hold.
      for (const id of ['good-day', 'reply-lost']) {
        await seek(page, at(id));
        await expect(row(page), `step ${id}`).toHaveAttribute('data-status', 'holds');
      }
      await expect(row(page)).toContainText('120.00 EUR');

      // The break: the second charge turns the bar red, with a cross, the text and the sentence.
      await seek(page, at('charged-twice'));
      const violated = row(page);
      await expect(violated).toHaveAttribute('data-status', 'violated');
      await expect(violated).toContainText(VALUE_LINE);
      await expect(violated.locator('.ls-mark-cross')).toHaveCount(1);
      expect(
        await violated.locator('.ls-inv-icon').evaluate((g) => getComputedStyle(g).color),
      ).toBe(tokens.failed);
      await expect(page.locator('sd-player [role="alert"]')).toContainText(SENTENCE);

      // The fix: the same story with a key holds, one charge of 120.00 EUR.
      for (const id of ['key-sent', 'key-inserted', 'reply-stored', 'replayed']) {
        await seek(page, at(id));
        await expect(row(page), `step ${id}`).toHaveAttribute('data-status', 'holds');
      }
      const holds = row(page);
      await expect(holds).toContainText('120.00 EUR');
      await expect(holds.locator('.ls-mark-tick')).toHaveCount(1);
      expect(
        await holds.locator('.ls-inv-icon').evaluate((g) => getComputedStyle(g).backgroundColor),
      ).toBe(tokens.committed);
    });
  }
}

for (const width of WIDTHS) {
  for (const theme of THEMES) {
    for (const motion of MOTION) {
      test(`axe WCAG 2.2 AA at a break and a fix step: ${String(width)} px ${theme} ${motion}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ reducedMotion: motion });
        await open(page, theme);
        for (const id of ['charged-twice', 'replayed']) {
          await seek(page, at(id));
          const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
          expect(
            results.violations.map((v) => ({ rule: v.id, nodes: v.nodes.map((n) => n.target) })),
            `axe violations at ${id}`,
          ).toEqual([]);
        }
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
      });
    }
  }
}

/**
 * The stage of each step, in lesson order (schema 1.2, P1-146): every playing step has one, and a
 * step that shows an earlier moment again has none, except the second alternative, which is
 * tagged as its twin is.
 */
const STAGES: readonly (readonly [id: string, stage: string | null])[] = [
  ['stakes', 'Request'],
  ['one-tap', 'Request'],
  ['good-day', 'Reply'],
  ['reply-lost', 'Reply'],
  ['charged-twice', 'Retry'],
  ['key-sent', 'Request'],
  ['key-inserted', 'Record'],
  ['reply-stored', 'Ledger write'],
  ['replayed', 'Retry'],
  ['alt-unique-reference', 'Retry'],
  ['alt-dedupe-window', 'Retry'],
  ['costs', null],
  ['when-not', null],
  ['audit', null],
  ['data-scope', null],
  ['decide-scope', null],
  ['decide-retention', null],
  ['decide-mismatch', null],
  ['decide-race', null],
];

test('every playing step says its stage, in the static steps and on the card', async ({ page }) => {
  await open(page);
  const total = String(STAGES.length);
  const said = STAGES.map(([, stage], i) =>
    stage === null
      ? `Step ${String(i + 1)} of ${total}`
      : `Step ${String(i + 1)} of ${total}, stage: ${stage}`,
  );
  // The static step list (STG-13): the label's accessible text, one per step.
  expect(
    await page.locator('.lesson-steps .step-label .visually-hidden').allTextContents(),
  ).toEqual(said);
  // The card of the player says the same at every step.
  for (const [i, text] of said.entries()) {
    await seek(page, i + 1);
    await expect(page.locator('sd-player .ls-card-step .ls-sr-only')).toHaveText(text);
  }
});

companionTests({
  page: PAGE,
  steps: 19,
  questions: [
    {
      step: 3,
      reveal: 4,
      question: 'The app retries, and this design has no key. What does the service do?',
      answer: 'It records a second payment and requests a new debit.',
      other: 'It refuses the retry as a duplicate.',
      reason: 'This design has no key and no rule on the reference.',
    },
    {
      step: 5,
      reveal: 6,
      question: 'The request arrives with its key. What does the service do first?',
      answer: 'It inserts the key as in-progress, before any money moves.',
      other: 'It requests the debit, then stores the key.',
      reason: 'The service writes the key first, under a unique rule.',
    },
    {
      step: 7,
      reveal: 8,
      question: 'The app retries with the same key. What does the service return?',
      answer: 'The stored "paid", without a call to core banking.',
      other: 'A new "paid", after a second debit.',
      reason: 'The key row is completed',
    },
  ],
  screens: [
    'idle',
    'sending',
    'done',
    'sending',
    'statement',
    'sending',
    'sending',
    'sending',
    'done',
    'unknown',
    'unknown',
    'done',
    'done',
    'done',
    'done',
    'done',
    'done',
    'done',
    'done',
  ],
});
