// Runs after `astro build` (package.json "build"): every page in dist/ must pass checkPage, and the
// catalogue, the toy lesson page, the root redirect and security.txt must exist.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkPage } from '../src/lib/dist-check.ts';
import { extractDisclaimer } from '../src/lib/disclaimer.ts';
import en from '../src/i18n/en.json' with { type: 'json' };

const site = fileURLToPath(new URL('../', import.meta.url));
const dist = join(site, 'dist');
const required = {
  disclaimer: extractDisclaimer(readFileSync(join(site, '../../docs/disclaimer.md'), 'utf8')),
  trademark: en['footer.trademark'],
};

function pages(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return pages(path);
    return entry.name.endsWith('.html') ? [path] : [];
  });
}

const problems: string[] = [];
const all = pages(dist);
for (const page of all) {
  for (const p of checkPage(readFileSync(page, 'utf8'), required)) {
    problems.push(`${relative(dist, page)}: ${p}`);
  }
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
  `check-dist: ${String(all.length)} pages pass (no inline script or style, disclaimer, trademark, security link)`,
);
