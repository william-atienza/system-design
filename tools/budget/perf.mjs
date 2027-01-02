#!/usr/bin/env node
// Performance budgets (P0-41 slice 2, `pnpm budget:perf`, docs/budgets.md). Run
// `pnpm --filter site build` and `pnpm wasm:build` first. The frame group needs only the site. It runs the scene-complexity lint
// (scene.mjs), then the Playwright specs in packages/site/e2e/perf (frame work at 1x and 4x CPU
// throttle, idle while paused, heap after ten replays, simulation run), reads what they recorded
// in target/perf, takes the median of the runs and compares it with budgets.json.
// Usage: node tools/budget/perf.mjs [--group core|frame] [--only frame-work|idle|heap|sim-run]
//   [--skip-scene]. `--group core` (job budget-perf, required) is the scene lint, idle, heap and
//   simulation run. `--group frame` (job budget-perf-frame, required) is the two frame rows of
//   each lesson of support.ts, and the frame profile (reported, not gated). The frame rows
//   with a baseline are judged on the ratchet of frame-baseline.json. A full play with no
//   baseline is report only. All of them print their absolute verdict, which is a manual
//   release check. With neither, everything runs.
// Environment: E2E_CHROMIUM (a browser to use), PERF_DIST, PERF_PORT, PERF_SHARD=i/n (one part
// of the frame lessons: CI runs the shards side by side), PERF_PLAN (the plan of frame-plan.mjs: the
// frame rows that it names as passed on `main` do not play), PERF_PASSES (a file: the keys of the
// rows that played go there, with their results, and only the first attempt of `main` stores it), PERF_NEGATIVE=interval
// (the negative test: perf.test.mjs sets it and requires this command to fail).
import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatProfileFrame, formatRow, judge } from './perf-lib.mjs';
import { outsideKey, passRecord, passedRows, rowsToPlay, shardHasRows } from './row-key.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const budgets = JSON.parse(readFileSync(join(root, 'tools', 'budget', 'budgets.json'), 'utf8'));
// The frame rows judged on a ratchet (ruling 1, batch 10; docs/budgets.md, Ratchet).
const baseline = JSON.parse(
  readFileSync(join(root, 'tools', 'budget', 'frame-baseline.json'), 'utf8'),
);
const out = process.env.PERF_OUT ?? join(root, 'target', 'perf');
const args = process.argv.slice(2);
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : undefined;
const group = args.includes('--group') ? args[args.indexOf('--group') + 1] : undefined;
const GROUPS = { core: ['idle', 'heap', 'sim-run'], frame: ['frame-work'] };
const SPECS = ['frame-work', 'idle', 'heap', 'sim-run'];

const fail = (message) => {
  console.error(`budget:perf: ${message}`);
  process.exit(1);
};
if (only !== undefined && !SPECS.includes(only)) fail(`--only takes one of ${SPECS.join(', ')}`);
if (group !== undefined && !(group in GROUPS))
  fail(`--group takes one of ${Object.keys(GROUPS).join(', ')}`);
if (group !== undefined && only !== undefined) fail('--group and --only do not go together');
const names = only !== undefined ? [only] : group !== undefined ? GROUPS[group] : SPECS;
const dist = resolve(root, process.env.PERF_DIST ?? join('packages', 'site', 'dist'));
if (!existsSync(dist)) fail(`${dist} does not exist; run \`pnpm --filter site build\` first`);
// Only the simulation run reads target/wasm. A frame shard of CI has the built site only.
if (names.includes('sim-run') && !existsSync(join(root, 'target', 'wasm')))
  fail('no target/wasm; run `pnpm wasm:build` first');

// The plan of a CI run (P0-41 slice 13): which frame rows play.
const planFile = group === 'frame' ? (process.env.PERF_PLAN ?? '') : '';
const plan = planFile === '' ? undefined : JSON.parse(readFileSync(planFile, 'utf8'));
if (plan !== undefined) {
  const all = Object.keys(plan.rows);
  const play = rowsToPlay(all, plan).length;
  console.log(
    `budget:perf: ${String(play)} of ${String(all.length)} frame rows play. The others have the ` +
      'bytes that passed on main (job frame-plan).',
  );
  if (!shardHasRows(process.env.PERF_SHARD, play)) {
    console.log('budget:perf: this shard has no row to play');
    process.exit(0);
  }
}

let failed = false;
if (only === undefined && group !== 'frame' && !args.includes('--skip-scene')) {
  const scene = spawnSync(process.execPath, [join(root, 'tools', 'budget', 'scene.mjs')], {
    stdio: 'inherit',
  });
  if (scene.status !== 0) failed = true;
}

rmSync(out, { recursive: true, force: true });
const pw = spawnSync(
  'pnpm',
  [
    '--filter',
    '@sda/site',
    'exec',
    'playwright',
    'test',
    '-c',
    'playwright.perf.config.ts',
    ...(names.length === SPECS.length ? [] : names.map((n) => `e2e/perf/${n}.spec.ts`)),
  ],
  { cwd: root, stdio: 'inherit', env: { ...process.env, PERF_OUT: out } },
);
if (pw.status !== 0) failed = true;

// Merge what the specs recorded. A spec that died before recording leaves a gap, and a gap is a
// failure: a check that cannot run is a failure.
const results = {};
for (const name of names) {
  const file = join(out, `${name}.json`);
  if (existsSync(file)) Object.assign(results, JSON.parse(readFileSync(file, 'utf8')));
  else {
    console.error(`budget:perf: the ${name} spec recorded nothing`);
    failed = true;
  }
}

