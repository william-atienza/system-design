// A typed wrapper over the raw pointer-and-length ABI of the simulation module (ADR-002 rule 5,
// docs/wasm-abi.md). One call crosses the boundary once: write the request into exported memory,
// call `run`, copy the result out, free both buffers. The module has no imports and never calls
// back. Nothing here reads the DOM, so it also runs in Node.
//
// The wrapper declares the few types it needs instead of using the `WebAssembly` globals' types,
// so a test can stand in for the whole API.
import { ERROR_TEXT, PlayerError } from '../errors.ts';

/** The exports of ADR-002 rule 5, and no others. */
export const ABI_EXPORTS = ['alloc', 'dealloc', 'memory', 'run', 'version'] as const;
/** The trace schema major version this wrapper speaks: `version() >> 16`. */
export const ABI_MAJOR = 1;
/** Largest request, in bytes (the contract's 64 KiB). The module refuses a larger buffer anyway. */
export const REQUEST_MAX_BYTES = 64 * 1024;
/** Largest result, in bytes (the contract's 16 MiB trace limit). */
export const RESULT_MAX_BYTES = 16 * 1024 * 1024;

/** The part of a `WebAssembly.Module` the wrapper looks at. */
export type WasmModule = object;

/** The part of the `WebAssembly` namespace the loader uses. */
export interface WasmApi {
  compile(bytes: Uint8Array): Promise<WasmModule>;
  instantiate(module: WasmModule, imports: object): Promise<{ exports: unknown }>;
  /** The `WebAssembly.Memory` constructor, to check what the module calls its memory. */
  Memory?: abstract new (...args: never[]) => unknown;
  Module: {
    imports(module: WasmModule): { module: string; name: string; kind: string }[];
    exports(module: WasmModule): { name: string; kind: string }[];
  };
}

interface RawExports {
  memory: { buffer: ArrayBufferLike };
  alloc(len: number): number;
  dealloc(ptr: number, len: number): void;
  run(ptr: number, len: number): bigint;
  version(): number;
}

function badModule(message: string): PlayerError {
  return new PlayerError('wasm-bad-module', message);
}

/** What each export must be: its kind in the module and, for a function, its parameter count. */
const SHAPE: Readonly<Record<(typeof ABI_EXPORTS)[number], { kind: string; params?: number }>> = {
  alloc: { kind: 'function', params: 1 },
  dealloc: { kind: 'function', params: 2 },
  memory: { kind: 'memory' },
  run: { kind: 'function', params: 2 },
  version: { kind: 'function', params: 0 },
};

/** Reject a module that declares an import or whose exports are not exactly the ABI's. */
export function checkModule(api: WasmApi, module: WasmModule): void {
  const imports = api.Module.imports(module);
  if (imports.length > 0) {
    throw badModule(ERROR_TEXT ? 'the simulation module declares imports; it must have none' : '');
  }
  const exported = api.Module.exports(module);
  const names = exported.map((e) => e.name).sort();
  if (names.join() !== [...ABI_EXPORTS].join()) {
    throw badModule(
      ERROR_TEXT ? `the simulation module exports ${names.join(', ')}, not the ABI's five` : '',
    );
  }
  for (const e of exported) {
    const want = SHAPE[e.name as keyof typeof SHAPE].kind;
    if (e.kind !== want) {
      throw badModule(
        ERROR_TEXT ? `the simulation module's ${e.name} is a ${e.kind}, not a ${want}` : '',
      );
    }
  }
}

/** A module instantiated with an empty import object. */
export class Engine {
  readonly #x: RawExports;
  #dead = false;

  private constructor(x: RawExports) {
    this.#x = x;
  }

  /**
   * Whether the module trapped or broke the ABI during a call. Its heap may be corrupt, so a dead
   * engine refuses every later call and the loader replaces it with a remembered failure.
   */
  get dead(): boolean {
    return this.#dead;
  }

