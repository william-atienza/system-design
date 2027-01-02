// Tests of the row keys and of the store of passes (P0-41 slice 13). They build a small repository
// and a small site in a temporary folder. No network, no browser, no build.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadParser } from './lib.mjs';
import {
  browserVersion,
  harness,
  isMainRun,
  mayReuse,
  outsideKey,
  pageFiles,
  passRecord,
  passedRows,
  readPasses,
  rowKeys,
  rowsToPlay,
  sameLine,
  shardHasRows,
} from './row-key.mjs';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const parser = await loadParser(repo);
const budgets = JSON.parse(readFileSync(join(repo, 'tools', 'budget', 'budgets.json'), 'utf8'));

const put = (root, path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const page = (lesson, styles = '') =>
  `<link rel="stylesheet" href="/a/s.css">${styles}<script type="module" src="/a/entry.js"></script>` +
  `<div data-player-mount data-lesson='${lesson}' data-sprite="<svg/>" data-wasm-src="/a/toy.wasm"></div>` +
  '<div data-sw-url="/sw.js" data-sw-version="/version.json"></div>';
const version = (build, kill) =>
  `{"schema":1,"build":"${build.repeat(16)}","kill":${String(kill)}}\n`;

const ROWS = [
  ['one', '/en/one/', 'question'],
  ['one-full', '/en/one/', 'full'],
  ['two-full', '/en/two/', 'full'],
];

/** A small repository with a built site. `keys()` gives the key of each row as it is now. */
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'row-key-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dist = join(root, 'dist');
  put(dist, 'en/one/index.html', page('1'));
  put(dist, 'en/two/index.html', page('2', '<link rel="stylesheet" href="/a/two.css">'));
  put(dist, 'a/entry.js', 'import"./chunk.js";const l=()=>import("./feature.js");');
  put(dist, 'a/chunk.js', '1');
  put(dist, 'a/feature.js', '1');
  put(dist, 'a/s.css', '@font-face{src:url(/a/f.woff2)}');
  put(dist, 'a/two.css', 'b{}');
  put(dist, 'a/f.woff2', 'font');
  put(dist, 'a/toy.wasm', 'wasm');
  put(dist, 'build.json', '{"commit":"1"}');
  put(dist, 'version.json', version('a', false));
  put(root, 'tools/budget/perf.mjs', '1');
  put(root, 'tools/budget/fixtures/x.tsv', '1');
  put(root, 'tools/budget/frame-baseline.json', '{}');
  put(root, 'packages/site/playwright.perf.config.ts', '1');
  put(root, 'packages/site/e2e/perf/frame-work.spec.ts', "import { a } from '../support/more.ts';");
  put(
    root,
    'packages/site/e2e/support/more.ts',
    "import './deep.ts';\nimport type { T } from './built-later.ts';\n",
  );
  put(root, 'packages/site/e2e/support/deep.ts', '1');
  put(root, 'packages/site/e2e/support/other.ts', '1');
  const state = {
    root,
    dist,
    browser: ['playwright 1', 'chromium 1 1'],
    baseline: {
      tolerance: 0.2,
      rows: { frameWork1x: { one: { baseline: 4 }, 'two-full': { baseline: 9 } } },
    },
  };
  const keys = () => rowKeys({ ...state, parser, rows: ROWS });
  return { ...state, state, keys };
}
/** The rows whose key differs between `a` and `b`. */
const changed = (a, b) => Object.keys(a).filter((row) => a[row].key !== b[row].key);
const ALL = ROWS.map(([name]) => name);

test('a key: the same bytes give the same key, and each row has a key of its own', (t) => {
  const f = fixture(t);
  const keys = f.keys();
  assert.deepEqual(f.keys(), keys);
  assert.equal(new Set(Object.values(keys).map((r) => r.key)).size, ROWS.length);
  for (const { key } of Object.values(keys)) assert.match(key, /^[0-9a-f]{64}$/);
  // The commit, the build id of the site and a repository file that no row uses change no key.
  put(f.dist, 'version.json', version('b', false));
  put(f.dist, 'build.json', '{"commit":"2"}');
  put(f.root, 'packages/site/e2e/support/other.ts', '2');
  assert.deepEqual(f.keys(), keys);
});

