// Untrusted traces (AppSec review on #83): building a timeline costs time and memory linear in
// the trace, and every player budget is a typed scale-limit error, never a frozen tab.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTimeline, applyStep } from '../src/scheduler/timeline.ts';
import {
  ACTORS_MAX,
  EDGES_TRACE_MAX,
  ROW_FIELDS_MAX,
  EVENTS_MAX,
  INTENTS_PER_STEP_MAX,
  INVARIANTS_MAX,
  LIVE_MESSAGES_MAX,
  STEPS_MAX,
} from '../src/scheduler/budgets.ts';
import { ROWS_KEPT } from '../src/scene/reducer.ts';
import { createWaapiDriver } from '../src/anim/waapi-driver.ts';
import { isPlayerError, pointerToken } from '../src/errors.ts';
import { rowKey } from '../src/scheduler/trace-check.ts';
import type { MotionSpec } from '../src/render/renderer.ts';
import type { Trace, TraceEvent } from '../src/types/index.ts';
import { FakeTimeline, clone, example, lesson, traceExamples } from './helpers.ts';

type Make = (seq: number) => Record<string, unknown>;

/** A trace on the toy scene, with events made by `make` for each seq. */
function trace(count: number, make: Make, version = '1.0'): Trace {
  const toy = example('toy-request-response.json');
  const events = Array.from({ length: count }, (_, seq) => ({ seq, t: seq, ...make(seq) }));
  return { ...toy, schema_version: version, events: events as unknown as TraceEvent[] };
}

const send = (msg: string, marker?: string) => ({
  kind: 'send',
  actor: 'client',
  edge: 'client-to-service',
  payload: { msg, op: 'get-balance' },
  ...(marker === undefined ? {} : { marker }),
});
const receive = (msg: string) => ({
  kind: 'receive',
  actor: 'service',
  edge: 'client-to-service',
  payload: { msg },
});
const insert = (seq: number, marker?: string) => ({
  kind: 'row-insert',
  actor: 'service',
  payload: { table: 'balances', key: `k${String(seq)}`, row: { status: 'new' } },
  ...(marker === undefined ? {} : { marker }),
});

function scaleLimit(path?: string) {
  return (e: unknown) => isPlayerError(e, 'scale-limit') && (path === undefined || e.path === path);
}

void test('a 100,000-event trace loads within a time and heap budget', () => {
  // A send, its receive and two row inserts per group; a marker every 100 events: 1,000 steps.
  const big = trace(EVENTS_MAX, (seq) => {
    const marker = seq > 0 && seq % 100 === 0 ? `s${String(seq)}` : undefined;
    const msg = `m${String(Math.floor(seq / 4))}`;
    switch (seq % 4) {
      case 0:
        return send(msg, marker);
      case 1:
        return receive(msg);
      default:
        return insert(seq);
    }
  });
  const heap = process.memoryUsage().heapUsed;
  const started = performance.now();
  const t = buildTimeline({ trace: big });
  const elapsed = performance.now() - started;
  const grown = process.memoryUsage().heapUsed - heap;
  assert.equal(t.steps.length, STEPS_MAX);
  assert.ok(elapsed < 5_000, `built in ${String(Math.round(elapsed))} ms`);
  assert.ok(grown < 512 * 1024 * 1024, `heap grew ${String(Math.round(grown / 2 ** 20))} MiB`);
  // The scene keeps what it can show: the last rows and a count, and only live messages.
  const end = t.frames.at(-1);
  assert.ok(end);
  assert.equal(end.rows.get('service')?.length, ROWS_KEPT);
  assert.equal(end.trimmed.get('service'), EVENTS_MAX / 2 - ROWS_KEPT);
  assert.ok(end.messages.size <= 25 + LIVE_MESSAGES_MAX);
  // Continuous play reaches the same scene as the precomputed frame.
  const last = t.steps.length - 1;
  const before = t.frames[last];
  assert.ok(before);
  assert.deepEqual(applyStep(t, before, last), end);
});

