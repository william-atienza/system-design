// Run values (P0-82, #173): the cards quote the literal of the default seed, and on a re-run the
// player shows the run's value in the card, the state diff, the transcript and the live text, as
// text only. B1 has no WASM re-run (only the toy lesson is in RERUN_LESSONS), so the seed-7 case
// is driven with fixture traces: `keyed-reply-lost.seed-7.json` is what `sdc build` writes for
// the scenario at seed 7, and `b1-lesson.json` is the compiled lesson (`crates/sdc/tests/
// run_values.rs` fails when either drifts from the build). The seed-42 trace is B1's own golden.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cardContent } from '../src/card/content.ts';
import { ELEMENT_NAME, defineSdPlayer, type SdPlayerElement } from '../src/element.ts';
import type { LessonJson } from '../src/generated/lesson-v1.ts';
import { Player } from '../src/player/player.ts';
import {
  NO_RUN_VALUES,
  runValueTable,
  swapRunValues,
  swapText,
  type RunValueTable,
} from '../src/run-values.ts';
import type { Lesson, Trace } from '../src/types/index.ts';
import { clone } from './helpers.ts';
import { UiDocument, UiElement } from './ui-fake.ts';

const read = (path: string): unknown =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const compiled = read('./fixtures/run-values/b1-lesson.json') as LessonJson;
/** B1's golden for the keyed scenario: the default seed, 42. */
const seed42 = read(
  '../../../lessons/b1-idempotency-keys/golden/keyed-reply-lost.snap.json',
) as Trace;
const seed7 = read('./fixtures/run-values/keyed-reply-lost.seed-7.json') as Trace;
const DEFAULT = 'k-1578';
const RUN = 'k-b358';

const asLesson = (l: LessonJson): Lesson => l;
const table = (traces: readonly Trace[]): RunValueTable =>
  runValueTable(compiled.run_values, traces);

/** Every string of a value, joined: the text a card, outcome or title carries. */
function texts(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(texts).join('\n');
  if (typeof value === 'object' && value !== null)
    return Object.values(value).map(texts).join('\n');
  return '';
}

void test('the fixtures are what the test says they are', () => {
  assert.equal(seed42.seed, '42');
  assert.equal(seed7.seed, '7');
  assert.deepEqual(compiled.run_values, [
    {
      name: 'idempotency-key',
      literal: DEFAULT,
      scenario: 'keyed-reply-lost',
      marker: 'start',
      field: 'key',
    },
    // Money run values (#267) are for the app view: no card cites them.
    ...['charged', 'charged-again'].map((marker, i) => ({
      name: `${i === 0 ? 'first' : 'second'}-debit`,
      money: { minor: '12000', currency: 'EUR' },
      scenario: 'naive-reply-lost',
      marker,
      field: 'amount',
    })),
  ]);
  assert.match(texts(compiled.prose), /k-1578/);
});

void test('the table holds only what differs from the literal', () => {
  assert.equal(table([seed42]), NO_RUN_VALUES, 'at the default seed nothing changes');
  assert.deepEqual([...table([seed7])], [[DEFAULT, RUN]]);
  assert.equal(runValueTable(undefined, [seed7]), NO_RUN_VALUES);
  assert.equal(runValueTable([], [seed7]), NO_RUN_VALUES);
});

void test('a value the traces do not carry leaves the literal', () => {
  const [v] = compiled.run_values ?? [];
  assert.ok(v);
  assert.equal(table([]).size, 0, 'no trace of the scenario');
  assert.equal(runValueTable([{ ...v, marker: 'no-such-marker' }], [seed7]).size, 0);
  assert.equal(runValueTable([{ ...v, field: 'amount' }], [seed7]).size, 0, 'not a text field');
  assert.equal(runValueTable([{ ...v, field: 'nothing' }], [seed7]).size, 0);
  assert.equal(runValueTable([{ ...v, field: 'constructor' }], [seed7]).size, 0, 'inherited');
  for (const bad of ['k b358', 'k-b358\u202e', 'k-b\u0000358', 'k.b358', 'é-b358']) {
    const odd = clone(seed7);
    const event = odd.events.find((e) => 'marker' in e && e.marker === v.marker);
    assert.ok(event !== undefined && 'payload' in event);
    (event.payload as Record<string, unknown>)[v.field] = bad;
    assert.equal(runValueTable([v], [odd]).size, 0, `${JSON.stringify(bad)} is not one word`);
  }
  const long = clone(seed7);
  (long.events[1] as { payload: { key: string } }).payload.key = 'k'.repeat(65);
  assert.equal(table([long]).size, 0, 'a value too long to show');
});

