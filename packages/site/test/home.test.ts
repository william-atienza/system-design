// The data of the home page (P1-139): the planned rows against the plan, the rows of the lessons
// section, the hero's scene, and the captions of the hero against the trace it plays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Trace } from '../../player/src/generated/trace-v1.ts';
import type { CompiledLesson } from '@sda/player/core';
import en from '../src/i18n/en.json' with { type: 'json' };
import {
  gridRows,
  HERO_MARKERS,
  HERO_PLACES,
  HERO_VIEW,
  heroLesson,
  PATH_LABELS,
  pathGroups,
  PLANNED_LESSONS,
  plannedLessons,
  publishedLessons,
  traceFacts,
} from '../src/lib/home.ts';
import { loadLessons, type SiteLesson } from '../src/lib/lessons.ts';

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));
const toy = loadLessons(here('../fixtures/lessons/'))[0] as SiteLesson;
/** The R1 lesson ids named in the R1 task titles: the template script (P1-11) and the other scripts (P1-13 to P1-16). */
function r1Ids(): string[] {
  const tasks = JSON.parse(readFileSync(here('../../../docs/plan/tasks/tasks.json'), 'utf8')) as {
    ID: string;
    Title: string;
  }[];
  const ids = new Set<string>();
  for (const task of tasks) {
    const n = Number(/^P1-(\d+)$/.exec(task.ID)?.[1]);
    if (n < 11 || n > 16) continue;
    if (!/^(B1 template lesson script|Scripts for )/.test(task.Title)) continue;
    for (const m of task.Title.matchAll(/\b[A-Z]\d\b/g)) ids.add(m[0]);
  }
  return [...ids].sort();
}

void test('the planned rows are exactly the ten R1 lessons of the plan', () => {
  assert.deepEqual(r1Ids(), ['A1', 'A2', 'B1', 'B2', 'B3', 'D1', 'D3', 'E1', 'E2', 'G1']);
  assert.deepEqual(PLANNED_LESSONS.map((p) => p.code).sort(), r1Ids());
  for (const p of PLANNED_LESSONS) {
    assert.equal(p.id, p.code.toLowerCase());
    assert.notEqual(p.title.trim(), '');
  }
});

void test('a planned row has no lesson; a built lesson takes its row over', () => {
  const none = gridRows([toy]);
  assert.equal(none.length, 10, 'the sample lesson is not in the grid');
  assert.ok(none.every((r) => r.kind === 'planned'));
  const b1 = { ...toy, id: 'b1', slug: 'idempotency-keys' } as SiteLesson;
  const rows = gridRows([toy, b1]);
  assert.equal(rows.length, 10);
  const row = rows[PLANNED_LESSONS.findIndex((p) => p.id === 'b1')];
  assert.equal(row?.kind, 'built');
  assert.equal(rows.filter((r) => r.kind === 'planned').length, 9);
  const extra = { ...toy, id: 'z9', slug: 'extra' } as SiteLesson;
  assert.equal(gridRows([extra]).at(-1)?.kind, 'built');
  // A lesson after the ten R1 lessons has its place in the curriculum, not the last one.
  const [b10, b7, d7, d2, b5, c4, e5, d4, c3] = [
    'b10',
    'b7',
    'd7',
    'd2',
    'b5',
    'c4',
    'e5',
    'd4',
    'c3',
  ].map((id) => ({
    ...toy,
    id,
    slug: id,
  }));
  assert.ok(b10 && b7 && d7 && d2 && b5 && c4 && e5 && d4 && c3);
  assert.deepEqual(
    gridRows([d7, e5, c4, b10, b7, d2, b5, d4, c3]).map((r) =>
      r.kind === 'built' ? r.lesson.id : r.planned.id,
    ),
    [
      'a1',
      'a2',
      'b1',
      'b2',
      'b3',
      'b5',
      'b7',
      'b10',
      'c3',
      'c4',
      'd1',
      'd2',
      'd3',
      'd4',
      'd7',
      'e1',
      'e2',
      'e5',
      'g1',
    ],
  );
});

void test('the cards are the published lessons and the list is the rest, in curriculum order', () => {
  const lesson = (id: string) => ({ ...toy, id, slug: `s-${id}` }) as SiteLesson;
  const built = [toy, lesson('b1'), lesson('a1')];
  assert.deepEqual(
    publishedLessons(built).map((l) => l.id),
    ['a1', 'b1'],
  );
  assert.deepEqual(
    plannedLessons(built).map((p) => p.code),
    PLANNED_LESSONS.map((p) => p.code).filter((c) => c !== 'A1' && c !== 'B1'),
  );
});

/** The path as text: "A a1:wide a2:mid". */
const pathOf = (ids: readonly string[]): string[] =>
  pathGroups(ids.map((id) => ({ lesson: { id } }))).map(
    ({ letter, items }) =>
      `${letter} ${items.map((i) => `${i.item.lesson.id}:${i.side}`).join(' ')}`,
  );
const R1 = PLANNED_LESSONS.map((p) => p.id);