void test('20,000 sends in one step stop at the intent budget', () => {
  const started = performance.now();
  assert.throws(
    () =>
      buildTimeline({
        trace: trace(40_000, (seq) =>
          seq % 2 === 0 ? send(`m${String(seq)}`) : receive(`m${String(seq - 1)}`),
        ),
      }),
    scaleLimit(),
  );
  assert.ok(performance.now() - started < 5_000);
});

void test('a marker on every event stops at the step budget', () => {
  assert.throws(
    () => buildTimeline({ trace: trace(20_000, (seq) => insert(seq, `s${String(seq)}`)) }),
    scaleLimit(`/events/${String(STEPS_MAX)}/marker`),
  );
});

void test('more events than the contract allows is a scale-limit before any work', () => {
  const t = trace(1, () => send('m0'));
  const events = new Array<TraceEvent>(EVENTS_MAX + 1);
  assert.throws(() => buildTimeline({ trace: { ...t, events } }), scaleLimit('/events'));
});

void test('too many messages live at once is a scale-limit', () => {
  const n = LIVE_MESSAGES_MAX + 1;
  assert.throws(
    () =>
      buildTimeline({
        trace: trace(2 * n, (seq) =>
          seq < n ? send(`m${String(seq)}`) : receive(`m${String(seq - n)}`),
        ),
      }),
    scaleLimit(`/events/${String(LIVE_MESSAGES_MAX)}`),
  );
  // Messages that never arrive stay live to the end of the run.
  assert.throws(
    () => buildTimeline({ trace: trace(n, (seq) => send(`m${String(seq)}`)) }),
    scaleLimit(),
  );
});

void test('too many invariants is a scale-limit', () => {
  const money = { minor: '0', currency: 'EUR' };
  assert.throws(
    () =>
      buildTimeline({
        trace: trace(INVARIANTS_MAX + 1, (seq) => ({
          kind: 'invariant',
          actor: 'service',
          payload: {
            id: `i${String(seq)}`,
            status: 'holds',
            measured: money,
            expected: money,
            discrepancy: money,
          },
        })),
      }),
    scaleLimit(`/events/${String(INVARIANTS_MAX)}/payload/id`),
  );
});

void test('the WAAPI driver refuses more animations than a step may have', () => {
  const clock = new FakeTimeline();
  const target = clock.element();
  const spec: MotionSpec = {
    intent: 0,
    target,
    keyframes: [{ opacity: 0 }, { opacity: 1 }],
    timing: { delay: 0, duration: 0, easing: 'linear' },
  };
  const specs = Array.from({ length: 2 * INTENTS_PER_STEP_MAX + 1 }, () => spec);
  assert.throws(() => createWaapiDriver({ clock: clock.clock }).play(specs, 100, 1), scaleLimit());
  assert.equal(clock.animations.length, 0, 'nothing started');
});

void test('an empty trace and a one-event trace load', () => {
  const empty = buildTimeline({ trace: trace(0, () => ({})) });
  assert.equal(empty.steps.length, 1);
  assert.equal(empty.steps[0]?.intents.length, 0);
  const one = buildTimeline({ trace: trace(1, () => send('m0')) });
  assert.equal(one.steps.length, 1);
  assert.equal(one.frames.at(-1)?.packets.get('m0')?.place, 'mid');
});

void test('malformed shapes are typed errors, not TypeErrors', () => {
  const bad: [string, Trace][] = [
    ['null event', trace(1, () => ({}))],
    [
      'missing payload',
      trace(1, () => ({ kind: 'send', actor: 'client', edge: 'client-to-service' })),
    ],
    [
      'row null',
      trace(1, () => ({
        kind: 'row-insert',
        actor: 'service',
        payload: { table: 't', key: 'k', row: null },
      })),
    ],
    [
      'changes not a list',
      trace(1, () => ({
        kind: 'row-update',
        actor: 'service',
        payload: { table: 't', key: 'k', changes: 3 },
      })),
    ],
    ['op not a string', trace(1, () => ({ ...send('m0'), payload: { msg: 'm0', op: 7 } }))],
  ];
  const nullEvent = bad[0]?.[1];
  assert.ok(nullEvent);
  (nullEvent.events as unknown[])[0] = null;
  for (const [name, t] of bad) {
    assert.throws(
      () => buildTimeline({ trace: t }),
      (e: unknown) => isPlayerError(e) && e.code !== 'scale-limit',
      name,
    );
  }
});

