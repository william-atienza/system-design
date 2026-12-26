// Tests of the performance budgets (P0-41 slice 2). The first group runs on made-up inputs and
// needs no build. The negative tests run the real commands on the built site (`make budget-perf`
// builds it first) and require them to fail: a `setInterval` while paused fails the idle check,
// and a tightened limit fails the scene lint.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FULL_PLAY,
  OFF_CPU_MAX_MS,
  FRAME_US,
  afterStepChange,
  baselineRises,
  formatProfileFrame,
  frameProfile,
  frameWork,
  framesOver,
  gcFrames,
  idleProblems,
  judge,
  kindOf,
  markedFrames,
  median,
  formatRow,
  playSeconds,
  playsOf,
  profileNodeIds,
  publishedLessons,
  ratchet,
  regionOfClient,
  regionOfDetached,
  reportOnly,
  shardOf,
  sharedCommits,
  spread,
} from './perf-lib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const budgets = JSON.parse(readFileSync(join(root, 'tools', 'budget', 'budgets.json'), 'utf8'));
const frameBaseline = JSON.parse(
  readFileSync(join(root, 'tools', 'budget', 'frame-baseline.json'), 'utf8'),
);

test('median and spread', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(spread([10, 10, 10]), 0);
  assert.equal(spread([8, 10, 12]), 0.4);
  assert.equal(spread([0, 0, 0]), 0);
});

test('shards: each item is in one shard only, and a shard that measures nothing is an error', () => {
  const items = Array.from({ length: 18 }, (_, k) => k);
  assert.deepEqual(shardOf(items, undefined), items);
  for (const n of [1, 5, 8, 18]) {
    const all = Array.from({ length: n }, (_, k) => shardOf(items, `${k + 1}/${n}`)).flat();
    assert.deepEqual(
      all.sort((a, b) => a - b),
      items,
    );
  }
  for (const bad of ['0/8', '9/8', '1', 'a/b', '1/0', '19/19'])
    assert.throws(() => shardOf(items, bad));
});

test('shards: balanced by play time, each item in one shard only', () => {
  // Each n-th item would give 3 and 27 in two shards, and 9, 12 and 9 in three.
  const times = [1, 9, 2, 8, 3, 7];
  const items = times.map((_, k) => k);
  const weigh = (k) => times[k];
  for (const [n, sums] of [
    [2, [15, 15]],
    [3, [10, 10, 10]],
  ]) {
    const shards = Array.from({ length: n }, (_, k) => shardOf(items, `${k + 1}/${n}`, weigh));
    assert.deepEqual(
      shards.flat().sort((a, b) => a - b),
      items,
    );
    assert.deepEqual(
      shards.map((s) => s.reduce((sum, k) => sum + times[k], 0)),
      sums,
    );
    // A shard keeps the order of the items.
    for (const s of shards)
      assert.deepEqual(
        s,
        [...s].sort((a, b) => a - b),
      );
  }
  assert.throws(() => shardOf(items, '1/3', () => 0));
});

test('play seconds: a row with no figure takes the largest figure of its kind', () => {
  const times = { rows: { a: 20, b: 90, 'c-full': 600, 'd-full': 300, 'e-compare': 140 } };
  assert.equal(playSeconds(times, 'd-full'), 300);
  assert.equal(playSeconds(times, 'new-full'), 600);
  assert.equal(playSeconds(times, 'new-compare'), 140);
  assert.equal(playSeconds(times, 'new'), 90);
  assert.throws(() => playSeconds({ rows: {} }, 'new'));
});

test('shards: each frame row of the repository is in one shard only', () => {
  const times = JSON.parse(readFileSync(join(root, 'tools', 'budget', 'frame-times.json'), 'utf8'));
  const rows = [
    ...new Set([
      ...Object.keys(times.rows),
      ...publishedLessons(join(root, 'lessons'))
        .filter((id) => id !== 'toy-request-response')
        .map((id) => `${id}${FULL_PLAY}`),
    ]),
  ];
  // The number of shards is the length of the list in ci.yml.
  const ci = readFileSync(join(root, '.github', 'workflows', 'ci.yml'), 'utf8');
  const list = /^  budget-perf-frame:$[^]*?^        shard: \[([\d, ]+)\]$/m.exec(ci);
  const shards = list[1].split(', ').map(Number);
  assert.deepEqual(
    shards,
    shards.map((_, k) => k + 1),
  );
  const n = shards.length;
  const all = shards.flatMap((i) => shardOf(rows, `${i}/${n}`, (name) => playSeconds(times, name)));
  assert.deepEqual(all.sort(), rows.sort());
});

const thread = { ph: 'M', name: 'thread_name', pid: 1, tid: 2, args: { name: 'CrRendererMain' } };
const other = { ph: 'M', name: 'thread_name', pid: 1, tid: 3, args: { name: 'Compositor' } };
const task = (ms, dur, tid = 2) => ({
  ph: 'X',
  name: 'ThreadControllerImpl::RunTask',
  pid: 1,
  tid,
  ts: 1000 + ms * 1000,
  dur: dur * 1000,
});

test('frame work sums the main thread tasks of each frame and drops the first frame', () => {
  const events = [
    thread,
    other,
    task(0, 12), // frame 0: the load frame, discarded
    task(20, 3), // frame 1
    task(22, 4), // frame 1: 7 ms in all
    task(40, 1), // frame 2
    task(41, 50, 3), // another thread: not counted
    task(95, 2), // frame 5 (frames 3 and 4 are empty)
  ];
  const { frames, worst, p95 } = frameWork(events);
  assert.deepEqual(
    frames.map((f) => Math.round(f)),
    [7, 1, 0, 0, 2],
  );
  assert.equal(worst, 7);
  assert.equal(p95, 7);
  assert.ok(FRAME_US > 16_000 && FRAME_US < 17_000);
});

