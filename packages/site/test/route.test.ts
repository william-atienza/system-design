// The lesson route (P1-252, LSN-14): the stops, and the neighbours of the lesson on the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { PLANNED_LESSONS } from '../src/lib/home.ts';
import { loadLessons, type SiteLesson } from '../src/lib/lessons.ts';
import { lessonRoute } from '../src/lib/route.ts';

const toy = loadLessons(
  fileURLToPath(new URL('../fixtures/lessons/', import.meta.url)),
)[0] as SiteLesson;
const ids = PLANNED_LESSONS.map((p) => p.id);
const lesson = (id: string): SiteLesson => ({ ...toy, id, title: `Title of ${id}` });
const all = [toy, ...ids.map(lesson)];

void test('every lesson of the plan is a stop, in the order of the plan', () => {
  // The build order is not the order of the route.
  const { stops, at } = lessonRoute([...all].reverse(), 'b1');
  assert.deepEqual(
    stops.map((s) => s.id),
    ids,
  );
  assert.equal(at, ids.indexOf('b1'));
  assert.deepEqual(
    stops.filter((s) => s.state === 'here').map((s) => s.id),
    ['b1'],
  );
  assert.ok(stops.every((s) => s.state !== 'planned'));
});

void test('a stop is planned until its lesson builds, and then it is a neighbour', () => {
  const without = all.filter((l) => l.id !== 'b3');
  const before = lessonRoute(without, 'b2');
  assert.deepEqual(
    before.stops.filter((s) => s.state === 'planned').map((s) => s.id),
    ['b3'],
  );
  assert.equal(before.next?.id, 'd1', 'a planned lesson has no page, so the card goes past it');
  assert.equal(lessonRoute(without, 'd1').previous?.id, 'b2');
  const after = lessonRoute(all, 'b2');
  assert.equal(after.next?.id, 'b3');
  assert.deepEqual([before.nextAt, after.nextAt], [ids.indexOf('d1'), ids.indexOf('b3')]);
  assert.equal(lessonRoute(all, 'd1').previous?.id, 'b3');
});

void test('the two ends have one neighbour, and the sample lesson has the first one as next', () => {
  assert.equal(lessonRoute(all, ids[0] ?? '').previous, undefined);
  assert.equal(lessonRoute(all, ids[0] ?? '').next?.id, ids[1]);
  assert.equal(lessonRoute(all, ids.at(-1) ?? '').next, undefined);
  assert.equal(lessonRoute(all, ids.at(-1) ?? '').nextAt, -1);
  const sample = lessonRoute(all, toy.id);
  assert.equal(sample.at, -1);
  assert.equal(sample.previous, undefined);
  assert.equal(sample.next?.id, ids[0]);
  const none = lessonRoute([toy], toy.id);
  assert.equal(none.next, undefined);
  assert.ok(none.stops.every((s) => s.state === 'planned'));
});
