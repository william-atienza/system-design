// Pure parts of the performance budgets (P0-41 slice 2, docs/budgets.md): statistics, frame work
// from a Chromium trace, the idle verdict and the report. Nothing here starts a browser, so
// `perf.test.mjs` tests it on small made-up inputs.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Milliseconds of one frame at 60 fps, in the trace's microseconds. */
export const FRAME_US = 1_000_000 / 60;

/**
 * The part of `items` that one shard of a CI matrix measures (P0-41 slices 6 and 8): `spec` is
 * `i/n`, with `i` from 1 to `n`. `weigh` gives the play time of an item. The items go from the
 * longest to the shortest, each to the shard with the least time so far, the first of equal shards.
 * So each item is in one shard only, and the shards are close in time. With no `weigh`, the shard
 * takes each n-th item from item `i`. A shard keeps the order of `items`. With no `spec` it returns
 * every item. A wrong `spec`, a wrong time, or a shard with no item, is an error.
 */
export function shardOf(items, spec, weigh = () => 1) {
  if (spec === undefined || spec === '') return [...items];
  const m = /^([1-9]\d*)\/([1-9]\d*)$/.exec(spec);
  const i = Number(m?.[1]);
  const n = Number(m?.[2]);
  if (!m || i > n) throw new Error(`a shard is i/n with i from 1 to n, not ${spec}`);
  const times = items.map((item) => weigh(item));
  if (times.some((t) => !(t > 0))) throw new Error('a shard item needs a play time over 0');
  const totals = new Array(n).fill(0);
  const shard = new Array(items.length);
  for (const k of [...items.keys()].sort((a, b) => times[b] - times[a] || a - b)) {
    const to = totals.indexOf(Math.min(...totals));
    totals[to] += times[k];
    shard[k] = to;
  }
  const mine = items.filter((_, k) => shard[k] === i - 1);
  if (mine.length === 0) throw new Error(`shard ${spec} measures nothing: use fewer shards`);
  return mine;
}

/**
 * The seconds that the frame row `name` takes, from frame-times.json. A row that is not in the file
 * (a new lesson) takes the largest figure of its kind (full play, compare mode or other), so the
 * shards do not get too much work.
 */
export function playSeconds(times, name) {
  if (times.rows[name] !== undefined) return times.rows[name];
  const kind = (n) => [FULL_PLAY, '-compare'].find((end) => n.endsWith(end)) ?? '';
  const same = Object.keys(times.rows).filter((n) => kind(n) === kind(name));
  if (same.length === 0) throw new Error(`no play time for a row like ${name}`);
  return Math.max(...same.map((n) => times.rows[n]));
}

/** Median of a non-empty list of numbers. */
export function median(values) {
  if (values.length === 0) throw new Error('median of nothing');
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** The p-th percentile (0 to 1) by the nearest-rank rule. */
export function percentile(values, p) {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))];
}

/** (max - min) / median: how far apart the runs are. 0 for one run or for a median of 0. */
export function spread(values) {
  const m = median(values);
  return m === 0 ? 0 : (Math.max(...values) - Math.min(...values)) / m;
}

/**
 * The most time off the CPU that one frame's work can hold, in ms (docs/budgets.md, Time off the
 * CPU). A task's wall-clock duration holds the time the kernel ran another thread in its place.
 * That time is not the page's work. A quiet machine loses less than this in a frame.
 */
export const OFF_CPU_MAX_MS = 1;

/**
 * Main-thread work per frame, from the events of a Chromium trace taken with the `toplevel`
 * category. A frame is one 1/60 s window, counted from the first task. A task that runs long
 * counts whole in the frame where it starts (the safe side). A frame has two sums over the
 * renderer main thread's tasks that start in it: the wall-clock durations (`dur`) and the thread
 * CPU time (`tdur`). Its work is the wall-clock sum, but at most the CPU sum plus OFF_CPU_MAX_MS.
 * So the figure is the wall-clock figure on a quiet machine, and a frame that the kernel took off
 * the CPU for longer does not count that time. A task with no `tdur` counts its `dur` as CPU time,
 * which is the safe side: a trace with no thread time gives the wall-clock figure. Windows with no
 * task are frames with no work and stay in the list, so the 95th percentile is over all frames.
 * The first frame, which holds the load of the first step, is discarded (the spec: "after
 * discarding the first load frame").
 *
 * Returns `{ frames, worst, p95, wall, wallWorst, offCpu, lost }` in ms. `frames` is the work
 * after the discard and `wall` the wall-clock sums of the same frames. `wallWorst` is the largest
 * of `wall`, `offCpu` the wall-clock time minus the CPU time of that frame, and `lost` the number
 * of frames that were off the CPU for more than OFF_CPU_MAX_MS. Only `worst` is gated.
 */
