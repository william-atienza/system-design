// A step shows each value of a row and of a chip in order (NEP-9, NEP-14). A row that is new and
// then changes in one step shows its first value first, and never its last value too early.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { motionKeyframes, PASSING_VALUES_MAX, stageTree } from '../../src/render/svg/motion.ts';
import { sceneTree } from '../../src/render/svg/scene.ts';
import { countElements, walk, type VNode } from '../../src/render/svg/vtree.ts';
import { buildTimeline, type Timeline } from '../../src/scheduler/timeline.ts';
import type { MotionMode } from '../../src/scheduler/motion.ts';
import { reduceSpecs } from '../../src/a11y/reduced-driver.ts';
import type { MotionSpec, StepTransition } from '../../src/render/renderer.ts';
import type { Trace } from '../../src/types/index.ts';
import { cases, frameAt, transitionAt } from './cases.ts';

const attr = (n: VNode, name: string) => n.attrs.find(([k]) => k === name)?.[1];
const eur = (minor: string) => ({ minor, currency: 'EUR' });
const ROW = 'row:ledger/account/held';
const CHIP = 'chip:shop';

type Event = Record<string, unknown>;
const insert = (minor: string): Event => ({
  kind: 'row-insert',
  actor: 'ledger',
  payload: { table: 'account', key: 'held', row: { amount: eur(minor) } },
});
const update = (from: string, to: string): Event => ({
  kind: 'row-update',
  actor: 'ledger',
  payload: {
    table: 'account',
    key: 'held',
    changes: [{ field: 'amount', from: eur(from), to: eur(to) }],
  },
});
const chip = (to: string, more: Event = {}): Event => ({
  kind: 'state',
  actor: 'shop',
  payload: { to },
  ...more,
});
/** A message that travels: it takes time, so the values around it do not touch. */
const message = (msg: string): Event[] => [
  { kind: 'send', actor: 'shop', edge: 'shop-to-ledger', payload: { msg, op: 'pay' } },
  { kind: 'receive', actor: 'ledger', edge: 'shop-to-ledger', payload: { msg } },
];

/** A run of one step, or of two with `split`: the second starts at that event. */
function run(events: readonly Event[], motion: MotionMode, split?: number): Timeline {
  const trace = {
    schema_version: '1.1',
    model: 'm',
    scenario: 's',
    seed: '1',
    faults: [],
    actors: [
      { id: 'shop', kind: 'client' },
      { id: 'ledger', kind: 'store' },
    ],
    edges: [{ id: 'shop-to-ledger', from: 'shop', to: 'ledger' }],
    events: events.map((e, seq) => ({
      seq,
      t: seq * 10,
      ...(seq === split && { marker: 'second' }),
      ...e,
    })),
  } as unknown as Trace;
  return buildTimeline({ trace, motion });
}

/** The animations that the driver plays: in reduced motion, those of the reduced driver. */
function played(tr: StepTransition): (Pick<MotionSpec, 'keyframes' | 'timing'> & { id: string })[] {
  const { segments } = stageTree(tr, {});
  return motionKeyframes(tr, {}, segments).flatMap((a) => {
    const spec = { ...a, target: a as unknown as MotionSpec['target'] };
    const list = tr.motion === 'reduce' ? reduceSpecs([spec]) : [spec];
    return list.map(({ keyframes, timing }) => ({ id: a.id, keyframes, timing }));
  });
}

/**
 * The opacity of an element at a time of the step. An animation fills before and after itself. One
 * with no start value starts at what the animation before it gives.
 */
function opacityAt(list: ReturnType<typeof played>, id: string, time: number): number {
  let value = 1;
  for (const { keyframes, timing } of list.filter((a) => a.id === id)) {
    const count = keyframes.length;
    const frames = keyframes.flatMap((k, n) =>
      k.opacity === undefined
        ? []
        : [{ at: k.offset ?? (count > 1 ? n / (count - 1) : 1), value: k.opacity }],
    );
    if (frames.length === 0) continue;
    if (frames[0]?.at !== 0) frames.unshift({ at: 0, value });
    const at = Math.min(1, Math.max(0, (time - timing.delay) / timing.duration));
    const next = frames.findIndex((f) => f.at > at);
    const to = next < 0 ? frames.at(-1) : frames[next];
    const from = next <= 0 ? to : frames[next - 1];
    if (!from || !to) continue;
    const part = to.at === from.at ? 1 : (at - from.at) / (to.at - from.at);
    value = from.value + (to.value - from.value) * part;
  }
  return value;
}

interface Shown {
  readonly text: string;
  readonly from: number;
}

/** What a row or a chip shows in a step, in order, and when each value starts to show whole. */
function shown(timeline: Timeline, index: number, id: string): Shown[] {
  const tr = transitionAt(timeline, index);
  const { tree } = stageTree(tr, {});
  const animations = played(tr);
  const values: { id: string; text: string }[] = [];
  walk(tree, (n) => {
    const own = attr(n, 'data-id');
    if (own?.replace(/^(old:)+/, '') !== id) return;
    const text: string[] = [];
    walk(n, (c) => {
      if (/ls-amount|ls-chip__word/.test(attr(c, 'class') ?? '')) text.push(c.text ?? '');
    });
    values.push({ id: own, text: text.join(' ') });
  });
  const out: Shown[] = [];
  for (let time = 0; time <= tr.step.duration; time += 10) {
    const opacity = values.map((v) => opacityAt(animations, v.id, time));
    // Two values together are never more than one: a crossfade, and no flash.
    assert.ok(
      opacity.reduce((a, b) => a + b, 0) <= 1 + 1e-9,
      `${id} at ${String(time)}: ${JSON.stringify(opacity)}`,
    );
    const whole = values[opacity.findIndex((o) => o === 1)]?.text;
    if (whole !== undefined && out.at(-1)?.text !== whole) out.push({ text: whole, from: time });
  }
  return out;
}

