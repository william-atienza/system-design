// Main-thread work per frame (P0-41, plan "Performance budget": 8 ms at 1x CPU, 16 ms at 4x CPU
// throttle). Each lesson of FRAME_LESSONS (the toy lesson, B1, A1 and A2) plays at 1x speed until its
// first predict question, and each lesson of FULL_PLAY_LESSONS (each published lesson) plays to its
// end, under a Chromium trace of the `toplevel` category; the
// renderer main thread's task durations give each frame's work (tools/budget/perf-lib.mjs,
// frameWork): the wall-clock time, but at most the thread CPU time plus OFF_CPU_MAX_MS, so time
// that the kernel gave to another thread is not the page's work (docs/budgets.md, Time off the
// CPU). Each run prints its wall-clock worst frame too. The first frame is
// discarded, the worst of the rest is the figure, and the median of three runs is gated. Each run
// uses a fresh browser context. Each step change is marked with a user-timing mark from the
// player's `step-start`, which the commit frame emits, and each run reports whether its worst
// frame is a step change (#201, batch 11 ruling 4: a frame of the prefetch, or any other frame,
// must not set the worst). A worst frame that is not a step change is placed (#234): how many
// frames after which step change it falls (the card draws 1 frame after, the timeline and bar 2,
// the prefetch units from PREFETCH_DELAY on; a long commit can push each a frame later), and how
// much of it the garbage collector's own tasks are. Reported, never gated.
//
// Compare mode (P1-24, COMPARE_LESSONS): B1 naive against fixed, both scenes playing, gives frame
// rows of its own. Side B's commits are marked too, and a run in which any step has both sides'
// commits in one frame fails (`compareCommit`, the per-step hold of #234).
//
// The full plays have rows of their own (P0-41 slice 6). At 4x they are report only: the figures are
// not stable on a hosted runner. At 1x they are gated when they have a baseline. A full play that
// stops before its end is always an error. At 1x they also count the frames over 8 ms and 16 ms.
//
// PERF_SHARD=i/n measures one part of the lessons (P0-41 slice 6). CI runs the shards side by side,
// each on its own machine, so the measurement of one lesson does not change. The shards are balanced
// by the play time of each row, from tools/budget/frame-times.json (slice 8).
//
// PERF_PLAN names the plan of a CI run (P0-41 slice 13, tools/budget/frame-plan.mjs). A row that the
// plan names as passed on `main` with the same bytes does not play. With no plan, each row plays.
//
// Then profile runs, reported and never gated (issue #188; perf-lib.mjs, frameProfile): per lesson
// of PROFILE_LESSONS (the toy lesson and B1; the others are gated only, to keep the job in time),
// one run at each rate traced with the timeline categories splits each frame over the limit into
// script, style, layout and paint, and one run at 1x with invalidation tracking splits style,
// layout and paint by player region. Tracing costs time of its own, so the profile totals run
// above the gated figures.
import { readFileSync } from 'node:fs';
import { test, type Browser, type CDPSession } from '@playwright/test';
import {
  OFF_CPU_MAX_MS,
  PROFILE_CATEGORIES,
  PROFILE_REGION_CATEGORIES,
  REGIONS,
  afterStepChange,
  frameProfile,
  frameWork,
  framesOver,
  gcFrames,
  markedFrames,
  playSeconds,
  profileNodeIds,
  regionInPage,
  regionOfDetached,
  shardOf,
  sharedCommits,
  type FrameRuns,
  type TraceEvent,
} from '../../../../tools/budget/perf-lib.mjs';
import { rowsToPlay, type FramePlan } from '../../../../tools/budget/row-key.mjs';
import {
  FRAME_LESSONS,
  PROFILE_LESSONS,
  RUNS,
  TIMES,
  check,
  frameRows,
  open,
  playThrough,
  record,
} from './support.ts';
import { setCompare } from '../support/more.ts';
import { PREFETCH_DELAY } from '../../../player/src/player/prefetch.ts';

const RATES = [1, 4] as const;
const LIMIT = { 1: 8, 4: 16 } as const;
/** The user-timing mark of each step change (the commit frame); `sda-step-b<i>` for side B. */
const STEP_MARK = 'sda-step-';