export function frameWork(events) {
  const { tasks, start } = mainTasks(events);
  const end = Math.max(...tasks.map((t) => t.ts));
  const count = Math.floor((end - start) / FRAME_US) + 1;
  const wallAll = new Array(count).fill(0);
  const cpuAll = new Array(count).fill(0);
  for (const t of tasks) {
    const k = Math.floor((t.ts - start) / FRAME_US);
    wallAll[k] += t.dur / 1000;
    cpuAll[k] += (typeof t.tdur === 'number' ? Math.min(t.tdur, t.dur) : t.dur) / 1000;
  }
  const wall = wallAll.slice(1);
  if (wall.length === 0) throw new Error('the trace is shorter than two frames');
  const cpu = cpuAll.slice(1);
  const frames = wall.map((w, k) => Math.min(w, cpu[k] + OFF_CPU_MAX_MS));
  const wallWorst = Math.max(...wall);
  const at = wall.indexOf(wallWorst);
  return {
    frames,
    worst: Math.max(...frames),
    p95: percentile(frames, 0.95),
    wall,
    wallWorst,
    offCpu: wall[at] - cpu[at],
    lost: wall.filter((w, k) => w - cpu[k] > OFF_CPU_MAX_MS).length,
  };
}

/** How many of frameWork's `frames` are over `limit` ms: one long frame, or many. Never gated. */
export function framesOver(frames, limit) {
  return frames.filter((f) => f > limit).length;
}

/** The renderer main thread's tasks, and the start of the first: frame 0 of frameWork. */
function mainTasks(events) {
  const names = new Map();
  for (const e of events) {
    if (e.ph === 'M' && e.name === 'thread_name') names.set(`${e.pid}:${e.tid}`, e.args?.name);
  }
  const tasks = events.filter(
    (e) =>
      e.ph === 'X' &&
      e.name === 'ThreadControllerImpl::RunTask' &&
      names.get(`${e.pid}:${e.tid}`) === 'CrRendererMain',
  );
  if (tasks.length === 0) throw new Error('the trace has no renderer main-thread task');
  return { tasks, start: Math.min(...tasks.map((t) => t.ts)) };
}

/**
 * Where the step changes are in frameWork's `frames` (#201, batch 11 ruling 4): the index of the
 * frame whose task holds each user-timing mark named `prefix` + something, by mark name. A task
 * counts whole in the frame where it starts, as in frameWork. Marks outside a main-thread task
 * and in the discarded first frame are left out.
 */
export function markedFrames(events, prefix) {
  const { tasks, start } = mainTasks(events);
  const out = new Map();
  for (const m of events) {
    if (typeof m.name !== 'string' || !m.name.startsWith(prefix) || m.ph === 'X') continue;
    const task = tasks.find((t) => t.pid === m.pid && t.ts <= m.ts && m.ts <= t.ts + t.dur);
    if (!task) continue;
    const k = Math.floor((task.ts - start) / FRAME_US) - 1;
    if (k >= 0) out.set(m.name, k);
  }
  return out;
}

/**
 * Compare mode (P1-24, the per-step hold of #234): the steps whose commit marks of side A
 * (`<a><i>`) and side B (`<b><i>`) both fall in one frame. Returns `{ steps, shared }`: how many
 * steps both sides marked, and the step indices committed in one frame, which must be none.
 */
export function sharedCommits(events, a, b) {
  const marks = markedFrames(events, a);
  let steps = 0;
  const shared = [];
  for (const [name, k] of marks) {
    if (name.startsWith(b)) continue;
    const i = name.slice(a.length);
    const other = marks.get(`${b}${i}`);
    if (other === undefined) continue;
    steps += 1;
    if (other === k) shared.push(Number(i));
  }
  return { steps, shared: shared.sort((x, y) => x - y) };
}

/** Where a main-thread task was posted from, for a task of the garbage collector (#234). */
const GC_POST = /heap|cppgc|Sweeper|GCTask|MemoryReducer/;

/**
 * The garbage collector's share of each frame (#234): for each index of frameWork's `frames`, the
 * ms of the renderer main thread's tasks in it that the collector posted, as `toplevel` traces
 * name them (`src_file`, `src_func`; for example Oilpan's incremental sweep, which runs in steps of
 * up to 5 ms). Frames with none are left out. Reported, never gated.
 */
export function gcFrames(events) {
  const { tasks, start } = mainTasks(events);
  const out = new Map();
  for (const t of tasks) {
    const from = `${t.args?.src_file ?? ''} ${t.args?.src_func ?? ''}`;
    if (!GC_POST.test(from)) continue;
    const k = Math.floor((t.ts - start) / FRAME_US) - 1;
    if (k >= 0) out.set(k, (out.get(k) ?? 0) + t.dur / 1000);
  }
  return out;
}

/**
 * Where a frame of frameWork's `frames` falls against the step changes (#234): the step change at
 * or before it, from `markedFrames`, and how many frames after it the frame is. Null before the
 * first step change.
 */
