// Shared helpers of the performance specs (P0-41 slice 2, docs/budgets.md). The specs measure and
// record; `tools/budget/perf.mjs` reads the records, takes the median of the runs, compares it
// with tools/budget/budgets.json and prints the report. Nothing here holds a limit.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Page } from '@playwright/test';
import {
  formatRow,
  judge,
  type Budgets,
  type Results,
} from '../../../../tools/budget/perf-lib.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(here, '..', '..', '..', '..');
export const OUT = process.env['PERF_OUT'] ?? join(ROOT, 'target', 'perf');

/** The lesson the playback metrics run on: the toy lesson, nine steps, three scenarios. */
export const LESSON = '/en/lessons/toy-request-response/';

const budgets = JSON.parse(
  readFileSync(join(ROOT, 'tools', 'budget', 'budgets.json'), 'utf8'),
) as Budgets;
/** Runs per metric; the median of them is the figure (budgets.json, method.runs). */
export const RUNS = budgets.method.runs;
/** Replays before the heap is read (budgets.json, method.replays). */
export const REPLAYS = budgets.method.replays;

/** Write one metric's record for `perf.mjs`. */
export function record(metric: string, value: unknown): void {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, `${metric}.json`), `${JSON.stringify(value, null, 2)}\n`);
}

/** The element's player, as the page's own scripts see it. */
interface PagePlayer {
  position: number;
  stepCount: number;
  status: string;
  setSpeed(speed: number): void;
  seek(position: number): void;
  play(): Promise<void>;
  pause(): void;
}

/** Open the toy lesson and wait until the player shows its first frame. */
export async function open(page: Page): Promise<void> {
  await page.goto(LESSON);
  await page.waitForSelector('[data-player-mount][data-state="ready"]');
  // Let the load settle: the first render, the sprite and layout are not playback.
  await page.waitForTimeout(500);
}

/** Play the whole lesson from the first frame, at `speed`, and resolve when it has finished. */
export async function playThrough(page: Page, speed: 1 | 2): Promise<void> {
  await page.evaluate(async (s) => {
    const el = document.querySelector('sd-player') as unknown as { player: PagePlayer };
    el.player.setSpeed(s);
    el.player.seek(0);
    await el.player.play();
  }, speed);
}

/**
 * Record `results` for the report and fail the spec when a row is over its limit or unstable.
 * `perf.mjs` applies the same rule to the records, so a spec run alone gives the same verdict.
 */
export function check(metric: string, results: Results): void {
  record(metric, results);
  const bad = judge(results, budgets)
    .filter((r) => !r.ok || !r.stable)
    .map(formatRow);
  expect(bad, 'budget rows over their limit or unstable (docs/budgets.md)').toEqual([]);
}
