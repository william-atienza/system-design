// Browser test of the predict card (P1-143) on the fixture lesson `pred` (packages/site/fixtures/
// predict; tools/preview/build-site.sh builds it into dist/_fixtures/predict, because no published
// lesson uses schema 1.2 yet). The fixture asks two questions: step 2 (`first-attempt`) is answered
// in step 5 (`retry-sent`), with two steps between; step 6 (`key-found`) is answered in step 7.
// Covers: the question is asked when its step completes and holds the player (continuous play
// pauses, step, play and the keys move focus to the question); "Check" with nothing chosen; the
// four states and their texts; play going on as it was; Skip, and every other way out, counting as
// a skip; Replay; a card that holds focus is never hidden or emptied and a new question takes it;
// compare mode; without script the question and its answer read as prose; nothing is stored or
// sent; the layouts at 1200, 768 and 375 px; both themes; reduced motion; no axe violation.
// Captures for the pull request are written when PREDICT_CAPTURES names a folder.
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';

const LESSON = '/_fixtures/predict/en/lessons/pred-predict-card/';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const THEMES = ['sheet', 'vault'] as const;
const WIDTHS = [1200, 768, 375] as const;
const CAPTURES = process.env['PREDICT_CAPTURES'];

// Captures are taken at twice the pixel density.
if (CAPTURES) test.use({ deviceScaleFactor: 2 });

const Q1 = 'The reply to the payment is lost. What does the app do next?';
const A1 = 'It sends the payment again.';
const R1 =
  'A lost reply looks like a lost request, so the app cannot tell whether the charge happened and sends it again.';
const WAITS1 = 'A question waits. Step 5 shows the answer.';
const HOLD = 'Answer or skip the question to go on.';

type Player = {
  seek(n: number): void;
  step(): Promise<void>;
  play(): Promise<void>;
  status: string;
  position: number;
  continuous: boolean;
};

async function open(
  page: Page,
  opts: { theme?: (typeof THEMES)[number]; width?: number; reduce?: boolean } = {},
): Promise<void> {
  const theme = opts.theme ?? 'sheet';
  await page.setViewportSize({ width: opts.width ?? 1200, height: 900 });
  await page.addInitScript((t) => {
    window.localStorage.setItem('sda-theme', t);
  }, theme);
  await page.emulateMedia({
    colorScheme: theme === 'vault' ? 'dark' : 'light',
    reducedMotion: opts.reduce === true ? 'reduce' : 'no-preference',
  });
  await page.goto(LESSON);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
  // The script has run once it hides the static prose.
  await expect(page.locator('[data-predict-text]').first()).toBeHidden();
}

const seek = (page: Page, position: number): Promise<void> =>
  page.evaluate((p) => {
    (document.querySelector('sd-player') as unknown as { player: Player }).player.seek(p);
  }, position);
const state = (page: Page): Promise<{ status: string; position: number }> =>
  page.evaluate(() => {
    const p = (document.querySelector('sd-player') as unknown as { player: Player }).player;
    return { status: p.status, position: p.position };
  });
const card = (page: Page, n: number): Locator => page.locator('[data-predict-card]').nth(n);
const status = (page: Page): Locator => page.locator('[data-predict-status]');
const control = (page: Page, name: string): Locator => page.locator(`[data-control="${name}"]`);
const focused = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const a = document.activeElement;
    return a
      ? `${a.tagName.toLowerCase()}${a.hasAttribute('data-res') ? '[res]' : ''}${a.hasAttribute('data-skipped') ? '[skipped]' : ''}${a.hasAttribute('data-head') ? '[head]' : ''}${a.id ? '#' + a.id : ''}`
      : '';
  });
const settle = (page: Page): Promise<unknown> =>
  page.waitForFunction(() => document.getAnimations().length === 0);

/** Clicks Next and waits until the step it plays has completed, at `position`. */
async function step(page: Page, position: number): Promise<void> {
  if (position > 3) await control(page, 'next').click();
  await expect.poll(() => state(page)).toEqual({ status: 'paused', position });
}

/** Plays the next step through the API, so focus stays where it is. */
const stepApi = (page: Page): Promise<void> =>
  page.evaluate(async () => {
    await (document.querySelector('sd-player') as unknown as { player: Player }).player.step();
  });