void test('a kind must be a string at every minor version (K-4)', () => {
  for (const version of ['1.0', '1.3']) {
    assert.throws(
      () =>
        buildTimeline({
          trace: trace(1, () => ({ kind: 7, actor: 'client', payload: {} }), version),
        }),
      (e: unknown) => isPlayerError(e, 'invalid-trace') && e.path === '/events/0/kind',
      version,
    );
  }
});

void test('a skipped kind still places its marker; a known kind is still checked (K-4)', () => {
  const t = buildTimeline({
    trace: trace(
      3,
      (seq) =>
        seq === 1
          ? { kind: 'future-kind', actor: 'client', marker: 'later', payload: { anything: 1 } }
          : send(`m${String(seq)}`),
      '1.3',
    ),
  });
  assert.deepEqual(t.skipped, [1]);
  assert.equal(t.steps.length, 2, 'the skipped event opens a step with its marker');
  assert.equal(t.markers.get('later'), 1);
  assert.equal(t.frames.at(-1)?.skipped, 1);
  assert.throws(
    () =>
      buildTimeline({
        trace: trace(1, () => ({ ...send('m0'), edge: 'no-such-edge' }), '1.3'),
      }),
    (e: unknown) => isPlayerError(e, 'unknown-reference'),
  );
});

void test('an empty trace with a lesson gives one unbound step per lesson step', () => {
  const t = buildTimeline({ trace: trace(0, () => ({})), lesson: lesson('toy-lesson.json') });
  assert.equal(t.steps.length, 3);
  assert.equal(t.unbound.length, 3, 'no marker exists to bind to');
  assert.ok(t.steps.every((s) => s.first === s.end));
});

void test('full and reduced motion give equal frames and step bounds (A11Y-5)', () => {
  for (const file of traceExamples()) {
    const full = buildTimeline({ trace: example(file), motion: 'full' });
    const reduce = buildTimeline({ trace: example(file), motion: 'reduce' });
    assert.deepEqual(reduce.frames, full.frames, file);
    assert.deepEqual(
      reduce.steps.map((s) => [s.first, s.end]),
      full.steps.map((s) => [s.first, s.end]),
      file,
    );
  }
});

void test('row fields keep the wire order of payload.row (K-7)', () => {
  const t = buildTimeline({
    trace: trace(1, () => ({
      kind: 'row-insert',
      actor: 'service',
      payload: { table: 'balances', key: 'k', row: { zeta: 'z', alpha: 'a', mid: 'm' } },
    })),
  });
  const row = t.frames.at(-1)?.rows.get('service')?.[0];
  assert.deepEqual(
    row?.fields.map(([f]) => f),
    ['zeta', 'alpha', 'mid'],
  );
});

void test('newer minor versions load; a skipped event still advances applied (K-4)', () => {
  const newer = JSON.parse(
    readFileSync(
      new URL('../../../docs/contracts/examples/invalid/newer-minor.json', import.meta.url),
      'utf8',
    ),
  ) as Trace;
  assert.equal(newer.schema_version, '1.3');
  assert.equal(buildTimeline({ trace: newer }).skipped.length, 0);
  const far = buildTimeline({
    trace: trace(
      2,
      (seq) => (seq === 1 ? { kind: 'from-the-future', payload: {} } : send('m0')),
      '1.9999',
    ),
  });
  assert.deepEqual(far.skipped, [1]);
  assert.equal(far.frames.at(-1)?.applied, 2);
});

const update = (seq: number, fields: string[], key = 'k0', marker?: string) => ({
  kind: 'row-update',
  actor: 'service',
  payload: {
    table: 'balances',
    key,
    changes: fields.map((field) => ({ field, from: null, to: `v${String(seq)}` })),
  },
  ...(marker === undefined ? {} : { marker }),
});

