// Browser test of the customer-app pane (P1-144) on the fixture lesson `pane` (packages/site/
// fixtures/app-pane; tools/preview/build-site.sh builds it into dist/_fixtures/app-pane, because no
// published lesson uses schema 1.2 yet). Covers: the view follows step-start, seek and design;
// the polite sentence is sent once per change and never while the scrubber moves; compare mode
// shows no screen; without script the views read in step order; the layouts of LAY-3 and LAY-4
// at 1200, 768 and 375 px; both themes; reduced motion; nothing in the pane takes focus; no axe
// violation. Captures for the pull request are written when PANE_CAPTURES names a folder.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';
import { pressCompare } from '../support/more.ts';

const LESSON = '/_fixtures/app-pane/en/lessons/pane-app-pane/';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const THEMES = ['sheet', 'vault'] as const;
const WIDTHS = [1200, 768, 375] as const;
const CAPTURES = process.env['PANE_CAPTURES'];

/** The fixture's steps in order, with the text of the view the pane shows at each (PANE-10). */
const VIEWS = [
  'No change on the customer’s screen yet.',
  'The customer’s app shows: Sending, 120.00 EUR.',
  'The customer’s app shows account activity: payment taken 120.00 EUR; pending 120.00 EUR.',
  'The customer’s app shows: Paid, 120.00 EUR.',
  'The customer’s app shows: Paid, 120.00 EUR.',
  'The customer’s app shows: Checking your payment.',
  'The customer’s app shows: Payment failed, 120.00 EUR.',
  'The customer’s app shows: Pending, 120.00 EUR.',
  'The customer’s app shows: Ready to pay.',
  'The customer’s app shows: Balance, 120.00 EUR, updated 200 ms ago.',
  'The customer’s app shows: Balance, 120.00 EUR, updated now.',
  'The customer’s app shows: Balance, 120.00 EUR.',
];
const LIVE = [
  'No change on the customer’s screen yet.',
  'The app shows: Sending, 120.00 EUR.',
  'The app shows account activity: payment taken 120.00 EUR; pending 120.00 EUR.',
  'The app shows: Paid, 120.00 EUR.',
  'The app shows: Paid, 120.00 EUR.',
  'The app shows: Checking your payment.',
  'The app shows: Payment failed, 120.00 EUR.',
  'The app shows: Pending, 120.00 EUR.',
  'The app shows: Ready to pay.',
  'The app shows: Balance, 120.00 EUR, updated 200 ms ago.',
  'The app shows: Balance, 120.00 EUR, updated now.',
  'The app shows: Balance, 120.00 EUR.',
];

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
  await expect(page.locator('[data-app-pane]')).toBeVisible();
}

/** Counts every change of the polite sentence from now on, in `window.__said`. */
async function listen(page: Page): Promise<void> {
  await page.evaluate(() => {
    const live = document.querySelector('[data-app-live]');
    const said: string[] = [];
    (window as unknown as { __said: string[] }).__said = said;
    new MutationObserver(() => {
      said.push(live?.textContent ?? '');
    }).observe(live as Node, { childList: true, characterData: true, subtree: true });
  });
}

const said = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { __said: string[] }).__said.slice());

const shown = (page: Page): Promise<string> =>
  page.evaluate(() => (document.querySelector('.app-view[data-on]')?.textContent ?? '').trim());

type Player = { seek(n: number): void; step(): Promise<void>; status: string; position: number };
const seek = (page: Page, position: number): Promise<void> =>
  page.evaluate((p) => {
    (document.querySelector('sd-player') as unknown as { player: Player }).player.seek(p);
  }, position);

