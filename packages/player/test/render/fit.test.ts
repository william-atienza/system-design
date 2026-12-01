// Text that must fit its place (ID-8, NEP-13, WCAG 1.4.12): table headers and cells, key tags,
// chip references and node names stay inside their column and node at every scale, with their
// advance fixed by textLength so user text spacing cannot push them into a neighbour. Also the
// reduced-motion order badges (A11Y-3), which must never cover each other.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sceneTree } from '../../src/render/svg/scene.ts';
import { stageTree } from '../../src/render/svg/motion.ts';
import { renderFrameSvg, sceneScale } from '../../src/render/svg/renderer.ts';
import { keyHash } from '../../src/render/svg/glyphs.ts';
import { ROW_LABEL_MAX } from '../../src/render/svg/store-table.ts';
import { attr, codePoints, walk, type VNode } from '../../src/render/svg/vtree.ts';
import {
  DATA_CHAR_WIDTH,
  NODE_WIDTH,
  SCENE_SCALE_MIN,
  STAMP_SIZE,
  STORE_WIDTH,
} from '../../src/render/svg/constants.ts';
import { buildTimeline } from '../../src/scheduler/timeline.ts';
import type { Frame } from '../../src/render/renderer.ts';
import type { Chip, RowState } from '../../src/scene/types.ts';
import type { Lesson, Trace } from '../../src/types/index.ts';
import { example, lesson } from '../helpers.ts';
import { cases, frameAt, transitionAt } from './cases.ts';

const SCALES = [SCENE_SCALE_MIN, 0.86, 1];

function classOf(n: VNode): string[] {
  return (attr(n, 'class') ?? '').split(' ');
}

function all(tree: VNode, test: (n: VNode) => boolean): VNode[] {
  const out: VNode[] = [];
  walk(tree, (n) => {
    if (test(n)) out.push(n);
  });
  return out;
}

function translate(n: VNode): [number, number] {
  const m = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(attr(n, 'transform') ?? '');
  return [Number(m?.[1] ?? 0), Number(m?.[2] ?? 0)];
}

interface Span {
  readonly start: number;
  readonly end: number;
  readonly what: string;
}

/** The horizontal extent of a fitted text: x and textLength, honouring text-anchor end. */
function textSpan(n: VNode, dx = 0): Span {
  const x = Number(attr(n, 'x') ?? 0) + dx;
  const len = attr(n, 'textLength');
  assert.ok(len !== undefined, `"${n.text ?? ''}" has textLength`);
  assert.equal(attr(n, 'lengthAdjust'), 'spacingAndGlyphs', `"${n.text ?? ''}" lengthAdjust`);
  const w = Number(len);
  return attr(n, 'text-anchor') === 'end'
    ? { start: x - w, end: x, what: n.text ?? '' }
    : { start: x, end: x + w, what: n.text ?? '' };
}

/** The spans of one table row (or the header): cells, and key tags by their box. */
function rowSpans(children: readonly VNode[]): Span[] {
  const spans: Span[] = [];
  for (const c of children) {
    const cls = classOf(c);
    if (c.tag === 'text' && (cls.includes('ls-table__cell') || cls.includes('ls-table__head')))
      spans.push(textSpan(c));
    if (cls.includes('ls-tag--key')) {
      const [x] = translate(c);
      const box = c.children.find((k) => classOf(k).includes('ls-tag__box'));
      const text = c.children.find((k) => k.tag === 'text');
      assert.ok(box && text);
      const inner = textSpan(text);
      assert.ok(inner.end <= Number(attr(box, 'width')) + 0.01, 'the hash stays in its tag');
      spans.push({ start: x, end: x + Number(attr(box, 'width')), what: text.text ?? '' });
    }
  }
  return spans;
}

function assertApart(spans: readonly Span[], where: string): void {
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  for (let i = 1; i < sorted.length; i++) {
    const a = sorted[i - 1];
    const b = sorted[i];
    assert.ok(a && b);
    assert.ok(a.end <= b.start + 0.01, `${where}: "${a.what}" runs into "${b.what}"`);
  }
}