void test('a row gains at most 32 distinct fields: the 33rd is a scale-limit (AppSec re-review)', () => {
  const started = performance.now();
  // A row insert, then updates of 32 new fields each: the hostile shape from the review.
  assert.throws(
    () =>
      buildTimeline({
        trace: trace(3_000, (seq) =>
          seq === 0
            ? insert(0)
            : update(
                seq,
                Array.from({ length: 32 }, (_, n) => `f${String(seq)}-${String(n)}`),
                'k0',
                seq % 3 === 0 ? `s${String(seq)}` : undefined,
              ),
        ),
      }),
    scaleLimit('/events/1/payload/changes/31/field'),
  );
  assert.ok(performance.now() - started < 1_000);
});

void test('3,000 wide row updates over 1,000 steps stay within a time and heap budget', () => {
  // The insert's status field and 31 more: the widest row the contract allows.
  const fields = Array.from({ length: ROW_FIELDS_MAX - 1 }, (_, n) => `f${String(n)}`);
  const wide = trace(3_000, (seq) =>
    seq === 0
      ? insert(0)
      : update(seq, fields, 'k0', seq % 3 === 0 ? `s${String(seq)}` : undefined),
  );
  const heap = process.memoryUsage().heapUsed;
  const started = performance.now();
  const t = buildTimeline({ trace: wide });
  const elapsed = performance.now() - started;
  const grown = process.memoryUsage().heapUsed - heap;
  assert.equal(t.steps.length, STEPS_MAX);
  assert.ok(elapsed < 2_000, `built in ${String(Math.round(elapsed))} ms`);
  assert.ok(grown < 128 * 1024 * 1024, `heap grew ${String(Math.round(grown / 2 ** 20))} MiB`);
  assert.equal(t.frames.at(-1)?.rows.get('service')?.[0]?.fields.length, ROW_FIELDS_MAX);
});

void test('a trimmed row that is updated comes back without inflating the trimmed count', () => {
  // ROWS_KEPT + 1 inserts trim k0; updating k0 brings it back and trims k1 instead.
  const n = ROWS_KEPT + 1;
  const t = buildTimeline({
    trace: trace(n + 1, (seq) => (seq < n ? insert(seq) : update(seq, ['status']))),
  });
  const end = t.frames.at(-1);
  assert.ok(end);
  const rows = end.rows.get('service') ?? [];
  assert.equal(rows.length, ROWS_KEPT);
  assert.equal(end.trimmed.get('service'), 1, 'one row is hidden: k1');
  assert.equal(rows.at(-1)?.key, 'k0');
  assert.ok(!rows.some((r) => r.key === 'k1'));
});

void test('actors and edges are capped before they are read', () => {
  const t = trace(0, () => ({}));
  const actors = Array.from({ length: ACTORS_MAX + 1 }, (_, i) => ({
    id: `a${String(i)}`,
    kind: 'service',
  }));
  const edges = Array.from({ length: EDGES_TRACE_MAX + 1 }, (_, i) => ({
    id: `e${String(i)}`,
    from: 'client',
    to: 'service',
  }));
  // The trace-level messages: scene building would also refuse these, with the same code and
  // path, so only the message shows that the trace check caught them first.
  assert.throws(
    () => buildTimeline({ trace: { ...t, actors } }),
    (e: unknown) => scaleLimit('/actors')(e) && /at most 64 actors/.test((e as Error).message),
  );
  assert.throws(
    () => buildTimeline({ trace: { ...t, edges } }),
    (e: unknown) => scaleLimit('/edges')(e) && /at most 256 edges/.test((e as Error).message),
  );
});

void test('an unreadable shape points at its event, and messages cut long ids', () => {
  assert.throws(
    () =>
      buildTimeline({
        trace: trace(2, (seq) =>
          seq === 0 ? send('m0') : { ...send('m1'), payload: { msg: 'm1', op: 7 } },
        ),
      }),
    (e: unknown) => isPlayerError(e, 'invalid-trace') && e.path === '/events/1',
  );
  const long = 'x'.repeat(10_000);
  assert.throws(
    () => buildTimeline({ trace: trace(1, () => ({ ...send('m0'), edge: long })) }),
    (e: unknown) =>
      isPlayerError(e, 'invalid-trace') && e.path === '/events/0/edge' && e.message.length < 200,
  );
});

