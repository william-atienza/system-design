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
  type FrameBaseline,
  type Results,
} from '../../../../tools/budget/perf-lib.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(here, '..', '..', '..', '..');
export const OUT = process.env['PERF_OUT'] ?? join(ROOT, 'target', 'perf');

/** The lesson the playback metrics run on: the toy lesson, nine steps, three scenarios. */
export const LESSON = '/en/lessons/toy-request-response/';
/**
 * The lessons the frame rows measure: the toy lesson and B1, the heaviest scene (issue #188), and
 * the published A1 and A2 (batch 12 ruling 8).
 */
export const FRAME_LESSONS = {
  'toy-request-response': LESSON,
  'b1-idempotency-keys': '/en/lessons/b1-idempotency-keys/',
  'a1-anatomy-of-a-payment-request': '/en/lessons/a1-anatomy-of-a-payment-request/',
  'a2-timeouts-retries-unknown-outcome': '/en/lessons/a2-timeouts-retries-unknown-outcome/',
} as const;
/**
 * The full play of each published lesson (P0-41 slice 6), as rows of its own. A row of
 * FRAME_LESSONS plays as a reader does: the first predict question stops it, so it measures only the
 * steps before the question. The toy lesson and compare mode have no question: their rows are full
 * plays already.
 */
export const FULL_PLAY_LESSONS = {
  'a1-anatomy-of-a-payment-request-full': '/en/lessons/a1-anatomy-of-a-payment-request/',
  'a2-timeouts-retries-unknown-outcome-full': '/en/lessons/a2-timeouts-retries-unknown-outcome/',
  'b1-idempotency-keys-full': '/en/lessons/b1-idempotency-keys/',
  'b2-money-types-double-entry-ledger-full': '/en/lessons/b2-money-types-double-entry-ledger/',
  'b3-isolation-levels-and-balances-full': '/en/lessons/b3-isolation-levels-and-balances/',
  'b7-decimals-and-rounding-in-ledgers-full': '/en/lessons/b7-decimals-and-rounding-in-ledgers/',
  'c1-replication-and-rpo-full': '/en/lessons/c1-replication-and-rpo/',
  'c2-consistency-for-balances-full': '/en/lessons/c2-consistency-for-balances/',
  'd1-dual-writes-outbox-cdc-full': '/en/lessons/d1-dual-writes-outbox-cdc/',
  'd3-saga-for-transfers-full': '/en/lessons/d3-saga-for-transfers/',
  'd7-data-formats-full': '/en/lessons/d7-data-formats/',
  'e1-circuit-breaker-bulkhead-full': '/en/lessons/e1-circuit-breaker-bulkhead/',
  'e2-rate-limiting-open-banking-full': '/en/lessons/e2-rate-limiting-open-banking/',
  'g1-reconciliation-full': '/en/lessons/g1-reconciliation/',
  'g3-active-passive-disaster-recovery-full': '/en/lessons/g3-active-passive-disaster-recovery/',
  'g4-active-active-regions-full': '/en/lessons/g4-active-active-regions/',
} as const;
/**
 * Compare mode (P1-24): B1 naive against fixed, both scenes on the page, judged as frame rows of
 * their own (batch 12 ruling 2: on the ratchet, baseline no higher than B1's at 1x).
 */
export const COMPARE_LESSONS = {
  'b1-idempotency-keys-compare': '/en/lessons/b1-idempotency-keys/',
} as const;
/** The lessons the frame profile traces (reported): the toy lesson and B1. */
export const PROFILE_LESSONS = ['toy-request-response', 'b1-idempotency-keys'] as const;

const budgets = JSON.parse(
  readFileSync(join(ROOT, 'tools', 'budget', 'budgets.json'), 'utf8'),
) as Budgets;
/** The frame rows judged on a ratchet (ruling 1, batch 10; tools/budget/frame-baseline.json). */
const baseline = JSON.parse(
  readFileSync(join(ROOT, 'tools', 'budget', 'frame-baseline.json'), 'utf8'),
) as FrameBaseline;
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
  hold: unknown;
}

/** Open a lesson (the toy lesson by default) and wait until the player shows its first frame. */
export async function open(page: Page, path: string = LESSON): Promise<void> {
  const response = await page.goto(path);
  expect(response?.ok(), `${path} is not in the built site (run sdc build first)`).toBe(true);
  await page.waitForSelector('[data-player-mount][data-state="ready"]', { timeout: 30_000 });
  // Compare mode is a script of its own that runs after the mount is ready (P0-84): wait for it
  // to enable its button, so `el.compare` exists.
  await page.waitForFunction(
    () => document.querySelector<HTMLButtonElement>('[data-compare-toggle]')?.disabled !== true,
  );
  // Let the load settle: the first render, the sprite and layout are not playback.
  await page.waitForTimeout(500);
}

/**
 * Play the whole lesson from the first frame, at `speed`, and resolve when it has finished: in
 * compare mode, when side B has finished too. A predict question (P1-143) stops the play at the end
 * of its step. With `full`, the hold of the questions is off, and a play that stops before the end
 * is an error.
 */
export async function playThrough(page: Page, speed: 1 | 2, full = false): Promise<void> {
  await page.evaluate(
    async ([s, whole]) => {
      const el = document.querySelector('sd-player') as unknown as {
        player: PagePlayer;
        compare?: { side: { status: string; on(t: 'finish', f: () => void): () => void } | null };
      };
      if (whole) el.player.hold = null;
      el.player.setSpeed(s);
      el.player.seek(0);
      const side = el.compare?.side;
      const both = side
        ? new Promise<void>((resolve) => {
            side.on('finish', resolve);
          })
        : Promise.resolve();
      await el.player.play();
      if (whole && el.player.status !== 'finished')
        throw new Error(`the play stopped at step ${String(el.player.position)}: not a full play`);
      await both;
    },
    [speed, full] as const,
  );
}

/**
 * Record `results` for the report and fail the spec when a row fails its gate: over its limit or
 * unstable, or, on a ratchet row, more than 20% worse than its baseline. `perf.mjs` applies the
 * same rule to the records, so a spec run alone gives the same verdict.
 */
export function check(metric: string, results: Results): void {
  record(metric, results);
  const bad = judge(results, budgets, baseline)
    .filter((r) => !r.pass)
    .map(formatRow);
  expect(bad, 'budget rows that fail their gate (docs/budgets.md)').toEqual([]);
}
