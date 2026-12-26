// The accessibility layer (P0-28): node names and focus order, the live regions (announce once,
// wait for the scrubber), the transcript (complete against the trace, focus return), the
// reduced-motion driver, and fullscreen without a trap.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createReducedDriver, reduceSpecs, REDUCED_MAX_MS } from '../../src/a11y/reduced-driver.ts';
import { mountLive, stepAnnouncement, violationsIn } from '../../src/a11y/live.ts';
import { sentenceFor } from '../../src/a11y/sentences.ts';
import { createTranscript } from '../../src/a11y/transcript.ts';
import { createWaapiDriver } from '../../src/anim/waapi-driver.ts';
import type { AnimationBatch, AnimationDriver } from '../../src/anim/driver.ts';
import type { CardContent } from '../../src/card/types.ts';
import { ELEMENT_NAME, defineSdPlayer, type SdPlayerElement } from '../../src/element.ts';
import { stateDiff } from '../../src/card/state-diff.ts';
import { Player } from '../../src/player/player.ts';
import { attachTimeline } from '../../src/timeline/attach.ts';
import type { MotionSpec } from '../../src/render/renderer.ts';
import { sceneTree } from '../../src/render/svg/scene.ts';
import { attr, walk } from '../../src/render/svg/vtree.ts';
import type { VNode } from '../../src/render/svg/vtree.ts';
import { createSvgRenderer } from '../../src/render/svg/renderer.ts';
import { mountTransport } from '../../src/transport/transport.ts';
import { buildTimeline } from '../../src/scheduler/timeline.ts';
import { PlayerSettings } from '../../src/settings.ts';
import { cases, frameAt } from '../render/cases.ts';
import { FakeDocument, FakeElement } from '../render/fake-dom.ts';
import {
  FakeTimeline,
  RecordingRenderer,
  clone,
  example,
  flush,
  lesson,
  twoViolations,
} from '../helpers.ts';
import type { Trace } from '../../src/types/index.ts';
import { UiDocument, UiElement, html, htmlDoc, ui } from '../ui-fake.ts';

const byName = (name: string) => {
  const c = cases().find((x) => x.name === name);
  assert.ok(c, name);
  return c.timeline;
};

const content: CardContent = {
  steps: {
    stakes: { title: 'A payment leaves the app', body: [] },
    'first-attempt': { title: 'The first attempt', body: [] },
    'reply-lost': { title: 'The reply is lost', body: [] },
  },
};

function all(tree: VNode, pred: (n: VNode) => boolean): VNode[] {
  const out: VNode[] = [];
  walk(tree, (n) => {
    if (pred(n)) out.push(n);
  });
  return out;
}

// ---- names and focus order ----

void test('every node is a focusable group named by actor, icon, zone and state (A11Y-12)', () => {
  const b1 = byName('b1');
  const tree = sceneTree(frameAt(b1, b1.steps.length));
  const nodes = all(tree, (n) => (attr(n, 'data-id') ?? '').startsWith('node:'));
  assert.equal(nodes.length, b1.spec.nodes.length);
  for (const n of nodes) {
    assert.equal(attr(n, 'role'), 'group');
    assert.equal(attr(n, 'tabindex'), '0');
  }
  const names = nodes.map((n) => attr(n, 'aria-label'));
  assert.ok(names.includes('Payments API, payments service, Services zone, state: replaying'));
  assert.ok(names.some((x) => /^Ledger, Services zone/.test(x ?? '')));
  assert.ok(names.some((x) => /^Key store, database, Data zone/.test(x ?? '')));
});

void test('edges and packets are not focusable (A11Y-13); nodes come in reading order (A11Y-11)', () => {
  for (const c of cases()) {
    for (let p = 0; p < c.timeline.frames.length; p++) {
      const tree = sceneTree(frameAt(c.timeline, p));
      const focusable = all(tree, (n) => attr(n, 'tabindex') !== undefined);
      assert.ok(
        focusable.every((n) => (attr(n, 'data-id') ?? '').startsWith('node:')),
        `${c.name}: only nodes take focus`,
      );
      const order = focusable.map((n) => (attr(n, 'data-id') ?? '').slice(5));
      const zones = new Map(c.timeline.spec.zones.map((z, i) => [z.id, i] as const));
      const spec = new Map(c.timeline.spec.nodes.map((n) => [n.id, n] as const));
      const keys = order.map((id) => {
        const n = spec.get(id);
        return [zones.get(n?.zone ?? 'customer') ?? 0, n?.x ?? 0];
      });
      const sorted = [...keys].sort(
        (a, b) => (a[0] ?? 0) - (b[0] ?? 0) || (a[1] ?? 0) - (b[1] ?? 0),
      );
      assert.deepEqual(keys, sorted, `${c.name}: zone, then left to right`);
    }
  }
});

void test('the scene label is set by the renderer: Scene: <title> (A11Y-11)', () => {
  const doc = new FakeDocument();
  const host = new FakeElement('http://www.w3.org/1999/xhtml', 'sd-player');
  const renderer = createSvgRenderer({
    document: doc as never,
    host: host as never,
    label: 'Scene',
  });
  const player = new Player({ renderer });
  player.load({ trace: example('toy-request-response.json'), lesson: lesson('toy-lesson.json') });
  const svg = () => host.children[0];
  assert.equal(svg()?.getAttribute('aria-label'), 'Scene');
  renderer.setLabel('Scene: Request and response');
  assert.equal(svg()?.getAttribute('aria-label'), 'Scene: Request and response');
  assert.equal(svg()?.getAttribute('role'), 'group');
});

// ---- the live regions ----

