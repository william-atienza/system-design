// The simulation loader (P0-29). It fetches the lesson's module WASM on demand, instantiates it
// with an empty import object, and calls `run` once per re-run. Default playback never waits for
// it: nothing here starts until `run` or `preloadWhenIdle` is called, and a failure in any step is
// a `WasmUnavailable` the caller turns into the default trace and a notice (`fallback.ts`).
//
// - Same origin only: the bundle's address, from the build manifest, must resolve to the page's
//   own origin. No credentials, no redirects.
// - No imports: a module that declares one is refused before it is instantiated.
// - The result is untrusted: see `output.ts`.
// - The loader keeps one promise per module, so a failed load is not retried in a loop: a failure
//   is remembered until `reset()`.
import { PlayerError } from '../errors.ts';
import { Engine, type WasmApi, type WasmModule } from './abi.ts';
import { WasmUnavailable, type FallbackReason } from './fallback.ts';
import { checkOutput, type CheckedRun } from './output.ts';
import { encodeRequest, type RunRequest } from './request.ts';

/** Largest bundle the loader reads: the budget is 150 KB gzipped, and 2 MiB raw is generous. */
export const MODULE_MAX_BYTES = 2 * 1024 * 1024;

/** The part of `fetch` the loader uses. */
export type FetchLike = (
  url: string,
  init: { credentials: 'omit'; redirect: 'error'; cache: 'default' },
) => Promise<{
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  arrayBuffer(): Promise<ArrayBuffer>;
}>;

/** The browser features the loader depends on. A test replaces them; by default the globals. */
export interface LoaderEnv {
  readonly webAssembly?: WasmApi | undefined;
  readonly fetch?: FetchLike | undefined;
  /**
   * Run `callback` when the browser is idle, supplied by the shell. The player itself starts no
   * timer and no idle callback (`test/source-rules.test.ts`); without it `preloadWhenIdle` does
   * nothing and the first re-run loads the module.
   */
  readonly whenIdle?: ((callback: () => void) => void) | undefined;
}

export interface LoaderOptions {
  /** The hashed bundle address for a curriculum module, from the build manifest (P0-51). */
  readonly url: (module: string) => string;
  /** The page's origin, such as `https://example.org`: the only origin a bundle may come from. */
  readonly origin: string;
  readonly env?: LoaderEnv;
}

/** Where one module stands. */
export type LoadState =
  | { readonly status: 'idle' }
  | { readonly status: 'loading' }
  | { readonly status: 'ready' }
  | { readonly status: 'unavailable'; readonly reason: FallbackReason };

interface Globals {
  WebAssembly?: WasmApi;
  fetch?: FetchLike;
}

function unavailable(reason: FallbackReason, message: string): WasmUnavailable {
  return new WasmUnavailable(reason, message);
}

/** A compile error that comes from the Content Security Policy rather than from the bytes. */
function isBlockedByPolicy(error: unknown): boolean {
  if (error instanceof EvalError) return true;
  const message = error instanceof Error ? error.message : '';
  return /content security policy|csp|unsafe-eval|wasm-eval/i.test(message);
}

export class WasmLoader {
  readonly #url: (module: string) => string;
  readonly #origin: string;
  readonly #env: LoaderEnv;
  readonly #engines = new Map<string, Promise<Engine>>();
  readonly #states = new Map<string, LoadState>();

  constructor(options: LoaderOptions) {
    this.#url = options.url;
    this.#origin = options.origin;
    this.#env = options.env ?? {};
  }

