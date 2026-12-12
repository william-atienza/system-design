// Builds the run request of docs/trace-contract.md as UTF-8 bytes (ADR-002 rule 5). Everything a
// caller passes is checked here, before it reaches the module: slugs, the seed as an unsigned
// 64-bit decimal string, text without hidden characters, and money as a canonical minor-unit
// string with a known currency. A JavaScript number is never accepted as an amount or as any
// other value (the contract has no numbers in a request), so a float cannot reach the engine.
// Keys are written in the contract's order, so one request has one spelling.
import { ERROR_TEXT, PlayerError } from '../errors.ts';
import { parseMoney } from '../money.ts';
import { TEXT_MAX, longerThan } from '../scheduler/trace-check.ts';
import { forbiddenCharIn } from '../scheduler/text-rule.ts';
import { REQUEST_MAX_BYTES } from './abi.ts';

/** A parameter or fault-parameter value: text, a flag, null, money, a rate or a quantity. */
export type ParamValue =
  | string
  | boolean
  | null
  | { readonly minor: string; readonly currency: string }
  | { readonly rate: string }
  | { readonly qty: string; readonly unit: string };

/** One fault of the plan (docs/trace-contract.md, "Fault kinds"). */
export interface FaultSpec {
  readonly id: string;
  readonly kind: string;
  readonly target: string;
  readonly params?: Readonly<Record<string, ParamValue>>;
}

/** What to run: the arguments of `run(model, params, faults, seed)`, plus the scenario slug. */
export interface RunRequest {
  readonly model: string;
  readonly scenario: string;
  /** An unsigned 64-bit integer, as a decimal string or a bigint. Never a number. */
  readonly seed: string | bigint;
  readonly params?: Readonly<Record<string, ParamValue>>;
  readonly faults?: readonly FaultSpec[];
}

const SLUG = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const INT_STRING = /^(0|-?[1-9][0-9]*)$/;
const RATE = /^-?(0|[1-9][0-9]*)(\.[0-9]{1,18})?$/;
const U64_MAX = 18446744073709551615n;
const FIELDS_MAX = 32;
const FAULTS_MAX = 32;

function bad(
  message: string,
  path: string,
  code: 'invalid-call' | 'invalid-money' = 'invalid-call',
) {
  return new PlayerError(code, message, path);
}

function slug(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.length > 64 || !SLUG.test(value)) {
    throw bad(ERROR_TEXT ? 'not a slug' : '', path);
  }
  return value;
}

function textValue(value: string, path: string): string {
  if (longerThan(value, TEXT_MAX))
    throw bad(ERROR_TEXT ? `text is longer than ${String(TEXT_MAX)} characters` : '', path);
  const hidden = forbiddenCharIn(value);
  if (hidden !== undefined)
    throw bad(ERROR_TEXT ? `text contains a forbidden character (U+${hidden})` : '', path);
  return value;
}

function intString(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.length > 40 || !INT_STRING.test(value)) {
    throw bad(ERROR_TEXT ? 'not an integer string' : '', path);
  }
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function paramValue(value: unknown, path: string): unknown {
  if (typeof value === 'number' || typeof value === 'bigint') {
    // Numbers have no place in a request: amounts, quantities and rates are strings.
    throw bad(
      ERROR_TEXT
        ? 'a number is not accepted here: write an amount as { minor: "12000", currency: "EUR" }'
        : '',
      path,
      'invalid-money',
    );
  }
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'string') return textValue(value, path);
  if (!isRecord(value)) throw bad(ERROR_TEXT ? 'not a parameter value' : '', path);
  const keys = Object.keys(value).sort().join();
  if (keys === 'currency,minor') {
    const minor = value['minor'];
    const currency = value['currency'];
    if (typeof minor !== 'string' || typeof currency !== 'string') {
      throw bad(
        ERROR_TEXT ? 'money needs a minor-unit string and a currency code' : '',
        path,
        'invalid-money',
      );
    }
    try {
      parseMoney(minor, currency);
    } catch {
      throw bad(
        ERROR_TEXT ? 'not a canonical amount in a supported currency' : '',
        path,
        'invalid-money',
      );
    }
    return { minor, currency };
  }
  if (keys === 'rate') {
    const rate = value['rate'];
    if (typeof rate !== 'string' || rate.length > 40 || !RATE.test(rate) || rate.startsWith('-0')) {
      throw bad(ERROR_TEXT ? 'not a decimal rate string' : '', path);
    }
    return { rate };
  }
  if (keys === 'qty,unit') {
    return {
      qty: intString(value['qty'], `${path}/qty`),
      unit: slug(value['unit'], `${path}/unit`),
    };
  }
  throw bad(ERROR_TEXT ? 'not a money, rate or quantity value' : '', path);
}

function fields(value: unknown, path: string): Record<string, unknown> {
  if (!isRecord(value)) throw bad(ERROR_TEXT ? 'expected an object' : '', path);
  const keys = Object.keys(value);
  if (keys.length > FIELDS_MAX)
    throw bad(ERROR_TEXT ? `at most ${String(FIELDS_MAX)} fields` : '', path);
  const out: Record<string, unknown> = {};
  for (const key of keys) {
    out[slug(key, `${path}/${key}`)] = paramValue(value[key], `${path}/${key}`);
  }
  return out;
}

function seedString(seed: unknown): string {
  const text = typeof seed === 'bigint' ? seed.toString() : seed;
  if (typeof text !== 'string' || text.length > 20 || !/^(0|[1-9][0-9]*)$/.test(text)) {
    throw bad(
      ERROR_TEXT
        ? 'the seed must be an unsigned 64-bit integer string or bigint, not a number'
        : '',
      '/seed',
    );
  }
  if (BigInt(text) > U64_MAX)
    throw bad(ERROR_TEXT ? 'the seed is larger than 64 bits' : '', '/seed');
  return text;
}

/** The request as compact UTF-8 JSON in the contract's key order, or a typed error. */
export function encodeRequest(request: RunRequest): Uint8Array {
  const doc = {
    schema_version: '1.0',
    model: slug(request.model, '/model'),
    scenario: slug(request.scenario, '/scenario'),
    seed: seedString(request.seed),
    params: fields(request.params ?? {}, '/params'),
    faults: (request.faults ?? []).map((f, n) => {
      const at = `/faults/${String(n)}`;
      const params = f.params === undefined ? undefined : fields(f.params, `${at}/params`);
      return {
        id: slug(f.id, `${at}/id`),
        kind: slug(f.kind, `${at}/kind`),
        target: slug(f.target, `${at}/target`),
        ...(params === undefined ? {} : { params }),
      };
    }),
  };
  if (doc.faults.length > FAULTS_MAX) {
    throw bad(ERROR_TEXT ? `at most ${String(FAULTS_MAX)} faults` : '', '/faults');
  }
  const bytes = new TextEncoder().encode(JSON.stringify(doc));
  if (bytes.length > REQUEST_MAX_BYTES)
    throw bad(ERROR_TEXT ? 'the request is larger than 64 KiB' : '', '');
  return bytes;
}
