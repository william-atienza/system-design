// P1-255: a scene names the two columns that each table of a store draws after the key (K-7). The runs are the
// B3 and G1 goldens at the least scene scale, which is the scale of a phone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { sceneTree } from '../../src/render/svg/scene.ts';
import { stageTree } from '../../src/render/svg/motion.ts';
import { SCENE_SCALE_MIN } from '../../src/render/svg/constants.ts';
import { dataWidth } from '../../src/render/svg/glyphs.ts';
import { attr, walk, type VNode } from '../../src/render/svg/vtree.ts';
import { buildTimeline, type Timeline } from '../../src/scheduler/timeline.ts';
import type { Frame } from '../../src/render/renderer.ts';
import type { Lesson, Trace } from '../../src/types/index.ts';
import { formatAmount, parseMoney } from '../../src/money.ts';
import { clone, lesson } from '../helpers.ts';
import { faulted, frameAt, transitionAt } from './cases.ts';

const LESSONS = new URL('../../../../lessons/', import.meta.url);
const B3 = 'b3-isolation-levels-and-balances';
const G1 = 'g1-reconciliation';
type Columns = { table: string; fields: string[] }[];
/** The table of the database of B3, and the two tables of its payments service. */
const B3_COLUMNS: Columns = [{ table: 'accounts', fields: ['balance', 'version'] }];
const B3_SERVICE: Columns = [
  { table: 'withdrawals', fields: ['state', 'attempt'] },
  { table: 'transactions', fields: ['read+version', 'write'] },
];
const C4 = 'c4-caching-what-must-never-be-cached';
const C4_COLUMNS: Columns = [{ table: 'balances', fields: ['balance', 'expiry'] }];
const E2 = 'e2-rate-limiting-open-banking';
const E2_COLUMNS: Columns = [{ table: 'limits', fields: ['limit', 'remaining'] }];
const G1_COLUMNS: Columns = [{ table: 'breaks', fields: ['status', 'discrepancy'] }];
const BIG = '9007199254740993000';
const SCALES = [SCENE_SCALE_MIN, 0.86, 1];

/** A golden run in a scene that holds its actors and edges, with named columns for one actor. */
function run(folder: string, scenario: string, actor: string, columns?: Columns): Timeline {
  const file = new URL(`${folder}/golden/${scenario}.snap.json`, LESSONS);
  const trace = JSON.parse(readFileSync(file, 'utf8')) as Trace;
  return named(trace, actor, columns);
}

function named(trace: Trace, actor: string, columns?: Columns): Timeline {
  const base = clone(lesson('b1-lesson.json')) as unknown as Record<string, unknown>;
  const actors = trace.actors.map((a, i) => ({
    id: a.id,
    name: a.id,
    icon: 'database',
    zone: 'data',
    x: 200 + (i % 3) * 400,
    y: 200 + Math.floor(i / 3) * 232,
    ...(a.id === actor && columns ? { columns } : {}),
  }));
  const edges = trace.edges.map((e) => ({ ...e, style: 'sync' }));
  // The steps of B1 name markers of B1, so each marker of this run is one step.
  const markers = trace.events.flatMap((e) => (e.marker === undefined ? [] : [e.marker]));
  const steps = markers.map((marker, i) => ({
    id: `s-${String(i)}`,
    part: 'fix',
    card: 'mechanism',
    marker,
  }));
  const made = { ...base, scene: { actors, edges }, steps, invariants: [] };
  return buildTimeline({ trace, lesson: made as unknown as Lesson });
}

function nodes(tree: VNode, test_: (n: VNode) => boolean): VNode[] {
  const out: VNode[] = [];
  walk(tree, (n) => {
    if (test_(n)) out.push(n);
  });
  return out;
}

const texts = (n: VNode | undefined): string[] =>
  n ? nodes(n, (x) => x.tag === 'text').map((x) => x.text ?? '') : [];

