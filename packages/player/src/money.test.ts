import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareMinorUnits, formatMoney, parseMinorUnits, parseMoney } from './money.ts';

void test('parses canonical integer strings only', () => {
  assert.equal(parseMinorUnits('0'), '0');
  assert.equal(parseMinorUnits('-1050'), '-1050');
  assert.equal(parseMinorUnits('900719925474099312345'), '900719925474099312345');
  for (const bad of ['', '-0', '01', '1.5', '1e3', ' 1', '+1', '0x10', 'NaN', '1'.repeat(41)]) {
    assert.throws(() => parseMinorUnits(bad), RangeError, bad);
  }
});

void test('compares beyond the safe-integer range without rounding', () => {
  const a = parseMinorUnits('9007199254740993');
  const b = parseMinorUnits('9007199254740992');
  assert.equal(compareMinorUnits(a, b), 1);
  assert.equal(compareMinorUnits(b, a), -1);
  assert.equal(compareMinorUnits(a, a), 0);
  // Lexical string order would say "100" < "20"; the helper does not.
  assert.equal(compareMinorUnits(parseMinorUnits('100'), parseMinorUnits('20')), 1);
});

void test('formats with the currency exponent (ISO 4217)', () => {
  assert.equal(formatMoney(parseMoney('1050', 'PHP')), '10.50');
  assert.equal(formatMoney(parseMoney('-5', 'USD')), '-0.05');
  assert.equal(formatMoney(parseMoney('0', 'EUR')), '0.00');
  assert.equal(formatMoney(parseMoney('1050', 'JPY')), '1050');
  assert.equal(formatMoney(parseMoney('1050', 'KWD')), '1.050');
  assert.equal(formatMoney(parseMoney('7', 'CLF')), '0.0007');
});

void test('rejects currencies with no pinned exponent', () => {
  for (const bad of ['XXX', 'php', '', 'toString', '__proto__']) {
    assert.throws(() => parseMoney('1', bad), RangeError, bad);
  }
});
