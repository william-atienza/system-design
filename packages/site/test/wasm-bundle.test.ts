// The module bundle as build output (#145): its hashed name and digest, the copy into dist/, and
// the service worker's precache of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bundlePath, sri } from '../src/security/manifest.ts';
import { copyBundles, mayRerun, moduleOf, moduleRef, wasmSources } from '../src/player/wasm.ts';
import { shellOf } from '../src/sw/integration.ts';

const TOY = new TextEncoder().encode('\0asm toy');
const B = new TextEncoder().encode('\0asm module b');

function fixture(): { dir: string; dist: string; done: () => void } {
  const root = mkdtempSync(join(tmpdir(), 'wasm-'));
  const dir = join(root, 'wasm');
  const dist = join(root, 'dist');
  mkdirSync(dir);
  mkdirSync(join(dist, '_astro'), { recursive: true });
  writeFileSync(join(dir, 'toy.wasm'), TOY);
  writeFileSync(join(dir, 'module-b.wasm'), B);
  const done = (): void => {
    rmSync(root, { recursive: true, force: true });
  };
  return { dir, dist, done };
}

void test('a lesson belongs to its curriculum module', () => {
  assert.equal(moduleOf('toy'), 'toy');
  assert.equal(moduleOf('b1'), 'module-b');
  assert.equal(moduleOf('b2'), 'module-b');
  assert.equal(moduleOf('b3'), 'module-b3');
  assert.equal(moduleOf('b5'), 'module-b5');
  assert.equal(moduleOf('b7'), 'module-b');
  assert.equal(moduleOf('c1'), 'module-c');
  assert.equal(moduleOf('c2'), 'module-c');
  assert.equal(moduleOf('c3'), 'module-c3');
  assert.equal(moduleOf('c4'), 'module-c');
  assert.equal(moduleOf('d2'), 'module-d');
  assert.equal(moduleOf('d3'), 'module-d');
  assert.equal(moduleOf('d4'), 'module-d4');
  assert.equal(moduleOf('d7'), 'module-d');
  assert.equal(moduleOf('g3'), 'module-g');
  assert.equal(moduleOf('g4'), 'module-g');
  assert.equal(moduleOf('k6'), 'module-k');
  for (const bad of ['', 'nm1', 'B1', 'b', 'b0', 'z1', '../b1']) {
    assert.throws(() => moduleOf(bad), Error, bad);
  }
});

void test('the bundle name is the module and a hash of its bytes, under _astro/', () => {
  const name = bundlePath('toy', TOY);
  assert.match(name, /^_astro\/toy\.[A-Za-z0-9_-]{16}\.wasm$/);
  assert.equal(bundlePath('toy', TOY), name, 'stable');
  assert.notEqual(bundlePath('toy', B), name, 'new bytes, new name');
  assert.throws(() => bundlePath('../x', TOY));
});

void test('moduleRef: the base path, the hashed name and the SRI digest; none computed later', () => {
  const f = fixture();
  try {
    assert.deepEqual(moduleRef('toy', '/', f.dir), {
      src: `/${bundlePath('toy', TOY)}`,
      integrity: sri(TOY),
    });
    assert.equal(moduleRef('b1', '/sda/', f.dir).src, `/sda/${bundlePath('module-b', B)}`);
    assert.throws(() => moduleRef('a1', '/', f.dir), /no module-a\.wasm/);
  } finally {
    f.done();
  }
});

void test('copyBundles copies only what a page names, and fails on a name it cannot serve', () => {
  const f = fixture();
  try {
    const src = moduleRef('toy', '/', f.dir).src;
    mkdirSync(join(f.dist, 'en/lessons/toy'), { recursive: true });
    const page = `<!doctype html><div data-player-mount data-wasm-src="${src}"></div>`;
    writeFileSync(join(f.dist, 'en/lessons/toy/index.html'), page);
    writeFileSync(join(f.dist, 'index.html'), '<!doctype html><p>home</p>');
    assert.deepEqual(wasmSources(page), [src]);
    assert.deepEqual(copyBundles(f.dist, f.dir, '/'), [bundlePath('toy', TOY)]);
    assert.deepEqual(readFileSync(join(f.dist, bundlePath('toy', TOY))), Buffer.from(TOY));
    assert.equal(readdirSync(join(f.dist, '_astro')).length, 1, 'module-b is not copied');

    // The service worker precaches the bundle with the shell.
    assert.ok(shellOf(f.dist, '/').precache.includes(src));

    writeFileSync(
      join(f.dist, 'index.html'),
      '<!doctype html><div data-wasm-src="/_astro/toy.AAAAAAAAAAAAAAAA.wasm"></div>',
    );
    assert.throws(() => copyBundles(f.dist, f.dir, '/'), /no bundle/);
  } finally {
    f.done();
  }
});

void test('only the toy lesson page may re-run in WASM (batch 9 ruling 4)', () => {
  assert.equal(mayRerun('toy'), true);
  for (const id of ['b1', 'a1', 'a2']) assert.equal(mayRerun(id), false, id);
});