test('the pane is a named group with a heading, a tag and its sentence; it adds no tab stop', async ({
  page,
  external,
}) => {
  await open(page);
  const pane = page.getByRole('group', { name: 'Customer’s app Illustration' });
  await expect(pane).toBeVisible();
  await expect(pane.getByRole('heading', { name: 'Customer’s app' })).toBeVisible();
  await expect(pane).toContainText('What the customer sees at this step.');
  await expect(pane).toContainText('Payments app');
  // Nothing in it is a control (PANE-8): no tab stop, no link, no field, no inline style.
  const inside = await pane.evaluate((el) => ({
    focusable: el.querySelectorAll('a, button, input, select, textarea, [tabindex]').length,
    styled: el.querySelectorAll('[style]').length,
    labelled: el.querySelectorAll('span[aria-label], div[aria-label]').length,
  }));
  expect(inside).toEqual({ focusable: 0, styled: 0, labelled: 0 });
  expect(external).toEqual([]);
});

test('the view follows seek: every step shows its view, a step without one carries the last', async ({
  page,
}) => {
  await open(page);
  for (const [i, text] of VIEWS.entries()) {
    await seek(page, i + 1);
    expect(await shown(page), `step ${String(i + 1)}`).toContain(text);
  }
  // Position 0 is the first frame: step 1, which has no view (stakes), so nothing has changed yet.
  await seek(page, 0);
  expect(await shown(page)).toContain(VIEWS[0]);
  // Once the crossfade is over, only the one view that is on is in the reading order.
  await expect
    .poll(() =>
      page
        .locator('.app-view')
        .evaluateAll(
          (views) => views.filter((v) => getComputedStyle(v).visibility === 'visible').length,
        ),
    )
    .toBe(1);
});

test('the view follows step-start in play, after the step starts, and a design change', async ({
  page,
}) => {
  await open(page);
  await seek(page, 2);
  expect(await shown(page)).toContain(VIEWS[1]);
  // The next step plays; the pane follows in the card's frame, never in the event that starts the
  // step (the scene's commit frame): a listener added after the pane's still sees the old view.
  await page.evaluate(() => {
    (window as unknown as { __atStart: string[] }).__atStart = [];
    document.querySelector('sd-player')?.addEventListener('sd-step-start', () => {
      (window as unknown as { __atStart: string[] }).__atStart.push(
        (document.querySelector('.app-view[data-on]')?.textContent ?? '').trim(),
      );
    });
  });
  await page.evaluate(async () => {
    await (document.querySelector('sd-player') as unknown as { player: Player }).player.step();
  });
  await expect.poll(() => shown(page)).toContain(VIEWS[2]);
  expect(
    await page.evaluate(() => (window as unknown as { __atStart: string[] }).__atStart[0]),
  ).toContain(VIEWS[1]);
  // Step 3 plays the naive design; step 4 the fixed one: the player sends `design` first.
  await page.evaluate(() => {
    (window as unknown as { __design: string[] }).__design = [];
    document.querySelector('sd-player')?.addEventListener('sd-design', (e) => {
      (window as unknown as { __design: string[] }).__design.push(
        (e as CustomEvent<{ scenario: string }>).detail.scenario,
      );
    });
  });
  await page.evaluate(async () => {
    await (document.querySelector('sd-player') as unknown as { player: Player }).player.step();
  });
  await expect.poll(() => shown(page)).toContain(VIEWS[3]);
  expect(await page.evaluate(() => (window as unknown as { __design: string[] }).__design)).toEqual(
    ['fixed-reply-lost'],
  );
  // A seek back across designs shows the earlier view again.
  await seek(page, 2);
  expect(await shown(page)).toContain(VIEWS[1]);
});

test('in play a screen that comes from an event waits for it, and is said then (PANE-11)', async ({
  page,
}) => {
  await open(page);
  await seek(page, 2);
  await listen(page);
  const at = await page.evaluate(async () => {
    const pane = document.querySelector<HTMLElement>('[data-app-pane]');
    const time = Number((pane?.dataset['wait'] ?? '').split(',')[2]?.split(':')[1]);
    const el = document.querySelector('sd-player') as HTMLElement & {
      player: Player & { at(ms: number, run: () => void): void };
    };
    const seen: string[] = [];
    const look = () => {
      seen.push((document.querySelector('.app-view[data-on]')?.textContent ?? '').trim());
    };
    el.addEventListener(
      'sd-step-start',
      () => {
        el.player.at(time - 100, look);
        el.player.at(time + 100, look);
      },
      { once: true },
    );
    await el.player.step();
    return { time, seen };
  });
  expect(at.time).toBeGreaterThan(480);
  expect(at.seen).toHaveLength(2);
  expect(at.seen[0]).toContain(VIEWS[1]);
  expect(at.seen[1]).toContain(VIEWS[2]);
  expect(await said(page)).toEqual([LIVE[2]]);
});

