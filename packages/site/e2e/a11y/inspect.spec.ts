// Browser test of the message inspector (P1-280, P1-281; INS-1 to INS-36). Most tests use the
// fixture lesson `insp` (packages/site/fixtures/inspect), whose text does not change. Its marked
// steps are 2, 5, 6 and 7. Step 6 sends a reply that is lost and then the retry. The last tests use
// the published lessons A1, A2 and B1.
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';

const LESSON = '/_fixtures/inspect/en/lessons/insp-payload-inspector/';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const SIZES = [
  [320, 568],
  [375, 667],
  [768, 1024],
  [1280, 720],
  [2560, 1440],
  [3840, 2160],
] as const;

type Host = HTMLElement & {
  player: { seek(n: number): void; position: number };
  onCompareKey(): boolean;
};
interface Options {
  readonly width?: number;
  readonly height?: number;
  readonly theme?: 'sheet' | 'vault';
  readonly reduce?: boolean;
  readonly path?: string;
}

async function open(page: Page, o: Options = {}): Promise<void> {
  await page.setViewportSize({ width: o.width ?? 1280, height: o.height ?? 720 });
  await page.addInitScript((t) => {
    window.localStorage.setItem('sda-theme', t);
  }, o.theme ?? 'sheet');
  await page.emulateMedia({ reducedMotion: o.reduce === true ? 'reduce' : 'no-preference' });
  await page.goto(o.path ?? LESSON);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
}
const seek = (page: Page, position: number): Promise<void> =>
  page.evaluate((n) => {
    document.querySelector<Host>('sd-player')?.player.seek(n);
  }, position);
const position = (page: Page): Promise<number | undefined> =>
  page.evaluate(() => document.querySelector<Host>('sd-player')?.player.position);
const compare = (page: Page): Promise<boolean | undefined> =>
  page.evaluate(() => document.querySelector<Host>('sd-player')?.onCompareKey());

const opener = (page: Page): Locator => page.getByRole('button', { name: 'Inspect message' });
const panel = (page: Page): Locator => page.getByRole('region', { name: 'Message inspector' });
const title = (page: Page): Locator => page.locator('.inspect-title');
const count = (page: Page): Locator => page.locator('.inspect-count');
const spoken = (page: Page): Locator => page.locator('.inspect [role="status"]');
const row = (page: Page, name: string): Locator =>
  page.locator('.inspect tbody tr:not(.inspect-detail)').filter({ hasText: name });

test('the button is on the marked steps only, and a lesson with none has nothing of it', async ({
  page,
}) => {
  await open(page);
  for (const [n, marked] of [
    [1, false],
    [2, true],
    [3, false],
    [6, true],
    [8, false],
  ] as const) {
    await seek(page, n);
    await expect(opener(page)).toHaveCount(marked ? 1 : 0);
  }
  await open(page, { path: '/en/lessons/b2-money-types-double-entry-ledger/' });
  await expect(page.locator('[data-inspect]')).toHaveCount(0);
  await expect(page.locator('link[href*="inspect"], script[src*="nspect"]')).toHaveCount(0);
});

test('the panel loads at the first open, and a closed panel leaves the page as it was', async ({
  page,
}) => {
  const asked: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('inspect-panel')) asked.push(r.url());
  });
  // Count the listeners that are added and not removed, by signal or by call.
  await page.addInitScript(() => {
    const w = window as unknown as { live: number };
    w.live = 0;
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called with its own `this`.
    const add = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (type, run, o) {
      const signal = typeof o === 'object' ? o.signal : undefined;
      // `once` listeners and those of AbortSignal itself are not kept.
      if (!(this instanceof AbortSignal) && !(typeof o === 'object' && o.once)) {
        w.live++;
        if (signal) add.call(signal, 'abort', () => w.live--, { once: true });
      }
      add.call(this, type, run, o);
    };
  });
  await open(page);
  await seek(page, 2);
  await expect(opener(page)).toBeVisible();
  await page.waitForLoadState('networkidle');
  const measure = (): Promise<{ nodes: number; live: number }> =>
    page.evaluate(() => ({
      nodes: document.querySelectorAll('*').length,
      live: (window as unknown as { live: number }).live,
    }));
  const before = await measure();
  expect(asked).toEqual([]);

  await opener(page).click();
  await expect(panel(page)).toBeVisible();
  expect(asked).toHaveLength(1);
  const during = await measure();
  expect(during.nodes).toBeGreaterThan(before.nodes);
  expect(during.live).toBeGreaterThan(before.live);

  await page.getByRole('button', { name: 'Close the message inspector' }).click();
  await expect(page.locator('.inspect')).toHaveCount(0);
  expect(await measure()).toEqual(before);
  await opener(page).click();
  await expect(panel(page)).toBeVisible();
  expect(asked).toHaveLength(1);
});

