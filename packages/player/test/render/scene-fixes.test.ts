// The scenes of lessons E1, E2 and D1 (#300 to #306, #310): each run is a committed golden trace,
// drawn on the [scene] of its lesson.toml.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { renderFrameSvg } from '../../src/render/svg/renderer.ts';
import { makeContext } from '../../src/render/svg/context.ts';
import { nodeBox, type Box } from '../../src/render/svg/edge-router.ts';
import { packetBoxes, stackResting } from '../../src/render/svg/packet.ts';
import { restingPackets } from '../../src/render/svg/rest.ts';
import { motionKeyframes, stageTree } from '../../src/render/svg/motion.ts';
import { stateDiff } from '../../src/card/state-diff.ts';
import { roleOfWord } from '../../src/scene/vocabulary.ts';
import { formatWireAmount } from '../../src/money.ts';
import { quantityReading } from '../../src/invariant-bar/quantity.ts';
import type { MotionMode } from '../../src/scheduler/motion.ts';
import { buildTimeline, type Timeline } from '../../src/scheduler/timeline.ts';
import type { Lesson, Trace } from '../../src/types/index.ts';
import { lesson } from '../helpers.ts';
import { frameAt, transitionAt } from './cases.ts';

const SCALES = [0.72, 0.8, 0.86, 1];
const lessons = new URL('../../../../lessons/', import.meta.url);

/** The `{ key = "value", x = 1 }` rows of one list of the [scene] block. */
function rows(toml: string, list: string): Record<string, string | number>[] {
  const block = new RegExp(`^${list} = \\[\\n([\\s\\S]*?)^\\]`, 'm').exec(toml)?.[1] ?? '';
  return [...block.matchAll(/\{([^}]*)\}/g)].map((row) =>
    Object.fromEntries(
      [...(row[1] ?? '').matchAll(/(\w+) = (?:"([^"]*)"|(\d+))/g)].map((m) => [
        m[1] ?? '',
        m[2] ?? Number(m[3]),
      ]),
    ),
  );
}

/** A run of a lesson, with one step for each marker. */
function play(slug: string, run: string, markers: string[], motion: MotionMode): Timeline {
  const toml = readFileSync(new URL(`${slug}/lesson.toml`, lessons), 'utf8');
  const trace = JSON.parse(
    readFileSync(new URL(`${slug}/golden/${run}.snap.json`, lessons), 'utf8'),
  ) as Trace;
  const l = {
    ...lesson('b1-lesson.json'),
    scene: { actors: rows(toml, 'actors'), edges: rows(toml, 'edges') },
    invariants: [],
    steps: markers.map((marker) => ({ id: marker, part: 'fix', card: 'mechanism', marker })),
  } as unknown as Lesson;
  return buildTimeline({ trace, lesson: l, motion });
}

const E1 = 'e1-circuit-breaker-bulkhead';
const E2 = 'e2-rate-limiting-open-banking';
const D1 = 'd1-dual-writes-outbox-cdc';
const G1 = 'g1-reconciliation';
const slowCore = (motion: MotionMode) =>
  play(E1, 'shared-pool-slow', ['start', 'wallet-start', 'deadline-missed', 'wallet-paid'], motion);

const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width - 0.01 &&
  b.x < a.x + a.width - 0.01 &&
  a.y < b.y + b.height - 0.01 &&
  b.y < a.y + a.height - 0.01;

/** The boxes of every packet of a still, one list for each packet. */
function packets(t: Timeline, p: number, scale: number): Box[][] {
  const { state, motion, step } = frameAt(t, p);
  const ctx = makeContext(t.spec, state, motion, step, 'ls-', scale);
  const fixed = [...state.packets.values()];
  return [...fixed, ...stackResting(ctx, restingPackets(state, step, motion), fixed)].map((q) =>
    packetBoxes(ctx, q),
  );
}

function apart(all: Box[][], what: string): void {
  all.forEach((a, i) => {
    for (const b of all.slice(i + 1)) assert.ok(!a.some((x) => b.some((y) => overlap(x, y))), what);
  });
}

