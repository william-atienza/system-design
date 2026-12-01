// Checks the generated contract types (P0-10) against the contract examples.
// The type checks run under `pnpm typecheck`; the runtime checks under `pnpm test`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parseMinorUnits } from './money.ts';
import {
  EVENT_KINDS,
  type WireMoney,
  type Trace,
  type TraceEvent,
} from './generated/trace-v1.ts';

const examples = new URL('../../../docs/contracts/examples/', import.meta.url);

void test('every event kind in the examples is a generated kind', () => {
  const kinds = new Set<string>(EVENT_KINDS);
  for (const file of readdirSync(examples).filter(
    (f) => f.endsWith('.json') && !/^(request|error)-/.test(f),
  )) {
    const trace = JSON.parse(readFileSync(new URL(file, examples), 'utf8')) as {
      events: { kind: string }[];
    };
    for (const e of trace.events) assert.ok(kinds.has(e.kind), `${file}: unknown kind ${e.kind}`);
  }
});

void test('the examples together use every event kind', () => {
  const used = new Set<string>();
  for (const file of readdirSync(examples).filter(
    (f) => f.endsWith('.json') && !/^(request|error)-/.test(f),
  )) {
    const trace = JSON.parse(readFileSync(new URL(file, examples), 'utf8')) as {
      events: { kind: string }[];
    };
    for (const e of trace.events) used.add(e.kind);
  }
  assert.deepEqual(
    [...EVENT_KINDS].filter((k) => !used.has(k)),
    [],
  );
});

// Type-level checks: these lines fail `tsc` if the generated types loosen.
const eur: WireMoney = { minor: parseMinorUnits('12000'), currency: 'EUR' };
const asNumber: WireMoney = {
  // @ts-expect-error money minor units are never a JS number
  // eslint-disable-next-line no-restricted-syntax -- deliberate: proves the type rejects a number
  minor: 12000,
  currency: 'EUR',
};
const asPlain: WireMoney = {
  // @ts-expect-error a plain string is not MinorUnits; only parseMinorUnits makes one
  minor: '12000',
  currency: 'EUR',
};
const send: TraceEvent = {
  seq: 0,
  t: 0,
  kind: 'send',
  actor: 'client',
  edge: 'client-to-api',
  payload: { msg: 'm1', op: 'pay', amount: eur },
};
const badReceive: TraceEvent = {
  seq: 1,
  t: 1,
  kind: 'receive',
  actor: 'api',
  edge: 'client-to-api',
  payload: {
    msg: 'm1',
    // @ts-expect-error a receive carries no amount
    amount: eur,
  },
};
const trace: Trace = {
  schema_version: '1.0',
  model: 'toy',
  scenario: 'happy-path',
  // @ts-expect-error the seed is a branded decimal string, never a number
  seed: 42,
  faults: [],
  actors: [],
  edges: [],
  events: [send],
};
void test('the type-level fixtures exist at runtime', () => {
  assert.equal([asNumber, asPlain, badReceive, trace].length, 4);
});