/** Loads the same trace again, as a re-run does, without moving focus. */
const rerun = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const player = (
      document.querySelector('sd-player') as unknown as {
        player: Player & { loadTrace(t: unknown): void; traces: unknown[] };
      }
    ).player;
    player.loadTrace(player.traces[0]);
  });

/** Plays step 2 one step at a time and waits for the question. */
async function ask(page: Page): Promise<Locator> {
  await seek(page, 1);
  await control(page, 'next').click();
  const q = card(page, 0);
  await expect(q).toHaveAttribute('data-state', 'asked');
  await expect(q).toBeVisible();
  return q;
}

test('without script the question, its answer and the reason read as prose, and no control shows', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(LESSON);
  const item = page.locator('#step-first-attempt');
  const prose = item.locator('[data-predict-text]');
  await expect(prose).toBeVisible();
  await expect(prose).toContainText(`Question (answer in step 5): ${Q1}`);
  await expect(prose.locator('li')).toHaveText([
    A1,
    'It waits for the reply for ever.',
    'It tells the customer the payment failed.',
  ]);
  await expect(prose).toContainText(`What happens: ${A1}`);
  await expect(prose).toContainText(R1);
  await expect(page.locator('#step-key-found [data-predict-text]')).toContainText(
    'Question (answer in step 7):',
  );
  // No radio, no button of the card and no hidden answer: the cards are not on the screen.
  await expect(page.locator('[data-predict-card]').first()).toBeHidden();
  expect(await page.locator('.companion-row').evaluate((r) => getComputedStyle(r).display)).toBe(
    'none',
  );
  await context.close();
});

test('with script the prose is hidden, no card shows, and nothing takes focus at load', async ({
  page,
}) => {
  await open(page);
  await expect(page.locator('[data-predict-card]:visible')).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  expect(
    await page.locator('.companion-row').evaluate((r) => getComputedStyle(r).display),
  ).not.toBe('none'); // the pane shows on this lesson
});

test('the question is asked when its step completes: a named group, a radio group, Check then Skip', async ({
  page,
}) => {
  await open(page);
  const q = await ask(page);
  await expect(page.getByRole('group', { name: 'Predict, answer in step 5' })).toBeVisible();
  await expect(q.locator('.predict-head')).toContainText('Predict · answer in step 5');
  const radios = q.getByRole('radio');
  await expect(radios).toHaveCount(3);
  await expect(q.getByRole('group', { name: Q1 })).toBeVisible();
  expect(
    await radios.evaluateAll((r) => r.filter((x) => (x as HTMLInputElement).checked).length),
  ).toBe(0);
  const buttons = q.getByRole('button');
  await expect(buttons).toHaveText(['Check', 'Skip']);
  // 44 px rows and buttons (PRD-16, PRD-17); the whole row is the label.
  for (const el of await q.locator('.predict-opt:visible, .predict-btn:visible').all()) {
    const box = await el.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
  }
  await expect(status(page)).toHaveText(WAITS1);
  // The card is in the companion row, after the pane, before the step list.
  expect(
    await page.evaluate(() => {
      const row = document.querySelector('.companion-row');
      const kids = [...(row?.querySelectorAll('.app-pane, .predict-card') ?? [])];
      return kids.map((k) => k.className.split(' ')[0]);
    }),
  ).toEqual(['app-pane', 'predict-card', 'predict-card']);
  // The question does not show the answer or the reason.
  await expect(q).not.toContainText(R1, { useInnerText: true });
  await expect(q).not.toContainText('What happens', { useInnerText: true });
  // Nothing took focus on its own.
  expect(await focused(page)).toBe('button');
});