test('two presses while the script loads open one panel', async ({ page }) => {
  await open(page);
  await seek(page, 2);
  await expect(opener(page)).toBeVisible();
  await opener(page).evaluate((b: HTMLElement) => {
    b.click();
    b.click();
  });
  await expect(panel(page)).toHaveCount(1);
});

test('a script that does not load leaves a sentence in the step card', async ({ page }) => {
  await page.context().route('**/inspect-panel*', (route) => route.abort());
  await open(page);
  await seek(page, 2);
  await opener(page).click();
  await expect(page.locator('.inspect-open [role="status"]')).toHaveText(
    'The message inspector did not load. Load the page again.',
  );
});

test('the rows are the fields of the trace, also when a field is not there', async ({ page }) => {
  await open(page);
  await seek(page, 6);
  await opener(page).click();
  await expect(count(page)).toHaveText('Message 1 of 2');
  await expect(page.locator('.inspect-route')).toContainText('From Payments API to Mobile app');
  await expect(page.locator('.inspect-meta')).toContainText('Reply · sent at 40 ms');
  await expect(page.locator('.inspect-tag')).toHaveText('Lost');
  await expect(page.locator('.inspect')).toContainText('This message did not arrive.');
  await expect(row(page, 'Idempotency key')).toContainText('Not in this message');
  await expect(row(page, 'Idempotency key').getByRole('button')).toHaveCount(0);
  await expect(spoken(page)).toBeEmpty();

  await page.getByRole('button', { name: 'Next message' }).click();
  await expect(page.locator('.inspect-meta')).toHaveText('Request · sent at 200 ms');
  await expect(page.locator('.inspect')).not.toContainText('This message did not arrive.');
  await expect(row(page, 'Operation')).toContainText('pay');
  await expect(row(page, 'Reference')).toContainText('tr-1');
  await expect(row(page, 'Idempotency key')).toContainText('k-1');
  await expect(row(page, 'Amount')).toContainText('120.00 EUR');
  await expect(row(page, 'Attempt')).toContainText('2');
  await expect(spoken(page)).toHaveText('Message 2 of 2. Pay, from Mobile app to Payments API.');
});

test('a row opens its detail with a click, Enter and Space', async ({ page }) => {
  await open(page);
  await seek(page, 6);
  await opener(page).click();
  const amount = page.getByRole('button', { name: 'Amount' });
  const detail = page.locator('#ls-inspect-amount');
  await expect(detail).toBeHidden();
  await row(page, 'Amount').click({ position: { x: 200, y: 10 } });
  await expect(amount).toHaveAttribute('aria-expanded', 'true');
  await expect(detail).toContainText('{"minor":"12000","currency":"EUR"}');
  await expect(detail).toContainText('Money');
  await amount.focus();
  const at = await position(page);
  await page.keyboard.press('Enter');
  await expect(detail).toBeHidden();
  await page.keyboard.press('Space');
  await expect(detail).toBeVisible();
  expect(await position(page)).toBe(at);
});

test('a value that looks like HTML shows as text', async ({ page }) => {
  await page.route(`**${LESSON}`, async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replaceAll(
      '&quot;tr-1&quot;',
      '&quot;&lt;img src=x&gt;&quot;',
    );
    await route.fulfill({ response, body });
  });
  await open(page);
  await seek(page, 6);
  await opener(page).click();
  await expect(row(page, 'Reference')).toContainText('<img src=x>');
  await expect(page.locator('.inspect img')).toHaveCount(0);
});

test('the keys: I, Escape and the arrows, with the focus in its place', async ({ page }) => {
  await open(page);
  await seek(page, 5);
  await opener(page).focus();
  await page.keyboard.press('i');
  await expect(title(page)).toBeFocused();
  await expect(opener(page)).toHaveAttribute('aria-expanded', 'true');

  // INS-29: the tab order.
  const order: string[] = [];
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Tab');
    order.push(await page.evaluate(() => document.activeElement?.textContent.trim() ?? ''));
  }
  expect(order).toEqual([
    'Pin',
    'Close the message inspector',
    'Previous message',
    'Next message',
    'Operation',
  ]);

  // INS-27: the arrows step, and the panel follows and keeps the focus.
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => position(page)).toBe(6);
  await expect(page.locator('.inspect-meta')).toContainText('sent at 40 ms');
  await expect(page.getByRole('button', { name: 'Operation' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('.inspect')).toHaveCount(0);
  await expect(opener(page)).toBeFocused();

  // A step with no button: the focus goes to Play, and `I` opens nothing.
  await page.keyboard.press('i');
  await expect(panel(page)).toBeVisible();
  await seek(page, 8);
  await expect(panel(page)).toContainText('This step has no message to inspect.');
  await page.keyboard.press('i');
  await expect(page.locator('.inspect')).toHaveCount(0);
  await expect(page.locator('[data-control="play"]')).toBeFocused();
  await page.keyboard.press('i');
  await expect(page.locator('.inspect')).toHaveCount(0);
});