// A task with a thread CPU time (`tdur`), as Chromium writes it.
const cpuTask = (ms, dur, cpu) => ({ ...task(ms, dur), tdur: cpu * 1000 });

test('frame work: time off the CPU counts up to OFF_CPU_MAX_MS, and the wall-clock stays', () => {
  assert.equal(OFF_CPU_MAX_MS, 1);
  const events = [
    thread,
    task(0, 12), // frame 0, discarded
    cpuTask(20, 9.2, 9.13), // frame 1: page work, on the CPU: counts whole
    cpuTask(40, 12.94, 4), // frame 2: 8.94 ms off the CPU: 4 + 1
    cpuTask(60, 3, 2.5), // frame 3, with the next: 1.5 ms off the CPU in two tasks: 5 + 1
    cpuTask(64, 4, 3),
    task(80, 6), // frame 4: no thread time in the trace: the wall-clock, the safe side
    cpuTask(84, 2, 2.4), // frame 5: a CPU time over the duration counts as the duration
  ];
  const r = frameWork(events);
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${String(a)} is not ${String(b)}`);
  [9.2, 5, 6.5, 6, 2].forEach((v, k) => near(r.frames[k], v));
  [9.2, 12.94, 7, 6, 2].forEach((v, k) => near(r.wall[k], v));
  near(r.worst, 9.2);
  near(r.wallWorst, 12.94);
  near(r.offCpu, 8.94);
  assert.equal(r.lost, 2);
  // The figure is never under the CPU time and never over the wall-clock time.
  r.frames.forEach((f, k) => assert.ok(f <= r.wall[k]));
});

// Traces of real runs, cut down to the renderer main thread's tasks and the step marks
// (docs/budgets.md, Time off the CPU). The header of each file says how it was made.
function fixture(name) {
  const events = [thread];
  const text = readFileSync(join(root, 'tools', 'budget', 'fixtures', name), 'utf8');
  for (const line of text.split('\n')) {
    const [kind, ts, a, b] = line.split('\t');
    if (kind === 't') {
      const e = { ...task(0, 0), ts: Number(ts), dur: Number(a) };
      if (b !== '-') e.tdur = Number(b);
      events.push(e);
    } else if (kind === 'm') events.push({ ph: 'R', name: a, pid: 1, tid: 2, ts: Number(ts) });
  }
  return events;
}
const stepOfWorst = (events, r, list) => {
  const marks = markedFrames(events, 'sda-step-');
  const at = list.indexOf(Math.max(...list));
  return afterStepChange(marks, at, 'sda-step-');
};

test('time off the CPU: on a quiet machine the figure is the wall-clock figure', () => {
  // 548282a made the commit of step 5 on side B slower (9.20 ms on the hosted runner, a ratchet
  // failure). The gate must see that work as before.
  const slow = fixture('compare-548282a-quiet.tsv');
  const a = frameWork(slow);
  assert.equal(a.worst, a.wallWorst);
  assert.equal(a.worst.toFixed(2), '6.59');
  assert.equal(a.lost, 0);
  assert.deepEqual(stepOfWorst(slow, a, a.frames), { step: 'b5', frames: 0 });
  const main = frameWork(fixture('compare-8ca321f-quiet.tsv'));
  assert.equal(main.worst, main.wallWorst);
  assert.equal(main.worst.toFixed(2), '4.07');
  // The regression is as large against main as it was in wall-clock time: 62% here.
  assert.ok(a.worst / main.worst > 1.6);
});

test('time off the CPU: a competing load moves the wall-clock figure, not the gated one', () => {
  const quiet = frameWork(fixture('compare-8ca321f-quiet.tsv'));
  const events = fixture('compare-8ca321f-load.tsv');
  const load = frameWork(events);
  // The same code. Four busy loops take the main thread off the CPU in 27 frames.
  assert.equal(load.wallWorst.toFixed(2), '10.19');
  assert.equal(load.offCpu.toFixed(2), '7.67');
  assert.equal(load.lost, 27);
  // The wall-clock worst frame is one frame after a step change, with 2.52 ms of CPU time.
  assert.deepEqual(stepOfWorst(events, load, load.wall), { step: '16', frames: 1 });
  assert.equal(load.worst.toFixed(2), '4.72');
  assert.ok(load.worst - quiet.worst < OFF_CPU_MAX_MS);
  // The old measure put this run 150% over the quiet run. The slower code of 548282a stays over.
  assert.ok(load.wallWorst / quiet.wallWorst > 2.5);
  assert.ok(frameWork(fixture('compare-548282a-quiet.tsv')).worst > load.worst + 1.5);
});

test('judge: a frame row prints the wall-clock median and gates on the work', () => {
  const baseline = { tolerance: 0.2, rows: { frameWork1x: { cmp: { baseline: 7.65 } } } };
  const row = (worst, wall) =>
    judge({ frameWork1x: { cmp: { worst, p95: [1, 1, 1], wall } } }, budgets, baseline)[0];
  // PR 351's run at 98e6c14: 10.58, 12.94 and 6.60 ms of wall-clock time on code equal to main's.
  // If the work is what main measures, the row passes and still prints 10.58 ms.
  const stolen = row([6.38, 6.5, 6.6], [10.58, 12.94, 6.6]);
  assert.equal(stolen.pass, true);
  assert.match(formatRow(stolen), /\[p95 1\.00 ms, wall-clock 10\.58 ms\]/);
  // 548282a: the work itself is 9.20 ms. It fails as it did.
  const slow = row([9.2, 9.31, 9.02], [9.2, 9.31, 9.05]);
  assert.equal(slow.pass, false);
  assert.match(formatRow(slow), /ratchet FAIL: 9\.20 ms/);
  // A record with no wall-clock figures (an older record) prints as before.
  assert.equal(row([7, 7, 7], undefined).detail, 'p95 1.00 ms');
});

test('marked frames: a mark falls in the frame of the task that holds it', () => {
  const mark = (name, ms) => ({ ph: 'R', name, pid: 1, tid: 2, ts: 1000 + ms * 1000 });
  const events = [
    thread,
    task(0, 12),
    task(20, 3),
    mark('sda-step-0', 21), // frame 1: index 0 of frames
    task(95, 2),
    mark('sda-step-1', 96), // frame 5: index 4
    mark('sda-step-2', 50), // in no task: left out
    mark('other', 21),
  ];
  assert.deepEqual(
    [...markedFrames(events, 'sda-step-')],
    [
      ['sda-step-0', 0],
      ['sda-step-1', 4],
    ],
  );
});

test('shared commits: the steps both sides of compare mode commit in one frame (P1-24)', () => {
  const mark = (name, ms) => ({ ph: 'R', name, pid: 1, tid: 2, ts: 1000 + ms * 1000 });
  const events = [
    thread,
    task(0, 12),
    task(20, 3),
    mark('sda-step-0', 21), // frame 1: index 0
    task(40, 3),
    mark('sda-step-b0', 41), // frame 2: one frame after side A
    task(95, 4),
    mark('sda-step-1', 96), // frame 5: index 4
    mark('sda-step-b1', 98), // the same task: one frame, a failure
    mark('sda-step-2', 97), // side B never marked step 2: not counted
  ];
  assert.deepEqual(sharedCommits(events, 'sda-step-', 'sda-step-b'), { steps: 2, shared: [1] });
  assert.deepEqual(sharedCommits([thread, task(0, 1)], 'sda-step-', 'sda-step-b'), {
    steps: 0,
    shared: [],
  });
});

test('judge: a compare step committed on both sides in one frame fails its row (P1-24)', () => {
  const rows = judge(
    { compareCommit: { 'b1-compare at 1x': [0, 0, 0], 'b1-compare at 4x': [0, 2, 0] } },
    budgets,
  );
  const by = Object.fromEntries(rows.map((r) => [r.name, r]));
  const one = by['compare commits in one frame, b1-compare at 1x'];
  assert.ok(one.ok && one.pass);
  const four = by['compare commits in one frame, b1-compare at 4x'];
  assert.ok(!four.ok && !four.pass, 'two steps in one frame fail the run');
  assert.equal(
    formatRow(four),
    'OVER compare commits in one frame, b1-compare at 4x: 2 steps  limit 0 steps  [per run: 0, 2, 0]',
  );
});

test('judge: the heap in compare mode is a row of its own on the heap limit (P1-24)', () => {
  const rows = judge(
    { heap: { runs: [1, 1, 1] }, heapCompare: { runs: [60e6, 60e6, 60e6] } },
    budgets,
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[1].name, 'JS heap after ten replays, B1 in compare mode');
  assert.equal(rows[1].limit, budgets.perf.heap.limit);
  assert.ok(rows[0].pass && !rows[1].pass);
});

test('gc frames: the collector tasks of each frame, by where they were posted (#234)', () => {
  const posted = (ms, dur, src_file, src_func) => ({
    ...task(ms, dur),
    args: { src_file, src_func },
  });
  const events = [
    thread,
    task(0, 12),
    posted(20, 5, 'v8/src/heap/cppgc-internal/sweeper.cc', 'IncrementalSweepTask::Post'),
    posted(26, 5, 'v8/src/heap/cppgc-internal/sweeper.cc', 'IncrementalSweepTask::Post'),
    posted(28, 2, 'cc/trees/proxy_impl.cc', 'ScheduledActionSendBeginMainFrame'),
    posted(60, 3, 'v8/src/heap/memory-reducer.cc', 'MemoryReducer::TimerTask'),
  ];
  assert.deepEqual(
    [...gcFrames(events)],
    [
      [0, 10],
      [2, 3],
    ],
  );
});

test('after a step change: the change at or before a frame, and how many frames after it', () => {
  const marks = new Map([
    ['sda-step-0', 3],
    ['sda-step-1', 20],
  ]);
  assert.equal(afterStepChange(marks, 2, 'sda-step-'), null);
  assert.deepEqual(afterStepChange(marks, 3, 'sda-step-'), { step: '0', frames: 0 });
  assert.deepEqual(afterStepChange(marks, 22, 'sda-step-'), { step: '1', frames: 2 });
});

test('frame work refuses a trace it cannot read', () => {
  assert.throws(() => frameWork([thread]), /no renderer main-thread task/);
  assert.throws(() => frameWork([thread, task(0, 1)]), /shorter than two frames/);
});

const quiet = {
  timeouts: 0,
  intervals: 0,
  frames: 0,
  fired: 0,
  framesFired: 0,
  liveIntervals: 0,
  running: 0,
};

test('the idle verdict names every kind of work', () => {
  assert.deepEqual(idleProblems(quiet), []);
  assert.equal(idleProblems({ ...quiet, intervals: 1, liveIntervals: 1, fired: 30 }).length, 3);
  assert.match(idleProblems({ ...quiet, frames: 2 })[0], /requestAnimationFrame/);
  assert.match(idleProblems({ ...quiet, running: 1 })[0], /running animation/);
});

test('judge takes the median and flags a limit or a spread over', () => {
  const rows = judge(
    {
      frameWork1x: { toy: { worst: [7, 7.5, 7.2], p95: [1, 1, 1] } },
      frameWork4x: {
        toy: { worst: [10, 20, 30], p95: [1, 1, 1] },
        b1: { worst: [15, 15.5, 16], p95: [2, 2, 2] },
      },
      heap: { runs: [4e6, 4e6, 4e6] },
    },
    budgets,
  );
  const by = Object.fromEntries(rows.map((r) => [r.name, r]));
  const one = by['frame work at 1x CPU, toy, worst frame'];
  assert.equal(one.value, 7.2);
  assert.ok(one.ok && one.stable);
  const four = by['frame work at 4x CPU throttle, toy, worst frame'];
  assert.equal(four.value, 20);
  assert.ok(!four.ok, '20 ms is over the 16 ms limit');
  assert.ok(!four.stable, 'a spread of 100% is unstable');
  const b1 = by['frame work at 4x CPU throttle, b1, worst frame'];
  assert.ok(b1.ok && b1.stable, 'each lesson has its own row');
  assert.ok(by['JS heap after ten replays'].ok);
});

test('judge: only the frame rows use the relative 20% rule', () => {
  const rows = judge(
    {
      frameWork1x: { toy: { worst: [7, 7.5, 7.2], p95: [1, 1, 1] } },
      simRun: { runs: { 'scenario-a': [0.1, 0.6, 0.3], 'scenario-b': [20, 31, 25] } },
    },
    budgets,
  );
  const by = Object.fromEntries(rows.map((r) => [r.name, r]));
  assert.ok(by['frame work at 1x CPU, toy, worst frame'].frame);
  assert.ok(by['simulation run, scenario-a'].stable, '0.5 ms apart against a 50 ms limit');
  assert.ok(!by['simulation run, scenario-b'].stable, '11 ms apart is over 10 ms');
  assert.ok(by['simulation run, scenario-a'].spread > 0.2, 'the spread is still reported');
});

test('ratchet: passes up to 20% worse than the baseline, fails above', () => {
  const at = ratchet(12, 10, 0.2, '#188');
  assert.ok(at.ok, 'exactly 20% worse passes');
  assert.ok(Math.abs(at.ceiling - 12) < 1e-9);
  assert.ok(Math.abs(at.change - 0.2) < 1e-9);
  assert.equal(at.owner, '#188');
  assert.ok(!ratchet(12.01, 10, 0.2).ok, 'more than 20% worse fails');
  assert.ok(ratchet(5, 10, 0.2).ok, 'better than the baseline passes');
  assert.ok(ratchet(5, 10, 0.2).change < 0);
  assert.throws(() => ratchet(1, 0, 0.2), /positive baseline/);
  assert.throws(() => ratchet(1, 10, -0.1), /tolerance/);
});

test('judge: a row in the baseline gates on the ratchet and keeps its absolute verdict', () => {
  const base = {
    tolerance: 0.2,
    rows: {
      frameWork1x: { b1: { baseline: 7.5, owner: 'P0-41 slice 4' } },
      frameWork4x: {
        toy: { baseline: 20, owner: '#188' },
        b1: { baseline: 30, owner: '#188' },
      },
    },
  };
  const rows = judge(
    {
      frameWork1x: {
        toy: { worst: [8.5, 8.6, 8.7], p95: [1, 1, 1] },
        b1: { worst: [8.4, 8.5, 8.6], p95: [1, 1, 1] },
      },
      frameWork4x: {
        toy: { worst: [15, 24, 35], p95: [1, 1, 1] },
        b1: { worst: [36, 37, 38], p95: [1, 1, 1] },
      },
    },
    budgets,
    base,
  );
  const by = Object.fromEntries(rows.map((r) => [r.name, r]));
  const toy1 = by['frame work at 1x CPU, toy, worst frame'];
  assert.equal(toy1.ratchet, undefined, 'the toy lesson at 1x is absolute');
  assert.ok(!toy1.ok && !toy1.pass, '8.6 ms is over the 8 ms limit and fails');
  const b11 = by['frame work at 1x CPU, b1, worst frame'];
  assert.ok(!b11.ok, 'the absolute verdict stays: 8.5 ms is over 8 ms');
  assert.ok(b11.pass, '8.5 ms is 13% worse than 7.5 ms: the ratchet passes');
  const toy4 = by['frame work at 4x CPU throttle, toy, worst frame'];
  assert.ok(!toy4.stable, 'a spread of 83% is still reported as over 20%');
  assert.ok(toy4.pass, '24 ms is exactly 20% worse than 20 ms: the spread does not gate it');
  const b14 = by['frame work at 4x CPU throttle, b1, worst frame'];
  assert.ok(!b14.pass, '37 ms is 23% worse than 30 ms: the ratchet fails');
  assert.match(formatRow(b14), /^OVER .* 37\.00 ms {2}limit 16\.00 ms/);
  assert.match(formatRow(b14), /ratchet FAIL: 37\.00 ms is \+23% on the baseline 30\.00 ms/);
  assert.match(formatRow(b14), /fails above 36\.00 ms\); over limit, owned by #188/);
  assert.match(formatRow(b11), /ratchet pass: .*over limit, owned by P0-41 slice 4/);
  assert.doesNotMatch(formatRow(toy1), /ratchet/);
});

test('judge: without a baseline every frame row is absolute', () => {
  const rows = judge({ frameWork4x: { b1: { worst: [17, 17, 17], p95: [1, 1, 1] } } }, budgets);
  assert.equal(rows[0].ratchet, undefined);
  assert.ok(!rows[0].pass);
});

/** The full plays with a first record at 1x (ruling on #387). Any other full play is report only. */
const GATED_FULL_PLAYS = [
  'a1-anatomy-of-a-payment-request-full',
  'a2-timeouts-retries-unknown-outcome-full',
  'b1-idempotency-keys-full',
  'b2-money-types-double-entry-ledger-full',
  'b3-isolation-levels-and-balances-full',
  'b7-decimals-and-rounding-in-ledgers-full',
  'c1-replication-and-rpo-full',
  'c2-consistency-for-balances-full',
  'd1-dual-writes-outbox-cdc-full',
  'd3-saga-for-transfers-full',
  'd7-data-formats-full',
  'e1-circuit-breaker-bulkhead-full',
  'e2-rate-limiting-open-banking-full',
  'g1-reconciliation-full',
];

test('full plays: each published lesson has one, and only those with no baseline are report only', () => {
  const full = publishedLessons(join(root, 'lessons'))
    .filter((id) => id !== 'toy-request-response')
    .map((id) => `${id}${FULL_PLAY}`);
  assert.ok(full.length >= 16);
  for (const l of GATED_FULL_PLAYS) assert.ok(full.includes(l), `${l} is measured`);
  // #398 changed the data of G3 and G4 after the six runs, so they have no record yet.
  for (const l of ['g3-active-passive-disaster-recovery-full', 'g4-active-active-regions-full'])
    assert.ok(full.includes(l) && !GATED_FULL_PLAYS.includes(l));
  const { frameWork1x, frameWork4x } = frameBaseline.rows;
  for (const l of full) {
    assert.equal(reportOnly(l, frameWork1x[l]), !GATED_FULL_PLAYS.includes(l), `${l} at 1x`);
    assert.equal(reportOnly(l, frameWork4x[l]), true, `${l} at 4x`);
  }
  // A row that main gates is never report only.
  for (const [key, lessons] of Object.entries(mainBaseline().rows))
    for (const l of Object.keys(lessons))
      assert.equal(reportOnly(l, frameBaseline.rows[key]?.[l]), false, `${key} ${l}`);
});

test('plays: five for each gate row at 1x, three for every other row (P0-41 slice 9)', () => {
  const plays = (key, lesson) => playsOf(key, lesson, budgets.method, frameBaseline);
  const { frameWork1x, frameWork4x } = frameBaseline.rows;
  for (const l of Object.keys(frameWork1x)) assert.equal(plays('frameWork1x', l), 5, l);
  for (const l of Object.keys(frameWork4x)) assert.equal(plays('frameWork4x', l), 3, l);
  assert.equal(plays('frameWork1x', 'new-lesson-full'), 3);
  assert.equal(plays('frameWork4x', GATED_FULL_PLAYS[0]), 3);
  // No row left the gate: each row that main gates has a baseline here, no higher than on main.
  for (const [key, lessons] of Object.entries(mainBaseline().rows))
    for (const [l, was] of Object.entries(lessons))
      assert.ok(frameBaseline.rows[key]?.[l]?.baseline <= was.baseline, `${key} ${l}`);
});

// The five plays of the toy lesson at 1x, in ms, on machines 1 to 6 of run 51880158224 (0bebf97).
const HOSTED_PLAYS = [
  [4.04, 4.05, 4.1, 3.98, 4.08],
  [4.82, 4.68, 4.74, 5.39, 4.98],
  [3.97, 4.17, 4.28, 4.14, 4.18],
  [4.13, 4.11, 4.13, 4.43, 4.19],
  [4.91, 4.87, 4.94, 4.92, 4.86],
  [4.8, 6.13, 5.08, 4.84, 4.78],
];

test('negative: 25% more work fails each gate row at 1x in six of six runs (P0-41 slice 9)', () => {
  // Five plays of six hosted runs, each divided by its median: the shape of the noise.
  for (const [lesson, { baseline }] of Object.entries(frameBaseline.rows.frameWork1x)) {
    const passes = (plays, work) => {
      const worst = plays.map((v) => (v / median(plays)) * baseline * work);
      const results = { frameWork1x: { [lesson]: { worst, p95: worst.map(() => 1) } } };
      return judge(results, budgets, frameBaseline)[0].pass;
    };
    for (const plays of HOSTED_PLAYS) {
      assert.equal(plays.length, budgets.method.gatePlays1x);
      assert.equal(passes(plays, 1), true, `${lesson} at its baseline`);
      assert.equal(passes(plays, 1.25), false, `${lesson} with 25% more work`);
    }
  }
});

test('judge: two slow plays of five pass, three fail (P0-41 slice 9)', () => {
  const lesson = 'toy-request-response';
  const pass = (worst) =>
    judge(
      { frameWork1x: { [lesson]: { worst, p95: worst.map(() => 1) } } },
      budgets,
      frameBaseline,
    )[0].pass;
  // #419: 7.12, 7.11 and 4.04 ms failed on unchanged player code.
  assert.equal(pass([7.12, 7.11, 4.04]), false);
  assert.equal(pass([7.12, 7.11, 4.04, 4.1, 4.2]), true);
  assert.equal(pass([7.12, 7.11, 4.04, 7.1, 4.2]), false);
});

test('judge: a report-only row prints its verdict and does not gate; other rows gate as before', () => {
  const runs = (...worst) => ({ worst, p95: [1, 1, 1] });
  const base = {
    tolerance: 0.2,
    rows: { frameWork1x: { 'b1-full': { baseline: 18, owner: '#1' } } },
  };
  const [b1, d2, plain, fast, slow] = judge(
    {
      frameWork1x: {
        'b1-full': { ...runs(22, 22, 22), over8: [1, 2, 1], over16: [1, 0, 1] },
        'd2-full': { ...runs(9, 20, 40), over8: [3, 4, 5], over16: [0, 1, 1] },
        d2: runs(9, 9, 9),
      },
      frameWork4x: { 'a1-full': runs(10, 15, 30), 'b1-full': runs(60, 60, 60) },
    },
    budgets,
    base,
  );
  assert.ok(!b1.pass && !b1.reportOnly, 'a full play with a baseline gates');
  assert.match(
    formatRow(b1),
    /ratchet FAIL.*\n {5}frames over 8 ms: 1, 2, 1; over 16 ms: 1, 0, 1 /,
  );
  assert.ok(d2.reportOnly && d2.pass && !d2.ok);
  assert.match(formatRow(d2), /^OVER .* 20\.00 ms.*\n {5}report only: no baseline and no gate/);
  assert.match(formatRow(d2), /frames over 8 ms: 3, 4, 5; over 16 ms: 0, 1, 1 /);
  assert.doesNotMatch(formatRow(d2), /UNSTABLE/);
  assert.ok(!plain.reportOnly && !plain.pass, 'any other row with no baseline is absolute');
  assert.ok(fast.reportOnly && fast.ok);
  assert.match(formatRow(fast), /^ok .*\n {5}report only/);
  assert.ok(slow.reportOnly && slow.pass && !slow.ok, 'the baseline at 1x does not gate 4x');
  assert.equal(framesOver([7.9, 8, 8.1, 16, 16.1], 8), 3);
  assert.equal(framesOver([7.9, 8, 8.1, 16, 16.1], 16), 1);
});

test('the stored baseline: the ruling rows, from the named runs, limits untouched', () => {
  assert.equal(frameBaseline.tolerance, 0.2);
  const rows = Object.entries(frameBaseline.rows).flatMap(([k, ls]) =>
    Object.keys(ls).map((l) => `${k} ${l}`),
  );
  // Batch 12 ruling 8 adds A1 and A2; #234 kept every row on the ratchet (docs/budgets.md).
  // P0-41 slice 6: the full plays are rows of their own, at 1x only (ruling on #387).
  const lessons = [
    'a1-anatomy-of-a-payment-request',
    'a2-timeouts-retries-unknown-outcome',
    'b1-idempotency-keys',
    'b1-idempotency-keys-compare',
    'toy-request-response',
  ];
  assert.deepEqual(
    rows.sort(),
    [
      ...['frameWork1x', 'frameWork4x'].flatMap((k) => lessons.map((l) => `${k} ${l}`)),
      ...GATED_FULL_PLAYS.map((l) => `frameWork1x ${l}`),
    ].sort(),
  );
  const a14 = frameBaseline.rows.frameWork4x['a1-anatomy-of-a-payment-request'];
  const b11 = frameBaseline.rows.frameWork1x['b1-idempotency-keys'];
  for (const ls of Object.values(frameBaseline.rows)) {
    for (const row of Object.values(ls)) {
      // A row names its own runs (a re-record) or uses the file's.
      // Six, seven for A1 at 4x (lead ruling 1 on #234), eight for B1 at 1x (lead ruling on #248).
      const runs = row.runs ?? frameBaseline.runs;
      const n = row === a14 ? 7 : row === b11 ? 8 : 6;
      assert.equal(runs.length, n, `${String(n)} hosted runs are named`);
      for (const r of runs) assert.ok(r.sha && r.run > 0 && r.job > 0);
      assert.equal(new Set(runs.map((r) => r.job)).size, n, `${String(n)} different jobs`);
      assert.equal(row.medians.length, runs.length);
      assert.ok(row.baseline === Math.max(...row.medians), 'the baseline is the highest median');
      assert.ok(row.owner.length > 0);
    }
  }
  // The full plays at 1x are a first record: attempts 1 to 6 of one run, at one head.
  for (const l of GATED_FULL_PLAYS)
    assert.deepEqual(
      frameBaseline.rows.frameWork1x[l].runs.map((r) => [r.sha, r.run, r.attempt]),
      [1, 2, 3, 4, 5, 6].map((n) => ['b8d14b2', 51627735896, n]),
    );
  // #234 re-recorded downward at 4138774, run 48922979367 attempts 2 to 7.
  assert.ok(frameBaseline.runs.every((r) => r.sha === '4138774' && r.run === 48922979367));
  // Lead ruling on #248 at 69f1080: B1 at 1x is the highest of eight hosted runs, below main's 9.13.
  assert.equal(b11.baseline, 8.83);
  assert.deepEqual(b11.runs.slice(0, 6), frameBaseline.runs);
  assert.deepEqual(
    b11.runs.slice(6).map((r) => r.job),
    [150501050414, 150508639244],
  );
  assert.equal(frameBaseline.rows.frameWork1x['toy-request-response'].baseline, 4.54);
  // Lead ruling 1 on #234: A1 at 4x is a first record from the six runs and the PR's first CI run.
  assert.equal(a14.baseline, 20.63);
  assert.deepEqual(a14.runs.slice(0, 6), frameBaseline.runs);
  assert.equal(a14.runs[6].job, 150501050414);
  assert.equal(frameBaseline.rows.frameWork1x['a1-anatomy-of-a-payment-request'].baseline, 4);
  assert.match(
    frameBaseline.rows.frameWork1x['a2-timeouts-retries-unknown-outcome'].knownFailure,
    /step 16/,
  );
  // P1-24 (#226): compare mode's first record, six hosted runs at b0d0242; batch 12 ruling 2 caps
  // the 1x baseline at B1's.
  const c1 = frameBaseline.rows.frameWork1x['b1-idempotency-keys-compare'];
  const c4 = frameBaseline.rows.frameWork4x['b1-idempotency-keys-compare'];
  assert.ok(c1.baseline <= b11.baseline, 'no higher than B1 at 1x');
  assert.equal(c1.baseline, 7.65);
  assert.equal(c4.baseline, 33.73);
  for (const row of [c1, c4])
    assert.ok(row.runs.every((r) => r.sha === 'b0d0242' && r.run === 48954217215));
  assert.equal(budgets.perf.frameWork1x.limit, 8, 'the 8 ms limit does not move');
  assert.equal(budgets.perf.frameWork4x.limit, 16, 'the 16 ms limit does not move');
});

test('baseline rises: a higher baseline, a new row or a wider tolerance; a removed row is not', () => {
  const main = {
    tolerance: 0.2,
    rows: { frameWork1x: { toy: { baseline: 7.89 }, b1: { baseline: 9.13 } } },
  };
  assert.deepEqual(baselineRises(main, main), []);
  const lower = { tolerance: 0.2, rows: { frameWork1x: { b1: { baseline: 8 } } } };
  assert.deepEqual(baselineRises(main, lower), [], 'lower, and toy left the file: no rise');
  const up = { tolerance: 0.3, rows: { frameWork1x: { b1: { baseline: 9.14 } }, x: { y: {} } } };
  assert.deepEqual(baselineRises(main, up, ['toy', 'b1', 'y']), [
    'tolerance 0.2 -> 0.3',
    'frameWork1x b1: 9.13 -> 9.14 ms',
    'x y: new to the ratchet',
  ]);
  // A lesson main never measured gets its first baseline (batch 12 ruling 8); a measured one
  // whose row left the file and comes back is a rise.
  const firsts = {
    tolerance: 0.2,
    rows: { frameWork4x: { a1: { baseline: 30 }, toy: { baseline: 1 } } },
  };
  assert.deepEqual(baselineRises(main, firsts, ['toy', 'b1']), [
    'frameWork4x toy: new to the ratchet',
  ]);
  assert.deepEqual(baselineRises(main, firsts, ['toy', 'b1', 'a1']), [
    'frameWork4x a1: new to the ratchet',
    'frameWork4x toy: new to the ratchet',
  ]);
});

/**
 * A file as it is on `main`: from `origin/main`, else fetched. CI checks out one commit with no
 * `origin/main` (ci.yml, actions/checkout at depth 1), so the test fetches main's tip, which needs
 * no credentials. A check that cannot run is a failure.
 */
function mainFile(path) {
  const git = (args) => spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  let shown = git(['show', `origin/main:${path}`]);
  if (shown.status !== 0) {
    const fetched = git(['fetch', '--quiet', '--no-tags', '--depth=1', 'origin', 'main']);
    assert.equal(fetched.status, 0, `cannot fetch main: ${fetched.stderr}`);
    shown = git(['show', `FETCH_HEAD:${path}`]);
  }
  assert.equal(shown.status, 0, `cannot read main's ${path}: ${shown.stderr}`);
  return shown.stdout;
}

function mainBaseline() {
  return JSON.parse(mainFile('tools/budget/frame-baseline.json'));
}

/** The lessons whose frame rows `main` measures: the keys of FRAME_LESSONS in its support.ts. */
function mainMeasured() {
  const source = mainFile('packages/site/e2e/perf/support.ts');
  const block = /export const FRAME_LESSONS = \{([^}]*)\}/.exec(source);
  assert.ok(block, "main's support.ts has no FRAME_LESSONS");
  const lessons = [...block[1].matchAll(/^\s*'([a-z0-9-]+)':/gm)].map((m) => m[1]);
  assert.ok(lessons.length > 0, "main's FRAME_LESSONS names no lesson");
  return lessons;
}

