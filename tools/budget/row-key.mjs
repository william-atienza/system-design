// When a frame row plays (P0-41 slice 13, docs/budgets.md, Which rows play). Each frame row has a
// key: a hash of everything that its verdict comes from. On `main` each row plays, and a row that
// passes stores its key. On a pull request, a row whose key passed on `main` does not play. The newest
// run of `main` that played the key decides. Nothing here starts a browser or a network call, except `readPasses`, which calls the `gh` it is given.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { createRequire, isBuiltin } from 'node:module';
import { dirname, join, relative, sep } from 'node:path';
import { measurePage, resolveRef } from './lib.mjs';
import { judge } from './perf-lib.mjs';

/** Raise it when the content of a key changes: each old key is then unknown, and each row plays. */
const KEY_VERSION = 2;
const KEY = /^[0-9a-f]{64}$/;
const SHA = /^[0-9a-f]{40}$/;
const RATE_KEYS = ['frameWork1x', 'frameWork4x'];
/** The artefacts of a shard of `main` that hold its passes. */
const PASS_ARTIFACT = /^frame-passes-[1-9]\d*$/;
/** How many runs of `main` a pull request reads, the newest first. */
export const RUNS_READ = 5;

const slash = (path) => path.split(sep).join('/');
const sha256 = (data) => createHash('sha256').update(data).digest('hex');
/** `[path, sha256]` of each file, sorted by path. */
const hashes = (root, files, content = (file) => readFileSync(join(root, file))) =>
  [...new Set(files)].sort().map((file) => [file, sha256(content(file))]);

/** The file that each page fetches at the start for the kill switch (src/sw/register.ts). */
const VERSION_FILE = 'version.json';
/**
 * The bytes of a file of the site, as a key counts them. `version.json` holds the build id, a hash of
 * the whole site. The page reads only `kill` there, so the build id does not count: with it, a
 * change of one page would give each row a new key.
 */
function siteBytes(dist, file) {
  const bytes = readFileSync(join(dist, file));
  if (file !== VERSION_FILE) return bytes;
  return bytes.toString('utf8').replace(/"build":"[0-9a-f]{16}"/, '"build":""');
}

/**
 * The files that a built page loads, relative to `dist`: the page, its scripts of row 2, its styles,
 * images and fonts, its WASM bundle, and version.json. The icon sprite is in the page itself. The harness
 * compares this list with the files that the browser asked for (`outsideKey`).
 */
export function pageFiles(parser, dist, page) {
  const m = measurePage(parser, dist, '/', page);
  if (!m) throw new Error(`${page} has no player`);
  const html = readFileSync(join(dist, page), 'utf8');
  const named = html.matchAll(/\bdata-(?:wasm-src|sw-version)="([^"]+)"/g);
  const fetched = [...named].map(([, src]) => {
    const file = resolveRef(dist, '/', page, src);
    if (!file) throw new Error(`${page} names ${src}, which is not in the site`);
    return file;
  });
  const listed = [m.html, ...m.js, ...m.featureJs, ...m.css, ...m.assets, ...m.fonts];
  return [...new Set([...listed.map((f) => f.file), ...fetched])].sort();
}

const HARNESS_DIRS = ['tools/budget', 'packages/site/e2e/perf'];
const HARNESS_ENTRY = [
  'packages/site/playwright.perf.config.ts',
  'packages/site/e2e/perf/frame-work.spec.ts',
];
const BASELINE = 'tools/budget/frame-baseline.json';

