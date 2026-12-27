// Scheduler: trace -> timeline (P0-23 acceptance: same trace gives an identical timeline;
// unknown event kind is a typed error, not a crash).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTimeline, type Intent } from '../src/scheduler/timeline.ts';
import { travelTime, MOTION } from '../src/scheduler/motion.ts';
import { PlayerError, isPlayerError } from '../src/errors.ts';
import type { Trace, TraceEvent } from '../src/types/index.ts';
import { clone, example, lesson, traceExamples } from './helpers.ts';

const retry = example('idempotent-retry.json');
const b1 = lesson('b1-lesson.json');

function intentsOf(seq: number, intents: readonly Intent[]): Intent[] {
  return intents.filter((i) => i.seq === seq);
}

void test('the same trace gives an identical timeline', () => {
  for (const name of traceExamples()) {
    const a = buildTimeline({ trace: example(name) });
    const b = buildTimeline({ trace: clone(example(name)) });
    assert.deepStrictEqual(a.steps, b.steps, name);
    assert.deepStrictEqual(a.frames, b.frames, name);
    assert.deepStrictEqual(a.spec, b.spec, name);
    assert.equal(JSON.stringify(a.steps), JSON.stringify(b.steps), name);
  }
  const a = buildTimeline({ trace: retry, lesson: b1 });
  const b = buildTimeline({ trace: clone(retry), lesson: clone(b1) });
  assert.deepStrictEqual(a.steps, b.steps);
  assert.deepStrictEqual(a.frames, b.frames);
});

void test('building a timeline does not change its input', () => {
  const trace = clone(retry);
  const before = JSON.stringify(trace);
  buildTimeline({ trace, lesson: b1 });
  assert.equal(JSON.stringify(trace), before);
});

void test('every valid contract example schedules', () => {
  for (const name of traceExamples()) {
    const t = buildTimeline({ trace: example(name) });
    assert.ok(t.steps.length >= 1, name);
    assert.equal(t.frames.length, t.steps.length + 1, name);
    assert.equal(t.stepOfSeq.length, example(name).events.length, name);
  }
});

void test('lesson steps split the trace at their markers (K-18)', () => {
  const t = buildTimeline({ trace: retry, lesson: b1 });
  assert.deepEqual(
    t.steps.map((s) => [s.id, s.first, s.end]),
    [
      ['stakes', 0, 1],
      ['first-attempt', 1, 9],
      ['reply-lost', 9, 10],
      ['gives-up', 10, 11],
      ['retry', 11, 13],
      ['key-found', 13, 16],
      // A second lesson step bound to the same marker holds no events.
      ['compare', 16, 16],
      ['done', 16, 17],
    ],
  );
  assert.equal(t.markers.get('reply-lost'), 2);
  assert.equal(t.markers.get('key-found'), 5);
  assert.deepEqual(t.unbound, []);
  assert.equal(t.steps[2]?.card, 'failure');
});

void test('without a lesson every marker opens a step', () => {
  const t = buildTimeline({ trace: example('toy-request-response.json') });
  assert.deepEqual(
    t.steps.map((s) => [s.marker, s.first, s.end]),
    [
      ['start', 0, 5],
      ['reply', 5, 6],
      ['done', 6, 7],
    ],
  );
  // No lesson: no card and band intents.
  assert.ok(t.steps.every((s) => s.intents.every((i) => i.seq >= 0)));
});

void test('a lesson step whose marker is missing holds no events and is reported', () => {
  const l = clone(b1);
  const steps = [...l.steps];
  steps.splice(3, 0, { id: 'phantom', part: 'break', card: 'failure', marker: 'not-in-trace' });
  const t = buildTimeline({ trace: retry, lesson: { ...l, steps } });
  assert.deepEqual(t.unbound, ['phantom']);
  const phantom = t.steps.find((s) => s.id === 'phantom');
  assert.equal(phantom?.first, phantom?.end);
  assert.equal(
    t.steps.reduce((n, s) => n + s.end - s.first, 0),
    retry.events.length,
  );
});

void test('travel time is 320 ms plus twice the latency, clamped to 900 ms (MOT-2)', () => {
  assert.equal(travelTime(30, 'full'), 380);
  assert.equal(travelTime(0, 'full'), 320);
  assert.equal(travelTime(290, 'full'), 900);
  assert.equal(travelTime(5000, 'full'), 900);
  assert.equal(travelTime(30, 'reduce'), 0);
});

