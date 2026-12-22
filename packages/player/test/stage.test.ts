// The stage tag, the replay and play keys (P1-142): the step label in the card, the polite
// announcement and the transcript (STG-1, STG-6, STG-13), and R and P (A11Y-20, A11Y-21).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWaapiDriver } from '../src/anim/waapi-driver.ts';
import { stepAnnouncement } from '../src/a11y/live.ts';
import { createTranscript } from '../src/a11y/transcript.ts';
import { cardContent } from '../src/card/content.ts';
import { renderStepCard } from '../src/card/step-card.ts';
import type { CardContent } from '../src/card/types.ts';
import type { Lesson, LessonJson } from '../src/generated/lesson-v1.ts';
import { Player } from '../src/player/player.ts';
import { PlayerSettings } from '../src/settings.ts';
import { actionForKey, KEY_LIST } from '../src/transport/keymap.ts';
import { mountTransport } from '../src/transport/transport.ts';
import { FakeTimeline, RecordingRenderer, example, flush, lesson } from './helpers.ts';
import { UiDocument, UiElement, html, htmlDoc, ui } from './ui-fake.ts';

/** The toy fixture lesson with a stage on each of its three steps. */
const staged = (): Lesson => {
  const l = JSON.parse(JSON.stringify(lesson('toy-lesson.json'))) as {
    steps: { id: string; stage?: string }[];
  };
  const stages = ['request', 'ledger-write', 'reply'];
  l.steps.forEach((s, i) => {
    s.stage = stages[i] ?? 'reply';
  });
  return l as unknown as Lesson;
};

const content: CardContent = {
  steps: {
    ask: { title: 'Ask', body: [], stage: 'Request' },
    answer: { title: 'Answer', body: [], stage: 'Ledger write' },
    received: { title: 'Done', body: [], stage: null },
  },
};

function card(stage: string | null | undefined): UiElement {
  const doc = new UiDocument();
  const root = doc.createElement('article');
  renderStepCard(
    htmlDoc(doc),
    html(root),
    {
      type: 'mechanism',
      prose: { title: 'T', body: [], ...(stage === undefined ? {} : { stage }) },
      number: 2,
      count: 5,
    },
    'ls-',
  );
  return root;
}

void test('the card label reads STEP n / N · STAGE, as text with a hidden accessible form', () => {
  const root = card('Ledger write');
  const line = root.find((e) => e.getAttribute('class') === 'ls-card-step');
  assert.ok(line);
  const [said, seen] = line.children;
  assert.equal(said?.textContent, 'Step 2 of 5, stage: Ledger write');
  assert.equal(seen?.getAttribute('aria-hidden'), 'true');
  assert.equal(seen.textContent, 'Step 2 / 5 · Ledger write');
  assert.equal(line.getAttribute('aria-label'), null, 'COM-13: no aria-label');
  // One label row: the step label at its start, the type label at its end (CARD-2).
  const row = root.children[0];
  assert.deepEqual(
    row?.children.map((e) => e.getAttribute('class')),
    ['ls-card-step', 'ls-card-label'],
  );
});

void test('a staged lesson shows STEP n / N alone on a step without a stage; none otherwise', () => {
  const alone = card(null).find((e) => e.getAttribute('class') === 'ls-card-step');
  assert.equal(alone?.children[0]?.textContent, 'Step 2 of 5');
  assert.equal(alone.children[1]?.textContent, 'Step 2 / 5');
  // STG-6: no stages in the lesson, no label, and the card is the card of today.
  const none = card(undefined);
  assert.equal(
    none.find((e) => e.getAttribute('class') === 'ls-card-step'),
    null,
  );
  assert.equal(none.children[0]?.children[0]?.getAttribute('class'), 'ls-card-label');
});

