// Scene graph: a pure reducer per trace event (K-2), and seek(N) equals play-to-N.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyStep, buildTimeline } from '../src/scheduler/timeline.ts';
import { beginStep, initialScene, reduceEvent } from '../src/scene/reducer.ts';
import { packetLabel, roleOfWord, isCompensatingOp } from '../src/scene/vocabulary.ts';
import { Player } from '../src/player/player.ts';
import type { SceneState } from '../src/scene/types.ts';
import type { Trace, TraceEvent } from '../src/types/index.ts';
import { clone, example, lesson, traceExamples } from './helpers.ts';

const retry = example('idempotent-retry.json');
const b1 = lesson('b1-lesson.json');

/** Freeze deeply, so a reducer that mutates its input throws. */
function freeze<T>(value: T): T {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) return value;
  if (value instanceof Map) {
    for (const v of value.values()) freeze(v);
    for (const m of ['set', 'delete', 'clear'] as const) {
      Object.defineProperty(value, m, {
        value: () => {
          throw new Error('mutated a Map');
        },
      });
    }
  } else if (value instanceof Set) {
    for (const m of ['add', 'delete', 'clear'] as const) {
      Object.defineProperty(value, m, {
        value: () => {
          throw new Error('mutated a Set');
        },
      });
    }
  } else {
    for (const v of Object.values(value)) freeze(v);
  }
  return Object.freeze(value);
}

void test('seek(N) equals play-to-N, for every step of every example', async () => {
  const cases: { trace: Trace; lesson?: typeof b1 }[] = traceExamples().map((n) => ({
    trace: example(n),
  }));
  cases.push({ trace: retry, lesson: b1 });
  for (const c of cases) {
    const t = buildTimeline(c);
    // 1. An independent fold over the events, one step at a time.
    let folded: SceneState = t.frames[0] ?? initialScene(t.spec);
    for (const step of t.steps) {
      folded = applyStep(t, folded, step.index);
      assert.deepStrictEqual(folded, t.frames[step.index + 1]);
    }
    // 2. The player: play continuously to N, then compare with seek(N).
    for (let n = 0; n <= t.steps.length; n++) {
      const played = new Player();
      played.load(c);
      while (played.position < n) await played.step();
      const sought = new Player();
      sought.load(c);
      sought.seek(n);
      assert.deepStrictEqual(played.scene, sought.scene, `position ${String(n)}`);
      assert.equal(played.position, sought.position);
    }
  }
});

void test('the reducer never mutates its input', () => {
  const t = buildTimeline({ trace: retry, lesson: b1 });
  let state = freeze(beginStep(initialScene(t.spec), 0));
  for (const e of retry.events) {
    state = freeze(reduceEvent(state, freeze(clone(e)), t.index));
  }
  assert.equal(state.applied, retry.events.length);
});

void test('the first frame has every node and edge and no state (PERF-6)', () => {
  const t = buildTimeline({ trace: retry, lesson: b1 });
  const first = t.frames[0];
  assert.ok(first);
  assert.equal(first.nodes.size, 4);
  assert.equal(first.edges.size, 2);
  assert.ok([...first.nodes.values()].every((n) => n.chip === null));
  assert.equal(first.packets.size, 0);
  assert.equal(first.invariants.size, 0);
  assert.deepEqual(
    t.spec.zones.map((z) => z.id),
    ['customer', 'services', 'data'],
  );
  assert.deepEqual(
    t.spec.nodes.map((n) => [n.id, n.kind, n.rows]),
    [
      ['client', 'node', 0],
      ['api', 'node', 0],
      ['ledger', 'ledger', 2],
      ['keys', 'store', 1],
    ],
  );
  assert.deepEqual(
    t.spec.edges.map((e) => e.shift),
    [-1, 1],
  );
  assert.deepEqual(t.spec.keys, ['k-7f3a']);
});

