// Text that must fit its place (ID-8, NEP-13, WCAG 1.4.12): table headers and cells, key tags,
// chip references and node names stay inside their column and node at every scale, with their
// advance fixed by textLength so user text spacing cannot push them into a neighbour. Also the
// reduced-motion order badges (A11Y-3), which must never cover each other.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderBadges, sceneTree } from '../../src/render/svg/scene.ts';
import { stageTree } from '../../src/render/svg/motion.ts';
import { renderFrameSvg, sceneScale } from '../../src/render/svg/renderer.ts';
import { keyHash } from '../../src/glyphs/key-tag.ts';
import { dataWidth } from '../../src/render/svg/glyphs.ts';
import {
  ROW_LABEL_MAX,
  journalCapacity,
  rowId,
  storeColumns,
  tableColumns,
} from '../../src/render/svg/store-table.ts';
import { makeContext } from '../../src/render/svg/context.ts';
import { formatAmount, parseMoney } from '../../src/money.ts';
import { attr, codePoints, walk, type VNode } from '../../src/render/svg/vtree.ts';
import {
  DATA_CHAR_WIDTH,
  NODE_WIDTH,
  ORDER_BADGE_OFFSET,
  SCENE_SCALE_MIN,
  PACKET_HEIGHT,
  STAMP_SIZE,
  STORE_GUTTER_WIDTH,
  TAG_GAP,
  STORE_WIDTH,
} from '../../src/render/svg/constants.ts';
import { buildTimeline, type Timeline } from '../../src/scheduler/timeline.ts';
import { nodeBox } from '../../src/render/svg/edge-router.ts';
import { packetBoxes, packetWidth } from '../../src/render/svg/packet.ts';
import type { Frame } from '../../src/render/renderer.ts';
import type { Chip, RowState } from '../../src/scene/types.ts';
import type { Lesson, Trace } from '../../src/types/index.ts';
import { example, lesson } from '../helpers.ts';
import { cases, faulted, frameAt, transitionAt } from './cases.ts';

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

/**
 * The B1 lesson with every amount in its trace (and so every ledger leg) set to one value. The
 * invariant events keep theirs, so their arithmetic still adds up for the trace check (#187).
 */
function b1With(minor: string, currency: string): Timeline {
  const money = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(money)
      : v !== null && typeof v === 'object'
        ? 'minor' in v && 'currency' in v
          ? { minor, currency }
          : 'kind' in v && v.kind === 'invariant'
            ? v
            : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, money(x)]))
        : v;
  return buildTimeline({
    trace: money(example('idempotent-retry.json')) as Trace,
    lesson: lesson('b1-lesson.json'),
  });
}

/** The ledger node of a frame's tree: its leg texts, side labels, amounts and Dr|Cr rule. */
function ledgerOf(frame: Frame, scale: number) {
  const tree = sceneTree(frame, { scale });
  const node = all(tree, (n) => classOf(n).includes('ls-node--ledger'))[0];
  assert.ok(node);
  const legs = all(node, (n) => classOf(n).includes('ls-row--leg'));
  return {
    legs,
    labels: legs.map((g) => attr(g, 'aria-label')),
    sides: all(node, (n) => classOf(n).includes('ls-table__side')).map((n) => n.text),
    amounts: all(node, (n) => classOf(n).includes('ls-amount')).map((n) => n.text),
    accounts: all(
      node,
      (n) =>
        classOf(n).includes('ls-table__cell') &&
        !classOf(n).includes('ls-amount') &&
        !classOf(n).includes('ls-table__side'),
    ).map((n) => n.text),
    divided: all(node, (n) => classOf(n).includes('ls-taccount__rule')).some(
      (r) => attr(r, 'x1') === attr(r, 'x2'),
    ),
  };
}

void test('a T-account whose amounts leave no room for the account names switches to journal form', () => {
  // 1 000 000.00 EUR is 16 code points: more than a side holds at 0.72, so journal form there.
  // At scale 1 a side holds it, but the account column does not hold the name `customer deposit`.
  const t16 = b1With('100000000', 'EUR');
  const last = frameAt(t16, t16.frames.length - 1);
  const whole = formatAmount(parseMoney('100000000', 'EUR'));
  assert.equal(codePoints(whole).length, 16);
  const small = ledgerOf(last, SCENE_SCALE_MIN);
  assert.ok(small.legs.length >= 2);
  assert.ok(
    small.amounts.every((a) => a === whole),
    JSON.stringify(small.amounts),
  );
  assert.deepEqual(small.sides.toSorted(), ['Cr', 'Dr'], 'each leg has its side label');
  assert.equal(small.divided, false, 'no Dr|Cr rule in journal form');
  assert.equal(ledgerOf(last, 1).divided, false, 'journal form at scale 1');
  for (const scale of SCALES) checkTables(last, scale, `b1 16 code points at ${String(scale)}`);
  // 100 000 000 JPY is 15 code points: at 0.72 the two sides hold it whole, but the account column
  // is then 5 px wide. Journal form shows at least 8 characters of each name.
  const t15 = b1With('100000000', 'JPY');
  const last15 = frameAt(t15, t15.frames.length - 1);
  const whole15 = formatAmount(parseMoney('100000000', 'JPY'));
  assert.equal(codePoints(whole15).length, 15);
  const narrow = ledgerOf(last15, SCENE_SCALE_MIN);
  assert.equal(narrow.divided, false, 'journal form at 0.72');
  assert.ok(
    narrow.amounts.every((a) => a === whole15),
    JSON.stringify(narrow.amounts),
  );
  const journal = [...last15.state.journal.values()].flat();
  assert.equal(narrow.accounts.length, journal.length);
  for (const [i, name] of narrow.accounts.entries()) {
    const shown = (name ?? '').replace('…', '');
    assert.ok(shown.length >= 8, `the account name shows: "${shown}"`);
    assert.ok(journal[i]?.account.replaceAll('-', ' ').startsWith(shown));
  }
  // 9 999.99 EUR is 12 code points: the names fit at scale 1 only.
  const t12 = b1With('999999', 'EUR');
  const last12 = frameAt(t12, t12.frames.length - 1);
  const cut = ledgerOf(last12, SCENE_SCALE_MIN);
  assert.equal(cut.divided, false, 'journal form at 0.72');
  const big = ledgerOf(last12, 1);
  assert.equal(big.divided, true, 'the classic T at scale 1');
  assert.deepEqual(big.sides, []);
  assert.ok(big.accounts.every((a) => !(a ?? '').includes('…')));
  // The legs' accessible names do not depend on the form.
  assert.deepEqual(cut.labels, big.labels);
  for (const scale of SCALES) checkTables(last12, scale, `b1 12 code points at ${String(scale)}`);
  // 120.00 EUR takes no width from the names, so the T stays classic at each scale.
  const t10 = b1With('12000', 'EUR');
  const last10 = frameAt(t10, t10.frames.length - 1);
  for (const scale of SCALES) assert.equal(ledgerOf(last10, scale).divided, true);
  checkTables(last15, SCENE_SCALE_MIN, 'b1 15 code points');
  // large-values (29 code points) is whole in journal form at scale 1.
  const lv = cases().find((c) => c.name === 'large-values');
  assert.ok(lv);
  const lvFrame = frameAt(lv.timeline, lv.timeline.frames.length - 1);
  const lvLedger = ledgerOf(lvFrame, 1);
  assert.ok(lvLedger.amounts.length > 0);
  const lvWhole = formatAmount(parseMoney('9007199254740993000', 'EUR'));
  assert.equal(codePoints(lvWhole).length, 29);
  assert.ok(
    lvLedger.amounts.every((a) => a === lvWhole),
    JSON.stringify(lvLedger.amounts),
  );
  assert.deepEqual(lvLedger.sides.length, lvLedger.legs.length);
  // The documented capacity: 28 code points at 0.72, 42 at 1.
  assert.equal(journalCapacity(Math.round(STORE_WIDTH * SCENE_SCALE_MIN * 100) / 100), 28);
  assert.equal(journalCapacity(STORE_WIDTH), 42);
});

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

