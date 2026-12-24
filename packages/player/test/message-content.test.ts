// Trace contract 1.3 (ADR-016): a send may carry `content`, `reply_to` and `made_from`. A player
// that does not know these fields ignores them, so the scene and the transcript are those of the
// same trace without them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkTrace } from '../src/scheduler/trace-check.ts';
import { buildTimeline } from '../src/scheduler/timeline.ts';
import type { Trace } from '../src/types/index.ts';
import { clone, example } from './helpers.ts';

const FIELDS = ['reply_to', 'made_from', 'content'] as const;

/** The same run as a 1.0 writer records it: no field of 1.3. */
function without(trace: Trace): Trace {
  const old = clone(trace);
  for (const e of old.events) for (const f of FIELDS) Reflect.deleteProperty(e.payload, f);
  return { ...old, schema_version: '1.0' };
}

for (const name of ['message-content.json', 'message-content-formats.json']) {
  void test(`${name}: the fields of 1.3 do not change the scene`, () => {
    const trace = example(name);
    assert.deepEqual(checkTrace(trace).version, { major: 1, minorVersion: 3 });
    const sends = trace.events.filter((e) => e.kind === 'send');
    assert.ok(sends.length > 0 && sends.every((e) => e.payload.content !== undefined));
    const now = buildTimeline({ trace });
    const old = buildTimeline({ trace: without(trace) });
    assert.deepEqual(now.skipped, []);
    assert.deepEqual(now.frames, old.frames);
    assert.deepEqual(now.steps, old.steps);
  });
}

void test('an old player ignores a wrong value in a field that it does not know', () => {
  const trace = clone(example('message-content.json'));
  const first = trace.events.find((e) => e.kind === 'send');
  assert.ok(first);
  Reflect.set(first.payload, 'content', 7);
  assert.doesNotThrow(() => buildTimeline({ trace }));
});