/** Check every table of a frame at one scale. Returns how many texts it checked. */
function checkTables(frame: Frame, scale: number, name: string): number {
  const tree = sceneTree(frame, { scale });
  let n = 0;
  for (const node of all(tree, (x) => classOf(x).includes('ls-node'))) {
    if (classOf(node).includes('ls-node--node')) continue;
    const content = node.children.find((c) => classOf(c).includes('ls-node__content'));
    assert.ok(content);
    const width = Math.round(STORE_WIDTH * scale);
    const where = `${name} ${attr(node, 'data-id') ?? ''} at ${String(scale)}`;
    const rules = all(content, (x) => classOf(x).includes('ls-taccount__rule'))
      .filter((r) => attr(r, 'x1') === attr(r, 'x2'))
      .map((r) => Number(attr(r, 'x1')));
    const groups = [
      content.children,
      ...content.children.filter((c) => classOf(c).includes('ls-row')).map((r) => r.children),
    ];
    for (const g of groups) {
      const spans = rowSpans(g);
      n += spans.length;
      for (const s of spans) {
        assert.ok(s.start >= 0 && s.end <= width + 0.01, `${where}: "${s.what}" leaves the box`);
        for (const x of rules)
          assert.ok(
            s.end <= x + 0.01 || s.start >= x - 0.01,
            `${where}: "${s.what}" crosses Dr|Cr`,
          );
      }
      assertApart(spans, where);
    }
  }
  return n;
}

void test('table headers, cells and key tags stay in their column and the box, at 0.72 to 1', () => {
  let checked = 0;
  for (const motion of ['full', 'reduce'] as const)
    for (const c of cases(motion))
      for (let p = 0; p < c.timeline.frames.length; p++)
        for (const scale of SCALES)
          checked += checkTables(frameAt(c.timeline, p), scale, `${c.name} ${motion} ${String(p)}`);
  assert.ok(checked > 500, `${String(checked)} texts checked`);
});

void test('the FUNDS HOLD header is cut to its column at the smallest scale (ID-8)', () => {
  const faulted = cases().find((c) => c.name === 'faulted');
  assert.ok(faulted);
  const tree = sceneTree(frameAt(faulted.timeline, 2), { scale: SCENE_SCALE_MIN });
  const heads = all(tree, (n) => classOf(n).includes('ls-table__head')).map((n) => n.text ?? '');
  assert.ok(
    heads.some((h) => h.startsWith('FUNDS') && h.endsWith('…')),
    heads.join(' | '),
  );
  const full = sceneTree(frameAt(faulted.timeline, 2));
  assert.ok(all(full, (n) => n.text === 'FUNDS HOLD').length === 1, 'whole at scale 1');
});

void test('reduced-motion order badges never cover each other (A11Y-3, A11Y-5)', () => {
  let stacked = 0;
  for (const c of cases('reduce'))
    for (let p = 1; p < c.timeline.frames.length; p++)
      for (const scale of SCALES) {
        const tree = sceneTree(frameAt(c.timeline, p), { scale });
        const size = STAMP_SIZE / scale;
        const at = all(tree, (n) => classOf(n).includes('ls-order')).map(translate);
        for (let i = 0; i < at.length; i++)
          for (let j = i + 1; j < at.length; j++) {
            const a = at[i];
            const b = at[j];
            assert.ok(a && b);
            const apart =
              Math.abs(a[0] - b[0]) >= size - 0.01 || Math.abs(a[1] - b[1]) >= size - 0.01;
            assert.ok(apart, `${c.name} frame ${String(p)} at ${String(scale)}: badges overlap`);
            stacked++;
          }
      }
  assert.ok(stacked > 0, 'some step has two badges');
});

/** Badge positions of every reduced frame of a trace played without a lesson. */
function badgePositions(trace: Trace, scale: number): [number, number][][] {
  const timeline = buildTimeline({ trace, motion: 'reduce' });
  return timeline.frames
    .slice(1)
    .map((_, p) =>
      all(sceneTree(frameAt(timeline, p + 1), { scale }), (n) =>
        classOf(n).includes('ls-order'),
      ).map(translate),
    );
}