void test('the FUNDS HOLD header is whole at each scale: the columns share the table by need (NEP-13)', () => {
  const faulted = cases().find((c) => c.name === 'faulted');
  assert.ok(faulted);
  for (const scale of SCALES) {
    const tree = sceneTree(frameAt(faulted.timeline, 2), { scale });
    assert.equal(all(tree, (n) => n.text === 'FUNDS HOLD').length, 1, String(scale));
  }
});

void test('columns that the table cannot hold whole keep their shares, and are cut (NEP-13, ID-8)', () => {
  const word = (text: string) => ({ type: 'text', text }) as const;
  const row = (status: string): RowState => ({
    table: 't',
    key: 'a-long-row-key',
    fields: [
      ['status', word(status)],
      ['reference', word('a-long-reference')],
    ],
    struck: false,
    glyph: null,
  });
  const faulted = cases().find((c) => c.name === 'faulted');
  assert.ok(faulted);
  const { state, motion, step } = frameAt(faulted.timeline, 2);
  const ctx = makeContext(faulted.timeline.spec, state, motion, step, 'ls-', SCENE_SCALE_MIN);
  const { width } = tableColumns(ctx, [row('in-progress')]);
  assert.equal(new Set(width.slice(1).map((w) => w.toFixed(6))).size, 1, 'even shares');
  const inner = 352 * SCENE_SCALE_MIN - 16;
  assert.ok(Math.abs(width.reduce((a, w) => a + w, 0) - inner) < 1e-6, 'the whole table');
});

