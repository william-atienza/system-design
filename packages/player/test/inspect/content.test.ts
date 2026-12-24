// The marks of the message inspector (P1-284): what each hop of the contract examples adds,
// changes and removes, what an attempt changes, and which message set each value.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  baseOf,
  contentView,
  exchangeOf,
  fieldView,
  type FieldRow,
} from '../../src/inspect/content.ts';
import { buildTimeline, type Timeline } from '../../src/scheduler/timeline.ts';
import type { Trace, Value } from '../../src/types/index.ts';
import { clone, example, traceExamples } from '../helpers.ts';

const http = buildTimeline({ trace: example('message-content.json') });
const other = buildTimeline({ trace: example('message-content-formats.json') });
/** The seq of the `send` event of a message. */
const seqOf = (t: Timeline, msg: string): number => t.checked.messages.get(msg)?.sendSeq ?? -1;
const rows = (t: Timeline, msg: string, base?: string): readonly FieldRow[] =>
  contentView(t, seqOf(t, msg), base === undefined ? undefined : seqOf(t, base))?.rows ?? [];
const marks = (list: readonly FieldRow[]): string[] =>
  list.flatMap((r) => (r.mark ? [`${r.mark} ${r.name}`] : []));
type Payload = Record<string, unknown>;
const payload = (trace: Trace, msg: string): Payload =>
  trace.events.find((e) => e.kind === 'send' && e.payload.msg === msg)?.payload as Payload;

void test('a hop: the gateway removes the token, adds the customer and changes the trace id', () => {
  assert.equal(baseOf(http, seqOf(http, 'm2'), 'hop'), seqOf(http, 'm1'));
  const list = rows(http, 'm2', 'm1');
  // `content-type` and `Content-Type` are one header, so a change of case is no change.
  assert.deepEqual(marks(list), [
    'removed Authorization',
    'changed traceparent',
    'added X-Customer-Id',
  ]);
  // A removed field keeps its place in the order of the names, and its old value.
  assert.deepEqual(
    list.map((r) => r.key),
    [
      'line-method',
      'line-path',
      'headers-authorization',
      'headers-content-type',
      'headers-idempotency-key',
      'headers-traceparent',
      'headers-x-customer-id',
      'body-amount',
      'body-creditor.account',
      'body-creditor.name',
    ],
  );
  assert.equal(list[2]?.field.text, 'Bearer (token)');
  const id = list.find((r) => r.mark === 'changed');
  assert.match(id?.before ?? '', /00f067aa0ba902b7-01$/);
  assert.match(id?.field.text ?? '', /b7ad6b7169203331-01$/);
});

void test('the first message has no base, so it has no marks', () => {
  assert.equal(baseOf(http, seqOf(http, 'm1'), 'hop'), undefined);
  assert.equal(baseOf(http, seqOf(http, 'm1'), 'attempt'), undefined);
  assert.deepEqual(marks(rows(http, 'm1')), []);
  assert.equal(rows(http, 'm1').length, 9);
});

void test('the attempt before: of the request, of the forwarded request and of the replies', () => {
  for (const [now, then, changed] of [
    ['m5', 'm1', ['changed Traceparent']],
    ['m6', 'm2', ['changed traceparent']],
    ['m7', 'm3', ['added Idempotent-Replayed']],
    ['m8', 'm4', ['added Idempotent-Replayed', 'changed X-Request-Id']],
  ] as const) {
    assert.equal(baseOf(http, seqOf(http, now), 'attempt'), seqOf(http, then), now);
    assert.deepEqual(marks(rows(http, now, then)), changed, now);
  }
  // The retry keeps its key: this is what B1 shows.
  assert.equal(rows(http, 'm5', 'm1').find((r) => r.name === 'Idempotency-Key')?.mark, undefined);
  for (const first of ['m2', 'm3', 'm4'])
    assert.equal(baseOf(http, seqOf(http, first), 'attempt'), undefined, first);
});

void test('an attempt of another payment is not the attempt before', () => {
  const trace = clone(example('message-content.json'));
  Object.assign(payload(trace, 'm5'), { ref: 'tr-2', key: 'k-other' });
  const t = buildTimeline({ trace });
  assert.equal(baseOf(t, seqOf(t, 'm5'), 'attempt'), undefined);
  assert.equal(baseOf(t, seqOf(t, 'm6'), 'attempt'), undefined);
});

void test('an attempt that a service makes from one request is found by that request', () => {
  const trace = clone(example('message-content.json'));
  // The gateway sends again, with a reference of its own, as the service of A2 does.
  Object.assign(payload(trace, 'm6'), { made_from: 'm1', ref: 'p-1-r2', key: undefined });
  Object.assign(payload(trace, 'm2'), { ref: 'p-1', key: undefined });
  const t = buildTimeline({ trace });
  assert.equal(baseOf(t, seqOf(t, 'm6'), 'attempt'), seqOf(t, 'm2'));
});