void test('a literal is replaced as a whole word, in text only', () => {
  const t: RunValueTable = new Map([[DEFAULT, RUN]]);
  assert.equal(
    swapText('such as k-1578. Then k-1578, k-1578!', t),
    'such as k-b358. Then k-b358, k-b358!',
  );
  assert.equal(
    swapText('k-15789 and xk-1578 and k-1578-x and K-1578', t),
    'k-15789 and xk-1578 and k-1578-x and K-1578',
  );
  assert.equal(swapText('nothing here', t), 'nothing here');
  assert.equal(swapText('k-1578', NO_RUN_VALUES), 'k-1578');
  // The value is text: a `$&` or `$1` in it is not a replacement pattern.
  assert.equal(swapText('k-1578', new Map([[DEFAULT, '$&$1']])), '$&$1');
});

void test('at seed 42 the content is the compiled content itself; at seed 7 every card has the run key', () => {
  const content = cardContent(compiled);
  assert.equal(swapRunValues(content, table([seed42])), content, 'no copy, no change');
  const swapped = swapRunValues(content, table([seed7]));
  assert.notEqual(swapped, content);
  assert.doesNotMatch(texts(swapped), /k-1578/);
  const before = texts(content).match(/k-1578/g)?.length ?? 0;
  assert.ok(before >= 2, 'the cards cite the key at least twice');
  assert.equal(texts(swapped).match(/k-b358/g)?.length, before, 'every citation follows the run');
  // Nothing else moves: the same steps, titles and outcomes, with only the key's text changed.
  assert.deepEqual(Object.keys(swapped.steps), Object.keys(content.steps));
  assert.equal(texts(swapped).replaceAll(RUN, DEFAULT), texts(content));
  assert.equal(swapped.outcomes?.length, content.outcomes?.length);
  // The compiled lesson is not changed: the swap builds new content.
  assert.match(texts(compiled.prose), /k-1578/);
});

void test('the player reads the run values of the traces it loaded', () => {
  const player = new Player();
  player.load({ lesson: asLesson(compiled), trace: seed42 });
  assert.equal(player.runValues.size, 0);
  player.load({ lesson: asLesson(compiled), trace: seed7 });
  assert.deepEqual([...player.runValues], [[DEFAULT, RUN]]);
  // The run's trace may come in `scenarios`, and the default trace wins over an extra of the same id.
  player.load({ lesson: asLesson(compiled), trace: seed42, scenarios: [seed7] });
  assert.equal(player.runValues.size, 0);
  player.load({ trace: seed7 });
  assert.equal(player.runValues.size, 0, 'no lesson, no run values');
});

// ---- the element on a fake DOM: card, state diff, transcript and live text ----

class Host extends UiElement {
  constructor() {
    super(new UiDocument(), 'sd-player');
  }
  dispatchEvent(): boolean {
    return true;
  }
}

type Mounted = SdPlayerElement & { connectedCallback(): void };

function withElement(body: (el: Mounted, dom: UiElement) => void): void {
  const g = globalThis as { HTMLElement?: unknown };
  g.HTMLElement = Host;
  try {
    const defined = new Map<string, CustomElementConstructor>();
    defineSdPlayer({
      get: (n: string) => defined.get(n),
      define: (n: string, c: CustomElementConstructor) => defined.set(n, c),
    } as unknown as CustomElementRegistry);
    const Ctor = defined.get(ELEMENT_NAME);
    assert.ok(Ctor);
    const el = new Ctor() as Mounted;
    el.connectedCallback();
    body(el, el as unknown as UiElement);
  } finally {
    delete g.HTMLElement;
  }
}

