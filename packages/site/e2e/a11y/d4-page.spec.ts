// The D4 Inbox page in real Chromium (P1-110.D4). support/lesson-page.ts says what it checks. The
// lesson has a view of the customer's app. The break and the fix lose the same ACK, so compare mode
// lines them up. The amounts are those of docs/models/inbox.md.
import type { Page } from '@playwright/test';
import type { SdPlayerElement } from '@sda/player/element';
import { expect, test } from '../support/fixtures.ts';
import { lessonPageTests } from '../support/lesson-page.ts';

const PAGE = '/en/lessons/d4-inbox-idempotent-consumer/';
const GOOD = 'no-inbox-quiet';
const BREAK = 'no-inbox-ack-lost';
const FIX = 'inbox-ack-lost';
const SPLIT = 'inbox-split-stop';
const REPLAY = 'inbox-late-replay';

const OPENING = 'Balance, 20.00 EUR, updated now.';
const CREDITED = 'Balance, 120.00 EUR, updated now.';
const DOUBLED = 'Balance, 220.00 EUR, updated now.';

lessonPageTests({
  page: PAGE,
  title: 'Inbox: the idempotent consumer',
  // No step has a stage: the closed list has no stage for the delivery of an event (#307).
  steps: [
    ['stakes', GOOD, null],
    ['good-day', GOOD, null],
    ['one-message', GOOD, null],
    ['ack-lost', BREAK, null],
    ['created', BREAK, null],
    ['two-messages', BREAK, null],
    ['one-transaction', FIX, null],
    ['after-commit', FIX, null],
    ['second-copy', FIX, null],
    ['key-rejects', FIX, null],
    ['two-transactions', SPLIT, null],
    ['short', SPLIT, null],
    ['options', SPLIT, null],
    ['keep-time', REPLAY, null],
    ['row-removed', REPLAY, null],
    ['late-replay', REPLAY, null],
    ['keep-longer', REPLAY, null],
    ['costs', REPLAY, null],
    ['when-not', FIX, null],
    ['sender', FIX, null],
    ['audit', FIX, null],
    ['decide-key', FIX, null],
    ['decide-keep', FIX, null],
    ['decide-message', FIX, null],
    ['decide-exactly-once', FIX, null],
  ],
  runs: [
    ['ack-lost', 'the naive design'],
    ['one-transaction', 'the fixed design'],
    ['two-transactions', 'the inbox with 2 transactions'],
    ['keep-time', 'the inbox that removes rows'],
    ['when-not', 'the fixed design'],
  ],
  // The rows: no deposit is credited more than one time, and each confirmed deposit is in the ledger.
  rows: 'hh',
  violated: {
    created: 'vh',
    'two-messages': 'vh',
    short: 'hv',
    options: 'hv',
    'late-replay': 'vh',
    'keep-longer': 'vh',
    costs: 'vh',
  },
  discrepancy: ['created', 0, 'Violated · 200.00 EUR, expected 100.00 EUR (+100.00 EUR)'],
  compare: {
    naive: [['created', 'vh']],
    // Each run is at its end from step 6 on. The same stop: with one transaction no row stays, so the second delivery posts.
    first: ['Inbox with one transaction', 'hh'],
    alternatives: {
      'two-transactions': ['Inbox with 2 transactions', 'hv'],
      short: ['Inbox with 2 transactions', 'hv'],
      options: ['Inbox with 2 transactions', 'hv'],
    },
    // The naive run of compare mode has no first read, no duplicate, no removed row and no replay.
    // prettier-ignore
    missing: [
      'stakes', 'key-rejects', 'row-removed', 'late-replay', 'when-not', 'sender', 'audit',
      'decide-key', 'decide-keep', 'decide-message', 'decide-exactly-once',
    ],
  },
  scene: [
    { step: 'stakes', node: 'ledger', shows: ['wallet-a0 credits20.00 EUR'] },
    { step: 'stakes', node: 'broker', shows: ['100.00 EUR0 times'], not: ['STATUS'] },
    { step: 'good-day', node: 'ledger', shows: ['wallet-a1 credit120.00 EUR'] },
    { step: 'one-message', node: 'notifications', shows: ['1 message'], not: ['messages'] },
    { step: 'ack-lost', node: 'ledger', shows: ['wallet-a1 credit120.00 EUR'] },
    { step: 'ack-lost', node: 'broker', shows: ['100.00 EUR1 time'], not: ['times'] },
    { step: 'created', node: 'broker', shows: ['100.00 EUR2 times'] },
    { step: 'created', node: 'ledger', shows: ['wallet-a2 credits220.00 EUR'] },
    { step: 'two-messages', node: 'notifications', shows: ['2 messages'] },
    { step: 'one-transaction', node: 'inbox', shows: ['done'] },
    { step: 'key-rejects', node: 'ledger', shows: ['wallet-a1 credit120.00 EUR'] },
    { step: 'key-rejects', node: 'wallet', shows: ['DUPLICATE'] },
    { step: 'key-rejects', node: 'notifications', shows: ['1 message'], not: ['messages'] },
    { step: 'two-transactions', node: 'wallet', shows: ['CRASHED'] },
    { step: 'two-transactions', node: 'inbox', shows: ['done'] },
    { step: 'short', node: 'ledger', shows: ['wallet-a0 credits20.00 EUR'] },
    { step: 'short', node: 'broker', shows: ['100.00 EUR2 times'] },
    { step: 'row-removed', node: 'inbox', shows: ['removed'], not: ['done'] },
    { step: 'late-replay', node: 'ledger', shows: ['wallet-a2 credits220.00 EUR'] },
    { step: 'keep-longer', node: 'notifications', shows: ['2 messages'] },
  ],
  hops: [
    {
      step: 'one-message',
      count: 7,
      newest: 'Wallet service → Mobile app BALANCE 120.00 EUR 20 ms',
      meters: ['280 ms', '0'],
    },
    {
      step: 'created',
      count: 4,
      newest: 'Message broker → Wallet service EVENT 100.00 EUR 20 ms',
      meters: ['440 ms', '0'],
    },
    {
      step: 'key-rejects',
      count: 7,
      newest: 'Wallet service → Mobile app BALANCE 120.00 EUR 20 ms',
      meters: ['560 ms', '0'],
    },
    {
      step: 'short',
      count: 5,
      newest: 'Wallet service → Mobile app BALANCE 20.00 EUR 20 ms',
      meters: ['560 ms', '0'],
    },
    {
      step: 'keep-longer',
      count: 8,
      newest: 'Wallet service → Mobile app BALANCE 220.00 EUR 20 ms',
      meters: ['860 ms', '0'],
    },
  ],
  axe: ['created', 'key-rejects', 'short', 'decide-exactly-once'],
  questions: [
    {
      step: 3,
      reveal: 4,
      question:
        'The broker delivers evt-41 again, and the service has no inbox. What is the balance?',
      answer: '220.00 EUR: the service posts a second credit.',
      other: '120.00 EUR: the service ignores the second delivery.',
      reason: 'The service keeps no record of evt-41.',
      options: 2,
    },
    {
      step: 8,
      reveal: 9,
      question:
        'The inbox has a row for evt-41. What does the service do with the second delivery?',
      answer: 'It posts nothing and confirms the event.',
      other: 'It posts the credit again.',
      reason: 'The insert fails on the unique key, so nothing posts.',
    },
    {
      step: 10,
      reveal: 11,
      question:
        'The service starts again, and the broker delivers the event again. What is the balance?',
      answer: '20.00 EUR: the service posts nothing.',
      other: '120.00 EUR: the service posts the credit.',
      reason:
        'The inbox has the row of evt-41, so the second delivery is a duplicate for the service.',
    },
  ],
  screens: [
    OPENING,
    ...Array<typeof CREDITED>(3).fill(CREDITED),
    DOUBLED,
    DOUBLED,
    ...Array<typeof CREDITED>(4).fill(CREDITED),
    ...Array<typeof OPENING>(3).fill(OPENING),
    CREDITED,
    CREDITED,
    ...Array<typeof DOUBLED>(3).fill(DOUBLED),
    ...Array<typeof CREDITED>(7).fill(CREDITED),
  ],
  // Each screen of the page, in the order in which it first appears.
  amounts: ['20.00 EUR', '120.00 EUR', '220.00 EUR'],
});

