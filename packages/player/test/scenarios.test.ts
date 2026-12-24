// Part scenarios (#146, P0-30 follow-up): each lesson step plays the trace of its part's scenario.
// The fixtures are the compiled toy lesson and its three traces from the site build
// (packages/site/fixtures, kept equal to `sdc build` by the site's sdc-build test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mountLive } from '../src/a11y/live.ts';
import { createWaapiDriver } from '../src/anim/waapi-driver.ts';
import { Player } from '../src/player/player.ts';
import { designName, sideName, stepScenarios } from '../src/scheduler/scenarios.ts';
import type { Lesson, Trace } from '../src/types/index.ts';
import { FakeTimeline, RecordingRenderer, clone, flush } from './helpers.ts';
import { UiDocument, html, htmlDoc, ui } from './ui-fake.ts';

const site = new URL('../../site/fixtures/', import.meta.url);
const read = (path: string): unknown => JSON.parse(readFileSync(new URL(path, site), 'utf8'));
const toy = (): Lesson => read('lessons/toy/lesson.json') as Lesson;
const trace = (id: string): Trace => read(`traces/toy/${id}.json`) as Trace;
const NAIVE = 'naive-reply-lost';
const FIXED = 'fixed-reply-lost';
const HAPPY = 'happy-path';

/** The toy lesson on its fix trace, with the naive trace for the parts that name it. */
function setup(motion: 'full' | 'reduce' = 'full') {
  const clock = new FakeTimeline();
  const player = new Player({
    renderer: new RecordingRenderer(clock),
    driver: createWaapiDriver({ clock: clock.clock }),
    motion,
  });
  const fixed = trace(FIXED);
  player.load({ lesson: toy(), trace: fixed, scenarios: [trace(NAIVE), fixed] });
  const log: string[] = [];
  player.on('design', (d) => log.push(`design ${d.scenario} ${String(d.position)}`));
  player.on('seek', (d) => log.push(`seek ${String(d.position)}`));
  player.on('step-start', (d) => log.push(`step-start ${String(d.index)}`));
  return { clock, player, log };
}

/** Journal legs in the scene's ledger: each charge posts two. */
function charges(player: Player): number {
  const legs = [...(player.scene?.journal.values() ?? [])].reduce((n, l) => n + l.length, 0);
  return legs / 2;
}

const invariant = (player: Player): string | undefined =>
  player.scene?.invariants.get('charged-once')?.status;

void test('a step plays the scenario the build resolved for it (#146, #154, #161, #166)', () => {
  const lesson = toy();
  assert.deepEqual(
    lesson.steps.map((s) => s.part),
    [
      'stakes',
      'naive',
      'break',
      'fix',
      'alternatives',
      'trade-offs',
      'when-not',
      'compliance',
      'decide',
    ],
  );
  // The build wrote each step's scenario: naive and break play the naive run, the stakes step and
  // every other part the fix scenario. The player applies no fallback of its own.
  assert.deepEqual(stepScenarios(lesson), [
    FIXED,
    NAIVE,
    NAIVE,
    FIXED,
    FIXED,
    FIXED,
    FIXED,
    FIXED,
    FIXED,
  ]);
  assert.deepEqual(stepScenarios(undefined), []);
  // A part that names a scenario of its own (stakes on the happy path): the field says so.
  const named = clone(lesson) as unknown as { steps: { scenario: string }[] };
  assert.ok(named.steps[0]);
  named.steps[0].scenario = HAPPY;
  assert.deepEqual(stepScenarios(named as unknown as Lesson).slice(0, 3), [HAPPY, NAIVE, NAIVE]);
  // The player never guesses: a step with no scenario (a hand-made lesson, or one built before
  // the field) gives null, and the host's default trace plays.
  const bare = clone(lesson) as unknown as { steps: Record<string, unknown>[] };
  for (const step of bare.steps) delete step['scenario'];
  assert.ok(stepScenarios(bare as unknown as Lesson).every((id) => id === null));
  assert.equal(designName(lesson, NAIVE), 'the naive design');
  assert.equal(designName(lesson, FIXED), 'the fixed design');
  assert.equal(designName(lesson, HAPPY), 'the naive design');
  assert.equal(designName(undefined, FIXED), 'the naive design');
  // A part that plays an alternative's run names that alternative, never the naive design.
  const alt = clone(lesson) as unknown as {
    parts: { alternatives?: { designs: { id: string; scenario: string }[] } };
  };
  alt.parts.alternatives = { designs: [{ id: 'unique-reference', scenario: 'unique-ref-run' }] };
  assert.equal(
    designName(alt as unknown as Lesson, 'unique-ref-run'),
    'the unique reference design',
  );
  assert.equal(designName(alt as unknown as Lesson, NAIVE), 'the naive design');
});