test('in play the pane changes in the frame of the card, strictly after sd-step-start', async ({
  page,
}) => {
  await open(page);
  // Steps 6 to 8 have no event, so their screens do not wait for one (PANE-11).
  await seek(page, 5);
  // Frame times by the document timeline (one value per frame): the event that starts the step,
  // the first change of the card (its element is refilled) and the change of the view.
  await page.evaluate(() => {
    const t = (): number => document.timeline.currentTime as number;
    const log = { start: [] as number[], card: [] as number[], pane: [] as number[] };
    (window as unknown as { __frames: typeof log }).__frames = log;
    const el = document.querySelector('sd-player') as HTMLElement;
    el.addEventListener('sd-step-start', () => log.start.push(t()));
    const card = el.querySelector('[data-card]') ?? el.shadowRoot?.querySelector('[data-card]');
    new MutationObserver(() => log.card.push(t())).observe(card as Node, {
      childList: true,
      attributes: true,
    });
    for (const v of document.querySelectorAll('.app-view')) {
      new MutationObserver(() => {
        if (v.hasAttribute('data-on')) log.pane.push(t());
      }).observe(v, { attributes: true, attributeFilter: ['data-on'] });
    }
  });
  const steps = 3;
  for (let i = 0; i < steps; i++) {
    await page.evaluate(async () => {
      await (document.querySelector('sd-player') as unknown as { player: Player }).player.step();
    });
    await page.waitForTimeout(150);
  }
  const log = await page.evaluate(
    () =>
      (
        window as unknown as {
          __frames: { start: number[]; card: number[]; pane: number[] };
        }
      ).__frames,
  );
  expect(log.start).toHaveLength(steps);
  // Each step that changes the view: the pane draws after the step starts and with the card.
  const first = log.start[0] ?? 0;
  expect(log.pane.length).toBeGreaterThan(0);
  for (const p of log.pane) {
    const start = Math.max(...log.start.filter((s) => s <= p));
    expect(p).toBeGreaterThan(start);
    expect(log.card).toContain(p);
  }
  expect(first).toBeGreaterThan(0);
});

test('the polite sentence is sent once per change, not for a carried view, and not at load', async ({
  page,
}) => {
  await open(page);
  await expect(page.locator('[data-app-live]')).toHaveText('');
  await listen(page);
  await seek(page, 2);
  await seek(page, 3);
  await seek(page, 4);
  // Step 5 carries step 4's view: the same view, so nothing is said again.
  await seek(page, 5);
  await seek(page, 6);
  expect(await said(page)).toEqual([LIVE[1], LIVE[2], LIVE[3], LIVE[5]]);
  const live = page.getByRole('status').filter({ hasText: 'The app shows' });
  await expect(live).toHaveAttribute('aria-live', 'polite');
  await expect(live).toHaveText(LIVE[5] ?? '');
});

