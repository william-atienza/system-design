// The style guide page (P0-08): every specimen of the checklist exists once, the page is plain
// static HTML with no inline style, script, handler or external reference (so the CSP check
// passes unchanged), every `<use>` target is in the sprite, every icon is hidden or named, and the
// built copies differ only by the theme on the root. Lane H's two specimens (`t-account`,
// `balance-meter`) are in the list, and any specimen id beyond it is allowed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { buildPage, buildStyleguide } from '../styleguide/build.mjs';
import { readManifest } from '../icons/build.mjs';

const here = new URL('../styleguide/', import.meta.url);
const source = readFileSync(new URL('index.html', here), 'utf8');
const css = readFileSync(new URL('styleguide.css', here), 'utf8');
const page = buildPage();

const STATES = ['in-flight', 'committed', 'failed', 'compensating', 'waiting'];
const ROLES = ['ink', 'muted', ...STATES, 'ghost'];
const SURFACES = ['paper', 'canvas', 'card', 'band', 'accent', 'mark', 'plate', 'vault-band'];
const REQUIRED = [
  ...ROLES.map((r) => `role-${r}`),
  ...['none', ...STATES].map((r) => `node-${r}`),
  'store-node',
  ...SURFACES.map((s) => `surface-${s}`),
  'text-60',
  'text-44',
  'text-36',
  'text-32',
  'button-primary',
  'button-secondary',
  'plate-card',
  'plate-card-ink',
  ...['none', ...STATES].map((r) => `chip-${r}`),
  'chip-crashed',
  'edge-sync',
  'edge-async',
  'edge-replication',
  ...STATES.map((r) => `edge-${r}`),
  'packet-request',
  'packet-response',
  'packet-event',
  'packet-ghost',
  ...STATES.map((r) => `packet-${r}`),
  'tag-amount',
  'tag-key-0',
  'tag-key-1',
  'tag-key-2',
  'tag-key-3',
  'tag-key-0-dim',
  'tag-key-1-dim',
  'tag-key-2-dim',
  'tag-key-3-dim',
  'marker-hold',
  'stamp-sequence',
  'stamp-overflow',
  'stamp-version',
  'seal',
  'icons-actors',
  'glyphs-set',
  'lookalike-buildings',
  'lookalike-box-arrow',
  'icon-usage-notes',
  'reduced-motion-note',
  't-account',
  'balance-meter',
];

const specimens = [...source.matchAll(/data-specimen="([^"]*)"/g)].map((m) => m[1] ?? '');

void test('every specimen of the checklist exists, once', () => {
  for (const id of REQUIRED) assert.ok(specimens.includes(id), `missing specimen ${id}`);
  assert.equal(new Set(specimens).size, specimens.length, 'a specimen id is used twice');
  for (const id of specimens) assert.match(id, /^[a-z0-9]+(-[a-z0-9]+)*$/, `bad id ${id}`);
});

void test('the 21 actor icons and the glyphs each have a specimen row', () => {
  for (const { id } of readManifest()) {
    const slug = id.replace(/^actor-/, 'icon-');
    assert.ok(specimens.includes(slug), `no specimen for ${id}`);
  }
});

void test('the ledger-structures slot holds the T-account and the balance meter', () => {
  const slot = /data-slot="ledger-structures">([\s\S]*?)\n {8}<\/div>\n {6}<\/section>/.exec(
    source,
  );
  assert.ok(slot, 'the slot exists');
  assert.match(slot[1] ?? '', /data-specimen="t-account"[\s\S]*data-specimen="balance-meter"/);
});