test('no baseline rises against main (batch 11 ruling 4)', () => {
  // Lower a baseline when the code gets faster; never raise one (docs/budgets.md, Ratchet).
  assert.deepEqual(baselineRises(mainBaseline(), frameBaseline, mainMeasured()), []);
});

test('profile: kinds of work and regions of display items', () => {
  assert.equal(kindOf('UpdateLayoutTree'), 'style');
  assert.equal(kindOf('Layout'), 'layout');
  assert.equal(kindOf('Paint'), 'paint');
  assert.equal(kindOf('FunctionCall'), 'script');
  assert.equal(kindOf('V8.GC_SCAVENGER'), 'script');
  assert.equal(kindOf('ThreadControllerImpl::RunTask'), 'other');
  assert.equal(regionOfClient("LayoutSVGRect rect class='ls-tl-band'"), 'timeline');
  assert.equal(regionOfClient("LayoutBlockFlow LI class='ls-inv'"), 'bar');
  assert.equal(regionOfClient("LayoutBlockFlow ARTICLE class='ls-card'"), 'card');
  assert.equal(regionOfClient("LayoutSVGContainer g class='ls-node ls-role--none'"), 'scene');
  assert.equal(regionOfClient("LayoutGrid OL class='step-list'"), 'page');
  assert.equal(regionOfClient('Scrolling background of LayoutView #document'), 'page');
  assert.equal(regionOfClient('LayoutText #text'), undefined);
  assert.equal(regionOfClient("LayoutBlockFlow BUTTON class='ls-button'"), undefined);
  assert.equal(regionOfDetached('card'), 'card');
  assert.equal(regionOfDetached('detached:ls-card-body ls-card ls-card-sheet'), 'card');
  assert.equal(regionOfDetached('detached: '), undefined);
});

