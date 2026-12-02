// Helpers for the loader tests: the real toy bundle, the committed golden fixtures, and fake
// browser features.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import type { FetchLike, LoaderEnv } from '../../src/wasm/index.ts';
import { WasmLoader } from '../../src/wasm/index.ts';

const root = new URL('../../../../', import.meta.url);
const bundlePath = new URL('target/wasm/toy.wasm', root);
const fixtureDir = new URL('crates/sim-wasm/tests/fixtures/', root);

/** The built toy bundle. Builds it with `tools/wasm/build.sh` when it is missing. */
export function toyBundle(): Uint8Array {
  if (!existsSync(bundlePath)) {
    execFileSync(new URL('tools/wasm/build.sh', root).pathname, { stdio: 'inherit' });
  }
  return new Uint8Array(readFileSync(bundlePath));
}

export interface Golden {
  readonly name: string;
  readonly request: string;
  readonly expected: string;
}

/** The request and expected trace of each committed fixture (the engine's native output). */
export function goldens(): Golden[] {
  return readdirSync(fixtureDir)
    .filter((f) => f.endsWith('.request.json'))
    .sort()
    .map((f) => ({
      name: f.replace('.request.json', ''),
      request: readFileSync(new URL(f, fixtureDir), 'utf8'),
      expected: readFileSync(new URL(f.replace('.request.', '.expected.'), fixtureDir), 'utf8'),
    }));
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