test('the message buttons go on to the step beside, and stop at the ends', async ({ page }) => {
  await open(page);
  await seek(page, 6);
  await opener(page).click();
  const next = page.getByRole('button', { name: 'Next message' });
  const prev = page.getByRole('button', { name: 'Previous message' });
  await next.click();
  await expect(count(page)).toHaveText('Message 2 of 2');
  await next.click();
  await expect.poll(() => position(page)).toBe(7);
  await expect(count(page)).toHaveText('Message 1 of 1');
  // INS-30: the step announcement speaks, so the panel does not.
  await expect(spoken(page)).toBeEmpty();
  await prev.click();
  await expect(count(page)).toHaveText('Message 2 of 2');
  expect(await position(page)).toBe(6);
  await expect(spoken(page)).toBeEmpty();

  await seek(page, 1);
  await expect(prev).toHaveAttribute('aria-disabled', 'true');
  await expect(next).toHaveAttribute('aria-disabled', 'false');
  await expect(count(page)).toBeHidden();
  await seek(page, 12);
  await expect(next).toHaveAttribute('aria-disabled', 'true');
  await expect(prev).toHaveAttribute('aria-disabled', 'false');
});

test('Pin keeps the message while the steps change', async ({ page }) => {
  await open(page);
  await seek(page, 6);
  await opener(page).click();
  const pin = page.getByRole('button', { name: 'Pin' });
  await pin.click();
  await expect(pin).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.inspect')).toContainText('Pinned at step 6.');
  await seek(page, 7);
  await expect(count(page)).toHaveText('Message 1 of 2');
  await expect(page.locator('.inspect-meta')).toContainText('sent at 40 ms');
  await pin.click();
  await expect(page.locator('.inspect-meta')).toContainText('sent at 240 ms');
});

test('compare mode shows one design at a time', async ({ page }) => {
  await open(page);
  await compare(page);
  await seek(page, 5);
  await opener(page).click();
  const naive = page.locator('.inspect').getByRole('button', { name: 'Naive design' });
  const fixed = page.locator('.inspect').getByRole('button', { name: 'Fixed design' });
  await expect(naive).toHaveAttribute('aria-pressed', 'true');
  await fixed.click();
  await expect(fixed).toHaveAttribute('aria-pressed', 'true');
  await expect(naive).toHaveAttribute('aria-pressed', 'false');
  await expect(fixed).toBeFocused();
  // Below 768 px the open tab decides, and the meta line starts with its name.
  await page.setViewportSize({ width: 375, height: 667 });
  await expect(fixed).toBeHidden();
  await expect(page.locator('.inspect-meta')).toContainText('Naive design · Request');
  await page.locator('.ls-cmp-tab', { hasText: 'Fixed design' }).click();
  await expect(page.locator('.inspect-meta')).toContainText('Fixed design · Request');
});

test('compare mode: no button on a step with no message, and an open panel says so', async ({
  page,
}) => {
  await open(page);
  await compare(page);
  await seek(page, 6);
  await expect(opener(page)).toHaveCount(0);
  await page.locator('[data-control="play"]').focus();
  await page.keyboard.press('i');
  await expect(page.locator('.inspect')).toHaveCount(0);

  await seek(page, 5);
  await opener(page).click();
  await expect(count(page)).toBeVisible();
  await seek(page, 6);
  await expect(opener(page)).toHaveCount(0);
  await expect(panel(page)).toContainText('This step has no message to inspect.');

  // One design again: the step has its messages, and the button is back.
  await compare(page);
  await expect(opener(page)).toBeVisible();
  await expect(count(page)).toHaveText('Message 1 of 2');
});