void test('the exchange: a request with its reply, from each of the two, and a lost reply', () => {
  const at = (msg: string): number => seqOf(http, msg);
  for (const [request, reply] of [
    ['m1', 'm4'],
    ['m2', 'm3'],
    ['m5', 'm8'],
  ] as const) {
    const both = { request: at(request), reply: at(reply) };
    assert.deepEqual(exchangeOf(http, at(request)), both);
    assert.deepEqual(exchangeOf(http, at(reply)), both);
  }
  const trace = clone(example('message-content.json'));
  delete payload(trace, 'm4')['reply_to'];
  const t = buildTimeline({ trace });
  assert.deepEqual(exchangeOf(t, 0), { request: 0, reply: undefined });
  // A message on a queue has no reply.
  assert.equal(exchangeOf(other, seqOf(other, 'm1')), undefined);
});

void test('a value is set by the last system that added or changed it', () => {
  const by = (msg: string, base: string, name: string): string | undefined =>
    rows(http, msg, base).find((r) => r.name === name)?.actor;
  assert.equal(by('m2', 'm1', 'Idempotency-Key'), 'app');
  assert.equal(by('m2', 'm1', 'content-type'), 'app');
  assert.equal(by('m2', 'm1', 'traceparent'), 'gateway');
  assert.equal(by('m2', 'm1', 'X-Customer-Id'), 'gateway');
  assert.equal(by('m2', 'm1', 'Authorization'), 'app');
  assert.equal(by('m4', 'm3', 'payment'), 'ledger');
  assert.equal(by('m4', 'm3', 'X-Request-Id'), 'gateway');
});

void test('a queue message and a file record: a hop adds the offset, and the record has less', () => {
  assert.equal(contentView(other, seqOf(other, 'm2'))?.format, 'queue-message');
  assert.deepEqual(marks(rows(other, 'm2', 'm1')), ['added offset']);
  assert.deepEqual(
    rows(other, 'm3', 'm2')
      .filter((r) => r.mark === 'added')
      .map((r) => r.key),
    ['line-file', 'line-record', 'body-creditor.account'],
  );
});

void test('each kind of value has its type, its text and its wire form', () => {
  for (const [value, type, text, wire] of [
    ['<img src=x>', 'text', '<img src=x>', undefined],
    [
      { minor: '12000', currency: 'EUR' },
      'money',
      '120.00 EUR',
      '{"minor":"12000","currency":"EUR"}',
    ],
    [{ qty: '17', unit: 'messages' }, 'quantity', '17 messages', '{"qty":"17","unit":"messages"}'],
    [{ rate: '0.0025' }, 'rate', '0.0025', '{"rate":"0.0025"}'],
    [true, 'flag', 'true', undefined],
    [null, 'empty', '\u2014', 'null'],
  ] as const) {
    const view = fieldView(value as Value);
    assert.deepEqual([view.type, view.text, view.wire], [type, text, wire]);
  }
});

void test('the order of the names in a value is no change', () => {
  const trace = clone(example('message-content.json'));
  const content = payload(trace, 'm2')['content'] as { body: Record<string, unknown> };
  content.body['amount'] = { currency: 'EUR', minor: '12000' };
  const t = buildTimeline({ trace });
  assert.equal(rows(t, 'm2', 'm1').find((r) => r.name === 'amount')?.mark, undefined);
});

void test('a name such as `constructor` is a field like each other field', () => {
  const trace = clone(example('message-content.json'));
  const content = payload(trace, 'm2')['content'] as { body: Record<string, unknown> };
  content.body['constructor'] = 'x';
  const t = buildTimeline({ trace });
  assert.ok(marks(rows(t, 'm2', 'm1')).includes('added constructor'));
});

void test('a trace of 1.2 has no content, no marks and no tabs', () => {
  let seen = 0;
  for (const name of traceExamples()) {
    const trace = example(name);
    if (trace.schema_version === '1.3') continue;
    const t = buildTimeline({ trace });
    for (const e of trace.events) {
      if (e.kind !== 'send') continue;
      assert.equal(contentView(t, e.seq), undefined);
      assert.equal(baseOf(t, e.seq, 'hop'), undefined);
      assert.equal(baseOf(t, e.seq, 'attempt'), undefined);
      assert.equal(exchangeOf(t, e.seq), undefined);
      seen++;
    }
  }
  assert.ok(seen > 5);
});