test('the group is one tab stop and Up and Down move between the options', async ({ page }) => {
  await open(page);
  const q = await ask(page);
  const radios = q.getByRole('radio');
  await radios.first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(radios.nth(1)).toBeFocused();
  await expect(radios.nth(1)).toBeChecked();
  await page.keyboard.press('Tab');
  await expect(q.getByRole('button', { name: 'Check' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(q.getByRole('button', { name: 'Skip' })).toBeFocused();
});

test('continuous play pauses at the question and the play button shows it', async ({ page }) => {
  await open(page);
  await seek(page, 1);
  await control(page, 'play').click();
  await expect(card(page, 0)).toHaveAttribute('data-state', 'asked');
  await expect.poll(() => state(page)).toEqual({ status: 'paused', position: 2 });
  await expect(control(page, 'play')).toHaveText('Play');
  // It stays paused: nothing advances by itself while the question waits.
  await page.waitForTimeout(600);
  expect(await state(page)).toEqual({ status: 'paused', position: 2 });
});

test('a request to advance moves focus to the question and says why, once', async ({ page }) => {
  await open(page);
  const q = await ask(page);
  const live: string[] = [];
  await page.exposeFunction('sawStatus', (t: string) => live.push(t));
  await page.evaluate(() => {
    new MutationObserver(() => {
      (window as unknown as { sawStatus(t: string): unknown }).sawStatus(
        document.querySelector('[data-predict-status]')?.textContent ?? '',
      );
    }).observe(document.querySelector('[data-predict-status]') as Node, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
  // The next button, the play button and the keys of the player (Right arrow, Space, P).
  await control(page, 'next').click();
  await expect(q.getByRole('radio').first()).toBeFocused();
  await control(page, 'play').click();
  await expect(q.getByRole('radio').first()).toBeFocused();
  for (const key of ['ArrowRight', 'Space', 'p']) {
    await control(page, 'next').focus();
    await page.keyboard.press(key);
    await expect(q.getByRole('radio').first()).toBeFocused();
  }
  expect(await state(page)).toEqual({ status: 'paused', position: 2 });
  await expect(status(page)).toHaveText(HOLD);
  // Said once, however many requests were made.
  expect(live.filter((t) => t === HOLD)).toHaveLength(1);
  // With an option chosen, the request goes to the chosen option.
  await q.getByRole('radio').nth(2).check();
  await control(page, 'next').click();
  await expect(q.getByRole('radio').nth(2)).toBeFocused();
});

test('Check with nothing chosen changes nothing, says why, and moves focus to the first option', async ({
  page,
}) => {
  await open(page);
  const q = await ask(page);
  await q.getByRole('button', { name: 'Check' }).click();
  await expect(q).toHaveAttribute('data-state', 'asked');
  await expect(q.locator('[data-hint]')).toBeVisible();
  await expect(q.locator('[data-hint]')).toHaveText('Choose an answer, or skip.');
  await expect(q.getByRole('group', { name: Q1 })).toHaveAccessibleDescription(
    'Choose an answer, or skip.',
  );
  await expect(q.getByRole('radio').first()).toBeFocused();
  // "Check" is never disabled.
  await expect(q.getByRole('button', { name: 'Check' })).toBeEnabled();
  await q.getByRole('radio').nth(1).check();
  await expect(q.locator('[data-hint]')).toBeHidden();
});

test('Check with the right answer: Answered, then play goes on, and the reveal step is the proof', async ({
  page,
}) => {
  await open(page);
  const q = await ask(page);
  await q.getByRole('radio', { name: A1 }).check();
  await q.getByRole('button', { name: 'Check' }).click();
  await expect(q).toHaveAttribute('data-state', 'answered');
  const res = q.locator('[data-res]');
  await expect(res).toHaveText(`Your prediction: ${A1}`);
  await expect(res).toBeFocused();
  await expect(q).toContainText('Step 5 shows what happens.');
  // No control, and not the answer or the reason yet.
  await expect(q.locator('input:visible, button:visible')).toHaveCount(0);
  await expect(q).not.toContainText(R1, { useInnerText: true });
  // Paused before, so it played the next step once and paused again (PRD-13).
  await expect.poll(() => state(page)).toEqual({ status: 'paused', position: 3 });
  // The card stays Answered on every step up to the reveal. The steps are played through the API,
  // so focus stays on the result line, where the learner left it.
  await stepApi(page);
  await expect.poll(() => state(page)).toEqual({ status: 'paused', position: 4 });
  await expect(q).toHaveAttribute('data-state', 'answered');
  await stepApi(page);
  // The reveal step completes: Revealed, the verdict under the same line, which keeps focus.
  await expect(q).toHaveAttribute('data-state', 'revealed');
  await expect.poll(() => state(page)).toEqual({ status: 'paused', position: 5 });
  await expect(res).toBeFocused();
  await expect(q.locator('[data-verdict]:visible')).toHaveText('You predicted this.');
  await expect(q.locator('[data-verdict]:visible svg')).toHaveAttribute('aria-hidden', 'true');
  await expect(q.locator('[data-what]')).toHaveText(`What happens: ${A1}`);
  await expect(q).toContainText(R1);
  await expect(q.getByRole('button')).toHaveText(['Replay step 5']);
  await expect(status(page)).toHaveText(`You predicted this. What happens: ${A1}`);
});

test('Check with another answer: the verdict is the cross and "The system did something else."', async ({
  page,
}) => {
  await open(page);
  const q = await ask(page);
  await q.getByRole('radio', { name: 'It waits for the reply for ever.' }).check();
  await q.getByRole('button', { name: 'Check' }).click();
  await step(page, 3);
  await step(page, 4);
  await step(page, 5);
  await expect(q).toHaveAttribute('data-state', 'revealed');
  await expect(q.locator('[data-res]')).toHaveText(
    'Your prediction: It waits for the reply for ever.',
  );
  await expect(q.locator('[data-verdict]:visible')).toHaveText('The system did something else.');
  await expect(q.locator('[data-what]')).toHaveText(`What happens: ${A1}`);
  // No state colour: the verdict is in the ink of the result line above it (PRD-6).
  const colours = await q.evaluate((c) => ({
    verdict: getComputedStyle(c.querySelector('[data-verdict]:not([hidden])') as Element).color,
    line: getComputedStyle(c.querySelector('[data-res]') as Element).color,
  }));
  expect(colours.verdict).toBe(colours.line);
});

test('continuous play before the question: Check lets play go on through the reveal and past it, with the card kept while it holds focus', async ({
  page,
}) => {
  await open(page);
  await seek(page, 1);
  await control(page, 'play').click();
  const q = card(page, 0);
  await expect(q).toHaveAttribute('data-state', 'asked');
  await q.getByRole('radio', { name: A1 }).check();
  await q.getByRole('button', { name: 'Check' }).click();
  // It plays on through steps 3, 4 and the reveal step 5, without pausing there, to the next
  // question, which holds the player again after step 6.
  const second = card(page, 1);
  await expect(second).toHaveAttribute('data-state', 'asked', { timeout: 30_000 });
  await expect.poll(() => state(page)).toEqual({ status: 'paused', position: 6 });
  // The first card kept its focus past the reveal step; the new question takes the card, and focus
  // goes to the new card's heading line (PRD-26).
  await expect(second).toBeVisible();
  await expect(q).toBeHidden();
  expect(await focused(page)).toBe('p[head]#predict-1-head');
  await expect(status(page)).toHaveText('A question waits. Step 7 shows the answer.');
  await expect(q).toHaveAttribute('data-state', 'revealed');
});

test('a card that holds focus stays after the question leaves view, until focus leaves it', async ({
  page,
}) => {
  await open(page);
  const q = await ask(page);
  await q.getByRole('radio', { name: A1 }).check();
  await q.getByRole('button', { name: 'Check' }).click();
  await expect(q.locator('[data-res]')).toBeFocused();
  // Seek far past the reveal step: out of view, but focus is in the card.
  await seek(page, 9);
  await expect(q).toBeVisible();
  await expect(q.locator('[data-res]')).toBeFocused();
  // The card stays as it is: not emptied, no control added or removed.
  await expect(q).toHaveAttribute('data-state', 'answered');
  await expect(q.locator('[data-res]')).toHaveText(`Your prediction: ${A1}`);
  // Focus leaves: the card is gone at once.
  await control(page, 'restart').focus();
  await expect(q).toBeHidden();
  expect(await focused(page)).toBe('button');
});

test('Skip: Question skipped, the answer and the reason, a paused player stays paused', async ({
  page,
}) => {
  await open(page);
  const q = await ask(page);
  await q.getByRole('button', { name: 'Skip' }).click();
  await expect(q).toHaveAttribute('data-state', 'skipped');
  await expect(q.locator('[data-skipped]')).toHaveText('Question skipped.');
  await expect(q.locator('[data-skipped]')).toBeFocused();
  await expect(q.locator('[data-what]')).toHaveText(`What happens: ${A1}`);
  await expect(q).toContainText(R1);
  await expect(q.locator('input:visible, button:visible')).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(await state(page)).toEqual({ status: 'paused', position: 2 });
  // The hold is gone: Next plays the next step.
  await control(page, 'next').click();
  await expect.poll(() => state(page)).toEqual({ status: 'paused', position: 3 });
  await expect(q).toHaveAttribute('data-state', 'skipped');
});

test('Skip while playing goes on playing', async ({ page }) => {
  await open(page);
  await seek(page, 1);
  await control(page, 'play').click();
  const q = card(page, 0);
  await expect(q).toHaveAttribute('data-state', 'asked');
  await q.getByRole('button', { name: 'Skip' }).click();
  await expect(card(page, 1)).toHaveAttribute('data-state', 'asked', { timeout: 30_000 });
});

test('every other way out counts as a skip, and the question holds the player at most once', async ({
  page,
}) => {
  await open(page);
  let q = await ask(page);
  await control(page, 'back').click();
  await expect(q).toBeHidden(); // the question is not in view on step 1
  await seek(page, 2);
  await expect(q).toHaveAttribute('data-state', 'skipped');
  await expect(q).toBeVisible();
  // Not held again: Next plays.
  await control(page, 'next').click();
  await expect.poll(() => state(page)).toEqual({ status: 'paused', position: 3 });
  // The scrubber, Restart and a jump key are the same.
  q = card(page, 1);
  await seek(page, 5);
  await control(page, 'next').click();
  await expect(q).toHaveAttribute('data-state', 'asked');
  await control(page, 'restart').click();
  await seek(page, 6);
  await expect(q).toHaveAttribute('data-state', 'skipped');
  await expect(q.locator('[data-skipped]')).toHaveText('Question skipped.');
});

test('Replay step N goes to the reveal step and plays it again; the card stays Revealed', async ({
  page,
}) => {
  await open(page);
  const q = await ask(page);
  await q.getByRole('radio', { name: A1 }).check();
  await q.getByRole('button', { name: 'Check' }).click();
  await step(page, 3);
  await step(page, 4);
  await step(page, 5);
  await expect(q).toHaveAttribute('data-state', 'revealed');
  await expect.poll(() => state(page)).toEqual({ status: 'paused', position: 5 });
  const log = await page.evaluate(() => {
    const out: string[] = [];
    window.addEventListener(
      'sd-seek',
      (e) => out.push(`seek ${String((e as CustomEvent<{ position: number }>).detail.position)}`),
      true,
    );
    window.addEventListener(
      'sd-step-start',
      (e) => out.push(`start ${String((e as CustomEvent<{ index: number }>).detail.index)}`),
      true,
    );
    (window as unknown as { __log: string[] }).__log = out;
    return out.length;
  });
  expect(log).toBe(0);
  await q.getByRole('button', { name: 'Replay step 5' }).click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __log: string[] }).__log))
    .toEqual(['seek 4', 'start 4']);
  await expect.poll(() => state(page)).toEqual({ status: 'paused', position: 5 });
  await expect(q).toHaveAttribute('data-state', 'revealed');
  await expect(q.getByRole('button', { name: 'Replay step 5' })).toBeFocused();
});

test('compare mode: no question is asked and the player is never held; Asked becomes Skipped', async ({
  page,
}) => {
  await open(page);
  const q = await ask(page);
  await control(page, 'next').focus();
  await page.keyboard.press('c');
  await expect(page.locator('sd-player')).toHaveAttribute('data-compare', /.*/);
  await expect(page.locator('[data-predict-card]:visible')).toHaveCount(0);
  await page.keyboard.press('c');
  await expect(page.locator('sd-player')).not.toHaveAttribute('data-compare', /.*/);
  await expect(q).toHaveAttribute('data-state', 'skipped');
});

test('a re-run ends the question: the hold is released and the card is gone', async ({ page }) => {
  await open(page);
  const q = await ask(page);
  await page.evaluate(() => {
    const player = (
      document.querySelector('sd-player') as unknown as {
        player: Player & { loadTrace(t: unknown): void; traces: unknown[] };
      }
    ).player;
    player.loadTrace(player.traces[0]);
  });
  await expect(q).toBeHidden();
  // Nothing holds the player any more, and the step plays again without a question being kept.
  await control(page, 'next').click();
  await expect.poll(() => state(page)).toEqual({ status: 'paused', position: 1 });
  await expect(page.locator('[data-predict-card]:visible')).toHaveCount(0);
});

test('a card that holds focus across a re-run keeps its state until focus leaves it', async ({
  page,
}) => {
  await open(page);
  const q = await ask(page);
  const radio = q.getByRole('radio').nth(1);
  await radio.check();
  await radio.focus();
  await rerun(page);
  await expect(q).toBeVisible();
  await expect(q).toHaveAttribute('data-state', 'asked');
  await expect(radio).toBeChecked();
  await expect(radio).toBeFocused();
  await control(page, 'next').focus();
  await expect(q).toBeHidden();
});

test('a question asked again while its kept card holds focus moves focus to the heading', async ({
  page,
}) => {
  await open(page);
  const q = await ask(page);
  await q.getByRole('radio', { name: A1 }).check();
  await q.getByRole('button', { name: 'Check' }).click();
  await expect(q.locator('[data-res]')).toBeFocused();
  await expect.poll(() => state(page)).toEqual({ status: 'paused', position: 3 });
  await rerun(page);
  await expect(q).toHaveAttribute('data-state', 'answered');
  // The question's step plays again with focus still in the card.
  await stepApi(page);
  await stepApi(page);
  await expect(q).toHaveAttribute('data-state', 'asked');
  expect(await focused(page)).toBe('p[head]#predict-0-head');
});

test('a question asked again after a re-run starts clean: no radio checked, no hint', async ({
  page,
}) => {
  await open(page);
  let q = await ask(page);
  // Leave a radio checked and the hint showing, then re-run.
  await q.getByRole('button', { name: 'Check' }).click();
  await expect(q.locator('[data-hint]')).toBeVisible();
  await q.getByRole('radio').nth(1).check();
  // A card that holds focus stays until focus leaves it (PRD-26).
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    const player = (
      document.querySelector('sd-player') as unknown as {
        player: Player & { loadTrace(t: unknown): void; traces: unknown[] };
      }
    ).player;
    player.loadTrace(player.traces[0]);
  });
  await expect(q).toBeHidden();
  q = await ask(page);
  expect(
    await q
      .getByRole('radio')
      .evaluateAll((r) => r.filter((x) => (x as HTMLInputElement).checked).length),
  ).toBe(0);
  await expect(q.locator('[data-hint]')).toBeHidden();
  await q.getByRole('button', { name: 'Check' }).click();
  await expect(q.locator('[data-hint]')).toBeVisible();
});