// An import of a file or of a package, at the start of a line. `import type` and `export type` do not
// count: they are gone when the code runs, and some name files that only a build makes.
const IMPORT = /^(?:import|export)\s+(?!type\b)(?:[^'";]*?\bfrom\s*)?['"]([^'"]+)['"]/gm;
/** An `import()` of a name that the source holds. */
const DYNAMIC = /\bimport\(\s*(['"`])([^'"`$]+)\1\s*[,)]/g;
/** An `import()` of a name that only the running code knows. */
const COMPUTED = /\bimport\(\s*(?!(['"`])[^'"`$]+\1\s*[,)])/;
const COMMENT = /^\s*(?:\/\/|\/?\*).*$/gm;

/** The name of the package of an import, such as `@scope/name` for `@scope/name/file.js`. */
const packageName = (ref) => ref.split('/', ref.startsWith('@') ? 2 : 1).join('/');

/**
 * `name version` of a package that `file` imports. Its code is not in the repository, so its version
 * stands for it. A package of this repository has no version that changes with its code, so it is an
 * error: import its file by a relative path, and the file is then a harness file.
 */
function packageVersion(root, file, name) {
  for (let dir = dirname(file); ; dir = dirname(dir)) {
    const home = join(root, dir, 'node_modules', name);
    if (existsSync(join(home, 'package.json'))) {
      if (!realpathSync(home).split(sep).includes('node_modules'))
        throw new Error(`${file} imports ${name}, a package of this repository: use its path`);
      const { version } = JSON.parse(readFileSync(join(home, 'package.json'), 'utf8'));
      return `${name} ${version}`;
    }
    if (dir === '.') throw new Error(`${file} imports ${name}, which is not installed`);
  }
}

/**
 * The harness. `files`, relative to `root`: each file of the two harness folders, the Playwright
 * configuration, and each repository file whose code the frame spec imports, also through an
 * `import()`. `packages`: the name and version of each package that this code imports. The baseline
 * file is not one of the files: the key of a row holds its own lines only (`baselineLines`).
 */
export function harness(root) {
  const files = new Set();
  const packages = new Set();
  for (const dir of HARNESS_DIRS)
    for (const e of readdirSync(join(root, dir), { recursive: true, withFileTypes: true }))
      if (e.isFile()) files.add(slash(relative(root, join(e.parentPath, e.name))));
  files.delete(BASELINE);
  const queue = [...HARNESS_ENTRY];
  const seen = new Set();
  while (queue.length > 0) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    files.add(file);
    const source = readFileSync(join(root, file), 'utf8').replace(COMMENT, '');
    // Each file of tools/budget/ is in the key, and its one computed import is the HTML parser.
    if (!file.startsWith('tools/budget/') && COMPUTED.test(source))
      throw new Error(`${file} has an import() with no fixed name, so a key cannot hold its file`);
    const refs = [
      ...[...source.matchAll(IMPORT)].map((m) => m[1]),
      ...[...source.matchAll(DYNAMIC)].map((m) => m[2]),
    ];
    for (const ref of refs) {
      if (!ref.startsWith('.')) {
        if (!isBuiltin(ref)) packages.add(packageVersion(root, file, packageName(ref)));
        continue;
      }
      const next = slash(relative(root, join(root, dirname(file), ref)));
      if (!existsSync(join(root, next)))
        throw new Error(`${file} imports ${ref}, which is missing`);
      queue.push(next);
    }
  }
  return { files: [...files].sort(), packages: [...packages].sort() };
}

/** What frame-baseline.json says of one row: its entry at each rate, and the tolerance. */
export function baselineLines(baseline, row) {
  return [baseline.tolerance, ...RATE_KEYS.map((k) => baseline.rows?.[k]?.[row] ?? null)];
}

/** The browser that plays the rows: the Playwright version and its pinned Chromium builds. */
export function browserVersion(root) {
  const site = createRequire(join(root, 'packages', 'site', 'package.json'));
  const test = createRequire(site.resolve('@playwright/test/package.json'));
  const core = dirname(
    createRequire(test.resolve('playwright/package.json')).resolve('playwright-core/package.json'),
  );
  const { version } = JSON.parse(readFileSync(join(core, 'package.json'), 'utf8'));
  const { browsers } = JSON.parse(readFileSync(join(core, 'browsers.json'), 'utf8'));
  const builds = browsers
    .filter((b) => b.name.startsWith('chromium'))
    .map((b) => `${b.name} ${b.revision} ${b.browserVersion}`);
  if (builds.length === 0) throw new Error('playwright-core names no Chromium build');
  return [`playwright ${version}`, ...builds.sort()];
}

/**
 * The key of each frame row. `rows` is a list of `[name, path, kind]` (support.ts, frameRows).
 * Returns `{ [name]: { key, files } }`, with `files` the files of the page (`pageFiles`).
 */
export function rowKeys({ root, dist, parser, rows, baseline, browser }) {
  const { files: code, packages } = harness(root);
  const harnessHashes = hashes(root, code);
  const out = {};
  for (const [name, path, kind] of rows) {
    const files = pageFiles(parser, dist, `${path.slice(1)}index.html`);
    const key = sha256(
      JSON.stringify({
        version: KEY_VERSION,
        row: [name, path, kind],
        page: hashes(dist, files, (file) => siteBytes(dist, file)),
        harness: harnessHashes,
        packages,
        baseline: baselineLines(baseline, name),
        browser,
      }),
    );
    out[name] = { key, files };
  }
  return out;
}

/** The URL paths that a page asked for and that its key does not hold. `files` is from rowKeys. */
export function outsideKey(files, asked) {
  const known = new Set(files);
  const fileOf = (path) => {
    const file = decodeURIComponent(path.slice(1));
    return file === '' || file.endsWith('/') ? `${file}index.html` : file;
  };
  return [...new Set(asked)].filter((path) => !known.has(fileOf(path))).sort();
}

/**
 * The rows of `results` (the record of the frame spec) that passed, by the rule of the gate
 * (`judge`). A row that misses a rate or a run did not pass.
 */
export function passedRows(results, budgets, baseline) {
  const names = Object.keys(results.frameWork1x ?? {});
  return names.filter((name) => {
    const complete = RATE_KEYS.every(
      (k) => results[k]?.[name]?.worst?.length === budgets.method.runs,
    );
    if (!complete) return false;
    const mine = {
      ...Object.fromEntries(RATE_KEYS.map((k) => [k, { [name]: results[k][name] }])),
      compareCommit: Object.fromEntries(
        Object.entries(results.compareCommit ?? {}).filter(([l]) => l.startsWith(`${name} at `)),
      ),
    };
    return judge(mine, budgets, baseline).every((r) => r.pass);
  });
}

/**
 * What a shard of `main` stores: the key of each row that it played, and if the row passed. A row
 * that did not pass is there too, so that it ends an older pass of the same bytes. `outside` maps a
 * row to the files that its page asked for and that its key does not hold. Such a row has no pass,
 * because its key does not tell when its page changes.
 */
export function passRecord(played, passed, keys, outside = {}) {
  return {
    schema: 2,
    played: played
      .filter((row) => keys[row] !== undefined)
      .map((row) => ({
        row,
        key: keys[row].key,
        passed: passed.includes(row) && (outside[row] ?? []).length === 0,
      })),
  };
}

/**
 * Whether a workflow run may give a verdict: a push to `main` of this repository, by ci.yml, at a
 * commit that `main` has. GitHub sets each of these facts, not the run. A run of a pull request has
 * the event `pull_request`. A run of a fork has a different head repository. A run for a different
 * branch, or for a tag with the name `main`, has a commit that is not in `main`.
 */
export function isMainRun(run, repository, commits) {
  return (
    run.event === 'push' &&
    run.head_branch === 'main' &&
    run.path === '.github/workflows/ci.yml' &&
    run.head_repository?.full_name === repository &&
    SHA.test(run.head_sha) &&
    Number.isSafeInteger(run.id) &&
    commits.has(run.head_sha)
  );
}

/**
 * The rows of `keys` whose key passed on `main`: `{ [row]: { sha, run } }`. The newest run that
 * played a row with this key decides: when it did not pass there, an older pass does not count. `api(path)` gives the
 * JSON of a GitHub API path, and `download(run, name)` the text of the one file of an artefact. The
 * commit and the run number come from GitHub, never from the artefact.
 */
export function readPasses({ keys, repository, api, download }) {
  const same = {};
  const decided = new Set();
  const repo = `repos/${repository}`;
  const commits = new Set(
    api(`${repo}/commits?sha=refs/heads/main&per_page=100`).map((c) => c.sha),
  );
  const { workflow_runs: runs } = api(
    `${repo}/actions/workflows/ci.yml/runs?branch=main&event=push&per_page=${String(RUNS_READ)}`,
  );
  for (const run of runs) {
    if (decided.size === Object.keys(keys).length) break;
    if (!isMainRun(run, repository, commits)) continue;
    const { artifacts } = api(`${repo}/actions/runs/${String(run.id)}/artifacts?per_page=100`);
    for (const a of artifacts) {
      if (!PASS_ARTIFACT.test(a.name) || a.expired) continue;
      const record = JSON.parse(download(run.id, a.name));
      // A record of slice 13 has keys of version 1, which no row has now.
      if (record.schema === 1) continue;
      if (record.schema !== 2 || !Array.isArray(record.played))
        throw new Error(`run ${String(run.id)}: ${a.name} is not a record of passes`);
      for (const { row, key, passed } of record.played) {
        if (!Object.hasOwn(keys, row) || decided.has(row)) continue;
        if (!KEY.test(key) || key !== keys[row].key) continue;
        decided.add(row);
        if (passed === true) same[row] = { sha: run.head_sha, run: run.id };
      }
    }
  }
  return same;
}

/** Whether this run may leave a row out: a pull request that changes no CI, harness or lock file. */
export function mayReuse(event, framesFlag) {
  return event === 'pull_request' && framesFlag === 'false';
}

/** The rows that play: each row that `plan.same` does not name. With no plan, each row. */
export function rowsToPlay(names, plan) {
  if (plan === undefined) return [...names];
  const known = Object.keys(plan.rows);
  if ([...names].sort().join() !== known.sort().join())
    throw new Error('the plan and the harness do not have the same frame rows');
  return names.filter((n) => !Object.hasOwn(plan.same, n));
}

/** How many rows shard `spec` (`i/n`) of `count` rows gets, at least: 0 when it has nothing to play. */
export function shardHasRows(spec, count) {
  if (spec === undefined || spec === '') return count > 0;
  const m = /^([1-9]\d*)\/([1-9]\d*)$/.exec(spec);
  if (!m) throw new Error(`a shard is i/n, not ${spec}`);
  return Number(m[1]) <= count;
}

/** The line for a row that does not play. */
export function sameLine(row, { sha, run }) {
  return `${row}: same bytes as \`main\` at \`${sha.slice(0, 7)}\`, passed in run \`${String(run)}\``;
}
