// The T-account and the balance meter (P1-25): leg order, sides, minor-unit formatting in a
// zero-decimal and a three-decimal currency, names, transcripts, both themes, no style attribute.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import {
  EMPTY_T_ACCOUNT,
  postEntry,
  renderTAccount,
  tAccountName,
  tAccountTranscript,
} from '../../src/glyphs/t-account.ts';
import {
  applyPostEntry,
  balanceMeterName,
  balanceMeterTranscript,
  fillLength,
  newBalanceMeter,
  renderBalanceMeter,
  setBalance,
} from '../../src/glyphs/balance-meter.ts';
import { parseMinorUnits, parseMoney } from '../../src/money.ts';
import { serialize } from '../../src/render/svg/serialize.ts';
import { stamp, stampWidth } from '../../src/glyphs/stamps.ts';

const golden = new URL('./golden/', import.meta.url);
const update = process.env['UPDATE_GOLDEN'] === '1';
const pretty = (svg: string) => `${svg.replace(/></g, '>\n<')}\n`;

function check(file: string, actual: string): void {
  const url = new URL(file, golden);
  if (update || !existsSync(url)) {
    if (!update) assert.fail(`missing golden ${file}: run with UPDATE_GOLDEN=1`);
    mkdirSync(golden, { recursive: true });
    writeFileSync(url, actual);
    return;
  }
  assert.equal(actual, readFileSync(url, 'utf8'), `golden ${file} differs`);
}

const leg = (side: string, minor: string, currency: string, account = 'customer-deposit') => ({
  entry: 'e1',
  transfer: 't1',
  account,
  side: side as 'Dr' | 'Cr',
  amount: { minor: parseMinorUnits(minor), currency },
});