  /** Check, instantiate with no imports, and check the exports and `version()`. */
  static async open(api: WasmApi, module: WasmModule): Promise<Engine> {
    checkModule(api, module);
    const instance = await api.instantiate(module, {});
    const x = instance.exports as RawExports;
    for (const [name, params] of [
      ['alloc', 1],
      ['dealloc', 2],
      ['run', 2],
      ['version', 0],
    ] as const) {
      const fn = (x as unknown as Record<string, unknown>)[name];
      if (typeof fn !== 'function' || fn.length !== params) {
        throw badModule(
          ERROR_TEXT
            ? `the simulation module's ${name} is not a function of ${String(params)} arguments`
            : '',
        );
      }
    }
    const memory = (x as unknown as { memory?: { buffer?: unknown } }).memory;
    if (
      typeof memory !== 'object' ||
      !(memory.buffer instanceof ArrayBuffer) ||
      (api.Memory !== undefined && !(memory instanceof api.Memory))
    ) {
      throw badModule(
        ERROR_TEXT ? "the simulation module's memory is not a WebAssembly memory" : '',
      );
    }
    const version = x.version();
    if (!Number.isInteger(version) || version >>> 16 !== ABI_MAJOR) {
      throw badModule(
        ERROR_TEXT
          ? `the simulation module speaks trace version ${String(version >>> 16)}.${String(version & 0xffff)}, not ${String(ABI_MAJOR)}.x`
          : '',
      );
    }
    return new Engine(x);
  }

  /** The module's trace schema version, `[major, minor]`. */
  version(): [number, number] {
    const v = this.#x.version();
    return [v >>> 16, v & 0xffff];
  }

  /**
   * One run: the request's UTF-8 bytes in, the result's UTF-8 bytes out (a trace, or an error
   * object). The result is copied out of the module's memory and both buffers are freed, on
   * every path. The pointer and length are checked against the memory before they are read.
   *
   * A hostile or broken module never throws anything but a `PlayerError` from here: a trap
   * (`RuntimeError`), a `RangeError` or a `TypeError` from a mistyped export becomes
   * `wasm-bad-module`, and the engine is marked dead so no later call reuses its heap. A result
   * pointer or length outside the memory (or no result) retires the engine too.
   */
  call(request: Uint8Array): Uint8Array {
    if (this.#dead)
      throw badModule(ERROR_TEXT ? 'the simulation module stopped after an earlier failure' : '');
    if (request.length === 0 || request.length > REQUEST_MAX_BYTES) {
      throw new PlayerError(
        'run-refused',
        ERROR_TEXT ? 'the request is empty or larger than 64 KiB' : '',
      );
    }
    try {
      return this.#cross(request);
    } catch (error) {
      if (error instanceof PlayerError) {
        if (error.code === 'wasm-bad-module' || error.code === 'wasm-bad-output') this.#dead = true;
        throw error;
      }
      this.#dead = true;
      throw badModule(
        ERROR_TEXT ? 'the simulation module trapped or broke the ABI during a run' : '',
      );
    }
  }

  #cross(request: Uint8Array): Uint8Array {
    const x = this.#x;
    const inPtr = x.alloc(request.length);
    if (inPtr === 0) {
      throw new PlayerError(
        'run-refused',
        ERROR_TEXT ? 'the simulation module could not take the request' : '',
      );
    }
    if (
      !Number.isInteger(inPtr) ||
      inPtr < 0 ||
      inPtr + request.length > x.memory.buffer.byteLength
    ) {
      throw badModule(ERROR_TEXT ? 'alloc returned an address outside the memory' : '');
    }
    // Build the view after `alloc`: growing memory detaches older views.
    new Uint8Array(x.memory.buffer, inPtr, request.length).set(request);
    // `run` owns the input from here and frees it on every path.
    const raw = x.run(inPtr, request.length) as unknown;
    if (typeof raw !== 'bigint')
      throw badModule(ERROR_TEXT ? 'run did not return a 64-bit value' : '');
    // An i64 is signed in JavaScript: read it as unsigned, as the ABI defines it.
    const packed = BigInt.asUintN(64, raw);
    const outPtr = Number(packed >> 32n);
    const outLen = Number(packed & 0xffffffffn);
    if (outPtr === 0) {
      throw new PlayerError(
        'wasm-bad-output',
        ERROR_TEXT ? 'the simulation module returned no result' : '',
      );
    }
    try {
      const memory = x.memory.buffer;
      if (outLen === 0 || outLen > RESULT_MAX_BYTES || outPtr + outLen > memory.byteLength) {
        throw new PlayerError(
          'wasm-bad-output',
          ERROR_TEXT
            ? outLen > RESULT_MAX_BYTES
              ? 'the result is larger than 16 MiB'
              : "the result lies outside the module's memory"
            : '',
        );
      }
      return new Uint8Array(memory, outPtr, outLen).slice();
    } finally {
      x.dealloc(outPtr, outLen);
    }
  }
}
