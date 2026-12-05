// Compiled lesson data (P0-30): the loader reads, checks and filters lessons; bad data fails.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  checkBlock,
  checkInline,
  checkLesson,
  isCurriculum,
  lessonSegment,
  loadLessons,
} from '../src/lib/lessons.ts';

const fixtures = fileURLToPath(new URL('../fixtures/lessons/', import.meta.url));
const toy = JSON.parse(readFileSync(`${fixtures}toy/lesson.json`, 'utf8')) as Record<
  string,
  unknown
>;

void test('the toy lesson fixture loads, with a title and prose for every step', () => {
  const lessons = loadLessons(fixtures);
  assert.equal(lessons.length, 1);
  const [lesson] = lessons;
  assert.ok(lesson);
  assert.equal(lessonSegment(lesson), 'toy-request-response');
  assert.equal(isCurriculum(lesson), false);
  for (const step of lesson.steps) assert.ok(lesson.prose.steps[step.id]?.title, step.id);
});

void test('a draft lesson is not published', () => {
  assert.equal(checkLesson({ ...toy, status: 'draft' }, 't').status, 'draft');
  assert.ok(isCurriculum({ id: 'b1' }));
});

void test('malformed lesson data fails with its location', () => {
  assert.throws(() => checkLesson({ ...toy, id: 'B 1' }, 't'), /t\.id/);
  assert.throws(() => checkLesson({ ...toy, status: 'published' }, 't'), /t\.status/);
  assert.throws(() => checkLesson({ ...toy, duration_minutes: 2.5 }, 't'), /duration_minutes/);
  assert.throws(() => checkLesson({ ...toy, prose: { en: {} } }, 't'), /t\.prose\.en\.stakes/);
  assert.throws(
    () => checkLesson({ ...toy, titles: { en: { nowhere: 'x' } } }, 't'),
    /titles\.en\.nowhere: no step has this id/,
  );
  assert.throws(
    () => checkLesson({ ...toy, outcomes: [{ id: 'x', step: 'nowhere' }] }, 't'),
    /outcomes\[0\]\.step/,
  );
});

void test('the build owns the scenarios: a lesson without them, or with one that has no trace, fails', () => {
  // `steps[].scenario` and `default_scenario` are written by sdc build (#161, #166); the site
  // reads them and never derives a fallback, so a file from before them asks for a rebuild.
  const lesson = checkLesson(toy, 't');
  assert.equal(lesson.scenario, 'fixed-reply-lost');
  assert.deepEqual(
    lesson.steps.map((s) => s.scenario),
    [
      'fixed-reply-lost',
      'naive-reply-lost',
      'naive-reply-lost',
      ...Array<string>(6).fill('fixed-reply-lost'),
    ],
  );
  const noDefault: Record<string, unknown> = { ...toy };
  delete noDefault.default_scenario;
  assert.throws(() => checkLesson(noDefault, 't'), /t\.default_scenario: missing: rebuild/);
  assert.throws(
    () => checkLesson({ ...toy, default_scenario: 'no-such-run' }, 't'),
    /default_scenario: scenario "no-such-run" has no trace/,
  );
  const steps = (toy.steps as Record<string, unknown>[]).map((s, i) =>
    i === 0 ? { ...s, scenario: undefined } : s,
  );
  assert.throws(() => checkLesson({ ...toy, steps }, 't'), /t\.steps\[0\]\.scenario: missing/);
  steps[0] = { ...steps[0], scenario: 'no-such-run' };
  assert.throws(
    () => checkLesson({ ...toy, steps }, 't'),
    /t\.steps\[0\]\.scenario: scenario "no-such-run" has no trace/,
  );
});

void test('a 1.1 lesson gives titles, a summary and outcomes; a 1.0 lesson gives none', () => {
  const lesson = checkLesson(toy, 't');
  assert.equal(lesson.prose.steps['reply-lost']?.title, 'The reply is lost');
  assert.match(lesson.prose.summary, /120\.00 EUR/);
  assert.deepEqual(
    lesson.outcomes.map((o) => [o.id, o.step]),
    [
      ['name-the-risk', 'reply-lost'],
      ['use-a-key', 'key-found'],
      ['choose-scope', 'decide'],
    ],
  );
  const old: Record<string, unknown> = { ...toy, schema_version: '1.0' };
  delete old.titles;
  delete old.outcomes;
  delete old.outcome_texts;
  const v10 = checkLesson(old, 't');
  assert.equal(v10.prose.steps['reply-lost']?.title, undefined);
  assert.equal(v10.outcomes.length, 0);
});

void test('card text with a hidden character fails (#113)', () => {
  for (const bad of ['Your \u202Edecision', 'Your\u200Bdecision', 'Your\u0007decision']) {
    assert.throws(
      () => checkLesson({ ...toy, titles: { en: { decide: bad } } }, 't'),
      /invisible character/,
      JSON.stringify(bad),
    );
  }
});

void test('prose is a typed structure: unknown kinds and raw HTML text never render as markup', () => {
  assert.throws(() => checkBlock({ kind: 'html', text: '<script>' }, 'b'), /unknown block kind/);
  assert.throws(() => checkInline({ kind: 'raw', text: 'x' }, 'i'), /unknown inline kind/);
  // Text that looks like HTML is just text: Astro escapes it.
  assert.equal(checkInline({ kind: 'text', text: '<b>x</b>' }, 'i').kind, 'text');
});

void test('only safe link destinations pass', () => {
  const link = (href: string): unknown => ({
    kind: 'link',
    href,
    children: [{ kind: 'text', text: 'x' }],
  });
  for (const ok of [
    'https://example.org/',
    'http://example.org',
    'mailto:a@example.org',
    '../b1/',
    '#step',
    'notes/x',
  ]) {
    assert.doesNotThrow(() => checkInline(link(ok), 'i'), ok);
  }
  for (const bad of [
    'javascript:alert(1)',
    'JavaScript:x',
    'java\tscript:alert(document.domain)',
    'java\nscript:alert(1)',
    'java\rscript:alert(1)',
    ' javascript:alert(1)',
    '\u0000javascript:alert(1)',
    'javascript\u0001:alert(1)',
    '/\\evil.example',
    '\\\\evil.example',
    'https:\\\\evil.example',
    '//evil.example/',
    'data:text/html,x',
    'vbscript:x',
    'file:///etc/passwd',
    'a b',
    'mailto:a@example.org?bcc=b@example.org',
    'mailto:a@example.org?body=x',
    '',
  ]) {
    assert.throws(() => checkInline(link(bad), 'i'), /not allowed|non-empty/, JSON.stringify(bad));
  }
});
