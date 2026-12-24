// Negative tests of the Lighthouse verdict (P0-97): `node --test tools/ci/lighthouse.test.mjs`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LINES, externalRequests, judge } from './lighthouse-lib.mjs';

const result = (scores) => ({
  audits: {},
  categories: Object.fromEntries(
    Object.entries(scores).map(([id, score]) => [id, { score, auditRefs: [] }]),
  ),
});
const good = { performance: 0.9, accessibility: 1, 'best-practices': 0.95 };
const failing = (runs) =>
  judge('home', runs.map(result))
    .filter((row) => !row.pass)
    .map((row) => row.category);

test('the lines are the lines of the task', () => {
  assert.deepEqual(LINES, { performance: 90, accessibility: 100, 'best-practices': 95 });
});

test('a score on its line passes', () => {
  assert.deepEqual(failing([good, good, good]), []);
});

test('each category one point below its line fails', () => {
  for (const [category, line] of Object.entries(LINES)) {
    const low = { ...good, [category]: (line - 1) / 100 };
    assert.deepEqual(failing([low, low, low]), [category]);
  }
});

test('the median of the runs decides', () => {
  const low = { ...good, performance: 0.5 };
  assert.deepEqual(failing([good, low, good]), []);
  assert.deepEqual(failing([low, good, low]), ['performance']);
});

test('a missing score fails', () => {
  const none = { ...good, accessibility: null };
  assert.deepEqual(failing([none, none, none]), ['accessibility']);
});

test('a request to another origin is found', () => {
  const origin = 'http://127.0.0.1:4325';
  const lhr = (urls) => ({
    audits: { 'network-requests': { details: { items: urls.map((url) => ({ url })) } } },
  });
  assert.deepEqual(externalRequests(lhr([`${origin}/a.js`, 'data:text/plain,a']), origin), []);
  assert.deepEqual(externalRequests(lhr(['https://example.com/a']), origin), [
    'https://example.com/a',
  ]);
  assert.equal(externalRequests({ audits: {} }, origin).length, 1);
});