void test('a lesson can name a design (P1-105)', () => {
  const lesson = {
    ...played(
      [
        ['break', 'json-rename'],
        ['fix', 'avro-checked'],
        ['alternatives', 'protobuf-reused'],
        ['when-not', 'json-long-id'],
      ],
      [['json-with-a-schema', 'json-checked']],
    ),
    design_names: {
      en: {
        'json-checked': 'JSON with a schema',
        'protobuf-reused': 'Protobuf',
        'json-long-id': 'the naive design',
      },
    },
  } as unknown as Lesson;
  // Without a name: "the json with a schema design", and "the fixed design" for the two others.
  assert.equal(designName(lesson, 'json-checked'), 'JSON with a schema');
  assert.equal(sideName(lesson, 'json-checked'), 'JSON with a schema');
  assert.equal(designName(lesson, 'protobuf-reused'), 'Protobuf');
  assert.equal(designName(lesson, 'json-long-id'), 'the naive design');
  assert.equal(sideName(lesson, 'json-long-id'), 'Naive design');
  // A scenario with no name keeps the rule of its place.
  assert.equal(designName(lesson, 'avro-checked'), 'the fixed design');
  assert.equal(sideName(lesson, 'avro-checked'), 'Fixed design');
  assert.equal(sideName(lesson, 'json-rename'), 'Naive design');
});

/** A lesson as `designName` reads it: the run each part plays, in part order, and part 5's list. */
function played(
  parts: readonly (readonly [part: string, scenario: string])[],
  designs: readonly (readonly [id: string, scenario: string])[],
): Lesson {
  const fix = parts.find(([part]) => part === 'fix')?.[1];
  return {
    steps: parts.map(([part, scenario], i) => ({ id: `s${String(i)}`, part, scenario })),
    parts: {
      ...(fix === undefined ? {} : { fix: { scenario: fix } }),
      alternatives: { designs: designs.map(([id, scenario]) => ({ id, scenario })) },
    },
  } as unknown as Lesson;
}

void test('a run is named by where it first plays: before the fix, in the list, or after the fix', () => {
  // B2: the refusal run is a second run of the fix; "reconcile later" keeps the naive design.
  const b2 = played(
    [
      ['stakes', 'single-entry-happy'],
      ['naive', 'single-entry-happy'],
      ['break', 'single-entry-crash'],
      ['fix', 'double-entry-crash'],
      ['alternatives', 'one-transaction-crash'],
      ['trade-offs', 'double-entry-fee-leg-missing'],
      ['when-not', 'double-entry-crash'],
    ],
    [
      ['one-transaction', 'one-transaction-crash'],
      ['reconcile-later', 'single-entry-crash'],
    ],
  );
  assert.equal(designName(b2, 'single-entry-happy'), 'the naive design');
  assert.equal(designName(b2, 'single-entry-crash'), 'the naive design');
  assert.equal(designName(b2, 'double-entry-crash'), 'the fixed design');
  assert.equal(designName(b2, 'one-transaction-crash'), 'the one transaction design');
  assert.equal(designName(b2, 'double-entry-fee-leg-missing'), 'the fixed design');
  // E2: the app's own burst plays in the compliance part. No step plays the alternatives' runs.
  const e2 = played(
    [
      ['naive', 'shared-limit-quiet'],
      ['break', 'shared-limit-burst'],
      ['fix', 'token-bucket-burst'],
      ['alternatives', 'token-bucket-burst'],
      ['compliance', 'token-bucket-app-burst'],
    ],
    [
      ['sliding-window', 'sliding-window-burst'],
      ['fixed-quota', 'fixed-quota-burst'],
    ],
  );
  assert.equal(designName(e2, 'shared-limit-quiet'), 'the naive design');
  assert.equal(designName(e2, 'token-bucket-app-burst'), 'the fixed design');
  assert.equal(designName(e2, 'sliding-window-burst'), 'the sliding window design');
  // D1: two more runs of the fix, and an alternative that part 5 plays.
  const d1 = played(
    [
      ['naive', 'dual-write-good'],
      ['break', 'dual-write-crash'],
      ['fix', 'outbox-crash'],
      ['alternatives', 'publish-first-crash'],
      ['trade-offs', 'outbox-relay-crash'],
      ['compliance', 'outbox-publish-lost'],
    ],
    [['publish-first', 'publish-first-crash']],
  );
  assert.equal(designName(d1, 'publish-first-crash'), 'the publish first design');
  assert.equal(designName(d1, 'outbox-relay-crash'), 'the fixed design');
  assert.equal(designName(d1, 'outbox-publish-lost'), 'the fixed design');
  // A concept lesson has no fix (A1): its break plays an alternative, which keeps its name.
  const a1 = played(
    [
      ['stakes', 'happy-path'],
      ['break', 'flat'],
      ['trade-offs', 'nested'],
    ],
    [
      ['nested-timeouts', 'nested'],
      ['flat-timeouts', 'flat'],
    ],
  );
  assert.equal(designName(a1, 'flat'), 'the flat timeouts design');
  assert.equal(designName(a1, 'nested'), 'the nested timeouts design');
  assert.equal(designName(a1, 'happy-path'), 'the naive design');
});

