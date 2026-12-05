// The re-run of a lesson page (P1-23, batch 10 rulings 3 and 4): a seed change re-runs every
// scenario the steps use, a fault change one scenario, a failure replaces nothing, `loadTrace`
// keeps the extra scenarios, and a step whose marker is missing shows the fixed sentence.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createWaapiDriver } from '../../src/anim/waapi-driver.ts';
import { tickedOutcomes } from '../../src/card/checklist.ts';
import { cardContent } from '../../src/card/content.ts';
import { MISSING_STEP_SENTENCE } from '../../src/card/missing.ts';
import { mountCardPanel } from '../../src/card/panel.ts';
import { PlayerError } from '../../src/errors.ts';
import { Player } from '../../src/player/player.ts';
import type { Timeline } from '../../src/scheduler/timeline.ts';
import type { CompiledLesson, Trace } from '../../src/types/index.ts';
import {
  fitProblem,
  requestOf,
  rerunLesson,
  usedScenarios,
  WasmUnavailable,
  type RunRequest,
} from '../../src/core.ts';
import { FakeTimeline, RecordingRenderer, clone } from '../helpers.ts';
import { UiDocument, html, htmlDoc, ui } from '../ui-fake.ts';

const site = new URL('../../../site/fixtures/', import.meta.url);
const lesson = JSON.parse(
  readFileSync(new URL('lessons/toy/lesson.json', site), 'utf8'),
) as CompiledLesson;
const trace = (id: string): Trace =>
  JSON.parse(readFileSync(new URL(`traces/toy/${id}.json`, site), 'utf8')) as Trace;
const DEFAULT = 'fixed-reply-lost';
const played = { trace: trace(DEFAULT), scenarios: [trace('naive-reply-lost')] };

/** A fake module: one trace per scenario, stamped with the seed it ran at. */
function fake(calls: RunRequest[]) {
  return (request: RunRequest) => {
    calls.push(request);
    const t = { ...clone(trace(request.scenario)), seed: String(request.seed) } as Trace;
    return Promise.resolve({ trace: t, text: `run:${request.scenario}:${String(request.seed)}` });
  };
}

void test('the steps of the toy lesson use two scenarios, the default first', () => {
  assert.deepEqual(usedScenarios(lesson, DEFAULT), [DEFAULT, 'naive-reply-lost']);
});

void test('a seed change re-runs every scenario the steps use, at that seed', async () => {
  const calls: RunRequest[] = [];
  const result = await rerunLesson({
    run: fake(calls),
    lesson,
    scenario: DEFAULT,
    state: { seed: '43' },
    played,
  });
  assert.deepEqual(
    calls.map((c) => [c.scenario, c.seed]),
    [
      [DEFAULT, '43'],
      ['naive-reply-lost', '43'],
    ],
  );
  assert.ok(result.source === 'wasm');
  assert.equal(result.text, `run:${DEFAULT}:43`);
  assert.equal(result.trace.scenario, DEFAULT);
  assert.deepEqual(
    result.scenarios.map((t) => [t.scenario, t.seed]),
    [['naive-reply-lost', '43']],
  );
  // The authored faults still ride on each scenario's request.
  assert.deepEqual(
    calls[0]?.faults?.map((f) => f.id),
    ['lose-reply'],
  );
});

void test('a fault change belongs to the scenario the fragment names', async () => {
  const calls: RunRequest[] = [];
  await rerunLesson({
    run: fake(calls),
    lesson,
    scenario: DEFAULT,
    state: { seed: '7', scenario: 'naive-reply-lost', faults: [] },
    played,
  });
  const byScenario = new Map(calls.map((c) => [c.scenario, c]));
  assert.equal(byScenario.get('naive-reply-lost')?.faults, undefined);
  assert.deepEqual(
    byScenario.get(DEFAULT)?.faults?.map((f) => f.id),
    ['lose-reply'],
  );
  assert.equal(byScenario.get(DEFAULT)?.seed, '7', 'the seed stays one for the page');
});

void test('without a seed each scenario keeps its authored seed', async () => {
  const calls: RunRequest[] = [];
  await rerunLesson({ run: fake(calls), lesson, scenario: DEFAULT, state: {}, played });
  assert.deepEqual(
    calls.map((c) => c.seed),
    ['42', '42'],
  );
});

void test('one failed run replaces nothing: the build-time traces play, every part kept', async () => {
  let n = 0;
  const result = await rerunLesson({
    run: (r) => {
      n += 1;
      if (n === 2) return Promise.reject(new WasmUnavailable('fetch-failed', 'x'));
      return fake([])(r);
    },
    lesson,
    scenario: DEFAULT,
    state: { seed: '43' },
    played,
  });
  assert.ok(result.source === 'default');
  assert.equal(result.reason, 'fetch-failed');
  assert.equal(result.trace, played.trace);
  assert.equal(result.scenarios, played.scenarios);
  await assert.rejects(
    rerunLesson({
      run: () => Promise.reject(new TypeError('a bug')),
      lesson,
      scenario: DEFAULT,
      state: {},
      played,
    }),
    TypeError,
  );
});