export function afterStepChange(marks, k, prefix) {
  let best = null;
  for (const [name, at] of marks) {
    if (at <= k && (best === null || at > best.at)) best = { step: name.slice(prefix.length), at };
  }
  return best === null ? null : { step: best.step, frames: k - best.at };
}

/**
 * The idle verdict for one observation of a paused page. `seen` counts what the page did during
 * the window: `timeouts`, `intervals` and `frames` are calls made, `fired` and `framesFired` are
 * callbacks that ran, `liveIntervals` is intervals still set at the end, and `running` is the
 * entries of `document.getAnimations()` that were running. Returns the list of problems, empty
 * when the page is idle.
 */
export function idleProblems(seen) {
  const problems = [];
  const rule = (n, text) => {
    if (n > 0) problems.push(`${String(n)} ${text}`);
  };
  rule(seen.timeouts, 'setTimeout call(s) while paused');
  rule(seen.intervals, 'setInterval call(s) while paused');
  rule(seen.frames, 'requestAnimationFrame call(s) while paused');
  rule(seen.fired, 'timer callback(s) ran while paused');
  rule(seen.framesFired, 'animation-frame callback(s) ran while paused');
  rule(seen.liveIntervals, 'interval(s) still set while paused');
  rule(seen.running, 'running animation(s) while paused');
  return problems;
}

/** The end of the name of a frame row that plays a lesson to its end (P0-41 slice 6). */
export const FULL_PLAY = '-full';

/**
 * The published lessons in `dir`, by folder name, in order: each folder with a `lesson.toml` whose
 * status is not `draft`, as the site publishes them. A file with no status is an error.
 */
export function publishedLessons(dir) {
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort()
    .filter((id) => {
      const status = /^status = "([a-z-]+)"$/m.exec(
        readFileSync(join(dir, id, 'lesson.toml'), 'utf8'),
      );
      if (!status) throw new Error(`${id}: lesson.toml has no status`);
      return status[1] !== 'draft';
    });
}

/**
 * Whether a frame row is report only (ruling on #387): a full play with no baseline. It prints its
 * absolute verdict and does not gate. Any other frame row with no baseline is judged on its limit.
 */
export function reportOnly(lesson, base) {
  return base === undefined && lesson.endsWith(FULL_PLAY);
}

/**
 * How many plays a frame row has (P0-41 slice 9): `method.gatePlays1x` for a row at 1x that has a
 * baseline, and `method.runs` for every other row (each row at 4x, and a report-only row).
 */
export function playsOf(key, lesson, method, baseline) {
  const gate = key === 'frameWork1x' && baseline.rows[key]?.[lesson] !== undefined;
  return gate ? method.gatePlays1x : method.runs;
}

/**
 * Rows of the report from the recorded results. `results` maps a metric to its runs: the frame
 * rows map each lesson to `{ worst: number[], p95: number[], wall?: number[] }` (`wall` is the
 * wall-clock worst frame of each run: printed, never gated; `over8` and `over16`, on a full play at
 * 1x, are the frames of each run over 8 ms and over 16 ms: printed, never gated), heap is `{ runs: number[] }`,
 * the simulation run maps each scenario to its runs, and idle maps each state to one list of
 * problems per run.
 * `budgets` is budgets.json and `baseline` frame-baseline.json (optional). Each row: `name`,
 * `value` (the median), `limit`, `unit`, `ok` (the absolute verdict: the median is within the
 * limit), `spread`, `stable`, `detail`, `pass` (the verdict that gates) and, on a ratchet row,
 * `ratchet` (see ratchet()). A report-only row (see reportOnly()) has `reportOnly` true and passes;
 * `ok` still says whether it is within the limit. `counts` is the text of `over8` and `over16`.
 */
