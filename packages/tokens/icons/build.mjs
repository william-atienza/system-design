// Builds the one SVG sprite of the Ledger Sheet icon family (P0-07; ICO-1 to ICO-7, PERF-4):
// the 21 actor icons, the state cue glyphs and the static money marks. `manifest.json` lists the
// symbols in sprite order; `src/<id>.svg` holds the artwork of each. The output is a pure function
// of those files, so two builds give the same bytes.
//
// Every source is checked against a closed list of elements and attributes before it is copied, so
// a source file can't bring a script, a style, a fill, an external reference or raster data into
// the page that inlines the sprite.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';

const here = new URL('./', import.meta.url);

/** The attributes every source root must carry, exactly (ICO-1). */
export const ROOT_ATTRS = Object.freeze({
  xmlns: 'http://www.w3.org/2000/svg',
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  'stroke-width': '1.5',
  'stroke-linecap': 'round',
  'stroke-linejoin': 'round',
});

/** The shape elements a symbol may hold, each with the geometry attributes it may carry. */
export const SHAPES = Object.freeze({
  path: ['d'],
  circle: ['cx', 'cy', 'r'],
  ellipse: ['cx', 'cy', 'rx', 'ry'],
  rect: ['x', 'y', 'width', 'height', 'rx'],
});

const ID = /^(actor|glyph)-[a-z0-9]+(-[a-z0-9]+)*$/;
const PREFIX = /^([a-z][a-z0-9]*-)*$/;
const TITLE = /^[A-Za-z0-9][A-Za-z0-9 -]*$/;
const NUMBER = /^-?(\d+(\.\d+)?|\.\d+)$/;
const PATH_DATA = /^[MmLlHhVvCcSsQqTtAaZz0-9 .,-]+$/;
const ZONES = ['customer', 'edge', 'services', 'data', 'external'];

const NAME = /^[A-Za-z][A-Za-z-]*$/;
/** The root carries exactly the attributes of ROOT_ATTRS, so it never has more. */
const ROOT_MAX = Object.keys(ROOT_ATTRS).length;
/** No shape may carry more attributes than the longest allow-list of SHAPES. */
const SHAPE_MAX = Math.max(...Object.values(SHAPES).map((names) => names.length));

/**
 * The attributes of one tag, in source order. Throws on anything that is not `name="value"`.
 * A scanner over fixed strings, not one pattern over the whole text: its time is linear. It stops
 * at the first attribute past `max`, and finds a repeated name with a set, so a tag with very many
 * attributes costs one short pass and not a comparison of every pair.
 */
function attributes(text, where, max) {
  const attrs = [];
  const seen = new Set();
  let at = 0;
  for (;;) {
    while (text[at] === ' ') at += 1;
    if (at === text.length) return attrs;
    const eq = text.indexOf('="', at);
    const end = eq < 0 ? -1 : text.indexOf('"', eq + 2);
    if (end < 0) throw new Error(`${where}: malformed attribute near "${text.slice(at, at + 24)}"`);
    const name = text.slice(at, eq);
    const value = text.slice(eq + 2, end);
    if (!NAME.test(name) || /[<>&]/.test(value))
      throw new Error(`${where}: malformed attribute near "${text.slice(at, at + 24)}"`);
    if (end + 1 < text.length && text[end + 1] !== ' ')
      throw new Error(`${where}: attributes must be one space apart`);
    if (seen.has(name)) throw new Error(`${where}: duplicate ${name}`);
    if (attrs.length >= max) throw new Error(`${where}: more than ${String(max)} attributes`);
    seen.add(name);
    attrs.push([name, value]);
    at = end + 1;
  }
}

/** The inside of `<name ...close` on one line: the tag name and its attribute text. */
function tag(line, open, close) {
  if (!line.startsWith(open) || !line.endsWith(close) || line.length < open.length + close.length)
    return null;
  const inner = line.slice(open.length, line.length - close.length);
  if (inner.includes('<') || inner.includes('>')) return null;
  const space = inner.indexOf(' ');
  return space < 0
    ? { name: inner, attrs: '' }
    : { name: inner.slice(0, space), attrs: inner.slice(space) };
}

/**
 * Parses and checks one source file. Returns its title and its shapes, normalised.
 * @param {string} source
 * @param {string} where
 * @returns {{ title: string, shapes: string[] }}
 */