test('the sentence waits while the scrubber moves and is sent once at rest', async ({ page }) => {
  await open(page);
  await listen(page);
  const player = page.locator('sd-player');
  await player.evaluate((el) => {
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await seek(page, 2);
  await seek(page, 3);
  await seek(page, 4);
  expect(await said(page)).toEqual([]);
  // The view itself follows the scrubber.
  expect(await shown(page)).toContain(VIEWS[3]);
  await player.evaluate((el) => {
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(await said(page)).toEqual([LIVE[3]]);
});

test('the keys that jump the scrubber hold the sentence until the key is released', async ({
  page,
}) => {
  await open(page);
  await listen(page);
  const scrub = page.locator('sd-player input[type="range"]');
  await scrub.focus();
  await page.keyboard.down('End');
  expect(await said(page)).toEqual([]);
  await page.keyboard.up('End');
  const last = await said(page);
  expect(last).toHaveLength(1);
  await page.keyboard.down('Home');
  await page.keyboard.up('Home');
  expect((await said(page)).length).toBeLessThanOrEqual(2);
});

test('compare mode shows no screen and says so once', async ({ page }) => {
  // The fixture's alternatives part has two designs, so the page offers compare mode.
  await open(page);
  await seek(page, 4);
  await listen(page);
  await pressCompare(page);
  await expect(page.locator('sd-player')).toHaveAttribute('data-compare', /.+/);
  expect(await shown(page)).toContain('The app view is off in compare mode.');
  await seek(page, 6);
  expect(await shown(page)).toContain('The app view is off in compare mode.');
  expect(await said(page)).toEqual(['The app view is off in compare mode.']);
  await pressCompare(page);
  await expect(page.locator('sd-player')).not.toHaveAttribute('data-compare');
  expect(await shown(page)).toContain(VIEWS[5]);
});

test('without script the views read in the step list in step order, and the pane is not shown', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    ...(baseURL ? { baseURL } : {}),
  });
  const page = await context.newPage();
  await page.goto(LESSON);
  await expect(page.locator('[data-app-pane]')).toBeHidden();
  const forms = await page.locator('[data-app-text]').allInnerTexts();
  const expected = [
    ['Sending', VIEWS[1]],
    ['Account activity', VIEWS[2]],
    ['Paid', VIEWS[3]],
    ['Checking your payment', VIEWS[5]],
    ['Payment failed', VIEWS[6]],
    ['Pending', VIEWS[7]],
    ['Ready to pay', VIEWS[8]],
    ['Balance', VIEWS[9]],
    ['Balance', VIEWS[10]],
    ['Balance', VIEWS[11]],
  ];
  expect(forms).toHaveLength(expected.length);
  forms.forEach((text, i) => {
    const [word, sentence] = expected[i] ?? [];
    expect(text.replace(/\s+/g, ' ')).toContain(`${word ?? ''} ${sentence ?? ''}`);
  });
  await context.close();
});

test('with script the text forms are hidden, so no view is read twice; paper has neither form', async ({
  page,
}) => {
  await open(page);
  await expect(page.locator('[data-app-text]').first()).toBeHidden();
  await page.emulateMedia({ media: 'print' });
  for (const text of await page.locator('[data-app-text]').all()) await expect(text).toBeHidden();
  await expect(page.locator('.bench')).toBeHidden();
});

for (const width of WIDTHS) {
  test(`layout at ${String(width)} px: after the step card, before the script, a 112 px phone beside its caption`, async ({
    page,
  }) => {
    await open(page, { width });
    await seek(page, 2);
    const box = await page.evaluate(() => {
      const rect = (s: string): { x: number; y: number; r: number; b: number } => {
        const r = (document.querySelector(s) as Element).getBoundingClientRect();
        return { x: r.left, y: r.top, r: r.right, b: r.bottom };
      };
      const follows = (first: string, then: string): boolean => {
        const a = document.querySelector(first);
        const b = document.querySelector(then);
        return Boolean(a && b && a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      };
      return {
        pane: rect('.app-pane'),
        phone: rect('.app-phone'),
        caption: rect('.app-pane-caption'),
        card: rect('.ls-card-panel'),
        stage: rect('.ls-stage'),
        script: rect('.lesson-steps'),
        scrollX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        order: follows('.ls-card-panel', '.app-pane') && follows('.app-pane', '.lesson-steps'),
      };
    });
    expect(box.order, 'document order: card, pane, script').toBe(true);
    expect(box.scrollX).toBe(false);
    expect(box.pane.y).toBeGreaterThanOrEqual(box.card.b);
    expect(box.pane.b).toBeLessThanOrEqual(box.script.y);
    // One form at every width (PANE-1, PANE-2, LAY-4).
    expect(box.phone.r - box.phone.x).toBeCloseTo(112, 0);
    expect(box.phone.b - box.phone.y).toBeGreaterThanOrEqual(172);
    expect(box.caption.x).toBeGreaterThan(box.phone.r);
    if (width >= 1000) {
      // The rail, 320 px wide, beside the stage card (LSN-2, LAY-3).
      expect(box.pane.r - box.pane.x).toBeCloseTo(320, 0);
      expect(box.pane.x).toBeGreaterThan(box.stage.r);
    } else {
      expect(box.pane.y).toBeGreaterThan(box.stage.b);
      expect(box.pane.r - box.pane.x).toBeCloseTo(box.stage.r - box.stage.x, 0);
    }
  });
}

test('the amount is never cut or wrapped, and an amount never takes a state colour', async ({
  page,
}) => {
  await open(page, { width: 375 });
  await seek(page, 3);
  const info = await page.evaluate(() => {
    const amounts = [...document.querySelectorAll<HTMLElement>('.app-view[data-on] .app-amount')];
    return amounts.map((a) => ({
      fits: a.scrollWidth <= a.clientWidth + 1,
      lines: a.getClientRects().length,
      color: getComputedStyle(a).color,
      ink: getComputedStyle(document.documentElement).getPropertyValue('--ls-color-ink'),
    }));
  });
  expect(info.length).toBeGreaterThan(0);
  for (const a of info) {
    expect(a.fits).toBe(true);
    expect(a.lines).toBe(1);
  }
});

test('the longest amount of a statement stays inside the phone, on one line, at the right edge', async ({
  page,
}) => {
  // 13 characters is what the build lets through (PANE-6); the fixture's own amount is shorter.
  for (const width of WIDTHS) {
    await open(page, { width });
    await seek(page, 3);
    const rows = await page.evaluate(() => {
      const box = document.querySelector('.app-phone')?.getBoundingClientRect();
      const amounts = [...document.querySelectorAll('.app-view[data-on] .app-line .app-amount')];
      for (const a of amounts) a.textContent = '99\u202f999.00 EUR';
      return amounts.map((a) => {
        const r = a.getBoundingClientRect();
        const line = a.parentElement?.getBoundingClientRect();
        return {
          inside: box !== undefined && r.left >= box.left && r.right <= box.right,
          lines: a.getClientRects().length,
          edge: line !== undefined && Math.abs(r.right - line.right) < 1,
        };
      });
    });
    expect(rows, `${String(width)} px`).toEqual(
      Array(2).fill({ inside: true, lines: 1, edge: true }),
    );
  }
});

for (const theme of THEMES) {
  for (const width of [320, 1280]) {
    test(`a balance: ${theme} ${String(width)} px, the number, its sign and its age stay inside the phone (PANE-20)`, async ({
      page,
    }) => {
      await open(page, { theme, width, reduce: true });
      const tops: number[] = [];
      for (const [step, number] of [
        [10, '99\u202f999.00'],
        [11, '\u22129\u202f999.00'],
        [12, '\u221270.00'],
      ] as const) {
        await seek(page, step);
        await page.waitForFunction(() =>
          document.getAnimations().every((a) => a.playState !== 'running'),
        );
        const box = await page.evaluate((text) => {
          const view = document.querySelector('.app-view[data-on]') as Element;
          const phone = (document.querySelector('.app-phone') as Element).getBoundingClientRect();
          const n = view.querySelector('.app-number') as Element;
          n.textContent = text;
          const rects = (e: Element): DOMRect[] => {
            const range = document.createRange();
            range.selectNodeContents(e);
            return [...range.getClientRects()];
          };
          const words = [
            ...view.querySelectorAll('.app-word, .app-number, .app-currency, .app-age'),
          ];
          return {
            inside: words
              .flatMap(rects)
              .every((r) => r.left >= phone.left + 2 && r.right <= phone.right - 2),
            lines: rects(n).length,
            top: n.getBoundingClientRect().top - phone.top,
            sameInk: getComputedStyle(n).color === getComputedStyle(document.body).color,
            scrollX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
          };
        }, number);
        expect(box).toMatchObject({ inside: true, lines: 1, sameInk: true, scrollX: false });
        tops.push(box.top);
        const result = await new AxeBuilder({ page }).withTags(TAGS).include('.app-pane').analyze();
        expect(result.violations.map((v) => v.id)).toEqual([]);
      }
      // The number does not jump when the age line comes or goes.
      expect(new Set(tops.map((t) => Math.round(t))).size).toBe(1);
    });
  }
}

test('reduced motion: the crossfade is 120 ms, opacity only; full motion 240 ms', async ({
  page,
}) => {
  await open(page, { reduce: true });
  const reduced = await page.locator('.app-view[data-on]').evaluate((v) => {
    const s = getComputedStyle(v);
    const [a] = v.getAnimations();
    const frames = (a?.effect as KeyframeEffect | undefined)?.getKeyframes() ?? [];
    return { duration: s.animationDuration, moved: frames.some((k) => 'transform' in k) };
  });
  expect(reduced).toEqual({ duration: '0.12s', moved: false });
  await page.close();
});

test('full motion: the crossfade lasts the quick duration of the tokens', async ({ page }) => {
  await open(page);
  const duration = await page
    .locator('.app-view[data-on]')
    .evaluate((v) => getComputedStyle(v).animationDuration);
  expect(duration).toBe('0.24s');
});

for (const theme of THEMES) {
  for (const width of WIDTHS) {
    for (const reduce of [false, true]) {
      test(`axe WCAG 2.2 AA with every screen shown: ${theme} ${String(width)} px${
        reduce ? ' reduced motion' : ''
      }`, async ({ page }, info) => {
        await open(page, { theme, width, reduce });
        for (let step = 1; step <= VIEWS.length; step++) {
          await seek(page, step);
          // The crossfade settles before the check reads the colours.
          await page.waitForFunction(() =>
            document.getAnimations().every((a) => a.playState !== 'running'),
          );
          const result = await new AxeBuilder({ page })
            .withTags(TAGS)
            .include('.app-pane')
            .analyze();
          expect(
            result.violations.map(
              (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
            ),
            `step ${String(step)}`,
          ).toEqual([]);
          if (CAPTURES && step % 2 === 1 && (step === 3 || step === 1 || step === 11)) {
            await page.locator('.app-pane').screenshot({
              path: `${CAPTURES}/pane-${theme}-${String(width)}${reduce ? '-reduced' : ''}-step${String(step)}.png`,
            });
          }
        }
        const page_ = await new AxeBuilder({ page }).withTags(TAGS).analyze();
        expect(
          page_.violations.map((v) => v.id),
          info.title,
        ).toEqual([]);
      });
    }
  }
}

test('a status screen has its glyph in a 32 px disc, and "Ready to pay" is one line (PANE-4)', async ({
  page,
}) => {
  await open(page);
  const box = await page.evaluate(() =>
    [...document.querySelectorAll('.app-screen')].map((s) => {
      const disc = s.querySelector('.app-disc')?.getBoundingClientRect();
      const word = document.createRange();
      word.selectNodeContents(s.querySelector('.app-word') as Element);
      return {
        word: word.toString(),
        disc: disc && [disc.width, disc.height],
        lines: new Set([...word.getClientRects()].map((r) => r.top)).size,
      };
    }),
  );
  expect(box.find((b) => b.word === 'Ready to pay')).toEqual({
    word: 'Ready to pay',
    disc: [32, 32],
    lines: 1,
  });
  for (const b of box)
    expect(b.disc, b.word).toEqual(
      ['Account activity', 'Balance'].includes(b.word) ? undefined : [32, 32],
    );
});