void test('the idempotent-retry scene at each step boundary', () => {
  const t = buildTimeline({ trace: retry, lesson: b1 });
  const afterFirst = t.frames[2];
  assert.ok(afterFirst);
  // The row and both legs are in; the reply rests at the midpoint as a response.
  const rows = afterFirst.rows.get('keys') ?? [];
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0]?.fields[0], ['status', { type: 'text', text: 'done' }]);
  assert.equal(rows[0].glyph, 'tick');
  const legs = afterFirst.journal.get('ledger') ?? [];
  assert.deepEqual(
    legs.map((l) => [l.side, l.account, l.amount.minor, l.amount.currency, l.reversal]),
    [
      ['Dr', 'customer-deposit', '12000', 'EUR', false],
      ['Cr', 'merchant-payable', '12000', 'EUR', false],
    ],
  );
  const reply = afterFirst.packets.get('m2');
  assert.equal(reply?.shape, 'response');
  assert.equal(reply.label, 'PAID');
  assert.equal(reply.role, 'in-flight');
  assert.equal(afterFirst.invariants.get('debits-equal-credits')?.status, 'holds');
  assert.ok(afterFirst.lit.has('node:client') && afterFirst.lit.has('packet:m1'));
  // The client times out: chip TIMEOUT in the Waiting role, hourglass on the awaited edge.
  const gaveUp = t.frames[4];
  assert.deepEqual(gaveUp?.nodes.get('client')?.chip, {
    word: 'timeout',
    role: 'waiting',
    key: null,
    ref: null,
    fault: false,
  });
  assert.equal(gaveUp.edges.get('client-to-api')?.badge, 'hourglass');
  // The retry is a request again; the second reply is a response.
  const retried = t.frames[5];
  assert.equal(retried?.messages.get('m3')?.shape, 'request');
  assert.equal(retried.messages.get('m3')?.attempt, 2);
  const keyFound = t.frames[6];
  assert.deepEqual(keyFound?.nodes.get('api')?.chip?.key, 'k-7f3a');
  assert.equal(keyFound.messages.get('m4')?.shape, 'response');
  // The end: nothing in flight, glyphs cleared by the step boundary, nothing lit but the last step.
  const end = t.frames[t.frames.length - 1];
  assert.equal(end?.packets.size, 0);
  assert.equal(end.rows.get('keys')?.[0]?.glyph, null);
});

void test('a duplicate delivery is a ghost and a void strikes a row', () => {
  const t = buildTimeline({ trace: example('duplicate-delivery.json') });
  const redelivery = t.steps.flatMap((st) => st.intents).filter((i) => i.seq === 3);
  assert.deepEqual(
    redelivery.map((i) => [i.kind, i.target, i.duration]),
    [
      ['appear', 'packet:m1#2', 120],
      ['travel', 'packet:m1#2', 320],
      ['absorb', 'packet:m1#2', 120],
    ],
  );
  const after = (t.stepOfSeq[3] ?? 0) + 1;
  assert.equal(t.frames[after]?.messages.get('m1')?.received, 2);
  // Once no later event refers to it and it shows no packet, the message leaves the scene.
  assert.equal(t.frames.at(-1)?.messages.has('m1'), false);
  // A fault-made copy is a ghost for its whole life (NEP-28); its amount stays exact.
  const large = buildTimeline({ trace: example('large-values.json') });
  const copy = large.frames[1]?.messages.get('m2');
  assert.equal(copy?.ghost, true);
  assert.equal(copy.injected, true);
  assert.equal(copy.amount?.minor, '9007199254740993000');
  const trace = clone(retry);
  const events = trace.events.map((e): TraceEvent =>
    e.kind === 'row-update'
      ? {
          ...e,
          payload: {
            ...e.payload,
            changes: [{ field: 'status', from: 'in-progress', to: 'voided' }],
          },
        }
      : e,
  );
  const voided = buildTimeline({ trace: { ...trace, events } });
  const row = [...(voided.frames.at(-1)?.rows.values() ?? [])].flat()[0];
  assert.equal(row?.struck, true);
});

void test('a reversal leg is marked, and the original stays (MON-16)', () => {
  const trace = clone(retry);
  const legs = trace.events.filter((e) => e.kind === 'post-entry');
  const reversal = legs.map((e, n): TraceEvent => {
    return {
      ...e,
      seq: trace.events.length + n,
      t: 2000,
      concurrent: 'post-e2',
      payload: { ...e.payload, entry: 'e2', side: e.payload.side === 'Dr' ? 'Cr' : 'Dr' },
    };
  });
  const t = buildTimeline({ trace: { ...trace, events: [...trace.events, ...reversal] } });
  const journal = t.frames.at(-1)?.journal.get('ledger') ?? [];
  assert.deepEqual(
    journal.map((l) => [l.entry, l.side, l.reversal]),
    [
      ['e1', 'Dr', false],
      ['e1', 'Cr', false],
      ['e2', 'Cr', true],
      ['e2', 'Dr', true],
    ],
  );
});

