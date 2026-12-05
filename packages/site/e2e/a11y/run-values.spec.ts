// Run values in real Chromium (P0-82, #173): B1 has no WASM re-run, so the seed-7 re-run is driven
// with the committed fixture trace `keyed-reply-lost.seed-7.json` (what `sdc build` writes for the
// scenario at seed 7), loaded into `<sd-player>` through its public `load`. At seed 7 the run's key
// `k-b358` is on the card, on the packet tag in the scene and in the key table, and the default
// `k-1578` is nowhere; loading the default trace (B1's own golden, seed 42) brings `k-1578` back
// in all three places.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';

const PAGE = '/en/lessons/b1-idempotency-keys/';
const read = (path: string): unknown =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const seed42 = read('../../../../lessons/b1-idempotency-keys/golden/keyed-reply-lost.snap.json');
const seed7 = read('../../../player/test/fixtures/run-values/keyed-reply-lost.seed-7.json');

/**
 * Positions of the page (the player counts steps done). At 5 the key rides on the packets of the
 * keyed request and its replies; at 6 the key-sent card is up and the key sits in the key table.
 */
const PACKETS = 5;
const CARD_AND_TABLE = 6;

/** Load `trace` into the page's player, as a re-run would, keeping the lesson. */
async function rerun(page: Page, trace: unknown): Promise<void> {
  await page.evaluate((t) => {
    const el = document.querySelector('sd-player') as unknown as {
      player: { lesson: unknown };
      load(input: { lesson: unknown; trace: unknown }): void;
    };
    el.load({ lesson: el.player.lesson, trace: t });
  }, trace);
}

async function seek(page: Page, position: number): Promise<void> {
  await page.evaluate((to) => {
    (document.querySelector('sd-player') as unknown as { seek(p: number): void }).seek(to);
  }, position);
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== 'running'),
  );
}

/** What the card, the packet tags and the key table show. */
async function shown(page: Page): Promise<{ card: string; packets: string[]; table: string[] }> {
  await seek(page, PACKETS);
  const packets = await page
    .locator('sd-player .ls-packet .ls-tag--key .ls-tag__text')
    .allTextContents();
  await seek(page, CARD_AND_TABLE);
  const card = (await page.locator('sd-player .ls-card').textContent()) ?? '';
  const table = await page
    .locator('sd-player .ls-node--store .ls-row .ls-tag--key .ls-tag__text')
    .allTextContents();
  return { card, packets, table };
}

test('a seed-7 re-run shows the run key on the card, the packet tag and the key table', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(PAGE);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');

  await rerun(page, seed7);
  const run = await shown(page);
  expect(run.card).toContain('such as k-b358.');
  expect(run.packets.length).toBeGreaterThan(0);
  expect(run.packets).toEqual(run.packets.map(() => 'k:b358'));
  expect(run.table).toEqual(['k:b358']);
  expect(JSON.stringify(run)).not.toContain('1578');

  await rerun(page, seed42);
  const back = await shown(page);
  expect(back.card).toContain('such as k-1578.');
  expect(back.packets.length).toBeGreaterThan(0);
  expect(back.packets).toEqual(back.packets.map(() => 'k:1578'));
  expect(back.table).toEqual(['k:1578']);
  expect(JSON.stringify(back)).not.toContain('b358');
});
