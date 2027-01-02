#!/usr/bin/env node
// Which frame rows play in this CI run (P0-41 slice 13, docs/budgets.md, Which rows play). The job
// frame-plan runs it one time on the built site, and all frame shards use the one plan.
// Usage: node tools/budget/frame-plan.mjs            write the plan to target/frame-plan/
//        node tools/budget/frame-plan.mjs --has-rows print true or false: does PERF_SHARD play a row?
// Environment: GITHUB_EVENT_NAME, GITHUB_REPOSITORY, FRAMES (the `frames` flag of
// tools/ci/changed-paths.sh), GH_TOKEN (read only), PERF_PLAN and PERF_SHARD (for --has-rows).
// When the passes of `main` cannot be read, each row plays.
import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadParser } from './lib.mjs';
import {
  browserVersion,
  mayReuse,
  readPasses,
  rowKeys,
  rowsToPlay,
  sameLine,
  shardHasRows,
} from './row-key.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const env = process.env;

if (process.argv.includes('--has-rows')) {
  const plan = JSON.parse(readFileSync(env.PERF_PLAN, 'utf8'));
  console.log(shardHasRows(env.PERF_SHARD, rowsToPlay(Object.keys(plan.rows), plan).length));
  process.exit(0);
}

const gh = (args) => {
  const r = spawnSync('gh', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`gh ${args[0]} failed: ${r.stderr || String(r.error)}`);
  return r.stdout;
};
const api = (path) => JSON.parse(gh(['api', path]));
const download = (run, name) => {
  const dir = mkdtempSync(join(tmpdir(), 'frame-passes-'));
  try {
    gh(['run', 'download', String(run), '-R', env.GITHUB_REPOSITORY, '-n', name, '-D', dir]);
    const files = readdirSync(dir);
    if (files.length !== 1) throw new Error(`${name} of run ${String(run)} is not one file`);
    return readFileSync(join(dir, files[0]), 'utf8');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

// The list of rows is the harness's own (support.ts), so a row cannot be missing here.
const { frameRows } = await import('../../packages/site/e2e/perf/support.ts');
const rows = rowKeys({
  root,
  dist: join(root, 'packages', 'site', 'dist'),
  parser: await loadParser(root),
  rows: frameRows(),
  baseline: JSON.parse(readFileSync(join(root, 'tools', 'budget', 'frame-baseline.json'), 'utf8')),
  browser: browserVersion(root),
});

const names = Object.keys(rows);
let same = {};
let why = '';
if (!mayReuse(env.GITHUB_EVENT_NAME, env.FRAMES)) {
  why =
    env.GITHUB_EVENT_NAME === 'pull_request'
      ? 'this pull request changes CI, the harness or a lock file'
      : 'this is not a pull request';
} else {
  try {
    same = readPasses({ keys: rows, repository: env.GITHUB_REPOSITORY, api, download });
  } catch (error) {
    console.log(
      `::warning::the passes of main cannot be read, so each row plays: ${error.message}`,
    );
    why = 'the passes of `main` cannot be read';
  }
}

const out = join(root, 'target', 'frame-plan');
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'frame-plan.json'), `${JSON.stringify({ rows, same }, null, 2)}\n`);

const play = rowsToPlay(names, { rows, same });
const lines = [
  `${String(play.length)} of ${String(names.length)} frame rows play${why ? `: ${why}` : ''}.`,
  ...names.map((n) =>
    same[n] ? sameLine(n, same[n]) : `${n}: plays (key ${rows[n].key.slice(0, 12)})`,
  ),
];
console.log(lines.join('\n'));
if (env.GITHUB_STEP_SUMMARY)
  appendFileSync(
    env.GITHUB_STEP_SUMMARY,
    `### Frame rows\n\n${lines[0]}\n\n${lines
      .slice(1)
      .map((l) => `- ${l}`)
      .join('\n')}\n`,
  );
