// The message inspector on the page (P1-280): its fixture lesson agrees with its source, and a
// lesson without a marked step has none of its files. The panel in a browser is
// e2e/a11y/inspect.spec.ts, and its rows are packages/player/test/inspect/view.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIELDS } from '../../player/src/inspect/view.ts';
import en from '../src/i18n/en.json' with { type: 'json' };
import { loadLessons } from '../src/lib/lessons.ts';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const fixture = join(repo, 'packages/site/fixtures/inspect');
const read = (path: string): string => readFileSync(join(repo, path), 'utf8');

void test('the committed fixture holds what sdc build writes from its source', () => {
  const out = mkdtempSync(join(tmpdir(), 'sdc-inspect-'));
  try {
    const args = ['--quiet', '--locked', '-p', 'sdc', '--', 'build'];
    execFileSync('cargo', ['run', ...args, '--root', join(fixture, 'src'), '--out', out], {
      cwd: repo,
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    for (const file of [
      'lessons/insp/lesson.json',
      'traces/insp/happy-path.json',
      'traces/insp/naive-reply-lost.json',
      'traces/insp/fixed-reply-lost.json',
    ]) {
      assert.deepEqual(
        JSON.parse(readFileSync(join(out, file), 'utf8')),
        JSON.parse(readFileSync(join(fixture, file), 'utf8')),
        `${file} differs from sdc build: refresh it (fixtures/inspect/README.md)`,
      );
    }
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

void test('the fixture has marked steps and unmarked steps', () => {
  const [lesson] = loadLessons(join(fixture, 'lessons'));
  const marked = lesson?.steps.filter((s) => s.inspect === true).map((s) => s.id);
  assert.deepEqual(marked, ['first-attempt', 'retry-sent', 'key-found', 'replayed-reply']);
});

void test('each field has its name in the string table, and the table says "Reply"', () => {
  const texts: Readonly<Record<string, string>> = en;
  for (const id of FIELDS) assert.ok(texts[`inspect.field.${id}`], id);
  for (const [key, text] of Object.entries(texts))
    if (key.startsWith('inspect.')) assert.doesNotMatch(text, /response/i, key);
});

void test('the panel has no HTML sink, and the page passes its texts as data', () => {
  for (const file of [
    'packages/player/src/inspect/content.ts',
    'packages/player/src/inspect/panel.ts',
    'packages/player/src/inspect/view.ts',
    'packages/site/src/player/inspect.ts',
    'packages/site/src/player/inspect-panel.ts',
  ])
    assert.doesNotMatch(read(file), /innerHTML|outerHTML|insertAdjacentHTML|setHTML|write\(/, file);
  assert.doesNotMatch(read('packages/site/src/components/Inspect.astro'), /set:html|<script/);
});
