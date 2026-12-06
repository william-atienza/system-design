// The reading of a quantity invariant (P1-22, ruling 1 of wave 2): an at-most violation reads as
// passing the limit with the amount as measured, never "N of M" or an overrun; holding keeps
// "110 of 500 ms"; an exact quantity keeps expected and the gap.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quantityReading, quantitySentence, type InvariantAmounts } from './quantity.ts';

const ms = (qty: string) => ({ qty, unit: 'milliseconds' });
const at = (measured: string, expected: string, discrepancy: string): InvariantAmounts =>
  ({
    measured: ms(measured),
    expected: ms(expected),
    discrepancy: ms(discrepancy),
    bound: 'at-most',
  }) as InvariantAmounts;

void test('an at-most violation reads as past the limit, measured as measured', () => {
  for (const [p, line] of [
    [at('501', '500', '1'), 'Past the 500 ms limit (501 ms measured).'],
    [at('1160', '500', '660'), 'Past the 500 ms limit (1 160 ms measured).'],
    [at('610', '500', '110'), 'Past the 500 ms limit (610 ms measured).'],
  ] as const) {
    const r = quantityReading(p);
    assert.ok(r);
    assert.equal(r.detail, line);
    assert.equal(quantitySentence('reply in budget', p), `reply in budget: violated. ${line}`);
    assert.doesNotMatch(`${r.value} ${r.detail}`, /\d of \d|over by/);
  }
});

void test('an at-most quantity that holds keeps "110 of 500 ms"', () => {
  assert.equal(quantityReading(at('110', '500', '0'))?.value, '110 of 500 ms');
});

void test('an exact quantity keeps the expected amount and the gap', () => {
  const p = { measured: ms('45'), expected: ms('0'), discrepancy: ms('45') } as InvariantAmounts;
  assert.equal(quantityReading(p)?.detail, '45 ms, expected 0 ms (+45 ms).');
});