test('a key: each file that the page loads gives a new key', (t) => {
  const f = fixture(t);
  assert.deepEqual(pageFiles(parser, f.dist, 'en/two/index.html'), [
    'a/chunk.js',
    'a/entry.js',
    'a/f.woff2',
    'a/feature.js',
    'a/s.css',
    'a/toy.wasm',
    'a/two.css',
    'en/two/index.html',
    'version.json',
  ]);
  const cases = {
    'a changed script of row 1': ['a/chunk.js', '2', ALL],
    'a changed script of row 2': ['a/feature.js', '2', ALL],
    'a changed style': ['a/two.css', 'i{}', ['two-full']],
    'a changed font': ['a/f.woff2', 'font2', ALL],
    'a changed WASM bundle': ['a/toy.wasm', 'wasm2', ALL],
    'the kill switch': ['version.json', version('a', true), ALL],
    'a changed lesson': ['en/one/index.html', page('1b'), ['one', 'one-full']],
  };
  for (const [name, [file, text, rows]] of Object.entries(cases)) {
    const before = f.keys();
    put(f.dist, file, text);
    assert.deepEqual(changed(before, f.keys()), rows, name);
  }
});

test('a key: a changed harness file and a changed browser give each row a new key', (t) => {
  const f = fixture(t);
  assert.ok(!harness(f.root).files.includes('packages/site/e2e/support/other.ts'));
  for (const file of [
    'tools/budget/perf.mjs',
    'tools/budget/fixtures/x.tsv',
    'packages/site/playwright.perf.config.ts',
    'packages/site/e2e/support/deep.ts',
    'packages/site/e2e/support/more.ts',
    'packages/site/e2e/perf/new.spec.ts',
  ]) {
    const before = f.keys();
    put(f.root, file, '2');
    assert.deepEqual(changed(before, f.keys()), ALL, file);
  }
  put(f.root, 'packages/site/e2e/support/more.ts', "export {\n  a,\n} from './gone.ts';");
  assert.throws(() => f.keys(), /imports \.\/gone\.ts, which is missing/);
  put(f.root, 'packages/site/e2e/support/more.ts', '1');
  const before = f.keys();
  f.state.browser[1] = 'chromium 2 2';
  assert.deepEqual(changed(before, f.keys()), ALL);
});

test('a key: the harness follows import() and holds the version of each package', (t) => {
  const f = fixture(t);
  const more = 'packages/site/e2e/support/more.ts';
  const pkg = (dir, version) => put(f.root, `${dir}/package.json`, JSON.stringify({ version }));
  const steps = {
    'an import()': () => put(f.root, more, "const l = () => import('./other.ts');"),
    'the file of the import()': () => put(f.root, 'packages/site/e2e/support/other.ts', '2'),
    'a package': () => {
      pkg('packages/site/node_modules/@scope/tool', '1.0.0');
      pkg('node_modules/late', '1.0.0');
      put(f.root, more, "import { a } from '@scope/tool/file.js';\nawait import('late');");
    },
    'a new version of a package': () => pkg('packages/site/node_modules/@scope/tool', '1.0.1'),
    'a new version of a package of an import()': () => pkg('node_modules/late', '1.0.1'),
  };
  for (const [name, change] of Object.entries(steps)) {
    const before = f.keys();
    change();
    assert.deepEqual(changed(before, f.keys()), ALL, name);
  }
  assert.deepEqual(harness(f.root).packages, ['@scope/tool 1.0.1', 'late 1.0.1']);
  // A built-in module, a type and a comment name nothing that runs.
  put(
    f.root,
    more,
    "import 'node:fs';\nimport type { T } from 'gone';\n// an `import()` or import(x)\n",
  );
  assert.deepEqual(harness(f.root).packages, []);
});

test('a key: an import that it cannot hold is an error', (t) => {
  const f = fixture(t);
  const more = 'packages/site/e2e/support/more.ts';
  put(f.root, more, 'await import(name);');
  assert.throws(() => f.keys(), /no fixed name/);
  put(f.root, more, 'await import(`./${name}.ts`);');
  assert.throws(() => f.keys(), /no fixed name/);
  put(f.root, more, "await import('./gone.ts');");
  assert.throws(() => f.keys(), /imports \.\/gone\.ts, which is missing/);
  put(f.root, more, "import 'gone';");
  assert.throws(() => f.keys(), /gone, which is not installed/);
  // A package of this repository is a link to its folder, and its version does not change.
  put(f.root, 'packages/own/package.json', '{"version":"0.0.0"}');
  mkdirSync(join(f.root, 'node_modules'), { recursive: true });
  symlinkSync(join(f.root, 'packages', 'own'), join(f.root, 'node_modules', 'own'));
  put(f.root, more, "import 'own';");
  assert.throws(() => f.keys(), /a package of this repository/);
});

