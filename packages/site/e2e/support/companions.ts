// Shared assertions for the companions of a lesson page (P1-146): the predict questions at their
// steps, the reveal steps, Skip, the customer's-app pane at every step. (The stage labels are asserted in each page spec.) The
// lesson page specs call `companionTests` with their lesson's own expectations, written
// out by hand so that a change to the lesson file that moves a question or a screen fails here.
import type { Locator, Page } from '@playwright/test';
import { expect, fast, test } from './fixtures.ts';

export interface Question {
  /** Zero-based index of the step that asks. */
  step: number;
  /** Zero-based index of the step that shows the answer. */
  reveal: number;
  question: string;
  answer: string;
  /** A wrong option, to see the cross. */
  other: string;
  /** The first words of the reason. */
  reason: string;
  /** The number of options, 3 where a question leaves it out. */
  options?: number;
}

/**
 * What the pane's sentence for a screen says, after "The customer's app shows". The statement is
 * B1's: two debits of 120.00 EUR, each a money run value (#267).
 */
export const SCREEN_WORDS = {
  idle: 'Ready to pay.',
  sending: 'Sending',
  done: 'Paid',
  both: 'Both paid.',
  unknown: 'Checking your payment',
  failed: 'Payment failed',
  none: 'No change on the customer’s screen yet.',
  statement: 'account activity: payment taken 120.00 EUR; payment taken 120.00 EUR.',
} as const;

/** The words of a statement that is not B1's, such as a statement with one line, or of a balance. */
type Activity = `account activity: ${string}.` | `Balance, ${string}.`;

export interface Companions {
  page: string;
  /** Number of steps in the lesson. */
  steps: number;
  /**
   * The screen the pane shows at each step, by hand. A step with no screen of its own carries the
   * nearest earlier one that plays the same scenario (PANE-10), so B1 goes back to Paid after its
   * unique-reference alternative, which plays another scenario. A lesson with no app view leaves
   * it out, and its page has no pane.
   */
  screens?: readonly (keyof typeof SCREEN_WORDS | Activity)[];
  questions: readonly Question[];
  /**
   * The amounts of the pane's views, in the order the screens first appear. A lesson that leaves
   * it out shows amounts on a statement only: B1's two debits.
   */
  amounts?: readonly string[];
}

type Player = {
  seek(n: number): void;
  step(): Promise<void>;
  status: string;
  position: number;
};

async function open(page: Page, url: string, quick = true): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(url);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
  await expect(page.locator('[data-predict-text]').first()).toBeHidden();
  if (quick) await fast(page);
}

const seek = (page: Page, position: number): Promise<void> =>
  page.evaluate((p) => {
    (document.querySelector('sd-player') as unknown as { player: Player }).player.seek(p);
  }, position);
const pos = (page: Page): Promise<number> =>
  page.evaluate(
    () => (document.querySelector('sd-player') as unknown as { player: Player }).player.position,
  );
const card = (page: Page, n: number): Locator => page.locator('[data-predict-card]').nth(n);

/** Show the end of the step before the question's step, then play the question's step. */
async function ask(page: Page, c: Companions, n: number): Promise<Locator> {
  const q = c.questions[n] as Question;
  await seek(page, q.step);
  await page.locator('[data-control="next"]').click();
  const el = card(page, n);
  // A step with many events takes more than 5 s, also with reduced motion.
  await expect(el).toHaveAttribute('data-state', 'asked', { timeout: 20_000 });
  await expect(el).toBeVisible();
  return el;
}

/** Play one step at a time until `position` steps are complete. */
async function playTo(page: Page, position: number): Promise<void> {
  while ((await pos(page)) < position) {
    await page.evaluate(() =>
      (document.querySelector('sd-player') as unknown as { player: Player }).player.step(),
    );
    await page.waitForFunction(
      () =>
        (document.querySelector('sd-player') as unknown as { player: Player }).player.status !==
        'playing',
    );
  }
}

