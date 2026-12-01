// Self-hosted fonts (P0-09): the Latin budget, the licence, tabular numerals and the fallback
// metric overrides that stop layout shift. The files are built by tools/fonts/subset.sh.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';

const dir = new URL('../fonts/', import.meta.url);
const css = readFileSync(new URL('../src/fonts.css', import.meta.url), 'utf8');
const tokens = readFileSync(new URL('../src/tokens.css', import.meta.url), 'utf8');

const BUDGET = 70 * 1024;
const FILES = [
  'IBMPlexMono-Regular.woff2',
  'IBMPlexSans-Regular.woff2',
  'IBMPlexSans-SemiBold.woff2',
];

/** Reads a WOFF2 UIntBase128 value; returns it and the next offset. */
function base128(bytes: Buffer, at: number): [number, number] {
  let value = 0;
  for (let i = 0; i < 5; i += 1) {
    const byte = bytes.readUInt8(at + i);
    value = value * 128 + (byte & 0x7f);
    if ((byte & 0x80) === 0) return [value, at + i + 1];
  }
  throw new Error('bad UIntBase128');
}

/** The decompressed table data of a WOFF2 file (header, table directory, then one Brotli stream). */
function sfntBytes(file: string): Buffer {
  const bytes = readFileSync(new URL(file, dir));
  assert.equal(bytes.toString('latin1', 0, 4), 'wOF2', `${file} is not WOFF2`);
  assert.equal(bytes.readUInt32BE(8), bytes.length, 'the header length must match the file');
  const compressed = bytes.readUInt32BE(20);
  let at = 48;
  for (let i = 0, n = bytes.readUInt16BE(12); i < n; i += 1) {
    const flags = bytes.readUInt8(at);
    at += 1;
    if ((flags & 0x3f) === 0x3f) at += 4;
    [, at] = base128(bytes, at);
    const tag = flags & 0x3f;
    // glyf and loca (tags 10 and 11) carry a transformed length; every other table has none.
    if (tag === 10 || tag === 11 || flags >> 6 !== 0) [, at] = base128(bytes, at);
  }
  return brotliDecompressSync(bytes.subarray(at, at + compressed));
}

void test('exactly three WOFF2 files, plus the licence', () => {
  const names = readdirSync(dir).sort();
  assert.deepEqual(names, [...FILES, 'OFL.txt'].sort());
});

void test('the three files total 70 KB or less (Latin budget)', () => {
  const total = FILES.reduce((sum, f) => sum + statSync(new URL(f, dir)).size, 0);
  assert.ok(total <= BUDGET, `${String(total)} bytes exceeds ${String(BUDGET)}`);
});

void test('the licence is the SIL Open Font License 1.1', () => {
  const text = readFileSync(new URL('OFL.txt', dir), 'utf8');
  assert.match(text, /SIL OPEN FONT LICENSE Version 1\.1/i);
  assert.match(text, /IBM Corp/);
});

void test('the subsets keep the zero feature, and no file carries the reserved name', () => {
  // Plex has no tnum feature; digit widths are checked by tools/fonts/subset.sh at build time.
  for (const file of FILES) {
    const data = sfntBytes(file);
    assert.ok(data.includes('zero'), `${file} lacks the zero feature`);
    assert.ok(!data.includes('IBM Plex'), `${file} still names itself IBM Plex`);
  }
});

void test('every @font-face with a WOFF2 file uses swap, a Latin range and a same-origin URL', () => {
  const faces = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1] ?? '');
  const hosted = faces.filter((f) => f.includes('woff2'));
  assert.equal(hosted.length, 3);
  for (const face of hosted) {
    assert.match(face, /font-display:\s*swap/);
    assert.match(face, /unicode-range:/);
    assert.match(face, /url\('\.\.\/fonts\/[A-Za-z-]+\.woff2'\)/);
  }
  assert.doesNotMatch(css, /https?:|\/\//);
  const weights = hosted.map((f) => /font-weight:\s*(\d+)/.exec(f)?.[1]);
  assert.deepEqual(weights, ['400', '600', '400']);
});

void test('every fallback face defines the four metric overrides, and the tokens use them', () => {
  const fallbacks = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)]
    .map((m) => m[1] ?? '')
    .filter((f) => f.includes('Fallback'));
  assert.equal(fallbacks.length, 3);
  for (const face of fallbacks) {
    for (const property of [
      'size-adjust',
      'ascent-override',
      'descent-override',
      'line-gap-override',
    ]) {
      assert.match(face, new RegExp(`${property}:\\s*[\\d.]+%`), property);
    }
    assert.match(face, /src:\s*local\(/);
  }
  assert.match(tokens, /'IBM Plex Sans', 'IBM Plex Sans Fallback'/);
  assert.match(tokens, /'IBM Plex Mono', 'IBM Plex Mono Fallback'/);
});