void test('an entry is a reversal only when all its legs match one earlier entry (MON-16)', () => {
  const run = (path: string) => {
    const file = new URL(`../../../${path}`, import.meta.url);
    const trace = JSON.parse(readFileSync(file, 'utf8')) as Trace;
    const t = buildTimeline({ trace });
    return [...(t.frames.at(-1)?.journal.values() ?? [])].flat();
  };
  const marked = (path: string) =>
    run(path)
      .filter((l) => l.reversal)
      .map((l) => `${l.entry} ${l.account} ${l.side}`);
  const d3 = 'lessons/d3-saga-for-transfers/golden';
  // The credit takes the money out of clearing: one leg matches the debit, and the entry does not.
  const good = 'crates/sim-wasm/tests/fixtures/module-d-saga-choreographed-success.expected.json';
  for (const path of [good, `${d3}/no-saga-good.snap.json`, `${d3}/saga-crash.snap.json`]) {
    assert.equal(run(path).length, 4, path);
    assert.deepEqual(marked(path), [], path);
  }
  for (const id of ['saga-refused', 'saga-late-credit'])
    assert.deepEqual(marked(`${d3}/${id}.snap.json`), ['e2 clearing Dr', 'e2 wallet-a Cr'], id);
  // A settlement clears a payment, and does not reverse it.
  const g1 = 'lessons/g1-reconciliation/golden/tolerance-good-day.snap.json';
  assert.equal(run(g1).length, 12);
  assert.deepEqual(marked(g1), []);
});

void test('an entry with one more leg than the earlier entry is not a reversal (MON-16)', () => {
  const trace = clone(retry);
  const legs = trace.events.filter((e) => e.kind === 'post-entry');
  const next = [...legs, ...legs.slice(1)].map((e, n): TraceEvent => {
    return {
      ...e,
      seq: trace.events.length + n,
      t: 2000,
      concurrent: 'post-e2',
      payload: {
        ...e.payload,
        entry: 'e2',
        account: n === legs.length ? 'fee-income' : e.payload.account,
        side: e.payload.side === 'Dr' ? 'Cr' : 'Dr',
      },
    };
  });
  const t = buildTimeline({ trace: { ...trace, events: [...trace.events, ...next] } });
  const journal = t.frames.at(-1)?.journal.get('ledger') ?? [];
  assert.deepEqual(
    journal.map((l) => l.reversal),
    [false, false, false, false, false],
  );
});

void test('an invariant remembers the step of its first violation (INV-6)', () => {
  const t = buildTimeline({ trace: example('duplicate-without-key.json') });
  const end = t.frames.at(-1);
  const violated = [...(end?.invariants.values() ?? [])].find((i) => i.status === 'violated');
  assert.ok(violated);
  assert.equal(typeof violated.violatedAtStep, 'number');
});

void test('vocabulary: roles, compensating ops and packet labels', () => {
  assert.equal(roleOfWord('committed'), 'committed');
  assert.equal(roleOfWord('crashed'), 'failed');
  assert.equal(roleOfWord('idle'), null);
  assert.equal(roleOfWord('Committed'), null);
  assert.ok(isCompensatingOp('refund-payment'));
  assert.ok(!isCompensatingOp('pay'));
  assert.equal(packetLabel('pay'), 'PAY');
  assert.equal(packetLabel('get-balance'), 'GB');
  assert.equal(packetLabel('balance'), 'BAL');
  assert.equal(packetLabel('a-b-c-d-e'), 'ABCD');
});

void test('the bar shows only the invariants a lesson declares; a trace-only one has no cell', () => {
  const declared = buildTimeline({ trace: retry, lesson: b1 });
  assert.deepEqual(
    declared.spec.invariants.map((i) => i.id),
    b1.invariants.map((i) => i.id),
  );
  // The trace carries an invariant the lesson does not declare: it is left off the bar.
  const carried = retry.events.flatMap((e) => (e.kind === 'invariant' ? [e.payload.id] : []));
  const [kept, dropped] = [carried[0], carried.find((id) => id !== carried[0])];
  assert.ok(kept && dropped, 'the trace carries two invariants');
  const narrow = { ...clone(b1), invariants: [{ id: kept, label: 'Kept' }] };
  const t = buildTimeline({ trace: retry, lesson: narrow });
  assert.deepEqual(
    t.spec.invariants.map((i) => i.id),
    [kept],
  );
  assert.ok(!t.spec.invariants.some((i) => i.id === 'paid-means-charged'));
});

void test('a lesson that declares no invariants shows what the trace carries', () => {
  const bare = { ...clone(b1), invariants: [] };
  const t = buildTimeline({ trace: retry, lesson: bare });
  const carried = new Set(
    retry.events.flatMap((e) => (e.kind === 'invariant' ? [e.payload.id] : [])),
  );
  assert.ok(carried.size > 0);
  assert.deepEqual(new Set(t.spec.invariants.map((i) => i.id)), carried);
  // The toy lesson fixture declares none, so its bar is the trace's.
  const toy = buildTimeline({
    trace: example('toy-request-response.json'),
    lesson: lesson('toy-lesson.json'),
  });
  assert.deepEqual(
    toy.spec.invariants.map((i) => i.id),
    [],
  );
});