test('a key: a changed baseline line gives that row a new key, and the tolerance each row', (t) => {
  const f = fixture(t);
  let before = f.keys();
  f.state.baseline.rows.frameWork1x.one.baseline = 3;
  assert.deepEqual(changed(before, f.keys()), ['one']);
  before = f.keys();
  f.state.baseline.rows.frameWork4x = { 'one-full': { baseline: 20 } };
  assert.deepEqual(changed(before, f.keys()), ['one-full'], 'a new line, at 4x');
  before = f.keys();
  delete f.state.baseline.rows.frameWork1x['two-full'];
  assert.deepEqual(changed(before, f.keys()), ['two-full'], 'a removed line');
  before = f.keys();
  f.state.baseline.tolerance = 0.1;
  assert.deepEqual(changed(before, f.keys()), ALL);
});

test('a key: a page with no player, or with a bundle that is not there, is an error', (t) => {
  const f = fixture(t);
  rmSync(join(f.dist, 'a/toy.wasm'));
  assert.throws(() => f.keys(), /names \/a\/toy\.wasm, which is not in the site/);
  put(f.dist, 'en/one/index.html', '<p>no player</p>');
  assert.throws(() => f.keys(), /has no player/);
});

test('this repository: the harness files and the browser of the frame rows', () => {
  const { files, packages } = harness(repo);
  for (const file of [
    'tools/budget/budgets.json',
    'tools/budget/perf-lib.mjs',
    'packages/site/e2e/perf/support.ts',
    'packages/site/e2e/support/more.ts',
    'packages/player/src/player/prefetch.ts',
    'packages/player/src/player/frames.ts',
  ])
    assert.ok(files.includes(file), file);
  assert.ok(!files.some((f) => f.includes('/generated/')), 'no file that only a build makes');
  assert.ok(!files.includes('tools/budget/frame-baseline.json'), 'a key holds its own lines only');
  assert.ok(packages.some((p) => /^@playwright\/test \d/.test(p)));
  const browser = browserVersion(repo);
  assert.match(browser[0], /^playwright \d/);
  assert.ok(browser.some((b) => /^chromium-headless-shell \d+ \d/.test(b)));
});

const runs = (...worst) => ({ worst, p95: [1, 1, 1] });
const baseline = {
  tolerance: 0.2,
  rows: {
    frameWork1x: { good: { baseline: 5 }, slow: { baseline: 5 }, cmp: { baseline: 5 } },
    frameWork4x: { good: { baseline: 15 }, slow: { baseline: 15 }, cmp: { baseline: 15 } },
  },
};

test('a row that did not pass is stored as not passed, and the other rows of its shard as passed', () => {
  const results = {
    frameWork1x: {
      good: runs(5, 5, 5),
      slow: runs(7, 7, 7), // 40% over its baseline
      cmp: runs(5, 5, 5),
      'new-full': runs(20, 20, 20), // report only: no gate
      cut: runs(5, 5), // a run is missing
      half: runs(5, 5, 5), // no figure at 4x
    },
    frameWork4x: {
      good: runs(15, 15, 15),
      slow: runs(15, 15, 15),
      cmp: runs(15, 15, 15),
      'new-full': runs(40, 40, 40),
      cut: runs(5, 5, 5),
    },
    compareCommit: { 'cmp at 1x': [0, 0, 0], 'cmp at 4x': [0, 1, 0] },
  };
  const passed = passedRows(results, budgets, baseline);
  assert.deepEqual(passed, ['good', 'new-full']);
  const keys = { good: { key: 'k1' }, 'new-full': { key: 'k2' }, slow: { key: 'k3' } };
  assert.deepEqual(passRecord(['good', 'new-full', 'slow', 'no-key'], passed, keys), {
    schema: 2,
    played: [
      { row: 'good', key: 'k1', passed: true },
      { row: 'new-full', key: 'k2', passed: true },
      { row: 'slow', key: 'k3', passed: false },
    ],
  });
  results.compareCommit['cmp at 4x'] = [0, 0, 0];
  assert.deepEqual(passedRows(results, budgets, baseline), ['good', 'cmp', 'new-full']);
  assert.deepEqual(passedRows({}, budgets, baseline), []);
});