export function judge(results, budgets, baseline = undefined) {
  const { perf, method } = budgets;
  const rows = [];
  // Ruling 2 (batch 10): the 20% relative rule (spread over the median) judges the frame rows,
  // whose verdict a noisy run can flip. Any other row is unstable only when its runs are further
  // apart than 20% of its limit: a 0.3 ms change cannot move a 50 ms verdict. The relative spread
  // is printed for every row either way. Heap is not a timed row and keeps the relative rule.
  const add = (name, runs, limit, unit, detail = '', kind = 'relative') => {
    const value = median(runs);
    const s = spread(runs);
    const apart = Math.max(...runs) - Math.min(...runs);
    rows.push({
      name,
      value,
      limit,
      unit,
      ok: value <= limit,
      spread: s,
      stable: kind === 'limit' ? apart <= method.spread * limit : s <= method.spread,
      rule: kind === 'limit' ? 'limit' : 'relative',
      frame: kind === 'relative' && name.includes('worst frame'),
      detail,
    });
  };
  // Frame rows, one per lesson measured (issue #188: the toy lesson and B1). A row listed in the
  // baseline is a ratchet (ruling 1, batch 10): it passes on the baseline and still reports its
  // absolute verdict. A full play with no baseline is report only. Any other frame row is absolute.
  const frame = (key, limit, label) => {
    for (const [lesson, r] of Object.entries(results[key] ?? {})) {
      add(
        `${label}, ${lesson}, worst frame`,
        r.worst,
        limit,
        'ms',
        `p95 ${median(r.p95).toFixed(2)} ms` +
          (r.wall ? `, wall-clock ${median(r.wall).toFixed(2)} ms` : ''),
      );
      const base = baseline?.rows?.[key]?.[lesson];
      const row = rows[rows.length - 1];
      if (base !== undefined) {
        row.ratchet = ratchet(row.value, base.baseline, baseline.tolerance, base.owner);
        row.pass = row.ratchet.ok;
      } else if (reportOnly(lesson, base)) {
        row.reportOnly = true;
        row.pass = true;
      }
      if (r.over8 && r.over16)
        row.counts = `frames over 8 ms: ${r.over8.join(', ')}; over 16 ms: ${r.over16.join(', ')}`;
    }
  };
  frame('frameWork1x', perf.frameWork1x.limit, 'frame work at 1x CPU');
  frame('frameWork4x', perf.frameWork4x.limit, 'frame work at 4x CPU throttle');
  // Compare mode (P1-24): the step commits of the two sides that fell in one frame, summed over
  // the runs. Any is a failure: the frame budget holds only with the two commits apart (#234).
  for (const [label, perRun] of Object.entries(results.compareCommit ?? {})) {
    const shared = perRun.reduce((t, n) => t + n, 0);
    rows.push({
      name: `compare commits in one frame, ${label}`,
      value: shared,
      limit: 0,
      unit: 'steps',
      ok: shared === 0,
      spread: 0,
      stable: true,
      detail: `per run: ${perRun.join(', ')}`,
    });
  }
  if (results.heap) add('JS heap after ten replays', results.heap.runs, perf.heap.limit, 'B');
  if (results.heapCompare)
    add(
      'JS heap after ten replays, B1 in compare mode',
      results.heapCompare.runs,
      perf.heap.limit,
      'B',
    );
  if (results.simRun) {
    for (const [scenario, runs] of Object.entries(results.simRun.runs)) {
      add(`simulation run, ${scenario}`, runs, perf.simRun.limit, 'ms', '', 'limit');
    }
  }
  if (results.idle) {
    for (const [state, perRun] of Object.entries(results.idle.runs)) {
      const bad = perRun.flat();
      rows.push({
        name: `idle, ${state}`,
        value: bad.length,
        limit: perf.idle.limit,
        unit: 'problems',
        ok: bad.length <= perf.idle.limit,
        spread: 0,
        stable: true,
        detail: [...new Set(bad)].join('; '),
      });
    }
  }
  for (const row of rows) row.pass ??= row.ok && row.stable;
  return rows;
}

/**
 * The ratchet verdict of one frame row (ruling 1, batch 10): `value`, the median of this run's
 * runs, passes when it is at most `tolerance` (0.2) worse than `baseline`, the stored figure of
 * frame-baseline.json. Returns `{ baseline, ceiling, change, ok, owner }`: `ceiling` is the
 * largest median that passes, `change` the median over the baseline minus 1. The spread of the
 * runs is printed but does not gate a ratchet row: the baseline already holds the runner's
 * run-to-run variance, which is why the ruling chose it (docs/budgets.md, Variance).
 */
export function ratchet(value, baseline, tolerance, owner = '') {
  if (!(baseline > 0)) throw new Error(`a ratchet needs a positive baseline, not ${baseline}`);
  if (!(tolerance >= 0))
    throw new Error(`a ratchet needs a tolerance of 0 or more, not ${tolerance}`);
  const ceiling = baseline * (1 + tolerance);
  return { baseline, ceiling, change: value / baseline - 1, ok: value <= ceiling, owner };
}

/**
 * What a change does to the ratchet against `main`'s frame-baseline.json (#201, batch 11 ruling
 * 4): one message per baseline that rose, per row new to the file (a frame row taken off its
 * absolute limit) and for a wider tolerance. A row that left the file is judged on its limit, so
 * it is not a rise. Empty when nothing rose.
 *
 * `measured` lists the lessons whose frame rows `main` measures (FRAME_LESSONS of
 * e2e/perf/support.ts on main). A row of a lesson that `main` neither measures nor lists in its
 * file was never judged on its limit, so its first baseline is not a rise (batch 12 ruling 8: the
 * A1 and A2 rows). Any other new row is.
 */
export function baselineRises(main, head, measured = []) {
  const rises = [];
  if (head.tolerance > main.tolerance)
    rises.push(`tolerance ${String(main.tolerance)} -> ${String(head.tolerance)}`);
  const known = new Set(measured);
  for (const lessons of Object.values(main.rows ?? {}))
    for (const lesson of Object.keys(lessons)) known.add(lesson);
  for (const [key, lessons] of Object.entries(head.rows ?? {})) {
    for (const [lesson, row] of Object.entries(lessons)) {
      const was = main.rows?.[key]?.[lesson];
      if (was === undefined) {
        if (known.has(lesson)) rises.push(`${key} ${lesson}: new to the ratchet`);
      } else if (row.baseline > was.baseline)
        rises.push(`${key} ${lesson}: ${String(was.baseline)} -> ${String(row.baseline)} ms`);
    }
  }
  return rises;
}