void test('A11Y-33: four replies on the 56 px rail rest in a row, off both nodes (#300, E2 same-rule)', () => {
  const t = play(E2, 'token-bucket-app-burst', ['burst', 'normal-start'], 'reduce');
  for (const scale of SCALES) {
    const all = packets(t, 1, scale);
    assert.equal(all.length, 4);
    apart(all, `two replies touch at scale ${String(scale)}`);
    for (const node of t.spec.nodes)
      for (const box of all.flat())
        assert.ok(!overlap(box, nodeBox(node)), `a reply covers ${node.id}`);
    // Each badge follows its own packet: 5 to 8, left to right, level with the row.
    const svg = renderFrameSvg(frameAt(t, 1), { scale });
    const at = (id: string) =>
      Number(
        new RegExp(`data-id="order:packet:${id}" transform="translate\\(([\\d.]+)`).exec(svg)?.[1],
      );
    const ids = [...frameAt(t, 1).state.messages.values()].filter((m) => m.shape === 'response');
    assert.equal(ids.length, 4);
    ids.forEach((m, i) => {
      const box = all[i]?.[0];
      assert.ok(box);
      assert.ok(at(m.msg) > box.x + box.width);
      assert.ok(at(m.msg) - (box.x + box.width) < 13 / scale);
    });
  }
});

void test('A11Y-33: requests and replies on the 56 px pair rest in one row, each badge clear (#300, E2)', () => {
  for (const [run, step] of [
    ['shared-limit-quiet', 1],
    ['shared-limit-burst', 1],
    ['token-bucket-burst', 1],
  ] as const) {
    const t = play(E2, run, ['burst', 'normal-start'], 'reduce');
    for (const scale of SCALES) {
      const what = `${run} at ${String(scale)}`;
      const all = packets(t, step, scale);
      assert.ok(all.length >= 3, what);
      apart(all, what);
      for (const node of t.spec.nodes)
        for (const box of all.flat())
          assert.ok(!overlap(box, nodeBox(node)), `${what}: a packet covers ${node.id}`);
      const svg = renderFrameSvg(frameAt(t, step), { scale });
      const badges = [
        ...svg.matchAll(/data-id="order:[^"]*" transform="translate\(([\d.]+)[ ,]+([\d.]+)/g),
      ].map((m) => ({
        x: Number(m[1]) - 8 / scale,
        y: Number(m[2]) - 8 / scale,
        width: 16 / scale,
        height: 16 / scale,
      }));
      assert.ok(badges.length >= 4, what);
      apart([...all, ...badges.map((b) => [b])], `${what}, badges`);
    }
  }
});

void test('K-15: a request after a delivered reply is a request, and the replies are responses (#301)', () => {
  const t = play(E2, 'shared-limit-burst', ['burst', 'normal-start', 'follow-up-rejected'], 'full');
  const shapes = t.frames.flatMap((f) => [...f.messages.values()]);
  assert.ok(shapes.some((m) => m.op === 'request' && m.msg === 'm11'));
  for (const m of shapes)
    assert.equal(m.shape, m.op === 'request' ? 'request' : 'response', `${m.msg} ${m.op}`);
  const relay = play(D1, 'outbox-relay-crash', ['start', 'republished'], 'full');
  const published = relay.frames
    .flatMap((f) => [...f.messages.values()])
    .filter((m) => m.edge === 'relay-to-broker');
  assert.ok(published.some((m) => m.attempt === 2));
  for (const m of published) assert.equal(m.shape, 'request');
});

void test('K-13: the roles of the breaker and pool words (#302)', () => {
  assert.equal(roleOfWord('open'), 'waiting');
  assert.equal(roleOfWord('slow'), 'waiting');
  assert.equal(roleOfWord('half-open'), 'in-flight');
  for (const word of ['closed', 'up', 'in-use-0', 'in-use-8']) assert.equal(roleOfWord(word), null);
});