void test('reduced-motion order badges never cover each other (A11Y-3, A11Y-5)', () => {
  let stacked = 0;
  for (const c of cases('reduce'))
    for (let p = 1; p < c.timeline.frames.length; p++)
      for (const scale of SCALES) {
        const tree = sceneTree(frameAt(c.timeline, p), { scale });
        const size = STAMP_SIZE / scale;
        const badges = all(tree, (n) => classOf(n).includes('ls-order'));
        const at = badges.map(translate);
        for (let i = 0; i < at.length; i++)
          for (let j = i + 1; j < at.length; j++) {
            const a = at[i];
            const b = at[j];
            assert.ok(a && b);
            // Apart by half of each width on x (a badge such as 10 is 24 px wide), or by a height on y.
            const reach =
              (ringWidth(badges[i] as VNode, scale) + ringWidth(badges[j] as VNode, scale)) / 2;
            const apart =
              Math.abs(a[0] - b[0]) >= reach - 0.01 || Math.abs(a[1] - b[1]) >= size - 0.01;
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

void test('order badges of two digits are 24 px wide and keep clear of each other (A11Y-3, #237)', () => {
  const base = example('toy-request-response.json');
  const targets = ['s0', 's1', 's2'];
  const trace = {
    ...base,
    actors: [{ id: 'hub', kind: 'client' }, ...targets.map((id) => ({ id, kind: 'service' }))],
    edges: targets.map((id) => ({ id: `hub-to-${id}`, from: 'hub', to: id })),
    events: [
      { seq: 0, t: 0, kind: 'marker', actor: 'hub', marker: 'go', payload: {} },
      // Twelve sends in one step: the badges read 1 to 12, so some are 24 px wide.
      ...Array.from({ length: 12 }, (_, i) => ({
        seq: i + 1,
        t: i + 1,
        kind: 'send',
        actor: 'hub',
        edge: `hub-to-${targets[i % 3] ?? ''}`,
        payload: { msg: `m${String(i)}`, op: 'ping' },
      })),
    ],
  } as unknown as Trace;
  const timeline = buildTimeline({ trace, motion: 'reduce' });
  for (const scale of SCALES) {
    const frame = frameAt(timeline, 1);
    const tree = sceneTree(frame, { scale });
    const rings = all(tree, (n) => classOf(n).includes('ls-order')).map((n) => ringWidth(n, scale));
    assert.equal(rings.length, 12);
    assert.ok(
      rings.some((w) => Math.abs(w - 24 / scale) < 0.01),
      `a 24 px badge at ${String(scale)}`,
    );
    assert.deepEqual(badgeClashes(frame, scale, tree), [], `12 badges at ${String(scale)}`);
  }
});

interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly what: string;
}

function scaleOf(n: VNode): number {
  const m = /scale\(([-\d.]+)\)/.exec(attr(n, 'transform') ?? '');
  return Number(m?.[1] ?? 1);
}

/**
 * Every box a badge must keep clear of, in scene px, read from the drawn tree: each packet's shape
 * (NEP-23), its tag boxes and retry stamp, and each node box.
 */
function obstacleRects(tree: VNode, frame: Frame, scale: number): Rect[] {
  // NEP-30: a badge keeps ORDER_BADGE_OFFSET clear of every node.
  const pad = ORDER_BADGE_OFFSET / scale - 0.01;
  const out: Rect[] = frame.spec.nodes.map((n) => {
    const b = nodeBox(n);
    return {
      x: b.x - pad,
      y: b.y - pad,
      w: b.width + 2 * pad,
      h: b.height + 2 * pad,
      what: `node ${n.id} (with its 8 px)`,
    };
  });
  for (const p of all(tree, (n) => classOf(n).includes('ls-packet'))) {
    const [px0, py0] = translate(p);
    const k = scaleOf(p);
    const label = all(p, (n) => classOf(n).includes('ls-packet__label'))[0]?.text ?? '';
    const id = attr(p, 'data-id') ?? '';
    const packet = frame.state.packets.get(id.replace(/^packet:/, ''));
    if (!packet) continue;
    const w = packetWidth(packet);
    out.push({
      x: px0 - (w / 2) * k,
      y: py0 - (PACKET_HEIGHT / 2) * k,
      w: w * k,
      h: PACKET_HEIGHT * k,
      what: `${id} "${label}"`,
    });
    for (const g of p.children) {
      const cls = classOf(g);
      if (!cls.includes('ls-tag') && !cls.includes('ls-stamp')) continue;
      const [tx, ty] = translate(g);
      if (cls.includes('ls-stamp')) {
        out.push({
          x: px0 + (tx - 8) * k,
          y: py0 + (ty - 8) * k,
          w: 16 * k,
          h: 16 * k,
          what: `${id} stamp`,
        });
        continue;
      }
      const box = all(g, (n) => classOf(n).includes('ls-tag__box'))[0];
      if (!box) continue;
      out.push({
        x: px0 + (tx + Number(attr(box, 'x') ?? 0)) * k,
        y: py0 + (ty + Number(attr(box, 'y') ?? 0)) * k,
        w: Number(attr(box, 'width') ?? 0) * k,
        h: Number(attr(box, 'height') ?? 0) * k,
        what: `${id} ${cls.join(' ')}`,
      });
    }
  }
  return out;
}

/** The drawn width of an order badge: 16 px for one character, 8 px more for each further one. */
function ringWidth(n: VNode, scale: number): number {
  const ring = all(n, (k) => classOf(k).includes('ls-stamp__ring'))[0];
  assert.ok(ring, 'a badge has its ring');
  return Number(attr(ring, 'width')) / scale;
}

/** Each badge ring that covers a packet, tag, stamp, node or another ring, as a message. */
function badgeClashes(frame: Frame, scale: number, drawn?: VNode): string[] {
  const tree = drawn ?? sceneTree(frame, { scale });
  const size = STAMP_SIZE / scale;
  const rings = all(tree, (n) => classOf(n).includes('ls-order')).map((n): Rect => {
    const [x, y] = translate(n);
    const w = ringWidth(n, scale);
    return { x: x - w / 2, y: y - size / 2, w, h: size, what: attr(n, 'data-id') ?? '' };
  });
  const hit = (a: Rect, b: Rect): boolean =>
    a.x < b.x + b.w - 0.01 &&
    b.x < a.x + a.w - 0.01 &&
    a.y < b.y + b.h - 0.01 &&
    b.y < a.y + a.h - 0.01;
  const obstacles = obstacleRects(tree, frame, scale);
  // Rings also keep TAG_GAP from each other (MON-9).
  const gap = TAG_GAP / scale - 0.01;
  const out: string[] = [];
  rings.forEach((r, i) => {
    for (const o of obstacles)
      if (hit(r, o)) out.push(`${r.what} covers ${o.what} at ${String(scale)}`);
    for (const o of rings.slice(i + 1))
      if (hit({ ...r, x: r.x - gap, y: r.y - gap, w: r.w + 2 * gap, h: r.h + 2 * gap }, o))
        out.push(`${r.what} is within TAG_GAP of ${o.what} at ${String(scale)}`);
  });
  return out;
}

/** The faulted run with QA's fan-out: the release step sends m3 to wallets, then m6 to replica. */
function faultedFanOut(): Timeline {
  const f = faulted();
  const events: unknown[] = f.trace.events.flatMap((e): unknown[] =>
    e.kind === 'send' && (e.payload as { msg?: string }).msg === 'm3'
      ? [
          e,
          {
            kind: 'send',
            t: e.t,
            actor: 'api',
            edge: 'api-to-replica',
            payload: { msg: 'm6', op: 'copy' },
          },
        ]
      : [e],
  );
  const trace = {
    ...f.trace,
    edges: [...f.trace.edges, { id: 'api-to-replica', from: 'api', to: 'replica' }],
    events: events.map((e, seq) => ({ ...(e as object), seq })),
  } as unknown as Trace;
  const scene = f.lesson.scene as unknown as { edges: unknown[] };
  const l = {
    ...f.lesson,
    scene: {
      ...scene,
      edges: [...scene.edges, { id: 'api-to-replica', from: 'api', to: 'replica', style: 'sync' }],
    },
  } as unknown as Lesson;
  return buildTimeline({ trace, lesson: l, motion: 'reduce' });
}

/**
 * QA's mixed fan-out: one port, three first segments of different lengths (a node straight
 * below, a store, a node to the side), three sends in one step.
 */
function mixedFanOut(): Timeline {
  const base = example('toy-request-response.json');
  const targets: [string, string, string, number][] = [
    ['fraud', 'service', 'Fraud check', 600],
    ['wallets', 'store', 'Wallets', 1032],
    ['notifier', 'service', 'Notifier', 168],
  ];
  const trace = {
    ...base,
    actors: [{ id: 'api', kind: 'service' }, ...targets.map(([id, kind]) => ({ id, kind }))],
    edges: targets.map(([id]) => ({ id: `api-to-${id}`, from: 'api', to: id })),
    events: [
      { seq: 0, t: 0, kind: 'marker', actor: 'api', marker: 'go', payload: {} },
      ...targets.map(([id], i) => ({
        seq: i + 1,
        t: i + 1,
        kind: 'send',
        actor: 'api',
        edge: `api-to-${id}`,
        payload: { msg: `m${String(i + 1)}`, op: 'check' },
      })),
    ],
  } as unknown as Trace;
  const b1 = lesson('b1-lesson.json');
  const l = {
    ...b1,
    scene: {
      actors: [
        {
          id: 'api',
          name: 'Payments API',
          icon: 'payments-service',
          zone: 'services',
          x: 600,
          y: 96,
        },
        ...targets.map(([id, kind, name, x]) => ({
          id,
          name,
          icon: kind === 'store' ? 'database' : 'worker',
          zone: 'data',
          x,
          y: 240,
        })),
      ],
      edges: targets.map(([id]) => ({ id: `api-to-${id}`, from: 'api', to: id, style: 'sync' })),
    },
    invariants: [],
    steps: [{ id: 'go', part: 'stakes', card: 'situation', marker: 'go' }],
  } as unknown as Lesson;
  return buildTimeline({ trace, lesson: l, motion: 'reduce' });
}

/** A lesson scene from actors at positions and edges, all sync, with one step at marker `go`. */
function scene(
  actors: readonly [string, string, string, number, number][],
  edges: readonly [string, string][],
  sends: readonly {
    edge: string;
    msg: string;
    amount?: [string, string];
    key?: string;
    attempt?: number;
  }[],
): Timeline {
  const base = example('toy-request-response.json');
  const id = (from: string, to: string) => `${from}-to-${to}`;
  const trace = {
    ...base,
    actors: actors.map(([a, kind]) => ({ id: a, kind })),
    edges: edges.map(([from, to]) => ({ id: id(from, to), from, to })),
    events: [
      { seq: 0, t: 0, kind: 'marker', actor: actors[0]?.[0], marker: 'go', payload: {} },
      ...sends.map((m, i) => ({
        seq: i + 1,
        t: i + 1,
        kind: 'send',
        actor: m.edge.split('-to-')[0],
        edge: m.edge,
        payload: {
          msg: m.msg,
          op: 'pay',
          ...(m.amount ? { amount: { minor: m.amount[0], currency: m.amount[1] } } : {}),
          ...(m.key ? { key: m.key } : {}),
          ...(m.attempt ? { attempt: m.attempt } : {}),
        },
      })),
    ],
  } as unknown as Trace;
  const l = {
    ...lesson('b1-lesson.json'),
    scene: {
      actors: actors.map(([a, kind, name, x, y]) => ({
        id: a,
        name,
        icon: kind === 'store' ? 'database' : 'worker',
        zone: y < 200 ? 'customer' : 'services',
        x,
        y,
      })),
      edges: edges.map(([from, to]) => ({ id: id(from, to), from, to, style: 'sync' })),
    },
    invariants: [],
    steps: [{ id: 'go', part: 'stakes', card: 'situation', marker: 'go' }],
  } as unknown as Lesson;
  return buildTimeline({ trace, lesson: l, motion: 'reduce' });
}

/** QA's upward fan-out: the API sends up to two nodes, with tagged packets resting on the bend row. */
function upwardFanOut(apiY: number): Timeline {
  return scene(
    [
      ['api', 'service', 'Payments API', 936, apiY],
      ['wallets', 'store', 'Wallets', 200, 160],
      ['ledger', 'service', 'Ledger', 736, 280],
    ],
    [
      ['api', 'wallets'],
      ['api', 'ledger'],
      ['ledger', 'api'],
    ],
    [
      { edge: 'api-to-wallets', msg: 'm1', key: 'k-3' },
      { edge: 'api-to-ledger', msg: 'm2', amount: ['414924971', 'JPY'], key: 'k-2' },
      { edge: 'api-to-wallets', msg: 'm3', amount: ['78135', 'EUR'], key: 'k-3' },
      { edge: 'api-to-ledger', msg: 'm4', amount: ['9', 'JPY'], key: 'k-6' },
    ],
  );
}

/** QA's zero-length first segment: the bend sits on the API's port. */
function zeroLength(): Timeline {
  return scene(
    [
      ['api', 'service', 'Payments API', 472, 336],
      ['ledger', 'service', 'Ledger', 912, 416],
    ],
    [['api', 'ledger']],
    [
      { edge: 'api-to-ledger', msg: 'm1' },
      { edge: 'api-to-ledger', msg: 'm2' },
    ],
  );
}

void test('with no free slot, a badge takes the first slot, nearest its port', () => {
  const timeline = zeroLength();
  const frame = frameAt(timeline, 1);
  for (const scale of SCALES) {
    const ctx = makeContext(frame.spec, frame.state, frame.motion, frame.step, 'ls-', scale);
    const everything = { x: 0, y: 0, width: 1e4, height: 1e4 };
    const badges = orderBadges(ctx, [everything]);
    assert.equal(badges.length, 2);
    const r = ctx.routes.get('api-to-ledger');
    const start = r?.points[0];
    assert.ok(start);
    // The port is on the API's bottom side: the first slot is 16 px down and 16 px beside it.
    const off = (ORDER_BADGE_OFFSET + STAMP_SIZE / 2) / scale;
    for (const b of badges) {
      const [x, y] = translate(b);
      assert.ok(
        Math.abs(x - (start.x + off)) < 0.01 && Math.abs(y - (start.y + off)) < 0.01,
        `${String(x)},${String(y)} at ${String(scale)}`,
      );
    }
  }
});

void test('order badges cover no packet, tag, stamp, node or other badge (A11Y-3, A11Y-5)', () => {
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
  const timelines: [string, Timeline][] = [
    ['mixed fan-out', mixedFanOut()],
    ...cases('reduce').map((c): [string, Timeline] => [c.name, c.timeline]),
    ['fan-out 2', buildTimeline({ trace: fan(2), motion: 'reduce' })],
    ['fan-out 8', buildTimeline({ trace: fan(8), motion: 'reduce' })],
    ['faulted fan-out', faultedFanOut()],
    ['upward fan-out with tagged packets', upwardFanOut(576)],
    ['upward fan-out, API at y 544', upwardFanOut(544)],
    ['zero-length first segment', zeroLength()],
  ];
  let badges = 0;
  for (const [name, timeline] of timelines)
    for (let p = 1; p < timeline.frames.length; p++)
      for (const scale of SCALES) {
        const frame = frameAt(timeline, p);
        assert.deepEqual(badgeClashes(frame, scale), [], `${name} frame ${String(p)}`);
        // And in the stage that leads to the frame.
        const tr = transitionAt(timeline, p - 1);
        assert.deepEqual(
          badgeClashes(
            { spec: tr.timeline.spec, state: tr.after, motion: tr.motion, step: tr.step },
            scale,
            stageTree(tr, { scale }).tree,
          ),
          [],
          `${name} stage ${String(p - 1)}`,
        );
        badges += all(sceneTree(frame, { scale }), (n) => classOf(n).includes('ls-order')).length;
      }
  assert.ok(badges > 0, 'some frame has badges');
  // The QA repro has both badges in its release step.
  const qa = faultedFanOut();
  const release = all(sceneTree(frameAt(qa, 6), { scale: SCENE_SCALE_MIN }), (n) =>
    classOf(n).includes('ls-order'),
  );
  assert.equal(release.length, 2, 'the QA repro release step has two badges');
  for (const scale of SCALES) {
    const mixed = all(sceneTree(frameAt(mixedFanOut(), 1), { scale }), (n) =>
      classOf(n).includes('ls-order'),
    );
    assert.equal(mixed.length, 3, `the mixed fan-out has three badges at ${String(scale)}`);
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
      assert.ok(Math.abs(x - x0) >= half - 0.01, 'beside the route, not on it');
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
  assert.deepEqual(sceneTree(frame, { scale: 2 }), sceneTree(frame, { scale: 1 }));
  // So does a stage, and its motion specs.
  const b1 = cases('reduce').find((c) => c.name === 'b1');
  assert.ok(b1);
  const tr = transitionAt(b1.timeline, 1);
  assert.notDeepEqual(stageTree(tr, { scale: SCENE_SCALE_MIN }), stageTree(tr, { scale: 1 }));
  // A stage with a crossfade twin draws the twin at the clamped scale too.
  const w = wallet('12000', '20000');
  const update = w.steps.findIndex((st) => st.intents.some((i) => i.kind === 'row-update'));
  const twin = transitionAt(w, update);
  assert.deepEqual(stageTree(twin, { scale: 0.5 }), stageTree(twin, { scale: SCENE_SCALE_MIN }));
  assert.deepEqual(stageTree(twin, { scale: 2 }), stageTree(twin, { scale: 1 }));
  assert.deepEqual(stageTree(tr, { scale: 0.5 }), stageTree(tr, { scale: SCENE_SCALE_MIN }));
  assert.deepEqual(stageTree(tr, { scale: 2 }), stageTree(tr, { scale: 1 }));
});

void test('a stage sizes its store columns over the old row it fades out too (QA #86)', () => {
  // The hold goes from 120.00 EUR to 0.00 EUR: the old-row twin still shows the old amount whole.
  const timeline = wallet('12000', '20000');
  let twins = 0;
  for (let index = 0; index < timeline.steps.length; index++) {
    const tr = transitionAt(timeline, index);
    if (!tr.step.intents.some((i) => i.kind === 'row-update')) continue;
    for (const scale of SCALES) {
      const { tree } = stageTree(tr, { scale });
      for (const twin of all(tree, (n) => (attr(n, 'data-id') ?? '').startsWith('old:row:'))) {
        const texts = all(twin, (n) => classOf(n).includes('ls-amount')).map((n) => n.text);
        assert.ok(texts.includes('[120.00 EUR]'), `${JSON.stringify(texts)} at ${String(scale)}`);
        assert.ok(texts.includes('200.00 EUR'), `${JSON.stringify(texts)} at ${String(scale)}`);
        twins++;
      }
      // The live row shares the twin's columns.
      for (const twin of all(tree, (n) => (attr(n, 'data-id') ?? '').startsWith('old:row:'))) {
        const live = all(
          tree,
          (n) => attr(n, 'data-id') === (attr(twin, 'data-id') ?? '').slice(4),
        )[0];
        assert.ok(live);
        const xs = (g: VNode) =>
          all(g, (n) => classOf(n).includes('ls-table__cell')).map((n) => attr(n, 'x'));
        assert.deepEqual(xs(live), xs(twin), `live and twin columns at ${String(scale)}`);
      }
      // No amount is cut, inside the box.
      for (const n of all(tree, (x) => classOf(x).includes('ls-amount') && x.tag === 'text'))
        assert.ok(!(n.text ?? '').includes('\u2026'), `"${n.text ?? ''}" at ${String(scale)}`);
    }
  }
  assert.ok(twins >= SCALES.length, 'some stage fades out an old wallet row');
});

/** The last B1 frame with every node renamed, and the key store showing a hidden-row count. */
function named(name: string): Frame {
  const b1 = cases().find((c) => c.name === 'b1');
  assert.ok(b1);
  const frame = frameAt(b1.timeline, b1.timeline.frames.length - 1);
  return {
    ...frame,
    spec: { ...frame.spec, nodes: frame.spec.nodes.map((n) => ({ ...n, name })) },
    state: { ...frame.state, trimmed: new Map([['keys', 12]]) },
  };
}

/**
 * Each node's drawn name: its text and where its advance can end. A name without textLength is
 * measured at the conservative spaced advance of WCAG 1.4.12 text spacing.
 */
function nameExtents(
  frame: Frame,
  scale: number,
): { id: string; text: string; end: number; room: number; node: VNode }[] {
  const tree = sceneTree(frame, { scale });
  return frame.spec.nodes.map((spec) => {
    const node = all(tree, (n) => attr(n, 'data-id') === `node:${spec.id}`)[0];
    assert.ok(node);
    const name = all(node, (n) => classOf(n).includes('ls-node__name'))[0];
    const text = name?.text;
    assert.ok(name && typeof text === 'string');
    const spaced = scale < 0.86 ? 7.9 : 9.2;
    const len = attr(name, 'textLength');
    const advance = len === undefined ? codePoints(text).length * spaced : Number(len);
    const hidden = all(node, (n) => classOf(n).includes('ls-node__hidden'))[0];
    const width = Math.round(nodeBox(spec).width * scale * 100) / 100;
    const room =
      hidden === undefined
        ? width - 8
        : Number(attr(hidden, 'x')) - codePoints(hidden.text ?? '').length * DATA_CHAR_WIDTH - 4;
    return { id: spec.id, text, end: Number(attr(name, 'x')) + advance, room, node };
  });
}

void test('a 20-code-point name is whole and stays in its node with text spacing, at 0.72 too', () => {
  const name = 'Settlement reconcile';
  assert.equal(codePoints(name).length, 20);
  let counted = 0;
  for (const scale of SCALES)
    for (const e of nameExtents(named(name), scale)) {
      assert.equal(e.text, name, `${e.id} whole at ${String(scale)}`);
      assert.ok(e.end <= e.room + 0.01, `${e.id} ends at ${String(e.end)}, room ${String(e.room)}`);
      if (all(e.node, (n) => classOf(n).includes('ls-node__hidden')).length > 0) counted++;
    }
  assert.ok(counted > 0, 'a node shows a hidden-row count beside the name');
});

void test('a 19-code-point name at 0.72 gets textLength with lengthAdjust spacing', () => {
  const name = 'Settlement reconcil';
  assert.equal(codePoints(name).length, 19);
  const narrow = nameExtents(named(name), SCENE_SCALE_MIN).filter((e) =>
    classOf(e.node).includes('ls-node--node'),
  );
  assert.ok(narrow.length > 0);
  for (const e of narrow) {
    const text = all(e.node, (n) => classOf(n).includes('ls-node__name'))[0];
    assert.ok(text);
    assert.ok(attr(text, 'textLength') !== undefined, `${e.id}: 19 x 7.9 spaced px pass the room`);
    assert.equal(attr(text, 'lengthAdjust'), 'spacing', 'the glyphs keep their shape');
    assert.ok(e.end <= e.room + 0.01);
  }
});

void test('a 32-code-point name is cut, stays in its node and keeps its full accessible name', () => {
  const name = 'Settlement reconciliation worker';
  assert.equal(codePoints(name).length, 32);
  for (const scale of SCALES)
    for (const e of nameExtents(named(name), scale)) {
      const cps = codePoints(e.text);
      assert.equal(cps.length, 20, `${e.id} cut to 20 code points at ${String(scale)}`);
      assert.equal(cps.at(-1), '…');
      assert.ok(e.end <= e.room + 0.01, `${e.id} ends at ${String(e.end)}, room ${String(e.room)}`);
      assert.ok((attr(e.node, 'aria-label') ?? '').startsWith(`${name}, `));
      assert.equal(attr(e.node, 'role'), 'group');
    }
  // A whole name is named too (A11Y-12): actor, icon (unless it only repeats the name), zone, then the state when there is one.
  for (const e of nameExtents(named('Ledger'), 1))
    assert.match(attr(e.node, 'aria-label') ?? '', /^Ledger, ([a-z ]+, )?[A-Za-z ]+ zone/);
});

void test('a long trace-only slug is cut to 20 code points as a safety net', () => {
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
    assert.ok(
      (attr(node, 'aria-label') ?? '').startsWith(`${long.replaceAll('-', ' ')}, `),
      'the full name',
    );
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

/**
 * The faulted run with its wallet row reduced to two amount columns, `{ funds-hold, balance }`
 * (MON-12: a hold beside the balance), at the given minor amounts.
 */
function wallet(hold: string, balance: string, key = 'w-1'): Timeline {
  return walletRow({ 'funds-hold': hold, balance }, ['funds-hold', '0'], key);
}

/** The faulted run with its wallet row set to these amounts, and its update to one change. */
function walletRow(
  row: Readonly<Record<string, string>>,
  [field, to]: readonly [string, string],
  key = 'w-1',
): Timeline {
  const raw = faulted();
  const f =
    key === 'w-1'
      ? raw
      : (JSON.parse(JSON.stringify(raw).replaceAll('"w-1"', JSON.stringify(key))) as typeof raw);
  const eur = (minor: string) => ({ minor, currency: 'EUR' });
  const events = f.trace.events.map((e): unknown => {
    if (e.kind === 'row-insert')
      return {
        ...e,
        payload: {
          ...e.payload,
          row: Object.fromEntries(Object.entries(row).map(([k, v]) => [k, eur(v)])),
        },
      };
    if (e.kind === 'row-update')
      return {
        ...e,
        payload: {
          ...e.payload,
          changes: [{ field, from: eur(row[field] ?? '0'), to: eur(to) }],
        },
      };
    return e;
  });
  return buildTimeline({ trace: { ...f.trace, events } as unknown as Trace, lesson: f.lesson });
}

/** Every amount a frame's store rows hold, as drawn whole: plain, and as a hold in brackets. */
function wholeAmounts(frame: Frame): Set<string> {
  const out = new Set<string>();
  for (const rows of frame.state.rows.values())
    for (const r of rows)
      for (const [, v] of r.fields)
        if (v.type === 'money') {
          out.add(formatAmount(v.money));
          out.add(`[${formatAmount(v.money)}]`);
        }
  for (const legs of frame.state.journal.values())
    for (const leg of legs) out.add(formatAmount(leg.amount));
  return out;
}

void test('amounts are never cut in a store table, and its columns never leave the box', () => {
  const big = '9007199254740993000';
  const timelines: [string, Timeline][] = [
    ['b1', cases().find((c) => c.name === 'b1')?.timeline as Timeline],
    ['wallet', wallet('5000', '20000')],
    ['wallet 120.00 twice', wallet('12000', '12000')],
    ['large-values wallet', wallet(big, big)],
    ['wallet 5.00 beside 50.00', wallet('5000', '500')],
    ['wallet 1.00 beside 9 999.99', wallet('999999', '100')],
    ['wallet 5.00 beside 1 000 000.00', wallet('100000000', '500')],
    ['wallet with a 200-code-point key', wallet(big, big, `w-${'x'.repeat(198)}`)],
    [
      'QA: 9 999.99 then 1.00',
      walletRow({ balance: '999999', available: '100' }, ['available', '200']),
    ],
    [
      'QA: 1.00 then 9 999.99',
      walletRow({ available: '100', balance: '999999' }, ['available', '200']),
    ],
    [
      'QA: 1 200 000.00 beside 120.00 to 1.00',
      walletRow({ balance: '120000000', available: '12000' }, ['available', '100']),
    ],
    [
      'a long header beside the +1 marker',
      walletRow({ 'pending-settlement-funds-hold': big, balance: big }, ['balance', '0']),
    ],
  ];
  let amounts = 0;
  let dropped = 0;
  for (const [name, timeline] of timelines)
    for (let p = 0; p < timeline.frames.length; p++)
      for (const scale of SCALES) {
        const frame = frameAt(timeline, p);
        checkTables(frame, scale, `${name} ${String(p)}`);
        const ctx = makeContext(frame.spec, frame.state, frame.motion, frame.step, 'ls-', scale);
        const inner = Math.round(STORE_WIDTH * scale * 100) / 100 - STORE_GUTTER_WIDTH;
        for (const [node, rows] of frame.state.rows) {
          const cols = tableColumns(ctx, rows);
          const sum = cols.width.reduce((s, w) => s + w, 0);
          assert.ok(
            sum <= inner + 0.01,
            `${name} ${node} at ${String(scale)}: ${String(sum)} > ${String(inner)}`,
          );
          assert.ok(cols.width.every((w) => w >= 0));
          // A drop happens only when the amounts alone exceed the table, and drops the last.
          const picks = storeColumns(rows);
          const shownRows = rows.slice(-4);
          const need = (f: string) =>
            Math.max(
              0,
              ...shownRows.map((r) => {
                const v = r.fields.find(([g]) => g === f)?.[1];
                return v?.type === 'money'
                  ? dataWidth(
                      /(^|-)(hold|held)$/.test(f)
                        ? `[${formatAmount(v.money)}]`
                        : formatAmount(v.money),
                    ) + 8
                  : 0;
              }),
            );
          const amountPicks = picks.filter((f) => need(f) > 0);
          const total = amountPicks.reduce((a, f) => a + need(f), 0);
          assert.equal(
            cols.dropped.length > 0,
            total > inner + 0.01,
            `${name} ${node}: drop iff the amounts exceed ${String(inner)}`,
          );
          if (cols.dropped.length === 0) continue;
          assert.deepEqual(
            cols.dropped,
            amountPicks.slice(amountPicks.length - cols.dropped.length),
            `${name} ${node}: the last amount columns are dropped`,
          );
          dropped++;
          const tree = sceneTree(frame, { scale });
          const box = all(tree, (n) => attr(n, 'data-id') === `node:${node}`)[0];
          assert.ok(box);
          const more = all(box, (n) => classOf(n).includes('ls-table__more'))[0];
          assert.ok(more);
          const n = cols.dropped.length;
          assert.equal(
            all(more, (x) => x.tag === 'text')[0]?.text,
            `+${String(n)}`,
            'the +n marker',
          );
          assert.equal(attr(more, 'role'), 'group');
          // Every header keeps clear of the marker.
          const mark = all(more, (x) => x.tag === 'text')[0];
          assert.ok(mark);
          const markStart = textSpan(mark).start;
          for (const head of all(box, (x) => classOf(x).includes('ls-table__head')))
            if (head !== mark)
              assert.ok(
                textSpan(head).end <= markStart - 4 + 0.01,
                `${name} at ${String(scale)}: "${head.text ?? ''}" runs into the marker`,
              );
          assert.equal(attr(more, 'aria-label'), `${String(n)} more column${n === 1 ? '' : 's'}`);
          // The dropped column's value is still in each row's accessible name.
          for (const r of rows)
            for (const [f, v] of r.fields)
              if (!cols.fields.includes(f) && v.type === 'money') {
                const row = all(box, (n) => attr(n, 'data-id') === rowId(node, r))[0];
                assert.ok(
                  (attr(row ?? tree, 'aria-label') ?? '').includes(`${f} ${formatAmount(v.money)}`),
                  `${name} ${node}: ${f} is in the row's accessible name`,
                );
              }
        }
        const whole = wholeAmounts(frame);
        const cells = all(
          sceneTree(frame, { scale }),
          (x) => classOf(x).includes('ls-amount') && classOf(x).includes('ls-table__cell'),
        );
        for (const n of cells) {
          assert.ok(
            whole.has(n.text ?? ''),
            `${name} ${String(p)} at ${String(scale)}: "${n.text ?? ''}" is whole`,
          );
          amounts++;
        }
      }
  assert.ok(amounts > 10);
  assert.ok(dropped > 0, 'the large-values wallet drops a column');
  // The wallet row at 0.72 shows both its amounts.
  const w = wallet('5000', '20000');
  const frame = frameAt(w, 2);
  const texts = all(sceneTree(frame, { scale: SCENE_SCALE_MIN }), (n) =>
    classOf(n).includes('ls-amount'),
  ).map((n) => n.text);
  assert.ok(texts.includes('[50.00 EUR]') && texts.includes('200.00 EUR'), JSON.stringify(texts));
});

void test('a sweep of two-amount rows: no amount cell is cut, at five scales (AppSec #86)', () => {
  // 1 to 40 digits in steps of 3 for the hold and the balance: an amount sized to its column is
  // never cut by the float division back into characters.
  const digits = Array.from({ length: 14 }, (_, i) => 1 + 3 * i);
  const minor = (n: number) => '9'.repeat(n);
  let checked = 0;
  for (const a of digits)
    for (const b of digits) {
      const timeline = wallet(minor(a), minor(b));
      for (const p of [3, timeline.frames.length - 1]) {
        const frame = frameAt(timeline, p);
        const whole = wholeAmounts(frame);
        for (const scale of [SCENE_SCALE_MIN, 0.8, 0.86, 0.93, 1])
          for (const n of all(
            sceneTree(frame, { scale }),
            (x) => classOf(x).includes('ls-amount') && classOf(x).includes('ls-table__cell'),
          )) {
            assert.ok(
              whole.has(n.text ?? ''),
              `${String(a)} and ${String(b)} digits, frame ${String(p)} at ${String(scale)}: "${n.text ?? ''}"`,
            );
            checked++;
          }
      }
    }
  assert.ok(checked > 2000, `${String(checked)} amount cells`);
});

void test('a hidden-row count has an accessible name; a cut name label is capped', () => {
  const tree = sceneTree(named('Ledger'), { scale: 1 });
  const more = all(tree, (n) => classOf(n).includes('ls-node__more'))[0];
  assert.ok(more);
  assert.equal(attr(more, 'role'), 'group');
  assert.equal(attr(more, 'aria-label'), '12 more rows');
  assert.equal(all(more, (n) => n.tag === 'text')[0]?.text, '+12');
  // A cut name's accessible name holds at most 256 code points.
  const huge = 'n'.repeat(5000);
  for (const e of nameExtents(named(huge), 1))
    assert.equal(codePoints((attr(e.node, 'aria-label') ?? '').split(', ')[0] ?? '').length, 256);
});

void test('a cell updated to a short amount is not cut (Maintainer M3 repro, 0.72 to 0.75)', () => {
  // balance 1 250.00 EUR, available 1 200.00 EUR, then available goes to 1.00 EUR.
  const timeline = walletRow({ balance: '125000', available: '120000' }, ['available', '100']);
  let ones = 0;
  for (let p = 0; p < timeline.frames.length; p++)
    for (const scale of [SCENE_SCALE_MIN, 0.73, 0.74, 0.75, 0.86, 1]) {
      const frame = frameAt(timeline, p);
      const whole = wholeAmounts(frame);
      for (const n of all(
        sceneTree(frame, { scale }),
        (x) => classOf(x).includes('ls-amount') && classOf(x).includes('ls-table__cell'),
      )) {
        assert.ok(
          whole.has(n.text ?? ''),
          `frame ${String(p)} at ${String(scale)}: "${n.text ?? ''}"`,
        );
        if (n.text === formatAmount(parseMoney('100', 'EUR'))) ones++;
      }
    }
  assert.ok(ones > 0, 'the 1.00 EUR cell is drawn');
});

void test('packetBoxes are the boxes drawPacket draws: shape, retry stamp and every tag', () => {
  let stamps = 0;
  let rows = 0;
  let stacks = 0;
  const timelines: Timeline[] = [
    ...cases().map((c) => c.timeline),
    ...cases('reduce').map((c) => c.timeline),
    upwardFanOut(576),
    mixedFanOut(),
    // A retried, tagged packet on a horizontal route: a stamp and a stack of tags.
    scene(
      [
        ['api', 'service', 'Payments API', 300, 336],
        ['ledger', 'service', 'Ledger', 900, 336],
      ],
      [['api', 'ledger']],
      [{ edge: 'api-to-ledger', msg: 'm1', amount: ['12000', 'EUR'], key: 'k-1', attempt: 2 }],
    ),
  ];
  for (const timeline of timelines)
    for (let p = 0; p < timeline.frames.length; p++)
      for (const scale of SCALES) {
        const frame = frameAt(timeline, p);
        const tree = sceneTree(frame, { scale });
        const ctx = makeContext(frame.spec, frame.state, frame.motion, frame.step, 'ls-', scale);
        const drawn = obstacleRects(tree, frame, scale).filter((r) => !r.what.startsWith('node '));
        for (const packet of frame.state.packets.values()) {
          const id = `packet:${packet.id}`;
          const mine = drawn.filter((r) => r.what.startsWith(`${id} `));
          const boxes = packetBoxes(ctx, packet);
          assert.equal(
            boxes.length,
            mine.length,
            `${id}: ${JSON.stringify(mine.map((m) => m.what))}`,
          );
          boxes.forEach((b, i) => {
            const d = mine[i];
            assert.ok(d);
            for (const [u, v] of [
              [b.x, d.x],
              [b.y, d.y],
              [b.width, d.w],
              [b.height, d.h],
            ] as const)
              assert.ok(
                Math.abs(u - v) < 0.01,
                `${id} ${d.what} at ${String(scale)}: ${String(u)} vs ${String(v)}`,
              );
          });
          if (mine.some((m) => m.what.endsWith('stamp'))) stamps++;
          const tags = mine.filter((m) => m.what.includes('ls-tag'));
          if (tags.length > 1 && tags.every((t) => Math.abs(t.y - (tags[0]?.y ?? 0)) < 0.01))
            rows++;
          // MON-2: a stack is centred on the packet.
          const middle = (t: (typeof tags)[number]) => t.x + t.w / 2;
          if (
            tags.length > 1 &&
            tags.every((t) => Math.abs(middle(t) - middle(tags[0] ?? t)) < 0.01)
          )
            stacks++;
        }
      }
  assert.ok(
    stamps > 0 && rows > 0 && stacks > 0,
    `${String(stamps)} stamps, ${String(rows)} rows, ${String(stacks)} stacks`,
  );
});
