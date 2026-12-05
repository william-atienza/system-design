// The icon sprite (P0-07; ICO-1 to ICO-7, PERF-4): the 21 actor icons of the design language are
// present, every symbol follows the stroke rules and has a title, no source can carry a script, a
// style, a fill, an external reference or raster data, and the build is deterministic. The ids are
// the ones the player's renderer asks for with `<use>`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { buildSprite, parseSymbol, readManifest, ROOT_ATTRS } from '../icons/build.mjs';

const repo = new URL('../../../', import.meta.url);
const read = (path: string): string => readFileSync(new URL(path, repo), 'utf8');
const manifest = readManifest();
const ids = manifest.map((s) => s.id);
const sprite = buildSprite();
const symbols = [...sprite.matchAll(/<symbol ([^>]*)>(.*?)<\/symbol>/g)].map((m) => ({
  attrs: new Map([...(m[1] ?? '').matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]])),
  body: m[2] ?? '',
}));

/** The actor table of docs/design-language.md: name, slug and default zones, in order. */
function specActors(): { title: string; slug: string; zones: string[] }[] {
  const zone: Record<string, string> = {
    Customer: 'customer',
    Edge: 'edge',
    Services: 'services',
    Data: 'data',
    'External parties': 'external',
  };
  const rows = read('docs/design-language.md').matchAll(
    /^\| ([A-Z][^|`]+)\| `([a-z-]+)` +\| ([A-Z][^|]+)\|$/gm,
  );
  return [...rows].map((m) => ({
    title: (m[1] ?? '').trim(),
    slug: m[2] ?? '',
    zones: (m[3] ?? '')
      .trim()
      .split(' or ')
      .map((z) => zone[z] ?? `unknown zone ${z}`),
  }));
}

/** A valid source with `shape` as its one shape line and `root` as its root attributes. */
function source(shape: string, root?: string): string {
  const attrs =
    root ??
    Object.entries(ROOT_ATTRS)
      .map(([k, v]) => `${k}="${v}"`)
      .join(' ');
  return `<svg ${attrs}>\n  <title>Test</title>\n  ${shape}\n</svg>\n`;
}

void test('the sprite holds the 21 actor icons of the specification, with their zones', () => {
  const actors = specActors();
  assert.equal(actors.length, 21);
  assert.deepEqual(
    manifest.filter((s) => s.id.startsWith('actor-')).map((s) => [s.id, s.title, s.zones]),
    actors.map((a) => [`actor-${a.slug}`, a.title, a.zones]),
  );
});

void test('the sprite holds every glyph the specification and the renderer name', () => {
  // ICO-7 and the sentence before it: six state cues and four static money marks.
  const want = [
    'tick',
    'cross',
    'hourglass',
    'back',
    'chevron',
    'unknown',
    'key',
    'seal',
    'hold',
    'stamp',
  ];
  assert.deepEqual(
    ids.filter((id) => id.startsWith('glyph-')),
    want.map((name) => `glyph-${name}`),
  );
  // The renderer's `<use>` contract: every GlyphName has a symbol.
  const union = /export type GlyphName =([^;]+);/.exec(
    read('packages/player/src/render/svg/glyphs.ts'),
  );
  const used = [...(union?.[1] ?? '').matchAll(/'([a-z-]+)'/g)].map((m) => m[1] ?? '');
  assert.ok(used.length >= 7, 'GlyphName was not found in the renderer');
  for (const name of used) assert.ok(ids.includes(`glyph-${name}`), `no symbol for glyph ${name}`);
});

void test('one source file per symbol, and no other file', () => {
  const files = readdirSync(new URL('packages/tokens/icons/src/', repo)).sort();
  assert.deepEqual(files, ids.map((id) => `${id}.svg`).sort());
});

void test('every symbol has a title, a 24 by 24 viewBox, a 1.5 stroke and no fill', () => {
  assert.equal(symbols.length, manifest.length);
  const titles = new Set<string>();
  symbols.forEach((symbol, i) => {
    const entry = manifest[i];
    assert.ok(entry);
    assert.equal(symbol.attrs.get('id'), entry.id);
    assert.equal(symbol.attrs.get('viewBox'), '0 0 24 24');
    assert.equal(symbol.attrs.get('stroke-width'), '1.5');
    assert.equal(symbol.attrs.get('stroke'), 'currentColor');
    assert.equal(symbol.attrs.get('fill'), 'none');
    assert.equal(symbol.attrs.get('stroke-linejoin'), 'round');
    assert.equal(symbol.attrs.get('stroke-linecap'), 'round');
    assert.ok(symbol.body.startsWith(`<title>${entry.title}</title><`), entry.id);
    assert.ok(entry.title.length > 0 && !titles.has(entry.title), `title of ${entry.id}`);
    titles.add(entry.title);
    // Inside a symbol: the title, then shapes with geometry only.
    const shapes = symbol.body.slice(symbol.body.indexOf('</title>') + '</title>'.length);
    assert.match(
      shapes,
      /^(<(path|circle|ellipse|rect)( (d|cx|cy|r|rx|ry|x|y|width|height)="[^"]*")+\/>)+$/,
    );
  });
});

void test('the sprite has no style, script, colour, reference or raster data', () => {
  assert.doesNotMatch(
    sprite,
    /style|script|href|url\(|data:|<image|<foreignObject|<use|\son[a-z]+=/i,
  );
  assert.doesNotMatch(sprite, /#[0-9a-f]{3,8}\b|rgb|hsl/i);
  // One colour, through currentColor only (ICO-1), and nothing filled.
  assert.deepEqual(
    [...new Set([...sprite.matchAll(/ (?:fill|stroke)="([^"]*)"/g)].map((m) => m[1]))],
    ['none', 'currentColor'],
  );
});

void test('every shape stays on the 24 px grid, inside the stroke margin', () => {
  // Absolute coordinates of circles, ellipses and rects, and of each path's first point, must leave
  // room for half the stroke. (Relative path segments are checked by eye at 16, 24 and 48 px.)
  for (const [, tag, attrs] of sprite.matchAll(/<(circle|ellipse|rect|path) ([^>]*)\/>/g)) {
    const a = new Map(
      [...(attrs ?? '').matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2] ?? '']),
    );
    const n = (name: string): number => Number(a.get(name) ?? 0);
    const box =
      tag === 'rect'
        ? [n('x'), n('y'), n('x') + n('width'), n('y') + n('height')]
        : tag === 'circle'
          ? [n('cx') - n('r'), n('cy') - n('r'), n('cx') + n('r'), n('cy') + n('r')]
          : tag === 'ellipse'
            ? [n('cx') - n('rx'), n('cy') - n('ry'), n('cx') + n('rx'), n('cy') + n('ry')]
            : (/^M(-?[\d.]+)[ ,](-?[\d.]+)/.exec(a.get('d') ?? '') ?? []).slice(1).map(Number);
    assert.ok(box.length >= 2, `${String(tag)} ${String(attrs)}`);
    for (const v of box) assert.ok(v >= 0.75 && v <= 23.25, `${String(tag)} ${String(attrs)}`);
  }
});

void test('no two symbols share their artwork', () => {
  const art = symbols.map((s) => s.body.slice(s.body.indexOf('</title>')));
  assert.equal(new Set(art).size, art.length);
});

void test('the build is deterministic and takes an id prefix', () => {
  assert.equal(buildSprite(), sprite);
  const prefixed = buildSprite({ prefix: 'ls-' });
  assert.equal(prefixed, sprite.replaceAll('<symbol id="', '<symbol id="ls-'));
  assert.ok(prefixed.includes('id="ls-actor-ledger"') && prefixed.includes('id="ls-glyph-tick"'));
  assert.throws(() => buildSprite({ prefix: 'a"b' }), /bad id prefix/);
});

void test('a source that breaks the rules is refused', () => {
  assert.deepEqual(parseSymbol(source('<path d="M4 4h16"/>'), 't').shapes, ['<path d="M4 4h16"/>']);
  const bad: [string, string | undefined, RegExp][] = [
    ['<path d="M4 4h16" style="stroke:red"/>', undefined, /style is not allowed/],
    ['<path d="M4 4h16" fill="red"/>', undefined, /fill is not allowed/],
    ['<path d="M4 4h16" stroke-width="3"/>', undefined, /stroke-width is not allowed/],
    ['<path d="M4 4h16" onclick="x()"/>', undefined, /onclick is not allowed/],
    ['<script>x()</script>', undefined, /one self-closing shape/],
    ['<script/>', undefined, /<script> is not allowed/],
    ['<image href="data:image/png;base64,AA"/>', undefined, /<image> is not allowed/],
    ['<use href="https://example.com/x.svg#a"/>', undefined, /<use> is not allowed/],
    ['<path d="url(#a)"/>', undefined, /bad value for d/],
    ['<circle cx="1e3" cy="2" r="1"/>', undefined, /bad value for cx/],
    ['<path/>', undefined, /no geometry/],
    ['<path d="M4 4h16"/>', 'viewBox="0 0 24 24"', /root attributes/],
    [
      '<path d="M4 4h16"/>',
      'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"',
      /root attributes/,
    ],
  ];
  for (const [shape, root, error] of bad) {
    assert.throws(() => parseSymbol(source(shape, root), 't'), error, shape);
  }
  assert.throws(() => parseSymbol('<svg><title>T</title></svg>', 't'), /expected <svg>/);
  assert.throws(
    () => parseSymbol(source('<path d="M4 4h16"/>').replace('Test', 'T<b>'), 't'),
    /bad title/,
  );
});

void test('a long hostile source is refused in linear time', () => {
  // The parser scans fixed strings, so runs of spaces or of near-matches cost one pass.
  const started = performance.now();
  for (const filler of [' '.repeat(1 << 20), ' a="'.repeat(1 << 18), ' a'.repeat(1 << 19)]) {
    assert.throws(() => parseSymbol(source(`<path d="M4 4h16"${filler}x/>`), 't'));
    assert.throws(() => parseSymbol(source('<path d="M4 4h16"/>', `xmlns="x"${filler}!`), 't'));
  }
  assert.ok(performance.now() - started < 2000);
});

void test('a tag with very many distinct attributes is refused at its cap', () => {
  // About 1 MB of distinct letter-only names: no pair of them is ever compared.
  // Base 26 with its digits moved to q..z, so a name is letters only.
  const letters = (n: number): string =>
    n.toString(26).replace(/[0-9]/g, (d) => String.fromCharCode(113 + Number(d)));
  const many = Array.from({ length: 110_000 }, (_, i) => ` a${letters(i)}="1"`).join('');
  assert.ok(many.length > 900_000);
  const started = performance.now();
  assert.throws(() => parseSymbol(source(`<path d="M4 4h16"${many}/>`), 't'), /more than 5 attr/);
  assert.throws(() => parseSymbol(source(`<rect${many}/>`), 't'), /more than 5 attr/);
  assert.throws(() => parseSymbol(source('<path d="M4 4h16"/>', many.trim()), 't'), /more than 7/);
  assert.ok(performance.now() - started < 1000);
  // The caps are the allow-lists themselves: a full rect and the full root still pass.
  parseSymbol(source('<rect x="3" y="3" width="18" height="18" rx="2"/>'), 't');
});