void test('a stakes step that names its own scenario plays that trace, then the fix and the break', () => {
  const lesson = clone(toy()) as unknown as { steps: { scenario: string }[] };
  assert.ok(lesson.steps[0]);
  lesson.steps[0].scenario = HAPPY;
  const clock = new FakeTimeline();
  const player = new Player({
    renderer: new RecordingRenderer(clock),
    driver: createWaapiDriver({ clock: clock.clock }),
    motion: 'full',
  });
  const fixed = trace(FIXED);
  player.load({
    lesson: lesson as unknown as Lesson,
    trace: fixed,
    scenarios: [trace(HAPPY), trace(NAIVE), fixed],
  });
  assert.equal(player.scenario, HAPPY); // the stakes step
  assert.equal(player.timelineAt(0)?.checked.trace.scenario, HAPPY);
  player.seek(2);
  assert.equal(player.scenario, NAIVE);
  player.seek(4);
  assert.equal(player.scenario, FIXED);
  // The happy run has one charge and no replay: the stakes step shows no second charge.
  player.seek(0);
  assert.equal(charges(player), 0);
});

void test('the break step shows the second charge; the fix step shows one charge', () => {
  const { player } = setup();
  assert.equal(player.scenario, FIXED); // the stakes step
  player.seek(3); // after the break step (reply-lost)
  assert.equal(player.scenario, NAIVE);
  assert.equal(charges(player), 2);
  assert.equal(invariant(player), 'violated');
  player.seek(4); // after the fix step (key-found)
  assert.equal(player.scenario, FIXED);
  assert.equal(charges(player), 1);
  assert.equal(invariant(player), 'holds');
  assert.equal(player.timelineAt(2)?.checked.trace.scenario, NAIVE);
  assert.equal(player.timelineAt(3)?.checked.trace.scenario, FIXED);
  // On each timeline only the steps of its own parts hold events. The naive run opens at the naive
  // step and the break step holds it from the first charge to its end. The fixed run opens at the
  // stakes step, which holds it up to the fix step's marker `charged`. The fix step then holds the retry and the key replay up to the `done` of the compare step.
  const naive = player.timelineAt(2);
  const fixed = player.timelineAt(3);
  assert.ok(naive && fixed);
  assert.deepEqual(
    naive.steps.map((st) => st.end - st.first),
    [0, 4, 14, 0, 0, 0, 0, 0, 0],
  );
  assert.deepEqual(
    fixed.steps.map((st) => st.end - st.first),
    [5, 0, 0, 11, 1, 0, 0, 0, 0],
  );
});

void test('crossing a part boundary sends design once, before the seek or the step', async () => {
  const { clock, player, log } = setup();
  player.seek(2);
  player.seek(3);
  assert.deepEqual(log, [`design ${NAIVE} 2`, 'seek 2', 'seek 3']);
  log.length = 0;
  // Next from the break step: the fix step starts on the fixed design's frame.
  void player.step();
  assert.deepEqual(log, [`design ${FIXED} 3`, 'step-start 3']);
  assert.equal(player.scene, player.timeline?.frames[3]);
  clock.advance(60_000);
  await flush();
  assert.equal(player.position, 4);
  assert.equal(charges(player), 1);
  log.length = 0;
  // Back: one design change, then the seek.
  player.seek(3);
  assert.deepEqual(log, [`design ${NAIVE} 3`, 'seek 3']);
  log.length = 0;
  // A scrub across both boundaries: one design per change, none when nothing changes.
  player.seek(9);
  player.seek(5);
  player.seek(2);
  player.seek(1);
  assert.deepEqual(log, [
    `design ${FIXED} 9`,
    'seek 9',
    'seek 5',
    `design ${NAIVE} 2`,
    'seek 2',
    `design ${FIXED} 1`,
    'seek 1',
  ]);
});

