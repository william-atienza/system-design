// The shell-side adapter from compiled lesson.json to the card content (P0-82, ruling on #103).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cardContent } from '../../src/card/content.ts';
import type { LessonJson } from '../../src/generated/lesson-v1.ts';
import type { CardContent, StepProse } from '../../src/card/types.ts';

/** One step's prose, which must be there. */
function step(content: CardContent, id: string): StepProse {
  const found: StepProse | undefined = content.steps[id];
  assert.ok(found, id);
  return found;
}

// The compiled toy lesson, as `sdc build` writes it (kept equal by the site's sdc-build test).
const toy = JSON.parse(
  readFileSync(new URL('../../../site/fixtures/lessons/toy/lesson.json', import.meta.url), 'utf8'),
) as LessonJson;

void test('titles, bodies and outcomes come from the compiled lesson', () => {
  const content = cardContent(toy);
  assert.equal(step(content, 'reply-lost').title, 'The reply is lost');
  const en: LessonJson['prose'][string] | undefined = toy.prose.en;
  assert.deepEqual(step(content, 'reply-lost').body, en?.['reply-lost']);
  assert.deepEqual(
    content.outcomes?.map((o) => [o.id, o.step]),
    [
      ['name-the-risk', 'reply-lost'],
      ['use-a-key', 'key-found'],
      ['choose-scope', 'decide'],
    ],
  );
  assert.match((content.outcomes ?? []).map((o) => o.text).join(' '), /charge a customer twice/);
});

void test('a 1.0 lesson shows "Step n" titles and no checklist', () => {
  const old: { -readonly [K in keyof LessonJson]: LessonJson[K] } = {
    ...toy,
    schema_version: '1.0',
  };
  delete old.titles;
  delete old.outcome_texts;
  delete old.outcomes;
  const content = cardContent(old);
  assert.equal(step(content, 'stakes').title, 'Step 1');
  assert.equal(step(content, 'decide').title, `Step ${String(toy.steps.length)}`);
  assert.ok(step(content, 'stakes').body.length > 0);
  assert.deepEqual(content.outcomes, []);
});

void test('another language falls back to "Step n" and leaves untranslated outcomes out', () => {
  const content = cardContent(toy, 'fr');
  assert.equal(step(content, 'stakes').title, 'Step 1');
  assert.deepEqual(step(content, 'stakes').body, []);
  assert.deepEqual(content.outcomes, []);
});