test('profile: a frame split into kinds of work and by region', () => {
  const at = (ms) => 1000 + ms * 1000;
  const x = (name, ms, dur, args) => ({
    ph: 'X',
    name,
    pid: 1,
    tid: 2,
    ts: at(ms),
    dur: dur * 1000,
    args,
  });
  const i = (name, ms, data, extra = {}) => ({
    ph: 'I',
    name,
    pid: 1,
    tid: 2,
    ts: at(ms),
    args: { data, ...extra },
  });
  const events = [
    thread,
    x('ThreadControllerImpl::RunTask', 0, 1), // frame 0, discarded
    // Frame 1: a 12 ms task. Script 4 ms, of which a forced style of 1 ms (a read after a
    // write); then a style recalculation of 4 ms over three scene elements and one card element,
    // a layout of 2 ms after two timeline invalidations, and a paint of 2 ms over display items
    // of the page and the bar (a text item takes the region of the item before it).
    x('ThreadControllerImpl::RunTask', 20, 12),
    x('FunctionCall', 20, 4),
    i('ScheduleStyleInvalidationTracking', 20.5, { nodeId: 10, changedClass: 'ls-dim' }),
    i('LayoutInvalidationTracking', 20.6, { nodeId: 30 }),
    i('LayoutInvalidationTracking', 20.7, { nodeId: 31 }),
    x('UpdateLayoutTree', 21, 1),
    i('StyleResolver::ResolveStyle', 21.5, { nodeId: 10, parentNodeId: 1 }),
    x('UpdateLayoutTree', 24, 4),
    i('StyleResolver::ResolveStyle', 24.1, { nodeId: 10, parentNodeId: 1 }),
    i('StyleResolver::ResolveStyle', 24.2, { nodeId: 11, parentNodeId: 1 }),
    i('StyleResolver::ResolveStyle', 24.3, { nodeId: 99, parentNodeId: 12 }),
    i('StyleResolver::ResolveStyle', 24.4, { nodeId: 20, parentNodeId: 2 }),
    x('Layout', 28, 2),
    x('PrePaint', 30, 1),
    {
      ph: 'I',
      name: 'InvalidateDisplayItemClient',
      pid: 0,
      tid: 0,
      ts: at(30.2),
      args: { client: "LayoutGrid OL class='step-list'" },
    },
    {
      ph: 'I',
      name: 'InvalidateDisplayItemClient',
      pid: 0,
      tid: 0,
      ts: at(30.3),
      args: { client: "LayoutBlockFlow LI class='ls-inv'" },
    },
    {
      ph: 'I',
      name: 'InvalidateDisplayItemClient',
      pid: 0,
      tid: 0,
      ts: at(30.4),
      args: { client: 'LayoutText #text' },
    },
    x('Paint', 31, 1),
    // Frame 2: 1 ms, under the limit and not the worst.
    x('ThreadControllerImpl::RunTask', 40, 1),
  ];
  assert.deepEqual(
    profileNodeIds(events).sort((a, b) => a - b),
    [1, 2, 10, 11, 12, 20, 30, 31, 99],
  );
  const region = new Map([
    [10, 'scene'],
    [11, 'scene'],
    [12, 'scene'],
    [20, 'card'],
    [30, 'timeline'],
    [31, 'timeline'],
  ]);
  const p = frameProfile(events, (id) => region.get(id), 8);
  assert.equal(p.over, 1);
  assert.equal(p.frames.length, 1);
  const f = p.frames[0];
  assert.equal(f.index, 1);
  assert.equal(f.total, 12);
  assert.equal(f.script, 3);
  assert.equal(f.style, 5);
  assert.deepEqual(f.forced, { style: 1, layout: 0 });
  assert.equal(f.layout, 2);
  assert.equal(f.paint, 2);
  assert.equal(f.other, 0);
  // Node 99 is gone: it takes its parent's region (12, scene).
  assert.deepEqual(f.regions.style, { scene: 4, card: 1 });
  assert.deepEqual(f.regions.layout, { timeline: 2 });
  assert.deepEqual(f.counts.displayItems, { page: 1, bar: 2 });
  assert.deepEqual(f.reasons, { 'scene: class ls-dim': 1 });
  assert.match(formatProfileFrame(f), /12\.00 ms = script 3\.00, style 5\.00/);
  assert.match(formatProfileFrame(f, 'regions'), /style: {2}scene 80%, card 20%/);
  assert.match(formatProfileFrame(f, 'regions'), /paint: {2}bar 67%, page 33%/);
});