void test('CMP-4: an actor that the run does not have is not drawn, and the others keep their place (#303)', () => {
  const naive = slowCore('full');
  const fix = play(E1, 'breaker-bulkhead-slow', ['start'], 'full');
  const ids = (t: Timeline) => t.spec.nodes.map((n) => n.id);
  assert.ok(ids(naive).includes('shared-pool') && !ids(naive).includes('breaker'));
  assert.ok(!ids(fix).includes('shared-pool') && ids(fix).includes('breaker'));
  const svg = renderFrameSvg(frameAt(naive, 1));
  assert.ok(!svg.includes('Circuit breaker') && svg.includes('Shared pool'));
  for (const n of naive.spec.nodes) {
    const same = fix.spec.nodes.find((m) => m.id === n.id);
    if (same) assert.deepEqual([same.x, same.y], [n.x, n.y]);
  }
});

void test('MOT-15: two packets that wait on one rail do not share a place, and keep it (#303)', () => {
  for (const motion of ['full', 'reduce'] as const) {
    const t = slowCore(motion);
    const waiting = (p: number) => [...(t.frames[p]?.packets.values() ?? [])];
    assert.deepEqual(
      waiting(1).map((q) => q.slot),
      [undefined, 1],
    );
    for (const scale of SCALES) apart(packets(t, 1, scale), `${motion} at ${String(scale)}`);
    // The second packet keeps its place when the first one leaves.
    for (let p = 2; p < t.frames.length; p++)
      for (const q of waiting(p)) {
        const before = waiting(p - 1).find((b) => b.id === q.id);
        if (before) assert.equal(q.slot, before.slot);
      }
  }
});

void test('MOT-15: a packet travels to its waiting place, and leaves from it (#303)', () => {
  const t = slowCore('full');
  const second = [...frameAt(t, 1).state.packets.values()][1];
  assert.ok(second);
  const id = `packet:${second.id}`;
  const ctx = makeContext(t.spec, frameAt(t, 1).state, 'full', null, 'ls-', 1);
  const box = packetBoxes(ctx, second)[0];
  assert.ok(box);
  const place = `translate(${String(box.x + box.width / 2)}px, ${String(box.y + box.height / 2)}px)`;
  const moves = (p: number) => {
    const tr = transitionAt(t, p);
    const { segments } = stageTree(tr, {});
    return motionKeyframes(tr, {}, segments)
      .filter((a) => a.id === id)
      .flatMap((a) => a.keyframes)
      .filter((k) => k.transform !== undefined);
  };
  assert.equal(moves(0).at(-1)?.transform, place);
  const leaves = t.steps.findIndex(
    (s, i) => i > 0 && s.intents.some((x) => x.target === id && x.kind === 'travel'),
  );
  assert.ok(leaves > 0);
  assert.equal(moves(leaves)[0]?.transform, place);
});

void test('K-28: the seq field of a row is a sequence stamp, and the row says it in words (#305)', () => {
  const t = play(D1, 'outbox-crash', ['start', 'posted'], 'full');
  const svg = renderFrameSvg(frameAt(t, 2));
  const row = /data-id="row:outbox[\s\S]*?ls-stamp"[\s\S]*?ls-stamp__text[^>]*>1</.exec(svg);
  assert.ok(row);
  assert.match(row[0], /aria-label="p1, seq 1, status published"/);
});

void test('NEP-10: a queue with no row is a node, a store with no row is a table (#306)', () => {
  const kind = (t: Timeline, id: string) => t.spec.nodes.find((n) => n.id === id)?.kind;
  assert.equal(kind(play(D1, 'dual-write-crash', ['start'], 'full'), 'broker'), 'node');
  assert.equal(kind(play(G1, 'tolerance-good-day', ['start'], 'full'), 'breaks'), 'store');
});

void test('CMP-4: a dual write draws no outbox and no relay (#303)', () => {
  const ids = (run: string) => play(D1, run, ['start'], 'full').spec.nodes.map((n) => n.id);
  assert.deepEqual(ids('dual-write-crash'), [
    'app',
    'payments',
    'ledger',
    'broker',
    'notifications',
  ]);
  assert.equal(ids('outbox-crash').length, 7);
});