void test('a send and its receive in one step: appear, travel the whole route, absorb', () => {
  const t = buildTimeline({ trace: retry, lesson: b1 });
  const step = t.steps[1];
  assert.ok(step);
  const send = intentsOf(1, step.intents);
  assert.deepEqual(
    send.map((i) => [i.kind, i.start, i.duration, i.easing, i.from, i.to]),
    [
      ['appear', 0, MOTION.instant, 'fade', undefined, undefined],
      ['travel', 120, 380, 'travel', 'from', 'to'],
    ],
  );
  // The receive starts after its cause ends, plus the 80 ms gap (MOT-3).
  const receive = intentsOf(2, step.intents);
  assert.deepEqual(
    receive.map((i) => [i.kind, i.start]),
    [['absorb', 120 + 380 + 80]],
  );
});

void test('a packet whose drop is in a later step rests at the midpoint (MOT-15)', () => {
  const t = buildTimeline({ trace: retry, lesson: b1 });
  const send = intentsOf(8, t.steps[1]?.intents ?? []);
  const travel = send.find((i) => i.kind === 'travel');
  assert.equal(travel?.to, 'mid');
  assert.equal(travel.duration, 320 / 2);
  assert.deepEqual(
    intentsOf(9, t.steps[2]?.intents ?? []).map((i) => i.kind),
    ['fail'],
  );
  assert.equal(t.frames[2]?.packets.get('m2')?.place, 'mid');
  assert.equal(t.frames[2].packets.get('m2')?.form, 'flight');
  assert.equal(t.frames[3]?.packets.get('m2')?.form, 'failed');
  // The next step clears the dropped packet.
  assert.equal(t.frames[4]?.packets.has('m2'), false);
});

void test('concurrent journal legs keep the gap between them (MON-15)', () => {
  const t = buildTimeline({ trace: retry, lesson: b1 });
  const step = t.steps[1]?.intents ?? [];
  const dr = intentsOf(4, step)[0];
  const cr = intentsOf(5, step)[0];
  assert.ok(dr && cr);
  assert.equal(dr.kind, 'post-entry');
  assert.equal(cr.start, dr.start + dr.duration + MOTION.gap);
});

void test('other events of a concurrent group start together (MOT-5)', () => {
  const trace = clone(example('toy-request-response.json'));
  const events = trace.events.map((e): TraceEvent =>
    e.seq === 3 || e.seq === 4 ? { ...e, concurrent: 'pair' } : e,
  );
  const t = buildTimeline({ trace: { ...trace, events } });
  const a = intentsOf(3, t.steps[0]?.intents ?? [])[0];
  const b = intentsOf(4, t.steps[0]?.intents ?? [])[0];
  assert.equal(a?.start, b?.start);
});

void test('an invariant event that repeats the cell changes nothing (K-5)', () => {
  const trace = clone(retry);
  const inv = trace.events[6];
  assert.ok(inv?.kind === 'invariant');
  const repeat: TraceEvent = { ...inv, seq: 7, t: 33 };
  const events = [
    ...trace.events.slice(0, 7),
    repeat,
    ...trace.events.slice(7).map((e) => ({ ...e, seq: e.seq + 1 })),
  ];
  const t = buildTimeline({ trace: { ...trace, events } });
  const all = t.steps.flatMap((s) => s.intents);
  assert.equal(intentsOf(6, all).length, 1);
  assert.equal(intentsOf(7, all).length, 0);
});

void test('reduced motion: nothing travels and nothing lasts over 120 ms (A11Y-2)', () => {
  for (const name of traceExamples()) {
    const t = buildTimeline({ trace: example(name), motion: 'reduce' });
    for (const i of t.steps.flatMap((s) => s.intents)) {
      assert.ok(i.duration <= 120, `${name}: ${i.kind} ${String(i.duration)}`);
      if (i.kind === 'travel') assert.equal(i.duration, 0);
    }
  }
});

void test('order badges count from 1 in each step (A11Y-3)', () => {
  const t = buildTimeline({ trace: retry, lesson: b1, motion: 'reduce' });
  const orders = (t.steps[1]?.intents ?? []).filter((i) => i.kind === 'appear').map((i) => i.order);
  assert.deepEqual(orders, [1, 2]);
  assert.deepEqual(
    (t.steps[4]?.intents ?? []).filter((i) => i.kind === 'appear').map((i) => i.order),
    [1],
  );
});

void test('an unknown event kind in a known minor version is a typed error', () => {
  const trace = clone(example('toy-request-response.json'));
  const events = trace.events.map((e) =>
    e.seq === 3 ? ({ ...e, kind: 'teleport' } as unknown as TraceEvent) : e,
  );
  assert.throws(
    () => buildTimeline({ trace: { ...trace, events } }),
    (e: unknown) => isPlayerError(e, 'unknown-event-kind') && e.path === '/events/3/kind',
  );
});