void test('the lesson path takes 8, 9 and 10 lessons from the data, in curriculum order', () => {
  const without = (...ids: string[]) => R1.filter((id) => !ids.includes(id));
  const ends = ['E e1:left e2:right', 'G g1:mid'];
  assert.deepEqual(pathOf(without('b3', 'd3')), [
    'A a1:wide a2:mid',
    'B b1:left b2:right',
    'D d1:mid',
    ...ends,
  ]);
  const b = 'B b1:left b2:right b3:mid';
  assert.deepEqual(pathOf(without('d3')), ['A a1:wide a2:mid', b, 'D d1:mid', ...ends]);
  assert.deepEqual(pathOf(R1), ['A a1:wide a2:mid', b, 'D d1:left d3:right', ...ends]);
  // A third lesson of a module has no partner: it is in the middle.
  const withD7 = [...R1, 'd7'].sort((x, y) => x.localeCompare(y, 'en', { numeric: true }));
  assert.equal(pathOf(withD7)[2], 'D d1:left d3:right d7:mid');
  // A fourth lesson makes 2 pairs.
  const withD2 = [...withD7, 'd2'].sort((x, y) => x.localeCompare(y, 'en', { numeric: true }));
  assert.equal(pathOf(withD2)[2], 'D d1:left d2:right d3:left d7:right');
  const cards = pathGroups(R1.map((id) => ({ lesson: { id } }))).flatMap((g) => g.items);
  assert.deepEqual(
    cards.map((i) => i.card),
    R1.map((_, i) => i),
    'each card keeps its position: the generated rules of its preview use it',
  );
});

void test('each planned lesson has a group label, and another module shows its letter alone', () => {
  for (const id of R1) assert.ok(Object.hasOwn(PATH_LABELS, id.charAt(0)), id);
  for (const key of Object.values(PATH_LABELS)) assert.notEqual(en[key].trim(), '');
  assert.equal(pathGroups([{ lesson: { id: 'z9' } }])[0]?.label, undefined);
  assert.deepEqual(pathOf([]), []);
});

const actors = Object.keys(HERO_PLACES).map((id) => ({ id, name: id, icon: 'bank', x: 0, y: 0 }));
const source = { id: 'b1', title: 'T', scene: { actors, edges: [] } } as unknown as CompiledLesson;

void test('the hero scene is on the 8 px grid, inside its view, with four chunks at the markers', () => {
  // At the full shell, 1198 px, the scene is as large as a scene may be drawn: 0.86 to 1 (ID-5).
  const scale = 1198 / HERO_VIEW.width;
  assert.ok(scale >= 0.86 && scale <= 1, 'names in the 14 px role');
  const stores = ['keys', 'ledger', 'core-banking'];
  for (const [id, { x, y }] of Object.entries(HERO_PLACES)) {
    assert.ok(Number.isInteger(x / 8), id);
    assert.ok(Number.isInteger(y / 8), id);
    const half = stores.includes(id) ? 176 : 136;
    assert.ok(x - half >= HERO_VIEW.x + 16 && x + half <= HERO_VIEW.x + HERO_VIEW.width - 16, id);
  }
  for (const [from, to, axis] of [
    ['app', 'gateway', 'x'],
    ['gateway', 'payments', 'y'],
    ['payments', 'core-banking', 'x'],
  ] as const)
    assert.equal(HERO_PLACES[from]?.[axis], HERO_PLACES[to]?.[axis], `${from}: a straight rail`);
  const lesson = heroLesson(source);
  assert.deepEqual(
    lesson.steps.map((s) => s.marker),
    ['start', 'key-inserted', 'debit-sent', 'app-retry'],
  );
  assert.equal(lesson.steps.length, HERO_MARKERS.length);
});

void test('an actor without a place in the hero scene fails the build', () => {
  const extra = { ...source, scene: { actors: [{ id: 'new' }], edges: [] } };
  assert.throws(() => heroLesson(extra as unknown as CompiledLesson), /no place for "new"/);
});

void test('the captions state what the B1 trace shows, and each chunk begins at a marker of it', () => {
  const trace = JSON.parse(
    readFileSync(
      here('../../../lessons/b1-idempotency-keys/golden/keyed-reply-lost.snap.json'),
      'utf8',
    ),
  ) as Trace;
  assert.deepEqual(traceFacts(trace), { amount: '120.00 EUR', lost: 1, resends: 1, charges: 1 });
  const at = HERO_MARKERS.map((marker) => trace.events.findIndex((e) => e.marker === marker));
  assert.ok(at.every((i) => i >= 0));
  assert.deepEqual(
    at,
    [...at].sort((x, y) => x - y),
    'in trace order',
  );
  assert.match(en['hero.sent.body'], /\{amount\}/, 'the amount comes from the trace');
  assert.match(en['hero.lost.body'], /\{amount\}/);
  assert.match(en['hero.lost.title'], /moves once.*reply is lost/i);
  assert.match(en['hero.replay.title'], /retries with the same key/);
  assert.match(en['hero.replay.body'], /\{amount\} once/);
  for (const [key, text] of Object.entries(en)) {
    if (key.startsWith('hero.')) assert.doesNotMatch(text, /\d/, `${key} has no typed number`);
  }
});