function liveSetup(trace = 'idempotent-retry.json', lessonName: string | null = 'b1-lesson.json') {
  const doc = new UiDocument();
  const host = doc.createElement('sd-player');
  const clock = new FakeTimeline();
  const player = new Player({
    renderer: new RecordingRenderer(clock),
    driver: createWaapiDriver({ clock: clock.clock }),
  });
  const live = mountLive({
    document: htmlDoc(doc),
    host: html(host),
    player,
    content: () => content,
  });
  player.load({ trace: example(trace), ...(lessonName ? { lesson: lesson(lessonName) } : {}) });
  const polite = ui(live.polite);
  const assertive = ui(live.assertive);
  return { doc, host, clock, player, live, polite, assertive };
}

const clean = (s: string) => s.replaceAll(String.fromCharCode(0xa0), '');

void test('exactly one polite and one assertive region (A11Y-15)', () => {
  const s = liveSetup();
  const regions = s.host.children;
  assert.equal(regions.filter((r) => r.getAttribute('aria-live') === 'polite').length, 1);
  assert.equal(regions.filter((r) => r.getAttribute('aria-live') === 'assertive').length, 1);
  assert.equal(s.polite.getAttribute('role'), 'status');
  assert.equal(s.assertive.getAttribute('role'), 'alert');
});

void test('a step announces its number, count, card type and title, and nothing else (A11Y-16)', async () => {
  const s = liveSetup();
  const n = s.player.stepCount;
  void s.player.step();
  s.clock.advance(60_000);
  await flush();
  assert.equal(
    clean(s.polite.textContent),
    `Step 1 of ${String(n)}. Situation. A payment leaves the app`,
  );
  s.player.seek(3);
  assert.equal(clean(s.polite.textContent), `Step 3 of ${String(n)}. Failure. The reply is lost`);
  s.player.seek(0);
  assert.match(clean(s.polite.textContent), /^Start\. /);
  const timeline = s.player.timeline;
  assert.ok(timeline);
  assert.equal(stepAnnouncement(timeline, 5, undefined), `Step 6 of ${String(n)}. Mechanism.`);
});

void test('a violation is announced once, and again after scrubbing back and forward', async () => {
  const t = byName('duplicate-without-key');
  const at = t.steps.findIndex((_, i) => violationsIn(t, i).length > 0);
  assert.ok(at >= 0, 'the fixture has a violation');
  // The example has no lesson: play it without one.
  const doc = new UiDocument();
  const host = doc.createElement('sd-player');
  const clock = new FakeTimeline();
  const player = new Player({
    renderer: new RecordingRenderer(clock),
    driver: createWaapiDriver({ clock: clock.clock }),
  });
  const live = mountLive({
    document: htmlDoc(doc),
    host: html(host),
    player,
    content: () => undefined,
  });
  player.load({ trace: example('duplicate-without-key.json') });
  const region = ui(live.assertive);
  const said: string[] = [];
  let last = '';
  const seen = () => {
    // The region alternates a trailing no-break space, so the same words twice still change it.
    if (region.textContent !== last && region.textContent !== '')
      said.push(clean(region.textContent));
    last = region.textContent;
  };
  // Play step by step to the violation: one announcement, and none for a step without one.
  for (let i = 0; i <= at; i++) {
    void player.step();
    clock.advance(600_000);
    await flush();
    seen();
  }
  assert.equal(said.length, 1);
  assert.match(said[0] ?? '', /^[^:]+: violated\. /);
  assert.match(
    said[0] ?? '',
    /[\d.\s]+ [A-Z]{3}, expected [\d.\s]+ [A-Z]{3} \([+\u2212]?[\d.\s]+ [A-Z]{3}\)\./,
  );
  // Seeking to the same position again says nothing new.
  player.seek(at + 1);
  seen();
  assert.equal(said.length, 1);
  // Back before it, then forward again: announced once more.
  player.seek(at);
  player.seek(at + 1);
  seen();
  assert.equal(said.length, 2);
  // Past it to the end: one more, only if a later step has a new violation.
  player.seek(player.stepCount);
  seen();
  const later = t.steps.filter((_, i) => i > at && violationsIn(t, i).length > 0).length;
  assert.equal(said.length, 2 + (later > 0 ? 1 : 0));
});

void test('announcements wait while the scrubber is moved and come once it rests (A11Y-19)', () => {
  const s = liveSetup();
  const before = s.polite.textContent;
  const scrub = s.doc.createElement('input');
  s.host.appendChild(scrub);
  for (const p of [1, 2, 3]) {
    scrub.fire('input');
    s.player.seek(p);
  }
  assert.equal(s.polite.textContent, before, 'nothing while it moves');
  assert.equal(s.assertive.textContent, '');
  scrub.fire('change');
  assert.equal(clean(s.polite.textContent).startsWith('Step 3 of '), true);
});

void test('violationsIn gives amount then currency from the shared formatter', () => {
  const t = byName('duplicate-without-key');
  const text = t.steps.flatMap((_, i) => violationsIn(t, i)).map((v) => v.text);
  assert.ok(text.length > 0);
  for (const x of text) assert.match(x, /\d\.\d\d [A-Z]{3}|\d [A-Z]{3}/);
});

/** `duplicate-without-key` with a lesson that has one invariant on its page. */
const withInvariant = (id: string) => {
  const base = clone(lesson('b1-lesson.json'));
  return { ...base, invariants: [{ id, label: 'The one on the page' }] };
};

