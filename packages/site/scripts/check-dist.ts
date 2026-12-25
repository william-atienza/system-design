// Runs after `astro build` (package.json "build"): every page in dist/ must pass checkPage, every
// stylesheet checkStylesheet, and the catalogue, the toy lesson page, the root redirect and
// security.txt must exist.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  checkFile,
  checkPage,
  checkStylesheet,
  checkSvg,
  linkedStylesheets,
  stripBase,
} from '../src/lib/dist-check.ts';
import { checkCloudIcon } from '../src/lib/cloud-icons.ts';
import { extractDisclaimer } from '../src/lib/disclaimer.ts';
import en from '../src/i18n/en.json' with { type: 'json' };

const site = fileURLToPath(new URL('../', import.meta.url));
const dist = join(site, 'dist');
const required = {
  disclaimer: extractDisclaimer(readFileSync(join(site, '../../docs/disclaimer.md'), 'utf8')),
  trademark: en['footer.trademark'],
};

function files(dir: string, extension: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path, extension);
    return entry.name.endsWith(extension) ? [path] : [];
  });
}

const problems: string[] = [];
const all = files(dist, '.html');
const sheets = files(dist, '.css');
const scanned = new Set(sheets.map((sheet) => `/${relative(dist, sheet).split(sep).join('/')}`));
const base = process.env.BASE_PATH?.replace(/\/?$/, '') ?? '';
// Every text file must decode as plain UTF-8, and every binary file must be an allowed kind, before
// any content check reads it (#88). A file that fails is reported once, and left out of the content checks that follow.
const undecodable = new Set<string>();
for (const file of files(dist, '')) {
  const path = relative(dist, file).split(sep).join('/');
  const bad = checkFile(path, readFileSync(file));
  for (const p of bad) problems.push(`${path}: ${p}`);
  if (bad.length > 0) undecodable.add(file);
}
for (const page of all) {
  if (undecodable.has(page)) continue;
  const path = relative(dist, page).split(sep).join('/');
  const html = readFileSync(page, 'utf8');
  for (const p of checkPage(html, required, path)) problems.push(`${path}: ${p}`);
  // Every linked stylesheet must be a .css file in dist/ that this script scanned.
  for (const target of linkedStylesheets(html, path)) {
    const local = stripBase(target, base);
    if (local === null || !local.endsWith('.css') || !scanned.has(local)) {
      problems.push(`${path}: links stylesheet ${target}, which is not a scanned .css file`);
    }
  }
}
const svgs = files(dist, '.svg');
for (const svg of svgs) {
  if (undecodable.has(svg)) continue;
  const path = relative(dist, svg).split(sep).join('/');
  for (const p of checkSvg(readFileSync(svg, 'utf8'))) problems.push(`${path}: ${p}`);
}
// The site icons and their web manifest: fixed names at the root, checked by kind above.
const ICONS =
  /^(favicon\.ico|favicon-32x32\.png|apple-touch-icon\.png|icon-(192|512|maskable-512)\.png|site\.webmanifest)$/;
// The web manifest may only name icons from that set, by a path relative to itself.
const webManifest = join(dist, 'site.webmanifest');
if (existsSync(webManifest) && !undecodable.has(webManifest)) {
  try {
    const data = JSON.parse(readFileSync(webManifest, 'utf8')) as { icons?: { src?: unknown }[] };
    for (const icon of data.icons ?? []) {
      const src = String(icon.src);
      if (!ICONS.test(src) || !existsSync(join(dist, src))) {
        problems.push(`site.webmanifest: icon ${JSON.stringify(src)} is not a site icon in dist/`);
      }
    }
  } catch {
    problems.push('site.webmanifest: not valid JSON');
  }
}
// Every file in dist/ is a kind this script checks, a site icon, a script bundle Astro emitted, or
// a module bundle the WASM step copied (#145; checkFile checks its magic bytes, csp:check its references).
const known =
  /\.(html|css|svg)$|^_astro\/[\w.-]+\.(js|woff2|wasm)$|^\.well-known\/security\.txt$|^_headers$|^csp-manifest\.json$|^sw\.js$|^version\.json$|^build\.json$/;
for (const file of files(dist, '')) {
  const path = relative(dist, file).split(sep).join('/');
  if (path.startsWith('cloud-icons/')) {
    // The provider icons (ADR-018): only a file of the record, with its digest, passes.
    problems.push(...checkCloudIcon(path, readFileSync(file)).map((p) => `${path}: ${p}`));
  } else if (!known.test(path) && !ICONS.test(path))
    problems.push(`${path}: a file kind check-dist does not check`);
}
// build.json (P0-40) is the deploy record: a schema number, the commit and the build id, nothing else.
const record = join(dist, 'build.json');
if (existsSync(record) && !undecodable.has(record)) {
  try {
    const data = JSON.parse(readFileSync(record, 'utf8')) as Record<string, unknown>;
    if (data.schema !== 1 || !/^[0-9a-f]{40}$/.test(String(data.commit))) {
      problems.push('build.json: expected schema 1 and a 40-digit commit SHA');
    }
  } catch {
    problems.push('build.json: not valid JSON');
  }
}
for (const sheet of sheets) {
  if (undecodable.has(sheet)) continue;
  const path = relative(dist, sheet).split(sep).join('/');
  for (const p of checkStylesheet(readFileSync(sheet, 'utf8'), path))
    problems.push(`${path}: ${p}`);
}
for (const expected of [
  'index.html',
  'en/index.html',
  'en/lessons/toy-request-response/index.html',
  '.well-known/security.txt',
]) {
  if (!existsSync(join(dist, expected))) problems.push(`${expected}: missing from the build`);
}

if (problems.length > 0) {
  console.error(`check-dist: ${String(problems.length)} problem(s)\n${problems.join('\n')}`);
  process.exit(1);
}
console.log(
  `check-dist: ${String(all.length)} pages, ${String(sheets.length)} stylesheets and ${String(svgs.length)} SVG files pass (parsed HTML and CSS: allowed elements and attributes only, no inline script or style, no load from another origin, disclaimer, trademark line and security link present)`,
);
