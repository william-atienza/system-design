// Measurement only (P0-41 slice 14, #234), never merged. It judges nothing. Each machine plays the
// four rows at 1x with the play and the frame measure of the gate (frame-work.spec.ts, `traced`):
//   a      the gate of today
//   b      the heap is collected before the play
//   aSlow  a, on a main thread that is 25% slower (the planted slow-down)
//   bSlow  b, with the same slow-down
//   ref    the reference page (tools/budget/fixtures/reference.html), for arm (c): a / ref
// The plays of one row are interleaved, and the order turns with the machine and the repeat, so that
// a slow minute of a machine does not fall on one arm. Three plays for each, as in the gate.
import { test, type Browser } from '@playwright/test';
import { frameWork, gcFrames, type TraceEvent } from '../../../../tools/budget/perf-lib.mjs';
import { LESSON, RUNS, open, playThrough, record } from './support.ts';

const ROWS = {
  'toy-request-response': LESSON,
  'a1-anatomy-of-a-payment-request-full': '/en/lessons/a1-anatomy-of-a-payment-request/',
  'b2-money-types-double-entry-ledger-full': '/en/lessons/b2-money-types-double-entry-ledger/',
  'e2-rate-limiting-open-banking-full': '/en/lessons/e2-rate-limiting-open-banking/',
} as const;
const ARMS = ['a', 'b', 'aSlow', 'bSlow', 'ref'] as const;
type Arm = (typeof ARMS)[number];
/**
 * The planted slow-down: 25% more main-thread time for all work, also the garbage collector and the
 * paint. Code added to a copy of the page cannot do that: it does not slow a frame that the collector
 * fills. So it is Chromium's own CPU throttle, which spins on the main thread (CPU time, so the
 * gate counts it). Its real effect is not exactly its rate, so each machine first looks for the rate
 * that makes a fixed loop 25% slower.
 */
const PLANTED = 1.25;
const TRY = [1.15, 1.2, 1.25, 1.3, 1.35, 1.4, 1.5];
let slowRate = PLANTED;
const MACHINE = Number(process.env['MACHINE'] ?? '1');

async function play(browser: Browser, path: string, arm: Arm): Promise<TraceEvent[]> {
  const context = await browser.newContext();
  const page = await context.newPage();
  if (arm === 'ref') {
    await page.goto('/reference.html');
    await page.waitForTimeout(500);
  } else {
    await open(page, path);
    await page.evaluate(() => {
      const el = document.querySelector('sd-player') as unknown as {
        player: { on(type: 'step-start', listener: (d: { index: number }) => void): void };
      };
      el.player.on('step-start', ({ index }) => performance.mark(`sda-step-${String(index)}`));
    });
  }
  const cdp = await context.newCDPSession(page);
  if (arm === 'b' || arm === 'bSlow') {
    await cdp.send('HeapProfiler.collectGarbage');
    await cdp.send('HeapProfiler.collectGarbage');
  }
  const rate = arm === 'aSlow' || arm === 'bSlow' ? slowRate : 1;
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  await browser.startTracing(page, { categories: ['toplevel', 'blink.user_timing'] });
  if (arm === 'ref')
    await page.evaluate(() => (window as unknown as { play(): Promise<void> }).play());
  else await playThrough(page, 1, true);
  const trace = JSON.parse((await browser.stopTracing()).toString()) as {
    traceEvents: TraceEvent[];
  };
  await context.close();
  return trace.traceEvents;
}

/** The loop time at each rate of TRY over the loop time at 1: the shortest of six for each. */
async function loopRatios(browser: Browser, rates: number[]): Promise<Record<string, number>> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/reference.html');
  const cdp = await context.newCDPSession(page);
  const best = new Map<number, number>();
  for (let i = 0; i < 7; i++)
    for (const rate of [1, ...rates]) {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate });
      const ms = await page.evaluate(() => (window as unknown as { loop(): number }).loop());
      if (i > 0) best.set(rate, Math.min(best.get(rate) ?? Infinity, ms));
    }
  await context.close();
  const normal = best.get(1) ?? NaN;
  return Object.fromEntries(rates.map((r) => [String(r), (best.get(r) ?? NaN) / normal]));
}

test('three arms and a planted slow-down', async ({ browser }) => {
  test.setTimeout(80 * 60_000);
  const only = (process.env['MEASURE_ROWS'] ?? '').split(' ').filter(Boolean);
  const rows: Record<string, Record<Arm, number[]>> = {};
  const ratios = await loopRatios(browser, TRY);
  slowRate = TRY.reduce((x, r) =>
    Math.abs((ratios[String(r)] ?? 0) - PLANTED) < Math.abs((ratios[String(x)] ?? 0) - PLANTED)
      ? r
      : x,
  );
  console.log(`planted: rate ${String(slowRate)}; loop ratios ${JSON.stringify(ratios)}`);
  for (const [row, path] of Object.entries(ROWS)) {
    if (only.length > 0 && !only.includes(row)) continue;
    const mine: Record<Arm, number[]> = { a: [], b: [], aSlow: [], bSlow: [], ref: [] };
    rows[row] = mine;
    for (let run = 0; run < RUNS; run++) {
      for (let k = 0; k < ARMS.length; k++) {
        const arm = ARMS[(k + run * 2 + MACHINE) % ARMS.length] as Arm;
        const events = await play(browser, path, arm);
        const { frames, worst, wallWorst } = frameWork(events);
        const gc = gcFrames(events).get(frames.indexOf(worst)) ?? 0;
        mine[arm].push(worst);
        console.log(
          `play: ${row} ${arm} run ${String(run + 1)}: worst ${worst.toFixed(2)} ms, ` +
            `${gc.toFixed(2)} ms of it the garbage collector, wall-clock ${wallWorst.toFixed(2)} ms`,
        );
      }
    }
  }
  // The effect of the chosen rate again at the end: did it hold?
  const after = (await loopRatios(browser, [slowRate]))[String(slowRate)];
  const planted = { rate: slowRate, before: ratios[String(slowRate)], after };
  record('measure-arms', { machine: MACHINE, planted, rows });
  // One line for each machine, so that the figures stay in the job log.
  console.log(`MEASURE ${JSON.stringify({ machine: MACHINE, planted, rows })}`);
});