  #webAssembly(): WasmApi | undefined {
    return 'webAssembly' in this.#env ? this.#env.webAssembly : (globalThis as Globals).WebAssembly;
  }

  #fetch(): FetchLike | undefined {
    return 'fetch' in this.#env ? this.#env.fetch : (globalThis as Globals).fetch;
  }

  /** The state of `module`: `idle` until something asks for it. */
  state(module: string): LoadState {
    return this.#states.get(module) ?? { status: 'idle' };
  }

  /** Forget every module and failure, so the next call loads again. */
  reset(): void {
    this.#engines.clear();
    this.#states.clear();
  }

  /**
   * Start loading `module` when the shell says the browser is idle (`env.whenIdle`). Call it after
   * the first render. Errors are not reported here: the first `run` reports them.
   */
  preloadWhenIdle(module: string): void {
    this.#env.whenIdle?.(() => {
      void this.ensure(module).catch(() => undefined);
    });
  }

  /** The module's address, checked: same origin, http or https. */
  #address(module: string): string {
    let resolved: URL;
    try {
      resolved = new URL(this.#url(module), this.#origin);
    } catch {
      throw unavailable('cross-origin', 'the simulation module has no valid address');
    }
    if (
      (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') ||
      resolved.origin !== new URL(this.#origin).origin
    ) {
      throw unavailable('cross-origin', 'the simulation module is not on this site');
    }
    return resolved.href;
  }

  async #load(module: string): Promise<Engine> {
    const api = this.#webAssembly();
    if (api === undefined) throw unavailable('unsupported', 'WebAssembly is not available');
    const doFetch = this.#fetch();
    if (doFetch === undefined) throw unavailable('fetch-failed', 'fetch is not available');
    const url = this.#address(module);
    let bytes: Uint8Array;
    try {
      const response = await doFetch(url, {
        credentials: 'omit',
        redirect: 'error',
        cache: 'default',
      });
      if (!response.ok) throw new Error(`HTTP ${String(response.status)}`);
      const length = Number(response.headers.get('content-length') ?? '0');
      if (length > MODULE_MAX_BYTES) throw new Error('too large');
      const buffer = await response.arrayBuffer();
      if (buffer.byteLength === 0 || buffer.byteLength > MODULE_MAX_BYTES) {
        throw new Error('wrong size');
      }
      bytes = new Uint8Array(buffer);
    } catch {
      throw unavailable('fetch-failed', 'the simulation module could not be fetched');
    }
    let compiled: WasmModule;
    try {
      compiled = await api.compile(bytes);
    } catch (error) {
      throw isBlockedByPolicy(error)
        ? unavailable('blocked', 'the page does not allow WebAssembly to be compiled')
        : unavailable('instantiate-failed', 'the simulation module did not compile');
    }
    try {
      return await Engine.open(api, compiled);
    } catch (error) {
      if (error instanceof PlayerError && error.code === 'wasm-bad-module') {
        throw unavailable('bad-module', error.message);
      }
      throw isBlockedByPolicy(error)
        ? unavailable('blocked', 'the page does not allow WebAssembly to run')
        : unavailable('instantiate-failed', 'the simulation module did not start');
    }
  }

  /** After a trap or an ABI break: never reuse that instance. The failure is remembered. */
  #retire(module: string): void {
    const failure = Promise.reject(
      unavailable('bad-module', 'the simulation module failed and was stopped'),
    );
    failure.catch(() => undefined);
    this.#engines.set(module, failure);
    this.#states.set(module, { status: 'unavailable', reason: 'bad-module' });
  }

  /** The engine for `module`, loading it once. A failure is remembered. */
  ensure(module: string): Promise<Engine> {
    let engine = this.#engines.get(module);
    if (engine === undefined) {
      this.#states.set(module, { status: 'loading' });
      engine = this.#load(module).then(
        (ready) => {
          this.#states.set(module, { status: 'ready' });
          return ready;
        },
        (error: unknown) => {
          const reason = error instanceof WasmUnavailable ? error.reason : 'instantiate-failed';
          this.#states.set(module, { status: 'unavailable', reason });
          throw error;
        },
      );
      this.#engines.set(module, engine);
    }
    return engine;
  }

  /**
   * One re-run: build the request, cross the boundary once, check the result. The result's
   * `text` is the exact bytes of the module's trace, for comparison with a golden file.
   * @throws WasmUnavailable, PlayerError (`wasm-bad-module`, `wasm-bad-output`, `run-refused`),
   *   or `invalid-call` / `invalid-money` for a request the loader will not send.
   */
  async run(module: string, request: RunRequest): Promise<CheckedRun> {
    // A bad request is the caller's error and fails before anything is loaded.
    const bytes = encodeRequest(request);
    const engine = await this.ensure(module);
    const seed = typeof request.seed === 'bigint' ? request.seed.toString() : request.seed;
    try {
      return checkOutput(engine.call(bytes), { model: request.model, seed });
    } finally {
      if (engine.dead) this.#retire(module);
    }
  }
}