/**
 * The compiled lesson cut to the steps that play the keyed scenario (the only trace the fixtures
 * hold), with the literal in a card title too, so the live text carries it.
 */
function withTitle(): LessonJson {
  const lesson = clone(compiled) as { -readonly [K in keyof LessonJson]: LessonJson[K] };
  lesson.steps = lesson.steps.filter((s) => s.scenario === 'keyed-reply-lost');
  assert.equal(lesson.steps[0]?.id, 'key-sent');
  const en = { ...(lesson.titles?.en ?? {}), 'key-sent': 'The app sends key k-1578' };
  lesson.titles = { ...lesson.titles, en };
  return lesson;
}

/** The index of the key-sent step in the cut lesson; key-inserted follows it. */
const KEY_SENT = 0;
const part = (dom: UiElement, cls: string): string =>
  dom.find((e) => e.getAttribute('class') === cls)?.textContent ?? '';

/** What each surface shows when the learner stands on the key-sent and key-inserted steps. */
function surfaces(el: Mounted, dom: UiElement) {
  el.player.seek(KEY_SENT + 1);
  const sent = {
    card: part(dom, 'ls-card'),
    live: dom.find((e) => e.getAttribute('aria-live') === 'polite')?.textContent ?? '',
  };
  el.player.seek(KEY_SENT + 2);
  const inserted = { card: part(dom, 'ls-card'), diff: part(dom, 'ls-diff') };
  dom.control('transcript').fire('click');
  const transcript = part(dom, 'ls-transcript');
  return { sent, inserted, transcript };
}

void test('at seed 42 the page shows the default key everywhere', () => {
  withElement((el, dom) => {
    const lesson = withTitle();
    el.load({ lesson: asLesson(lesson), trace: seed42 });
    el.loadContent(cardContent(lesson));
    const s = surfaces(el, dom);
    assert.match(s.sent.card, /such as k-1578\./);
    assert.match(s.sent.live, /The app sends key k-1578/);
    assert.match(s.inserted.diff, /adds a row to idempotency keys: k-1578/);
    assert.match(s.transcript, /such as k-1578\./);
    assert.doesNotMatch(JSON.stringify(s), /k-b358/);
  });
});

void test('on a re-run at seed 7 the card, state diff, transcript and live text show the run key', () => {
  withElement((el, dom) => {
    const lesson = withTitle();
    el.load({ lesson: asLesson(lesson), trace: seed42 });
    el.loadContent(cardContent(lesson));
    // The re-run: the same lesson, the trace of another seed. Nothing but `load` is called.
    el.load({ lesson: asLesson(lesson), trace: seed7 });
    const s = surfaces(el, dom);
    assert.match(s.sent.card, /such as k-b358\./);
    assert.match(s.sent.live, /The app sends key k-b358/);
    assert.match(s.inserted.diff, /adds a row to idempotency keys: k-b358/);
    assert.match(s.transcript, /such as k-b358\./);
    assert.match(s.transcript, /key k-b358/, 'the transcript rows come from the trace');
    assert.doesNotMatch(JSON.stringify(s), /k-1578/);
    // Back to the default seed: the literal returns.
    el.load({ lesson: asLesson(lesson), trace: seed42 });
    el.player.seek(KEY_SENT + 1);
    assert.match(part(dom, 'ls-card'), /such as k-1578\./);
  });
});

void test('content loaded after the re-run follows the run too', () => {
  withElement((el, dom) => {
    const lesson = withTitle();
    el.load({ lesson: asLesson(lesson), trace: seed7 });
    el.loadContent(cardContent(lesson));
    el.player.seek(KEY_SENT + 1);
    assert.match(part(dom, 'ls-card'), /such as k-b358\./);
  });
});