void test('an invariant that is not on the page is not announced, diffed or listed', () => {
  const trace = twoViolations();
  for (const [shown, count] of [
    ['charged-once', 1],
    ['debits-equal-credits', 1],
    ['on-the-page-only', 0],
  ] as const) {
    const t = buildTimeline({ trace, lesson: withInvariant(shown) });
    const all = t.steps.map((_, i) => i);
    const said = all.flatMap((i) => violationsIn(t, i)).map((v) => v.text);
    assert.equal(said.length, count, shown);
    assert.ok(said.every((x) => x.startsWith('The one on the page: violated.')));
    const diff = all.flatMap((i) => stateDiff(t, i)).filter((l) => l.kind === 'invariant');
    const listed = trace.events.filter((e) => e.kind === 'invariant' && sentenceFor(t, e));
    assert.equal(diff.length, listed.length, shown);
    assert.ok(diff.every((l) => l.text.startsWith('The one on the page: ')));
    assert.equal(diff.filter((l) => l.text.includes('violated')).length, count, shown);
  }
  // A lesson that declares none shows what the run carries, so both are said.
  const bare = { ...withInvariant('x'), invariants: [] };
  const t = buildTimeline({ trace, lesson: bare });
  assert.equal(t.steps.flatMap((_, i) => violationsIn(t, i)).length, 2);
});

// ---- the transcript ----

function transcriptSetup(trace: string, lessonName: string | null) {
  const doc = new UiDocument();
  const host = doc.createElement('sd-player');
  const opener = doc.createElement('button');
  host.appendChild(opener);
  const player = new Player();
  player.load({ trace: example(trace), ...(lessonName ? { lesson: lesson(lessonName) } : {}) });
  const selected: number[] = [];
  const t = createTranscript({
    document: htmlDoc(doc),
    host: html(host),
    player,
    content: () => content,
    shown: () => Math.max(0, player.position - 1),
    onSelect: (seq) => selected.push(seq),
  });
  return { doc, host, opener, player, t, selected, el: ui(t.element) };
}

void test('the transcript is complete against the trace: every event, amount and violation', () => {
  for (const [trace, l] of [
    ['toy-request-response.json', 'toy-lesson.json'],
    ['idempotent-retry.json', 'b1-lesson.json'],
    ['duplicate-without-key.json', null],
    ['large-values.json', null],
    ['duplicate-delivery.json', null],
  ] as const) {
    const s = transcriptSetup(trace, l);
    s.t.open(html(s.opener));
    const timeline = s.player.timeline;
    assert.ok(timeline);
    const events = timeline.checked.trace.events;
    const rows: UiElement[] = [];
    const walkRows = (e: UiElement): void => {
      if (e.tagName === 'TR' && e.getAttribute('data-seq') !== null) rows.push(e);
      for (const c of e.children) walkRows(c);
    };
    walkRows(s.el);
    const expected = events.filter((e) => e.kind !== 'marker');
    assert.equal(rows.length, expected.length, `${trace}: one row per event that has a sentence`);
    assert.deepEqual(
      rows.map((r) => Number(r.getAttribute('data-seq'))),
      expected.map((e) => e.seq),
    );
    const text = s.el.textContent;
    for (const e of events) {
      // Every amount the animation shows is in the transcript, in full.
      const p = (e as { payload: Record<string, unknown> }).payload;
      for (const v of Object.values(p)) {
        if (typeof v === 'object' && v !== null && 'minor' in v && 'currency' in v) {
          const sentence = sentenceFor(timeline, e);
          assert.ok(sentence, `${trace}: a sentence for event ${String(e.seq)}`);
          const money = v as { minor: string; currency: string };
          assert.ok(
            sentence.text.includes(money.currency) || e.kind === 'invariant',
            `${trace}: the currency of ${money.minor} is in its sentence`,
          );
        }
      }
      if (e.kind === 'invariant' && e.payload.status === 'violated') {
        assert.match(text, /violated\./, `${trace}: the violation is listed`);
      }
    }
    // The columns: number, time, actor, event, detail, invariant status.
    const heads = s.el.find((e) => e.tagName === 'TR')?.children.map((c) => c.textContent);
    assert.deepEqual(heads, ['No.', 'Time', 'Actor', 'Event', 'Detail', 'Invariant', 'Scene']);
  }
});

void test('sentences follow the templates; Dr and Cr keep their expansions', () => {
  const t = byName('b1');
  const sentences = t.checked.trace.events
    .map((e) => sentenceFor(t, e))
    .filter((s): s is NonNullable<typeof s> => s !== null);
  const send = sentences.find((s) => s.kind === 'send');
  assert.match(
    send?.text ?? '',
    /^Mobile app sends PAY to Payments API, amount 120\.00 EUR, key k-7f3a, attempt 1\.$/,
  );
  const post = sentences.find((s) => s.kind === 'post-entry');
  assert.equal(post?.text, 'Ledger posts Dr 120.00 EUR to customer deposit, entry e1.');
  const abbr = post.parts.find((p) => typeof p !== 'string');
  assert.deepEqual(abbr, { abbr: 'Dr', title: 'debit' });
  const drop = sentences.find((s) => s.kind === 'drop');
  assert.equal(drop?.text, 'Message PAID from Payments API to Mobile app is lost (fault).');
  const timeout = sentences.find((s) => s.kind === 'timeout');
  assert.equal(timeout?.text, 'Mobile app stops waiting for the reply to PAY after 1000 ms.');
  const marker = t.checked.trace.events.find((e) => e.kind === 'marker');
  assert.equal(marker && sentenceFor(t, marker), null, 'a marker has no sentence');
});

void test('an event of an unknown kind is listed as "Unknown event skipped"', () => {
  const trace = JSON.parse(JSON.stringify(example('toy-request-response.json'))) as {
    schema_version: string;
    events: { seq: number; kind: string; t: number; payload: unknown }[];
  };
  trace.schema_version = '1.3';
  trace.events.splice(3, 0, { seq: 3, kind: 'wibble', t: 40, payload: {} });
  trace.events.forEach((e, i) => {
    e.seq = i;
  });
  const player = new Player();
  player.load({ trace: trace as never, lesson: lesson('toy-lesson.json') });
  const timeline = player.timeline;
  assert.ok(timeline);
  const e = timeline.checked.trace.events[3];
  assert.ok(e);
  assert.equal(sentenceFor(timeline, e)?.text, 'Unknown event skipped.');
});