async function open(page: Page, width: number, height: number, motion: 'no-preference' | 'reduce') {
  await page.emulateMedia({ reducedMotion: motion });
  await page.setViewportSize({ width, height });
  await page.goto(PAGE);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
}

/**
 * Plays the step after `position` at 1x. The balances of the ledger row in the order in which they
 * show, and those that show while the window has the full row. The row is one element for each value.
 */
function balances(page: Page, position: number): Promise<{ all: string[]; whole: string[] }> {
  return page.evaluate(async (from) => {
    const el = document.querySelector('sd-player') as unknown as SdPlayerElement & HTMLElement;
    el.seek(from);
    const all: string[] = [];
    const whole = new Set<string>();
    void el.step();
    while (el.player.status === 'playing') {
      await new Promise(requestAnimationFrame);
      const frame = el.querySelector('.ls-scene-scroll')?.getBoundingClientRect();
      for (const row of el.querySelectorAll<SVGElement>('[data-id*="row:ledger/accounts/"]')) {
        const box = row.getBoundingClientRect();
        if (!frame || Number(getComputedStyle(row).opacity) < 1) continue;
        if (all.at(-1) !== row.textContent) all.push(row.textContent);
        const inside = box.left >= frame.left - 1 && box.right <= frame.right + 1;
        if (inside && box.top >= frame.top && box.bottom <= frame.bottom)
          whole.add(row.textContent);
      }
    }
    return { all, whole: [...whole] };
  }, position);
}

