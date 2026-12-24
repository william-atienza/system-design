// Browser test of the marks of the message inspector (P1-284; INS-10, INS-11, INS-18 to INS-25).
// The lesson pages A1 and B1 get the message content of a contract example (support/
// message-content.ts). The panel itself, and a message with no content, are in inspect.spec.ts.
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';
import { withContent } from '../support/message-content.ts';

const A1 = '/en/lessons/a1-anatomy-of-a-payment-request/';
const B1 = '/en/lessons/b1-idempotency-keys/';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const SIZES = [
  [320, 568],
  [375, 667],
  [768, 1024],
  [1280, 720],
  [3840, 2160],
] as const;

type Host = HTMLElement & { player: { seek(n: number): void }; onCompareKey(): boolean };

const seek = (page: Page, position: number): Promise<void> =>
  page.evaluate((n) => {
    document.querySelector<Host>('sd-player')?.player.seek(n);
  }, position);
const panel = (page: Page): Locator => page.locator('.inspect');
const sum = (page: Page): Locator => page.locator('.inspect-sum');
const press = (page: Page, name: string): Promise<void> =>
  panel(page).getByRole('button', { name, exact: true }).click();
const row = (page: Page, name: string): Locator =>
  page.locator('.inspect tr:not(.inspect-detail, .inspect-part)').filter({ hasText: name });
const spoken = (page: Page): Locator => panel(page).locator('[role="status"]');

interface Options {
  readonly width?: number;
  readonly height?: number;
  readonly theme?: 'sheet' | 'vault';
}
async function open(page: Page, path: string, step: number, o: Options = {}): Promise<void> {
  await page.setViewportSize({ width: o.width ?? 1280, height: o.height ?? 720 });
  await page.addInitScript((t) => {
    window.localStorage.setItem('sda-theme', t);
  }, o.theme ?? 'sheet');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(path);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
  await seek(page, step);
  await page.getByRole('button', { name: 'Inspect message' }).click();
  await expect(page.locator('.inspect-title')).toBeFocused();
}

test('a hop shows what it added, changed and removed, with a sign and a word', async ({ page }) => {
  await withContent(page, A1);
  await open(page, A1, 2);
  // The gateway sends this message, and the app sent the one before it.
  await expect(sum(page)).toHaveText(
    'Compared with the message before it. Added: 1. Changed: 1. Removed: 1.',
  );
  await expect(page.locator('.inspect-part:visible')).toHaveText([
    'Request line',
    'Headers',
    'Body',
  ]);
  for (const [name, mark, sign, word] of [
    ['X-Customer-Id', 'added', '+', 'Added'],
    ['traceparent', 'changed', '~', 'Changed'],
    ['Authorization', 'removed', '\u2212', 'Removed'],
  ] as const) {
    const at = row(page, name);
    await expect(at).toHaveAttribute('data-mark', mark);
    await expect(at.locator('.inspect-sign')).toHaveText(sign);
    // A screen reader hears the mark first.
    await expect(
      at.getByRole('button', { name: new RegExp(`^${word} ?, ${name}$`) }),
    ).toBeVisible();
  }
  await expect(row(page, 'traceparent')).toContainText('b7ad6b7169203331-01');
  await expect(row(page, 'traceparent')).toContainText(/Before: 00-.*-00f067aa0ba902b7-01/);
  await expect(row(page, 'Authorization').locator('.inspect-value')).toHaveCSS(
    'text-decoration-line',
    'line-through',
  );
  await expect(row(page, 'content-type')).toHaveAttribute('data-mark', '');

  // INS-22: the colours do not tell the marks apart.
  const looks = await page.locator('.inspect-mark:visible').evaluateAll((list) =>
    list.map((n) => {
      const s = getComputedStyle(n);
      return `${s.color} ${s.backgroundColor}`;
    }),
  );
  expect(looks).toHaveLength(3);
  expect(new Set(looks).size).toBe(1);
});

test('Changes only keeps the marked rows, and the focus stays on the button', async ({ page }) => {
  await withContent(page, A1);
  await open(page, A1, 2);
  const rows = page.locator('.inspect tr[data-mark]:visible');
  await expect(rows).toHaveCount(9);
  const only = panel(page).getByRole('button', { name: 'Changes only' });
  await only.focus();
  await page.keyboard.press('Enter');
  await expect(only).toHaveAttribute('aria-pressed', 'true');
  await expect(only).toBeFocused();
  await expect(rows).toHaveCount(3);
  await expect(page.locator('.inspect-part:visible')).toHaveText(['Headers']);
  await expect(spoken(page)).toContainText('Added: 1. Changed: 1. Removed: 1.');
  await page.keyboard.press('Space');
  await expect(rows).toHaveCount(9);
});

