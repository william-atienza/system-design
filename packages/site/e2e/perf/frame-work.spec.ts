// Main-thread work per frame (P0-41, plan "Performance budget": 8 ms at 1x CPU, 16 ms at 4x CPU
// throttle). Each lesson of FRAME_LESSONS (the toy lesson and B1, issue #188) plays through at 1x
// speed under a Chromium trace of the `toplevel` category; the renderer main thread's task
// durations give each frame's work (tools/budget/perf-lib.mjs, frameWork). The first frame is
// discarded, the worst of the rest is the figure, and the median of three runs is gated. Each run
// uses a fresh browser context.
//
// Then profile runs, reported and never gated (issue #188; perf-lib.mjs, frameProfile): per lesson,
// one run at each rate traced with the timeline categories splits each frame over the limit into
// script, style, layout and paint, and one run at 1x with invalidation tracking splits style,
// layout and paint by player region. Tracing costs time of its own, so the profile totals run
// above the gated figures.
import { test, type Browser, type CDPSession } from '@playwright/test';
import {
  PROFILE_CATEGORIES,
  PROFILE_REGION_CATEGORIES,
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
  // MEASUREMENT ONLY (ruling 3b, #201): every step's pure staging is done before the trace starts,
  // so each step change in the trace is the commit alone (patch and binding).
  const prepared = await page.evaluate(() => {
    const el = document.querySelector('sd-player') as unknown as {
      player: { prepareAll(): number };
    };
    return el.player.prepareAll();
  });
  console.log(`measure: ${path} prepared ${String(prepared)} steps ahead`);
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

/**
 * MEASUREMENT ONLY (ruling 3b, #201): the work of each frame that holds a step's commit, found by
 * its `sda-commit-<i>` user-timing mark, framed exactly as frameWork frames the trace.
 */
function commitFrames(all: TraceEvent[]): { step: string; ms: number }[] {
  const events = all.map((e) => ({ ...e, ts: e.ts ?? 0, dur: e.dur ?? 0 }));
  const names = new Map<string, unknown>();
  for (const e of events) {
    const x = e;
    if (x.ph === 'M' && x.name === 'thread_name')
      names.set(`${String(x.pid)}:${String(x.tid)}`, x.args?.name);
  }
  const tasks = events.filter(
    (e) =>
      e.ph === 'X' &&
      e.name === 'ThreadControllerImpl::RunTask' &&
      names.get(`${String(e.pid)}:${String(e.tid)}`) === 'CrRendererMain',
  );
  const start = Math.min(...tasks.map((t) => t.ts));
  const FRAME = 1_000_000 / 60;
  const work = new Map<number, number>();
  for (const t of tasks) {
    const k = Math.floor((t.ts - start) / FRAME);
    work.set(k, (work.get(k) ?? 0) + t.dur / 1000);
  }
  const out: { step: string; ms: number }[] = [];
  for (const m of events) {
    if (typeof m.name !== 'string' || !/^sda-(commit|miss)-/.test(m.name)) continue;
    const task = tasks.find((t) => t.ts <= m.ts && m.ts <= t.ts + t.dur);
    if (!task) continue;
    const k = Math.floor((task.ts - start) / FRAME);
    if (k === 0) continue;
    out.push({ step: m.name.slice(4), ms: Math.round((work.get(k) ?? 0) * 100) / 100 });
  }
  return out;
}

test('frame work at 1x and 4x CPU throttle', async ({ browser }) => {
  // Twelve gated runs and six profile runs play in real time: B1 alone plays for about 35 s.
  test.setTimeout(15 * 60_000);
  type Rows = Record<string, { worst: number[]; p95: number[] }>;
  const results: { frameWork1x: Rows; frameWork4x: Rows } = { frameWork1x: {}, frameWork4x: {} };
  const profiles: Record<string, Record<string, ReturnType<typeof frameProfile>>> = {};
  for (const [lesson, path] of Object.entries(FRAME_LESSONS)) {
    for (const rate of RATES) {
      const key = rate === 1 ? 'frameWork1x' : 'frameWork4x';
      const row = (results[key][lesson] = { worst: [] as number[], p95: [] as number[] });
      for (let run = 0; run < RUNS; run++) {
        const events = await traced(browser, path, rate, ['toplevel', 'blink.user_timing']);
        const { worst, p95 } = frameWork(events);
        const commits = commitFrames(events);
        const top = [...commits].sort((a, b) => b.ms - a.ms).slice(0, 3);
        console.log(
          `measure: ${lesson} ${String(rate)}x run ${String(run + 1)}: worst frame ${worst.toFixed(2)} ms; ` +
            `commit frames ${String(commits.length)}, worst ${top.map((c) => `${c.step} ${c.ms.toFixed(2)}`).join(', ')} ms`,
        );
        row.worst.push(worst);
        row.p95.push(p95);
      }
    }
  }
  for (const [lesson, path] of Object.entries(FRAME_LESSONS)) {
    const mine: Record<string, ReturnType<typeof frameProfile>> = (profiles[lesson] = {});
    for (const rate of RATES) {
      const events = await traced(browser, path, rate, PROFILE_CATEGORIES);
      // MEASUREMENT ONLY: profile the frames over 6.5 ms at 1x (ruling 3b).
      mine[`${String(rate)}x`] = frameProfile(
        events,
        () => undefined,
        rate === 1 ? 6.5 : LIMIT[rate],
      );
    }
    // Regions at 1x only: the same work, and a 4x run adds nothing to where it comes from.
    let regions = new Map<number, string>();
    const events = await traced(browser, path, 1, PROFILE_REGION_CATEGORIES, async (cdp, ev) => {
      regions = await regionsOf(cdp, ev);
    });
    mine['regions'] = frameProfile(
      events,
      (id) => (id === undefined ? undefined : regions.get(id)),
      LIMIT[1],
    );
  }
  record('frame-profile', profiles);
  check('frame-work', results);
});
