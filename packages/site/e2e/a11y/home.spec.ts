// Browser test of the home page (P1-139; HOME-1 to HOME-12), run by the Playwright runner of P0-43
// (`pnpm e2e`): the loop and its Pause, the off-screen and hidden-tab stops, the reduced form, the
// title's mark, the previews, the cards and the planned list.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';

const HOME = '/en/';
const hero = (page: Page) => page.locator('[data-hero]');
const toggle = (page: Page) => page.locator('[data-hero-toggle]');

async function open(page: Page): Promise<void> {
  await page.goto(HOME);
  await expect(page.locator('[data-hero] [data-player-mount]')).toHaveAttribute(
    'data-state',
    'ready',
  );
  await expect(toggle(page)).toBeVisible();
}

/** The animations that run now, in the hero or in the previews. */
const running = (page: Page, scope: string): Promise<number> =>
  page.evaluate(
    (selector) =>
      document.getAnimations().filter((a) => {
        const target = (a.effect as KeyframeEffect | null)?.target;
        return a.playState === 'running' && target?.closest(selector) != null;
      }).length,
    scope,
  );

/**
 * What is wrong in the still on screen: a slip, tag or marker that the edge of the viewport cuts,
 * a slip or tag that covers another one, and a slip or tag that lies on a node. Also the
 * number of parts in view and the smallest text size, in px on the screen.
 */
const stillFaults = (page: Page) =>
  page.evaluate(() => {
    const view = document.querySelector('.hero-view');
    if (!view) throw new Error('no hero');
    const all = (selector: string) => [...view.querySelectorAll<SVGGraphicsElement>(selector)];
    const frame = view.getBoundingClientRect();
    const box = (el: Element) => {
      const { left, right, top, bottom } = el.getBoundingClientRect();
      const name = `${el.closest('[data-id]')?.getAttribute('data-id') ?? ''} ${el.getAttribute('class') ?? ''}`;
      return { name, left, right, top, bottom };
    };
    type Box = ReturnType<typeof box>;
    // Half a px for the outline.
    const meet = (a: Box, b: Box) =>
      a.left < b.right - 0.5 &&
      b.left < a.right - 0.5 &&
      a.top < b.bottom - 0.5 &&
      b.top < a.bottom - 0.5;
    const slips = all('.ls-packet').map((p) =>
      [...p.querySelectorAll('.ls-packet__shape, .ls-tag, .ls-stamp')].map(box),
    );
    const markers = all('.ls-order, .ls-edge__badge, .ls-chip').map(box);
    const faults: string[] = [];
    let parts = 0;
    for (const b of [...slips.flat(), ...markers]) {
      if (b.left >= frame.right || b.right <= frame.left) continue;
      parts += 1;
      if (
        b.left < frame.left ||
        b.right > frame.right ||
        b.top < frame.top ||
        b.bottom > frame.bottom
      )
        faults.push(`${b.name} is cut`);
    }
    const nodes = all('.ls-node__box').map(box);
    slips.forEach((slip, i) => {
      for (const a of slip) {
        for (const b of [...slips.slice(i + 1).flat(), ...nodes])
          if (meet(a, b)) faults.push(`${a.name} covers ${b.name}`);
      }
    });
    const sizes = all('text').map(
      (t) => parseFloat(getComputedStyle(t).fontSize) * (t.getScreenCTM()?.a ?? 0),
    );
    return { faults, parts, text: Math.min(...sizes) };
  });

