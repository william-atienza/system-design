#!/usr/bin/env node
// Size budgets on built output (P0-41, `pnpm budget:size`, docs/budgets.md). Run
// `pnpm --filter site build` and `pnpm wasm:build` first. Limits come from budgets.json only.
// Usage: node tools/budget/size.mjs [dist-dir [wasm-dir]]. BASE_PATH must match the site build's.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadParser, measurePage, measureWasm, pagesOf, report } from './lib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dist = resolve(process.argv[2] ?? join(root, 'packages', 'site', 'dist'));
const wasmDir = resolve(process.argv[3] ?? join(root, 'target', 'wasm'));
const raw = process.env.BASE_PATH ?? '/';
const base = raw.endsWith('/') ? raw : `${raw}/`;
const budgets = JSON.parse(readFileSync(join(root, 'tools', 'budget', 'budgets.json'), 'utf8'));

const fail = (message) => {
  console.error(`budget:size: ${message}`);
  process.exit(1);
};
if (!existsSync(dist)) fail(`${dist} does not exist; run \`pnpm --filter site build\` first`);
const wasm = measureWasm(wasmDir);
if (!wasm) fail(`no bundle in ${wasmDir}; run \`pnpm wasm:build\` first`);

const parser = await loadParser(root);
const pages = pagesOf(dist)
  .map((page) => measurePage(parser, dist, base, page))
  .filter((p) => p !== null);
if (pages.length === 0) fail('no lesson page (an element with data-player-mount) in the build');
for (const p of pages) {
  if (p.js.length === 0) fail(`${p.page} loads no script, so the player cannot be measured`);
}

const rows = report(pages, wasm, budgets);
const kb = (n) => `${(n / 1000).toFixed(1)} KB`;
const width = Math.max(...rows.map((r) => r.artefact.length));
console.log('budget:size, gzip level 9, 1 KB = 1000 bytes');
for (const r of rows) {
  const state = r.ok ? 'ok  ' : 'OVER';
  console.log(
    `${state} ${r.artefact.padEnd(width)} ${String(r.bytes).padStart(7)} B  limit ${String(r.limit).padStart(7)} B  headroom ${String(r.headroom).padStart(7)} B (${kb(r.headroom)})`,
  );
}
for (const p of pages) {
  for (const f of [p.html, ...p.js, ...p.css, ...p.assets, ...p.fonts]) {
    console.log(`     ${p.page}: ${f.file} ${String(f.bytes)} B`);
  }
  for (const f of p.featureJs) {
    console.log(`     ${p.page}: ${f.file} ${String(f.bytes)} B (row 2 only)`);
  }
}

const summary = process.env.GITHUB_STEP_SUMMARY;
if (summary) {
  const lines = ['| artefact | size | limit | headroom | |', '|---|---:|---:|---:|---|'];
  for (const r of rows) {
    lines.push(
      `| ${r.artefact} | ${r.bytes} | ${r.limit} | ${r.headroom} | ${r.ok ? 'ok' : 'OVER'} |`,
    );
  }
  appendFileSync(summary, `${lines.join('\n')}\n`);
}
const over = rows.filter((r) => !r.ok);
if (over.length > 0) fail(`${over.length} artefact(s) over budget; fix the size, never the limit`);