/**
 * Whether a run's worst frame is a step change, and the worst frame that is not one, as a line of
 * the report (batch 11 ruling 4).
 */
function worstFrameLine(label: string, events: TraceEvent[]): string {
  const { frames, worst, wallWorst, offCpu, lost } = frameWork(events);
  const marks = markedFrames(events, STEP_MARK);
  const changes = new Map([...marks].map(([name, k]) => [k, name.slice(STEP_MARK.length)]));
  const gc = gcFrames(events);
  const at = frames.indexOf(worst);
  const other = Math.max(0, ...frames.filter((_, k) => !changes.has(k)));
  const step = changes.get(at);
  let where = `the step change to step ${String(step)}`;
  if (step === undefined) {
    const after = afterStepChange(marks, at, STEP_MARK);
    where =
      after === null
        ? 'NOT a step change, before the first'
        : `NOT a step change: ${String(after.frames)} frame(s) after the step change to step ` +
          `${after.step} (prefetch from ${String(PREFETCH_DELAY)})`;
  }
  const collector = gc.get(at) ?? 0;
  const gcText = collector > 0 ? `, ${collector.toFixed(2)} ms of it the garbage collector` : '';
  const gcAll = [...gc.values()].reduce((a, b) => a + b, 0);
  return (
    `frame work: ${label}: worst ${worst.toFixed(2)} ms is ${where}${gcText}; ` +
    `worst other frame ${other.toFixed(2)} ms; ${String(marks.size)} step changes marked; ` +
    `garbage collector tasks ${gcAll.toFixed(2)} ms in ${String(gc.size)} frame(s); ` +
    `wall-clock worst ${wallWorst.toFixed(2)} ms, ${offCpu.toFixed(2)} ms of it off the CPU; ` +
    `${String(lost)} frame(s) off the CPU for more than ${String(OFF_CPU_MAX_MS)} ms`
  );
}

/** The plan of this CI run: which rows play. Undefined when there is none. */
const planPath = process.env['PERF_PLAN'] ?? '';
const plan =
  planPath === '' ? undefined : (JSON.parse(readFileSync(planPath, 'utf8')) as FramePlan);
/** The URL paths that each page asked for in its plays. perf.mjs compares them with the row's key. */
const asked = new Map<string, Set<string>>();