test.describe('motion allowed', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('the hero starts by itself, and Pause stops it and every preview', async ({ page }) => {
    await open(page);
    await hero(page).scrollIntoViewIfNeeded();
    await expect(hero(page)).toHaveAttribute('data-motion', 'run');
    await expect(toggle(page)).toHaveText('Pause');
    const box = await toggle(page).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    // The loop is not an action of the learner: its captions are not read out.
    await expect(page.locator('[data-hero-bar]')).toHaveAttribute('aria-live', 'off');

    await toggle(page).focus();
    await page.keyboard.press('Enter');
    await expect(toggle(page)).toHaveText('Play');
    await expect(toggle(page)).toBeFocused();
    await expect(hero(page)).toHaveAttribute('data-motion', 'stop');
    await expect.poll(() => running(page, 'sd-player')).toBe(0);

    // The previews stay still too, in view and under the pointer.
    const card = page.locator('.lesson-card').first();
    await card.scrollIntoViewIfNeeded();
    await card.hover();
    await expect(card.locator('[data-preview]')).toHaveAttribute('data-run', '');
    expect(await running(page, '[data-preview]')).toBe(0);

    await toggle(page).click();
    await expect(toggle(page)).toHaveText('Pause');
    await card.scrollIntoViewIfNeeded();
    await expect.poll(() => running(page, '[data-preview]')).toBeGreaterThan(0);
  });

  test('the loop goes to its second chunk', async ({ page }) => {
    await open(page);
    await hero(page).scrollIntoViewIfNeeded();
    await expect(page.locator('[data-chunk]:not([hidden])')).toHaveCount(1);
    await expect(page.locator('[data-chunk]').nth(1)).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-chunk]').first()).toBeHidden();
  });

  for (const width of [320, 335, 375]) {
    test(`at ${String(width)} px the loop rests with its slips whole`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width, height: 900 });
      await open(page);
      // Pause at the end of each chunk, so that the scene is at rest while it is measured.
      await page.evaluate(() => {
        type Host = HTMLElement & {
          player: { on(e: 'step-complete', f: (step: { index: number }) => void): void };
        };
        const root = document.querySelector<HTMLElement>('[data-hero]');
        root?.querySelector<Host>('sd-player')?.player.on('step-complete', ({ index }) => {
          root.dataset['rest'] = String(index);
          root.querySelector<HTMLElement>('[data-hero-toggle]')?.click();
        });
      });
      await hero(page).scrollIntoViewIfNeeded();
      for (let chunk = 0; chunk < 4; chunk += 1) {
        await expect(hero(page)).toHaveAttribute('data-rest', String(chunk), { timeout: 20_000 });
        await expect(toggle(page)).toHaveText('Play');
        expect((await stillFaults(page)).faults, `chunk ${String(chunk + 1)}`).toEqual([]);
        await toggle(page).click();
      }
    });
  }

  test('the loop stops off screen, and goes on in view', async ({ page }) => {
    await open(page);
    await page.locator('.sample-link').scrollIntoViewIfNeeded();
    await page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
    });
    await expect(hero(page)).toHaveAttribute('data-motion', 'stop');
    await expect.poll(() => running(page, 'sd-player')).toBe(0);
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    await hero(page).scrollIntoViewIfNeeded();
    await expect(hero(page)).toHaveAttribute('data-motion', 'run');
  });

  test('the loop stops in a hidden tab', async ({ page }) => {
    await open(page);
    await hero(page).scrollIntoViewIfNeeded();
    await expect(hero(page)).toHaveAttribute('data-motion', 'run');
    const hide = (hidden: boolean): Promise<void> =>
      page.evaluate((value) => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
        document.dispatchEvent(new Event('visibilitychange'));
      }, hidden);
    await hide(true);
    await expect(hero(page)).toHaveAttribute('data-motion', 'stop');
    expect(await running(page, 'sd-player')).toBe(0);
    await hide(false);
    await expect(hero(page)).toHaveAttribute('data-motion', 'run');
  });

  test('a preview stops when its card leaves the view', async ({ page }) => {
    await open(page);
    const preview = page.locator('.lesson-card [data-preview]').first();
    await preview.scrollIntoViewIfNeeded();
    await expect(preview).toHaveAttribute('data-run', '');
    await expect.poll(() => running(page, '[data-preview]')).toBeGreaterThan(0);
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    await expect(page.locator('[data-preview][data-run]')).toHaveCount(0);
    await expect.poll(() => running(page, '[data-preview]')).toBe(0);
  });

  test('with no Pause that works, no preview starts by itself', async ({ page }) => {
    // The hero's trace is not JSON, so its player fails and its button stays hidden.
    await page.route(`**${HOME}`, async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace('data-trace="', 'data-trace="x');
      await route.fulfill({ response, body });
    });
    await page.goto(HOME);
    await expect(page.locator('[data-hero] [data-player-mount]')).toHaveAttribute(
      'data-state',
      'failed',
    );
    await expect(toggle(page)).toBeHidden();
    const card = page.locator('.lesson-card').first();
    await card.scrollIntoViewIfNeeded();
    // The card's reveal comes from the same script and the same view, so the page has had its turn.
    await expect(card).toHaveAttribute('data-reveal', 'in');
    await expect(page.locator('[data-preview][data-run]')).toHaveCount(0);
    expect(await running(page, '[data-preview]')).toBe(0);
  });

  test('the label says that a run plays, only while it plays', async ({ page }) => {
    await open(page);
    await hero(page).scrollIntoViewIfNeeded();
    const label = page.locator('.hero-live');
    await expect(label).toHaveText('Playing a real run');
    await expect(label).toBeVisible();
    await toggle(page).click();
    await expect(label).toBeHidden();
  });

  test('each section shows once it is in view', async ({ page }) => {
    await open(page);
    for (const part of await page.locator('[data-reveal]').all()) {
      await part.scrollIntoViewIfNeeded();
      await expect(part).not.toHaveAttribute('data-reveal', 'wait');
      await expect(part).toHaveCSS('opacity', '1');
    }
  });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the hero shows the last still, and "Next step" goes through the four', async ({ page }) => {
    await open(page);
    await expect(hero(page)).toHaveAttribute('data-motion', 'still');
    await expect(toggle(page)).toHaveText('Next step');
    const captions = page.locator('[data-chunk]');
    await expect(captions).toHaveCount(4);
    await expect(captions.nth(3)).toBeVisible();
    for (let i = 0; i < 4; i += 1) {
      await toggle(page).click();
      await expect(captions.nth(i)).toBeVisible();
      await expect(page.locator('[data-chunk]:not([hidden])')).toHaveCount(1);
    }
    // Nothing moves on the page, also with a card in view and under the pointer.
    const card = page.locator('.lesson-card').first();
    await card.scrollIntoViewIfNeeded();
    await card.hover();
    expect(await running(page, 'main')).toBe(0);
    await expect(page.locator('[data-reveal="wait"]')).toHaveCount(0);
  });

  // One width or more in each range of home.css, and the ends of the ranges.
  for (const width of [
    1280, 1232, 1231, 1024, 934, 933, 860, 768, 730, 729, 640, 536, 535, 430, 400, 390, 375, 374,
    360, 344, 340, 339, 334, 327, 320,
  ]) {
    test(`at ${String(width)} px every still shows its slips whole, in text of 12 px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await open(page);
      for (let still = 1; still <= 4; still += 1) {
        await toggle(page).click();
        const m = await stillFaults(page);
        expect(m.parts, 'the still has slips, tags or markers').toBeGreaterThan(0);
        expect(m.faults, `still ${String(still)}`).toEqual([]);
        // TYP-4. The player rounds its scale to 0.001, so another width can be 0.1% off.
        expect(m.text).toBeGreaterThanOrEqual(width === 1280 ? 12 : 11.98);
      }
    });
  }

  for (const width of [768, 375]) {
    test(`at ${String(width)} px a node with the focus is in view, and the view of the still comes back`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await open(page);
      const view = page.locator('.hero-view');
      const shown = () =>
        view.evaluate((v) => [
          v.scrollLeft,
          v.scrollTop,
          getComputedStyle(v.querySelector('.ls-scene') as Element).transform,
        ]);
      const before = await shown();
      await page.locator('.actions a').last().focus();
      const seen = new Set<string | null>();
      for (let i = 0; i < 6; i += 1) {
        await page.keyboard.press('Tab');
        const node = page.locator('.hero-view .ls-node:focus');
        await expect(node).toHaveCount(1);
        seen.add(await node.getAttribute('data-id'));
        const out = await node.evaluate((n) => {
          const box = n.querySelector('.ls-node__box')?.getBoundingClientRect();
          const frame = n.closest('.hero-view')?.getBoundingClientRect();
          if (!box || !frame) throw new Error('no node');
          return Math.max(
            frame.left - box.left,
            box.right - frame.right,
            frame.top - box.top,
            box.bottom - frame.bottom,
          );
        });
        expect(out, 'the node is inside the viewport').toBeLessThanOrEqual(0);
      }
      expect(seen.size).toBe(6);
      await page.keyboard.press('Tab');
      await expect(toggle(page)).toBeFocused();
      expect(await shown()).toEqual(before);
    });
  }
});

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`the page logs no error, ${reducedMotion}`, async ({ browser, baseURL }) => {
    // The suite blocks the service worker, and the page says so. Here it registers.
    const context = await browser.newContext({
      baseURL: baseURL ?? '',
      serviceWorkers: 'allow',
      reducedMotion,
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(String(e)));
    await open(page);
    await hero(page).scrollIntoViewIfNeeded();
    if (reducedMotion === 'reduce')
      for (let still = 1; still <= 4; still += 1) await toggle(page).click();
    // The second chunk draws new messages.
    else await expect(page.locator('[data-chunk]').nth(1)).toBeVisible({ timeout: 15_000 });
    expect(errors).toEqual([]);
    await context.close();
  });
}

test('no script: the four captions are a list, and there is no dead button', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL: baseURL ?? '' });
  const page = await context.newPage();
  await page.goto(HOME);
  await expect(page.locator('[data-chunk]')).toHaveCount(4);
  for (const caption of await page.locator('[data-chunk]').all())
    await expect(caption).toBeVisible();
  await expect(toggle(page)).toBeHidden();
  await expect(page.locator('.lesson-card').first()).toBeVisible();
  await context.close();
});

for (const width of [1280, 768, 375]) {
  test(`at ${String(width)} px the mark stays in its line and nothing overflows`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    const m = await page.evaluate(() => {
      const title = document.querySelector<HTMLElement>('.hero-title');
      const mark = document.querySelector<HTMLElement>('.hero-mark');
      if (!title || !mark) throw new Error('no title');
      const size = parseFloat(getComputedStyle(title).fontSize);
      const line = parseFloat(getComputedStyle(title).lineHeight);
      const text = mark.getBoundingClientRect();
      const fill = getComputedStyle(mark, '::before');
      return {
        size,
        line,
        rects: mark.getClientRects().length,
        top: parseFloat(fill.top),
        bottom: parseFloat(fill.bottom),
        height: text.height,
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(m.rects, 'the phrase does not wrap').toBe(1);
    // The font's box is 1.025 em above the baseline and 0.275 em under it (HOME-2).
    expect(m.height / m.size).toBeCloseTo(1.3, 1);
    const above = 1.025 - m.top / m.size;
    const under = 0.275 - m.bottom / m.size;
    expect(above, 'at or under the cap line').toBeLessThanOrEqual(0.7);
    expect(under).toBeLessThanOrEqual(0.245);
    // The descenders of the line above end 0.25 em under its baseline, so the fill is clear of them.
    expect(m.line / m.size - above).toBeGreaterThan(0.25);
    expect(m.overflow).toBeLessThanOrEqual(0);
  });
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`axe finds nothing, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await open(page);
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(violations).toEqual([]);
  });
}

