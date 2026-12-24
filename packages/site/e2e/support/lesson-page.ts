// Shared assertions for a published lesson page (P1-18), in real Chromium. The page specs of B3,
// B7, C1, C2, D1, D2, D3, D7, E1, E2, G1, G3 and G4 call `lessonPageTests` with their lesson's own expectations,
// written out by hand, so a change to the lesson file that moves a step, a run, a stage or an invariant fails here.
//
// The page shows the `unreviewed` badge and makes no request. Each part plays its own run, and the
// announcement names the design. The invariant rows change where the lesson says so. Compare mode
// pairs the right designs at each step, also with full motion. The deck is whole at 1280 by 800, no
// name is cut, and axe finds nothing at 1280, 768 and 375 px. `companionTests` has the questions
// and the customer's app.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { companionTests, type Companions } from './companions.ts';
import { expect, fast, test } from './fixtures.ts';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const THEMES = ['sheet', 'vault'] as const;
const MOTION = ['no-preference', 'reduce'] as const;
const MISSING = 'This did not happen in this run.';

/** The two rows of the invariant bar: `h` holds, `v` violated, `u` not checked by the run. */
type Row = 'h' | 'v' | 'u';
type Rows = `${Row}${Row}`;
const STATUS = { h: 'holds', v: 'violated', u: 'unknown' } as const;

export interface LessonPage extends Omit<Companions, 'steps'> {
  title: string;
  /** Each step in order: its id, the run its part plays, and its stage. */
  steps: readonly (readonly [id: string, scenario: string, stage: string | null])[];
  /** Each step that starts another run, and the name after "Now showing": "the naive design". */
  runs: readonly (readonly [step: string, design: string])[];
  /** The rows of each step that `violated` does not name. Without it, both rows hold. */
  rows?: Rows;
  /** The steps whose rows are different from `rows`. */
  violated: Readonly<Record<string, Rows>>;
  /** What a violated row says, at a step: the measured and the expected value. */
  discrepancy: readonly [step: string, row: 0 | 1, line: string];
  compare: {
    /** From each of these steps on, the rows of the naive design at the left. */
    naive: readonly (readonly [step: string, rows: Rows])[];
    /** The design at the right of each step of part 5, and its rows. The fix is at the left. */
    alternatives: Readonly<Record<string, readonly [design: string, rows: Rows]>>;
    /** The design at the left of part 5, and its rows, where part 5 does not compare the fix. */
    first?: readonly [design: string, rows: Rows];
    /** The steps whose marker the left run does not have. */
    missing: readonly string[];
  };
  /** Text that a node shows at a step, and text that it must not show. */
  scene: readonly {
    step: string;
    node: string;
    shows: readonly string[];
    not?: readonly string[];
  }[];
  /** The newest message of the hop list at a step, and the three run meters. */
  hops: readonly {
    step: string;
    count: number;
    newest: string;
    meters: readonly string[];
  }[];
  /** A failure step, a fix step and the last step. */
  axe: readonly string[];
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

const compare = (page: Page, on: boolean): Promise<void> =>
  page.evaluate((to) => {
    type Host = { compare: { toggle(on: boolean): boolean } };
    (document.querySelector('sd-player') as unknown as Host).compare.toggle(to);
  }, on);

/** The text of the scene that ends in "…": a name, a header or a cell that its box cuts. */
const cutText = (page: Page): Promise<string[]> =>
  page
    .locator('sd-player .ls-scene text')
    .evaluateAll((all) => all.map((t) => t.textContent).filter((t) => t.includes('…')));

export function lessonPageTests(c: LessonPage): void {
  const total = c.steps.length;
  const base = c.rows ?? 'hh';
  /** The position that shows the end of a step: the player counts the steps that are done. */
  const at = (id: string): number => {
    const index = c.steps.findIndex(([step]) => step === id);
    if (index < 0) throw new Error(`no step ${id}`);
    return index + 1;
  };

  async function open(page: Page, theme: (typeof THEMES)[number] = 'sheet'): Promise<void> {
    await page.addInitScript((t) => {
      window.localStorage.setItem('sda-theme', t);
    }, theme);
    await page.emulateMedia({ colorScheme: theme === 'vault' ? 'dark' : 'light' });
    await page.goto(c.page);
    await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await fast(page);
  }

  test('the page shows the unreviewed badge, the player and the steps, and makes no request', async ({
    page,
    external,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page);
    const badge = page.locator('.lesson-head .badge[data-status="unreviewed"]');
    await expect(badge).toBeVisible();
    await expect(badge).toContainText('Unreviewed');
    await expect(page.locator('h1')).toHaveText(c.title);
    await expect(page.locator('.lesson-steps .step')).toHaveCount(total);
    await expect(page.locator('.player-fallback')).toHaveCount(0);
    await expect(page.locator('.ls-controls')).toBeInViewport({ ratio: 1 });
    expect(external).toEqual([]);
  });

  test('every step plays the run of its part and says its stage, and no name is cut', async ({
    page,
  }) => {
    await open(page);
    for (const [i, [id, run, stage]] of c.steps.entries()) {
      await seek(page, i + 1);
      const plays = await page.evaluate(() => {
        type Host = { player: { scenario: string | null } };
        return (document.querySelector('sd-player') as unknown as Host).player.scenario;
      });
      expect(plays, `step ${id}`).toBe(run);
      const label = page.locator('sd-player .ls-card-step .ls-sr-only');
      const step = `Step ${String(i + 1)} of ${String(total)}`;
      // A lesson with no stage has no step label in the card (STG-6).
      if (c.steps.some(([, , s]) => s !== null))
        await expect(label).toHaveText(stage === null ? step : `${step}, stage: ${stage}`);
      else await expect(label).toHaveCount(0);
      expect(await cutText(page), `step ${id}`).toEqual([]);
    }
  });

  test('each change of run says the right design', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    for (const [id, name] of c.runs) {
      await seek(page, at(id) - 1);
      await page.locator('sd-player [data-control="next"]').click();
      await expect(page.locator('sd-player [aria-live="polite"]')).toContainText(
        `Now showing ${name}. Step ${String(at(id))} of ${String(total)}.`,
      );
    }
  });