void test('K-27: a unit is singular at a count of 1, in the cell, the row name and the strip (#310)', () => {
  const text = (qty: string, unit: string) => formatWireAmount({ qty, unit });
  assert.equal(text('1', 'messages'), '1 message');
  assert.equal(text('2', 'messages'), '2 messages');
  assert.equal(text('0', 'messages'), '0 messages');
  assert.equal(text('1', 'retry-attempts'), '1 retry attempt');
  assert.equal(text('1', 'loss'), '1 loss');
  const one = { qty: '1', unit: 'payments' };
  const reading = quantityReading({
    measured: one,
    expected: { qty: '0', unit: 'payments' },
    discrepancy: one,
  });
  assert.equal(reading?.detail, '1 payment, expected 0 payments (+1 payment).');
  const t = play(D1, 'outbox-crash', ['start', 'notified'], 'full');
  const svg = renderFrameSvg(frameAt(t, 2));
  assert.match(svg, /aria-label="p1, sent 1 message"/);
  assert.match(svg, />1 message</);
});

/** Each run of the four lessons, with a step for each marker of its trace. */
const RUNS = [E1, E2, D1, G1].flatMap((slug) =>
  readdirSync(new URL(`${slug}/golden/`, lessons))
    .filter((f) => f.endsWith('.snap.json'))
    .map((f) => [slug, f.replace('.snap.json', '')] as const),
);
const markersOf = (slug: string, run: string): string[] => {
  const trace = JSON.parse(
    readFileSync(new URL(`${slug}/golden/${run}.snap.json`, lessons), 'utf8'),
  ) as Trace;
  return [...new Set(trace.events.flatMap((e) => (e.marker ? [e.marker] : [])))];
};

void test('no text in a scene of E1, E2, D1 and G1 is cut, at each scale (NEP-13)', () => {
  let texts = 0;
  for (const [slug, run] of RUNS) {
    const t = play(slug, run, markersOf(slug, run), 'reduce');
    for (let p = 0; p < t.frames.length; p++)
      for (const scale of SCALES) {
        const svg = renderFrameSvg(frameAt(t, p), { scale });
        texts += svg.split('<text').length - 1;
        const cut = [...svg.matchAll(/>([^<>]*…)</g)].map((m) => m[1]);
        assert.deepEqual(cut, [], `${run} frame ${String(p)} at ${String(scale)}`);
      }
  }
  assert.ok(texts > 5000, String(texts));
});

void test('K-13: the roles of the saga words: a stuck saga waits, and no word is a success', () => {
  for (const word of ['debiting', 'crediting']) assert.equal(roleOfWord(word), 'in-flight');
  assert.equal(roleOfWord('cancelling'), 'compensating');
  for (const word of ['requested', 'stuck', 'needs-repair'])
    assert.equal(roleOfWord(word), 'waiting');
});

void test('K-29: an open break keeps the hourglass, and a cleared break keeps the tick', () => {
  const run = 'zero-tolerance-three-faults';
  const t = play(G1, run, markersOf(G1, run), 'reduce');
  const glyphs = (p: number): Record<string, string> => {
    const svg = renderFrameSvg(frameAt(t, p));
    const rows = svg.split('data-id="row:breaks/').slice(1);
    return Object.fromEntries(
      rows.map((r) => [
        /^[^/"]+\/([^"]+)"/.exec(r)?.[1] ?? '',
        /<use[^>]*ls-table__glyph[^>]*#[\w-]*glyph-(\w+)"/.exec(r)?.[1] ?? '',
      ]),
    );
  };
  assert.deepEqual(glyphs(t.frames.length - 1), {
    'in-1': 'hourglass',
    'in-3': 'hourglass',
    'in-2': 'tick',
  });
});