test('nothing is stored or sent: no request, no storage, no cookie, no URL change', async ({
  page,
  external,
}) => {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await open(page);
  const before = await page.evaluate(() => ({
    local: JSON.stringify(
      Object.keys(window.localStorage).map((k) => [k, window.localStorage.getItem(k)]),
    ),
    session: JSON.stringify(
      Object.keys(window.sessionStorage).map((k) => [k, window.sessionStorage.getItem(k)]),
    ),
    cookie: document.cookie,
    href: location.href,
  }));
  const loaded = requests.length;
  let q = await ask(page);
  await q.getByRole('radio', { name: A1 }).check();
  await q.getByRole('button', { name: 'Check' }).click();
  await step(page, 3);
  await step(page, 4);
  await step(page, 5);
  await expect(q).toHaveAttribute('data-state', 'revealed');
  await q.getByRole('button', { name: 'Replay step 5' }).click();
  q = card(page, 1);
  await seek(page, 5);
  await control(page, 'next').click();
  await q.getByRole('button', { name: 'Skip' }).click();
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => ({
    local: JSON.stringify(
      Object.keys(window.localStorage).map((k) => [k, window.localStorage.getItem(k)]),
    ),
    session: JSON.stringify(
      Object.keys(window.sessionStorage).map((k) => [k, window.sessionStorage.getItem(k)]),
    ),
    cookie: document.cookie,
    href: location.href,
  }));
  expect(after).toEqual(before);
  expect(requests.slice(loaded)).toEqual([]);
  expect(external).toEqual([]);
  expect(await page.evaluate(async () => (await window.indexedDB.databases()).length)).toBe(0);
});

