#!/usr/bin/env node
// WASM size budget (P0-16, `pnpm budget:size`): every bundle in target/wasm/ must be 150 KB
// (150,000 bytes) gzipped or less. Run `pnpm wasm:build` first. Fails if no bundle exists.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'target', 'wasm');
const LIMIT = 150_000;
let files = [];
try {
  files = readdirSync(dir).filter((n) => n.endsWith('.wasm'));
} catch {
  // reported below
}
if (files.length === 0) {
  console.error('budget:size: no bundle in target/wasm/; run `pnpm wasm:build` first');
  process.exit(1);
}
let over = 0;
for (const name of files) {
  const size = gzipSync(readFileSync(join(dir, name)), { level: 9 }).length;
  const ok = size <= LIMIT;
  console.log(`${ok ? 'ok  ' : 'OVER'} ${name}: ${size} bytes gzipped (limit ${LIMIT})`);
  if (!ok) over += 1;
}
process.exit(over === 0 ? 0 : 1);
