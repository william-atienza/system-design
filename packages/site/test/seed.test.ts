// The page's reading of its URL fragment and the seed control's rules (P1-23, docs/url-state.md).
// The browser behaviour (change the seed, share, reload) is e2e/security/seed.spec.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { LessonJson } from '../../player/src/generated/lesson-v1.ts';
import { NOTICE_OF } from '../../player/src/url-state/index.ts';
import { startupOf } from '../src/player/seed.ts';
import { RERUN_LESSONS, mayRerun } from '../src/player/wasm.ts';

const read = (path: string): string =>
  readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const lesson = JSON.parse(read('../fixtures/lessons/toy/lesson.json')) as LessonJson;
const DEFAULT = 'fixed-reply-lost';
const start = (hash: string, canRerun = true) => startupOf(hash, lesson, DEFAULT, canRerun);

void test('a fragment that is not a run fragment leaves the page alone', () => {
  for (const hash of ['', '#', '#step-reply-lost', '#costs']) {
    assert.deepEqual(start(hash), { kind: 'none' }, hash);
  }
});

void test('a valid fragment becomes a state; the lesson and its faults are checked', () => {
  assert.deepEqual(start('#v=1&seed=43'), { kind: 'run', state: { seed: '43' } });
  assert.deepEqual(start('#v=1&seed=43&s=naive-reply-lost&f=lose-reply'), {
    kind: 'run',
    state: { seed: '43', scenario: 'naive-reply-lost', faults: ['lose-reply'] },
  });
  assert.deepEqual(start('#v=1&s=naive-reply-lost&f='), {
    kind: 'run',
    state: { scenario: 'naive-reply-lost', faults: [] },
  });
  assert.deepEqual(start('#v=1&s=nope'), { kind: 'notice', text: NOTICE_OF['unknown-scenario'] });
  assert.deepEqual(start('#v=1&s=naive-reply-lost&f=sleep'), {
    kind: 'notice',
    text: NOTICE_OF.fault,
  });
});

void test('a refused fragment gives a fixed sentence that holds none of its text', () => {
  const hostile = [
    '#v=1&seed=<img src=x onerror=alert(1)>',
    '#v=1&s=<script>alert(1)</script>',
    '#v=1&seed=4&seed=5',
    '#v=2',
    `#v=1&seed=${'9'.repeat(100_000)}`,
  ];
  for (const hash of hostile) {
    const r = start(hash);
    assert.ok(r.kind === 'notice', hash.slice(0, 40));
    assert.ok(Object.values(NOTICE_OF).includes(r.text));
    assert.doesNotMatch(r.text, /script|onerror|img|9{5}/);
  }
});

void test('a lesson with no re-run reads no run: the authored traces play, with a notice', () => {
  assert.deepEqual(start('#v=1&seed=43', false), { kind: 'notice', text: NOTICE_OF['no-rerun'] });
  assert.deepEqual(start('#step-x', false), { kind: 'none' });
});

void test('only the toy lesson may re-run (batch 9 ruling 4)', () => {
  assert.deepEqual([...RERUN_LESSONS], ['toy']);
  assert.equal(mayRerun('toy'), true);
  assert.equal(mayRerun('b1'), false);
});

void test('the seed control and the mount load nothing, build no URL and have no HTML sink', () => {
  // The hook of compare mode has one `import()`. test/split.test.ts pins its literal path.
  const hook = '../src/player/compare.ts';
  for (const file of [
    '../src/player/seed.ts',
    '../src/player/mount.ts',
    '../src/player/rerun.ts',
    hook,
    '../../player/src/compare/mode.ts',
    '../src/player/no-rerun.ts',
  ]) {
    const source = read(file).replace(/^\s*\/\/.*$/gm, '');
    for (const banned of [
      /\bfetch\s*\(/,
      /\bnew\s+URL\s*\(/,
      ...(file === hook ? [] : [/\bimport\s*\(/]),
      /innerHTML|outerHTML|insertAdjacentHTML|document\.write/,
      /\beval\b|new\s+Function/,
      /location\.search|URLSearchParams/,
      /\.style\b/,
    ]) {
      assert.doesNotMatch(source, banned, file);
    }
  }
});