test('the idle row stays clean while a question waits: no animation, no timer, no frame callback', async ({
  page,
}) => {
  await open(page);
  await ask(page);
  await settle(page);
  // Count timers and frame callbacks over a second of rest.
  const count = await page.evaluate(
    () =>
      new Promise<{ timers: number; frames: number; animations: number }>((resolve) => {
        const calls = { timers: 0, frames: 0 };
        type Fn = (...a: unknown[]) => unknown;
        const w = window as unknown as Record<
          'setTimeout' | 'setInterval' | 'requestAnimationFrame',
          Fn
        >;
        const original = {
          setTimeout: w.setTimeout,
          setInterval: w.setInterval,
          requestAnimationFrame: w.requestAnimationFrame,
        };
        const st = original.setTimeout.bind(window);
        const count = (kind: 'timers' | 'frames', fn: Fn): Fn => {
          return (...a) => {
            calls[kind]++;
            return fn.apply(window, a);
          };
        };
        w.setTimeout = count('timers', original.setTimeout);
        w.setInterval = count('timers', original.setInterval);
        w.requestAnimationFrame = count('frames', original.requestAnimationFrame);
        st(() => {
          Object.assign(w, original);
          resolve({ ...calls, animations: document.getAnimations().length });
        }, 1000);
      }),
  );
  expect(count).toEqual({ timers: 0, frames: 0, animations: 0 });
});