const texts = (list: readonly Shown[]) => list.map((s) => s.text);
const startOf = (t: Timeline, index: number, seq: number) =>
  t.steps[index]?.intents.find((i) => i.seq === seq)?.start ?? NaN;

for (const motion of ['full', 'reduce'] as const) {
  void test(`a new row shows its first value until the event that changes it (${motion})`, () => {
    const t = run([insert('0'), ...message('m1'), update('0', '12000')], motion);
    const seen = shown(t, 0, ROW);
    assert.deepEqual(texts(seen), ['0.00 EUR', '120.00 EUR']);
    assert.ok((seen[1]?.from ?? 0) > startOf(t, 0, 3), 'the last value waits for its event');
    // The first value stays for all of the time between: the row is never away.
    const tr = transitionAt(t, 0);
    const animations = played(tr);
    for (let time = 300; time <= tr.step.duration; time += 10)
      assert.ok(
        opacityAt(animations, `old:${ROW}`, time) + opacityAt(animations, ROW, time) > 0.99,
        `the row at ${String(time)}`,
      );
  });

  void test(`a row that changes more than once shows each value in order (${motion})`, () => {
    const events = [
      insert('0'),
      ...message('m1'),
      update('0', '12000'),
      ...message('m2'),
      update('12000', '5000'),
      ...message('m3'),
      update('5000', '0'),
    ];
    const all = ['0.00 EUR', '120.00 EUR', '50.00 EUR', '0.00 EUR'];
    assert.deepEqual(texts(shown(run(events, motion), 0, ROW)), all);
    // The same when the row is there before the step.
    const t = run(events, motion, 1);
    assert.deepEqual(texts(shown(t, 1, ROW)), all);
    assert.equal(shown(t, 1, ROW)[0]?.from, 0, 'the old value shows from the start of the step');
  });

  void test(`a chip that changes two times shows both words in order (${motion})`, () => {
    const events = [chip('waiting'), ...message('m1'), chip('done')];
    const t = run(events, motion);
    const seen = shown(t, 0, CHIP);
    assert.deepEqual(texts(seen), ['WAITING', 'DONE']);
    assert.ok((seen[1]?.from ?? 0) > startOf(t, 0, 3));
  });

  void test(`a value that is replaced at once does not show (${motion})`, () => {
    const events = [
      chip('waiting'),
      ...message('m1'),
      chip('processing', { concurrent: 'pair' }),
      chip('done', { concurrent: 'pair' }),
    ];
    assert.deepEqual(texts(shown(run(events, motion), 0, CHIP)), ['WAITING', 'DONE']);
  });

  void test(`a step with too many values leaves out the shortest ones (${motion})`, () => {
    const events: Event[] = [insert('0')];
    // Each round shows one value for a message, and one for a moment.
    const rounds = PASSING_VALUES_MAX;
    for (let n = 1; n <= rounds; n++)
      events.push(
        ...message(`m${String(n)}`),
        update('0', String(n * 1000)),
        update('0', String(n * 1000 + 1)),
      );
    const t = run(events, motion);
    const seen = texts(shown(t, 0, ROW));
    assert.equal(seen.length, PASSING_VALUES_MAX + 1);
    assert.equal(seen[0], '0.00 EUR');
    assert.equal(seen.at(-1), `${String(rounds * 10)}.01 EUR`);
    // The values are in order, and the last value shows only at the end.
    const amounts = seen.map((s) => Number.parseFloat(s));
    assert.deepEqual(
      amounts,
      [...amounts].sort((a, b) => a - b),
    );
    let twins = 0;
    const { tree } = stageTree(transitionAt(t, 0), {});
    walk(tree, (n) => {
      if (attr(n, 'data-id')?.startsWith('old:') === true) twins++;
    });
    assert.equal(twins, PASSING_VALUES_MAX);
  });
}

void test('at the end of a step, each row and chip shows the value of the still frame', () => {
  for (const motion of ['full', 'reduce'] as const)
    for (const { name, timeline } of cases(motion))
      for (const [index, step] of timeline.steps.entries()) {
        const tr = transitionAt(timeline, index);
        const { tree } = stageTree(tr, {});
        const animations = played(tr);
        const live = new Set<string>();
        walk(tree, (n) => {
          const id = attr(n, 'data-id');
          if (id !== undefined && /^(old:)*(row|chip):/.test(id)) live.add(id);
        });
        for (const id of live)
          assert.equal(
            opacityAt(animations, id, step.duration),
            id.startsWith('old:') ? 0 : 1,
            `${name} step ${String(index)} ${id}`,
          );
        assert.ok(countElements(tree) >= countElements(sceneTree(frameAt(timeline, index + 1))));
      }
});

void test('a ledger that shows its postings never shows the old value of a row', () => {
  const leg = (account: string, side: string): Event => ({
    kind: 'post-entry',
    actor: 'ledger',
    payload: { entry: 'e-1', transfer: 't-1', account, side, amount: eur('12000') },
  });
  const events = [
    insert('0'),
    ...message('m1'),
    update('0', '12000'),
    leg('wallet', 'Dr'),
    leg('merchant', 'Cr'),
  ];
  const t = run(events, 'full');
  assert.equal(t.spec.nodes.find((n) => n.id === 'ledger')?.kind, 'ledger');
  const rows: unknown[] = [];
  walk(stageTree(transitionAt(t, 0), {}).tree, (n) => {
    if (/row:/.test(attr(n, 'data-id') ?? '')) rows.push(attr(n, 'data-id'));
  });
  assert.deepEqual(rows, []);
});
