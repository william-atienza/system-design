#!/usr/bin/env node
// WebAssembly parity check (P0-16). For each bundle given, instantiate it with no imports,
// run its request fixtures in crates/sim-wasm/tests/fixtures/ (those named after the bundle's
// module, `<module>-*.request.json`, at least one; a bundle carries only its own module's
// models, so it cannot run the others) through the real ABI
// (alloc, write, run, read, dealloc), and require:
//   - the output is byte-identical to the native output committed beside the request
//     (`*.expected.json`, which `cargo test -p sim-wasm` checks against the safe crate);
//   - the output passes the contract checker (tools/contracts/validate.mjs);
//   - the module has no imports and exports exactly memory, alloc, dealloc, run and version;
//   - bad input and a 64 KiB garbage buffer come back as error objects in bounded time.
// Usage: node tools/wasm/parity.mjs BUNDLE.wasm...
import { readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check } from '../contracts/validate.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dir = join(root, 'crates/sim-wasm/tests/fixtures');
const enc = new TextEncoder();
const dec = new TextDecoder();
let failures = 0;
const fail = (msg) => {
  console.error(`FAIL ${msg}`);
  failures += 1;
};

async function load(file) {
  const module = await WebAssembly.compile(readFileSync(file));
  const imports = WebAssembly.Module.imports(module);
  if (imports.length > 0) fail(`${file}: imports ${JSON.stringify(imports)}`);
  const names = WebAssembly.Module.exports(module)
    .map((e) => e.name)
    .sort();
  const want = ['alloc', 'dealloc', 'memory', 'run', 'version'];
  if (names.join() !== want.join()) fail(`${file}: exports ${names.join()} (want ${want.join()})`);
  return (await WebAssembly.instantiate(module, {})).exports;
}

/** One call through the ABI. Returns the output text. */
function call(x, bytes) {
  const ptr = x.alloc(bytes.length);
  if (ptr === 0) return null;
  new Uint8Array(x.memory.buffer, ptr, bytes.length).set(bytes);
  const r = x.run(ptr, bytes.length); // a BigInt: (ptr << 32) | len
  const outPtr = Number(r >> 32n);
  const outLen = Number(r & 0xffffffffn);
  if (outPtr === 0) return null;
  const text = dec.decode(new Uint8Array(x.memory.buffer, outPtr, outLen).slice());
  x.dealloc(outPtr, outLen);
  return text;
}

for (const file of process.argv.slice(2)) {
  const x = await load(file);
  // Trace contract 1.2 (ADR-002, #156): (major << 16) | minor.
  if (x.version() !== ((1 << 16) | 2)) fail(`${file}: version() is ${x.version()}`);
  const module = basename(file, '.wasm');
  const own = readdirSync(dir).filter(
    (n) => n.startsWith(`${module}-`) && n.endsWith('.request.json'),
  );
  if (own.length === 0) fail(`${file}: no ${module}-*.request.json fixture`);
  for (const name of own) {
    const request = readFileSync(join(dir, name));
    const expected = readFileSync(join(dir, name.replace('.request.', '.expected.')), 'utf8');
    const got = call(x, request);
    if (got !== expected) fail(`${file}: ${name}: output differs from the native output`);
    const r = check(request.toString('utf8'), 'request');
    if (r.length > 0) fail(`${name}: request is not contract-valid: ${r.join('; ')}`);
    const t = check(got ?? '', 'trace');
    if (t.length > 0) fail(`${file}: ${name}: not contract-valid: ${t.join('; ')}`);
  }
  for (const bad of ['{', '[]', '{"a":1.5}']) {
    const got = call(x, enc.encode(bad));
    if (!got?.includes('"error":{"code":"')) fail(`${file}: ${JSON.stringify(bad)} gave ${got}`);
  }
  const start = performance.now();
  const junk = new Uint8Array(64 * 1024).fill(0x7b);
  if (!call(x, junk)?.includes('"error"')) fail(`${file}: garbage input was not refused`);
  if (performance.now() - start > 2000) fail(`${file}: garbage took too long`);
  // A length over 64 KiB is answered with the fixed limit-exceeded object; the buffer is not ours
  // to free, so the caller frees it.
  const small = x.alloc(8);
  const big = x.run(small, 70_000);
  const bigText = dec.decode(
    new Uint8Array(x.memory.buffer, Number(big >> 32n), Number(big & 0xffffffffn)).slice(),
  );
  if (!bigText.includes('"limit-exceeded"')) fail(`${file}: an oversize length gave ${bigText}`);
  x.dealloc(Number(big >> 32n), Number(big & 0xffffffffn));
  x.dealloc(small, 8);
  if (call(x, new Uint8Array(1_000_000)) !== null) fail(`${file}: a 1 MB buffer was allocated`);
  console.log(`parity ok: ${file}`);
}
process.exit(failures === 0 ? 0 : 1);
