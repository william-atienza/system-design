// What the module returns is untrusted (S7, "Tampered or hostile trace input"). Before the
// scheduler sees it, the bytes are checked: size, UTF-8, JSON, nesting depth, plain integers,
// no `__proto__` key, no hidden character in any string (issue #89), then the trace checks of
// the scheduler. An error object becomes a typed `run-refused` error. The result must also be
// the run that was asked for: same model and seed.
//
// A duplicate key is not detectable after `JSON.parse` (the last value wins); the module's own
// writer never writes one, and `tools/wasm/parity.mjs` runs the contract checker on its output.
import { ERROR_TEXT, PlayerError } from '../errors.ts';
import { checkTrace } from '../scheduler/trace-check.ts';
import { forbiddenCharIn } from '../scheduler/text-rule.ts';
import type { Trace } from '../types/index.ts';
import { RESULT_MAX_BYTES } from './abi.ts';

const DEPTH_MAX = 10;
const MESSAGE_MAX = 256;

function bad(message: string, path = ''): PlayerError {
  return new PlayerError('wasm-bad-output', message, path);
}

/**
 * Every number token outside a string must be a plain integer: no fraction, no exponent, no `-0`
 * (`JSON.parse` would turn `1e2` into 100 and hide it). Linear in the text.
 */
function plainNumbers(text: string): boolean {
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (inString) {
      if (c === 0x5c) i++;
      else if (c === 0x22) inString = false;
    } else if (c === 0x22) {
      inString = true;
    } else if (c === 0x2d || (c >= 0x30 && c <= 0x39)) {
      let end = i + 1;
      while (end < text.length && /[0-9.eE+-]/.test(text.charAt(end))) end++;
      if (!/^-?(0|[1-9][0-9]*)$/.test(text.slice(i, end)) || text.slice(i, end) === '-0')
        return false;
      i = end - 1;
    }
  }
  return true;
}

/** Walk a parsed document: depth, integers, own `__proto__`, hidden characters. */
function scan(value: unknown, depth: number, path: string): void {
  if (depth > DEPTH_MAX) throw bad(ERROR_TEXT ? 'nesting is deeper than 10' : '', path);
  if (typeof value === 'string') {
    const hidden = forbiddenCharIn(value);
    if (hidden !== undefined)
      throw bad(ERROR_TEXT ? `a string has a forbidden character (U+${hidden})` : '', path);
  } else if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || Object.is(value, -0)) {
      throw bad(ERROR_TEXT ? 'a number is not a plain integer' : '', path);
    }
  } else if (Array.isArray(value)) {
    value.forEach((item, n) => {
      scan(item, depth + 1, `${path}/${String(n)}`);
    });
  } else if (typeof value === 'object' && value !== null) {
    if (Object.hasOwn(value, '__proto__')) throw bad(ERROR_TEXT ? 'a __proto__ key' : '', path);
    for (const [key, item] of Object.entries(value)) {
      const hidden = forbiddenCharIn(key);
      if (hidden !== undefined)
        throw bad(ERROR_TEXT ? `a key has a forbidden character (U+${hidden})` : '', path);
      scan(item, depth + 1, `${path}/${key}`);
    }
  } else if (typeof value !== 'boolean' && value !== null) {
    throw bad(ERROR_TEXT ? 'not a JSON value' : '', path);
  }
}

/** The error object's message, if it is safe to show; otherwise a fixed text. */
function refusal(doc: Record<string, unknown>): PlayerError {
  const error = doc['error'];
  const body =
    typeof error === 'object' && error !== null ? (error as Record<string, unknown>) : {};
  const message =
    typeof body['message'] === 'string' && body['message'].length <= MESSAGE_MAX
      ? body['message']
      : 'the engine refused the request';
  const path = typeof body['path'] === 'string' ? body['path'] : undefined;
  return new PlayerError('run-refused', message, path);
}

export interface CheckedRun {
  readonly trace: Trace;
  /** The exact text the module wrote, for a byte-for-byte comparison with a golden trace. */
  readonly text: string;
}

/**
 * Check the module's result for the run asked for (`model`, `seed`), and return the trace.
 * @throws PlayerError `wasm-bad-output`, `run-refused`, or any error of `checkTrace`.
 */
export function checkOutput(
  bytes: Uint8Array,
  expect: { model: string; seed: string },
): CheckedRun {
  if (bytes.length > RESULT_MAX_BYTES)
    throw bad(ERROR_TEXT ? 'the result is larger than 16 MiB' : '');
  let text: string;
  let doc: unknown;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    doc = JSON.parse(text);
  } catch {
    throw bad(ERROR_TEXT ? 'the result is not valid UTF-8 JSON' : '');
  }
  if (typeof doc !== 'object' || doc === null || Array.isArray(doc)) {
    throw bad(ERROR_TEXT ? 'the result is not a JSON object' : '');
  }
  if (!plainNumbers(text)) throw bad(ERROR_TEXT ? 'a number is not a plain integer' : '');
  scan(doc, 1, '');
  const record = doc as Record<string, unknown>;
  if (Object.hasOwn(record, 'error')) throw refusal(record);
  const trace = doc as Trace;
  try {
    checkTrace(trace);
  } catch (error) {
    // The module's result is not a trace the player can read: a fallback case, never a throw. The
    // scheduler's own message and path are kept, but the error is the loader's.
    if (error instanceof PlayerError) {
      throw new PlayerError('wasm-bad-output', error.message, error.path);
    }
    throw bad(ERROR_TEXT ? 'the result is not a trace' : '');
  }
  if (trace.model !== expect.model || trace.seed !== expect.seed) {
    throw bad(ERROR_TEXT ? 'the result is not the run that was asked for' : '');
  }
  return { trace, text };
}