void test('the transcript marks the current step and returns focus to its opener', () => {
  const s = transcriptSetup('idempotent-retry.json', 'b1-lesson.json');
  s.player.seek(3);
  s.t.open(html(s.opener));
  assert.equal(s.t.isOpen, true);
  const current = s.el.find((e) => e.getAttribute('aria-current') === 'step');
  assert.equal(current?.getAttribute('data-step'), '2');
  assert.match(
    current.find((e) => e.tagName === 'H3')?.textContent ?? '',
    /^Step 3 of 8\. Failure\. The reply is lost/,
  );
  const closeButton = s.el.control('close-transcript');
  assert.equal(s.doc.activeElement, closeButton, 'focus moves into the dialog');
  s.el.fire('keydown', { key: 'Escape' });
  assert.equal(s.t.isOpen, false);
  assert.equal(s.doc.activeElement, s.opener, 'Escape returns focus to the opener');
  s.t.open(html(s.opener));
  closeButton.fire('click');
  assert.equal(s.doc.activeElement, s.opener);
  s.t.toggle(html(s.opener));
  s.t.toggle(html(s.opener));
  assert.equal(s.t.isOpen, false);
});

void test('a row offers the same action as a timeline mark, and closes the transcript', () => {
  const s = transcriptSetup('toy-request-response.json', 'toy-lesson.json');
  s.t.open(html(s.opener));
  const show = s.el.find((e) => e.getAttribute('data-show') === '5');
  assert.ok(show);
  assert.equal(show.getAttribute('aria-label'), 'Show event 6 in the scene');
  show.fire('click');
  assert.deepEqual(s.selected, [5]);
  assert.equal(s.t.isOpen, false);
});

// ---- reduced motion ----

void test('the reduced driver plays opacity only, at most 120 ms (A11Y-2)', () => {
  const target = { animate: () => ({}) as never };
  const specs: MotionSpec[] = [
    {
      intent: 0,
      target,
      keyframes: [{ transform: 'translate(0 0)' }, { transform: 'translate(100 0)' }],
      timing: { delay: 0, duration: 700, easing: 'linear' },
    },
    {
      intent: 1,
      target,
      keyframes: [
        { opacity: 0, transform: 'scale(1)' },
        { opacity: 1, transform: 'scale(1.1)' },
      ],
      timing: { delay: 80, duration: 480, easing: 'cubic-bezier(0.2,0,0,1)' },
    },
  ];
  const reduced = reduceSpecs(specs);
  assert.equal(reduced.length, 1, 'a motion with no opacity has no reduced form');
  const [only] = reduced;
  assert.deepEqual(only?.keyframes, [{ opacity: 0 }, { opacity: 1 }]);
  assert.equal(only.timing.duration, REDUCED_MAX_MS);
  assert.equal(only.timing.delay, 80);
  let played: readonly MotionSpec[] = [];
  const inner: AnimationDriver = {
    play: (s) => {
      played = s;
      return {} as AnimationBatch;
    },
    hold: () => ({}) as AnimationBatch,
  };
  createReducedDriver(inner).play(specs, 560, 1);
  assert.equal(played.length, 1);
});

void test('a driver that reports NaN time still holds the step 2 s (#90, A11Y-6)', async () => {
  const clock = new FakeTimeline();
  const inner = createWaapiDriver({ clock: clock.clock });
  const nan: AnimationDriver = {
    play(specs, duration, rate) {
      const b = inner.play(specs, duration, rate);
      return {
        finished: b.finished,
        pause: () => {
          b.pause();
        },
        resume: () => {
          b.resume();
        },
        cancel: () => {
          b.cancel();
        },
        setRate: (r) => {
          b.setRate(r);
        },
        get paused() {
          return b.paused;
        },
        get currentTime() {
          return Number.NaN;
        },
      };
    },
    hold: (ms, rate) => inner.hold(ms, rate),
  };
  const player = new Player({
    renderer: new RecordingRenderer(clock),
    driver: nan,
    motion: 'reduce',
  });
  player.load({ trace: example('idempotent-retry.json'), lesson: lesson('b1-lesson.json') });
  void player.play();
  await flush();
  player.setSpeed(2);
  for (let i = 0; i < 10_000 && player.status === 'playing'; i++) {
    clock.advance(20);
    await flush();
  }
  assert.equal(player.status, 'finished');
  const holds = clock.animations.filter((a) => a.keyframes.length === 0 && a.playbackRate === 1);
  assert.ok(holds.length >= player.stepCount - 1, 'every step but the last was held');
});

// ---- fullscreen and focus ----

void test('full screen: the button and W open and leave it, and Escape is left to the browser (FSV-1, A11Y-24)', () => {
  const doc = new UiDocument();
  const host = doc.createElement('sd-player');
  const player = new Player();
  player.load({ trace: example('toy-request-response.json'), lesson: lesson('toy-lesson.json') });
  const box = doc.createElement('div');
  const root = doc.createElement('html');
  const calls: string[] = [];
  const page: { fullscreenElement: UiElement | null } = Object.assign(doc, {
    documentElement: root,
    fullscreenElement: null,
    exitFullscreen: () => {
      calls.push('exit');
      return Promise.resolve();
    },
  });
  Object.assign(box, {
    requestFullscreen: () => {
      calls.push('request');
      return Promise.resolve();
    },
  });
  const transport = mountTransport({
    document: htmlDoc(doc),
    host: html(host),
    player,
    settings: new PlayerSettings(),
    fullscreen: html(box),
  });
  const bar = ui(transport.element);
  const button = bar.control('fullscreen');
  assert.equal(button.tagName, 'BUTTON');
  assert.equal(button.textContent, 'Full screen');
  button.fire('click');
  assert.deepEqual(calls, ['request']);
  page.fullscreenElement = box;
  box.fire('fullscreenchange');
  assert.equal(button.textContent, 'Exit full screen');
  assert.equal(root.hasAttribute('data-full'), true);
  assert.equal(host.fire('keydown', { key: 'w' }).defaultPrevented, true);
  assert.deepEqual(calls, ['request', 'exit']);
  page.fullscreenElement = null;
  box.fire('fullscreenchange');
  assert.equal(button.textContent, 'Full screen');
  assert.equal(root.hasAttribute('data-full'), false);
  assert.equal(doc.activeElement, button);
  // Nothing in the player consumes Escape when no panel is open.
  assert.equal(host.fire('keydown', { key: 'Escape' }).defaultPrevented, false);
  const inButton = button.fire('keydown', { key: 'Escape' });
  assert.equal(inButton.defaultPrevented, false);
});

