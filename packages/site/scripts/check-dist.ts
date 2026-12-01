// Runs after `astro build` (package.json "build"): every page in dist/ must pass checkPage, every
// stylesheet checkStylesheet, and the catalogue, the toy lesson page, the root redirect and
// security.txt must exist.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkPage, checkStylesheet, checkSvg, linkedStylesheets } from '../src/lib/dist-check.ts';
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
for (const page of all) {
  const path = relative(dist, page).split(sep).join('/');
  const html = readFileSync(page, 'utf8');
  for (const p of checkPage(html, required, path)) problems.push(`${path}: ${p}`);
  // Every linked stylesheet must be a .css file in dist/ that this script scanned.
  for (const target of linkedStylesheets(html, path)) {
    const local = base !== '' && target.startsWith(base) ? target.slice(base.length) : target;
    if (!local.endsWith('.css') || !scanned.has(local)) {
      problems.push(`${path}: links stylesheet ${target}, which is not a scanned .css file`);
    }
  }
}
const svgs = files(dist, '.svg');
for (const svg of svgs) {
  const path = relative(dist, svg).split(sep).join('/');
  for (const p of checkSvg(readFileSync(svg, 'utf8'))) problems.push(`${path}: ${p}`);
}
// Every file in dist/ is a kind this script checks, or a script bundle Astro emitted.
const known = /\.(html|css|svg)$|^_astro\/[\w.-]+\.(js|woff2)$|^\.well-known\/security\.txt$/;
for (const file of files(dist, '')) {
  const path = relative(dist, file).split(sep).join('/');
  if (!known.test(path)) problems.push(`${path}: a file kind check-dist does not check`);
}
for (const sheet of sheets) {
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