test('a page that asks for a file that its key does not hold has no pass', () => {
  const files = ['en/one/index.html', 'a/entry.js', 'index.html'];
  assert.deepEqual(outsideKey(files, ['/en/one/', '/a/entry.js', '/']), []);
  const outside = { one: outsideKey(files, ['/en/one/', '/a/late.js', '/a/late.js']) };
  assert.deepEqual(outside.one, ['/a/late.js']);
  assert.deepEqual(passRecord(['one'], ['one'], { one: { key: 'k' } }, outside).played, [
    { row: 'one', key: 'k', passed: false },
  ]);
});

const REPO = 'owner/repo';
const sha = (c) => c.repeat(40);
const key = (c) => c.repeat(64);
const mainRun = (id, commit, more = {}) => ({
  id,
  event: 'push',
  head_branch: 'main',
  path: '.github/workflows/ci.yml',
  head_sha: commit,
  head_repository: { full_name: REPO },
  ...more,
});

/** A GitHub with the given runs, newest first: `[run, { [artefact name]: record }]`. */
function github(list, commits = [sha('a'), sha('b'), sha('c')]) {
  const asked = [];
  return {
    asked,
    repository: REPO,
    api(path) {
      asked.push(path);
      if (path.includes('/commits?')) return commits.map((c) => ({ sha: c }));
      if (path.includes('/workflows/ci.yml/runs?')) return { workflow_runs: list.map(([r]) => r) };
      const id = Number(/\/runs\/(\d+)\/artifacts/.exec(path)[1]);
      const stored = list.find(([r]) => r.id === id)[1];
      return { artifacts: Object.keys(stored).map((name) => ({ name, expired: false })) };
    },
    download: (id, name) => JSON.stringify(list.find(([r]) => r.id === id)[1][name]),
  };
}
const record = (...played) => ({
  schema: 2,
  played: played.map(([row, k, passed = true]) => ({ row, key: k, passed })),
});

test('a key that passed on main does not play; a key with no stored pass plays', () => {
  const keys = { a: { key: key('1') }, b: { key: key('2') }, c: { key: key('3') } };
  const hub = github([
    [mainRun(12, sha('b')), { 'site-preview': {}, 'frame-passes-1': record(['a', key('9')]) }],
    [
      mainRun(11, sha('a')),
      // c has a pass for different bytes, and a pass of its bytes under a different row.
      { 'frame-passes-1': record(['a', key('1')], ['c', key('9')], ['b', key('3')]) },
    ],
  ]);
  const same = readPasses({ keys, ...hub });
  assert.deepEqual(same, { a: { sha: sha('a'), run: 11 } });
  const plan = { rows: keys, same };
  assert.deepEqual(rowsToPlay(['a', 'b', 'c'], plan), ['b', 'c']);
  assert.deepEqual(rowsToPlay(['a', 'b', 'c'], undefined), ['a', 'b', 'c']);
  assert.throws(() => rowsToPlay(['a', 'b', 'c', 'd'], plan), /same frame rows/);
  assert.equal(sameLine('a', same.a), 'a: same bytes as `main` at `aaaaaaa`, passed in run `11`');
  assert.deepEqual(readPasses({ keys, ...github([]) }), {}, 'an empty store');
});

test('the newest pass is the one that is named, and no older run is read after the last key', () => {
  const keys = { a: { key: key('1') } };
  const pass = { 'frame-passes-3': record(['a', key('1')]) };
  const hub = github([
    [mainRun(12, sha('b')), pass],
    [mainRun(11, sha('a')), pass],
  ]);
  assert.deepEqual(readPasses({ keys, ...hub }), { a: { sha: sha('b'), run: 12 } });
  assert.ok(!hub.asked.some((p) => p.includes('/runs/11/')));
});

