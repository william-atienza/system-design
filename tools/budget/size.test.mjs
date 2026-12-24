// Tests of the size measurement on a small built site written to a temporary directory.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomFillSync } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { loadParser, measurePage, pagesOf, report } from './lib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const budgets = JSON.parse(readFileSync(join(root, 'tools', 'budget', 'budgets.json'), 'utf8'));
const parser = await loadParser(root);

// Bytes that do not compress, so a size in the assertions is the size on disk plus a few bytes.
const noise = (n) => randomFillSync(Buffer.alloc(n));
const put = (dist, path, data) => {
  mkdirSync(dirname(join(dist, path)), { recursive: true });
  writeFileSync(join(dist, path), data);
};

function site(extraImport = '') {
  const dist = mkdtempSync(join(tmpdir(), 'budget-size-'));
  const page = (mount) =>
    `<!doctype html><html><head><link rel="stylesheet" href="/a/s.css"></head><body>` +
    `${mount ? '<div data-player-mount data-lang="en" data-lesson="{&quot;id&quot;:1}" data-trace="[]" data-sprite="IGNORED"></div>' : ''}` +
    `<script type="module" src="/a/entry.js"></script></body></html>`;
  put(dist, 'en/lessons/x/index.html', page(true));
  put(dist, 'en/index.html', page(false));
  // The entry imports a chunk that has no "player" in its name, and a feature chunk on request.
  put(dist, 'a/entry.js', `import{a}from"./c1.js";const l=()=>import("./c2.js");${extraImport}`);
  put(dist, 'a/c1.js', noise(1000));
  put(dist, 'a/c2.js', noise(2000));
  put(dist, 'a/unused.js', noise(5000));
  put(dist, 'a/s.css', '@font-face{src:url(/a/f.woff2)}.x{background:url("/a/i.png")}');
  put(dist, 'a/f.woff2', noise(3000));
  put(dist, 'a/i.png', noise(400));
  return dist;
}

const only = (dist) =>
  pagesOf(dist)
    .map((p) => measurePage(parser, dist, '/', p))
    .filter((p) => p !== null);

void test('finds the player chunks from the built page, whatever they are called', () => {
  const dist = site();
  try {
    const [p, ...rest] = only(dist);
    assert.equal(rest.length, 0, 'only the page with a player mount is measured');
    assert.equal(p.page, 'en/lessons/x/index.html');
    assert.deepEqual(
      p.js.map((f) => f.file),
      ['a/c1.js', 'a/entry.js'],
    );
    assert.deepEqual(
      p.featureJs.map((f) => f.file),
      ['a/c2.js'],
    );
    assert.deepEqual(
      p.fonts.map((f) => f.file),
      ['a/f.woff2'],
    );
    assert.deepEqual(
      p.assets.map((f) => f.file),
      ['a/i.png'],
    );
    assert.equal(p.lessonData, gzipSync(Buffer.from('{"id":1}\n[]'), { level: 9 }).length);
    const rows = report([p], [{ file: 't.wasm', bytes: 10 }], budgets);
    const transfer = rows.find((r) => r.artefact.includes('page transfer'));
    const pieces = [p.html, ...p.js, ...p.featureJs, ...p.css, ...p.assets].reduce(
      (t, f) => t + f.bytes,
      0,
    );
    assert.equal(transfer.bytes, pieces, 'row 2 is in the page transfer, fonts are not');
    assert.ok(rows.every((r) => r.ok));
  } finally {
    rmSync(dist, { recursive: true });
  }
});

void test('a chunk the player imports counts, and a size over the limit is reported over', () => {
  const dist = site('import"./big.js";');
  try {
    put(dist, 'a/big.js', noise(100_000));
    const [p] = only(dist);
    const rows = report([p], [{ file: 't.wasm', bytes: 10 }], budgets);
    const player = rows.find((r) => r.artefact.includes('row 1'));
    assert.ok(player.bytes > 100_000);
    assert.equal(player.ok, false);
    assert.equal(player.limit, 60000);
    assert.equal(player.headroom, player.limit - player.bytes);
  } finally {
    rmSync(dist, { recursive: true });
  }
});

/** The two script rows of the one lesson page of `dist`, and the page's measure. */
function scriptRows(dist) {
  const [p] = only(dist);
  const rows = report([p], [], budgets);
  const find = (name) => rows.find((r) => r.artefact.includes(name));
  return { p, first: find('row 1'), all: find('row 2') };
}
const files = (list) => list.map((f) => f.file);

