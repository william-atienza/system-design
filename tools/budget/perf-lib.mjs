// Pure parts of the performance budgets (P0-41 slice 2, docs/budgets.md): statistics, frame work
// from a Chromium trace, the idle verdict and the report. Nothing here starts a browser, so
// `perf.test.mjs` tests it on small made-up inputs.

/** Milliseconds of one frame at 60 fps, in the trace's microseconds. */
export const FRAME_US = 1_000_000 / 60;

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
 * Main-thread work per frame, from the events of a Chromium trace taken with the `toplevel`
 * category. A frame is one 1/60 s window, counted from the first task. Its work is the sum of
 * the durations of the renderer main thread's tasks that start in it, in ms, so a task that runs
 * long counts whole in the frame where it starts (the safe side). Windows with no task are
 * frames with no work and stay in the list, so the 95th percentile is over all frames. The first
 * frame, which holds the load of the first step, is discarded (the spec: "after discarding the
 * first load frame").
 *
 * Returns `{ frames, worst, p95 }` in ms. `frames` is the list after the discard.
 */
export function frameWork(events) {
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
  const start = Math.min(...tasks.map((t) => t.ts));
  const end = Math.max(...tasks.map((t) => t.ts));
  const count = Math.floor((end - start) / FRAME_US) + 1;
  const work = new Array(count).fill(0);
  for (const t of tasks) work[Math.floor((t.ts - start) / FRAME_US)] += t.dur / 1000;
  const frames = work.slice(1);
  if (frames.length === 0) throw new Error('the trace is shorter than two frames');
  return { frames, worst: Math.max(...frames), p95: percentile(frames, 0.95) };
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

/**
 * Rows of the report from the recorded results. `results` maps a metric to
 * `{ unit, runs: number[] }` (or `{ problems: string[][] }` for idle, one list per run).
 * `budgets` is budgets.json. Each row: `name`, `value` (the median), `limit`, `unit`, `ok`,
 * `spread`, `stable`, `detail`.
 */
export function judge(results, budgets) {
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
  const frame = (key, limit, label) => {
    const r = results[key];
    if (r) {
      add(`${label}, worst frame`, r.worst, limit, 'ms', `p95 ${median(r.p95).toFixed(2)} ms`);
    }
  };
  frame('frameWork1x', perf.frameWork1x.limit, 'frame work at 1x CPU');
  frame('frameWork4x', perf.frameWork4x.limit, 'frame work at 4x CPU throttle');
  if (results.heap) add('JS heap after ten replays', results.heap.runs, perf.heap.limit, 'B');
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
  return rows;
}

/** One line per row, as the report prints it. */
export function formatRow(r) {
  const num = (v) => (r.unit === 'B' ? String(Math.round(v)) : v.toFixed(r.unit === 'ms' ? 2 : 0));
  const state = r.ok ? 'ok  ' : 'OVER';
  const flaky = r.stable
    ? r.spread > 0
      ? `  (spread ${(r.spread * 100).toFixed(0)}%)`
      : ''
    : r.rule === 'limit'
      ? `  UNSTABLE (runs apart by more than 20% of the limit; spread ${(r.spread * 100).toFixed(0)}%)`
      : `  UNSTABLE (spread ${(r.spread * 100).toFixed(0)}%)`;
  const extra = r.detail ? `  [${r.detail}]` : '';
  return `${state} ${r.name}: ${num(r.value)} ${r.unit}  limit ${num(r.limit)} ${r.unit}${flaky}${extra}`;
}