void test('with no full screen in the browser there is no button, and W does nothing (FSV-6)', () => {
  const doc = new UiDocument();
  const host = doc.createElement('sd-player');
  const player = new Player();
  player.load({ trace: example('toy-request-response.json'), lesson: lesson('toy-lesson.json') });
  const transport = mountTransport({
    document: htmlDoc(doc),
    host: html(host),
    player,
    settings: new PlayerSettings(),
  });
  assert.equal(transport.element.querySelector('[data-control="fullscreen"]'), null);
  assert.equal(host.fire('keydown', { key: 'w' }).defaultPrevented, false);
});

void test('the manual checklist exists and is linked from the architecture page', () => {
  const root = new URL('../../../../docs/', import.meta.url);
  assert.ok(existsSync(new URL('accessibility-checklist.md', root)));
  const arch = readFileSync(new URL('player-architecture.md', root), 'utf8');
  assert.match(arch, /\(accessibility-checklist\.md\)/);
  const list = readFileSync(new URL('accessibility-checklist.md', root), 'utf8');
  for (const heading of [
    'Keyboard',
    'Screen reader',
    'Reduced motion',
    'Transcript',
    'Full screen',
  ]) {
    assert.match(list, new RegExp(`^## .*${heading}`, 'm'));
  }
});

// ---- the element wires the layer (a11y on, a11y off, timeline off) ----

class Host extends UiElement {
  constructor() {
    super(new UiDocument(), 'sd-player');
  }
  dispatchEvent(): boolean {
    return true;
  }
}

type Mounted = SdPlayerElement & {
  connectedCallback(): void;
  attributeChangedCallback(name: string): void;
};

/** `<sd-player>` on a fake DOM, connected, with its parts as the attributes allow. */
function withElement(
  attrs: Readonly<Record<string, string>>,
  body: (el: Mounted, dom: UiElement) => void,
  trace: Trace = example('idempotent-retry.json'),
  lessonName: string | null = 'b1-lesson.json',
): void {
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
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    el.connectedCallback();
    el.load({ trace, ...(lessonName ? { lesson: lesson(lessonName) } : {}) });
    body(el, ui(el));
  } finally {
    delete g.HTMLElement;
  }
}

const dialogOf = (dom: UiElement): UiElement => {
  const d = dom.find((e) => e.getAttribute('class') === 'ls-transcript');
  assert.ok(d);
  return d;
};

function pingTrace(count: number): Trace {
  const base = clone(example('toy-request-response.json'));
  const events: Record<string, unknown>[] = [
    { seq: 0, t: 0, kind: 'marker', actor: 'client', marker: 'start', payload: {} },
  ];
  for (let i = 0; i < count; i++) {
    const seq = events.length;
    events.push({
      seq,
      t: i * 3,
      kind: 'send',
      actor: 'client',
      edge: 'client-to-service',
      payload: { msg: `m${String(i)}`, op: 'ping' },
    });
    events.push({
      seq: seq + 1,
      t: i * 3 + 1,
      kind: 'receive',
      actor: 'service',
      edge: 'client-to-service',
      payload: { msg: `m${String(i)}` },
    });
  }
  return { ...base, events } as unknown as Trace;
}

void test('with the layer on, the bar, the card and the timeline each open the transcript', () => {
  withElement({}, (el, dom) => {
    const dialog = dialogOf(dom);
    dom.control('transcript').fire('click');
    assert.equal(dialog.open, true, 'the transport button');
    dialog.fire('keydown', { key: 'Escape' });
    assert.equal(dialog.open, false);
    // The card's "+n more changes in the transcript".
    const timeline = el.player.timeline;
    assert.ok(timeline);
    const step = timeline.steps.findIndex((_, i) => stateDiff(timeline, i).length > 6);
    assert.ok(step >= 0);
    el.seek(step + 1);
    const link = dom.find((e) => e.getAttribute('class') === 'ls-link');
    assert.ok(link);
    link.fire('click');
    assert.equal(dialog.open, true, 'the card link');
    dialog.fire('keydown', { key: 'Escape' });
  });
  withElement(
    {},
    (el, dom) => {
      attachTimeline(el);
      const button = dom.find(
        (e) => e.getAttribute('class')?.includes('ls-tl-more-button') === true,
      );
      assert.ok(button, 'the timeline note is a button');
      button.fire('click');
      assert.equal(dialogOf(dom).open, true, 'the timeline note');
    },
    pingTrace(300),
    'toy-lesson.json',
  );
});

