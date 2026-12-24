// What the message inspector shows (P1-280): each row is a field of the trace event, and the rows
// agree with the sentence of the same event in the transcript.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sentenceFor } from '../../src/a11y/sentences.ts';
import { FIELDS, stepMessages, type MessageView } from '../../src/inspect/view.ts';
import { formatWireAmount } from '../../src/money.ts';
import { buildTimeline, type Timeline } from '../../src/scheduler/timeline.ts';
import type { Trace } from '../../src/types/index.ts';
import { clone, example, traceExamples } from '../helpers.ts';

const all = (t: Timeline): MessageView[] => t.steps.flatMap((_, i) => stepMessages(t, i));

void test('each send of each example is one message, and it says what the transcript says', () => {
  let seen = 0;
  for (const name of traceExamples()) {
    const timeline = buildTimeline({ trace: example(name) });
    const { trace, unknown } = timeline.checked;
    const sends = trace.events.filter((e) => e.kind === 'send' && !unknown[e.seq]);
    const views = all(timeline);
    assert.deepEqual(
      views.map((v) => v.seq),
      sends.map((e) => e.seq),
      name,
    );
    for (const view of views) {
      const e = trace.events[view.seq];
      assert.ok(e?.kind === 'send');
      const p = e.payload;
      const said = sentenceFor(timeline, e)?.text ?? '';
      const { fields } = view;
      assert.ok(said.startsWith(`${view.from} sends `), said);
      assert.ok(said.includes(` to ${view.to}`), said);
      assert.equal(said.includes(', amount '), fields.amount !== undefined, said);
      if (fields.amount) assert.ok(said.includes(`, amount ${fields.amount.text}`), said);
      assert.equal(said.includes(', key '), fields.key !== undefined, said);
      if (fields.key) assert.ok(said.includes(`, key ${fields.key.text}`), said);
      assert.equal(said.includes(', attempt '), fields.attempt !== undefined, said);
      if (fields.attempt) assert.ok(said.includes(`, attempt ${fields.attempt.text}`), said);
      assert.equal(said.includes(', a duplicate'), view.tags.includes('duplicate'), said);
      assert.equal(said.includes(', injected by a fault'), view.tags.includes('injected'), said);
      // No field is invented, and none is dropped.
      for (const id of FIELDS) assert.equal(fields[id] !== undefined, p[id] !== undefined, id);
      assert.equal(fields.op?.text, p.op);
      seen++;
    }
  }
  assert.ok(seen > 5);
});

void test('a request, its lost reply and the reply of the retry have their kind and tags', () => {
  const timeline = buildTimeline({ trace: example('toy-request-response.json') });
  const views = all(timeline);
  assert.deepEqual(new Set(views.map((v) => v.kind)), new Set(['request', 'reply']));
  for (const v of views) {
    const dropped = timeline.checked.trace.events.some(
      (e) =>
        e.kind === 'drop' &&
        e.payload.msg ===
          (timeline.checked.trace.events[v.seq]?.payload as { msg: string } | undefined)?.msg,
    );
    assert.equal(v.tags.includes('lost'), dropped);
  }
});

void test('money shows as an amount, and its wire form is the exact JSON of the trace', () => {
  const amount = traceExamples()
    .flatMap((name) => all(buildTimeline({ trace: example(name) })))
    .find((v) => v.fields.amount)?.fields.amount;
  assert.ok(amount?.wire !== undefined);
  assert.equal(amount.type, 'money');
  const wire = JSON.parse(amount.wire) as Parameters<typeof formatWireAmount>[0];
  assert.ok('minor' in wire && typeof wire.minor === 'string');
  assert.equal(amount.text, formatWireAmount(wire));
});

void test('a value that looks like HTML stays the plain string of the trace', () => {
  const trace: Trace = clone(example('toy-request-response.json'));
  const evil = '<img src=x>';
  for (const e of trace.events) if (e.kind === 'send') (e.payload as { op: string }).op = evil;
  for (const v of all(buildTimeline({ trace }))) {
    assert.deepEqual(v.fields.op, { type: 'text', text: evil });
  }
});

void test('a step that does not exist has no message', () => {
  const timeline = buildTimeline({ trace: example('toy-request-response.json') });
  assert.deepEqual(stepMessages(timeline, 999), []);
});
