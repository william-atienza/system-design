// The player's currency table mirrors the engine's pinned ISO 4217 table, so the player formats
// every currency the engine can put in a 1.0 trace (review B1 on #83). Like the motion-token drift
// test, this fails when the two sources differ.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CURRENCY_EXPONENT, formatAmount, parseMoney } from '../src/money.ts';
import { Player } from '../src/player/player.ts';
import { clone, example } from './helpers.ts';

const source = readFileSync(
  new URL('../../../crates/sim-core/src/money/iso4217.rs', import.meta.url),
  'utf8',
);

function engineTable(): [string, number][] {
  const start = source.indexOf('pub const TABLE');
  const end = source.indexOf('];', start);
  assert.ok(start >= 0 && end > start, 'iso4217.rs still declares TABLE');
  return [...source.slice(start, end).matchAll(/\("([A-Z]{3})",\s*(\d+)\)/g)].map((m) => [
    m[1] ?? '',
    Number(m[2]),
  ]);
}

void test('the currency table equals the engine table, code for code and in order', () => {
  const engine = engineTable();
  assert.ok(engine.length > 100);
  assert.deepEqual(Object.entries(CURRENCY_EXPONENT), engine);
});

void test('codes with no minor unit stay refused, as in the engine', () => {
  for (const code of ['XAU', 'XXX', 'XTS', 'XDR', 'ANG', 'HRK', 'eur', '']) {
    assert.throws(() => parseMoney('100', code), RangeError, code);
  }
});

void test('CHF and CAD amounts parse and format', () => {
  assert.equal(formatAmount(parseMoney('1205', 'CHF')), '12.05 CHF');
  assert.equal(formatAmount(parseMoney('-50', 'CAD')), '−0.50 CAD');
});

void test('a 1.0 trace in CHF or CAD loads and plays to the end', async () => {
  for (const code of ['CHF', 'CAD']) {
    const trace = clone(example('idempotent-retry.json'));
    const text = JSON.stringify(trace).replace(/"EUR"/g, JSON.stringify(code));
    assert.notEqual(text, JSON.stringify(trace), 'the example has EUR amounts to replace');
    const player = new Player();
    player.loadTrace(JSON.parse(text) as typeof trace);
    await player.play();
    assert.equal(player.position, player.stepCount, code);
  }
});