test('a message row of the transcript opens the panel on that message', async ({ page }) => {
  await open(page);
  await page.locator('sd-player [data-control="play"]').focus();
  await page.keyboard.press('t');
  const list = page.locator('.ls-transcript');
  const rows = (step: number): Locator =>
    list.locator(`li[data-step="${String(step - 1)}"]`).getByRole('button', { name: /^Inspect/ });
  // Only the messages of the marked steps have the button.
  await expect(rows(6)).toHaveCount(2);
  await expect(rows(4)).toHaveCount(0);
  await rows(6).nth(1).click();
  await expect(list).toBeHidden();
  await expect(count(page)).toHaveText('Message 2 of 2');
  await expect(title(page)).toBeFocused();
  expect(await position(page)).toBe(6);

  // The panel is open and pinned: the button shows the other message, and ends the pin.
  await page.getByRole('button', { name: 'Pin' }).click();
  await page.locator('.inspect-title').focus();
  await page.keyboard.press('t');
  await rows(2).first().click();
  await expect(page.getByRole('button', { name: 'Pin' })).toHaveAttribute('aria-pressed', 'false');
  await expect(count(page)).toContainText('Message 1 of');
  await expect(title(page)).toBeFocused();
  expect(await position(page)).toBe(2);
});

for (const mode of ['one design', 'compare'] as const) {
  for (const [width, height] of SIZES) {
    test(`the layout at ${String(width)} px, ${mode}`, async ({ page }) => {
      await open(page, { width, height });
      if (mode === 'compare') await compare(page);
      await seek(page, 5);
      await opener(page).click();
      await expect(title(page)).toBeFocused();
      await page.evaluate(() =>
        Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))),
      );
      const m = await page.evaluate(() => {
        const box = (s: string): DOMRect | undefined =>
          document.querySelector(s)?.getBoundingClientRect();
        const el = document.querySelector<HTMLElement>('.inspect');
        const root = document.documentElement;
        const nodes = ['.ls-card-panel', '.inspect', '[data-app-pane]'].map((s) =>
          document.querySelector(s),
        );
        return {
          panel: box('.inspect'),
          card: box('.ls-card-panel'),
          scene: [...document.querySelectorAll('.ls-scene-scroll')]
            .map((n) => n.getBoundingClientRect())
            .find((r) => r.height > 0),
          wide: root.scrollWidth - root.clientWidth,
          inner: (el?.scrollWidth ?? 0) - (el?.clientWidth ?? 0),
          fixed: el ? getComputedStyle(el).position === 'fixed' : null,
          room: getComputedStyle(document.body).paddingBlockEnd,
          order: nodes.every(
            (n, i) =>
              i === 0 ||
              (n !== null &&
                !!(
                  (nodes[i - 1]?.compareDocumentPosition(n) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING
                )),
          ),
          small: [...document.querySelectorAll<HTMLElement>('.inspect button')]
            .filter((b) => b.offsetParent !== null)
            .filter((b) => {
              const r = (b.closest('tr') ?? b).getBoundingClientRect();
              return r.height < 44 || r.width < 44;
            }).length,
        };
      });
      expect(m.wide).toBe(0);
      expect(m.inner).toBeLessThanOrEqual(0);
      expect(m.small).toBe(0);
      expect(m.order).toBe(true);
      if (!m.panel || !m.card || !m.scene) throw new Error('a part is missing');
      expect(m.fixed).toBe(width < 1000);
      if (width < 1000) {
        const most = Math.min(height / 2, 420);
        expect(m.panel.height).toBeLessThanOrEqual(most);
        expect(m.panel.bottom).toBeCloseTo(height, 0);
        expect(m.panel.width).toBe(width);
        expect(Math.abs(m.scene.bottom - m.panel.top)).toBeLessThanOrEqual(1);
        expect(m.room).toBe(`${String(most)}px`);
      } else if (mode === 'compare') {
        expect(m.panel.left).toBeGreaterThan(m.card.right);
        expect(Math.abs(m.panel.top - m.card.top)).toBeLessThanOrEqual(1);
      } else {
        expect(m.panel.left).toBeCloseTo(m.card.left, 0);
        expect(m.panel.top).toBeGreaterThan(m.card.bottom);
      }
    });
  }
}

test('the last part of the page is free above the sheet', async ({ page }) => {
  await open(page, { width: 375, height: 667 });
  await seek(page, 5);
  await opener(page).click();
  await expect(panel(page)).toBeVisible();
  await page.evaluate(() => {
    scrollTo(0, document.documentElement.scrollHeight);
  });
  const [end, top] = await page.evaluate(() => [
    document.querySelector('footer')?.getBoundingClientRect().bottom ?? NaN,
    (document.querySelector('.inspect')?.getBoundingClientRect().top ?? NaN) + 1,
  ]);
  expect(end).toBeLessThanOrEqual(top);
});