void test('continuous play crosses the boundary once and ends on the fixed design', async () => {
  const { clock, player, log } = setup();
  const done = player.play();
  for (let i = 0; i < 20; i++) {
    clock.advance(60_000);
    await flush();
  }
  await done;
  assert.equal(player.status, 'finished');
  assert.equal(player.position, player.stepCount);
  assert.deepEqual(
    log.filter((l) => l.startsWith('design')),
    [`design ${NAIVE} 1`, `design ${FIXED} 3`],
  );
  assert.equal(charges(player), 1);
});

void test('reduced motion keeps the position and its scenario', () => {
  const { player } = setup();
  player.seek(3);
  player.setMotion('reduce');
  assert.equal(player.position, 3);
  assert.equal(player.scenario, NAIVE);
  assert.equal(charges(player), 2);
});

void test('without the naive trace every step plays the default trace (the home hero)', () => {
  const player = new Player();
  const log: string[] = [];
  player.on('design', () => log.push('design'));
  player.load({ lesson: toy(), trace: trace(FIXED) });
  for (let p = 0; p <= player.stepCount; p++) player.seek(p);
  assert.deepEqual(log, []);
  assert.equal(player.scenario, FIXED);
});

void test('a bad scenario trace fails the load and keeps the old state', () => {
  const { player } = setup();
  player.seek(3);
  const bad = { ...clone(trace(NAIVE)), events: [{ seq: 0 }] } as unknown as Trace;
  assert.throws(() => {
    player.load({ lesson: toy(), trace: trace(FIXED), scenarios: [bad] });
  });
  assert.equal(player.position, 3);
  assert.equal(player.scenario, NAIVE);
});

void test('the live region says the change of design once, with the step', () => {
  const doc = new UiDocument();
  const host = doc.createElement('sd-player');
  const player = new Player();
  const live = mountLive({
    document: htmlDoc(doc),
    host: html(host),
    player,
    content: () => undefined,
  });
  const fixed = trace(FIXED);
  player.load({ lesson: toy(), trace: fixed, scenarios: [trace(NAIVE)] });
  const polite = ui(live.polite);
  const said = (): string => polite.textContent.replaceAll(String.fromCharCode(0xa0), '');
  player.seek(2);
  assert.equal(said(), 'Now showing the naive design. Step 2 of 9. Situation.');
  player.seek(3);
  assert.equal(said(), 'Step 3 of 9. Failure.');
  player.seek(4);
  assert.equal(said(), 'Now showing the fixed design. Step 4 of 9. Mechanism.');
  player.seek(5);
  assert.equal(said(), 'Step 5 of 9. Decision.');
  // The stakes step plays the fix scenario too: no change of design back to it.
  player.seek(1);
  assert.equal(said(), 'Step 1 of 9. Situation.');
});

void test('going back before a violation of another design re-arms it (review repro)', () => {
  const doc = new UiDocument();
  const host = doc.createElement('sd-player');
  const player = new Player();
  const live = mountLive({
    document: htmlDoc(doc),
    host: html(host),
    player,
    content: () => undefined,
  });
  player.load({ lesson: toy(), trace: trace(FIXED), scenarios: [trace(NAIVE)] });
  const assertive = ui(live.assertive);
  const said: string[] = [];
  let last = '';
  const seen = (): void => {
    if (assertive.textContent !== last && assertive.textContent !== '')
      said.push(assertive.textContent);
    last = assertive.textContent;
  };
  player.seek(3); // after the break step, on the naive design: the violation is announced
  seen();
  assert.equal(said.length, 1);
  assert.match(said[0] ?? '', /^[^:]+: violated\. /);
  player.seek(3); // the same place again: nothing new
  seen();
  assert.equal(said.length, 1);
  player.seek(0); // back before it, onto the stakes step of the fixed design
  seen();
  player.seek(3); // forward again: announced once more
  seen();
  assert.equal(said.length, 2);
});
