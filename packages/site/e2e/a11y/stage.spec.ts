// The stage tag, the replay and play keys and the simplified-model label (P1-142, STG-1 to STG-13,
// SMP-1 to SMP-3, A11Y-20, A11Y-21). No published lesson uses schema 1.2 yet, so the toy page's
// player loads a copy of the toy lesson with stages (the same compiled shape `sdc build` writes for
// a 1.2 lesson) and the card text with the stage labels that mount.ts takes from i18n. The page's
// own static prose carries the label only where a lesson has stages (test/step-label.test.ts).
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';
import { openMore } from '../support/more.ts';

const PAGE = '/en/lessons/toy-request-response/';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const THEMES = ['sheet', 'vault'] as const;
const MOTION = ['no-preference', 'reduce'] as const;

async function open(page: Page, theme: (typeof THEMES)[number] = 'sheet'): Promise<void> {
  await page.addInitScript((t) => {
    window.localStorage.setItem('sda-theme', t);
  }, theme);
  await page.emulateMedia({ colorScheme: theme === 'vault' ? 'dark' : 'light' });
  await page.goto(PAGE);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
}

/** Load the toy lesson with a stage on its first four steps, and the card text with the labels. */
async function stage(page: Page): Promise<void> {
  await page.evaluate(() => {
    const mount = document.querySelector<HTMLElement>('[data-player-mount]');
    const el = document.querySelector('sd-player') as unknown as {
      load(input: unknown): void;
      loadContent(content: unknown): void;
    };
    const lesson = JSON.parse(mount?.dataset.lesson ?? '{}') as {
      steps: { id: string; stage?: string }[];
      titles: Record<string, Record<string, string>>;
    };
    const slugs = ['request', 'authorise', 'ledger-write', 'reply'];
    const labels: Record<string, string> = {
      request: 'Request',
      authorise: 'Authorise',
      'ledger-write': 'Ledger write',
      reply: 'Reply',
    };
    lesson.steps.forEach((s, i) => {
      const slug = slugs[i];
      if (slug !== undefined) s.stage = slug;
    });
    const steps: Record<string, unknown> = {};
    for (const [i, s] of lesson.steps.entries()) {
      const slug = s.stage;
      steps[s.id] = {
        title: lesson.titles.en?.[s.id] ?? `Step ${String(i + 1)}`,
        body: [],
        stage: slug === undefined ? null : labels[slug],
      };
    }
    el.load({
      lesson,
      trace: JSON.parse(mount?.dataset.trace ?? '{}') as unknown,
      scenarios: JSON.parse(mount?.dataset.scenarios ?? '[]') as unknown,
    });
    el.loadContent({ steps, outcomes: [] });
  });
}

const position = (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      (document.querySelector('sd-player') as unknown as { player: { position: number } }).player
        .position,
  );
const status = (page: Page): Promise<string> =>
  page.evaluate(
    () =>
      (document.querySelector('sd-player') as unknown as { player: { status: string } }).player
        .status,
  );
const seek = (page: Page, to: number): Promise<void> =>
  page
    .evaluate((p) => {
      (document.querySelector('sd-player') as unknown as { seek(p: number): void }).seek(p);
    }, to)
    .then(() =>
      // The card crossfades: wait for it, as axe reads the colours at rest.
      page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running')),
    )
    .then(() => undefined);

test('every lesson page shows "Simplified model" and its fixed sentence, as text', async ({
  page,
}) => {
  await open(page);
  const label = page.locator('.lesson-head .model-label');
  await expect(label).toHaveText('Simplified model');
  await expect(page.locator('.lesson-steps .model-note')).toHaveText(
    'This lesson plays a simplified model of a payment system. Real systems have more parties, more states and more rules.',
  );
  // The tag names the sentence, which is at the end of the script (SMP-2).
  await expect(label).toHaveAttribute('aria-describedby', 'model-note');
  // Beside the status badge, in the same row.
  const [badge, model] = await Promise.all([
    page.locator('.lesson-head .badge').boundingBox(),
    label.boundingBox(),
  ]);
  expect(Math.abs((badge?.y ?? 0) - (model?.y ?? 99))).toBeLessThan(8);
  expect(await label.evaluate((e) => e.tagName)).toBe('SPAN');
});