for (const [width, name] of [
  [1280, 'inspect-rise'],
  [375, 'inspect-slide'],
] as const) {
  test(`the panel opens with ${name}, and only fades in reduced motion`, async ({ page }) => {
    const animation = (): Promise<string> =>
      page.locator('.inspect').evaluate((n) => getComputedStyle(n).animationName);
    await open(page, { width });
    await seek(page, 5);
    await opener(page).click();
    expect(await animation()).toBe(name);
    await open(page, { width, reduce: true });
    await seek(page, 5);
    await opener(page).click();
    expect(await animation()).toBe('inspect-fade');
  });
}

for (const theme of ['sheet', 'vault'] as const) {
  for (const width of [375, 1280]) {
    test(`no axe violation in ${theme} at ${String(width)} px`, async ({ page }) => {
      await open(page, { width, theme, reduce: true });
      await seek(page, 6);
      await opener(page).click();
      await page.getByRole('button', { name: 'Next message' }).click();
      await page.getByRole('button', { name: 'Amount' }).click();
      await expect(page.locator('#ls-inspect-amount')).toBeVisible();
      // A new row of the list of messages fades in.
      await page.waitForFunction(() =>
        document.getAnimations().every((a) => a.playState !== 'running'),
      );
      const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      expect(result.violations).toEqual([]);
    });
  }
}

// P1-281: the published lessons. The messages of each marked step are those of its golden trace.
const PUBLISHED = {
  'a1-anatomy-of-a-payment-request': { 2: 1, 4: 1, 6: 2 },
  'a2-timeouts-retries-unknown-outcome': { 5: 4, 7: 1, 8: 3 },
  'b1-idempotency-keys': { 5: 6, 6: 2, 8: 4, 9: 4 },
} as const;

for (const [slug, marked] of Object.entries(PUBLISHED)) {
  const path = `/en/lessons/${slug}/`;
  const steps = Object.entries(marked).map(([n, total]) => [Number(n), total] as const);

  test(`${slug}: the button is on the marked steps, and each one has its messages`, async ({
    page,
  }) => {
    await open(page, { path });
    const all = await page.evaluate(
      () =>
        document.querySelector<Host & { player: { stepCount: number } }>('sd-player')?.player
          .stepCount,
    );
    const found: number[] = [];
    for (let n = 1; n <= (all ?? 0); n++) {
      await seek(page, n);
      if ((await opener(page).count()) > 0) found.push(n);
    }
    expect(found).toEqual(steps.map(([n]) => n));
    await seek(page, found[0] ?? 0);
    await opener(page).click();
    for (const [n, total] of steps) {
      await seek(page, n);
      await expect(count(page)).toHaveText(`Message 1 of ${String(total)}`);
    }
  });

  test(`${slug}: each field is whole at each width, in one design and in compare mode`, async ({
    page,
  }) => {
    await open(page, { path, reduce: true });
    for (const mode of ['one design', 'compare'] as const) {
      if (mode === 'compare') await compare(page);
      for (const [width, height] of SIZES) {
        await page.setViewportSize({ width, height });
        for (const [n] of steps) {
          await seek(page, n);
          if ((await page.locator('.inspect').count()) === 0) {
            if ((await opener(page).count()) === 0) continue;
            await opener(page).click();
          }
          const closed = page.locator('.inspect-row[aria-expanded="false"]:visible');
          for (let left = await closed.count(); left > 0; left--) await closed.first().click();
          const cut = await page.evaluate(() => {
            const root = document.documentElement;
            const box = document.querySelector('.inspect')?.getBoundingClientRect();
            const texts = [
              ...document.querySelectorAll<HTMLElement>(
                '.inspect :is(p, span, button, dt, dd, h2)',
              ),
            ].filter((e) => e.offsetParent !== null && !e.closest('.ls-sr-only'));
            return [
              ...(root.scrollWidth > root.clientWidth ? ['the page'] : []),
              ...texts
                .filter((e) => {
                  const r = e.getBoundingClientRect();
                  return (
                    e.scrollWidth > Math.ceil(r.width) + 1 ||
                    r.left < (box?.left ?? 0) - 0.5 ||
                    r.right > (box?.right ?? 0) + 0.5
                  );
                })
                .map((e) => e.textContent),
            ];
          });
          expect(cut, `step ${String(n)}, ${String(width)} px, ${mode}`).toEqual([]);
        }
      }
    }
  });
}
