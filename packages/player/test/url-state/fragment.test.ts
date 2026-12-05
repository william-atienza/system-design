// The fragment parser (P1-23, docs/url-state.md): the grammar, every refusal, and a fuzz-style run
// that holds the parser to its promises on hostile input: it never throws, never echoes input,
// never accepts a value out of bounds, and what it accepts it spells back the same way.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  FRAGMENT_FAULTS_MAX,
  FRAGMENT_MAX,
  NOTICE_OF,
  formatFragment,
  isSeed,
  parseFragment,
  type FragmentProblem,
  type UrlState,
} from '../../src/url-state/index.ts';

const ok = (hash: string): UrlState => {
  const r = parseFragment(hash);
  assert.ok(r.kind === 'ok', hash);
  return r.state;
};
const problem = (hash: unknown): FragmentProblem | undefined => {
  const r = parseFragment(hash);
  return r.kind === 'invalid' ? r.problem : undefined;
};

void test('a state round-trips and has one spelling', () => {
  const state: UrlState = { seed: '43', scenario: 'naive-reply-lost', faults: ['lose-reply'] };
  const text = formatFragment(state);
  assert.equal(text, 'v=1&seed=43&s=naive-reply-lost&f=lose-reply');
  assert.deepEqual(ok(`#${text}`), state);
  assert.deepEqual(ok(text), state, 'the leading # is optional');
  // Any order is read; the spelling written back is always the same.
  assert.equal(formatFragment(ok('v=1&f=lose-reply&s=naive-reply-lost&seed=43')), text);
  assert.equal(formatFragment({}), 'v=1');
  assert.equal(formatFragment({ seed: '0' }), 'v=1&seed=0');
  assert.equal(formatFragment({ scenario: 'a', faults: [] }), 'v=1&s=a&f=');
  assert.deepEqual(ok('v=1&s=a&f='), { scenario: 'a', faults: [] });
});

void test('a fragment that does not start with v= is not ours and is left alone', () => {
  for (const hash of ['', '#', '#step-reply-lost', 'reply', '#V=1', '#seed=4', '#v', '#view=1']) {
    assert.deepEqual(parseFragment(hash), { kind: 'none' }, hash);
  }
});

void test('the seed is an unsigned 64-bit decimal', () => {
  assert.equal(ok('v=1&seed=18446744073709551615').seed, '18446744073709551615');
  for (const seed of [
    '18446744073709551616',
    '-1',
    '01',
    '1.5',
    '',
    '1e3',
    '0x10',
    '4'.repeat(21),
  ]) {
    assert.match(problem(`v=1&seed=${seed}`) ?? '', /^(seed|characters)$/, seed);
  }
  assert.equal(isSeed('42'), true);
  assert.equal(isSeed(42), false);
  assert.equal(isSeed('٤٢'), false);
});

void test('every refusal names a fixed problem and the notice never repeats the input', () => {
  const cases: [string, FragmentProblem][] = [
    ['v=2', 'version'],
    ['v=1x', 'syntax'],
    ['v=', 'syntax'],
    ['v=1&', 'syntax'],
    ['v=1&seed', 'syntax'],
    ['v=1&=4', 'syntax'],
    ['v=1&x=4', 'unknown-key'],
    ['v=1&__proto__=1', 'characters'],
    ['v=1&constructor=1', 'unknown-key'],
    ['v=1&seed=4&seed=5', 'duplicate-key'],
    ['v=1&s=Naive', 'characters'],
    ['v=1&s=a_b', 'characters'],
    ['v=1&s=-a', 'scenario'],
    ['v=1&s=a--b', 'scenario'],
    ['v=1&s=', 'scenario'],
    ['v=1&s=' + 'a'.repeat(65), 'scenario'],
    ['v=1&s=a&f=x,,y', 'fault'],
    ['v=1&s=a&f=x,x', 'fault'],
    ['v=1&f=x', 'faults-need-scenario'],
    ['v=1&s=a&f=%61', 'characters'],
    ['v=1&s=a%20b', 'characters'],
    ['v=1&seed=4 ', 'characters'],
    ['v=1&seed=4\n', 'characters'],
    ['v=1&s=<script>', 'characters'],
    ['v=1&s=é', 'characters'],
    ['v=1?seed=4', 'characters'],
  ];
  for (const [hash, expected] of cases) assert.equal(problem(hash), expected, hash);
  const faults = Array.from({ length: FRAGMENT_FAULTS_MAX + 1 }, (_, i) => `f${String(i)}`);
  assert.equal(problem(`v=1&s=a&f=${faults.join(',')}`), 'too-many-faults');
  assert.equal(
    ok(`v=1&s=a&f=${faults.slice(0, FRAGMENT_FAULTS_MAX).join(',')}`).faults?.length,
    16,
  );
  assert.equal(problem(`v=1&s=a&f=${'x'.repeat(FRAGMENT_MAX)}`), 'too-long');
  for (const sentence of Object.values(NOTICE_OF)) {
    assert.doesNotMatch(sentence, /[<>&%=]|v=1|seed=/);
  }
});

