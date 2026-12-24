// Size measurement of built output (P0-41, docs/budgets.md). Nothing here reads a file name to
// decide what is player code: it starts from a built lesson page and follows what the page loads.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

const ORIGIN = 'https://site.invalid';
const FONT = /\.(woff2?|ttf|otf)$/i;
const LOADED_LINKS = new Set([
  'stylesheet',
  'modulepreload',
  'preload',
  'icon',
  'apple-touch-icon',
]);
// Attributes of the mount element that are not lesson data (the icon sprite, markers).
const NOT_LESSON_DATA = new Set(['data-sprite', 'data-lang', 'data-state', 'data-player-mount']);

export const gz = (bytes) => gzipSync(bytes, { level: 9 }).length;

// parse5 is a pinned dependency of the site package; load it from there, add no dependency.
export async function loadParser(root) {
  const require = createRequire(join(root, 'packages', 'site', 'package.json'));
  return import(pathToFileURL(require.resolve('parse5')).href);
}

const walk = (node, out = []) => {
  if ('tagName' in node) out.push(node);
  for (const c of node.childNodes ?? []) walk(c, out);
  if (node.content) walk(node.content, out);
  return out;
};
const attr = (el, name) => el.attrs.find((a) => a.name === name)?.value;

/** Every `.html` file under dist, as a path relative to dist with forward slashes. */
export function pagesOf(dist) {
  const out = [];
  const visit = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, e.name);
      if (e.isDirectory()) visit(path);
      else if (e.name.endsWith('.html')) out.push(relative(dist, path).split(sep).join('/'));
    }
  };
  visit(dist);
  return out.sort();
}

/**
 * Resolves `ref`, found in the file at `from` (a dist-relative path), to a dist-relative path.
 * Returns null for another origin, a data URL or a file that is not in dist.
 */
export function resolveRef(dist, base, from, ref) {
  if (!ref || ref.startsWith('data:') || ref.startsWith('#')) return null;
  let url;
  try {
    url = new URL(ref, `${ORIGIN}${base}${from}`);
  } catch {
    return null;
  }
  if (url.origin !== ORIGIN || !url.pathname.startsWith(base)) return null;
  const path = decodeURIComponent(url.pathname.slice(base.length));
  const found = path.endsWith('/') ? `${path}index.html` : path;
  return existsSync(join(dist, found)) ? found : null;
}

// The JavaScript files a module names with a literal specifier. A static import loads with the
// module. An `import()` loads when the code asks for it, which is when the reader opens a feature
// (ADR-014).
const STATIC = /(?:\bfrom|\bimport)\s*(["'`])([^"'`]+\.m?js)\1/g;
const ON_REQUEST = /\bimport\s*\(\s*(["'`])([^"'`]+\.m?js)\1/g;

/** `entries` and everything they import by the `kinds` of import, transitively, sorted. */
function scriptClosure(dist, base, entries, kinds) {
  const seen = new Set();
  const queue = [...entries];
  while (queue.length > 0) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const source = readFileSync(join(dist, file), 'utf8');
    for (const m of kinds.flatMap((kind) => [...source.matchAll(kind)])) {
      const next = resolveRef(dist, base, file, m[2]);
      if (next) queue.push(next);
    }
  }
  return [...seen].sort();
}

/**
 * What one built lesson page loads and carries. `js` holds the scripts the page loads at the
 * start, `featureJs` the scripts it loads only through an `import()`. A file in both ways of
 * loading is in `js` alone. `parser` is parse5. Returns null when the page has no player mount (a
 * catalogue page, the root redirect).
 */
export function measurePage(parser, dist, base, page) {
  const doc = parser.parse(readFileSync(join(dist, page), 'utf8'));
  const all = walk(doc);
  const mount = all.find((el) => attr(el, 'data-player-mount') !== undefined);
  if (!mount) return null;

  const scripts = [];
  const styles = [];
  const others = [];
  for (const el of all) {
    const ref =
      el.tagName === 'link' && LOADED_LINKS.has((attr(el, 'rel') ?? '').split(/\s+/)[0] ?? '')
        ? attr(el, 'href')
        : ['script', 'img', 'source', 'video', 'audio'].includes(el.tagName)
          ? attr(el, 'src')
          : undefined;
    const file = resolveRef(dist, base, page, ref);
    if (!file) continue;
    if (file.endsWith('.js') || file.endsWith('.mjs')) scripts.push(file);
    else if (file.endsWith('.css')) styles.push(file);
    else others.push(file);
  }

  // Fonts and images a stylesheet names with url().
  const fonts = new Set(others.filter((f) => FONT.test(f)));
  const assets = new Set(others.filter((f) => !FONT.test(f)));
  for (const css of styles) {
    const text = readFileSync(join(dist, css), 'utf8');
    for (const m of text.matchAll(/url\(\s*["']?([^"')]+?)["']?\s*\)/g)) {
      const file = resolveRef(dist, base, css, m[1]);
      if (file) (FONT.test(file) ? fonts : assets).add(file);
    }
  }

  const js = scriptClosure(dist, base, scripts, [STATIC]);
  const featureJs = scriptClosure(dist, base, scripts, [STATIC, ON_REQUEST]).filter(
    (file) => !js.includes(file),
  );
  const data = mount.attrs
    .filter((a) => !NOT_LESSON_DATA.has(a.name) && a.name.startsWith('data-'))
    .map((a) => a.value);
  const size = (file) => gz(readFileSync(join(dist, file)));
  const sizes = (files) => [...files].sort().map((file) => ({ file, bytes: size(file) }));
  return {
    page,
    html: { file: page, bytes: size(page) },
    js: sizes(js),
    featureJs: sizes(featureJs),
    css: sizes(new Set(styles)),
    assets: sizes(assets),
    fonts: sizes(fonts),
    lessonData: gz(Buffer.from(data.join('\n'))),
  };
}

/** WASM bundles: one entry per file in `dir`, or null when the directory is absent or empty. */
export function measureWasm(dir) {
  if (!existsSync(dir)) return null;
  const files = readdirSync(dir)
    .filter((n) => n.endsWith('.wasm'))
    .sort();
  return files.length === 0
    ? null
    : files.map((name) => ({ file: name, bytes: gz(readFileSync(join(dir, name))) }));
}

const sum = (list) => list.reduce((t, x) => t + x.bytes, 0);

/** Rows of the report: artefact, size, limit, headroom, ok. `budgets` is budgets.json. */
export function report(pages, wasm, budgets) {
  const limits = budgets.size;
  const rows = [];
  const row = (artefact, bytes, limit) =>
    rows.push({ artefact, bytes, limit, headroom: limit - bytes, ok: bytes <= limit });
  for (const p of pages) {
    const allJs = [...p.js, ...p.featureJs];
    row(
      `${p.page}: script, row 1, first load (${p.js.length} files)`,
      sum(p.js),
      limits.playerJs.limit,
    );
    row(
      `${p.page}: script, row 2, all (${allJs.length} files)`,
      sum(allJs),
      limits.playerJsAll.limit,
    );
    const transfer = [p.html, ...allJs, ...p.css, ...p.assets];
    row(`${p.page}: page transfer, no fonts`, sum(transfer), limits.pageTransfer.limit);
    row(`${p.page}: lesson data`, p.lessonData, limits.lessonData.limit);
    row(`${p.page}: fonts (${p.fonts.length} files)`, sum(p.fonts), limits.fonts.limit);
  }
  for (const w of wasm) row(`wasm/${w.file}`, w.bytes, limits.wasm.limit);
  return rows;
}
