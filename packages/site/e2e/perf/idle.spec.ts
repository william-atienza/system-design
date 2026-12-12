// CPU when paused (P0-41 slice 2, plan: no timers and no animation frames running). The page's
// setTimeout, setInterval and requestAnimationFrame are wrapped before any script runs. In each
// resting state (loaded and never played, paused in the middle of a step, finished) the spec
// watches the page for 1.5 s and then asserts: no timer or animation frame was requested, no
// callback ran, no interval is still set and `document.getAnimations()` has nothing running.
// Compare mode (P1-24) is watched the same way on B1 (COMPARE_LESSONS): just entered, paused in
// the middle of a step with both scenes on the page, and finished.
//
// The negative test (docs/budgets.md): with PERF_NEGATIVE=interval the spec starts a
// `setInterval` right after the pause. The check must then fail; `tools/budget/perf.test.mjs`
// runs it that way and requires the failure.
import { test, type Page } from '@playwright/test';
import { idleProblems, type IdleSeen } from '../../../../tools/budget/perf-lib.mjs';
import { COMPARE_LESSONS, LESSON, check, playThrough } from './support.ts';

const WINDOW_MS = 1500;
const NEGATIVE = process.env['PERF_NEGATIVE'] === 'interval';

interface Counters {
  armed: boolean;
  timeouts: number;
  intervals: number;
  frames: number;
  fired: number;
  framesFired: number;
  live: Set<number>;
}

/** Wraps the three entry points before the page's scripts run. Counts only while `armed`. */
function instrument(): void {
  const w = window as unknown as Window & { __idle: Counters };
  const s: Counters = {
    armed: false,
    timeouts: 0,
    intervals: 0,
    frames: 0,
    fired: 0,
    framesFired: 0,
    live: new Set<number>(),
  };
  w.__idle = s;
  const setTimeoutOrig = w.setTimeout.bind(w) as (cb: () => void, ms?: number) => number;
  const setIntervalOrig = w.setInterval.bind(w) as (cb: () => void, ms?: number) => number;
  const clearIntervalOrig = w.clearInterval.bind(w);
  const rafOrig = w.requestAnimationFrame.bind(w);
  const run = (cb: unknown, args: unknown[]): void => {
    if (typeof cb === 'function') (cb as (...a: unknown[]) => void)(...args);
  };
  w.setTimeout = ((cb: unknown, ms?: number, ...args: unknown[]) => {
    if (s.armed) s.timeouts += 1;
    return setTimeoutOrig(() => {
      if (s.armed) s.fired += 1;
      run(cb, args);
    }, ms);
  }) as typeof w.setTimeout;
  w.setInterval = ((cb: unknown, ms?: number, ...args: unknown[]) => {
    if (s.armed) s.intervals += 1;
    const id = setIntervalOrig(() => {
      if (s.armed) s.fired += 1;
      run(cb, args);
    }, ms);
    s.live.add(id);
    return id;
  }) as typeof w.setInterval;
  w.clearInterval = (id?: number) => {
    if (id !== undefined) s.live.delete(id);
    clearIntervalOrig(id);
  };
  w.requestAnimationFrame = (cb: FrameRequestCallback) => {
    if (s.armed) s.frames += 1;
    return rafOrig((t) => {
      if (s.armed) s.framesFired += 1;
      cb(t);
    });
  };
}

/** Watch the page for WINDOW_MS and return what it did. */
async function observe(page: Page): Promise<IdleSeen> {
  await page.evaluate(() => {
    const s = (window as unknown as { __idle: Counters }).__idle;
    Object.assign(s, { timeouts: 0, intervals: 0, frames: 0, fired: 0, framesFired: 0 });
    s.armed = true;
  });
  await page.waitForTimeout(WINDOW_MS);
  return page.evaluate(() => {
    const s = (window as unknown as { __idle: Counters }).__idle;
    s.armed = false;
    return {
      timeouts: s.timeouts,
      intervals: s.intervals,
      frames: s.frames,
      fired: s.fired,
      framesFired: s.framesFired,
      liveIntervals: s.live.size,
      running: document.getAnimations().filter((a) => a.playState === 'running').length,
    };
  });
}

test('no timers and no animation frames while paused', async ({ page }) => {
  await page.addInitScript(instrument);
  await page.goto(LESSON);
  await page.waitForSelector('[data-player-mount][data-state="ready"]');
  await page.waitForTimeout(500);
  const runs: Record<string, string[][]> = {};

  runs['loaded, never played'] = [idleProblems(await observe(page))];

  // Play, pause with the transport's own button in the middle of a step, and watch.
  await page.evaluate(() => {
    const el = document.querySelector('sd-player') as unknown as { player: { play(): unknown } };
    void el.player.play();
  });
  await page.waitForTimeout(1200);
  await page.locator('sd-player button', { hasText: /^Pause$/ }).click();
  await page.waitForFunction(
    () =>
      (document.querySelector('sd-player') as unknown as { player: { status: string } }).player
        .status === 'paused',
  );
  if (NEGATIVE) {
    // The fault the check must catch: a timer that keeps running while the player is paused.
    await page.evaluate(() => {
      window.setInterval(() => undefined, 50);
    });
  }
  runs['paused mid-step'] = [idleProblems(await observe(page))];

  await playThrough(page, 2);
  runs['finished'] = [idleProblems(await observe(page))];

  // Compare mode (P1-24): both scenes, one clock.
  await page.goto(COMPARE_LESSONS['b1-idempotency-keys-compare']);
  await page.waitForSelector('[data-player-mount][data-state="ready"]');
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    const el = document.querySelector('sd-player') as unknown as {
      compare: { toggle(on: boolean): boolean };
    };
    if (!el.compare.toggle(true)) throw new Error('no compare mode');
  });
  // Let the entrance (the scene token) end.
  await page.waitForTimeout(1000);
  runs['compare mode, entered'] = [idleProblems(await observe(page))];
  await page.evaluate(() => {
    const el = document.querySelector('sd-player') as unknown as { player: { play(): unknown } };
    void el.player.play();
  });
  await page.waitForTimeout(1200);
  await page.locator('sd-player button', { hasText: /^Pause$/ }).click();
  await page.waitForFunction(
    () =>
      (document.querySelector('sd-player') as unknown as { player: { status: string } }).player
        .status === 'paused',
  );
  runs['compare mode, paused mid-step'] = [idleProblems(await observe(page))];
  await playThrough(page, 2);
  runs['compare mode, finished'] = [idleProblems(await observe(page))];

  check('idle', { idle: { runs } });
});