void test('requestOf: an unknown scenario is the caller bug, faults are filtered by id', () => {
  assert.throws(() => requestOf(lesson, 'nope'), PlayerError);
  assert.equal(requestOf(lesson, DEFAULT, undefined, []).faults, undefined);
  assert.equal(requestOf(lesson, DEFAULT, '5').seed, '5');
  assert.equal(requestOf(lesson, 'happy-path').faults, undefined);
});

void test('a fragment is checked against the lesson: unknown scenario and unknown fault', () => {
  assert.equal(fitProblem(lesson, DEFAULT, { seed: '1' }), undefined);
  assert.equal(
    fitProblem(lesson, DEFAULT, { scenario: 'naive-reply-lost', faults: ['lose-reply'] }),
    undefined,
  );
  assert.equal(fitProblem(lesson, DEFAULT, { scenario: 'nope' }), 'unknown-scenario');
  // happy-path exists in the lesson but no step plays it.
  assert.equal(fitProblem(lesson, DEFAULT, { scenario: 'happy-path' }), 'unknown-scenario');
  assert.equal(fitProblem(lesson, DEFAULT, { scenario: DEFAULT, faults: ['sleep'] }), 'fault');
  assert.equal(
    fitProblem(lesson, DEFAULT, { scenario: 'naive-reply-lost', faults: ['lose-reply', 'sleep'] }),
    'fault',
  );
});

void test('loadTrace keeps the scenarios the steps use (#167, #173)', () => {
  const player = new Player();
  player.load({ lesson, trace: played.trace, scenarios: played.scenarios });
  const before = lesson.steps.map((_, i) => player.timelineAt(i)?.checked.trace.scenario);
  assert.ok(new Set(before).size > 1);
  player.loadTrace({ ...clone(played.trace), seed: '99' } as Trace);
  assert.deepEqual(
    lesson.steps.map((_, i) => player.timelineAt(i)?.checked.trace.scenario),
    before,
  );
  assert.equal(player.timeline?.checked.trace.seed, '99');
});

/** The naive trace as a re-run with the fault off could give it: no `charged` marker. */
function withoutMarker(marker: string): Trace {
  const t = clone(trace('naive-reply-lost'));
  return {
    ...t,
    events: t.events.map((e) => {
      if (e.marker !== marker) return e;
      const copy = clone(e) as unknown as Record<string, unknown>;
      delete copy['marker'];
      return copy as unknown as typeof e;
    }),
  };
}

void test('a step whose marker is missing shows the fixed sentence and the scene holds', () => {
  const doc = new UiDocument();
  const host = doc.createElement('sd-player');
  const clock = new FakeTimeline();
  const player = new Player({
    renderer: new RecordingRenderer(clock),
    driver: createWaapiDriver({ clock: clock.clock }),
  });
  const content = cardContent(lesson);
  const panel = mountCardPanel({ document: htmlDoc(doc), host: html(host), player, content });
  player.load({ lesson, trace: played.trace, scenarios: [withoutMarker('charged')] });
  const missing = lesson.steps.findIndex((s) => s.marker === 'charged');
  const authored = content.steps[lesson.steps[missing]?.id ?? '']?.title ?? '';
  assert.ok(authored !== '');
  const el = ui(panel.element);
  const card = () => el.find((e) => e.tagName === 'ARTICLE');
  player.seek(missing + 1);
  const timeline = player.timeline;
  assert.ok(timeline);
  assert.deepEqual(timeline.unbound, [lesson.steps[missing]?.id]);
  // Not rebound: the step holds no events, and its frame applies nothing new.
  const step = timeline.steps[missing];
  assert.equal(step?.first, step?.end);
  assert.equal(timeline.frames[missing + 1]?.applied, timeline.frames[missing]?.applied);
  assert.equal(MISSING_STEP_SENTENCE, 'This did not happen in this run.');
  assert.match(card()?.textContent ?? '', /This did not happen in this run\./);
  assert.doesNotMatch(card()?.textContent ?? '', new RegExp(authored));
  // It teaches nothing in this run: its outcomes stay unticked.
  const outcome = (content.outcomes ?? []).find((o) => o.step === lesson.steps[missing]?.id);
  assert.ok(outcome);
  assert.equal(
    tickedOutcomes(content.outcomes ?? [], timeline, missing + 1, (i) => player.timelineAt(i)).has(
      outcome.id,
    ),
    false,
  );
  // From the fixed design's timeline, which does not list the step, it is the same.
  player.seek(lesson.steps.length);
  const fixed = player.timeline as Timeline | null;
  assert.deepEqual(fixed?.unbound, []);
  assert.equal(
    tickedOutcomes(content.outcomes ?? [], player.timeline, lesson.steps.length, (i) =>
      player.timelineAt(i),
    ).has(outcome.id),
    false,
  );
  // The step before still shows its own prose.
  player.seek(missing);
  assert.doesNotMatch(card()?.textContent ?? '', /did not happen/);
  // And with the marker present the authored card is back.
  player.load({ lesson, trace: played.trace, scenarios: played.scenarios });
  player.seek(missing + 1);
  assert.match(card()?.textContent ?? '', new RegExp(authored));
});
