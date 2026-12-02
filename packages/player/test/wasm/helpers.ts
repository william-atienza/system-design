// Helpers for the loader tests: the real toy bundle, the committed golden fixtures, and fake
// browser features.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import type { FetchLike, LoaderEnv } from '../../src/wasm/index.ts';
import { WasmLoader } from '../../src/wasm/index.ts';

const root = new URL('../../../../', import.meta.url);
const bundlePath = new URL('target/wasm/toy.wasm', root);
const fixtureDir = new URL('crates/sim-wasm/tests/fixtures/', root);

/** The built toy bundle. The package's `pretest` script builds it once before the tests start. */
export function toyBundle(): Uint8Array {
  if (!existsSync(bundlePath)) {
    throw new Error(
      `missing ${bundlePath.pathname}: run tests through \`pnpm --filter @sda/player test\` ` +
        '(its pretest builds the bundle) or run tools/wasm/build.sh first',
    );
  }
  return new Uint8Array(readFileSync(bundlePath));
}

export interface Golden {
  readonly name: string;
  readonly request: string;
  readonly expected: string;
}

/**
 * The request and expected trace of each committed toy fixture (the engine's native output).
 * Fixtures are named after their module (`toy-*`, `module-a-*`); the toy bundle runs only its own.
 */
export function goldens(): Golden[] {
  const all = readdirSync(fixtureDir)
    .filter((f) => f.startsWith('toy-') && f.endsWith('.request.json'))
    .sort()
    .map((f) => ({
      name: f.replace('.request.json', ''),
      request: readFileSync(new URL(f, fixtureDir), 'utf8'),
      expected: readFileSync(new URL(f.replace('.request.', '.expected.'), fixtureDir), 'utf8'),
    }));
  // A filter that matches nothing would let every loop over the goldens pass vacuously.
  if (all.length === 0) throw new Error(`no toy-*.request.json fixture in ${fixtureDir.pathname}`);
  return all;
}

export const ORIGIN = 'https://sda.example';
export const URL_OF = (module: string): string => `/wasm/${module}.abc123.wasm`;

/** A fetch that serves `bytes` and counts its calls. */
export function serving(bytes: Uint8Array): FetchLike & { calls: string[] } {
  const calls: string[] = [];
  const fn = ((url: string) => {
    calls.push(url);
    return Promise.resolve(new Response(bytes.slice().buffer));
  }) as unknown as FetchLike & { calls: string[] };
  fn.calls = calls;
  return Object.assign(fn, { calls });
}

export function failing(status: number): FetchLike & { calls: string[] } {
  const calls: string[] = [];
  const fn = ((url: string) => {
    calls.push(url);
    return Promise.resolve(new Response(null, { status }));
  }) as unknown as FetchLike & { calls: string[] };
  return Object.assign(fn, { calls });
}

export function loader(env: LoaderEnv = {}, url = URL_OF): WasmLoader {
  return new WasmLoader({ url, origin: ORIGIN, env });
}

/** Real WebAssembly and a fetch that serves the toy bundle. */
export function realEnv(): LoaderEnv & { fetch: FetchLike & { calls: string[] } } {
  return {
    webAssembly: WebAssembly as unknown as NonNullable<LoaderEnv['webAssembly']>,
    fetch: serving(toyBundle()),
  };
}