void test('order badges of edges that fan out of one port stack too (NEP-18 rule 5, A11Y-3)', () => {
  // One node sends to many nodes below it in one step: every edge leaves the same bottom port.
  const base = example('toy-request-response.json');
  const fan = (n: number): Trace => {
    const targets = Array.from({ length: n }, (_, i) => `s${String(i)}`);
    return {
      ...base,
      actors: [{ id: 'hub', kind: 'client' }, ...targets.map((id) => ({ id, kind: 'service' }))],
      edges: targets.map((id) => ({ id: `hub-to-${id}`, from: 'hub', to: id })),
      events: [
        { seq: 0, t: 0, kind: 'marker', actor: 'hub', marker: 'go', payload: {} },
        ...targets.map((id, i) => ({
          seq: i + 1,
          t: i + 1,
          kind: 'send',
          actor: 'hub',
          edge: `hub-to-${id}`,
          payload: { msg: `m${String(i)}`, op: 'ping' },
        })),
      ],
    } as unknown as Trace;
  };
  for (const n of [2, 8])
    for (const scale of SCALES) {
      const frames = badgePositions(fan(n), scale);
      const at = frames[0] ?? [];
      assert.equal(at.length, n, `${String(n)} badges`);
      const size = STAMP_SIZE / scale;
      for (let i = 0; i < at.length; i++)
        for (let j = i + 1; j < at.length; j++) {
          const a = at[i];
          const b = at[j];
          assert.ok(a && b);
          assert.ok(
            Math.abs(a[0] - b[0]) >= size - 0.01 || Math.abs(a[1] - b[1]) >= size - 0.01,
            `fan-out of ${String(n)} at ${String(scale)}: badges ${String(i)} and ${String(j)} overlap`,
          );
        }
    }
});

void test('a badge stack longer than its first segment wraps beside the route, never past it', () => {
  // A short first segment: the hub sits right above its four targets.
  const base = example('toy-request-response.json');
  const targets = ['s0', 's1', 's2', 's3'];
  const trace = {
    ...base,
    actors: [{ id: 'hub', kind: 'client' }, ...targets.map((id) => ({ id, kind: 'service' }))],
    edges: targets.map((id) => ({ id: `hub-to-${id}`, from: 'hub', to: id })),
    events: [
      { seq: 0, t: 0, kind: 'marker', actor: 'hub', marker: 'go', payload: {} },
      ...targets.map((id, i) => ({
        seq: i + 1,
        t: i + 1,
        kind: 'send',
        actor: 'hub',
        edge: `hub-to-${id}`,
        payload: { msg: `m${String(i)}`, op: 'ping' },
      })),
    ],
  } as unknown as Trace;
  const b1 = lesson('b1-lesson.json');
  const l = {
    ...b1,
    scene: {
      actors: [
        { id: 'hub', name: 'Hub', icon: 'mobile-app', zone: 'customer', x: 600, y: 96 },
        ...targets.map((id, i) => ({
          id,
          name: id,
          icon: 'worker',
          zone: 'edge',
          x: 168 + 288 * i,
          y: 240,
        })),
      ],
      edges: targets.map((id) => ({ id: `hub-to-${id}`, from: 'hub', to: id, style: 'sync' })),
    },
    invariants: [],
    steps: [{ id: 'go', part: 'stakes', card: 'situation', marker: 'go' }],
  } as unknown as Lesson;
  const timeline = buildTimeline({ trace, lesson: l, motion: 'reduce' });
  for (const scale of SCALES) {
    const tree = sceneTree(frameAt(timeline, 1), { scale });
    const at = all(tree, (n) => classOf(n).includes('ls-order')).map(translate);
    assert.equal(at.length, 4);
    const d = attr(all(tree, (n) => classOf(n).includes('ls-edge__line'))[0] ?? tree, 'd') ?? '';
    const m = /^M([\d.]+),([\d.]+) L([\d.]+),([\d.]+)/.exec(d);
    assert.ok(m, d);
    const [x0, y0, y1] = [Number(m[1]), Number(m[2]), Number(m[4])];
    const half = STAMP_SIZE / scale / 2;
    for (const [x, y] of at) {
      assert.ok(
        y + half <= y1 + 0.01 && y - half >= y0 - 0.01,
        `badge at ${String(y)} within ${String(y0)}..${String(y1)} at ${String(scale)}`,
      );
      assert.ok(x > x0, 'beside the route');
    }
    const lanes = new Set(at.map(([x]) => x));
    assert.ok(lanes.size > 1, `wrapped to a second lane at ${String(scale)}`);
  }
});

/** The last frame of the faulted run with every node given a chip with this ref. */
function withRef(ref: string): Frame {
  const faulted = cases().find((c) => c.name === 'faulted');
  assert.ok(faulted);
  const frame = frameAt(faulted.timeline, faulted.timeline.steps.length);
  const chip: Chip = { word: 'processing', role: 'in-flight', key: null, ref, fault: false };
  const nodes = new Map(frame.spec.nodes.map((n) => [n.id, { chip }]));
  return { ...frame, state: { ...frame.state, nodes } };
}

