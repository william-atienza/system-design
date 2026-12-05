// Main-thread work per frame (P0-41, plan "Performance budget": 8 ms at 1x CPU, 16 ms at 4x CPU
// throttle). Each lesson of FRAME_LESSONS (the toy lesson and B1, issue #188) plays through at 1x
// speed under a Chromium trace of the `toplevel` category; the renderer main thread's task
// durations give each frame's work (tools/budget/perf-lib.mjs, frameWork). The first frame is
// discarded, the worst of the rest is the figure, and the median of three runs is gated. Each run
// uses a fresh browser context.
//
// Then one profile run per lesson and rate, reported and never gated (issue #188): a trace with
// the timeline and invalidation categories splits each frame over the limit into script, style,
// layout and paint, and those by player region (perf-lib.mjs, frameProfile). Its extra
// categories cost time of their own, so its totals are a little above the gated runs'.
import { test, type Browser, type CDPSession } from '@playwright/test';
import {
  PROFILE_CATEGORIES,
  REGIONS,
  frameProfile,
  frameWork,
  profileNodeIds,
  regionInPage,
  regionOfDetached,
  type TraceEvent,
} from '../../../../tools/budget/perf-lib.mjs';
import { FRAME_LESSONS, RUNS, check, open, playThrough, record } from './support.ts';

const RATES = [1, 4] as const;
const LIMIT = { 1: 8, 4: 16 } as const;

/** Play `path` through once at CPU throttle `rate` under a trace of `categories`. */
async function traced(
  browser: Browser,
  path: string,
  rate: number,
  categories: string[],
  after?: (cdp: CDPSession, events: TraceEvent[]) => Promise<void>,
): Promise<TraceEvent[]> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await open(page, path);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  await browser.startTracing(page, { categories });
  await playThrough(page, 1);
  const trace = JSON.parse((await browser.stopTracing()).toString()) as {
    traceEvents: TraceEvent[];
  };
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  if (after) await after(cdp, trace.traceEvents);
  await context.close();
  return trace.traceEvents;
}

/** The region of every node the profile names, read from the live page after the run. */
async function regionsOf(cdp: CDPSession, events: TraceEvent[]): Promise<Map<number, string>> {
  const regions = new Map<number, string>();
  await cdp.send('DOM.getDocument', { depth: 0 });
  for (const id of profileNodeIds(events)) {
    try {
      const { object } = await cdp.send('DOM.resolveNode', { backendNodeId: id });
      if (object.objectId === undefined) continue;
      const { result } = await cdp.send('Runtime.callFunctionOn', {
        objectId: object.objectId,
        functionDeclaration: regionInPage.toString(),
        arguments: [{ value: REGIONS }],
        returnByValue: true,
      });
      const region = regionOfDetached(String(result.value));
      if (region !== undefined) regions.set(id, region);
    } catch {
      // A node the collector has freed: the profile falls back on its parent, then 'removed'.
    }
  }
  return regions;
}

test('frame work at 1x and 4x CPU throttle', async ({ browser }) => {
  // Twelve gated runs and four profile runs play in real time: B1 alone plays for about 35 s.
  test.setTimeout(15 * 60_000);
  type Rows = Record<string, { worst: number[]; p95: number[] }>;
  const results: { frameWork1x: Rows; frameWork4x: Rows } = { frameWork1x: {}, frameWork4x: {} };
  const profiles: Record<string, Record<string, ReturnType<typeof frameProfile>>> = {};
  for (const [lesson, path] of Object.entries(FRAME_LESSONS)) {
    for (const rate of RATES) {
      const key = rate === 1 ? 'frameWork1x' : 'frameWork4x';
      const row = (results[key][lesson] = { worst: [] as number[], p95: [] as number[] });
      for (let run = 0; run < RUNS; run++) {
        const { worst, p95 } = frameWork(await traced(browser, path, rate, ['toplevel']));
        row.worst.push(worst);
        row.p95.push(p95);
      }
    }
  }
  for (const [lesson, path] of Object.entries(FRAME_LESSONS)) {
    for (const rate of RATES) {
      let regions = new Map<number, string>();
      const events = await traced(browser, path, rate, PROFILE_CATEGORIES, async (cdp, ev) => {
        regions = await regionsOf(cdp, ev);
      });
      (profiles[lesson] ??= {})[`${String(rate)}x`] = frameProfile(
        events,
        (id) => (id === undefined ? undefined : regions.get(id)),
        LIMIT[rate],
      );
    }
  }
  record('frame-profile', profiles);
  check('frame-work', results);
});
