// Browser test of the message inspector on the published pages A1, A2 and B1 (P1-286, P1-287):
// their own traces, with the content that the models write, and their own field notes. The panel
// is in inspect.spec.ts, and the marks with the content of a contract example in
// inspect-marks.spec.ts. inspect.spec.ts also checks these three pages at each width.
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';

const A1 = '/en/lessons/a1-anatomy-of-a-payment-request/';
const A2 = '/en/lessons/a2-timeouts-retries-unknown-outcome/';
const B1 = '/en/lessons/b1-idempotency-keys/';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

interface Send {
  kind: string;
  payload: {
    content?: { headers?: Record<string, unknown>; body?: Record<string, unknown> };
    made_from?: string;
    reply_to?: string;
  };
}
interface Trace {
  schema_version: string;
  events: Send[];
}
type Host = HTMLElement & {
  player: { lesson: unknown; seek(n: number): void };
  load(input: { lesson: unknown; trace: unknown; scenarios: unknown[] }): void;
};

const golden = (path: string): Trace =>
  JSON.parse(readFileSync(new URL(`../../../../${path}`, import.meta.url), 'utf8')) as Trace;
const panel = (page: Page): Locator => page.locator('.inspect');
const sum = (page: Page): Locator => page.locator('.inspect-sum');
const press = (page: Page, name: string): Promise<void> =>
  panel(page).getByRole('button', { name, exact: true }).click();
const row = (page: Page, name: string): Locator =>
  page
    .locator('.inspect tr[data-mark]')
    .filter({ has: page.getByRole('button', { name: new RegExp(`(^|, )${name}$`) }) });
const seek = (page: Page, position: number): Promise<void> =>
  page.evaluate((n) => {
    document.querySelector<Host>('sd-player')?.player.seek(n);
  }, position);

async function visit(page: Page, path: string, width = 1280, height = 720): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(path);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
}
async function open(page: Page, step: number): Promise<void> {
  await seek(page, step);
  await page.getByRole('button', { name: 'Inspect message' }).click();
  await expect(page.locator('.inspect-title')).toBeFocused();
}
/** Play another trace on the page, as a run again does: the other scenarios of the page stay. */
const play = (page: Page, trace: unknown): Promise<void> =>
  page.evaluate((t) => {
    const el = document.querySelector<Host>('sd-player');
    const root = document.querySelector<HTMLElement>('[data-player-mount]');
    const scenarios = JSON.parse(root?.dataset['scenarios'] ?? '[]') as unknown[];
    el?.load({ lesson: el.player.lesson, trace: t, scenarios });
  }, trace);

/** [name, mark, value, value before] of each marked row. */
const marks = (page: Page): Promise<string[][]> =>
  page.locator('.inspect tr[data-mark]:not([data-mark=""]):visible').evaluateAll((rows) =>
    rows.map((r) => {
      const text = (s: string): string => r.querySelector<HTMLElement>(s)?.textContent ?? '';
      const old = r.querySelector<HTMLElement>('.inspect-old');
      return [
        r.querySelector('.inspect-row > span')?.lastChild?.textContent ?? '',
        r.getAttribute('data-mark') ?? '',
        text('.inspect-value'),
        ...(old && !old.hidden ? [old.textContent] : []),
      ];
    }),
  );

test('A1: the gateway removes the token and adds the customer', async ({ page }) => {
  await visit(page, A1);
  await open(page, 2);
  await expect(sum(page)).toHaveText(
    'Compared with the message before it. Added: 1. Changed: 0. Removed: 1.',
  );
  await expect(page.locator('.inspect-part:visible')).toHaveText([
    'Request line',
    'Headers',
    'Body',
  ]);
  expect(await marks(page)).toEqual([
    ['Authorization', 'removed', 'Bearer (token)'],
    ['X-Customer-Id', 'added', 'c-1'],
  ]);
  await row(page, 'X-Customer-Id').click();
  const detail = page.locator('.inspect-detail:visible');
  await expect(detail.locator('p')).toHaveText(
    'The gateway sets this after it checks the token. It must remove a value that comes from outside. The payments service trusts this header and never sees the token.',
  );
  await expect(detail).toContainText('Set byAPI gateway, step 2');
  // A field with no note has no empty line.
  await row(page, 'method').click();
  await expect(page.locator('.inspect-detail:visible')).toHaveCount(2);
  await expect(page.locator('.inspect-detail:visible p:visible')).toHaveCount(1);
});

test('A1: the service makes its own reference and names the account to debit', async ({ page }) => {
  await visit(page, A1);
  await open(page, 4);
  await expect(sum(page)).toContainText('Added: 1. Changed: 2. Removed: 1.');
  expect(await marks(page)).toEqual([
    ['path', 'changed', '/debits', 'Before: /payments'],
    ['X-Customer-Id', 'removed', 'c-1'],
    ['debtor.account', 'added', 'customer'],
    ['reference', 'changed', 'p-1', 'Before: tr-1'],
  ]);
  await press(page, 'Reply');
  await expect(page.locator('.inspect-part:visible').first()).toHaveText('Status line');
});