void test('row 1 is 60,000 B and row 2 is 75,000 B (ADR-014)', () => {
  const dist = site();
  try {
    const { p, first, all } = scriptRows(dist);
    assert.equal(first.limit, 60000);
    assert.equal(all.limit, 75000);
    const feature = p.featureJs.reduce((t, f) => t + f.bytes, 0);
    assert.ok(feature > 2000);
    assert.equal(all.bytes, first.bytes + feature);
  } finally {
    rmSync(dist, { recursive: true });
  }
});

void test('a page over row 1 fails, although row 2 has room', () => {
  const dist = site();
  try {
    put(dist, 'a/c1.js', noise(61_000));
    const { first, all } = scriptRows(dist);
    assert.equal(first.ok, false);
    assert.equal(all.ok, true);
  } finally {
    rmSync(dist, { recursive: true });
  }
});

void test('a page over row 2 fails, although row 1 has room', () => {
  const dist = site();
  try {
    put(dist, 'a/c2.js', noise(76_000));
    const { first, all } = scriptRows(dist);
    assert.equal(first.ok, true);
    assert.equal(all.ok, false);
  } finally {
    rmSync(dist, { recursive: true });
  }
});

void test('a feature script in the first load counts in row 1', () => {
  // The page also loads the feature chunk at the start: by a script tag, by a preload tag, by a
  // static import of the entry, and by a static import two files deep.
  const tag = (html) => (dist) => {
    const path = join(dist, 'en/lessons/x/index.html');
    writeFileSync(path, readFileSync(path, 'utf8').replace('</body>', `${html}</body>`));
  };
  const ways = {
    'script tag': tag('<script type="module" src="/a/c2.js"></script>'),
    'modulepreload tag': tag('<link rel="modulepreload" href="/a/c2.js">'),
    'static import': (dist) =>
      put(dist, 'a/entry.js', 'import"./c2.js";const l=()=>import("./c2.js");'),
    'static import two files deep': (dist) => put(dist, 'a/c1.js', 'export*from"./c2.js";'),
  };
  for (const [way, load] of Object.entries(ways)) {
    const dist = site();
    try {
      put(dist, 'a/c2.js', noise(61_000));
      assert.equal(scriptRows(dist).first.ok, true, 'on request only, row 1 has room');
      load(dist);
      const { p, first, all } = scriptRows(dist);
      assert.ok(files(p.js).includes('a/c2.js'), way);
      assert.deepEqual(p.featureJs, [], way);
      assert.equal(first.ok, false, way);
      assert.equal(all.bytes, first.bytes, way);
    } finally {
      rmSync(dist, { recursive: true });
    }
  }
});

void test('row 2 follows each import() and what the feature imports, in any quotes', () => {
  const dist = site('const m=()=>import( `./f.js` );');
  try {
    put(dist, 'a/f.js', "import{a}from'./f1.js';import'./c1.js';const n=()=>import('./f2.js');");
    put(dist, 'a/f1.js', noise(100));
    put(dist, 'a/f2.js', noise(100));
    const { p } = scriptRows(dist);
    assert.deepEqual(files(p.js), ['a/c1.js', 'a/entry.js']);
    assert.deepEqual(files(p.featureJs), ['a/c2.js', 'a/f.js', 'a/f1.js', 'a/f2.js']);
  } finally {
    rmSync(dist, { recursive: true });
  }
});

void test('the command exits 1 over row 1 or row 2 and 0 within both', () => {
  const dist = site();
  const wasm = mkdtempSync(join(tmpdir(), 'budget-wasm-'));
  try {
    put(wasm, 'm.wasm', noise(1000));
    const run = () =>
      execFileSync('node', [join(root, 'tools/budget/size.mjs'), dist, wasm], { stdio: 'pipe' });
    const fails = (row) =>
      assert.throws(run, (e) => {
        const over = String(e.stdout)
          .split('\n')
          .filter((line) => line.startsWith('OVER'));
        return e.status === 1 && over.length === 1 && over[0].includes(row);
      });
    const out = String(run());
    assert.match(out, /ok .*row 1.* limit +60000 B/);
    assert.match(out, /ok .*row 2.* limit +75000 B/);
    assert.match(out, /a\/c2\.js \d+ B \(row 2 only\)/);
    put(dist, 'a/c2.js', noise(76_000));
    fails('row 2');
    put(dist, 'a/c2.js', noise(2000));
    put(dist, 'a/c1.js', noise(61_000));
    fails('row 1');
  } finally {
    rmSync(dist, { recursive: true });
    rmSync(wasm, { recursive: true });
  }
});