/** One line per row, as the report prints it. */
export function formatRow(r) {
  const num = (v) => (r.unit === 'B' ? String(Math.round(v)) : v.toFixed(r.unit === 'ms' ? 2 : 0));
  const state = r.ok ? 'ok  ' : 'OVER';
  const flaky = r.ratchet
    ? `  (spread ${(r.spread * 100).toFixed(0)}%${r.stable ? '' : ', over 20%: reported, the ratchet gates'})`
    : r.reportOnly
      ? `  (spread ${(r.spread * 100).toFixed(0)}%)`
      : r.stable
        ? r.spread > 0
          ? `  (spread ${(r.spread * 100).toFixed(0)}%)`
          : ''
        : r.rule === 'limit'
          ? `  UNSTABLE (runs apart by more than 20% of the limit; spread ${(r.spread * 100).toFixed(0)}%)`
          : `  UNSTABLE (spread ${(r.spread * 100).toFixed(0)}%)`;
  const extra = r.detail ? `  [${r.detail}]` : '';
  const line = `${state} ${r.name}: ${num(r.value)} ${r.unit}  limit ${num(r.limit)} ${r.unit}${flaky}${extra}`;
  const counts = r.counts ? `\n     ${r.counts} (one figure for each play)` : '';
  if (r.reportOnly) return `${line}\n     report only: no baseline and no gate${counts}`;
  if (r.ratchet === undefined) return line;
  // A ratchet row: the absolute verdict above, then the verdict that gates.
  const k = r.ratchet;
  const pct = `${k.change >= 0 ? '+' : ''}${(k.change * 100).toFixed(0)}%`;
  const absolute = r.ok ? 'within limit' : `over limit, owned by ${k.owner}`;
  return (
    `${line}\n     ratchet ${k.ok ? 'pass' : 'FAIL'}: ${num(r.value)} ${r.unit} is ${pct} on the ` +
    `baseline ${num(k.baseline)} ${r.unit} (fails above ${num(k.ceiling)} ${r.unit}); ${absolute}${counts}`
  );
}

// ---- Frame profile (P0-41 slice 3, issue #188) ----
//
// Reported, never gated. A profile run is traced with the timeline and invalidation-tracking
// categories (PROFILE_CATEGORIES), which add their own overhead, so it is a separate run from the
// gated ones and its totals are a little higher. For each frame over the limit (and always the
// worst), it splits the frame's main-thread time into script, style, layout and paint by the
// self time of the trace events, and splits style, layout and paint again by the player region
// (scene, card, timeline, bar, transport, a11y, host, page) that caused the work:
// - style: the elements whose style was resolved in that recalculation (StyleResolver::
//   ResolveStyle), by region; the recalculation's time is shared in proportion;
// - layout: the nodes whose layout was invalidated since the last layout
//   (LayoutInvalidationTracking), by region, in proportion;
// - paint: the display items invalidated since the last paint (InvalidateDisplayItemClient),
//   classified by their class names, in proportion.
// The split is an estimate (it assumes each element costs the same) and says so in the report.

/** The most frames one profile lists (the heaviest). */
export const PROFILE_FRAMES = 6;

/**
 * Trace categories of a profile run that splits frames into kinds of work. Light enough that the
 * split is fair: invalidation tracking records a stack at every DOM write and about doubles the
 * script time, so it has its own run (PROFILE_REGION_CATEGORIES).
 */
export const PROFILE_CATEGORIES = [
  'toplevel',
  'v8.execute',
  'devtools.timeline',
  'disabled-by-default-devtools.timeline',
];

/** Trace categories of a profile run that splits style, layout and paint by region. */
export const PROFILE_REGION_CATEGORIES = [
  ...PROFILE_CATEGORIES,
  'disabled-by-default-devtools.timeline.invalidationTracking',
  'disabled-by-default-blink.invalidation',
];

/** The regions of the player, outermost first, with the selector that finds each. */
export const REGIONS = [
  ['bar', '.ls-inv-bar'],
  ['scene', '.ls-scene-scroll'],
  ['card', '.ls-card-panel'],
  ['transport', '.ls-transport'],
  ['timeline', '.ls-timeline'],
  ['a11y', '.ls-live, .ls-transcript'],
];

const STYLE = new Set(['UpdateLayoutTree', 'RecalculateStyles', 'ParseAuthorStyleSheet']);
const LAYOUT = new Set(['Layout', 'UpdateLayerTree']);
const PAINT = new Set(['PrePaint', 'Paint', 'PaintImage', 'Layerize', 'Commit', 'UpdateLayer']);
const SCRIPT =
  /^(FunctionCall|RunMicrotasks|EvaluateScript|TimerFire|EventDispatch|FireAnimationFrame|FireIdleCallback|BlinkScheduler_PerformMicrotaskCheckpoint|MinorGC|MajorGC|v8\.|V8\.)/;