test('in play the card changes in the frame of the card, not in the event that completes the step', async ({
  page,
}) => {
  await open(page);
  await seek(page, 1);
  // A listener added after the card's script sees the card as it was when the step completes.
  await page.evaluate(() => {
    document.querySelector('sd-player')?.addEventListener('sd-step-complete', (e) => {
      if ((e as CustomEvent<{ index: number }>).detail.index === 1) {
        (window as unknown as { __at: string | null }).__at =
          document.querySelector('[data-predict-card]')?.getAttribute('data-state') ?? null;
      }
    });
  });
  await control(page, 'play').click();
  await expect(card(page, 0)).toHaveAttribute('data-state', 'asked');
  expect(await page.evaluate(() => (window as unknown as { __at: string | null }).__at)).toBeNull();
});

for (const width of WIDTHS) {
  test(`layout at ${String(width)} px: in the row under the player, before the steps; ${
    width >= 768 ? 'the card beside the 264 px pane' : 'one column'
  }`, async ({ page }) => {
    await open(page, { width });
    await ask(page);
    const box = await page.evaluate(() => {
      const rect = (s: string): DOMRect | undefined =>
        document.querySelector(s)?.getBoundingClientRect();
      const follows = (first: string, then: string): boolean => {
        const a = document.querySelector(first);
        const b = document.querySelector(then);
        return Boolean(a && b && a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      };
      const pane = rect('.app-pane');
      const card = rect('.predict-card:not([hidden])');
      const player = rect('.lesson-player');
      const steps = rect('.lesson-steps');
      return {
        pane: pane && { x: pane.x, y: pane.y, w: pane.width, h: pane.height, r: pane.right },
        card: card && { x: card.x, y: card.y, w: card.width, h: card.height },
        player: player && { bottom: player.bottom },
        steps: steps && { top: steps.top },
        scrollX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        order:
          follows('.lesson-player', '.companion-row') &&
          follows('.companion-row', '.lesson-steps') &&
          follows('.app-pane', '.predict-card'),
        measure: getComputedStyle(document.documentElement).getPropertyValue('--ls-measure-prose'),
      };
    });
    expect(box.order, 'document order: player, pane, card, steps').toBe(true);
    expect(box.scrollX).toBe(false);
    expect(box.card && box.player && box.card.y >= box.player.bottom - 1).toBe(true);
    expect(box.card && box.steps && box.card.y + box.card.h <= box.steps.top).toBe(true);
    if (box.card && box.pane) {
      if (width >= 768) {
        expect(box.pane.w).toBe(264);
        // The card takes the rest of the row, after a 16 px gutter, level with the pane's top.
        expect(box.card.x).toBeCloseTo(box.pane.r + 16, 0);
        expect(Math.abs(box.card.y - box.pane.y)).toBeLessThan(2);
      } else {
        // One column: the pane's strip, then the card at full width.
        expect(box.card.y).toBeGreaterThanOrEqual(box.pane.y + box.pane.h);
        expect(box.card.w).toBeGreaterThan(width - 40);
      }
    }
  });
}

test('the row does not change size when no question is in view; the pane keeps its place', async ({
  page,
}) => {
  await open(page, { width: 1200 });
  const pane = (): Promise<number[]> =>
    page.evaluate(() => {
      const r = document.querySelector('.app-pane')?.getBoundingClientRect();
      return r ? [r.x, r.y + window.scrollY, r.width, r.height] : [];
    });
  await seek(page, 3);
  const before = await pane();
  await ask(page);
  expect(await pane()).toEqual(before);
  await seek(page, 8);
  await expect(page.locator('[data-predict-card]:visible')).toHaveCount(0);
  expect(await pane()).toEqual(before);
});

test('reduced motion: a state change is an opacity fade of 120 ms; full motion 240 ms', async ({
  page,
}) => {
  await open(page, { reduce: true });
  await ask(page);
  const reduced = await card(page, 0)
    .locator('[data-s]')
    .first()
    .evaluate((v) => {
      const s = getComputedStyle(v);
      return { name: s.animationName, duration: s.animationDuration };
    });
  expect(reduced.name).toBe('predict-in');
  expect(reduced.duration).toBe('0.12s');
  const full = await page.context().newPage();
  await full.emulateMedia({ reducedMotion: 'no-preference' });
  await full.goto(LESSON);
  await expect(full.locator('[data-predict-text]').first()).toBeHidden();
  await full.evaluate(() => {
    (document.querySelector('sd-player') as unknown as { player: Player }).player.seek(1);
  });
  await full.locator('[data-control="next"]').click();
  await expect(full.locator('[data-predict-card]').first()).toHaveAttribute('data-state', 'asked');
  expect(
    await full
      .locator('[data-predict-card]')
      .first()
      .locator('[data-s]')
      .first()
      .evaluate((v) => getComputedStyle(v).animationDuration),
  ).toBe('0.24s');
});

/** Puts card 0 in each of the four states, in turn, and calls `each`. */
async function eachState(page: Page, each: (name: string) => Promise<void>): Promise<void> {
  let q = await ask(page);
  await settle(page);
  await each('asked');
  await q.getByRole('radio', { name: A1 }).check();
  await q.getByRole('button', { name: 'Check' }).click();
  await settle(page);
  await each('answered');
  await step(page, 3);
  await step(page, 4);
  await step(page, 5);
  await expect(q).toHaveAttribute('data-state', 'revealed');
  await settle(page);
  await each('revealed');
  await page.reload();
  await expect(page.locator('[data-predict-text]').first()).toBeHidden();
  q = await ask(page);
  await q.getByRole('button', { name: 'Skip' }).click();
  await settle(page);
  await each('skipped');
}

for (const theme of THEMES) {
  for (const width of WIDTHS) {
    for (const reduce of [false, true]) {
      test(`axe WCAG 2.2 AA in every state of the question: ${theme} ${String(width)} px${
        reduce ? ' reduced motion' : ''
      }`, async ({ page }) => {
        await open(page, { theme, width, reduce });
        await eachState(page, async (name) => {
          const result = await new AxeBuilder({ page })
            .withTags(TAGS)
            .include('.companion-row')
            .analyze();
          expect(
            result.violations.map(
              (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
            ),
            name,
          ).toEqual([]);
          if (CAPTURES) {
            await page.locator('.companion-row').screenshot({
              path: `${CAPTURES}/predict-${name}-${theme}-${String(width)}${reduce ? '-reduced' : ''}.png`,
            });
          }
        });
        const whole = await new AxeBuilder({ page }).withTags(TAGS).analyze();
        expect(whole.violations.map((v) => v.id)).toEqual([]);
      });
    }
  }
}
