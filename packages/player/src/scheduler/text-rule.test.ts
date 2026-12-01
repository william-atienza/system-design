import assert from 'node:assert/strict';
import { test } from 'node:test';
import { example, clone } from '../../test/helpers.ts';
import { isPlayerError } from '../errors.ts';
import { checkTrace } from './trace-check.ts';
import { forbiddenCharIn, isForbiddenCodePoint } from './text-rule.ts';

void test('the forbidden set is Cc, Cf, U+2028/9 and noncharacters, except ZWNJ and ZWJ', () => {
  const unicode = /\p{Cc}|\p{Cf}|\p{Noncharacter_Code_Point}/u;
  for (let cp = 0; cp <= 0x10ffff; cp++) {
    if (cp >= 0xd800 && cp <= 0xdfff) continue;
    const want =
      (unicode.test(String.fromCodePoint(cp)) || cp === 0x2028 || cp === 0x2029) &&
      cp !== 0x200c &&
      cp !== 0x200d;
    assert.equal(isForbiddenCodePoint(cp), want, cp.toString(16));
  }
});

void test('forbiddenCharIn reports the first hidden character and keeps ZWNJ and ZWJ', () => {
  assert.equal(forbiddenCharIn('tr-1'), undefined);
  assert.equal(forbiddenCharIn('می\u200cخواهم क्\u200dष é 日本 😀'), undefined);
  assert.equal(forbiddenCharIn('a\u202eb'), '202E');
  assert.equal(forbiddenCharIn('a\u200bb'), '200B');
  assert.equal(forbiddenCharIn('a\u001bb'), '001B');
  assert.equal(forbiddenCharIn('a\u{e0041}b'), 'E0041');
  assert.equal(forbiddenCharIn('a\ud800b'), 'D800');
});

void test('checkTrace refuses hidden characters in text and accepts ZWJ and ZWNJ', () => {
  const base = example('idempotent-retry.json');
  const withKey = (key: string) => {
    const trace = clone(base);
    const row = trace.events.find((e) => e.kind === 'row-insert');
    assert.ok(row);
    (row.payload as { key: string }).key = key;
    return trace;
  };
  assert.doesNotThrow(() => checkTrace(withKey('k\u200d-\u200c7')));
  for (const bad of ['k\u202e7', 'k\u200b7', 'k\u00877', 'k\u20287']) {
    assert.throws(
      () => checkTrace(withKey(bad)),
      (e) => isPlayerError(e, 'invalid-trace') && /forbidden character/.test(e.message),
    );
  }
});