/** The kind of main-thread work an event's own time is. */
export function kindOf(name) {
  if (STYLE.has(name)) return 'style';
  if (LAYOUT.has(name)) return 'layout';
  if (PAINT.has(name)) return 'paint';
  if (SCRIPT.test(name)) return 'script';
  return 'other';
}

/**
 * The region of a display-item client, from the class names in its description (for example
 * `LayoutSVGRect rect class='ls-tl-band'`); paint invalidations carry no node id. A class outside
 * the player's `ls-` names is the page around it. A client with no class gives undefined: the
 * profile then gives it the region of the client before it, since the paint walk goes in tree
 * order.
 */
export function regionOfClient(text) {
  if (/LayoutView|LayoutBlockFlow HTML|LayoutFlexibleBox BODY/.test(text)) return 'page';
  const m = /class='([^']*)'/.exec(text);
  if (!m) return /SD-PLAYER/.test(text) ? 'host' : undefined;
  const cls = ` ${m[1]} `;
  if (/ ls-inv/.test(cls)) return 'bar';
  if (/ ls-(tl|timeline)/.test(cls)) return 'timeline';
  if (/ ls-(card|diff|checklist|sheet)/.test(cls)) return 'card';
  if (/ ls-(transport|scrubber|speed|key-dialog)/.test(cls)) return 'transport';
  if (/ ls-(live|transcript|sr-only)/.test(cls)) return 'a11y';
  // A bare button or glyph is used by several regions: it takes the region of the item before.
  if (/^ ls-(button|glyph)( ls-glyph-\S+)? $/.test(cls)) return undefined;
  if (/ ls-/.test(cls)) return 'scene';
  if (/ player /.test(cls)) return 'host';
  return 'page';
}

/**
 * Runs in the page, on a node (`this`), by CDP `Runtime.callFunctionOn` with `regions` = REGIONS:
 * the node's region, `host` for the player element itself, `page` outside the player. A node in a
 * shadow tree (a <use> copy of a sprite symbol) counts as the element that hosts it. A node no
 * longer in the document gives `detached:` and the class names of it and its ancestors, which
 * `regionOfDetached` reads.
 */
export function regionInPage(regions) {
  let el = this.nodeType === 1 ? this : this.parentElement;
  // An element in a shadow tree (the copy a <use> makes of a sprite symbol) counts as its host's.
  while (el && el.getRootNode() instanceof ShadowRoot) el = el.getRootNode().host;
  if (!el) return 'detached:';
  if (!el.isConnected) {
    const names = [];
    for (let a = el; a; a = a.parentElement) names.push(a.getAttribute('class') ?? '');
    return `detached:${names.join(' ')}`;
  }
  for (const [name, selector] of regions) if (el.closest(selector)) return name;
  return el.closest('sd-player') ? 'host' : 'page';
}

/**
 * The region of a node that `regionInPage` found detached, from its class names; undefined when
 * they do not tell.
 */
export function regionOfDetached(value) {
  if (!value.startsWith('detached:')) return value;
  const r = regionOfClient(`class='${value.slice('detached:'.length)}'`);
  return r === undefined || r === 'page' ? undefined : r;
}

/** Every node id a profile needs a region for. */
export function profileNodeIds(events) {
  const ids = new Set();
  for (const e of events) {
    const d = e.args?.data;
    if (!d) continue;
    if (
      e.name === 'StyleResolver::ResolveStyle' ||
      e.name === 'LayoutInvalidationTracking' ||
      e.name === 'StyleRecalcInvalidationTracking' ||
      e.name === 'StyleInvalidatorInvalidationTracking'
    ) {
      if (typeof d.nodeId === 'number') ids.add(d.nodeId);
      if (typeof d.parentNodeId === 'number') ids.add(d.parentNodeId);
    }
  }
  return [...ids];
}

const round = (v) => Math.round(v * 100) / 100;
const share = (total, counts) => {
  const n = Object.values(counts).reduce((a, b) => a + b, 0);
  const out = {};
  for (const [k, c] of Object.entries(counts)) out[k] = n === 0 ? 0 : round((total * c) / n);
  return out;
};
const bump = (o, k, by = 1) => {
  o[k] = (o[k] ?? 0) + by;
};

/**
 * Profile the frames of a trace taken with PROFILE_CATEGORIES. `regionOf(nodeId)` gives the
 * region of a node id (or undefined for a node that is gone); `limit` is the frame limit in ms.
 * Returns `{ worst, over, frames }`: `over` counts the frames over the limit (the worst frame
 * included), and `frames` lists the PROFILE_FRAMES heaviest of them in time order,
 * each with `index`, `total` and the self time by kind (`script`, `style`, `layout`, `paint`,
 * `other`), `forced` (style and layout run inside script: a read after a write), `regions` (the
 * style, layout and paint time by region), `reasons` (the style invalidations by region and
 * reason) and `counts` (elements restyled, layout invalidations and display items by region).
 * The first frame is discarded, as in frameWork.
 */