test('the newest run of main that played the bytes of a row decides its pass', () => {
  const keys = { a: { key: key('1') }, b: { key: key('2') }, c: { key: key('3') } };
  const all = record(['a', key('1')], ['b', key('2')], ['c', key('3')]);
  const hub = github([
    // a failed with the same bytes. b failed with other bytes. This run has no result for c.
    [
      mainRun(12, sha('b')),
      { 'frame-passes-1': record(['a', key('1'), false], ['b', key('9'), false]) },
    ],
    [mainRun(11, sha('a')), { 'frame-passes-1': all }],
  ]);
  const old = { sha: sha('a'), run: 11 };
  assert.deepEqual(readPasses({ keys, ...hub }), { b: old, c: old });
  // A later pass of a counts again.
  const later = [mainRun(13, sha('c')), { 'frame-passes-1': record(['a', key('1')]) }];
  const again = github([
    later,
    [mainRun(12, sha('b')), { 'frame-passes-1': record(['a', key('1'), false]) }],
  ]);
  assert.deepEqual(readPasses({ keys, ...again }), { a: { sha: sha('c'), run: 13 } });
});

test('CI stores the results of the first attempt of a push to main only', () => {
  const ci = readFileSync(join(repo, '.github', 'workflows', 'ci.yml'), 'utf8');
  const [, condition] =
    /- if: (\$\{\{.*\}\})\n\s+uses: actions\/upload-artifact\S+.*\n\s+with:\n\s+name: frame-passes-/.exec(
      ci,
    );
  for (const part of [
    "github.event_name == 'push'",
    "github.ref == 'refs/heads/main'",
    'github.run_attempt == 1',
  ])
    assert.ok(condition.includes(`&& ${part}`), part);
});

test('only a run of main gives a pass: no pull request, fork, other branch, tag or workflow', () => {
  const keys = { a: { key: key('1') } };
  const pass = { 'frame-passes-1': record(['a', key('1')]) };
  const commits = new Set([sha('a')]);
  assert.ok(isMainRun(mainRun(1, sha('a')), REPO, commits));
  const cases = {
    'a pull request, also one from a branch with the name main': { event: 'pull_request' },
    'a run that was started by hand': { event: 'workflow_dispatch' },
    'the merge queue': { event: 'merge_group' },
    'a different branch': { head_branch: 'task/x' },
    'a fork': { head_repository: { full_name: 'other/repo' } },
    'a deleted fork': { head_repository: null },
    'a different workflow': { path: '.github/workflows/other.yml' },
    'a tag with the name main, at a commit that main does not have': { head_sha: sha('f') },
  };
  for (const [name, more] of Object.entries(cases)) {
    const run = mainRun(1, sha('a'), more);
    assert.equal(isMainRun(run, REPO, commits), false, name);
    assert.deepEqual(readPasses({ keys, ...github([[run, pass]], [sha('a')]) }), {}, name);
  }
});

test('an artefact that is not a record of passes is an error, so each row plays', () => {
  const keys = { a: { key: key('1') } };
  const bad = github([[mainRun(1, sha('a')), { 'frame-passes-1': { schema: 3, played: [] } }]]);
  assert.throws(() => readPasses({ keys, ...bad }), /not a record of passes/);
  // A record of slice 13 is not an error, and it gives no pass.
  const first = { schema: 1, passed: [{ row: 'a', key: key('1') }] };
  const before = github([[mainRun(1, sha('a')), { 'frame-passes-1': first }]]);
  assert.deepEqual(readPasses({ keys, ...before }), {});
  // A different artefact name is not read, and an undefined key never matches.
  const other = github([
    [
      mainRun(1, sha('a')),
      { 'frame-passes-x': {}, 'frame-plan': {}, 'frame-passes-1': record(['a', undefined]) },
    ],
  ]);
  assert.deepEqual(readPasses({ keys, ...other }), {});
});

test('only a pull request with the frames flag false leaves a row out', () => {
  assert.equal(mayReuse('pull_request', 'false'), true);
  for (const [event, flag] of [
    ['pull_request', 'true'],
    ['pull_request', ''],
    ['pull_request', undefined],
    ['push', 'false'],
    ['merge_group', 'false'],
    [undefined, 'false'],
  ])
    assert.equal(mayReuse(event, flag), false, `${String(event)} ${String(flag)}`);
});

test('a shard with a number over the count of the rows has nothing to play', () => {
  assert.deepEqual(
    ['1/14', '3/14', '4/14', '14/14'].map((s) => shardHasRows(s, 3)),
    [true, true, false, false],
  );
  assert.equal(shardHasRows('1/14', 0), false);
  assert.equal(shardHasRows(undefined, 1), true);
  assert.throws(() => shardHasRows('x', 1));
});