void test('formatting a state the parser would refuse throws', () => {
  assert.throws(() => formatFragment({ seed: '-1' }), /not a shareable state/);
  assert.throws(() => formatFragment({ faults: ['a'] }), /not a shareable state/);
  assert.throws(() => formatFragment({ scenario: '<b>' }), /not a shareable state/);
});

/** A small seeded generator, so a failure is reproducible. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PIECES = [
  'v=1',
  'v=',
  '&',
  '=',
  ',',
  '-',
  'seed=',
  's=',
  'f=',
  '0',
  '42',
  '18446744073709551615',
  '18446744073709551616',
  'naive-reply-lost',
  'lose-reply',
  '__proto__',
  'constructor',
  'toString',
  'prototype',
  '%00',
  '%',
  '..',
  '/',
  '?',
  '#',
  '<script>alert(1)</script>',
  'javascript:',
  '"',
  "'",
  '\u0000',
  String.fromCharCode(0x202e),
  String.fromCharCode(0xe9),
  '\ud800',
  ' ',
  '\n',
  String.fromCharCode(0x1c6),
  'a'.repeat(70),
];

function random(next: () => number): string {
  const n = Math.floor(next() * 12);
  let out = next() < 0.8 ? 'v=1' : '';
  for (let i = 0; i < n; i++) out += PIECES[Math.floor(next() * PIECES.length)] ?? '';
  return out;
}

function mutate(text: string, next: () => number): string {
  const chars = Array.from(text);
  const edits = 1 + Math.floor(next() * 4);
  for (let i = 0; i < edits; i++) {
    const at = Math.floor(next() * (chars.length + 1));
    const piece = PIECES[Math.floor(next() * PIECES.length)] ?? '';
    const kind = next();
    if (kind < 0.4) chars.splice(at, 0, piece);
    else if (kind < 0.7) chars.splice(at, 1);
    else chars.splice(at, 1, piece);
  }
  return chars.join('');
}

void test('fuzz: the parser never throws and holds its bounds on hostile input', () => {
  const next = rng(0x5eed);
  const valid = [
    'v=1',
    'v=1&seed=43&s=naive-reply-lost&f=lose-reply',
    'v=1&s=a&f=',
    'v=1&seed=18446744073709551615',
  ];
  const before = Object.getOwnPropertyNames(Object.prototype).sort();
  let accepted = 0;
  let refused = 0;
  const inputs: unknown[] = [null, undefined, 0, 1n, {}, [], () => 'v=1', Symbol('x')];
  for (let i = 0; i < 30_000; i++) {
    inputs.push(i % 3 === 0 ? mutate(valid[i % valid.length] ?? '', next) : random(next));
  }
  for (const input of inputs) {
    const r = parseFragment(input);
    if (r.kind === 'ok') {
      accepted += 1;
      const { seed, scenario, faults } = r.state;
      if (seed !== undefined) assert.ok(isSeed(seed) && BigInt(seed) <= 18446744073709551615n);
      if (scenario !== undefined) assert.match(scenario, /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/);
      assert.ok((faults?.length ?? 0) <= FRAGMENT_FAULTS_MAX);
      assert.equal(new Set(faults).size, faults?.length ?? 0);
      for (const id of faults ?? []) assert.match(id, /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/);
      // Only the three keys ever appear in a state.
      assert.ok(Object.keys(r.state).every((k) => ['seed', 'scenario', 'faults'].includes(k)));
      // What it accepts, it spells back the same way, within the length bound.
      const text = formatFragment(r.state);
      assert.ok(text.length <= FRAGMENT_MAX);
      assert.deepEqual(parseFragment(text), r);
      assert.equal(formatFragment((parseFragment(text) as { state: UrlState }).state), text);
    } else if (r.kind === 'invalid') refused += 1;
  }
  assert.ok(
    accepted > 500 && refused > 5000,
    `${String(accepted)} accepted, ${String(refused)} refused`,
  );
  assert.deepEqual(Object.getOwnPropertyNames(Object.prototype).sort(), before);
  assert.equal(({} as Record<string, unknown>)['seed'], undefined);
});

void test('a very long fragment is refused at once, before any parsing', () => {
  const huge = `v=1&seed=${'1'.repeat(5_000_000)}`;
  const t = performance.now();
  assert.equal(problem(huge), 'too-long');
  assert.ok(performance.now() - t < 50);
  assert.deepEqual(parseFragment('x'.repeat(5_000_000)), { kind: 'none' });
});
