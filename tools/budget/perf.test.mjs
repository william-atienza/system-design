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
import { FRAME_US, frameWork, idleProblems, judge, median, spread } from './perf-lib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const budgets = JSON.parse(readFileSync(join(root, 'tools', 'budget', 'budgets.json'), 'utf8'));

test('median and spread', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(spread([10, 10, 10]), 0);
  assert.equal(spread([8, 10, 12]), 0.4);
  assert.equal(spread([0, 0, 0]), 0);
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
      frameWork1x: { worst: [7, 7.5, 7.2], p95: [1, 1, 1] },
      frameWork4x: { worst: [10, 20, 30], p95: [1, 1, 1] },
      heap: { runs: [4e6, 4e6, 4e6] },
    },
    budgets,
  );
  const by = Object.fromEntries(rows.map((r) => [r.name, r]));
  const one = by['frame work at 1x CPU, worst frame'];
  assert.equal(one.value, 7.2);
  assert.ok(one.ok && one.stable);
  const four = by['frame work at 4x CPU throttle, worst frame'];
  assert.equal(four.value, 20);
  assert.ok(!four.ok, '20 ms is over the 16 ms limit');
  assert.ok(!four.stable, 'a spread of 100% is unstable');
  assert.ok(by['JS heap after ten replays'].ok);
});

test('judge: only the frame rows use the relative 20% rule', () => {
  const rows = judge(
    {
      frameWork1x: { worst: [7, 7.5, 7.2], p95: [1, 1, 1] },
      simRun: { runs: { 'scenario-a': [0.1, 0.6, 0.3], 'scenario-b': [20, 31, 25] } },
    },
    budgets,
  );
  const by = Object.fromEntries(rows.map((r) => [r.name, r]));
  assert.ok(by['frame work at 1x CPU, worst frame'].frame);
  assert.ok(by['simulation run, scenario-a'].stable, '0.5 ms apart against a 50 ms limit');
  assert.ok(!by['simulation run, scenario-b'].stable, '11 ms apart is over 10 ms');
  assert.ok(by['simulation run, scenario-a'].spread > 0.2, 'the spread is still reported');
});

test('limits are the plan figures', () => {
  assert.equal(budgets.perf.frameWork1x.limit, 8);
  assert.equal(budgets.perf.frameWork4x.limit, 16);
  assert.equal(budgets.perf.heap.limit, 50_000_000);
  assert.equal(budgets.perf.simRun.limit, 50);
  assert.equal(budgets.scene.elements.limit, 400);
  assert.equal(budgets.scene.animating.limit, 12);
  assert.equal(budgets.method.runs, 3);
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