test('one primary action, which opens the lesson that the hero plays', async ({ page }) => {
  await open(page);
  await expect(page.locator('.button-primary')).toHaveCount(1);
  await expect(page.locator('.button-primary')).toHaveText(/Open this lesson/);
  await expect(page.locator('.button-primary')).toHaveAttribute(
    'href',
    '/en/lessons/b1-idempotency-keys/',
  );
});

test('no lesson is planned: the ten R1 lessons, B5, B7, C1, C2, C4, D2, D4, D7, E5, G3, G4 and G5 are built', async ({
  page,
}) => {
  await open(page);
  const planned = page.locator('.line-list [data-planned]');
  await expect(planned).toHaveCount(0);
  // prettier-ignore
  const ids = ['a1', 'a2', 'b1', 'b2', 'b3', 'b5', 'b7', 'c1', 'c2', 'c4', 'd1', 'd2', 'd3', 'd4', 'd7', 'e1', 'e2', 'e5', 'g1', 'g3', 'g4', 'g5'];
  for (const id of ids) {
    await expect(page.locator(`[data-lesson="${id}"][data-planned]`)).toHaveCount(0);
  }
});

// No message of the rate limiter model has an amount, so the preview of E2 shows none.
const CARDS: readonly (readonly [id: string, name: string, slug: string, amount?: string])[] = [
  ['a1', 'Anatomy of a payment request', 'a1-anatomy-of-a-payment-request'],
  ['a2', 'Timeouts, retries and the unknown outcome', 'a2-timeouts-retries-unknown-outcome'],
  ['b1', 'Idempotency keys', 'b1-idempotency-keys'],
  ['b2', 'Money types and the double-entry ledger', 'b2-money-types-double-entry-ledger'],
  ['b3', 'Isolation levels and balances', 'b3-isolation-levels-and-balances'],
  ['b5', 'Holds, authorisations and available balance', 'b5-holds-and-available-balance'],
  [
    'b7',
    'Decimals and rounding in ledgers',
    'b7-decimals-and-rounding-in-ledgers',
    '8\u202f000.00 EUR',
  ],
  ['c1', 'Replication and RPO', 'c1-replication-and-rpo'],
  ['c2', 'Consistency for balances', 'c2-consistency-for-balances', '240.00 EUR'],
  [
    'c4',
    'Caching, and what must never be cached',
    'c4-caching-what-must-never-be-cached',
    '70.00 EUR',
  ],
  ['d1', 'Dual writes, the transactional outbox and CDC', 'd1-dual-writes-outbox-cdc'],
  ['d2', 'Queues and logs', 'd2-queues-and-logs'],
  ['d3', 'Saga for transfers', 'd3-saga-for-transfers'],
  ['d4', 'Inbox: the idempotent consumer', 'd4-inbox-idempotent-consumer', '100.00 EUR'],
  // No message of the event format model has an amount.
  ['d7', 'Data formats: JSON, Protobuf and Avro', 'd7-data-formats', ''],
  ['e1', 'Circuit breaker and bulkhead', 'e1-circuit-breaker-bulkhead'],
  ['e2', 'Rate limiting for open banking APIs', 'e2-rate-limiting-open-banking', ''],
  ['e5', 'Stand-in processing', 'e5-stand-in-processing', '110.00 EUR'],
  ['g1', 'Reconciliation', 'g1-reconciliation'],
  ['g3', 'Active-passive disaster recovery', 'g3-active-passive-disaster-recovery'],
  ['g4', 'Active-active regions', 'g4-active-active-regions', '300.00 EUR'],
  [
    'g5',
    'Safe schema migration with expand and contract',
    'g5-safe-schema-migration-expand-contract',
  ],
];
for (const [id, name, slug, amount = '120.00 EUR'] of CARDS) {
  test(`the card of ${id} links to its lesson, with a preview and its badge`, async ({ page }) => {
    await open(page);
    const card = page.locator(`.lesson-grid [data-lesson="${id}"]`);
    await expect(card).toHaveCount(1);
    await expect(card.getByRole('link', { name })).toHaveAttribute('href', `/en/lessons/${slug}/`);
    await expect(card.locator('.badge[data-status="unreviewed"]')).toContainText('Unreviewed');
    await expect(card.locator('[data-preview]')).toHaveAttribute('aria-hidden', 'true');
    const preview = card.locator('[data-preview]');
    if (amount) await expect(preview).toContainText(amount);
    else await expect(preview).not.toContainText('EUR');
    await expect(card).not.toContainText('Planned');
  });
}