  test('the nodes show what the cards say', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    for (const { step, node, shows, not = [] } of c.scene) {
      await seek(page, at(step));
      // The chip is drawn after the nodes, so it is not a part of the node's group.
      const text = await page.evaluate(
        (id) =>
          [`node:${id}`, `chip:${id}`]
            .map((e) => document.querySelector(`sd-player [data-id="${e}"]`)?.textContent ?? '')
            .join(' '),
        node,
      );
      for (const t of shows) expect(text, `${node} at ${step}`).toContain(t);
      for (const t of not) expect(text, `${node} at ${step}`).not.toContain(t);
    }
  });

  for (const theme of THEMES)
    for (const motion of MOTION)
      test(`the invariant rows at every step: ${theme} ${motion}`, async ({ page }) => {
        await page.emulateMedia({ reducedMotion: motion });
        await open(page, theme);
        const rows = page.locator('.ls-inv[data-status]');
        await expect(rows).toHaveCount(2);
        for (const [i, [id]] of c.steps.entries()) {
          await seek(page, i + 1);
          for (const [n, s] of Array.from(c.violated[id] ?? base).entries())
            await expect(rows.nth(n), `step ${id}`).toHaveAttribute(
              'data-status',
              STATUS[s as Row],
            );
        }
        const [step, row, line] = c.discrepancy;
        await seek(page, at(step));
        await expect(rows.nth(row)).toContainText(line);
        await expect(rows.nth(row).locator('.ls-mark-cross')).toHaveCount(1);
      });

  for (const motion of MOTION)
    test(`compare mode pairs the right designs at every step, ${motion}`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.emulateMedia({ reducedMotion: motion });
      await open(page);
      const sides = page.locator('.ls-cmp-side');
      let naive: Rows = base;
      for (const [i, [id]] of c.steps.entries()) {
        naive = c.compare.naive.find(([step]) => step === id)?.[1] ?? naive;
        await compare(page, false);
        await seek(page, i + 1);
        await compare(page, true);
        const alternative = c.compare.alternatives[id];
        const pair: readonly (readonly [string, Rows])[] = alternative
          ? [c.compare.first ?? ['Fixed design', base], alternative]
          : [
              ['Naive design', naive],
              ['Fixed design', base],
            ];
        for (const [n, [name, rows]] of pair.entries()) {
          const side = sides.nth(n);
          await expect(side, `step ${id}`).toHaveAttribute('aria-label', name);
          for (const [r, s] of Array.from(rows).entries())
            await expect(
              side.locator('.ls-inv[data-status]').nth(r),
              `step ${id}, ${name}`,
            ).toHaveAttribute('data-status', STATUS[s as Row]);
        }
        const card = page.locator('sd-player .ls-card');
        if (c.compare.missing.includes(id)) await expect(card, `step ${id}`).toContainText(MISSING);
        else await expect(card, `step ${id}`).not.toContainText(MISSING);
        expect(await cutText(page), `step ${id}`).toEqual([]);
      }
    });

  test('the hop list shows the messages of each run and the money moved', async ({ page }) => {
    await open(page);
    for (const { step, count, newest, meters } of c.hops) {
      await seek(page, at(step));
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const row = document.querySelector('[data-hops] li[data-row]:not([hidden])');
              const text = (n: Element): string => n.textContent.replaceAll('\u202f', ' ');
              return {
                newest: [...(row?.querySelectorAll('[data-t]') ?? [])].map(text).join(' '),
                meters: [...document.querySelectorAll('[data-hops] .meter-value')].map(text),
              };
            }),
          `step ${step}`,
        )
        .toEqual({
          newest: `${String(count).padStart(2, '0')} ${newest}`,
          meters: [meters[0], String(count), meters[1]],
        });
    }
  });

  for (const width of [1280, 768, 375])
    for (const theme of THEMES)
      for (const motion of MOTION)
        test(`axe WCAG 2.2 AA: ${String(width)} px ${theme} ${motion}`, async ({ page }) => {
          await page.setViewportSize({ width, height: 900 });
          await page.emulateMedia({ reducedMotion: motion });
          await open(page, theme);
          for (const id of c.axe) {
            await seek(page, at(id));
            const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
            expect(
              violations.map((v) => ({ rule: v.id, nodes: v.nodes.map((n) => n.target) })),
              `axe violations at ${id}`,
            ).toEqual([]);
          }
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          );
          expect(overflow).toBeLessThanOrEqual(0);
        });

  companionTests({ ...c, steps: total });
}