void test('legs post one at a time, Dr in the left column and Cr in the right', () => {
  const one = postEntry(EMPTY_T_ACCOUNT, leg('Dr', '12000', 'EUR'));
  const two = postEntry(one, leg('Cr', '12000', 'EUR', 'merchant-payable'));
  assert.equal(EMPTY_T_ACCOUNT.legs.length, 0);
  assert.equal(one.legs.length, 1);
  assert.deepEqual(
    two.legs.map((l) => l.side),
    ['Dr', 'Cr'],
  );
  const svg = serialize(renderTAccount(two));
  const amounts = [...svg.matchAll(/ls-amount" x="([\d.]+)"[^>]*>120\.00 EUR/g)].map((m) =>
    Number(m[1]),
  );
  assert.equal(amounts.length, 2);
  assert.ok((amounts[0] ?? 0) < (amounts[1] ?? 0), 'Dr amount is left of Cr amount');
  assert.throws(() => postEntry(EMPTY_T_ACCOUNT, leg('Debit', '1', 'EUR')), RangeError);
  assert.throws(() => postEntry(EMPTY_T_ACCOUNT, leg('Dr', '1.5', 'EUR')), RangeError);
});

void test('a zero-decimal and a three-decimal currency format from minor units', () => {
  const jpy = postEntry(EMPTY_T_ACCOUNT, leg('Dr', '12000', 'JPY'));
  const kwd = postEntry(EMPTY_T_ACCOUNT, leg('Cr', '12345', 'KWD'));
  assert.deepEqual(tAccountTranscript(jpy), ['Debit 12 000 JPY to customer deposit, entry e1.']);
  assert.deepEqual(tAccountTranscript(kwd), ['Credit 12.345 KWD to customer deposit, entry e1.']);
  const m = newBalanceMeter('ledger', 'cash', parseMoney('1050', 'KWD'));
  assert.match(balanceMeterTranscript(m)[0] ?? '', /1\.050 KWD, 100% of its peak 1\.050 KWD/);
  const y = newBalanceMeter('ledger', 'cash', parseMoney('1050', 'JPY'));
  assert.match(balanceMeterTranscript(y)[0] ?? '', /1\u202f050 JPY/);
});

void test('names and transcripts exist, and a long amount switches to journal form', () => {
  const s = postEntry(EMPTY_T_ACCOUNT, leg('Dr', '12000', 'EUR'));
  assert.match(tAccountName(s), /^T-account, Dr left and Cr right: 1 leg posted$/);
  assert.match(serialize(renderTAccount(s)), /role="img" aria-label="T-account/);
  const big = postEntry(EMPTY_T_ACCOUNT, leg('Dr', '9'.repeat(18), 'EUR'));
  assert.match(serialize(renderTAccount(big)), />AMOUNT</);
  assert.deepEqual(tAccountTranscript(EMPTY_T_ACCOUNT), ['T-account: nothing posted yet.']);
});

const attr = (svg: string, label: string, name: string) =>
  Number(new RegExp(`<text[^>]*${name}="([\\d.]+)"[^>]*>${label}</text>`).exec(svg)?.[1]);

void test('from the fifth leg the hidden count +n is whole, right-aligned and clear of the headers', () => {
  const legs = Array.from({ length: 12 }, (_, i) =>
    leg(i % 2 === 0 ? 'Dr' : 'Cr', '12000', 'EUR', 'customer-deposit'),
  );
  for (const n of [5, 12]) {
    const svg = serialize(renderTAccount(legs.slice(0, n).reduce(postEntry, EMPTY_T_ACCOUNT)));
    const more = `+${String(n - 4)}`;
    assert.match(svg, new RegExp(`ls-table__more"[^>]*text-anchor="end"[^>]*>\\${more}<`));
    const x = attr(svg, `\\${more}`, 'x');
    assert.ok(x <= 352 - 4 && x > 0, 'the count ends inside the SVG');
    assert.ok(x - 8 * more.length >= 4 + 7 * 8, 'it starts after ACCOUNT');
    assert.ok(x < attr(svg, 'Dr', 'x') - 14.4, 'it ends before the Dr column header');
    assert.doesNotMatch(svg, />Cr\+</);
  }
  const four = serialize(renderTAccount(legs.slice(0, 4).reduce(postEntry, EMPTY_T_ACCOUNT)));
  assert.doesNotMatch(four, /ls-table__more/);
});

void test('journal headers are the MON-7 pair ACCOUNT and AMOUNT and do not overlap', () => {
  const big = [leg('Dr', '9'.repeat(18), 'EUR'), leg('Cr', '9'.repeat(18), 'EUR')];
  for (const n of [2, 6]) {
    const legs = Array.from({ length: n }, (_, i) => big[i % 2] ?? leg('Dr', '1', 'EUR'));
    const svg = serialize(renderTAccount(legs.reduce(postEntry, EMPTY_T_ACCOUNT)));
    assert.doesNotMatch(svg, />Side</);
    assert.match(svg, />ACCOUNT</);
    assert.match(svg, />AMOUNT</);
    const accountRight = attr(svg, 'ACCOUNT', 'x') + attr(svg, 'ACCOUNT', 'textLength');
    const headRight = attr(svg, 'AMOUNT', 'x');
    const headLeft = headRight - attr(svg, 'AMOUNT', 'textLength');
    assert.ok(accountRight <= headLeft, 'ACCOUNT ends before AMOUNT starts');
    assert.ok(headRight <= 352 - 4);
  }
});

void test('the meter crossfades by CSS only: old and new layers, no timer, bar by exact maths', () => {
  const start = newBalanceMeter('ledger', 'customer-deposit', parseMoney('20000', 'EUR'));
  assert.doesNotMatch(serialize(renderBalanceMeter(start)), /layer--old|layer--new/);
  const next = applyPostEntry(start, leg('Cr', '5000', 'EUR'), 'Dr');
  assert.equal(next.balance.minor, '15000');
  const svg = serialize(renderBalanceMeter(next));
  assert.match(svg, /ls-meter__layer--old" aria-hidden="true"/);
  assert.match(svg, /ls-meter__layer--new"/);
  assert.equal(fillLength(next.balance, next.peak), 180);
  assert.equal(fillLength(next.peak, next.peak), 240);
  assert.equal(fillLength(parseMoney('-5', 'EUR'), next.peak), 0);
  assert.match(balanceMeterName(next), /^Ledger balance of customer deposit: 150\.00 EUR$/);
  assert.deepEqual(balanceMeterTranscript(next)[1], 'It was 200.00 EUR.');
  assert.throws(() => setBalance(start, parseMoney('1', 'JPY')), RangeError);
  const css = readFileSync(new URL('../../src/styles/glyphs.css', import.meta.url), 'utf8');
  assert.match(css, /animation-duration: var\(--ls-motion-quick\)/);
  const src = ['t-account', 'balance-meter']
    .map((f) => readFileSync(new URL(`../../src/glyphs/${f}.ts`, import.meta.url), 'utf8'))
    .join('\n');
  assert.doesNotMatch(src, /setInterval|setTimeout|requestAnimationFrame/);
});

void test('snapshots in Sheet and Vault; the themes differ only in data-theme; no style attribute', () => {
  const t = [leg('Dr', '12000', 'EUR'), leg('Cr', '12000', 'EUR', 'merchant-payable')].reduce(
    postEntry,
    EMPTY_T_ACCOUNT,
  );
  const m = setBalance(
    newBalanceMeter('available', 'merchant-payable', parseMoney('0', 'EUR')),
    parseMoney('12000', 'EUR'),
  );
  for (const theme of ['sheet', 'vault'] as const) {
    const a = serialize(renderTAccount(t, { theme }));
    const b = serialize(renderBalanceMeter(m, { theme }));
    check(`t-account-${theme}.svg`, pretty(a));
    check(`balance-meter-${theme}.svg`, pretty(b));
    for (const svg of [a, b]) {
      assert.doesNotMatch(svg, /\sstyle\s*=/);
      assert.match(svg, new RegExp(`data-theme="${theme}"`));
    }
  }
  for (const f of ['t-account', 'balance-meter']) {
    const s = readFileSync(new URL(`./golden/${f}-sheet.svg`, import.meta.url), 'utf8');
    const v = readFileSync(new URL(`./golden/${f}-vault.svg`, import.meta.url), 'utf8');
    assert.equal(s.replace('data-theme="sheet"', ''), v.replace('data-theme="vault"', ''));
  }
});

void test('MON-9: a stamp is a pill 16 px high, 16 px wide for one character and 8 px more for each further one', () => {
  const ring = (n: number) => {
    const svg = serialize(stamp(n, 0, 0));
    const attr = (name: string) =>
      Number(new RegExp(`<rect[^>]* ${name}="([\\d.-]+)"`).exec(svg)?.[1]);
    return {
      svg,
      x: attr('x'),
      y: attr('y'),
      width: attr('width'),
      height: attr('height'),
      rx: attr('rx'),
    };
  };
  for (const [n, label, width] of [
    [2, '2', 16],
    [9, '9', 16],
    [10, '10', 24],
    [12, '12', 24],
    [99, '99', 24],
    [100, '99+', 32],
    [999, '99+', 32],
  ] as const) {
    const r = ring(n);
    assert.equal(stampWidth(n), width, label);
    assert.equal(r.width, width, label);
    assert.equal(r.height, 16, label);
    assert.equal(r.rx, 8, `${label}: fully rounded ends`);
    assert.equal(r.x, -width / 2, `${label}: centred`);
    assert.equal(r.y, -8, label);
    assert.match(r.svg, new RegExp(`<text[^>]*>${label.replace('+', '\\+')}</text>`));
  }
  assert.equal(stampWidth(99), 24);
  assert.equal(stampWidth(7), 16);
  assert.equal(stampWidth(1000), 32);
});