void test('K-30, NEP-13: a saga table shows its end states whole, and needs-repair has no tick', () => {
  const words = { compensated: 0, 'needs-repair': 0 };
  for (const run of ['failed-compensation', 'choreographed-stopped']) {
    const url = `../../../../crates/sim-wasm/tests/fixtures/module-d-saga-${run}.expected.json`;
    const trace = JSON.parse(readFileSync(new URL(url, import.meta.url), 'utf8')) as Trace;
    const t = buildTimeline({ trace, motion: 'reduce' });
    const last = frameAt(t, t.frames.length - 1);
    for (const scale of SCALES) {
      const svg = renderFrameSvg(last, { scale });
      for (const word of ['compensated', 'needs-repair'] as const)
        for (const row of svg.split('data-id="row:').slice(1)) {
          if (!row.includes(`status ${word}`) && !row.includes(`status ${word.replace('-', ' ')}`))
            continue;
          words[word]++;
          assert.ok(row.includes(`>${word}</text>`), `${word} is cut at ${String(scale)}`);
          if (word === 'needs-repair') assert.match(row, /ls-table__glyph[^>]*glyph-hourglass"/);
        }
    }
  }
  assert.deepEqual(words, { compensated: SCALES.length, 'needs-repair': SCALES.length });
});

/** A row of a store in the drawn still: its class, its gutter glyph and its accessible name. */
function rowsOf(svg: string, store: string): Record<string, string> {
  const found = [
    ...svg.matchAll(
      /<g class="(ls-row[^"]*)" data-id="row:([^/"]+)\/[^/"]+\/([^"]+)"[^>]*aria-label="([^"]*)"[\s\S]*?<\/g>/g,
    ),
  ].filter((m) => m[2] === store);
  return Object.fromEntries(
    found.map(([all, cls = '', , key = '', name = '']) => [
      key,
      [
        cls,
        /<use[^>]*ls-table__glyph[^>]*glyph-(\w+)"/.exec(all)?.[1] ?? '-',
        /<text class="ls-table__cell ls-failed"[^>]*>(\w+)</.exec(all)?.[1] ?? '-',
        name,
      ].join('|'),
    ]),
  );
}

const EMPTY = {
  schema_version: '1.1',
  model: 'm',
  scenario: 's',
  seed: '1',
  faults: [],
  edges: [],
} as const;

void test('K-31: a row with the value failed or wrong keeps the cross, in the chart and in the card', () => {
  const row = (key: string, fields: Record<string, string>) => ({
    kind: 'row-insert',
    actor: 'fees',
    payload: { table: 'event', key, row: fields },
  });
  const events = [
    row('a', { 'read-as': 'a', status: 'failed' }),
    row('b', { 'read-as': 'wrong', status: 'delivered' }),
    row('c', { 'read-as': 'c', status: 'rejected' }),
    row('d', { 'read-as': 'failed-fee', status: 'delivered' }),
    {
      kind: 'row-update',
      actor: 'fees',
      marker: 'later',
      payload: {
        table: 'event',
        key: 'd',
        changes: [{ field: 'status', from: 'delivered', to: 'wrong' }],
      },
    },
    {
      kind: 'row-update',
      actor: 'fees',
      marker: 'end',
      payload: {
        table: 'event',
        key: 'c',
        changes: [{ field: 'status', from: 'rejected', to: 'done' }],
      },
    },
  ].map((e, seq) => ({ seq, t: seq, ...(seq === 0 && { marker: 'start' }), ...e }));
  const trace = { ...EMPTY, actors: [{ id: 'fees', kind: 'store' }], events } as unknown as Trace;
  const l = {
    ...lesson('b1-lesson.json'),
    scene: {
      actors: [{ id: 'fees', name: 'Fees', icon: 'worker', zone: 'services', x: 400, y: 200 }],
      edges: [],
    },
    invariants: [],
    steps: ['start', 'later', 'end'].map((marker) => ({
      id: marker,
      part: 'fix',
      card: 'mechanism',
      marker,
    })),
  } as unknown as Lesson;
  const t = buildTimeline({ trace, lesson: l, motion: 'reduce' });
  const at = (p: number) => rowsOf(renderFrameSvg(frameAt(t, p)), 'fees');
  assert.deepEqual(at(1), {
    a: 'ls-row ls-failed|cross|failed|a, read-as a, status failed',
    b: 'ls-row ls-failed|cross|wrong|b, read-as wrong, status delivered',
    c: 'ls-row|tick|-|c, read-as c, status rejected',
    d: 'ls-row|tick|-|d, read-as failed-fee, status delivered',
  });
  // The cross stays on later steps, when the mark of a touched row is gone.
  assert.deepEqual(at(3), {
    a: 'ls-row ls-failed|cross|failed|a, read-as a, status failed',
    b: 'ls-row ls-failed|cross|wrong|b, read-as wrong, status delivered',
    c: 'ls-row|tick|-|c, read-as c, status done',
    d: 'ls-row ls-failed|cross|wrong|d, read-as failed-fee, status wrong',
  });
  const card = [0, 1, 2].map((i) => stateDiff(t, i).map((line) => line.glyph));
  assert.deepEqual(card, [['cross', 'cross', 'tick', 'tick'], ['cross'], ['tick']]);
  assert.equal(roleOfWord('wrong'), 'failed');
});