export function companionTests(c: Companions): void {
  test(`${String(c.questions.length)} predict questions, each shown at its step and nowhere else`, async ({
    page,
  }) => {
    await open(page, c.page);
    await expect(page.locator('[data-predict-card]')).toHaveCount(c.questions.length);
    // Nothing shows before the first question's step completes.
    await seek(page, 0);
    await expect(page.locator('[data-predict-card]:visible')).toHaveCount(0);
    test.setTimeout(120_000);
    for (const [n, q] of c.questions.entries()) {
      const el = await ask(page, c, n);
      await expect(page.locator('[data-predict-card]:visible')).toHaveCount(1);
      await expect(el.getByRole('group', { name: q.question })).toBeVisible();
      await expect(el.getByRole('radio')).toHaveCount(q.options ?? 3);
      await expect(el.getByRole('button')).toHaveText(['Check', 'Skip']);
      await expect(el.locator('.predict-head')).toContainText(
        `Predict · answer in step ${String(q.reveal + 1)}`,
      );
      // The question does not give the answer away.
      await expect(el).not.toContainText(q.reason, { useInnerText: true });
    }
    // Far from any question, no card shows.
    await seek(page, c.steps);
    await expect(page.locator('[data-predict-card]:visible')).toHaveCount(0);
  });

  test('a right answer is revealed at its reveal step with the answer and the reason', async ({
    page,
  }) => {
    // "Check" plays on at once, so with the fast clock the reveal step can end before the test
    // reads the state "answered". This test uses the normal clock.
    await open(page, c.page, false);
    test.setTimeout(120_000);
    for (const [n, q] of c.questions.entries()) {
      const el = await ask(page, c, n);
      await el.getByRole('radio', { name: q.answer }).check();
      await el.getByRole('button', { name: 'Check' }).click();
      await expect(el).toHaveAttribute('data-state', 'answered');
      await expect(el).not.toContainText(q.reason, { useInnerText: true });
      await playTo(page, q.reveal + 1);
      await expect(el).toHaveAttribute('data-state', 'revealed');
      await expect(el.locator('[data-verdict]:visible')).toHaveText('Your answer is correct!');
      await expect(el.locator('[data-what]')).toHaveText(`What happens: ${q.answer}`);
      await expect(el).toContainText(q.reason);
      await expect(el.getByRole('button')).toHaveText([`Replay step ${String(q.reveal + 1)}`]);
    }
  });

  test('another answer is revealed with the cross, the answer and the reason, for every question', async ({
    page,
  }) => {
    await open(page, c.page);
    test.setTimeout(120_000);
    for (const [n, q] of c.questions.entries()) {
      const el = await ask(page, c, n);
      await el.getByRole('radio', { name: q.other }).check();
      await el.getByRole('button', { name: 'Check' }).click();
      await playTo(page, q.reveal + 1);
      await expect(el).toHaveAttribute('data-state', 'revealed');
      await expect(el.locator('[data-verdict]:visible')).toHaveText(
        'The system did something else.',
      );
      await expect(el.locator('[data-what]')).toHaveText(`What happens: ${q.answer}`);
      await expect(el).toContainText(q.reason);
    }
  });

  test('Skip shows the answer and the reason at once, for every question', async ({ page }) => {
    await open(page, c.page);
    test.setTimeout(120_000);
    for (const [n, q] of c.questions.entries()) {
      const el = await ask(page, c, n);
      await el.getByRole('button', { name: 'Skip' }).click();
      await expect(el).toHaveAttribute('data-state', 'skipped');
      await expect(el.locator('[data-skipped]')).toHaveText('Question skipped.');
      await expect(el.locator('[data-what]')).toHaveText(`What happens: ${q.answer}`);
      await expect(el).toContainText(q.reason);
      await expect(el.locator('input:visible, button:visible')).toHaveCount(0);
    }
  });

  test('the customer’s app shows its screen at every step, and keeps it where a step has none', async ({
    page,
  }) => {
    await open(page, c.page);
    const pane = page.locator('[data-app-pane]');
    if (!c.screens) {
      await expect(pane).toHaveCount(0);
      return;
    }
    await expect(pane).toBeVisible();
    expect(c.screens).toHaveLength(c.steps);
    const words: Readonly<Record<string, string | undefined>> = SCREEN_WORDS;
    for (const [step, screen] of c.screens.entries()) {
      await seek(page, step + 1);
      const text = await page.evaluate(() =>
        (document.querySelector('.app-view[data-on]')?.textContent ?? '').trim(),
      );
      expect(text, `step ${String(step + 1)}`).toContain(words[screen] ?? screen);
    }
    // The amounts are money, as the player formats it (PANE-6).
    expect(await pane.locator('.app-amount').allTextContents()).toEqual(
      c.amounts ?? (c.screens.includes('statement') ? ['120.00 EUR', '120.00 EUR'] : []),
    );
  });
}