void test('an unknown event kind in a newer minor version is skipped (K-4)', () => {
  const trace = clone(example('toy-request-response.json'));
  const events = trace.events.map((e) =>
    e.seq === 3 ? ({ ...e, kind: 'teleport' } as unknown as TraceEvent) : e,
  );
  const t = buildTimeline({ trace: { ...trace, schema_version: '1.3', events } });
  assert.deepEqual(t.skipped, [3]);
  assert.equal(
    intentsOf(
      3,
      t.steps.flatMap((s) => s.intents),
    ).length,
    0,
  );
  const end = t.frames[t.frames.length - 1];
  assert.equal(end?.skipped, 1);
  // The skipped state change left the chip as the next known event set it.
  assert.equal(end.nodes.get('service')?.chip?.word, 'idle');
});

void test('other bad traces are typed errors', () => {
  const toy = example('toy-request-response.json');
  const cases: [string, Trace, string][] = [
    ['unsupported-version', { ...toy, schema_version: '2.0' }, 'major'],
    ['invalid-version', { ...toy, schema_version: 'one' }, 'version'],
    [
      'unknown-reference',
      { ...toy, events: toy.events.map((e) => (e.seq === 1 ? { ...e, edge: 'nowhere' } : e)) },
      'edge',
    ],
    [
      'event-order',
      { ...toy, events: toy.events.map((e) => (e.seq === 2 ? { ...e, seq: 7 } : e)) },
      'seq',
    ],
    [
      'event-order',
      { ...toy, events: toy.events.map((e) => (e.seq === 6 ? { ...e, t: 1 } : e)) },
      'backwards',
    ],
    [
      'invalid-money',
      {
        ...retry,
        events: retry.events.map((e) =>
          e.kind === 'post-entry'
            ? { ...e, payload: { ...e.payload, amount: { minor: '1.5', currency: 'EUR' } } }
            : e,
        ),
      } as unknown as Trace,
      'canonical',
    ],
  ];
  for (const [code, trace, words] of cases) {
    assert.throws(
      () => buildTimeline({ trace }),
      (e: unknown) => e instanceof PlayerError && e.code === code && e.message.includes(words),
      code,
    );
  }
});

void test('a scene over nine nodes is a typed scale-limit error', () => {
  const l = clone(b1);
  const extra = Array.from({ length: 6 }, (_, n) => ({
    id: `extra-${String(n)}`,
    name: `Extra ${String(n)}`,
    icon: 'worker' as const,
    zone: 'external' as const,
    x: 136 + n * 128,
    y: 640,
  }));
  assert.throws(
    () =>
      buildTimeline({
        trace: retry,
        lesson: { ...l, scene: { ...l.scene, actors: [...l.scene.actors, ...extra] } },
      }),
    (e: unknown) => isPlayerError(e, 'scale-limit') && e.path === '/scene/actors',
  );
});

void test('a trace actor missing from the lesson scene is a scene mismatch', () => {
  const l = clone(b1);
  assert.throws(
    () =>
      buildTimeline({
        trace: retry,
        lesson: { ...l, scene: { ...l.scene, actors: l.scene.actors.slice(1) } },
      }),
    (e: unknown) => isPlayerError(e, 'scene-mismatch'),
  );
});

void test('steps stay within the animation limit (MOT-13)', () => {
  for (const name of traceExamples()) {
    for (const s of buildTimeline({ trace: example(name) }).steps)
      assert.ok(s.maxConcurrent <= 12, name);
  }
});

void test('the toy lesson: three steps, each with its card and band', () => {
  const t = buildTimeline({
    trace: example('toy-request-response.json'),
    lesson: lesson('toy-lesson.json'),
  });
  assert.deepEqual(
    t.steps.map((s) => [s.id, s.card, s.first, s.end]),
    [
      ['ask', 'situation', 0, 5],
      ['answer', 'mechanism', 5, 6],
      ['received', 'evidence', 6, 7],
    ],
  );
  for (const s of t.steps) {
    assert.deepEqual(
      s.intents.filter((i) => i.seq < 0).map((i) => [i.kind, i.duration]),
      [
        ['card', MOTION.quick],
        ['band', MOTION.settle],
      ],
    );
  }
  // get-balance is a request; balance answers it.
  assert.equal(t.frames[1]?.messages.get('m1')?.shape, 'request');
  assert.equal(t.frames[2]?.messages.get('m2')?.shape, 'response');
  assert.equal(t.frames[2].packets.get('m2')?.label, 'BALANCE');
});