/** The table of a node: its header, its rows as drawn, and their accessible names. */
function table(frame: Frame, node: string, scale: number) {
  const box = nodes(sceneTree(frame, { scale }), (n) => attr(n, 'data-id') === `node:${node}`)[0];
  assert.ok(box);
  const rows = nodes(box, (n) => (attr(n, 'data-id') ?? '').startsWith(`row:${node}/`));
  const inRows = new Set(rows.flatMap((r) => nodes(r, () => true)));
  const head = nodes(box, (n) => (attr(n, 'class') ?? '') === 'ls-table__head' && !inRows.has(n));
  const inner = nodes(
    box,
    (n) => n.tag === 'text' && /ls-(table|amount)/.test(attr(n, 'class') ?? ''),
  );
  return {
    head: head.map((n) => n.text),
    rows: rows.map(texts),
    inner,
    height: Number(
      attr(nodes(box, (n) => attr(n, 'class') === 'ls-node__box')[0] as VNode, 'height'),
    ),
    labels: rows.map((r) => attr(r, 'aria-label')),
  };
}

const last = (t: Timeline): Frame => frameAt(t, t.frames.length - 1);

void test('B3: each table has its own header, and READ shows the version that was read', () => {
  const t = run(B3, 'read-committed-pair', 'payments', B3_SERVICE);
  for (const scale of SCALES) {
    const { head, rows, labels, height } = table(last(t), 'payments', scale);
    assert.deepEqual(head, ['KEY', 'STATE', 'ATTEMPT', 'KEY', 'READ', 'WRITE']);
    assert.deepEqual(rows, [
      ['w-1', 'committed', '1'],
      ['w-2', 'committed', '1'],
      ['w-1', '500.00 EUR v1', '380.00 EUR'],
      ['w-2', '500.00 EUR v1', '420.00 EUR'],
    ]);
    // NEP-11: 4 rows, and one line for the second header.
    assert.equal(height, 96 + 24 * 5);
    // The accessible name keeps each field, with its own name.
    assert.equal(labels[2], 'w-1, read 500.00 EUR, version v1, write 380.00 EUR');
  }
});

void test('B3, C4, E2 and G1: no run cuts a text or drops a column, at any step and scale', () => {
  for (const [folder, actor, columns] of [
    [B3, 'accounts', B3_COLUMNS],
    [B3, 'payments', B3_SERVICE],
    [C4, 'cache', C4_COLUMNS],
    [E2, 'limits', E2_COLUMNS],
    [G1, 'breaks', G1_COLUMNS],
  ] as const) {
    const files = readdirSync(new URL(`${folder}/golden/`, LESSONS)).filter((f) =>
      f.endsWith('.snap.json'),
    );
    assert.ok(files.length >= 5);
    for (const f of files) {
      // The run of the gateway of C4 has no balance cache.
      if (f.startsWith('gateway-')) continue;
      const t = run(folder, f.replace('.snap.json', ''), actor, columns);
      for (const scale of SCALES)
        for (let p = 0; p < t.frames.length; p++) {
          const { head, rows, inner } = table(frameAt(t, p), actor, scale);
          const where = `${f} ${String(p)} at ${String(scale)}`;
          const heads = columns.map((c) => [
            'KEY',
            ...c.fields.map((f) => f.replace(/\+.*/, '').toUpperCase()),
          ]);
          // The second table has no header before its first row.
          assert.ok(
            [heads.flat(), heads[0]].some((x) => String(x) === String(head)),
            where,
          );
          // The last column, header and cells, ends 8 px from the edge.
          const ends = inner.filter((n) => attr(n, 'text-anchor') === 'end');
          assert.equal(ends.length, head.length / 3 + rows.length, where);
          for (const n of ends)
            assert.ok(Math.abs(Number(attr(n, 'x')) - (352 * scale - 8)) < 1e-6, where);
          assert.ok(!rows.flat().some((x) => x.includes('…')), `${where}: ${rows.join(' | ')}`);
          for (const r of rows) assert.equal(r.filter((x) => x !== '').length, 3, where);
          // The text of the last column, which ends at the edge, is not on the column before it.
          for (const r of inner.filter((n) => attr(n, 'text-anchor') === 'end')) {
            const line = inner.filter((n) => attr(n, 'y') === attr(r, 'y') && n !== r).at(-1);
            const right = Number(attr(line as VNode, 'x')) + dataWidth(line?.text ?? '');
            assert.ok(right < Number(attr(r, 'x')) - dataWidth(r.text ?? ''), where);
          }
        }
    }
  }
});