test('a lesson without stages shows no step label and no Replay step button', async ({ page }) => {
  await open(page);
  await expect(page.locator('sd-player .ls-card-step')).toHaveCount(0);
  await expect(page.locator('.lesson-steps .step-label')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Replay step' })).toHaveCount(0);
});

test('the step label reads STEP 3 / 9 · LEDGER WRITE, in the card and the transcript', async ({
  page,
}) => {
  await open(page);
  await stage(page);
  await seek(page, 3);
  const line = page.locator('sd-player .ls-card-step');
  await expect(line.locator('[aria-hidden="true"]')).toHaveText(/Step 3 \/ 9\s+·\s+Ledger write/);
  expect(
    await line.locator('[aria-hidden="true"]').evaluate((e) => (e as HTMLElement).innerText),
  ).toBe('STEP 3 / 9 · LEDGER WRITE');
  await expect(line.locator('.ls-sr-only')).toHaveText('Step 3 of 9, stage: Ledger write');
  expect(await line.getAttribute('aria-label')).toBeNull();
  // A step without a stage in a staged lesson shows the count alone.
  await seek(page, 6);
  await expect(page.locator('sd-player .ls-card-step [aria-hidden="true"]')).toHaveText(
    'Step 6 / 9',
  );
  // The transcript heading says the stage after the count.
  await page.getByRole('button', { name: 'Transcript' }).click();
  await expect(
    page.locator('.ls-transcript h3', { hasText: 'Step 3 of 9. Ledger write.' }),
  ).toHaveCount(1);
});

test('R replays the current step and P plays and pauses; both only with the player focused', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await stage(page);
  await seek(page, 2);
  // Focus outside the player: the keys do nothing.
  await page.locator('h1').evaluate((e) => {
    e.setAttribute('tabindex', '-1');
    e.focus();
  });
  await page.keyboard.press('p');
  await page.keyboard.press('r');
  expect(await status(page)).not.toBe('playing');
  expect(await position(page)).toBe(2);
  // Focus on a transport control (Back is a button: it keeps Space and Enter only).
  await page.getByRole('button', { name: 'Back' }).focus();
  await page.keyboard.press('r');
  await expect.poll(() => position(page)).toBe(2);
  expect(await status(page)).not.toBe('playing');
  await page.keyboard.press('p');
  await expect.poll(() => status(page)).not.toBe('paused');
  await page.keyboard.press('p');
  await expect.poll(() => status(page)).toBe('paused');
  // Control or Command with R or P is the browser's.
  const before = await position(page);
  await page.keyboard.press('Control+p');
  expect(await position(page)).toBe(before);
});

test('R while a step plays replays that step, once or twice, not the one before', async ({
  page,
}) => {
  await open(page);
  await stage(page);
  await seek(page, 2);
  await page.getByRole('button', { name: 'Back' }).focus();
  await page.keyboard.press('p');
  await expect.poll(() => status(page)).toBe('playing');
  await page.keyboard.press('r');
  await page.keyboard.press('r');
  await page.keyboard.press('p');
  await expect.poll(() => status(page)).toBe('paused');
  // Step 3 is in progress (its position has not advanced): never back at step 2.
  expect(await position(page)).toBe(2);
  await expect(page.locator('sd-player .ls-card-step [aria-hidden="true"]')).toHaveText(
    /^Step 3 \/ 9/,
  );
});

test('the Replay step button and the key list show R and P', async ({ page }) => {
  await open(page);
  await stage(page);
  await seek(page, 3);
  const button = page.getByRole('button', { name: 'Replay step' });
  await openMore(page);
  await expect(button).toBeVisible();
  await button.click();
  await expect.poll(() => position(page)).toBeGreaterThanOrEqual(2);
  await openMore(page);
  await page.getByRole('button', { name: /Keyboard shortcuts/ }).click();
  const dialog = page.locator('dialog.ls-key-dialog');
  await expect(
    dialog.locator('tr', { hasText: 'Replay the current step from its start' }),
  ).toHaveCount(1);
  await expect(dialog.locator('tr', { hasText: 'Play or pause, as Space does' })).toHaveCount(1);
});

for (const theme of THEMES) {
  for (const motion of MOTION) {
    test(`axe WCAG 2.2 AA with stages: ${theme} ${motion}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: motion });
      await open(page, theme);
      await stage(page);
      await seek(page, 3);
      const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      expect(
        results.violations.map((v) => ({ rule: v.id, nodes: v.nodes.map((n) => n.target) })),
      ).toEqual([]);
    });
  }
}
