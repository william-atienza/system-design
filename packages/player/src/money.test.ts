import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareMinorUnits, formatMinorUnits, parseMinorUnits } from './money.ts';

void test('parses canonical integer strings only', () => {
  assert.equal(parseMinorUnits('0'), '0');
  assert.equal(parseMinorUnits('-1050'), '-1050');
  assert.equal(parseMinorUnits('900719925474099312345'), '900719925474099312345');
  for (const bad of ['', '-0', '01', '1.5', '1e3', ' 1', '+1', '0x10', 'NaN']) {
    assert.throws(() => parseMinorUnits(bad), RangeError, bad);
  }
});

void test('compares beyond the safe-integer range without rounding', () => {
  const a = parseMinorUnits('9007199254740993');
  const b = parseMinorUnits('9007199254740992');
  assert.equal(compareMinorUnits(a, b), 1);
  assert.equal(compareMinorUnits(b, a), -1);
  assert.equal(compareMinorUnits(a, a), 0);
});

void test('formats with fixed minor-unit digits', () => {
  assert.equal(formatMinorUnits(parseMinorUnits('1050'), 2), '10.50');
  assert.equal(formatMinorUnits(parseMinorUnits('-5'), 2), '-0.05');
  assert.equal(formatMinorUnits(parseMinorUnits('0'), 2), '0.00');
  assert.equal(formatMinorUnits(parseMinorUnits('1234'), 0), '1234');
  assert.throws(() => formatMinorUnits(parseMinorUnits('1'), 2.5), RangeError);
});