void test('cardContent adds the labels only when the lesson has stages', () => {
  const base = JSON.parse(
    JSON.stringify({ ...lesson('toy-lesson.json'), prose: { en: {} } }),
  ) as LessonJson;
  assert.equal('stage' in (cardContent(base).steps.ask ?? {}), false);
  const l = { ...base, steps: base.steps.map((s) => ({ ...s })) };
  l.steps[0] = { ...l.steps[0], stage: 'ledger-write' } as LessonJson['steps'][number];
  const c = cardContent(l, 'en', { 'ledger-write': 'Ledger write' });
  assert.equal(c.steps.ask?.stage, 'Ledger write');
  assert.equal(c.steps.answer?.stage, null);
  assert.equal(cardContent(l).steps.ask?.stage, 'ledger write', 'the slug as words, no table');
});

void test('the announcement and the transcript heading say the stage after the count', () => {
  const player = new Player();
  player.load({ trace: example('toy-request-response.json'), lesson: staged() });
  const timeline = player.timeline;
  assert.ok(timeline);
  const n = String(timeline.steps.length);
  assert.equal(
    stepAnnouncement(timeline, 1, content),
    `Step 2 of ${n}. Ledger write. Mechanism. Answer`,
  );
  assert.equal(stepAnnouncement(timeline, 2, content), `Step 3 of ${n}. Evidence. Done`);
  assert.equal(stepAnnouncement(timeline, 1, undefined), `Step 2 of ${n}. Mechanism.`);

  const doc = new UiDocument();
  const host = doc.createElement('sd-player');
  const t = createTranscript({
    document: htmlDoc(doc),
    host: html(host),
    player,
    content: () => content,
    shown: () => 0,
  });
  t.open(null);
  const headings: string[] = [];
  const walk = (e: UiElement): void => {
    if (e.tagName === 'H3') headings.push(e.textContent);
    e.children.forEach(walk);
  };
  walk(ui(t.element));
  assert.ok(
    headings.includes(`Step 2 of ${n}. Ledger write. Mechanism. Answer`),
    headings.join(' | '),
  );
  assert.ok(headings.includes(`Step 3 of ${n}. Evidence. Done`));
});

function setup(withStages: boolean) {
  const doc = new UiDocument();
  const host = doc.createElement('sd-player');
  const clock = new FakeTimeline();
  const player = new Player({
    renderer: new RecordingRenderer(clock),
    driver: createWaapiDriver({ clock: clock.clock }),
  });
  player.load({
    trace: example('toy-request-response.json'),
    lesson: withStages ? staged() : lesson('toy-lesson.json'),
  });
  const transport = mountTransport({
    document: htmlDoc(doc),
    host: html(host),
    player,
    settings: new PlayerSettings({ singleKeyShortcuts: true }),
  });
  return { doc, host, clock, player, transport, bar: ui(transport.element) };
}

const key = (target: UiElement, k: string, init: Record<string, unknown> = {}) =>
  target.fire('keydown', { key: k, ...init });

void test('R and P are in the key map and the key list, and never act with a chord', () => {
  assert.deepEqual(actionForKey({ key: 'r' }), { type: 'replay' });
  assert.deepEqual(actionForKey({ key: 'R' }), { type: 'replay' });
  assert.deepEqual(actionForKey({ key: 'p' }), { type: 'toggle' });
  assert.equal(actionForKey({ key: 'r', ctrlKey: true }), null, 'Control+R reloads');
  assert.equal(actionForKey({ key: 'p', metaKey: true }), null, 'Command+P prints');
  assert.deepEqual(
    KEY_LIST.filter((r) => r.key === 'R' || r.key === 'P').map((r) => [r.key, r.scope]),
    [
      ['R', 'Player focused'],
      ['P', 'Player focused'],
    ],
  );
});

void test('P plays and pauses as Space does; a held key does not repeat', () => {
  const s = setup(true);
  key(s.host, 'p');
  assert.equal(s.player.status, 'playing');
  key(s.host, 'p', { repeat: true });
  assert.equal(s.player.status, 'playing', 'a held P does not pause');
  key(s.host, 'P');
  assert.equal(s.player.status, 'paused');
});