void test('with a11y="off" nothing offers a transcript that is not there', () => {
  withElement({ a11y: 'off' }, (el, dom) => {
    assert.equal(
      dom.find((e) => e.getAttribute('data-control') === 'transcript'),
      null,
      'no Transcript button',
    );
    assert.equal(
      dom.find((e) => e.getAttribute('class') === 'ls-transcript'),
      null,
    );
    const timeline = el.player.timeline;
    assert.ok(timeline);
    el.seek(timeline.steps.findIndex((_, i) => stateDiff(timeline, i).length > 6) + 1);
    const more = dom.find((e) => e.getAttribute('class') === 'ls-diff-more');
    assert.ok(more);
    assert.equal(more.children.length, 0, 'plain text, no control');
    assert.doesNotMatch(more.textContent, /transcript/);
    // The `T` key has nothing to open.
    const ev = dom.fire('keydown', { key: 't' });
    assert.equal(ev.defaultPrevented, false);
  });
  withElement(
    { a11y: 'off' },
    (el, dom) => {
      attachTimeline(el);
      assert.equal(
        dom.find((e) => e.getAttribute('class')?.includes('ls-tl-more-button') === true),
        null,
      );
      const note = dom.find((e) => e.getAttribute('class') === 'ls-tl-more-note');
      assert.ok(note, 'the note stays, as plain text');
      assert.doesNotMatch(note.textContent, /transcript/);
    },
    pingTrace(300),
    'toy-lesson.json',
  );
});

void test('Show moves focus to the event node; with no timeline it still seeks first (2.4.3)', () => {
  for (const track of [true, false]) {
    withElement({}, (el, dom) => {
      if (track) attachTimeline(el);
      const timeline = el.player.timeline;
      assert.ok(timeline);
      const e = timeline.checked.trace.events.find((x) => x.kind === 'post-entry');
      assert.ok(e && 'actor' in e);
      el.seek(0);
      dom.control('transcript').fire('click');
      const show = dom.find((x) => x.getAttribute('data-show') === String(e.seq));
      assert.ok(show);
      show.fire('click');
      assert.equal(dialogOf(dom).open, false);
      assert.ok(el.player.position > 0, `timeline ${String(track)}: it seeked`);
      const node = dom.find((x) => x.getAttribute('data-id') === `node:${e.actor}`);
      assert.ok(node);
      assert.equal(dom.ownerDocument.activeElement, node, 'the node of the event has focus');
    });
  }
  // An event with no node of its own (an invariant) lands on the first node of the scene.
  withElement({}, (el, dom) => {
    const timeline = el.player.timeline;
    assert.ok(timeline);
    const e = timeline.checked.trace.events.find((x) => x.kind === 'invariant');
    assert.ok(e);
    dom.control('transcript').fire('click');
    dom.find((x) => x.getAttribute('data-show') === String(e.seq))?.fire('click');
    const active = dom.ownerDocument.activeElement;
    assert.ok(active);
    assert.match(active.getAttribute('data-id') ?? '', /^node:/);
  });
});

void test('the transcript returns focus to a fallback when its opener left the player (2.4.3)', () => {
  const s = transcriptSetup('toy-request-response.json', 'toy-lesson.json');
  const fallback = s.doc.createElement('button');
  s.host.appendChild(fallback);
  const t = createTranscript({
    document: htmlDoc(s.doc),
    host: html(s.host),
    player: s.player,
    content: () => content,
    shown: () => 0,
    fallback: () => html(fallback),
  });
  t.open(html(s.opener));
  s.opener.remove();
  t.close();
  assert.equal(s.doc.activeElement, fallback);
  // An opener that is still there gets focus back, as before.
  t.open(html(fallback));
  t.close();
  assert.equal(s.doc.activeElement, fallback);
});

void test('the transcript ids carry the prefix and are unique per player', () => {
  const a = transcriptSetup('toy-request-response.json', 'toy-lesson.json');
  const b = transcriptSetup('toy-request-response.json', 'toy-lesson.json');
  a.t.open(html(a.opener));
  b.t.open(html(b.opener));
  const idA = a.el.getAttribute('aria-labelledby');
  const idB = b.el.getAttribute('aria-labelledby');
  assert.match(idA ?? '', /^ls-transcript-title-\d+$/);
  assert.notEqual(idA, idB);
  assert.equal(a.el.find((e) => e.getAttribute('id') === idA)?.tagName, 'H2');
});

void test('the header says what is listed: markers have no row', () => {
  const s = transcriptSetup('idempotent-retry.json', 'b1-lesson.json');
  s.t.open(html(s.opener));
  const timeline = s.player.timeline;
  assert.ok(timeline);
  const events = timeline.checked.trace.events;
  const markers = events.filter((e) => e.kind === 'marker').length;
  assert.ok(markers > 0);
  const note = s.el.find((e) => e.tagName === 'P');
  assert.ok(note);
  assert.match(
    note.textContent,
    new RegExp(
      `^${String(timeline.steps.length)} steps\\. The list shows ${String(events.length - markers)} events, with full values\\.`,
    ),
  );
  assert.match(
    note.textContent,
    new RegExp(`It does not show the ${String(markers)} markers? that starts? a step\\.$`),
  );
  assert.doesNotMatch(s.el.textContent, /Every event of the run is listed/);
});

