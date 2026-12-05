// The simulation loader's public surface (P0-29). See docs/player-architecture.md, "Simulation loader".
export { ABI_EXPORTS, Engine, REQUEST_MAX_BYTES, RESULT_MAX_BYTES, checkModule } from './abi.ts';
export type { WasmApi, WasmModule } from './abi.ts';
export { NOTICES, WasmUnavailable, reasonOf, rerunOrDefault } from './fallback.ts';
export type { FallbackReason, Rerun } from './fallback.ts';
export { MODULE_MAX_BYTES, WasmLoader } from './loader.ts';
export type { DigestApi, FetchLike, LoadState, LoaderEnv, LoaderOptions } from './loader.ts';
export { checkOutput } from './output.ts';
export type { CheckedRun } from './output.ts';
export { encodeRequest } from './request.ts';
export type { FaultSpec, ParamValue, RunRequest } from './request.ts';