void test('R replays the current step from its start and pauses after it', async () => {
  const s = setup(true);
  s.player.seek(2);
  assert.equal(key(s.host, 'r').defaultPrevented, true);
  assert.equal(s.player.position, 1, 'back to before step 2');
  s.clock.advance(120_000);
  await flush();
  assert.equal(s.player.position, 2, 'step 2 played again, and no further');
  assert.notEqual(s.player.status, 'playing');
  const before = s.player.position;
  key(s.host, 'R', { repeat: true });
  assert.equal(s.player.position, before, 'a held R does not repeat');
});

/** Let the step in progress finish, then settle the promise chain. */
async function settle(s: ReturnType<typeof setup>): Promise<void> {
  s.clock.advance(120_000);
  await flush();
}

void test('R while a step plays replays that step, the one the card shows', async () => {
  const s = setup(true);
  s.player.seek(1);
  void s.player.step();
  assert.equal(s.player.status, 'playing');
  assert.equal(s.player.shownStep, 1, 'the card shows step 2 while it plays');
  assert.equal(key(s.host, 'r').defaultPrevented, true);
  assert.equal(s.player.position, 1, 'still before step 2, not step 1');
  assert.equal(s.player.status, 'playing');
  await settle(s);
  assert.equal(s.player.position, 2, 'step 2 played again, and no further');
  assert.equal(s.player.status, 'paused');
});

void test('R twice in a row replays the same step both times', async () => {
  const s = setup(true);
  s.player.seek(1);
  void s.player.step();
  key(s.host, 'r');
  key(s.host, 'r');
  assert.equal(s.player.position, 1);
  assert.equal(s.player.shownStep, 1);
  await settle(s);
  assert.equal(s.player.position, 2, 'ends at the step it began on, not one earlier');
});

void test('P then R replays the step the card shows', async () => {
  const s = setup(true);
  s.player.seek(1);
  key(s.host, 'p');
  assert.equal(s.player.status, 'playing');
  s.clock.advance(1);
  key(s.host, 'p');
  assert.equal(s.player.status, 'paused');
  assert.equal(s.player.position, 1, 'paused in the middle of step 2');
  assert.equal(s.player.shownStep, 1);
  key(s.host, 'r');
  assert.equal(s.player.position, 1);
  await settle(s);
  assert.equal(s.player.position, 2);
  assert.equal(s.player.status, 'paused');
});

void test('R at a step boundary replays the last completed step, again and again', async () => {
  const s = setup(true);
  void s.player.step();
  await settle(s);
  assert.equal(s.player.position, 1);
  assert.equal(s.player.shownStep, 0);
  for (let i = 0; i < 2; i += 1) {
    key(s.host, 'r');
    assert.equal(s.player.position, 0, 'back to before step 1');
    await settle(s);
    assert.equal(s.player.position, 1, 'step 1 again, and no further');
  }
});

void test('R before the first step does nothing: it is not Next', () => {
  const s = setup(true);
  assert.equal(s.player.position, 0);
  assert.equal(key(s.host, 'r').defaultPrevented, false);
  assert.equal(s.player.position, 0);
  assert.equal(s.player.status, 'paused');
  s.bar.control('replay').fire('click');
  assert.equal(s.player.position, 0);
  assert.equal(s.player.status, 'paused');
});

void test('R and P act only with the player focused and not in a text field', () => {
  const s = setup(true);
  const outside = s.doc.createElement('div');
  key(outside, 'p');
  assert.equal(s.player.status, 'paused', 'the host listens on itself only');
  const input = s.doc.createElement('input');
  input.setAttribute('type', 'text');
  s.host.appendChild(input);
  assert.equal(key(input, 'p').defaultPrevented, false);
  assert.equal(key(input, 'r').defaultPrevented, false);
  assert.equal(s.player.status, 'paused');
});

void test('the Replay step button shows only in a lesson with stages', () => {
  const on = setup(true).bar.control('replay');
  assert.equal(on.getAttribute('hidden'), null);
  const off = setup(false).bar.control('replay');
  assert.notEqual(off.getAttribute('hidden'), null);
});