/** The text of a store: its name and its rows, to the baseline of the last one. */
const textOf = (node: Box, k: number): Box => ({
  x: node.x,
  y: node.y + 21,
  width: node.width - 6 * k,
  height: node.height - 36,
});

void test('A11Y-33: no packet at rest covers the text of a table, and no tag (C1, G3 CONFIRM)', () => {
  // The steps of the lesson: `COPY` and `CONFIRM` are in one step, and `CONFIRM` covered the first row.
  const t = play('c1-replication-and-rpo', 'async-good', ['start', 'posted'], 'reduce');
  let seen = 0;
  for (const scale of SCALES)
    for (let p = 1; p < t.frames.length; p++) {
      const all = packets(t, p, scale);
      apart(all, `two packets touch at step ${String(p)}, scale ${String(scale)}`);
      seen += all.length;
      for (const node of t.spec.nodes) {
        if (!t.frames[p]?.rows.get(node.id)?.length) continue;
        for (const box of all.flat())
          assert.ok(
            !overlap(box, textOf(nodeBox(node), 1 / scale)),
            `the text of ${node.id} at step ${String(p)}, scale ${String(scale)}`,
          );
      }
    }
  assert.ok(seen > 0);
});

void test('A11Y-33: a packet with no room on a short rail rests beside it, off the text (D7 same-id)', () => {
  const send = (msg: string, edge: string) => ({
    kind: 'send',
    actor: edge.split('-to-')[0],
    edge,
    payload: { msg, op: 'event', key: msg },
  });
  const events = [
    {
      kind: 'row-insert',
      actor: 'fees',
      payload: { table: 'event', key: 'id', row: { status: 'delivered' } },
    },
    {
      kind: 'row-insert',
      actor: 'broker',
      payload: { table: 'log', key: 'p1', row: { status: 'pending' } },
    },
    send('m1', 'fees-to-broker'),
    send('m2', 'broker-to-fees'),
    { kind: 'receive', actor: 'fees', edge: 'broker-to-fees', payload: { msg: 'm2' } },
  ].map((e, seq) => ({ seq, t: seq, ...(seq === 0 && { marker: 'start' }), ...e }));
  const actors = [
    { id: 'fees', name: 'Fee service', icon: 'worker', zone: 'services', x: 784, y: 128 },
    { id: 'broker', name: 'Broker', icon: 'message-broker', zone: 'services', x: 784, y: 304 },
  ];
  const edges = [
    { id: 'broker-to-fees', from: 'broker', to: 'fees', style: 'async' },
    { id: 'fees-to-broker', from: 'fees', to: 'broker', style: 'async' },
  ];
  const trace = {
    ...EMPTY,
    actors: actors.map(({ id }) => ({ id, kind: 'store' })),
    edges,
    events,
  } as unknown as Trace;
  const l = {
    ...lesson('b1-lesson.json'),
    scene: {
      actors,
      edges,
    },
    invariants: [],
    steps: [{ id: 'start', part: 'fix', card: 'mechanism', marker: 'start' }],
  } as unknown as Lesson;
  const t = buildTimeline({ trace, lesson: l, motion: 'reduce' });
  for (const scale of SCALES) {
    const all = packets(t, 1, scale);
    assert.equal(all.length, 2);
    apart(all, `two packets touch at scale ${String(scale)}`);
    for (const node of t.spec.nodes)
      for (const box of all.flat())
        assert.ok(
          !overlap(box, textOf(nodeBox(node), 1 / scale)),
          `the text of ${node.id} at scale ${String(scale)}`,
        );
  }
});
