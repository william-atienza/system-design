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
  // The entry imports a chunk that has no "player" in its name, and a chunk loaded dynamically.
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
      ['a/c1.js', 'a/c2.js', 'a/entry.js'],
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
    const pieces = [p.html, ...p.js, ...p.css, ...p.assets].reduce((t, f) => t + f.bytes, 0);
    assert.equal(transfer.bytes, pieces, 'fonts are not in the page transfer');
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
    const player = rows.find((r) => r.artefact.includes('player JavaScript'));
    assert.ok(player.bytes > 100_000);
    assert.equal(player.ok, false);
    assert.equal(player.limit, 60000);
    assert.equal(player.headroom, player.limit - player.bytes);
  } finally {
    rmSync(dist, { recursive: true });
  }
});

void test('the command exits 1 for a build over budget and 0 for one within it', () => {
  const dist = site();
  const wasm = mkdtempSync(join(tmpdir(), 'budget-wasm-'));
  try {
    put(wasm, 'm.wasm', noise(1000));
    const run = () =>
      execFileSync('node', [join(root, 'tools/budget/size.mjs'), dist, wasm], { stdio: 'pipe' });
    assert.match(String(run()), /headroom/);
    put(dist, 'a/big.js', noise(100_000));
    put(dist, 'a/entry.js', 'import"./big.js";');
    assert.throws(run, (e) => e.status === 1 && /OVER/.test(String(e.stdout)));
  } finally {
    rmSync(dist, { recursive: true });
    rmSync(wasm, { recursive: true });
  }
});