export function frameProfile(events, regionOf, limit) {
  const names = new Map();
  for (const e of events) {
    if (e.ph === 'M' && e.name === 'thread_name') names.set(`${e.pid}:${e.tid}`, e.args?.name);
  }
  const main = events
    // Display-item invalidations are global events (no thread); the page has one renderer.
    .filter(
      (e) =>
        typeof e.ts === 'number' &&
        (names.get(`${e.pid}:${e.tid}`) === 'CrRendererMain' ||
          e.name === 'InvalidateDisplayItemClient'),
    )
    .sort((a, b) => a.ts - b.ts || (b.dur ?? 0) - (a.dur ?? 0));
  const tasks = main.filter((e) => e.ph === 'X' && e.name === 'ThreadControllerImpl::RunTask');
  if (tasks.length === 0) throw new Error('the trace has no renderer main-thread task');
  const start = tasks[0].ts;
  const frameOf = (ts) => Math.floor((ts - start) / FRAME_US);

  // The region of a node: its own; for a node the page no longer has, the class names the trace
  // gives for it, else the same for its parent and so on up; else 'removed'.
  const parents = new Map();
  const nodeNames = new Map();
  for (const e of main) {
    const d = e.args?.data;
    if (!d || typeof d.nodeId !== 'number') continue;
    if (e.name === 'StyleResolver::ResolveStyle') parents.set(d.nodeId, d.parentNodeId);
    if (typeof d.nodeName === 'string') nodeNames.set(d.nodeId, d.nodeName);
  }
  const region = (id) => {
    for (let n = id, depth = 0; n !== undefined && depth < 32; n = parents.get(n), depth += 1) {
      const known = regionOf(n);
      if (known !== undefined) return known;
      const name = nodeNames.get(n);
      const byName = name === undefined ? undefined : regionOfClient(name);
      if (byName !== undefined && byName !== 'page') return byName;
    }
    return 'removed';
  };

  // Self time of every complete event, by a stack of open events; invalidations in between.
  const frames = new Map();
  const frame = (i) => {
    let f = frames.get(i);
    if (!f) {
      f = {
        index: i,
        total: 0,
        script: 0,
        style: 0,
        layout: 0,
        paint: 0,
        other: 0,
        forced: { style: 0, layout: 0 },
        regions: { style: {}, layout: {}, paint: {} },
        reasons: {},
        counts: { restyled: {}, layoutInvalidated: {}, displayItems: {} },
      };
      frames.set(i, f);
    }
    return f;
  };
  let pendingLayout = {};
  let pendingPaint = {};
  let lastClient = 'unknown';
  const stack = [];
  let task = null;
  const close = (upTo) => {
    while (stack.length > 0 && stack[stack.length - 1].end <= upTo) {
      const top = stack.pop();
      const self = Math.max(0, top.e.dur - top.child) / 1000;
      const f = frame(top.frame);
      const kind = kindOf(top.e.name);
      f[kind] += self;
      if ((kind === 'style' || kind === 'layout') && top.underScript) f.forced[kind] += self;
      if (kind === 'style') {
        for (const [k, v] of Object.entries(share(self, top.restyled ?? {})))
          bump(f.regions.style, k, v);
        if (Object.keys(top.restyled ?? {}).length === 0) bump(f.regions.style, 'none', self);
      } else if (kind === 'layout') {
        for (const [k, v] of Object.entries(share(self, top.dirty ?? {})))
          bump(f.regions.layout, k, v);
        if (Object.keys(top.dirty ?? {}).length === 0) bump(f.regions.layout, 'none', self);
      } else if (kind === 'paint' && top.e.name !== 'Commit') {
        for (const [k, v] of Object.entries(share(self, top.items ?? {})))
          bump(f.regions.paint, k, v);
        if (Object.keys(top.items ?? {}).length === 0) bump(f.regions.paint, 'none', self);
      }
      if (stack.length > 0) stack[stack.length - 1].child += top.e.dur;
      if (top.e === task) task = null;
    }
  };
  for (const e of main) {
    close(e.ts);
    if (e.ph === 'X' && typeof e.dur === 'number') {
      if (stack.length === 0 && e.name !== 'ThreadControllerImpl::RunTask') continue;
      if (stack.length === 0) task = e;
      const i = frameOf(task.ts);
      const node = {
        e,
        end: e.ts + e.dur,
        child: 0,
        frame: i,
        underScript: stack.some((s) => kindOf(s.e.name) === 'script'),
      };
      if (STYLE.has(e.name)) node.restyled = {};
      if (LAYOUT.has(e.name)) {
        node.dirty = pendingLayout;
        for (const [k, c] of Object.entries(pendingLayout))
          bump(frame(i).counts.layoutInvalidated, k, c);
        pendingLayout = {};
      }
      if (e.name === 'PrePaint' || e.name === 'Paint') {
        if (e.name === 'PrePaint') lastClient = 'unknown';
        node.items = pendingPaint;
        if (e.name === 'Paint') {
          for (const [k, c] of Object.entries(pendingPaint))
            bump(frame(i).counts.displayItems, k, c);
          pendingPaint = {};
        }
      }
      if (e.name === 'ThreadControllerImpl::RunTask' && stack.length === 0)
        frame(i).total += e.dur / 1000;
      stack.push(node);
      continue;
    }
    if (e.ph !== 'I' && e.ph !== 'i' && e.ph !== 'n') continue;
    const d = e.args?.data ?? {};
    if (e.name === 'StyleResolver::ResolveStyle') {
      const owner = [...stack].reverse().find((s) => s.restyled);
      if (owner) {
        const r = region(d.nodeId);
        bump(owner.restyled, r);
        bump(frame(owner.frame).counts.restyled, r);
      }
    } else if (e.name === 'LayoutInvalidationTracking') {
      bump(pendingLayout, region(d.nodeId));
    } else if (e.name === 'InvalidateDisplayItemClient') {
      lastClient = regionOfClient(String(e.args?.client ?? '')) ?? lastClient;
      bump(pendingPaint, lastClient);
    } else if (
      (e.name === 'StyleRecalcInvalidationTracking' ||
        e.name === 'ScheduleStyleInvalidationTracking') &&
      task
    ) {
      const why = d.changedClass
        ? `class ${String(d.changedClass)}`
        : d.changedAttribute
          ? `attribute ${String(d.changedAttribute)}`
          : `${String(d.reason ?? 'unknown')}${d.extraData ? ` ${String(d.extraData)}` : ''}`;
      const key = `${region(d.nodeId)}: ${why}`;
      bump(frame(frameOf(task.ts)).reasons, key);
    }
  }
  close(Infinity);

  const list = [...frames.values()].filter((f) => f.index > 0);
  if (list.length === 0) throw new Error('the trace is shorter than two frames');
  const tidy = (f) => {
    const o = { ...f };
    for (const k of ['total', 'script', 'style', 'layout', 'paint', 'other']) o[k] = round(f[k]);
    o.forced = { style: round(f.forced.style), layout: round(f.forced.layout) };
    for (const k of ['style', 'layout', 'paint']) {
      o.regions[k] = Object.fromEntries(
        Object.entries(f.regions[k])
          .map(([r, v]) => [r, round(v)])
          .sort((a, b) => b[1] - a[1]),
      );
    }
    o.reasons = Object.fromEntries(
      Object.entries(f.reasons)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8),
    );
    o.startMs = round((f.index * FRAME_US) / 1000);
    return o;
  };
  const worst = list.reduce((a, b) => (b.total > a.total ? b : a));
  const over = list.filter((f) => f.total > limit || f === worst);
  const shown = [...over]
    .sort((a, b) => b.total - a.total)
    .slice(0, PROFILE_FRAMES)
    .sort((a, b) => a.index - b.index);
  return { worst: tidy(worst), over: over.length, frames: shown.map(tidy) };
}