void test('a 256-code-point chip ref is cut to its node, in store and plain nodes (QA #86)', () => {
  const ref = String.fromCodePoint(0x1f4b6).repeat(256);
  for (const scale of [SCENE_SCALE_MIN, 1]) {
    const tree = sceneTree(withRef(ref), { scale });
    let seen = 0;
    for (const node of all(tree, (x) => classOf(x).includes('ls-node'))) {
      const width = Math.round(
        (classOf(node).includes('ls-node--node') ? NODE_WIDTH : STORE_WIDTH) * scale,
      );
      const chip = all(node, (x) => classOf(x).includes('ls-chip'))[0];
      const text = chip && all(chip, (x) => classOf(x).includes('ls-chip__ref'))[0];
      assert.ok(chip && text, attr(node, 'data-id'));
      const [cx] = translate(chip);
      const span = textSpan(text, cx);
      assert.ok(
        span.end <= width,
        `${attr(node, 'data-id') ?? ''} at ${String(scale)}: ref ends at ${String(span.end)} of ${String(width)}`,
      );
      const cps = codePoints(text.text ?? '');
      assert.ok(cps.length < 256 && cps.at(-1) === '…', 'cut with an ellipsis');
      assert.ok(
        cps.slice(0, -1).every((c) => c === String.fromCodePoint(0x1f4b6)),
        'no split pair',
      );
      seen++;
    }
    assert.ok(seen >= 2);
  }
  // The staged twin of the old chip is cut the same way.
  const faulted = cases().find((c) => c.name === 'faulted');
  assert.ok(faulted);
  const index = faulted.timeline.steps.findIndex((s) => s.intents.some((i) => i.kind === 'chip'));
  const tr = transitionAt(faulted.timeline, index);
  const target = tr.step.intents.find((i) => i.kind === 'chip')?.target.slice('node:'.length);
  assert.ok(target);
  const old: Chip = { word: 'processing', role: 'in-flight', key: null, ref, fault: false };
  const before = { ...tr.before, nodes: new Map([...tr.before.nodes, [target, { chip: old }]]) };
  for (const scale of [SCENE_SCALE_MIN, 1]) {
    const { tree } = stageTree({ ...tr, before }, { scale });
    const twin = all(tree, (x) => attr(x, 'data-id') === `old:chip:${target}`)[0];
    const text = twin && all(twin, (x) => classOf(x).includes('ls-chip__ref'))[0];
    assert.ok(twin && text, 'the old chip twin has its ref');
    const spec = faulted.timeline.spec.nodes.find((x) => x.id === target);
    assert.ok(spec);
    const width = Math.round((spec.kind === 'node' ? NODE_WIDTH : STORE_WIDTH) * scale);
    assert.ok(textSpan(text, translate(twin)[0]).end <= width, `twin ref at ${String(scale)}`);
  }
});

/** The last B1 frame with the store's first row keyed and valued by `key` and `value`. */
function withRow(key: string, value: string): Frame {
  const b1 = cases().find((c) => c.name === 'b1');
  assert.ok(b1);
  const frame = frameAt(b1.timeline, b1.timeline.steps.length);
  const store = frame.spec.nodes.find((n) => n.kind === 'store');
  assert.ok(store);
  const [first, ...rest] = frame.state.rows.get(store.id) ?? [];
  assert.ok(first);
  const row: RowState = {
    ...first,
    key,
    fields: first.fields.map(([f, v]) =>
      f === 'status' ? [f, { type: 'text', text: value }] : [f, v],
    ),
  };
  return {
    ...frame,
    state: { ...frame.state, rows: new Map([...frame.state.rows, [store.id, [row, ...rest]]]) },
  };
}

void test('cuts count code points: a long astral key and cell keep whole characters', () => {
  const astral = String.fromCodePoint(0x1d11e);
  const tree = sceneTree(withRow(astral.repeat(40), astral.repeat(40)));
  const cells = all(
    tree,
    (n) => classOf(n).includes('ls-table__cell') && (n.text ?? '').startsWith(astral),
  );
  assert.ok(cells.length >= 2);
  for (const c of cells) {
    const cps = codePoints(c.text ?? '');
    const len = Number(attr(c, 'textLength'));
    assert.equal(cps.at(-1), '…');
    assert.equal(
      len,
      Math.round(cps.length * DATA_CHAR_WIDTH * 100) / 100,
      'width counts code points',
    );
    assert.ok(
      cps.slice(0, -1).every((x) => x === astral),
      'no half surrogate pair',
    );
    // The column budget in code points: a UTF-16 cut would give half as many characters.
    assert.ok(cps.length >= 8, `${String(cps.length)} code points`);
  }
  assert.equal(codePoints(keyHash(`k${astral.repeat(10)}`)).length, 6, 'k: and four characters');
  assert.equal(keyHash(`k${astral.repeat(10)}`), `k:${astral.repeat(4)}`);
});