void test('motion="reduce" is reflected as data-motion, and wins over the system setting', () => {
  withElement({ motion: 'reduce' }, (el) => {
    assert.equal(el.getAttribute('data-motion'), 'reduce');
    el.setAttribute('motion', 'full');
    el.attributeChangedCallback('motion');
    assert.equal(el.getAttribute('data-motion'), 'full');
  });
  const g = globalThis as { matchMedia?: unknown };
  g.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
  try {
    withElement({}, (el) => {
      assert.equal(el.getAttribute('data-motion'), 'reduce', 'the system setting');
    });
    withElement({ motion: 'full' }, (el) => {
      assert.equal(el.getAttribute('data-motion'), 'full', 'the learner overrides it');
    });
  } finally {
    delete g.matchMedia;
  }
  const css = readFileSync(new URL('../../../tokens/src/motion.css', import.meta.url), 'utf8');
  assert.match(css, /\[data-motion='reduce'\]\s*\{/, 'the tokens answer to the attribute');
});

void test('reduced fades last 120 ms of real time at every speed', () => {
  const specs: MotionSpec[] = [
    {
      target: 'packet:m1',
      keyframes: [{ opacity: 0 }, { opacity: 1 }],
      timing: { delay: 0, duration: 560, easing: 'ease' },
    } as unknown as MotionSpec,
  ];
  for (const rate of [0.25, 0.5, 1, 2]) {
    const [only] = reduceSpecs(specs, rate);
    assert.ok(only);
    assert.equal(only.timing.duration / rate, REDUCED_MAX_MS, `${String(rate)}x`);
  }
  const seen: number[] = [];
  const inner = {
    play: (list: readonly MotionSpec[], _duration: number, r: number) => {
      seen.push((list[0]?.timing.duration ?? 0) / r);
      return { finished: Promise.resolve(), cancel() {} } as unknown as AnimationBatch;
    },
    hold: () => Promise.resolve(),
  } as unknown as AnimationDriver;
  createReducedDriver(inner).play(specs, 560, 0.5);
  assert.deepEqual(seen, [REDUCED_MAX_MS]);
});

void test('no violation is announced while the real scrubber moves, only when a key is released', () => {
  const doc = new UiDocument();
  const host = doc.createElement('sd-player');
  const player = new Player();
  const live = mountLive({
    document: htmlDoc(doc),
    host: html(host),
    player,
    content: () => undefined,
  });
  mountTransport({
    document: htmlDoc(doc),
    host: html(host),
    player,
    settings: new PlayerSettings(),
  });
  player.load({ trace: example('duplicate-without-key.json') });
  const timeline = player.timeline;
  assert.ok(timeline);
  const at = timeline.steps.findIndex((_, i) => violationsIn(timeline, i).length > 0);
  assert.ok(at >= 0);
  const scrub = ui(host).control('scrubber');
  const assertive = ui(live.assertive);
  // A key held on the scrubber: each key press fires input then change, but it has not rested.
  scrub.fire('keydown', { key: 'ArrowRight' });
  for (let p = 1; p <= at + 1; p++) {
    scrub.value = String(p);
    scrub.fire('input');
    scrub.fire('change');
  }
  assert.equal(player.position, at + 1);
  assert.equal(assertive.textContent, '', 'nothing while the key is held');
  scrub.fire('keyup', { key: 'ArrowRight' });
  assert.match(assertive.textContent, /^[^:]+: violated\./);
  // A pointer drag: nothing until it is released.
  player.seek(0);
  const before = assertive.textContent;
  scrub.fire('input');
  scrub.value = String(at + 1);
  scrub.fire('input');
  assert.equal(assertive.textContent, before);
  scrub.fire('pointerup');
  assert.notEqual(assertive.textContent, '');
  // The flag is set in the capture phase, ahead of the scrubber's own handler.
  const order: string[] = [];
  host.addEventListener('input', () => order.push('capture'), true);
  scrub.addEventListener('input', () => order.push('target'));
  scrub.fire('input');
  assert.deepEqual(order, ['capture', 'target']);
  live.destroy();
  assert.equal(
    ui(host).find((e) => e.getAttribute('aria-live') === 'assertive'),
    null,
  );
});

void test('holding Page Up or Page Down over a violation announces nothing until the key is released (A11Y-19)', () => {
  const doc = new UiDocument();
  const host = doc.createElement('sd-player');
  const player = new Player();
  const live = mountLive({
    document: htmlDoc(doc),
    host: html(host),
    player,
    content: () => undefined,
  });
  mountTransport({
    document: htmlDoc(doc),
    host: html(host),
    player,
    settings: new PlayerSettings(),
  });
  player.load({ trace: example('duplicate-without-key.json') });
  const timeline = player.timeline;
  assert.ok(timeline);
  const at = timeline.steps.findIndex((_, i) => violationsIn(timeline, i).length > 0);
  assert.ok(at >= 0);
  const scrub = ui(host).control('scrubber');
  const assertive = ui(live.assertive);
  const polite = ui(live.polite);
  const before = polite.textContent;
  for (let i = 0; i <= at; i++) {
    const down = scrub.fire('keydown', { key: 'PageUp' });
    assert.equal(down.defaultPrevented, true, 'the player moved the playhead itself');
  }
  assert.equal(player.position, at + 1, 'it moved over the violation');
  assert.equal(assertive.textContent, '', 'no violation while the key is held');
  assert.equal(polite.textContent, before, 'no step either');
  scrub.fire('keyup', { key: 'PageUp' });
  assert.match(assertive.textContent, /^[^:]+: violated\./);
  assert.match(polite.textContent, /^Step /);
  // Back over it with Page Down: armed again, said once on release only.
  assertive.textContent = '';
  for (let i = 0; i <= at; i++) scrub.fire('keydown', { key: 'PageDown' });
  assert.equal(assertive.textContent, '');
  scrub.fire('keyup', { key: 'PageDown' });
  assert.equal(assertive.textContent, '', 'going back announces no violation');
  for (let i = 0; i <= at; i++) scrub.fire('keydown', { key: 'PageUp' });
  assert.equal(assertive.textContent, '');
  scrub.fire('keyup', { key: 'PageUp' });
  assert.match(assertive.textContent, /^[^:]+: violated\./);
  // A plain key elsewhere does not mark scrubbing: a step played by the transport is said at once.
  const next = ui(host).control('next');
  player.seek(0);
  next.fire('click');
  assert.match(polite.textContent, /^Step 1 /);
  live.destroy();
});

void test('a one-step run says "1 step", the page keeps no inert scroll padding, motion="full" resets', () => {
  const doc = new UiDocument();
  const host = doc.createElement('sd-player');
  const player = new Player();
  player.load({ trace: pingTrace(1) });
  assert.equal(player.stepCount, 1);
  const t = createTranscript({
    document: htmlDoc(doc),
    host: html(host),
    player,
    content: () => undefined,
    shown: () => 0,
  });
  t.open(null);
  assert.match(ui(t.element).find((e) => e.tagName === 'P')?.textContent ?? '', /^1 step\. /);
  const a11y = readFileSync(new URL('../../src/styles/a11y.css', import.meta.url), 'utf8');
  assert.doesNotMatch(a11y, /scroll-padding/, 'card.css owns the root padding');
  const motion = readFileSync(new URL('../../../tokens/src/motion.css', import.meta.url), 'utf8');
  assert.match(motion, /\[data-motion='full'\]\s*\{[^}]*--ls-motion-quick: 240ms/);
  assert.match(motion, /\[data-motion='full'\]\s*\{[^}]*--ls-motion-travel-max: 900ms/);
});

// ---- #237 review follow-ups ----

/** The trace with its first violation checked a second time, still violated, as its last event. */
function violatedTwice(): Trace {
  const trace = clone(example('duplicate-without-key.json'));
  const events = trace.events as unknown as {
    seq: number;
    kind: string;
    payload: { status?: string };
  }[];
  const first = events.find((e) => e.kind === 'invariant' && e.payload.status === 'violated');
  assert.ok(first);
  const last = events.at(-1) as unknown as { t: number };
  events.push({ ...clone(first), seq: events.length, t: last.t } as never);
  return trace;
}

void test('a violated-to-violated check is not a new violation (INV-8)', () => {
  const trace = violatedTwice();
  const doc = new UiDocument();
  const host = doc.createElement('sd-player');
  const clock = new FakeTimeline();
  const player = new Player({
    renderer: new RecordingRenderer(clock),
    driver: createWaapiDriver({ clock: clock.clock }),
  });
  const live = mountLive({
    document: htmlDoc(doc),
    host: html(host),
    player,
    content: () => undefined,
  });
  player.load({ trace });
  const timeline = player.timeline;
  assert.ok(timeline);
  const counts = timeline.steps.map((_, i) => violationsIn(timeline, i).length);
  assert.equal(
    counts.reduce((a, b) => a + b, 0),
    1,
    'the repeat is not listed',
  );
  const said: string[] = [];
  const region = ui(live.assertive);
  for (let p = 1; p <= player.stepCount; p++) {
    player.seek(p);
    if (region.textContent !== '' && said.at(-1) !== clean(region.textContent))
      said.push(clean(region.textContent));
  }
  assert.equal(said.length, 1, said.join(' | '));
});

void test('the assertive alert is cleared by a seek back before the violation (#187)', () => {
  const s = liveSetup('duplicate-without-key.json', null);
  s.player.seek(s.player.stepCount);
  assert.match(s.assertive.textContent, /violated\./);
  s.player.seek(0);
  assert.equal(s.assertive.textContent, '', 'no stale violation after going back');
  s.player.seek(s.player.stepCount);
  assert.match(s.assertive.textContent, /violated\./, 'announced again on the way forward');
});

void test('the transcript sentence of a money violation keeps the "+" of INV-5', () => {
  const t = byName('duplicate-without-key');
  const events = t.checked.trace.events.filter(
    (e) => e.kind === 'invariant' && e.payload.status === 'violated',
  );
  assert.ok(events.length > 0);
  for (const e of events) {
    const sentence = sentenceFor(t, e);
    assert.match(
      sentence?.text ?? '',
      /expected [\d\u202f.]+ [A-Z]{3} \(\+[\d\u202f.]+ [A-Z]{3}\)\.$/,
    );
    // The same words as the bar and the alert.
    assert.equal(
      sentence?.text,
      violationsIn(
        t,
        t.steps.findIndex((s) => e.seq >= s.first && e.seq < s.end),
      )[0]?.text,
    );
  }
  let seen = 0;
  for (const c of cases())
    for (const e of c.timeline.checked.trace.events) {
      if (e.kind !== 'invariant' || e.payload.status !== 'violated') continue;
      if ('qty' in e.payload.measured) continue;
      seen++;
      assert.match(
        sentenceFor(c.timeline, e)?.text ?? '',
        /\(\+[\d\u202f.]+ [A-Z]{3}\)\.$/,
        c.name,
      );
    }
  assert.ok(seen > 0);
});

void test('node names, zone labels and stamps take the system text colour in forced colours (#187)', () => {
  const css = readFileSync(new URL('../../src/styles/a11y.css', import.meta.url), 'utf8');
  const block = /@media \(forced-colors: active\) \{([\s\S]*)\n\}/.exec(css)?.[1] ?? '';
  assert.match(block, /\.ls-node__name[^{]*\{[^}]*fill: CanvasText;/);
  assert.match(block, /\.ls-node__box\s*\{[^}]*fill: Canvas;/);
  // A zone label sits on the system canvas: its band keeps no theme fill (ID-11, A11Y-32).
  assert.match(block, /\.ls-zone__band\s*\{[^}]*fill: none;/);
  // The text of a store's table sits on the box's Canvas too.
  assert.match(block, /\.ls-row__mark\s*\{[^}]*fill: none;/);
  assert.match(block, /\.ls-table__head,\s*\.ls-row \.ls-table__cell\s*\{[^}]*fill: CanvasText;/);
  assert.match(block, /\.ls-scene \.ls-row > \.ls-table__glyph\s*\{[^}]*color: CanvasText;/);
  // It must win over the ink of a line on a mark, `.ls-row__mark ~ .ls-row__strike`.
  assert.match(block, /\.ls-scene \.ls-row > line,[^{]*\{[^}]*stroke: CanvasText;/);
  // The ring behind a stamp number takes the system canvas too: CanvasText on the card fill is
  // white on white under a dark palette with the Sheet theme.
  assert.match(block, /\.ls-stamp__ring\s*\{[^}]*fill: Canvas;[^}]*stroke: CanvasText;/);
});