void test('a table that the scene does not name keeps the default columns', () => {
  const t = run(B3, 'read-committed-pair', 'payments', B3_SERVICE.slice(0, 1));
  const { head } = table(last(t), 'payments', 1);
  assert.deepEqual(head, ['KEY', 'STATE', 'ATTEMPT', 'KEY', 'READ', 'VERSION']);
});

void test('without named columns the table is as before', () => {
  const t = run(B3, 'read-committed-pair', 'accounts');
  const { head, rows } = table(last(t), 'accounts', 1);
  assert.deepEqual(head, ['KEY', 'BALANCE', 'VERSION']);
  assert.deepEqual(rows, [['wallet', '420.00 EUR', 'v3']]);
});

void test('a time in a cell is in `ms`, and the name of the row has the word (C4)', () => {
  const t = run(C4, 'herd-spread-expiry', 'cache', C4_COLUMNS);
  const { rows, labels } = table(frameAt(t, 1), 'cache', SCENE_SCALE_MIN);
  assert.deepEqual(rows[0], ['wallet-a', '500.00 EUR', '130 ms']);
  assert.equal(labels[0], 'wallet-a, balance 500.00 EUR, expiry 130 milliseconds');
});

void test('the old row of a crossfade has the columns of the live row', () => {
  for (const [actor, columns] of [
    ['accounts', B3_COLUMNS],
    ['payments', B3_SERVICE],
  ] as const)
    crossfades(actor, run(B3, 'read-committed-pair', actor, columns));
});

function crossfades(actor: string, t: Timeline): void {
  let twins = 0;
  for (let p = 1; p < t.frames.length - 1; p++) {
    const { tree } = stageTree(transitionAt(t, p), { scale: SCENE_SCALE_MIN });
    for (const old of nodes(tree, (n) =>
      (attr(n, 'data-id') ?? '').startsWith(`old:row:${actor}/`),
    )) {
      const id = (attr(old, 'data-id') ?? '').slice(4);
      const live = nodes(tree, (n) => attr(n, 'data-id') === id)[0];
      assert.ok(live);
      const x = (n: VNode) => nodes(n, (c) => c.tag === 'text').map((c) => attr(c, 'x'));
      assert.deepEqual(x(old), x(live));
      twins++;
    }
  }
  assert.ok(twins > 0);
}

void test('a held amount in a named column keeps its brackets, and a dropped amount its name', () => {
  const { trace } = faulted();
  const at = (minor: string) => {
    const events = trace.events.map((e): unknown =>
      e.kind === 'row-insert'
        ? { ...e, payload: { ...e.payload, row: { held: { minor, currency: 'EUR' } } } }
        : e.kind === 'row-update'
          ? { ...e, kind: 'state', payload: { to: 'idle' } }
          : e,
    );
    const t = named({ ...trace, events } as unknown as Trace, 'wallets', [
      { table: 'wallets', fields: ['held', 'note'] },
    ]);
    return table(last(t), 'wallets', SCENE_SCALE_MIN);
  };
  assert.deepEqual(at('5000').rows, [['k:w-1', '[50.00 EUR]']]);
  const big = at(BIG);
  assert.ok(big.rows.flat().every((x) => !x.includes('…')));
  assert.ok(big.labels[0]?.includes(`held ${formatAmount(parseMoney(BIG, 'EUR'))}`), big.labels[0]);
});
