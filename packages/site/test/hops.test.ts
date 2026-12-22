// The hop list and the money meter (P1-153; LSN-8, LSN-9, TL-13): what they read from a trace.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkTrace } from '../../player/src/scheduler/trace-check.ts';
import { example } from '../../player/test/helpers.ts';
import { hopsAt, movedAt } from '../src/player/hops-model.ts';

// One send at 0 ms, a receive at 30 ms and a duplicate delivery of the same message at 62 ms.
const { trace, messages } = checkTrace(example('duplicate-without-key.json'));
const all = trace.events.length;

void test('a message with no receive yet is in flight', () => {
  assert.deepEqual(hopsAt(messages, 0), []);
  assert.deepEqual(hopsAt(messages, 1), [{ seq: 0, end: 'air' }]);
});

void test('a duplicate delivery adds no row and keeps the time of the first receive', () => {
  assert.deepEqual(hopsAt(messages, all), [{ seq: 0, end: 30 }]);
});

void test('money moved counts no debit before the first send', () => {
  const debit = trace.events.find((e) => e.kind === 'post-entry' && e.payload.side === 'Dr');
  assert.ok(debit);
  assert.deepEqual(movedAt([debit, ...trace.events], all + 1), movedAt(trace.events, all));
  assert.deepEqual(movedAt([debit], 1), {});
  assert.deepEqual(movedAt(trace.events, all), { EUR: 24000n });
});
