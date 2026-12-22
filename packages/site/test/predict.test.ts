// The predict card (P1-143): the questions the site reads from the compiled lesson, the checks
// that refuse a bad question, the fixture lesson that uses schema 1.2 (no published lesson does
// yet), and the structure that keeps the script out of every page without a predict step.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkLesson, loadLessons } from '../src/lib/lessons.ts';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const fixtures = fileURLToPath(new URL('../fixtures/', import.meta.url));
const predictDir = join(fixtures, 'predict');
const read = (path: string): string =>
  readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

const [lesson] = loadLessons(join(predictDir, 'lessons'));
const [toy] = loadLessons(join(fixtures, 'lessons'));
const raw = JSON.parse(readFileSync(join(predictDir, 'lessons/pred/lesson.json'), 'utf8')) as {
  steps: { id: string; predict?: unknown }[];
  predict_texts: { en: Record<string, { question: string; options: Record<string, string> }> };
};

void test('a lesson with no predict step has no question and no card', () => {
  assert.ok(toy);
  assert.deepEqual(toy.predicts, []);
});

void test('the fixture holds two questions, one answered two steps on, with texts as plain strings', () => {
  assert.ok(lesson);
  const [first, second] = lesson.predicts;
  assert.ok(first && second);
  assert.equal(lesson.predicts.length, 2);
  // Step 2 (index 1) asks; step 5 (index 4) answers, with steps 3 and 4 between.
  assert.deepEqual([first.step, first.reveal], [1, 4]);
  assert.deepEqual([second.step, second.reveal], [5, 6]);
  assert.equal(lesson.steps[first.step]?.id, 'first-attempt');
  assert.equal(lesson.steps[first.reveal]?.id, 'retry-sent');
  // The options keep the order the lesson lists them, not the order of the text map.
  assert.deepEqual(
    first.options.map((o) => o.id),
    ['resend', 'wait', 'give-up'],
  );
  assert.equal(first.answer, 'resend');
  assert.match(first.question, /What does the app do next\?$/);
  assert.ok(first.reason.length > 0);
  // Both questions are asked on a step that plays its own scenario, and answered on the same one.
  assert.equal(lesson.steps[first.step]?.scenario, lesson.steps[first.reveal]?.scenario);
  assert.equal(lesson.steps[second.step]?.scenario, lesson.steps[second.reveal]?.scenario);
});

void test('a bad question fails the build, never the page', () => {
  const edit = (change: (l: typeof raw) => void): unknown => {
    const copy = structuredClone(raw);
    change(copy);
    return copy;
  };
  const step = (l: typeof raw, id: string): { id: string; predict?: unknown } => {
    const s = l.steps.find((x) => x.id === id);
    assert.ok(s);
    return s;
  };
  assert.throws(
    () =>
      checkLesson(
        edit((l) => {
          step(l, 'first-attempt').predict = {
            options: ['resend', 'wait'],
            answer: 'elsewhere',
            reveal: 'retry-sent',
          };
        }),
        't',
      ),
    /answer: not one of the options/,
  );
  assert.throws(
    () =>
      checkLesson(
        edit((l) => {
          step(l, 'first-attempt').predict = {
            options: ['resend', 'wait'],
            answer: 'resend',
            reveal: 'stakes',
          };
        }),
        't',
      ),
    /reveal: not a later step/,
  );
  assert.throws(
    () =>
      checkLesson(
        edit((l) => {
          delete l.predict_texts.en['key-found'];
        }),
        't',
      ),
    /predict_texts\.en\.key-found: missing/,
  );
  assert.throws(
    () =>
      checkLesson(
        edit((l) => {
          const t = l.predict_texts.en['first-attempt'];
          assert.ok(t);
          t.question = 'q'.repeat(141);
        }),
        't',
      ),
    /longer than 140 characters/,
  );
  // PRD-2: 40 words, which the 320 characters of the compiled text would let past.
  const reason = (n: number): unknown =>
    edit((l) => {
      Object.assign(l.predict_texts.en['first-attempt'] ?? {}, { reason: 'word - '.repeat(n) });
    });
  assert.ok(checkLesson(reason(40), 't'));
  assert.throws(() => checkLesson(reason(41), 't'), /reason: longer than 40 words/);
  // PRD-25: a predict step may not sit between another question and its reveal step.
  assert.throws(
    () =>
      checkLesson(
        edit((l) => {
          step(l, 'key-found').predict = {
            options: ['charge-again', 'replay-reply', 'refuse'],
            answer: 'replay-reply',
            reveal: 'compare',
          };
          step(l, 'timeout-fires').predict = {
            options: ['charge-again', 'replay-reply'],
            answer: 'replay-reply',
            reveal: 'retry-sent',
          };
          l.predict_texts.en['timeout-fires'] = {
            question: 'Q?',
            options: { 'charge-again': 'A', 'replay-reply': 'B' },
            // @ts-expect-error the reason is part of the compiled text
            reason: 'Because.',
          };
        }),
        't',
      ),
    /sits between another question and its reveal step/,
  );
});

void test('the script and the card are emitted only on a lesson with a predict step, and set no HTML, no style, no timer', () => {
  const page = read('../src/pages/[lang]/lessons/[id].astro');
  assert.match(page, /predicts\.length > 0 && (?:\(\s*)?<Predict /);
  assert.match(page, /data-predict-status/);
  const card = read('../src/components/Predict.astro');
  assert.match(card, /<script>\s+import '..\/player\/predict\.ts';\s+<\/script>/);
  // Every card is hidden until the script shows it; nothing in the markup is a form control that
  // would reach a server (no form, no action).
  assert.match(card, /data-predict-card[\s\S]*\bhidden\s*>/);
  assert.doesNotMatch(card, /<form\b|action=|innerHTML|set:html/);
  const script = read('../src/player/predict.ts').replace(/^\s*\/\/.*$/gm, '');
  for (const sink of [
    'innerHTML',
    'outerHTML',
    'insertAdjacentHTML',
    'document.write',
    '.style',
    "setAttribute('style'",
    'import(',
    'setTimeout',
    'setInterval',
    'requestAnimationFrame',
    'fetch(',
    'XMLHttpRequest',
    'sendBeacon',
    'localStorage',
    'sessionStorage',
    'indexedDB',
    'location',
    'history',
  ]) {
    assert.ok(!script.includes(sink), sink);
  }
  assert.deepEqual(
    [...script.matchAll(/^import (.*)$/gm)].map((m) => m[1]),
    ["type { SdPlayerElement } from '@sda/player/element';"],
  );
});

void test('the committed fixture holds what sdc build writes from its source', () => {
  const out = mkdtempSync(join(tmpdir(), 'sdc-predict-'));
  try {
    execFileSync(
      'cargo',
      [
        'run',
        '--quiet',
        '--locked',
        '-p',
        'sdc',
        '--',
        'build',
        '--root',
        join(predictDir, 'src'),
        '--out',
        out,
      ],
      { cwd: repo, stdio: ['ignore', 'ignore', 'inherit'] },
    );
    const same = (file: string): void => {
      assert.deepEqual(
        JSON.parse(readFileSync(join(out, file), 'utf8')),
        JSON.parse(readFileSync(join(predictDir, file), 'utf8')),
        `packages/site/fixtures/predict/${file} differs from sdc build: refresh it (fixtures/predict/README.md)`,
      );
    };
    same('lessons/pred/lesson.json');
    for (const scenario of ['happy-path', 'naive-reply-lost', 'fixed-reply-lost'])
      same(`traces/pred/${scenario}.json`);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