test('the detail has the full value, the type and the system that set it', async ({ page }) => {
  await withContent(page, A1);
  await open(page, A1, 2);
  const detail = async (name: string): Promise<Locator> => {
    await row(page, name).getByRole('button').click();
    return page.locator('.inspect-detail:visible').last();
  };
  await expect(await detail('X-Customer-Id')).toContainText('Set byAPI gateway, step 2');
  const amount = await detail('amount');
  await expect(amount).toContainText('TypeMoney');
  await expect(amount).toContainText('Shown as120.00 EUR');
  await expect(amount).toContainText('Sent as{"minor":"12000","currency":"EUR"}');
  await expect(amount).toContainText(/Set byMobile app, step \d/);
});

test('the tabs show the request and its reply, also when it is in another step', async ({
  page,
}) => {
  await withContent(page, A1);
  await open(page, A1, 2);
  const request = panel(page).getByRole('button', { name: 'Request', exact: true });
  const reply = panel(page).getByRole('button', { name: 'Reply', exact: true });
  await expect(request).toHaveAttribute('aria-pressed', 'true');
  await reply.click();
  await expect(reply).toHaveAttribute('aria-pressed', 'true');
  await expect(reply).toBeFocused();
  await expect(page.locator('.inspect-part:visible').first()).toHaveText('Status line');
  await expect(page.locator('.inspect-count')).toHaveText(/^Step \d+$/);
  await expect(spoken(page)).toContainText('Reply. From Payments service to API gateway.');
  // The service made this reply, so it has no message before it, and there is no change to filter.
  await expect(sum(page)).toHaveText(
    'Payments service made this message. There is no message to compare it with.',
  );
  await expect(panel(page).getByRole('button', { name: 'Changes only' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  await request.click();
  await expect(page.locator('.inspect-count')).toHaveText('Message 1 of 1');
  // A new step shows its own message.
  await reply.click();
  await seek(page, 6);
  await expect(page.locator('.inspect-count')).toHaveText('Message 1 of 2');
});

test('a request with no reply says so, and a lost reply has its time', async ({ page }) => {
  await withContent(page, B1, (payload) => {
    if (payload.content && payload.msg === 'm5') delete payload.reply_to;
  });
  await open(page, B1, 6);
  await press(page, 'Next message');
  await press(page, 'Reply');
  await expect(panel(page)).toContainText('This run has no reply to this request.');
  await expect(panel(page).locator('table')).toBeHidden();
  await press(page, 'Request');
  await expect(panel(page).locator('table')).toBeVisible();
  await press(page, 'Previous message');
  await press(page, 'Reply');
  await expect(page.locator('.inspect-tag')).toHaveText('Lost');
  await expect(panel(page)).toContainText(/This message did not arrive\. It was lost at \d+ ms\./);
});

test('Attempt before: the retry keeps the same key', async ({ page }) => {
  await withContent(page, B1);
  await open(page, B1, 9);
  await expect(page.locator('.inspect-meta')).toContainText('Request · attempt 2 · sent at');
  await expect(sum(page)).toHaveText(
    'Mobile app made this message. There is no message to compare it with.',
  );
  await press(page, 'Attempt before');
  await expect(sum(page)).toHaveText(
    'Compared with the attempt before it. Added: 0. Changed: 1. Removed: 0.',
  );
  await expect(row(page, 'Idempotency-Key')).toHaveAttribute('data-mark', '');
  await expect(row(page, 'Traceparent')).toHaveAttribute('data-mark', 'changed');
  // The choice stays for the next message, and it is not there for a first attempt.
  await press(page, 'Next message');
  await expect(sum(page)).toContainText('Compared with the attempt before it.');
  await press(page, 'Message before');
  await expect(sum(page)).toHaveText(
    'Compared with the message before it. Added: 1. Changed: 1. Removed: 1.',
  );
  await seek(page, 6);
  await expect(page.locator('.inspect-base')).toBeHidden();
});

test('a message with no content keeps the five rows, with no mark and no new control', async ({
  page,
}) => {
  await withContent(page, A1);
  await open(page, A1, 4);
  await expect(page.locator('.inspect tbody tr:visible')).toHaveCount(5);
  await expect(row(page, 'Reference')).toContainText('p-1');
  for (const part of ['.inspect-mark', '.inspect-sum', '.inspect-view > *', '.inspect-base'])
    await expect(page.locator(`${part}:visible`)).toHaveCount(0);
});

test('the focus stays on a field that the next message has, and the arrows step', async ({
  page,
}) => {
  await withContent(page, B1);
  await open(page, B1, 6);
  await row(page, 'Idempotency-Key').getByRole('button').click();
  const detail = page.locator('#ls-inspect-headers-idempotency-key');
  await expect(detail).toBeVisible();
  await row(page, 'Idempotency-Key').getByRole('button').focus();
  await page.keyboard.press('ArrowRight');
  // Step 7 has no message, so the name of the panel takes the focus.
  await expect(panel(page)).toContainText('This step has no message to inspect.');
  await expect(page.locator('.inspect-title')).toBeFocused();
  await seek(page, 9);
  await expect(detail).toBeVisible();
});

test('a value and a name that look like HTML show as text', async ({ page }) => {
  await withContent(page, A1, (payload) => {
    if (payload.content?.body) payload.content.body['<img src=x>'] = '<img src=y onerror=z>';
  });
  await open(page, A1, 2);
  await expect(row(page, '<img src=x>')).toContainText('<img src=y onerror=z>');
  await expect(page.locator('.inspect img')).toHaveCount(0);
});

for (const theme of ['sheet', 'vault'] as const) {
  for (const [width, height] of [
    [375, 667],
    [1280, 720],
  ] as const) {
    test(`no axe violation with marks in ${theme} at ${String(width)} px`, async ({ page }) => {
      await withContent(page, B1);
      await open(page, B1, 9, { width, height, theme });
      await press(page, 'Next message');
      for (const name of ['Authorization', 'traceparent', 'X-Customer-Id', 'amount'])
        await row(page, name).getByRole('button').click();
      const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      expect(result.violations).toEqual([]);
    });
  }
}

test('at each width, in one design and in compare mode: each value is whole', async ({ page }) => {
  // The longest name and the longest value of the contract, with no place to divide them.
  await withContent(page, B1, ({ content }) => {
    if (content?.body) content.body['n'.repeat(64)] = 'v'.repeat(256);
  });
  for (const mode of ['one design', 'compare'] as const) {
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(B1);
      await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
      if (mode === 'compare')
        await page.evaluate(() => document.querySelector<Host>('sd-player')?.onCompareKey());
      // In compare mode each design plays from its first step. The retry is in step 5.
      await seek(page, mode === 'compare' ? 5 : 9);
      await page.getByRole('button', { name: 'Inspect message' }).click();
      const next = panel(page).getByRole('button', { name: 'Next message' });
      for (let n = 0; n < 6 && !(await page.locator('.inspect-base').isVisible()); n++)
        await next.click();
      await press(page, 'Attempt before');
      await press(page, 'Message before');
      for (const button of await page.locator('.inspect-row:visible').all()) await button.click();
      const wrong = await page.evaluate(() => {
        const root = document.documentElement;
        const el = document.querySelector<HTMLElement>('.inspect');
        const box = el?.getBoundingClientRect();
        const seen = [
          ...document.querySelectorAll<HTMLElement>(
            '.inspect :is(p, span, button, th, dt, dd, h2)',
          ),
        ].filter((e) => e.offsetParent !== null && !e.closest('.ls-sr-only'));
        return [
          ...(root.scrollWidth > root.clientWidth ? ['the page scrolls sideways'] : []),
          ...(el && el.scrollWidth > el.clientWidth ? ['the panel scrolls sideways'] : []),
          ...seen
            .filter((e) => {
              const r = e.getBoundingClientRect();
              return (
                e.scrollWidth > Math.ceil(r.width) + 1 ||
                r.left < (box?.left ?? 0) - 0.5 ||
                r.right > (box?.right ?? 0) + 0.5
              );
            })
            .map((e) => `cut: ${e.textContent}`),
          ...seen
            .filter((e) => parseFloat(getComputedStyle(e).fontSize) < 12)
            .map((e) => `small text: ${e.textContent}`),
          ...seen
            .filter((e) => e.tagName === 'BUTTON')
            .filter((e) => {
              const r = (e.closest('tr') ?? e).getBoundingClientRect();
              return r.height < 44 || r.width < 44;
            })
            .map((e) => `small target: ${e.textContent}`),
        ];
      });
      expect(wrong, `${String(width)} px, ${mode}`).toEqual([]);
    }
  }
});