/** Play `path` through once at CPU throttle `rate` under a trace of `categories`. */
async function traced(
  browser: Browser,
  path: string,
  rate: number,
  categories: string[],
  after?: (cdp: CDPSession, events: TraceEvent[]) => Promise<void>,
  compare = false,
  full = false,
): Promise<TraceEvent[]> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await open(page, path);
  if (compare) await setCompare(page);
  await page.evaluate((prefix) => {
    type Marked = { on(type: 'step-start', listener: (d: { index: number }) => void): void };
    const el = document.querySelector('sd-player') as unknown as {
      player: Marked;
      compare?: { side: Marked | null };
    };
    // Compare mode (P1-24): side B's commits are marked `sda-step-b<i>`.
    el.player.on('step-start', ({ index }) => performance.mark(`${prefix}${String(index)}`));
    el.compare?.side?.on('step-start', ({ index }) =>
      performance.mark(`${prefix}b${String(index)}`),
    );
  }, STEP_MARK);
  // Let compare mode's entrance (the scene token) end before the trace starts.
  if (compare) await page.waitForTimeout(1000);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  await browser.startTracing(page, { categories });
  await playThrough(page, 1, full);
  const trace = JSON.parse((await browser.stopTracing()).toString()) as {
    traceEvents: TraceEvent[];
  };
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  if (after) await after(cdp, trace.traceEvents);
  // Read after the trace, so that it is not a part of the measurement.
  const loaded = await page.evaluate(() => [
    location.href,
    ...performance.getEntriesByType('resource').map((e) => e.name),
  ]);
  const paths = asked.get(path) ?? new Set<string>();
  for (const url of loaded) paths.add(new URL(url).pathname);
  asked.set(path, paths);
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
  type Rows = Record<string, FrameRuns>;
  const results: {
    frameWork1x: Rows;
    frameWork4x: Rows;
    compareCommit: Record<string, number[]>;
  } = { frameWork1x: {}, frameWork4x: {}, compareCommit: {} };
  const profiles: Record<string, Record<string, ReturnType<typeof frameProfile>>> = {};
  const all = frameRows();
  const play = new Set(
    rowsToPlay(
      all.map(([lesson]) => lesson),
      plan,
    ),
  );
  const measured = shardOf(
    all.filter(([lesson]) => play.has(lesson)),
    process.env['PERF_SHARD'],
    ([lesson]) => playSeconds(TIMES, lesson),
  );
  const planned = measured.reduce((sum, [lesson]) => sum + playSeconds(TIMES, lesson), 0);
  console.log(
    `frame shard ${process.env['PERF_SHARD'] ?? 'all'}: ${String(measured.length)} rows, ` +
      `${String(planned)} s planned: ${measured.map(([lesson]) => lesson).join(', ')}`,
  );
  // For the store of passes: a row that is in this list and did not pass ends an older pass.
  record(
    'frame-played',
    measured.map(([lesson]) => lesson),
  );
  // Each lesson plays in real time, six times (nine times with a profile). The longest, G3, plays
  // for about 87 s, and its row takes more than 10 minutes. A balanced shard can hold one row, so
  // the limit of the test is also at least two times the planned time.
  test.setTimeout(Math.max(measured.length * 10 * 60_000, planned * 2_000));
  for (const [lesson, path, kind] of measured) {
    const compare = kind === 'compare';
    for (const rate of RATES) {
      const key = rate === 1 ? 'frameWork1x' : 'frameWork4x';
      const wall: number[] = [];
      const row: FrameRuns = (results[key][lesson] = { worst: [], p95: [], wall });
      // One long frame or many: the count of the frames over each limit, for a full play at 1x.
      const over8: number[] = [];
      const over16: number[] = [];
      if (kind === 'full' && rate === 1) Object.assign(row, { over8, over16 });
      const shared: number[] = [];
      for (let run = 0; run < RUNS; run++) {
        const events = await traced(
          browser,
          path,
          rate,
          ['toplevel', 'blink.user_timing'],
          undefined,
          compare,
          kind === 'full',
        );
        const { frames, worst, p95, wallWorst } = frameWork(events);
        over8.push(framesOver(frames, LIMIT[1]));
        over16.push(framesOver(frames, LIMIT[4]));
        console.log(
          worstFrameLine(`${lesson} at ${String(rate)}x, run ${String(run + 1)}`, events),
        );
        row.worst.push(worst);
        row.p95.push(p95);
        wall.push(wallWorst);
        if (compare) {
          // The per-step hold (#234): side B never commits in side A's frame.
          const both = sharedCommits(events, STEP_MARK, `${STEP_MARK}b`);
          console.log(
            `compare commits: ${lesson} at ${String(rate)}x, run ${String(run + 1)}: ` +
              `${String(both.steps)} steps marked on both sides, ${String(both.shared.length)} ` +
              `in one frame${both.shared.length > 0 ? ` (steps ${both.shared.join(', ')})` : ''}`,
          );
          shared.push(both.shared.length);
        }
      }
      if (compare) results.compareCommit[`${lesson} at ${String(rate)}x`] = shared;
    }
  }
  for (const lesson of PROFILE_LESSONS) {
    if (!measured.some(([l]) => l === lesson)) continue;
    const path = FRAME_LESSONS[lesson];
    const mine: Record<string, ReturnType<typeof frameProfile>> = (profiles[lesson] = {});
    for (const rate of RATES) {
      const events = await traced(browser, path, rate, PROFILE_CATEGORIES);
      mine[`${String(rate)}x`] = frameProfile(events, () => undefined, LIMIT[rate]);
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
  record(
    'frame-files',
    Object.fromEntries(measured.map(([lesson, path]) => [lesson, [...(asked.get(path) ?? [])]])),
  );
  check('frame-work', results);
});
