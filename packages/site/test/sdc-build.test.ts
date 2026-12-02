// The writer and the reader agree (issue #117, P0-82): `sdc build` compiles the toy lesson, and
// the site loader reads the output. The committed fixture must hold the same data as the build, so the site
// build without target/sdc reads exactly what the compiler writes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLessons, lessonSegment } from '../src/lib/lessons.ts';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const fixtures = fileURLToPath(new URL('../fixtures/', import.meta.url));
const fixture = join(fixtures, 'lessons/toy/lesson.json');

void test('sdc build output loads through the site loader', () => {
  const out = mkdtempSync(join(tmpdir(), 'sdc-site-'));
  try {
    execFileSync(
      'cargo',
      ['run', '--quiet', '--locked', '-p', 'sdc', '--', 'build', '--root', repo, '--out', out],
      { cwd: repo, stdio: ['ignore', 'ignore', 'inherit'] },
    );
    const lessons = loadLessons(join(out, 'lessons'));
    const toy = lessons.find((l) => l.id === 'toy');
    assert.ok(toy, 'the toy lesson is published (not draft)');
    assert.equal(lessonSegment(toy), 'toy-request-response');
    for (const step of toy.steps) {
      const prose = toy.prose.steps[step.id];
      assert.ok(prose?.title, `${step.id} has a card title`);
      assert.ok(prose.body.length > 0, `${step.id} has a body`);
    }
    assert.ok(toy.outcomes.length > 0);
    for (const o of toy.outcomes)
      assert.ok(
        toy.steps.some((s) => s.id === o.step),
        o.id,
      );
    for (const file of Object.values(toy.traces)) {
      const built = readFileSync(join(out, file), 'utf8');
      assert.ok(built.startsWith('{"schema_version"'), file);
      // The player mount plays these traces when target/sdc is absent (src/player/data.ts).
      assert.deepEqual(
        JSON.parse(built),
        JSON.parse(readFileSync(join(fixtures, file), 'utf8')),
        `packages/site/fixtures/${file} differs from sdc build: refresh it (fixtures/lessons/README.md)`,
      );
    }
    // Compared as data: the formatter may wrap the committed copy differently.
    assert.deepEqual(
      JSON.parse(readFileSync(join(out, 'lessons/toy/lesson.json'), 'utf8')),
      JSON.parse(readFileSync(fixture, 'utf8')),
      'packages/site/fixtures/lessons/toy/lesson.json differs from sdc build: refresh it (fixtures/lessons/README.md)',
    );
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