// The rows that this shard played, by key, and which of them passed. A row whose page asked for a file that its key does not hold has
// no pass: the key would not tell when that file changes.
const passFile = process.env.PERF_PASSES ?? '';
if (plan !== undefined && passFile !== '') {
  const files = join(out, 'frame-files.json');
  const asked = existsSync(files) ? JSON.parse(readFileSync(files, 'utf8')) : {};
  const passed = passedRows(results, budgets, baseline).filter((row) => asked[row] !== undefined);
  const outside = Object.fromEntries(
    passed.map((row) => [row, outsideKey(plan.rows[row].files, asked[row])]),
  );
  for (const [row, paths] of Object.entries(outside))
    if (paths.length > 0)
      console.log(`::warning::${row} stores no pass: its key does not hold ${paths.join(', ')}`);
  mkdirSync(dirname(passFile), { recursive: true });
  // The spec writes this list before its first play, so a spec that died has its rows here too.
  const list = join(out, 'frame-played.json');
  const played = existsSync(list) ? JSON.parse(readFileSync(list, 'utf8')) : [];
  const stored = passRecord(played, passed, plan.rows, outside);
  writeFileSync(passFile, `${JSON.stringify(stored, null, 2)}\n`);
}

const rows = judge(results, budgets, baseline);
console.log(
  `\nbudget:perf, median of ${String(budgets.method.runs)} runs, limits from budgets.json`,
);
for (const r of rows) console.log(formatRow(r));
for (const r of rows.filter((x) => x.frame)) {
  const rule = r.ratchet
    ? `ratchet: fails above ${r.ratchet.ceiling.toFixed(2)} ms`
    : r.reportOnly
      ? 'report only, no gate'
      : 'absolute';
  console.log(
    `     ${r.name}: worst ${r.value.toFixed(2)} ms, ${r.detail} (limit ${String(r.limit)} ms, ` +
      `${r.ok ? 'within' : 'over'} limit; ${rule})`,
  );
}
// The frame profile (issue #188): reported, never gated. Traced runs, so its totals run above the
// gated figures (frame-work.spec.ts).
const profileFile = join(out, 'frame-profile.json');
const profile = existsSync(profileFile) ? JSON.parse(readFileSync(profileFile, 'utf8')) : {};
const profileText = [];
for (const [lesson, runs] of Object.entries(profile)) {
  for (const [run, p] of Object.entries(runs)) {
    const regions = run === 'regions';
    profileText.push(
      regions
        ? `profile ${lesson}, regions at 1x: style, layout and paint of the heaviest frames by player region, in proportion to elements restyled, layout invalidations and display items invalidated (an estimate)`
        : `profile ${lesson} at ${run}: ${String(p.over)} frame(s) over the limit (or the worst), the heaviest ${String(p.frames.length)} split into self time by kind, in ms`,
    );
    for (const f of p.frames)
      profileText.push(formatProfileFrame(f, regions ? 'regions' : 'kinds'));
  }
}
if (profileText.length > 0) console.log(`\n${profileText.join('\n')}`);

const compile = existsSync(join(out, 'sim-compile.json'))
  ? JSON.parse(readFileSync(join(out, 'sim-compile.json'), 'utf8')).median
  : {};
for (const [name, ms] of Object.entries(compile)) {
  console.log(`     compile ${name}.wasm: ${ms.toFixed(1)} ms (reported, not gated)`);
}

const summary = process.env.GITHUB_STEP_SUMMARY;
if (summary) {
  const lines = [
    '| metric | median | limit | spread | absolute | ratchet (baseline, fails above) | gate | frames over 8 ms; over 16 ms, each play |',
    '|---|---:|---:|---:|---|---|---|---|',
  ];
  for (const r of rows) {
    const v = r.unit === 'ms' ? r.value.toFixed(2) : String(Math.round(r.value));
    const k = r.ratchet;
    const ratchetCell = k
      ? `${k.ok ? 'pass' : 'FAIL'} (${k.baseline.toFixed(2)}, ${k.ceiling.toFixed(2)} ${r.unit})`
      : '';
    const absolute = r.ok
      ? r.stable || k || r.reportOnly
        ? 'ok'
        : 'UNSTABLE'
      : k
        ? `over limit (${k.owner})`
        : 'OVER';
    lines.push(
      `| ${r.name} | ${v} ${r.unit} | ${r.limit} ${r.unit} | ${(r.spread * 100).toFixed(0)}% | ${absolute} | ${ratchetCell} | ${r.reportOnly ? 'none (report only)' : r.pass ? 'pass' : 'FAIL'} | ${(r.counts ?? '').replace(/frames over 8 ms: |over 16 ms: /g, '')} |`,
    );
  }
  if (profileText.length > 0) lines.push('', '```text', ...profileText, '```');
  appendFileSync(summary, `${lines.join('\n')}\n`);
}

if (rows.some((r) => !r.ok && !r.ratchet && !r.reportOnly)) {
  console.error('budget:perf: over budget; fix the code, never the limit');
  failed = true;
}
if (rows.some((r) => r.ratchet && !r.ratchet.ok)) {
  console.error(
    `budget:perf: a ratchet row is more than ${String(baseline.tolerance * 100)}% worse than its ` +
      'baseline in frame-baseline.json; fix the code, never the baseline',
  );
  failed = true;
}
if (rows.some((r) => !r.stable && !r.ratchet && !r.reportOnly)) {
  console.error(
    `budget:perf: the runs differ by more than ${String(budgets.method.spread * 100)}%: an unstable ` +
      'budget counts as a failing one. Escalate with needs:arch (docs/budgets.md, "Variance").',
  );
  failed = true;
}
process.exit(failed ? 1 : 0);
