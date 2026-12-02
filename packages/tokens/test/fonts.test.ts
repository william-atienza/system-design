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
const FILES = ['SDAMono-Regular.woff2', 'SDASans-Regular.woff2', 'SDASans-SemiBold.woff2'];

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

// WOFF2 known-table tags, by index (the first 29 cover every table these fonts hold).
const KNOWN = [
  'cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca',
  'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea',
  'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB',
]; // prettier-ignore

/** The decompressed tables of a WOFF2 file by tag (header, table directory, one Brotli stream). */
function tables(file: string): Map<string, Buffer> {
  const bytes = readFileSync(new URL(file, dir));
  assert.equal(bytes.toString('latin1', 0, 4), 'wOF2', `${file} is not WOFF2`);
  assert.equal(bytes.readUInt32BE(8), bytes.length, 'the header length must match the file');
  const compressed = bytes.readUInt32BE(20);
  let at = 48;
  const sizes: [string, number][] = [];
  for (let i = 0, n = bytes.readUInt16BE(12); i < n; i += 1) {
    const flags = bytes.readUInt8(at);
    at += 1;
    let tag = KNOWN[flags & 0x3f] ?? `#${String(flags & 0x3f)}`;
    if ((flags & 0x3f) === 0x3f) {
      tag = bytes.toString('latin1', at, at + 4);
      at += 4;
    }
    let length: number;
    [length, at] = base128(bytes, at);
    const version = flags >> 6;
    // glyf and loca are transformed at version 0; every other table at any other version.
    const transformed = tag === 'glyf' || tag === 'loca' ? version === 0 : version !== 0;
    if (transformed) [length, at] = base128(bytes, at);
    sizes.push([tag, length]);
  }
  const data = brotliDecompressSync(bytes.subarray(at, at + compressed));
  const out = new Map<string, Buffer>();
  let offset = 0;
  for (const [tag, length] of sizes) {
    out.set(tag, data.subarray(offset, offset + length));
    offset += length;
  }
  return out;
}

/** The text of every name record, by name ID. Platform 3 is UTF-16BE; the others are Latin-1. */
function nameRecords(name: Buffer): Map<number, string[]> {
  const out = new Map<number, string[]>();
  const count = name.readUInt16BE(2);
  const strings = name.readUInt16BE(4);
  for (let i = 0; i < count; i += 1) {
    const r = 6 + i * 12;
    const platform = name.readUInt16BE(r);
    const id = name.readUInt16BE(r + 6);
    const length = name.readUInt16BE(r + 8);
    const start = strings + name.readUInt16BE(r + 10);
    const raw = name.subarray(start, start + length);
    const text =
      platform === 3 ? Buffer.from(raw).swap16().toString('utf16le') : raw.toString('latin1');
    out.set(id, [...(out.get(id) ?? []), text]);
  }
  return out;
}

/** Problems with the family, full, PostScript and typographic names (IDs 1, 4, 6, 16). */
export function reservedNameProblems(name: Buffer): string[] {
  const records = nameRecords(name);
  const problems: string[] = [];
  for (const id of [1, 4, 6, 16]) {
    for (const text of records.get(id) ?? []) {
      if (/plex/i.test(text)) problems.push(`name ID ${String(id)} holds "${text}"`);
    }
  }
  return problems;
}

/** A minimal name table (format 0) with one Windows record per entry, for the negative test. */
function nameTable(entries: [number, string][]): Buffer {
  const strings = entries.map(([, text]) => Buffer.from(text, 'utf16le').swap16());
  const head = Buffer.alloc(6 + entries.length * 12);
  head.writeUInt16BE(entries.length, 2);
  head.writeUInt16BE(head.length, 4);
  let offset = 0;
  entries.forEach(([id], i) => {
    const r = 6 + i * 12;
    head.writeUInt16BE(3, r);
    head.writeUInt16BE(1, r + 2);
    head.writeUInt16BE(0x409, r + 4);
    head.writeUInt16BE(id, r + 6);
    head.writeUInt16BE(strings[i]?.length ?? 0, r + 8);
    head.writeUInt16BE(offset, r + 10);
    offset += strings[i]?.length ?? 0;
  });
  return Buffer.concat([head, ...strings]);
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

void test('the subsets keep the zero feature', () => {
  // Plex has no tnum feature; digit widths are checked by tools/fonts/subset.sh at build time.
  for (const file of FILES) {
    const t = tables(file);
    assert.ok(t.get('GSUB')?.includes('zero'), `${file} lacks the zero feature`);
  }
});

void test('the name records of every font are SDA names, without "Plex" (OFL reserved name)', () => {
  for (const file of FILES) {
    const name = tables(file).get('name');
    assert.ok(name !== undefined, `${file} has no name table`);
    assert.deepEqual(reservedNameProblems(name), [], file);
    const family = nameRecords(name).get(1) ?? [];
    assert.ok(
      family.every((f) => f.startsWith('SDA ')),
      `${file}: ${family.join(',')}`,
    );
  }
});

void test('the reserved-name check fails on an unrenamed font, and name ID 7 may hold "Plex"', () => {
  const upstream = nameTable([
    [1, 'IBM Plex Sans'],
    [4, 'IBM Plex Sans SemiBold'],
    [6, 'IBMPlexSans-SemiBold'],
    [16, 'IBM Plex Sans'],
  ]);
  assert.equal(reservedNameProblems(upstream).length, 4);
  const renamed = nameTable([
    [1, 'SDA Sans'],
    [4, 'SDA Sans SemiBold'],
    [6, 'SDASans-SemiBold'],
    [7, 'Plex is a trademark of IBM'],
  ]);
  assert.deepEqual(reservedNameProblems(renamed), []);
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
  assert.match(tokens, /'SDA Sans', 'SDA Sans Fallback'/);
  assert.match(tokens, /'SDA Mono', 'SDA Mono Fallback'/);
  assert.doesNotMatch(css + tokens, /font-family:\s*'IBM|'IBM Plex/);
});