/** A row-insert of `count` fields f0, f1, ... on row k0. */
const wideInsert = (count: number) => ({
  kind: 'row-insert',
  actor: 'service',
  payload: {
    table: 'balances',
    key: 'k0',
    row: Object.fromEntries(Array.from({ length: count }, (_, n) => [`f${String(n)}`, 'v'])),
  },
});

void test('a 32-field row refuses an update that adds a 33rd field, at that change', () => {
  const t = (fields: string[]) =>
    buildTimeline({
      trace: trace(2, (seq) => (seq === 0 ? wideInsert(ROW_FIELDS_MAX) : update(1, fields))),
    });
  assert.doesNotThrow(() => t(['f0', 'f31']), 'changing existing fields is fine');
  assert.throws(() => t(['f0', 'extra']), scaleLimit('/events/1/payload/changes/1/field'));
  assert.throws(
    () => buildTimeline({ trace: trace(1, () => wideInsert(ROW_FIELDS_MAX + 1)) }),
    scaleLimit('/events/0/payload/row'),
  );
});

void test('a row-update finds each field by name: changed in place, new ones appended', () => {
  const t = buildTimeline({
    trace: trace(3, (seq) =>
      seq === 0
        ? wideInsert(3)
        : seq === 1
          ? {
              kind: 'row-update',
              actor: 'service',
              payload: {
                table: 'balances',
                key: 'k0',
                changes: [
                  { field: 'f1', from: 'v', to: 'one' },
                  { field: 'constructor', from: null, to: 'c' },
                  { field: 'f1', from: 'one', to: 'two' },
                ],
              },
            }
          : update(2, ['f0']),
    ),
  });
  const row = t.frames.at(-1)?.rows.get('service')?.[0];
  assert.ok(row);
  assert.deepEqual(
    row.fields.map(([f, v]) => [f, v.type === 'text' ? v.text : v.type]),
    [
      ['f0', 'v2'],
      ['f1', 'two'],
      ['f2', 'v'],
      ['constructor', 'c'],
    ],
  );
});

void test('trace hardening: slugs, change counts, row shape, pointer escaping, row identity', () => {
  const invalid = (path: string) => (e: unknown) =>
    isPlayerError(e, 'invalid-trace') && e.path === path;
  const one = (event: Record<string, unknown>) => buildTimeline({ trace: trace(1, () => event) });
  // Ids, tables and field names are slugs (at most 64, lower-case, digits, single hyphens).
  assert.throws(() => one({ ...send('M0') }), invalid('/events/0/payload/msg'));
  assert.throws(() => one({ ...send(`m${'0'.repeat(64)}`) }), invalid('/events/0/payload/msg'));
  assert.throws(
    () => one({ ...insert(0), payload: { table: 'a/b', key: 'k', row: { status: 'x' } } }),
    invalid('/events/0/payload/table'),
  );
  // A field name that is not a slug is reported with ~ and / escaped (RFC 6901).
  assert.throws(
    () => one({ ...insert(0), payload: { table: 't', key: 'k', row: { 'a~b/c': 'x' } } }),
    invalid('/events/0/payload/row/a~0b~1c'),
  );
  // The row must be an object.
  for (const row of [null, 'row', [1, 2]]) {
    assert.throws(
      () => one({ ...insert(0), payload: { table: 't', key: 'k', row } }),
      invalid('/events/0/payload/row'),
    );
  }
  // A row-update changes 1 to 32 fields.
  assert.throws(() => one(update(0, [])), invalid('/events/0/payload/changes'));
  assert.throws(
    () =>
      one(
        update(
          0,
          Array.from({ length: 33 }, (_, n) => `f${String(n)}`),
        ),
      ),
    scaleLimit('/events/0/payload/changes'),
  );
  // Row identity has no separator to forge: these two rows are different rows.
  assert.notEqual(rowKey('a', 'b-c', 'd'), rowKey('a', 'b', 'c-d'));
  assert.notEqual(rowKey('a', 'b', 'c\u0000d'), rowKey('a', 'b\u0000c', 'd'));
  assert.equal(pointerToken('~/'), '~0~1');
});