void test('a row label is capped at ROW_LABEL_MAX code points', () => {
  assert.equal(ROW_LABEL_MAX, 160);
  const tree = sceneTree(withRow('k'.repeat(300), 'v'.repeat(300)));
  const labels = all(
    tree,
    (n) => classOf(n).includes('ls-row') && (attr(n, 'aria-label') ?? '').startsWith('kkk'),
  );
  const [label] = labels;
  assert.ok(label && labels.length === 1);
  const cps = codePoints(attr(label, 'aria-label') ?? '');
  assert.equal(cps.length, 160);
  assert.equal(cps.at(-1), '…');
});

void test('the scene scale is clamped to 0.72 to 1 (ID-5)', () => {
  assert.equal(sceneScale(400), SCENE_SCALE_MIN);
  assert.equal(sceneScale(864), SCENE_SCALE_MIN);
  assert.equal(sceneScale(900), 0.75);
  assert.equal(sceneScale(1200), 1);
  assert.equal(sceneScale(4000), 1);
  // The tree clamps too: a scale below 0.72 draws as 0.72.
  const toy = cases().find((c) => c.name === 'toy');
  assert.ok(toy);
  const frame = frameAt(toy.timeline, 0);
  assert.deepEqual(sceneTree(frame, { scale: 0.5 }), sceneTree(frame, { scale: SCENE_SCALE_MIN }));
});

void test('a node name over 20 characters (a long trace-only slug) is cut as a guard', () => {
  const base = example('toy-request-response.json');
  const long = `a${'-b'.repeat(31)}`;
  const trace = JSON.parse(
    JSON.stringify(base).replaceAll('"client"', JSON.stringify(long)),
  ) as typeof base;
  const timeline = buildTimeline({ trace });
  for (const scale of SCALES) {
    const tree = sceneTree(frameAt(timeline, 0), { scale });
    const node = all(tree, (n) => attr(n, 'data-id') === `node:${long}`)[0];
    assert.ok(node);
    const name = all(node, (n) => classOf(n).includes('ls-node__name'))[0];
    assert.ok(name?.text);
    const cps = codePoints(name.text);
    assert.equal(cps.at(-1), '…', 'cut with an ellipsis');
    assert.equal(cps.length, 20, `20 code points with the ellipsis at ${String(scale)}`);
  }
});

void test('NEP-4: every fixture name is drawn whole, at the smallest scale too', () => {
  let names = 0;
  for (const c of cases())
    for (const scale of [SCENE_SCALE_MIN, 1]) {
      const frame = frameAt(c.timeline, 0);
      const tree = sceneTree(frame, { scale });
      for (const spec of frame.spec.nodes) {
        const node = all(tree, (n) => attr(n, 'data-id') === `node:${spec.id}`)[0];
        const name = node && all(node, (n) => classOf(n).includes('ls-node__name'))[0];
        assert.equal(name?.text, spec.name, `${c.name} ${spec.id} at ${String(scale)}`);
        names++;
      }
    }
  assert.ok(names > 20);
  // "Balance service" (toy) in particular, the name the design gate saw cut at 0.72.
  const toy = cases().find((c) => c.name === 'toy');
  assert.ok(toy);
  assert.ok(
    renderFrameSvg(frameAt(toy.timeline, 0), { scale: SCENE_SCALE_MIN }).includes(
      '>Balance service<',
    ),
  );
});

void test('amounts are never cut in a store table: the amount column takes its width first', () => {
  const b1 = cases().find((c) => c.name === 'b1');
  assert.ok(b1);
  let amounts = 0;
  for (let p = 0; p < b1.timeline.frames.length; p++)
    for (const scale of SCALES) {
      const tree = sceneTree(frameAt(b1.timeline, p), { scale });
      for (const n of all(tree, (x) => classOf(x).includes('ls-amount') && x.tag === 'text')) {
        assert.ok(
          !(n.text ?? '').includes('\u2026'),
          `"${n.text ?? ''}" at ${String(scale)} is whole`,
        );
        amounts++;
      }
    }
  assert.ok(amounts > 10);
});