void test('the page has no inline style, script, handler or external reference', () => {
  for (const [name, text] of [
    ['source', source],
    ['built page', page],
  ] as const) {
    assert.doesNotMatch(text, /\sstyle\s*=/i, `${name}: inline style`);
    assert.doesNotMatch(text, /<style[\s>]/i, `${name}: style element`);
    assert.doesNotMatch(text, /<script[\s>]/i, `${name}: script element`);
    assert.doesNotMatch(text, /\son[a-z]+\s*=/i, `${name}: event handler`);
    assert.doesNotMatch(text, /javascript:/i, `${name}: javascript url`);
    assert.doesNotMatch(text, /<(img|iframe|object|embed|foreignObject)[\s>]/i, `${name}: element`);
    assert.doesNotMatch(text, /data:/i, `${name}: data url`);
    const urls = [...text.matchAll(/(?:href|src)="([^"]*)"/g)].map((m) => m[1] ?? '');
    for (const url of urls)
      assert.match(
        url,
        /^(#|\.\.\/src\/[a-z]+\.css$|styleguide\.css$|[a-z]+\.html$)/,
        `url ${url}`,
      );
    assert.doesNotMatch(
      text.replaceAll('http://www.w3.org/2000/svg', ''),
      /https?:\/\//,
      `${name}: external origin`,
    );
  }
});

void test('the stylesheet takes every colour and size from the tokens', () => {
  const code = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(code, /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i, 'a literal colour');
  assert.doesNotMatch(code, /!important|@import|url\(/, 'an import or url');
  for (const [, size] of code.matchAll(/font-size:\s*([^;]+);/g))
    assert.match(
      size ?? '',
      /var\(--ls-text-(12|14|16|20|24|32|36|44|60)\)/,
      `font size ${String(size)}`,
    );
  const tokens = readFileSync(new URL('../src/tokens.css', import.meta.url), 'utf8');
  for (const [, name = ''] of code.matchAll(/var\((--[a-z0-9-]+)/g))
    assert.ok(name.startsWith('--sg-') || tokens.includes(`${name}:`), `unknown token ${name}`);
});

void test('a plate is a solid offset: no blur, no spread, and the outline stays (ID-24)', () => {
  const code = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const shadows = [...code.matchAll(/box-shadow:\s*([^;]+);/g)].map((m) => m[1] ?? '');
  assert.ok(shadows.length >= 4);
  for (const shadow of shadows)
    assert.match(
      shadow,
      /^(none|0 var\(--ls-plate-(card|control)\) 0 0 var\(--ls-color-[a-z]+\))$/,
    );
  for (const name of ['.sg-button', '.sg-plate'])
    assert.match(code, new RegExp(`\\${name} \\{[^}]*border: var\\(--ls-stroke-line\\) solid`));
});

void test('every <use> points into the sprite, and every icon is hidden or named', () => {
  const ids = new Set([...page.matchAll(/<symbol id="([^"]+)"/g)].map((m) => m[1]));
  const uses = [...page.matchAll(/<use [^>]*>/g)].map((m) => m[0]);
  assert.ok(uses.length > 50);
  for (const use of uses) {
    const href = /href="#([^"]+)"/.exec(use)?.[1];
    assert.ok(href && ids.has(href), `dangling use ${use}`);
  }
  // Each <use> is either aria-hidden itself or inside an svg with role="img" and a label.
  // Split on the closing tag: each chunk is one svg (the page nests none but the sprite's symbols).
  for (const chunk of page.split('</svg>')) {
    const at = chunk.lastIndexOf('<svg ');
    if (at < 0) continue;
    const svg = chunk.slice(at);
    if (!svg.includes('<use')) continue;
    const root = svg.slice(0, svg.indexOf('>') + 1);
    for (const use of svg.match(/<use [^>]*>/g) ?? []) {
      const named = root.includes('role="img"') && /aria-label="[^"]+"/.test(root);
      const hidden = use.includes('aria-hidden="true"') || root.includes('aria-hidden="true"');
      assert.ok(named || hidden, `unnamed, unhidden icon: ${root}`);
    }
  }
  for (const [tag = ''] of page.matchAll(/<svg [^>]*>/g))
    if (tag.includes('role="img"'))
      assert.match(tag, /aria-label="[^"]+"/, 'role="img" without a label');
});

void test('an icon is named with the manifest title', () => {
  const titles = new Map(readManifest().map((s) => [s.id, s.title]));
  const named = [
    ...page.matchAll(/aria-label="([^"]+)"\s*>\s*<use\s+href="#((?:actor|glyph)-[a-z-]+)"/g),
  ];
  assert.ok(named.length > 60);
  for (const [, label, id] of named)
    assert.equal(label, titles.get(id ?? ''), `name of ${String(id)}`);
});

void test('the key patterns have a dim twin each, and the stamp text is mono', () => {
  for (const n of [0, 1, 2, 3]) {
    assert.match(page, new RegExp(`<pattern id="sg-key-${String(n)}"`));
    assert.match(page, new RegExp(`<pattern id="sg-key-${String(n)}-dim"`));
  }
  assert.match(css, /\.sg-amount\s*\{[^}]*tabular-nums/);
});

void test('the #124 drawings: glyph-back strokes clear the arrowhead, glyph-stamp is 16 px wide at 16 px', () => {
  const read = (id: string): string =>
    readFileSync(new URL(`../icons/src/${id}.svg`, import.meta.url), 'utf8');
  assert.match(read('glyph-back'), /d="M10 6l-6 6 6 6M9 9H20M9 15H20"/);
  const stamp = /<circle cx="12" cy="12" r="([\d.]+)"/.exec(read('glyph-stamp'));
  // r plus half the 1.5 stroke is the half-width in a 24 box: 16 px at 16 px is 12 of 24.
  assert.equal(Number(stamp?.[1]) + 0.75, 12);
});

void test('the build writes the page three times, differing only by the theme', () => {
  const out = pathToFileURL(mkdtempSync(`${tmpdir()}/sg-`) + '/');
  buildStyleguide(out);
  const dir = new URL('styleguide/', out);
  assert.deepEqual(readdirSync(dir).sort(), [
    'index.html',
    'sheet.html',
    'styleguide.css',
    'vault.html',
  ]);
  const index = readFileSync(new URL('index.html', dir), 'utf8');
  for (const theme of ['sheet', 'vault']) {
    const text = readFileSync(new URL(`${theme}.html`, dir), 'utf8');
    assert.equal(text, index.replace('<html lang="en">', `<html lang="en" data-theme="${theme}">`));
  }
  assert.ok(index.includes('<html lang="en">'));
  assert.ok(existsSync(new URL('src/tokens.css', out)));
  assert.ok(existsSync(new URL('fonts/SDASans-Regular.woff2', out)));
  assert.equal(buildPage(), index);
});

void test('a specimen figure may shrink to the page, so a 352 px glyph scrolls inside it (375 px)', () => {
  assert.match(css, /\.sg-spec\s*\{[^}]*min-width:\s*0[^}]*max-width:\s*100%/);
});