void test('a row key is text of at most 256 code points, not UTF-16 code units', () => {
  const astral = String.fromCodePoint(0x1f4b6);
  const keyed = (key: string) => ({
    ...insert(0),
    payload: { table: 'balances', key, row: { status: 'new' } },
  });
  // 256 non-BMP characters are 512 code units: the contract accepts them.
  assert.doesNotThrow(() => buildTimeline({ trace: trace(1, () => keyed(astral.repeat(256))) }));
  assert.throws(
    () => buildTimeline({ trace: trace(1, () => keyed(astral.repeat(257))) }),
    (e: unknown) => isPlayerError(e, 'invalid-trace') && e.path === '/events/0/payload/key',
  );
  assert.throws(
    () => buildTimeline({ trace: trace(1, () => keyed('k'.repeat(257))) }),
    (e: unknown) => isPlayerError(e, 'invalid-trace') && e.path === '/events/0/payload/key',
  );
});

void test('the edge and msg slug checks apply only to the kinds whose 1.0 schema has them (K-4)', () => {
  // A newer (1.3) trace may add edge or msg to another known kind: it is not checked there.
  const extra = {
    ...insert(0),
    edge: 'Not A Slug',
    payload: { table: 'balances', key: 'k0', row: { status: 'new' }, msg: 'Not/A/Slug' },
  };
  assert.doesNotThrow(() => buildTimeline({ trace: trace(1, () => extra, '1.3') }));
  const invalid = (path: string) => (e: unknown) =>
    isPlayerError(e, 'invalid-trace') && e.path === path;
  // Where the 1.0 schema has the field, a non-slug is still refused.
  assert.throws(
    () => buildTimeline({ trace: trace(1, () => ({ ...send('m0'), edge: 'Not A Slug' }), '1.3') }),
    invalid('/events/0/edge'),
  );
  assert.throws(
    () =>
      buildTimeline({
        trace: trace(
          2,
          (seq) =>
            seq === 0
              ? send('m0')
              : { kind: 'timeout', actor: 'client', payload: { msg: 'Not/A/Slug', after: 1 } },
          '1.3',
        ),
      }),
    invalid('/events/1/payload/msg'),
  );
  // A drop has an edge in 1.0: a non-slug one is refused by the slug check, not later.
  assert.throws(
    () =>
      buildTimeline({
        trace: trace(
          2,
          (seq) =>
            seq === 0
              ? send('m0')
              : { kind: 'drop', edge: 'Not A Slug', payload: { msg: 'm0', reason: 'fault' } },
          '1.3',
        ),
      }),
    invalid('/events/1/edge'),
  );
});

void test('a missing state to, ledger account or actor name is a typed error, not a TypeError', () => {
  const invalid = (code: 'invalid-trace' | 'invalid-lesson', path: string) => (e: unknown) =>
    isPlayerError(e, code) && e.path === path;
  assert.throws(
    () =>
      buildTimeline({
        trace: trace(1, () => ({ kind: 'state', actor: 'service', payload: { from: 'idle' } })),
      }),
    invalid('invalid-trace', '/events/0/payload/to'),
  );
  const b1 = example('idempotent-retry.json');
  const noAccount = clone(b1);
  const entry = noAccount.events.find((e) => e.kind === 'post-entry');
  assert.ok(entry);
  Reflect.deleteProperty(entry.payload, 'account');
  assert.throws(
    () => buildTimeline({ trace: noAccount }),
    invalid('invalid-trace', `/events/${String(entry.seq)}/payload/account`),
  );
  const l = clone(lesson('b1-lesson.json'));
  const [first] = l.scene.actors;
  assert.ok(first);
  Reflect.deleteProperty(first, 'name');
  assert.throws(
    () => buildTimeline({ trace: b1, lesson: l }),
    invalid('invalid-lesson', '/scene/actors/0/name'),
  );
});
