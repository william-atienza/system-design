// The player mount (P0-30 follow-up): the data LessonPlayer.astro writes into the page, the shell's
// use of cardContent (P0-82, TPL condition 11), and the rules the browser script keeps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cardContent } from '../../player/src/card/content.ts';
import type { LessonJson } from '../../player/src/generated/lesson-v1.ts';
import { checkBlock, loadLessons } from '../src/lib/lessons.ts';
import { mountData } from '../src/player/data.ts';

const lessonsDir = fileURLToPath(new URL('../fixtures/lessons/', import.meta.url));
const read = (path: string): string =>
  readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const toy = (): NonNullable<ReturnType<typeof loadLessons>[number]> => {
  const lesson = loadLessons(lessonsDir).find((l) => l.id === 'toy');
  assert.ok(lesson);
  return lesson;
};

void test('the lesson page plays the fix part scenario', () => {
  assert.equal(toy().scenario, 'fixed-reply-lost');
});

void test('mount data is the compiled lesson and the scenario trace, compacted', () => {
  const lesson = toy();
  const data = mountData(lesson, 'fixed-reply-lost', lessonsDir);
  assert.deepEqual(
    JSON.parse(data.lesson),
    JSON.parse(read('../fixtures/lessons/toy/lesson.json')),
  );
  assert.deepEqual(
    JSON.parse(data.trace),
    JSON.parse(read('../fixtures/traces/toy/fixed-reply-lost.json')),
  );
  assert.doesNotMatch(data.lesson, /\n/);
  assert.equal((JSON.parse(data.trace) as { scenario: string }).scenario, 'fixed-reply-lost');
});