// The main picture: 120.00 EUR becomes 220.00 EUR. The step has the 2 values in order, and it ends
// directly after the change with the first invariant violated.
for (const width of [1280, 768, 375, 320])
  test(`at ${String(width)} px the change from 120.00 to 220.00 EUR is whole, with motion`, async ({
    page,
  }) => {
    await open(page, width, 812, 'no-preference');
    for (const position of [4, 15]) {
      const seen = await balances(page, position);
      expect(seen.all).toEqual(['wallet-a1 credit120.00 EUR', 'wallet-a2 credits220.00 EUR']);
      expect(seen.whole).toContain('wallet-a2 credits220.00 EUR');
      await expect(page.locator('.ls-inv[data-status]').first()).toHaveAttribute(
        'data-status',
        'violated',
      );
    }
  });

test('at 768 px no box or packet is cut, reduce', async ({ page }) => {
  await open(page, 768, 1024, 'reduce');
  for (let position = 1; position <= 25; position++) {
    const cut = await page.evaluate((p) => {
      (document.querySelector('sd-player') as unknown as { seek(p: number): void }).seek(p);
      const frame = document.querySelector('.ls-scene-scroll')?.getBoundingClientRect();
      if (!frame) return ['no scene'];
      return [...document.querySelectorAll('.ls-scene .ls-node__box, .ls-scene .ls-packet')]
        .filter((e) => {
          const box = e.getBoundingClientRect();
          return (
            box.left < frame.left - 0.5 ||
            box.right > frame.right + 0.5 ||
            box.top < frame.top - 0.5 ||
            box.bottom > frame.bottom + 0.5
          );
        })
        .map((e) => e.closest('[data-id]')?.getAttribute('data-id') ?? e.textContent);
    }, position);
    expect(cut, `step ${String(position)}`).toEqual([]);
  }
});
