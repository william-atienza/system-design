// `pnpm csp:check` (P0-51): scans packages/site/dist (see packages/site/src/security/check.ts).
// Usage: node tools/csp-check/check.mjs [dist-dir]. BASE_PATH must match the build's.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkDist } from '../../packages/site/src/security/check.ts';

const dist = process.argv[2] ?? fileURLToPath(new URL('../../packages/site/dist', import.meta.url));
if (!existsSync(dist)) {
  console.error(`csp-check: ${dist} does not exist; run pnpm --filter site build first`);
  process.exit(1);
}
const raw = process.env.BASE_PATH ?? '/';
const problems = checkDist(dist, raw.endsWith('/') ? raw : `${raw}/`);
if (problems.length > 0) {
  console.error(`csp-check: ${String(problems.length)} problem(s)\n${problems.join('\n')}`);
  process.exit(1);
}
console.log('csp-check: CSP meta, SRI, manifest, scripts and _headers pass');