/**
 * A short text of one profiled frame, as the report prints it. `mode` 'kinds' prints the split
 * into kinds of work, in ms; 'regions' prints how style, layout and paint split by region, in
 * percent, since the invalidation tracking of that run inflates its times.
 */
export function formatProfileFrame(f, mode = 'kinds') {
  const head = `frame ${String(f.index)} (+${f.startMs.toFixed(0)} ms): ${f.total.toFixed(2)} ms`;
  if (mode === 'kinds') {
    const kinds = ['script', 'style', 'layout', 'paint', 'other']
      .map((k) => `${k} ${f[k].toFixed(2)}`)
      .join(', ');
    return `${head} = ${kinds}; forced style ${f.forced.style.toFixed(2)}, forced layout ${f.forced.layout.toFixed(2)}`;
  }
  const by = (o) => {
    const sum = Object.values(o).reduce((a, b) => a + b, 0);
    return (
      Object.entries(o)
        .filter(([, v]) => sum > 0 && v / sum >= 0.02)
        .map(([r, v]) => `${r} ${String(Math.round((100 * v) / sum))}%`)
        .join(', ') || '-'
    );
  };
  const lines = [
    `${head} (traced with invalidation tracking)`,
    `  style:  ${by(f.regions.style)}`,
    `  layout: ${by(f.regions.layout)}`,
    `  paint:  ${by(f.regions.paint)}`,
  ];
  const reasons = Object.entries(f.reasons).map(([k, n]) => `${k} x${String(n)}`);
  if (reasons.length > 0) lines.push(`  invalidations: ${reasons.join('; ')}`);
  return lines.join('\n');
}
