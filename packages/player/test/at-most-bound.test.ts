// Trace contract 1.2 (ADR-002, issue #156 slice 2): an invariant on quantities may carry
// `bound: "at-most"`. It holds while measured <= expected, and its discrepancy is the overrun.
// The trace check also re-checks every invariant's arithmetic and status, money included
// (#187): a trace whose numbers do not add up is refused before it reaches the bar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AT_MOST_BOUND_MINOR, checkTrace } from '../src/scheduler/trace-check.ts';
import { buildTimeline } from '../src/scheduler/timeline.ts';
import { isPlayerError } from '../src/errors.ts';
import type { Trace } from '../src/types/index.ts';
import { clone, example } from './helpers.ts';

const bound = example('latency-bound.json');
const money = example('idempotent-retry.json');

/** The payload of the last invariant event of `trace`. */
function lastInvariant(trace: Trace): Record<string, unknown> {
  const found = [...trace.events].reverse().find((e) => e.kind === 'invariant');
  assert.ok(found, 'no invariant event');
  return found.payload;
}

function withLast(trace: Trace, change: (p: Record<string, unknown>) => void): Trace {
  const t = clone(trace);
  change(lastInvariant(t));
  return t;
}

function refused(trace: Trace, message: RegExp, name: string): void {
  assert.throws(
    () => checkTrace(trace),
    (e: unknown) => isPlayerError(e, 'invalid-trace') && message.test(e.message),
    name,
  );
}

const ms = (n: string) => ({ qty: n, unit: 'milliseconds' });

void test('an at-most bound checks and schedules in a 1.2 trace', () => {
  assert.equal(AT_MOST_BOUND_MINOR, 2);
  assert.equal(bound.schema_version, '1.2');
  const checked = checkTrace(bound);
  assert.deepEqual(checked.version, { major: 1, minorVersion: 2 });
  const last = lastInvariant(bound);
  assert.equal(last.bound, 'at-most');
  assert.deepEqual(
    [last.status, last.measured, last.expected, last.discrepancy],
    ['violated', ms('95'), ms('50'), ms('45')],
  );
  assert.doesNotThrow(() => buildTimeline({ trace: bound }));
});

void test('within the bound holds with a zero discrepancy; on the bound holds too', () => {
  const on = withLast(bound, (p) => {
    p.measured = ms('50');
    p.status = 'holds';
    p.discrepancy = ms('0');
  });
  assert.doesNotThrow(() => checkTrace(on));
  const exact = withLast(bound, (p) => (p.bound = 'exact'));
  assert.doesNotThrow(() => checkTrace(exact), '95 - 50 = 45 under the exact rule too');
});

void test('a bound needs 1.2, quantities and a known word', () => {
  refused({ ...clone(bound), schema_version: '1.1' }, /bound needs trace version 1\.2/, '1.1');
  refused(
    withLast(bound, (p) => {
      p.measured = { minor: '95', currency: 'EUR' };
      p.expected = { minor: '50', currency: 'EUR' };
      p.discrepancy = { minor: '45', currency: 'EUR' };
    }),
    /quantity amounts only/,
    'money',
  );
  refused(
    withLast(bound, (p) => (p.bound = 'at-least')),
    /bound must be/,
    'unknown word',
  );
});

void test('the arithmetic and the status are checked again, for every rule', () => {
  const cases: [string, Trace, RegExp][] = [
    [
      'at-most: a signed headroom is not the overrun',
      withLast(bound, (p) => {
        p.measured = ms('40');
        p.discrepancy = ms('-10');
      }),
      /must be the overrun/,
    ],
    [
      'at-most: the bound left out makes 95 against 50 an equality',
      withLast(bound, (p) => {
        p.bound = undefined;
        p.discrepancy = ms('0');
        p.status = 'holds';
      }),
      /discrepancy must equal measured minus expected/,
    ],
    [
      'at-most: violated with a zero overrun',
      withLast(bound, (p) => {
        p.measured = ms('10');
        p.discrepancy = ms('0');
      }),
      /status violated disagrees/,
    ],
    [
      'money: wrong discrepancy',
      withLast(money, (p) => {
        p.discrepancy = { minor: '1', currency: 'EUR' };
      }),
      /discrepancy must equal measured minus expected/,
    ],
    [
      'money: status disagrees',
      withLast(money, (p) => {
        p.status = p.status === 'holds' ? 'violated' : 'holds';
      }),
      /disagrees with discrepancy/,
    ],
    [
      'quantity, exact: status disagrees',
      withLast(example('latency-budget.json'), (p) => (p.status = 'holds')),
      /disagrees with discrepancy/,
    ],
  ];
  for (const [name, trace, message] of cases) refused(trace, message, name);
  // Amounts beyond 2^53 are compared exactly, never as numbers.
  const big = withLast(money, (p) => {
    const huge = '90071992547409930';
    p.measured = { minor: huge, currency: 'EUR' };
    p.expected = { minor: '90071992547409920', currency: 'EUR' };
    p.discrepancy = { minor: '10', currency: 'EUR' };
    p.status = 'violated';
  });
  assert.doesNotThrow(() => checkTrace(big));
  refused(
    withLast(big, (p) => (p.discrepancy = { minor: '11', currency: 'EUR' })),
    /discrepancy must equal/,
    'big money off by one',
  );
});

void test('a newer minor still re-checks a known bound', () => {
  const newer = { ...clone(bound), schema_version: '1.3' };
  assert.doesNotThrow(() => checkTrace(newer));
  refused(
    withLast(newer, (p) => (p.discrepancy = ms('44'))),
    /must be the overrun/,
    'newer minor',
  );
});