test('A2: the blind retry has a new reference, and the inquiry has none of the amount', async ({
  page,
}) => {
  await visit(page, A2);
  await open(page, 5);
  await press(page, 'Attempt before');
  await expect(sum(page)).toHaveText(
    'Compared with the attempt before it. Added: 0. Changed: 1. Removed: 0.',
  );
  expect(await marks(page)).toEqual([['reference', 'changed', 'p-1-r2', 'Before: p-1']]);
  await seek(page, 7);
  await expect(sum(page)).toHaveText(
    'Payments service made this message. There is no message to compare it with.',
  );
  await expect(row(page, 'path')).toContainText('/debits/p-1');
  await expect(row(page, 'amount')).toBeHidden();
});

test('B1: the retry keeps its key, and a lost reply has its tag and its time', async ({ page }) => {
  await visit(page, B1);
  await open(page, 9);
  await press(page, 'Attempt before');
  await expect(sum(page)).toContainText('Added: 0. Changed: 0. Removed: 0.');
  await expect(row(page, 'Idempotency-Key')).toContainText('k-1578');
  expect(await marks(page)).toEqual([]);
  await seek(page, 8);
  for (let n = 0; n < 3; n++) await press(page, 'Next message');
  await expect(page.locator('.inspect-count')).toHaveText('Message 4 of 4');
  await expect(page.locator('.inspect-tag')).toHaveText('Lost');
  await expect(panel(page)).toContainText(
    /This message did not arrive\. It was lost at [\d ]+ ms\./,
  );
});

test('B1: a run again with a new seed shows the key of that run', async ({ page }) => {
  await visit(page, B1);
  await open(page, 6);
  await expect(row(page, 'Idempotency-Key')).toContainText('k-1578');
  // B1 has no button to run again, so the trace of seed 7 goes in as a run again puts it in.
  await play(page, golden('packages/player/test/fixtures/run-values/keyed-reply-lost.seed-7.json'));
  for (const step of [6, 9]) {
    await seek(page, step);
    await expect(row(page, 'Idempotency-Key')).toContainText('k-b358');
    await expect(panel(page)).not.toContainText('k-1578');
  }
});

test('a trace of version 1.2 shows the five fields, with no mark and no new control', async ({
  page,
}) => {
  const trace = golden(
    'lessons/a1-anatomy-of-a-payment-request/golden/slow-core-nested-timeouts.snap.json',
  );
  trace.schema_version = '1.2';
  for (const { payload } of trace.events) {
    delete payload.content;
    delete payload.made_from;
    delete payload.reply_to;
  }
  await visit(page, A1);
  await play(page, trace);
  await open(page, 2);
  await expect(page.locator('.inspect tbody tr:visible')).toHaveCount(5);
  await expect(panel(page)).toContainText('Idempotency key');
  await expect(panel(page)).toContainText('Not in this message');
  for (const part of ['.inspect-mark', '.inspect-sum', '.inspect-view > *', '.inspect-base'])
    await expect(page.locator(`${part}:visible`)).toHaveCount(0);
});

test('names of the prototype of an object are fields, and they have no note', async ({ page }) => {
  const trace = golden(
    'lessons/a1-anatomy-of-a-payment-request/golden/slow-core-nested-timeouts.snap.json',
  );
  const names = ['a.__proto__', 'constructor', 'toString'];
  const body = trace.events.filter((e) => e.kind === 'send')[1]?.payload.content?.body ?? {};
  for (const name of names) body[name] = `value of ${name}`;
  await visit(page, A1);
  await play(page, trace);
  await open(page, 2);
  await expect(sum(page)).toContainText('Added: 4. Changed: 0. Removed: 1.');
  for (const name of names) {
    await expect(row(page, name)).toHaveAttribute('data-mark', 'added');
    await expect(row(page, name)).toContainText(`value of ${name}`);
    await row(page, name).click();
  }
  await expect(page.locator('.inspect-detail:visible')).toHaveCount(3);
  await expect(page.locator('.inspect-detail:visible p:visible')).toHaveCount(0);
});

for (const [name, path, step] of [
  ['A1', A1, 4],
  ['A2', A2, 5],
  ['B1', B1, 5],
] as const)
  for (const [width, height] of [
    [375, 667],
    [1280, 720],
  ] as const)
    for (const theme of ['sheet', 'vault'] as const)
      test(`${name}: no axe violation with the panel open in ${theme} at ${String(width)} px`, async ({
        page,
      }) => {
        await page.addInitScript((t) => {
          window.localStorage.setItem('sda-theme', t);
        }, theme);
        await visit(page, path, width, height);
        await open(page, step);
        // B1 shows its first three messages: the debit has the three marks.
        if (path === B1) for (let n = 0; n < 2; n++) await press(page, 'Next message');
        await expect(page.locator('.inspect-mark:visible').first()).toBeVisible();
        for (const button of await page.locator('.inspect-row:visible').all()) await button.click();
        // A new row of the list of messages fades in.
        await page.waitForFunction(() =>
          document.getAnimations().every((a) => a.playState !== 'running'),
        );
        const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
        expect(result.violations).toEqual([]);
      });
