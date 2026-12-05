// Simulation run time in the browser (P0-41 slice 2, plan: 50 ms or less per scenario). Every
// request fixture under crates/sim-wasm/tests/fixtures runs on its module's bundle from
// target/wasm, in Chromium, on the lesson page (whose CSP allows WebAssembly). Each scenario gets
// a fresh instance, so the figure is a cold first run, as a learner's first re-run is. The timed
// span is the whole call across the ABI: write the request, `run`, copy the result out, free
// both buffers. Compiling the bundle is timed apart and reported, not gated. The result must be a
// trace (it has events), so a fast error does not pass. A run is the mean of CALLS cold calls (the
// browser's clock is coarse, and a run is far below a millisecond); the figure is the median of
// three runs per scenario.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from '@playwright/test';
import { median } from '../../../../tools/budget/perf-lib.mjs';
import { LESSON, ROOT, RUNS, check, record } from './support.ts';

const FIXTURES = join(ROOT, 'crates', 'sim-wasm', 'tests', 'fixtures');
const WASM = join(ROOT, 'target', 'wasm');
/** Cold calls averaged into one run's figure for a scenario. */
const CALLS = 200;

interface Scenario {
  name: string;
  module: string;
  request: string;
}

/** `<module>-<scenario>.request.json` for every bundle in target/wasm. */
function scenarios(): { modules: Map<string, string>; list: Scenario[] } {
  const modules = new Map<string, string>();
  for (const f of readdirSync(WASM).filter((n) => n.endsWith('.wasm'))) {
    modules.set(f.slice(0, -5), readFileSync(join(WASM, f)).toString('base64'));
  }
  if (modules.size === 0) throw new Error(`no bundle in ${WASM}; run \`pnpm wasm:build\` first`);
  const list: Scenario[] = [];
  for (const f of readdirSync(FIXTURES).filter((n) => n.endsWith('.request.json'))) {
    const module = [...modules.keys()].find((m) => f.startsWith(`${m}-`));
    if (module === undefined) continue;
    list.push({
      name: `${module}/${f.slice(module.length + 1, -'.request.json'.length)}`,
      module,
      request: readFileSync(join(FIXTURES, f), 'utf8'),
    });
  }
  if (list.length === 0) throw new Error(`no request fixture for a bundle in ${WASM}`);
  return { modules, list };
}

test('simulation run in the browser', async ({ browser }) => {
  const { modules, list } = scenarios();
  const runs: Record<string, number[]> = {};
  const compile: Record<string, number[]> = {};
  for (let run = 0; run < RUNS; run++) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(LESSON);
    await page.waitForSelector('[data-player-mount][data-state="ready"]');
    const timed = await page.evaluate(
      async ({ bundles, scenarios: wanted, calls }) => {
        interface Exports {
          memory: WebAssembly.Memory;
          alloc(len: number): number;
          dealloc(ptr: number, len: number): void;
          run(ptr: number, len: number): bigint;
        }
        const compiled = new Map<string, { module: WebAssembly.Module; ms: number }>();
        for (const [name, b64] of bundles) {
          const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
          const t = performance.now();
          const module = await WebAssembly.compile(bytes);
          compiled.set(name, { module, ms: performance.now() - t });
        }
        const out: { name: string; ms: number; events: number }[] = [];
        for (const s of wanted) {
          const entry = compiled.get(s.module);
          if (!entry) throw new Error(`no module ${s.module}`);
          let total = 0;
          let events = 0;
          for (let i = 0; i < calls; i++) {
            const x = (await WebAssembly.instantiate(entry.module, {}))
              .exports as unknown as Exports;
            const request = new TextEncoder().encode(s.request);
            const t = performance.now();
            const ptr = x.alloc(request.length);
            new Uint8Array(x.memory.buffer, ptr, request.length).set(request);
            const packed = BigInt.asUintN(64, x.run(ptr, request.length));
            const outPtr = Number(packed >> 32n);
            const outLen = Number(packed & 0xffffffffn);
            const text = new TextDecoder().decode(
              new Uint8Array(x.memory.buffer, outPtr, outLen).slice(),
            );
            x.dealloc(outPtr, outLen);
            total += performance.now() - t;
            events = (JSON.parse(text) as { events?: unknown[] }).events?.length ?? 0;
          }
          out.push({ name: s.name, ms: total / calls, events });
        }
        return { out, compile: [...compiled].map(([name, c]) => ({ name, ms: c.ms })) };
      },
      { bundles: [...modules], scenarios: list, calls: CALLS },
    );
    await context.close();
    for (const o of timed.out) {
      if (o.events === 0) throw new Error(`${o.name}: the run returned no trace`);
      (runs[o.name] ??= []).push(o.ms);
    }
    for (const c of timed.compile) (compile[c.name] ??= []).push(c.ms);
  }
  record('sim-compile', {
    note: 'compile time of each bundle in the browser, ms (reported, not gated)',
    median: Object.fromEntries(Object.entries(compile).map(([k, v]) => [k, median(v)])),
  });
  check('sim-run', { simRun: { runs } });
});
