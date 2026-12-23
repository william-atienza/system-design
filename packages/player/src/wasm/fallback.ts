// What the learner sees when a re-run cannot happen. The default trace, compiled at build time,
// always plays: the first frame and default playback never wait for WASM (P0-29). Each way the
// simulation module can be unavailable is one `FallbackReason`, and each has a short,
// non-blocking notice.
import { isPlayerError, PlayerError } from '../errors.ts';
import type { Trace } from '../types/index.ts';
import type { RunRequest } from './request.ts';

/** Why a re-run is not possible. */
export type FallbackReason =
  /** This browser has no WebAssembly. */
  | 'unsupported'
  /** The bundle could not be fetched (network error, 404, wrong size, redirect). */
  | 'fetch-failed'
  /** The bundle was fetched but would not compile or instantiate. */
  | 'instantiate-failed'
  /** The page's Content Security Policy forbids compiling WebAssembly. */
  | 'blocked'
  /** The bundle breaks the ABI: an import, a wrong export list, a wrong version. */
  | 'bad-module'
  /** The bundle's address is not on this page's origin. */
  | 'cross-origin'
  /** The module ran but its result was refused by the player's checks. */
  | 'bad-output'
  /** The engine refused the request (for example an unsupported fault). */
  | 'refused';

/** The `wasm-unavailable` error, with the reason. */
export class WasmUnavailable extends PlayerError {
  readonly reason: FallbackReason;

  constructor(reason: FallbackReason, message: string) {
    super('wasm-unavailable', message);
    this.name = 'WasmUnavailable';
    this.reason = reason;
  }
}

/** The notice for each reason: one plain sentence, no jargon, and the default run stays on screen. */
export const NOTICES: Readonly<Record<FallbackReason, string>> = {
  unsupported: 'This browser cannot run the simulation. You see the default run.',
  'fetch-failed': 'The simulation did not load. You see the default run.',
  'instantiate-failed': 'The simulation did not start. You see the default run.',
  blocked: 'This page does not let the simulation start. You see the default run.',
  'bad-module': 'The simulation file is not valid. You see the default run.',
  'cross-origin': 'The simulation file is not from this site. You see the default run.',
  'bad-output': 'The player cannot use the result of the simulation. You see the default run.',
  refused: 'The simulation rejected this run. You see the default run.',
};

/** What a re-run gave, or why the default run is shown instead. */
export type Rerun =
  | { readonly source: 'wasm'; readonly trace: Trace; readonly text: string }
  | {
      readonly source: 'default';
      readonly trace: Trace;
      readonly reason: FallbackReason;
      /** A short, non-blocking notice for the learner. */
      readonly notice: string;
      /** For a `refused` run, the engine's own words (fixed text, safe to show). */
      readonly detail: string | undefined;
    };

/** The reason a failed re-run maps to, or undefined for an error the caller must handle. */
export function reasonOf(error: unknown): FallbackReason | undefined {
  if (error instanceof WasmUnavailable) return error.reason;
  if (isPlayerError(error, 'wasm-bad-module')) return 'bad-module';
  if (isPlayerError(error, 'wasm-bad-output')) return 'bad-output';
  if (isPlayerError(error, 'run-refused')) return 'refused';
  return undefined;
}

/**
 * Run `request`, or fall back to `defaultTrace` with a notice. Only the failures of the
 * simulation module fall back; a bad request (a number as an amount, a malformed slug) is the
 * caller's bug and is thrown.
 */
export async function rerunOrDefault(
  run: (request: RunRequest) => Promise<{ trace: Trace; text: string }>,
  request: RunRequest,
  defaultTrace: Trace,
): Promise<Rerun> {
  try {
    const { trace, text } = await run(request);
    return { source: 'wasm', trace, text };
  } catch (error) {
    const reason = reasonOf(error);
    if (reason === undefined) throw error;
    return {
      source: 'default',
      trace: defaultTrace,
      reason,
      notice: NOTICES[reason],
      detail: reason === 'refused' && error instanceof PlayerError ? error.message : undefined,
    };
  }
}