void test('the player gets a decide step as far as its question, and no other text changes (LSN-15)', () => {
  const root = mkdtempSync(join(tmpdir(), 'sda-decide-'));
  try {
    const lessons = join(root, 'lessons');
    mkdirSync(join(lessons, 'toy'), { recursive: true });
    cpSync(fileURLToPath(new URL('../fixtures/traces/', import.meta.url)), join(root, 'traces'), {
      recursive: true,
    });
    const doc = JSON.parse(read('../fixtures/lessons/toy/lesson.json')) as LessonJson;
    const step = doc.steps.find((s) => s.part === 'decide');
    const other = doc.steps.find((s) => s.part !== 'decide');
    assert.ok(step && other);
    // A question in a step of another part keeps the text after it.
    const asked = (question: string, answer: string) => [
      {
        kind: 'paragraph',
        children: [{ kind: 'text', text: `A key came. ${question} ${answer}` }],
      },
    ];
    const en = {
      ...doc.prose.en,
      [step.id]: asked('Keep it, or not?', 'Keep it.'),
      [other.id]: asked('Why?', 'Because.'),
    };
    writeFileSync(
      join(lessons, 'toy', 'lesson.json'),
      JSON.stringify({ ...doc, prose: { ...doc.prose, en } }),
    );
    const lesson = loadLessons(lessons + '/').find((l) => l.id === 'toy');
    assert.ok(lesson);
    const got = JSON.parse(
      mountData(lesson, lesson.scenario, lessons + '/', true).lesson,
    ) as LessonJson;
    const text = (value: string) => ({ kind: 'text', text: value });
    const cut = [
      { kind: 'paragraph', children: [text('A key came.')] },
      { kind: 'paragraph', children: [{ kind: 'strong', children: [text('Keep it, or not?')] }] },
      {
        kind: 'paragraph',
        children: [
          { kind: 'link', href: `#answer-${step.id}`, children: [text('See the answer here')] },
        ],
      },
    ];
    assert.deepEqual(got, { ...doc, prose: { ...doc.prose, en: { ...en, [step.id]: cut } } });
    // The page still has the answer, for its disclosure.
    assert.match(JSON.stringify(lesson.prose.steps[step.id]), /Keep it, or not\? Keep it\./);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test('without parts the mount has one trace: the home hero is unchanged', () => {
  assert.equal(mountData(toy(), 'fixed-reply-lost', lessonsDir).scenarios, undefined);
});

void test('with parts the mount adds the trace of every other scenario a step plays (#146)', () => {
  const data = mountData(toy(), 'fixed-reply-lost', lessonsDir, true);
  assert.ok(data.scenarios !== undefined);
  assert.doesNotMatch(data.scenarios, /\n/);
  const traces = JSON.parse(data.scenarios) as { scenario: string }[];
  // The naive and break parts play naive-reply-lost; the fix part and those after it the default.
  assert.deepEqual(
    traces.map((t) => t.scenario),
    ['naive-reply-lost'],
  );
  assert.deepEqual(traces[0], JSON.parse(read('../fixtures/traces/toy/naive-reply-lost.json')));
});

void test('a stakes step that names its own scenario puts that trace in the mount (#161)', () => {
  // The toy lesson as the build would write it with `[parts.stakes] scenario = "happy-path"`:
  // the stakes step plays the happy path, and the lesson page still loads the fix as its default.
  const root = mkdtempSync(join(tmpdir(), 'sda-mount-'));
  try {
    const lessons = join(root, 'lessons');
    mkdirSync(join(lessons, 'toy'), { recursive: true });
    cpSync(fileURLToPath(new URL('../fixtures/traces/', import.meta.url)), join(root, 'traces'), {
      recursive: true,
    });
    const doc = JSON.parse(read('../fixtures/lessons/toy/lesson.json')) as LessonJson;
    const named = {
      ...doc,
      parts: { ...doc.parts, stakes: { ...doc.parts.stakes, scenario: 'happy-path' } },
      steps: doc.steps.map((s) => (s.part === 'stakes' ? { ...s, scenario: 'happy-path' } : s)),
    };
    writeFileSync(join(lessons, 'toy', 'lesson.json'), JSON.stringify(named));
    const lesson = loadLessons(lessons + '/').find((l) => l.id === 'toy');
    assert.ok(lesson);
    assert.equal(lesson.scenario, 'fixed-reply-lost');
    const data = mountData(lesson, lesson.scenario, lessons + '/', true);
    assert.ok(data.scenarios !== undefined);
    const traces = JSON.parse(data.scenarios) as { scenario: string }[];
    assert.deepEqual(traces.map((t) => t.scenario).sort(), ['happy-path', 'naive-reply-lost']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test('every trace the toy lesson names has a fixture, for builds without target/sdc', () => {
  const lesson = toy();
  for (const scenario of Object.keys(lesson.traces)) {
    assert.doesNotThrow(() => mountData(lesson, scenario, lessonsDir), scenario);
  }
});

void test('an unknown scenario fails the build, not the page', () => {
  assert.throws(() => mountData(toy(), 'no-such-scenario', lessonsDir), /no trace for scenario/);
});

void test('cardContent of the compiled lesson: checked blocks, titles, outcomes on real steps', () => {
  const lesson = JSON.parse(read('../fixtures/lessons/toy/lesson.json')) as LessonJson;
  const content = cardContent(lesson);
  const outcomes = content.outcomes ?? [];
  const ids = lesson.steps.map((s) => s.id);
  assert.deepEqual(Object.keys(content.steps).sort(), [...ids].sort());
  for (const id of ids) {
    const step = content.steps[id];
    assert.ok(step && step.title.trim() !== '' && !/^Step \d+$/.test(step.title), id);
    assert.ok(step.body.length > 0, id);
    // The body cardContent hands the card is the shape the site's loader accepts.
    step.body.forEach((block, i) => checkBlock(block, `${id}[${String(i)}]`));
  }
  assert.ok(outcomes.length > 0);
  for (const outcome of outcomes) {
    assert.ok(ids.includes(outcome.step), `${outcome.id} is taught by step ${outcome.step}`);
    assert.ok(outcome.text.trim() !== '', outcome.id);
  }
});

// The mount itself loads nothing: a re-run goes through the player's WASM loader, whose calls
// csp:check pins (#145).
void test('the mount script loads nothing and has no HTML sink', () => {
  const source = read('../src/player/mount.ts').replace(/^\s*\/\/.*$/gm, '');
  assert.match(source, /cardContent\(lesson/);
  for (const banned of [
    /\bfetch\s*\(/,
    /\bnew\s+URL\s*\(/,
    /\bimport\s*\(/,
    /innerHTML|outerHTML|insertAdjacentHTML/,
    /\beval\b/,
  ]) {
    assert.doesNotMatch(source, banned);
  }
});