export function parseSymbol(source, where) {
  const lines = source.split('\n');
  const first = tag(lines[0] ?? '', '<', '>');
  const titleLine = lines[1] ?? '';
  if (
    first?.name !== 'svg' ||
    !titleLine.startsWith('  <title>') ||
    !titleLine.endsWith('</title>') ||
    lines.length < 4 ||
    lines.at(-2) !== '</svg>' ||
    lines.at(-1) !== ''
  )
    throw new Error(`${where}: expected <svg>, then <title>, then shapes`);
  const title = titleLine.slice('  <title>'.length, -'</title>'.length);
  const root = attributes(first.attrs, where, ROOT_MAX);
  const want = Object.entries(ROOT_ATTRS);
  if (root.length !== want.length || want.some(([k, v], i) => root[i][0] !== k || root[i][1] !== v))
    throw new Error(`${where}: the root attributes must be exactly those of ROOT_ATTRS, in order`);
  if (!TITLE.test(title)) throw new Error(`${where}: bad title "${title}"`);
  const shapes = [];
  for (const line of lines.slice(2, -2)) {
    if (line === '') continue;
    const m = tag(line, '  <', '/>');
    if (!m) throw new Error(`${where}: expected one self-closing shape per line, got "${line}"`);
    if (!Object.hasOwn(SHAPES, m.name))
      throw new Error(`${where}: element <${m.name}> is not allowed`);
    const allowed = SHAPES[m.name];
    const attrs = attributes(m.attrs, where, SHAPE_MAX);
    for (const [name, value] of attrs) {
      if (!allowed.includes(name))
        throw new Error(`${where}: attribute ${name} is not allowed on <${m.name}>`);
      if (!(name === 'd' ? PATH_DATA : NUMBER).test(value))
        throw new Error(`${where}: bad value for ${name}`);
    }
    if (attrs.length === 0) throw new Error(`${where}: <${m.name}> has no geometry`);
    shapes.push(`<${m.name} ${attrs.map(([k, v]) => `${k}="${v}"`).join(' ')}/>`);
  }
  if (shapes.length === 0) throw new Error(`${where}: no shapes`);
  return { title, shapes };
}

/**
 * The manifest, checked: ids are unique and well formed, zones are known.
 * @returns {{ id: string, title: string, zones: string[] }[]}
 */
export function readManifest() {
  const { symbols } = JSON.parse(readFileSync(new URL('manifest.json', here), 'utf8'));
  const seen = new Set();
  for (const s of symbols) {
    if (!ID.test(s.id) || seen.has(s.id)) throw new Error(`manifest: bad or repeated id ${s.id}`);
    seen.add(s.id);
    if (!Array.isArray(s.zones) || s.zones.some((z) => !ZONES.includes(z)))
      throw new Error(`manifest: bad zones for ${s.id}`);
    if (s.id.startsWith('actor-') !== s.zones.length > 0)
      throw new Error(`manifest: an actor has a default zone and a glyph has none (${s.id})`);
  }
  return symbols;
}

/**
 * The sprite markup. `prefix` is put before every symbol id, so that a page holding several
 * players can give each its own ids; it must match the `prefix` scene option of the player.
 * @param {{ prefix?: string }} [options]
 * @returns {string}
 */
export function buildSprite({ prefix = '' } = {}) {
  if (!PREFIX.test(prefix)) throw new Error(`bad id prefix "${prefix}"`);
  // The stroke rules sit on each symbol: a <use> instance inherits from the element that uses it,
  // not from the sprite's root.
  const stroke = Object.entries(ROOT_ATTRS)
    .filter(([k]) => k !== 'xmlns')
    .map(([k, v]) => `${k}="${v}"`)
    .join(' ');
  const lines = [`<svg xmlns="${ROOT_ATTRS.xmlns}" width="0" height="0" aria-hidden="true">`];
  for (const { id, title } of readManifest()) {
    const where = `src/${id}.svg`;
    const symbol = parseSymbol(readFileSync(new URL(where, here), 'utf8'), where);
    if (symbol.title !== title) throw new Error(`${where}: title differs from the manifest`);
    lines.push(
      `<symbol id="${prefix}${id}" ${stroke}><title>${title}</title>${symbol.shapes.join('')}</symbol>`,
    );
  }
  lines.push('</svg>', '');
  return lines.join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(new URL('dist/', here), { recursive: true });
  writeFileSync(new URL('dist/sprite.svg', here), buildSprite());
  process.stdout.write('icons: wrote dist/sprite.svg\n');
}
