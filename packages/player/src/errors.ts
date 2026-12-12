// Typed errors of the player core. Every failure the player can foresee is a PlayerError with
// a stable code, never a TypeError from deep inside a reducer, so the shell (and the P0-29
// loader) can fall back to the lesson's default trace instead of crashing.

/** Stable error codes. Adding a code is a minor change to the public API. */
export type PlayerErrorCode =
  /** The trace's major version is not one this player knows (ADR-002 rule 7). */
  | 'unsupported-version'
  /** schema_version is not `major.minor`. */
  | 'invalid-version'
  /** An event kind this player does not know, in a trace of a minor version it knows. */
  | 'unknown-event-kind'
  /** An event names an actor, edge or message that the trace does not declare or send. */
  | 'unknown-reference'
  /** seq does not count up from 0, or t goes down. */
  | 'event-order'
  /** An amount is not a canonical minor-unit string, or its currency is not supported. */
  | 'invalid-money'
  /** The lesson's scene and the trace disagree (an actor or edge missing from the scene). */
  | 'scene-mismatch'
  /** A scene over the limits of NEP-31, PERF-1 or MOT-13. */
  | 'scale-limit'
  /** An animation that changes a property other than transform and opacity (MOT-8). */
  | 'animated-property'
  /** An API call that needs a loaded trace, or a seek outside the steps. */
  | 'invalid-call'
  /** A trace whose shape the player cannot read: a missing payload, a field of the wrong type. */
  | 'invalid-trace'
  /** A lesson whose scene the player cannot read: a missing actor name, a field of the wrong type. */
  | 'invalid-lesson'
  /** The simulation module cannot be used here (P0-29): see `FallbackReason`. The default trace plays. */
  | 'wasm-unavailable'
  /** The module breaks the ABI of ADR-002 rule 5: an import, a missing or extra export, a wrong version. */
  | 'wasm-bad-module'
  /** What the module returned is not a trace the player will read: too large, not JSON, unsafe, invalid. */
  | 'wasm-bad-output'
  /** The engine answered with an error object: it refused the request. `message` and `path` come from it. */
  | 'run-refused';

declare const __SDA_ERROR_CODES_ONLY__: boolean | undefined;

/**
 * Whether error messages are written out. True everywhere but in the site, whose Vite config
 * defines `__SDA_ERROR_CODES_ONLY__` (astro.config.mjs) for `astro build` and `astro dev` alike:
 * there a PlayerError's message is its code, because no page reads a message (the card, the
 * notices and the fallbacks use the code, and the console shows the error and its `code`), and the
 * sentences would be about 1.7 KB of the player's gzip size (P0-84). Node and the tests keep every
 * sentence; to read them in the browser, debug the player through its tests.
 *
 * A message (and a computed `path`) is written `ERROR_TEXT ? \`...\` : ''` so the minifier drops
 * the whole sentence with the dead branch. An empty message means "the code". Three sentences of
 * the WASM loader stay, because the CSP check finds that chunk by them (wasm/loader.ts).
 */
export const ERROR_TEXT: boolean =
  typeof __SDA_ERROR_CODES_ONLY__ === 'undefined' || !__SDA_ERROR_CODES_ONLY__;

export class PlayerError extends Error {
  readonly code: PlayerErrorCode;
  /**
   * Where in the input the problem is, as a JSON Pointer: into the trace, or into the lesson for a
   * scene-limit error that the lesson's scene causes (`/scene/actors`, `/scene/edges`).
   */
  readonly path: string | undefined;

  constructor(code: PlayerErrorCode, message: string, path?: string) {
    super(message === '' ? code : message);
    this.name = 'PlayerError';
    this.code = code;
    this.path = path;
  }
}

/** Narrow an unknown caught value to a PlayerError with an optional code. */
export function isPlayerError(value: unknown, code?: PlayerErrorCode): value is PlayerError {
  return value instanceof PlayerError && (code === undefined || value.code === code);
}

/** Longest part of a trace id quoted in an error message. */
export const ID_TEXT_MAX = 64;

/** A trace id for an error message: quoted, and cut to ID_TEXT_MAX characters. */
export function idText(value: unknown): string {
  const text = typeof value === 'string' ? value : typeof value;
  if (text.length <= ID_TEXT_MAX) return JSON.stringify(text);
  // Never cut a surrogate pair in half.
  const end = /[\uD800-\uDBFF]/.test(text.charAt(ID_TEXT_MAX - 1)) ? ID_TEXT_MAX - 1 : ID_TEXT_MAX;
  return JSON.stringify(`${text.slice(0, end)}…`);
}

/** One JSON Pointer reference token (RFC 6901): `~` is written `~0` and `/` is written `~1`. */
export function pointerToken(token: string): string {
  return token.replace(/~/g, '~0').replace(/\//g, '~1');
}