test('profile: a removed node takes the region its trace class names or an ancestor give', () => {
  const at = (ms) => 1000 + ms * 1000;
  const ev = (name, ms, extra) => ({ pid: 1, tid: 2, ts: at(ms), name, ...extra });
  const events = [
    thread,
    ev('ThreadControllerImpl::RunTask', 0, { ph: 'X', dur: 1000 }),
    ev('ThreadControllerImpl::RunTask', 20, { ph: 'X', dur: 10000 }),
    ev('StyleRecalcInvalidationTracking', 20.1, {
      ph: 'I',
      args: { data: { nodeId: 76, nodeName: "DIV class='ls-card-body'", reason: 'x' } },
    }),
    ev('UpdateLayoutTree', 21, { ph: 'X', dur: 2000 }),
    // 77 and 76 are gone from the page; 76's class names say card. 88 and 87 say nothing.
    ev('StyleResolver::ResolveStyle', 21.1, {
      ph: 'I',
      args: { data: { nodeId: 77, parentNodeId: 76 } },
    }),
    ev('StyleResolver::ResolveStyle', 21.2, {
      ph: 'I',
      args: { data: { nodeId: 88, parentNodeId: 87 } },
    }),
  ];
  const f = frameProfile(events, () => undefined, 8).frames[0];
  assert.deepEqual(f.regions.style, { card: 1, removed: 1 });
});

