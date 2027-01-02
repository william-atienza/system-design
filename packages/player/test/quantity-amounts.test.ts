// Trace contract 1.1 (ADR-002, issue #156 slice 1): an invariant's measured, expected and
// discrepancy may be a quantity with a unit. The player's trace check accepts it, every trace
// written before 1.1 still checks, and the text views name the unit. The invariant bar draws a
// quantity with its unit (slice 2, P1-22): the text views and the bar agree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { checkTrace, TRACE_SCHEMA_MINOR } from '../src/scheduler/trace-check.ts';
import { buildTimeline } from '../src/scheduler/timeline.ts';
import { barState } from '../src/invariant-bar/state.ts';
import { sentenceFor } from '../src/a11y/sentences.ts';
import { violationsIn } from '../src/a11y/live.ts';
import { formatWireAmount } from '../src/money.ts';
import { isPlayerError } from '../src/errors.ts';
import type { Trace, TraceEvent } from '../src/types/index.ts';
import { clone, example, traceExamples } from './helpers.ts';

const lessons = new URL('../../../lessons/', import.meta.url);

/** Every committed golden trace, by path. */
function goldens(): [string, Trace][] {
  const out: [string, Trace][] = [];
  for (const dir of readdirSync(lessons, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const golden = new URL(`${dir.name}/golden/`, lessons);
    let files: string[];
    try {
      files = readdirSync(golden).filter((f) => f.endsWith('.snap.json'));
    } catch {
      continue;
    }
    for (const f of files.sort()) {
      out.push([`${dir.name}/${f}`, JSON.parse(readFileSync(new URL(f, golden), 'utf8')) as Trace]);
    }
  }
  return out;
}

/**
 * The trace version that each lesson's goldens say, by lesson folder, or by folder and run
 * where the runs are different. A trace says the lowest
 * version that has what it uses: 1.1 for a quantity amount, 1.2 for an at-most bound, 1.3 for
 * message content. A new lesson adds one line. A folder that is not here must say 1.0.
 */
const goldenVersions = new Map<string, string>([
  ['toy-request-response', '1.0'],
  ['a1-anatomy-of-a-payment-request', '1.3'],
  ['a2-timeouts-retries-unknown-outcome', '1.3'],
  ['b1-idempotency-keys', '1.3'],
  ['b2-money-types-double-entry-ledger', '1.0'],
  ['b5-holds-and-available-balance', '1.0'],
  ['c1-replication-and-rpo', '1.1'],
  ['c2-consistency-for-balances', '1.1'],
  ['c4-caching-what-must-never-be-cached', '1.2'],
  ['d1-dual-writes-outbox-cdc', '1.1'],
  ['d2-queues-and-logs', '1.1'],
  ['d3-saga-for-transfers', '1.1'],
  ['d4-inbox-idempotent-consumer', '1.3'],
  ['d7-data-formats', '1.1'],
  ['e2-rate-limiting-open-banking', '1.1'],
  ['e1-circuit-breaker-bulkhead', '1.1'],
  // A refusal has message content, and the other runs of E3 have no refusal.
  ['e3-backpressure-and-load-shedding', '1.1'],
  ['e3-backpressure-and-load-shedding/shed-reads-first', '1.3'],
  ['e3-backpressure-and-load-shedding/shed-slow-ledger', '1.3'],
  ['e5-stand-in-processing', '1.1'],
  ['g1-reconciliation', '1.1'],
  ['g3-active-passive-disaster-recovery', '1.2'],
  ['g4-active-active-regions', '1.1'],
]);

const budget = example('latency-budget.json');

/** The last event of the latency example: answer-latency, violated, in milliseconds. */
function lastPayload(trace: Trace): Record<string, unknown> {
  const last = trace.events[trace.events.length - 1];
  assert.equal(last?.kind, 'invariant');
  return last.payload;
}

function withLast(trace: Trace, change: (p: Record<string, unknown>) => void): Trace {
  const t = clone(trace);
  change(lastPayload(t));
  return t;
}

void test('this player reads trace 1.2', () => {
  assert.equal(TRACE_SCHEMA_MINOR, 2);
});

void test('every trace written before 1.1 still checks and schedules', () => {
  const all = goldens();
  assert.ok(all.length >= 10, `found ${String(all.length)} goldens`);
  for (const [name, trace] of all) {
    const folder = name.slice(0, name.indexOf('/'));
    const run = `${folder}/${name.slice(name.lastIndexOf('/') + 1).replace(/\..*$/, '')}`;
    const version = goldenVersions.get(run) ?? goldenVersions.get(folder) ?? '1.0';
    assert.equal(trace.schema_version, version, name);
    assert.doesNotThrow(() => checkTrace(trace), name);
  }
  for (const name of traceExamples()) {
    const trace = example(name);
    if (trace.schema_version !== '1.0') continue;
    assert.doesNotThrow(() => buildTimeline({ trace }), name);
  }
});

void test('quantity amounts check in a 1.1 trace', () => {
  assert.equal(budget.schema_version, '1.1');
  const checked = checkTrace(budget);
  assert.deepEqual(checked.version, { major: 1, minorVersion: 1 });
  assert.deepEqual(lastPayload(budget).discrepancy, { qty: '45', unit: 'milliseconds' });
});

void test('a quantity amount in a 1.0 trace is refused', () => {
  assert.throws(
    () => checkTrace({ ...budget, schema_version: '1.0' }),
    (e: unknown) => isPlayerError(e, 'invalid-trace') && /need trace version 1\.1/.test(e.message),
  );
});

void test('invariant amounts are all money or all quantities in one unit', () => {
  const cases: [string, (p: Record<string, unknown>) => void, RegExp][] = [
    [
      'money and quantity',
      (p) => (p.expected = { minor: '0', currency: 'EUR' }),
      /all money or all quantities/,
    ],
    ['two units', (p) => (p.expected = { qty: '0', unit: 'seconds' }), /share one unit/],
    ['qty as a number', (p) => (p.measured = { qty: 45, unit: 'milliseconds' }), /quantity/],
    [
      'qty with a leading zero',
      (p) => (p.measured = { qty: '045', unit: 'milliseconds' }),
      /quantity/,
    ],
    ['negative zero', (p) => (p.measured = { qty: '-0', unit: 'milliseconds' }), /quantity/],
    ['unit not a slug', (p) => (p.measured = { qty: '45', unit: 'Milli Seconds' }), /slug/],
  ];
  for (const [name, change, message] of cases) {
    assert.throws(
      () => checkTrace(withLast(budget, change)),
      (e: unknown) => isPlayerError(e, 'invalid-trace') && message.test(e.message),
      name,
    );
  }
});

void test('the text views name the unit, and the bar draws the quantity', () => {
  const t = buildTimeline({ trace: budget });
  const last = budget.events[budget.events.length - 1] as TraceEvent;
  const sentence = sentenceFor(t, last);
  assert.ok(sentence);
  assert.equal(sentence.text, 'answer latency: violated. 45 ms, expected 0 ms (+45 ms).');
  const step = t.steps.findIndex((s) => last.seq >= s.first && last.seq < s.end);
  const live = violationsIn(t, step).find((v) => v.seq === last.seq);
  assert.equal(live?.text, 'answer latency: violated. 45 ms, expected 0 ms (+45 ms).');
  // INV-11 for a quantity: the row's value line has the same amounts, in its unit.
  const cell = barState(t, t.frames.length - 1).items[0];
  assert.equal(cell?.status, 'violated');
  assert.equal(cell.line, 'Violated \u00b7 45 ms, expected 0 ms (+45 ms)');
  assert.equal(cell.gauge, null, 'an expected value of zero has no gauge');
});

void test('a quantity is written with grouped digits, a true minus and its unit in words', () => {
  assert.equal(formatWireAmount({ qty: '110', unit: 'milliseconds' }), '110 milliseconds');
  assert.equal(
    formatWireAmount({ qty: '-1500', unit: 'milliseconds' }),
    '\u22121\u202f500 milliseconds',
  );
  assert.equal(formatWireAmount({ qty: '3', unit: 'retry-attempts' }), '3 retry attempts');
  // The plural is on the noun, before "per" (K-27).
  const rate = 'payments-per-second';
  assert.equal(formatWireAmount({ qty: '1', unit: rate }), '1 payment per second');
  assert.equal(formatWireAmount({ qty: '186', unit: rate }), '186 payments per second');
  assert.equal(formatWireAmount({ minor: '12000', currency: 'EUR' }), '120.00 EUR');
});