test('limits are the plan figures', () => {
  assert.equal(budgets.perf.frameWork1x.limit, 8);
  assert.equal(budgets.perf.frameWork4x.limit, 16);
  assert.equal(budgets.perf.heap.limit, 50_000_000);
  assert.equal(budgets.perf.simRun.limit, 50);
  assert.equal(budgets.scene.elements.limit, 400);
  assert.equal(budgets.scene.animating.limit, 12);
  assert.equal(budgets.method.runs, 3);
  assert.equal(budgets.method.gatePlays1x, 5);
  assert.equal(budgets.method.spread, 0.2);
});

const run = (script, args, env) =>
  spawnSync(process.execPath, [join(root, 'tools', 'budget', script), ...args], {
    cwd: root,
    env: { ...process.env, ...env },
    encoding: 'utf8',
  });

test('negative: a tightened scene limit fails the lint', () => {
  const ok = run('scene.mjs', [], {});
  assert.equal(ok.status, 0, ok.stderr);
  const tight = run('scene.mjs', [], { SCENE_LIMIT_ELEMENTS: '10' });
  assert.notEqual(tight.status, 0);
  assert.match(tight.stdout, /OVER/);
});

test('negative: a setInterval while paused fails the idle check', () => {
  const quietRun = run('perf.mjs', ['--only', 'idle'], {});
  assert.equal(quietRun.status, 0, quietRun.stdout + quietRun.stderr);
  const bad = run('perf.mjs', ['--only', 'idle'], { PERF_NEGATIVE: 'interval' });
  assert.notEqual(bad.status, 0, 'the check must fail');
  assert.match(bad.stdout, /OVER idle, paused mid-step/);
  assert.match(bad.stdout, /interval\(s\) still set while paused/);
  assert.match(bad.stdout, /timer callback\(s\) ran while paused/);
});
