// The transport bar and key map (P0-25): each key maps to its action, keys do nothing outside
// the player or with the setting off, 1 to 9 clamp to the step count, nothing is bound on the
// page, and pausing, scrubbing and restarting leave the player idle.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWaapiDriver } from '../../src/anim/waapi-driver.ts';
import { Player } from '../../src/player/player.ts';
import { PlayerSettings, singleKeyFromAttribute } from '../../src/settings.ts';
import {
  KEY_LIST,
  actionForKey,
  controlOwnsKey,
  isTextTarget,
  type CameraKey,
} from '../../src/transport/keymap.ts';
import { mountTransport } from '../../src/transport/transport.ts';
import { FakeTimeline, RecordingRenderer, clone, example, flush, lesson } from '../helpers.ts';
import { UiDocument, UiElement, html, htmlDoc, ui } from '../ui-fake.ts';

function setup(options: { singleKey?: boolean; onCamera?: (key: CameraKey) => boolean } = {}) {
  const doc = new UiDocument();
  const host = doc.createElement('sd-player');
  const outside = doc.createElement('div');
  const clock = new FakeTimeline();
  const player = new Player({
    renderer: new RecordingRenderer(clock),
    driver: createWaapiDriver({ clock: clock.clock }),
  });
  player.load({ trace: example('idempotent-retry.json'), lesson: lesson('b1-lesson.json') });
  const settings = new PlayerSettings({ singleKeyShortcuts: options.singleKey ?? true });
  let transcripts = 0;
  const transport = mountTransport({
    document: htmlDoc(doc),
    host: html(host),
    player,
    settings,
    title: (index) => `Title ${String(index + 1)}`,
    onTranscript: () => {
      transcripts += 1;
    },
    ...(options.onCamera ? { onCamera: options.onCamera } : {}),
  });
  return {
    doc,
    host,
    outside,
    clock,
    player,
    settings,
    transport,
    bar: ui(transport.element),
    transcripts: () => transcripts,
  };
}

const key = (target: UiElement, k: string, init: Record<string, unknown> = {}) =>
  target.fire('keydown', { key: k, ...init });

void test('each key maps to its action', () => {
  const cases: [string, unknown][] = [
    ['ArrowRight', { type: 'next' }],
    ['ArrowLeft', { type: 'previous' }],
    [' ', { type: 'toggle' }],
    ['Home', { type: 'restart' }],
    ['End', { type: 'last' }],
    ['1', { type: 'jump', step: 1 }],
    ['9', { type: 'jump', step: 9 }],
    ['t', { type: 'transcript' }],
    ['T', { type: 'transcript' }],
    ['?', { type: 'keys' }],
    ['f', { type: 'reserved', name: 'faults' }],
    ['C', { type: 'reserved', name: 'compare' }],
    ['i', { type: 'reserved', name: 'inspect' }],
    ['I', { type: 'reserved', name: 'inspect' }],
    ['w', { type: 'full' }],
    ['W', { type: 'full' }],
    ['0', { type: 'reserved', name: 'fit' }],
    ['+', { type: 'reserved', name: 'in' }],
    ['=', { type: 'reserved', name: 'in' }],
    ['-', { type: 'reserved', name: 'out' }],
    ['/', { type: 'reserved', name: 'search' }],
  ];
  for (const [k, action] of cases) assert.deepEqual(actionForKey({ key: k }), action, k);
  // The browser's own zoom keys keep working (A11Y-21, WCAG 1.4.4).
  for (const k of ['0', '+', '=', '-']) {
    assert.equal(actionForKey({ key: k, ctrlKey: true }), null, k);
    assert.equal(actionForKey({ key: k, metaKey: true }), null, k);
  }
  assert.deepEqual(actionForKey({ key: '+', shiftKey: true }), { type: 'reserved', name: 'in' });
  assert.equal(actionForKey({ key: 'ArrowRight', ctrlKey: true }), null, 'a chord is not ours');
  assert.equal(actionForKey({ key: 't', metaKey: true }), null);
  // Shift with an arrow pans the camera, in the four ways; no chord of the browser does (A11Y-21).
  for (const k of ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown']) {
    assert.deepEqual(actionForKey({ key: k, shiftKey: true }), { type: 'reserved', name: k });
    assert.equal(actionForKey({ key: k, shiftKey: true, ctrlKey: true }), null, k);
  }
  assert.equal(actionForKey({ key: 'ArrowUp' }), null, 'the page scrolls');
  assert.ok(KEY_LIST.length >= 17);
});

void test('keys step, play, restart and jump from inside the player', async () => {
  const s = setup();
  const target = s.host;
  assert.equal(key(target, 'ArrowRight').defaultPrevented, true);
  s.clock.advance(60_000);
  await flush();
  assert.equal(s.player.position, 1);
  key(target, 'ArrowLeft');
  assert.equal(s.player.position, 0);
  key(target, 'End');
  assert.equal(s.player.position, s.player.stepCount);
  key(target, 'Home');
  assert.equal(s.player.position, 0);
  key(target, '3');
  assert.equal(s.player.position, 3);
  key(target, ' ');
  assert.equal(s.player.status, 'playing');
  key(target, ' ');
  assert.equal(s.player.status, 'paused');
  key(target, 't');
  assert.equal(s.transcripts(), 1);
  // Reserved keys are registered and do nothing yet.
  const f = key(target, 'f');
  assert.equal(f.defaultPrevented, false);
  assert.equal(key(target, '0').defaultPrevented, false, 'a page with no camera');
});

void test('the camera keys call the page, and are used only when the view changes', () => {
  const asked: string[] = [];
  const s = setup({
    onCamera: (k) => {
      asked.push(k);
      return k !== 'out';
    },
  });
  assert.equal(key(s.host, '0').defaultPrevented, true);
  assert.equal(key(s.host, '+').defaultPrevented, true);
  assert.equal(key(s.host, '-').defaultPrevented, false);
  assert.deepEqual(asked, ['fit', 'in', 'out']);
});

void test('1 to 9 clamp to the step count', () => {
  const s = setup();
  const n = s.player.stepCount;
  assert.ok(n > 0 && n < 9, 'the fixture is short enough to test the clamp');
  key(s.host, '9');
  assert.equal(s.player.position, n);
  key(s.host, '1');
  assert.equal(s.player.position, 1);
});

void test('keys do nothing when focus is outside the player', () => {
  const s = setup();
  const before = s.player.position;
  key(s.outside, 'ArrowRight');
  key(s.outside, '5');
  assert.equal(s.player.position, before);
  assert.equal(
    s.doc.bound.every((b) => b.target !== 'DOCUMENT' && b.target !== 'WINDOW'),
    true,
  );
});

void test('keys do nothing with the setting off, and the setting is live', () => {
  const s = setup({ singleKey: false });
  assert.equal(key(s.host, 'ArrowRight').defaultPrevented, false);
  key(s.host, '4');
  key(s.host, 't');
  key(s.host, '?');
  assert.equal(s.player.position, 0);
  assert.equal(s.transcripts(), 0);
  assert.equal(s.transport.keyDialog.isOpen, false);
  // Controls still work with the setting off.
  s.bar.control('next').fire('click');
  assert.equal(s.player.status, 'playing');
  s.settings.singleKeyShortcuts = true;
  key(s.host, 'Home');
  assert.equal(s.player.position, 0);
});

void test('a text field, a button and the scrubber keep their own keys', () => {
  const s = setup();
  const field = s.doc.createElement('input');
  field.setAttribute('type', 'text');
  s.host.appendChild(field);
  assert.equal(isTextTarget(html(field)), true);
  key(field, 'ArrowRight');
  key(field, '5');
  key(field, 't');
  assert.equal(s.player.position, 0);
  assert.equal(s.transcripts(), 0);
  // Space on a button is the button's click, not a second toggle.
  const play = s.bar.control('play');
  assert.equal(key(play, ' ').defaultPrevented, false);
  assert.equal(s.player.status, 'paused');
  // The scrubber owns the arrows and Home and End (A11Y-23).
  const scrub = s.bar.control('scrubber');
  key(scrub, 'ArrowRight');
  key(scrub, 'End');
  assert.equal(s.player.position, 0);
  // Other shortcuts still work from the scrubber.
  key(scrub, '2');
  assert.equal(s.player.position, 2);
});

void test('the bar: labels, names, scrubber, speed and states', async () => {
  const s = setup();
  const bar = s.bar;
  assert.equal(bar.getAttribute('role'), 'group');
  for (const name of ['restart', 'back', 'play', 'next']) {
    assert.ok(bar.control(name).textContent.length > 0, `${name} has a visible label`);
    assert.equal(bar.control(name).tagName, 'BUTTON');
  }
  const scrub = bar.control('scrubber');
  assert.equal(scrub.tagName, 'INPUT');
  assert.equal(scrub.getAttribute('type'), 'range');
  assert.ok(scrub.getAttribute('aria-label'));
  assert.equal(scrub.getAttribute('max'), String(s.player.stepCount));
  assert.equal(bar.control('back').getAttribute('aria-disabled'), 'true');
  scrub.value = '2';
  scrub.fire('input');
  assert.equal(s.player.position, 2);
  assert.equal(
    scrub.getAttribute('aria-valuetext'),
    `Step 2 of ${String(s.player.stepCount)}: Title 2`,
  );
  assert.equal(bar.control('back').getAttribute('aria-disabled'), 'false');
  bar.control('speed-2').fire('click');
  assert.equal(s.player.speed, 2);
  assert.equal(bar.control('speed-2').getAttribute('aria-pressed'), 'true');
  assert.equal(bar.control('speed-1').getAttribute('aria-pressed'), 'false');
  bar.control('speed-0.5').fire('click');
  assert.equal(s.player.speed, 0.5);
  bar.control('play').fire('click');
  assert.equal(bar.control('play').textContent, 'Pause');
  bar.control('play').fire('click');
  assert.equal(bar.control('play').textContent, 'Play');
  bar.control('next').fire('click');
  s.clock.advance(60_000);
  await flush();
  assert.equal(s.player.position, 3);
  bar.control('restart').fire('click');
  assert.equal(s.player.position, 0);
  s.transport.run({ type: 'last' });
  assert.equal(bar.control('play').textContent, 'Replay');
  assert.equal(bar.control('next').getAttribute('aria-disabled'), 'true');
  bar.control('play').fire('click');
  assert.equal(s.player.status, 'playing', 'Replay starts again from the first step');
});

const stops = (bar: UiElement): UiElement[] => {
  const all = (e: UiElement): UiElement[] => [e, ...e.children.flatMap(all)];
  return all(bar).filter((e) => e.getAttribute('data-step') !== null);
};

void test('the route: one stop per step, one slider, and a stop seeks to its step (LSN-5)', () => {
  const s = setup();
  const list = stops(s.bar);
  assert.equal(list.length, s.player.stepCount);
  const at = (): (string | null)[] => list.map((e) => e.getAttribute('data-at'));
  assert.equal(at()[0], 'now', 'before the first play the card shows step 1');
  list[2]?.children[0]?.fire('click');
  assert.equal(s.player.position, 3);
  assert.deepEqual(at().slice(0, 4), ['done', 'done', 'now', null]);
  // The stops are pointer targets only: hidden from assistive technology, and no tab stops.
  const parts = s.bar.find((e) => e.getAttribute('class') === 'ls-route-parts');
  assert.equal(parts?.getAttribute('aria-hidden'), 'true');
  assert.ok(list.every((e) => e.tagName === 'SPAN' && e.getAttribute('tabindex') === null));
  // Each part is named once, in the order of the lesson.
  const names: (string | undefined)[] = parts.children.map((g) => g.children[0]?.textContent);
  const order = (s.player.lesson?.steps ?? []).map((step) => step.part as string);
  assert.deepEqual(
    names,
    order.filter((p, i) => p !== order[i - 1]).map((p) => (p === 'when-not' ? 'when not' : p)),
  );
});

void test('"More" opens and closes by keyboard and gives focus back (LSN-6)', () => {
  const s = setup();
  const more = s.bar.control('more');
  const { panel } = s.transport.menu;
  const isOpen = (): boolean => panel.getAttribute('hidden') === null;
  assert.equal(isOpen(), false);
  more.fire('click');
  assert.equal(isOpen(), true);
  assert.equal(more.getAttribute('aria-expanded'), 'true');
  assert.ok(s.doc.activeElement === ui(panel), 'focus moves into the panel');
  assert.equal(key(ui(panel), 'Escape').defaultPrevented, true);
  assert.equal(isOpen(), false);
  assert.ok(s.doc.activeElement === more);
  // Focus that goes to another control closes it and stays there.
  more.fire('click');
  ui(panel).fire('focusout', { relatedTarget: s.bar.control('next') });
  assert.equal(isOpen(), false);
  // An entry closes the panel before it acts, so what it opens gives focus back to "More".
  more.fire('click');
  s.bar.control('transcript-entry').fire('click');
  assert.equal(isOpen(), false);
  assert.equal(s.transcripts(), 1);
  assert.ok(s.doc.activeElement === more);
});

void test('Escape puts a tooltip away until focus moves (A11Y-14)', () => {
  const s = setup();
  key(s.bar.control('restart'), 'Escape');
  assert.equal(s.bar.getAttribute('data-tips'), 'off');
  s.bar.control('back').fire('focusin');
  assert.equal(s.bar.getAttribute('data-tips'), null);
});

void test('the key list opens with ? and returns focus to its opener on close', () => {
  const s = setup();
  const more = s.bar.control('more');
  key(s.host, '?');
  const dialog = s.transport.keyDialog;
  assert.equal(dialog.isOpen, true);
  assert.equal(ui(dialog.element).open, true);
  const rows = ui(dialog.element).find((e) => e.tagName === 'TABLE');
  assert.ok(rows);
  assert.equal(rows.children.length, KEY_LIST.length + 2, 'caption, header and one row per key');
  // While the dialog is open the player's other keys are quiet.
  key(ui(dialog.element), 'ArrowRight');
  assert.equal(s.player.position, 0);
  key(ui(dialog.element), 'Escape');
  assert.equal(dialog.isOpen, false);
  assert.ok(s.doc.activeElement === more, 'the button of the menu that holds the entry');
  // The entry of the menu opens it too, and Close leaves it.
  more.fire('click');
  s.bar.control('keys').fire('click');
  assert.equal(dialog.isOpen, true);
  ui(dialog.element).control('close').fire('click');
});

void test('listeners bind only inside the player and are released on destroy', () => {
  const s = setup();
  assert.equal(s.host.listenerCount('keydown'), 1);
  assert.ok(s.doc.bound.length > 0);
  assert.equal(
    s.doc.bound.some((b) => /^(DOCUMENT|WINDOW|BODY|HTML)$/.test(b.target)),
    false,
  );
  s.transport.destroy();
  assert.equal(s.host.listenerCount('keydown'), 0);
});

void test('the route watches its width only while the deck is in the document', () => {
  const g = globalThis as { ResizeObserver?: unknown };
  let observed: unknown[] = [];
  g.ResizeObserver = class {
    observe(target: unknown) {
      observed.push(target);
    }
    disconnect() {
      observed = [];
    }
  };
  try {
    const s = setup();
    assert.equal(observed.length, 0, 'not before the deck is in the document');
    s.transport.watch(true);
    assert.equal(observed.length, 2);
    // The player leaves the document, then comes back.
    s.transport.watch(false);
    assert.equal(observed.length, 0);
    s.transport.watch(true);
    s.transport.watch(true);
    assert.equal(observed.length, 2, 'never twice');
    s.transport.destroy();
    assert.equal(observed.length, 0);
  } finally {
    delete g.ResizeObserver;
  }
});

void test('the setting reads its attribute: only off turns it off', () => {
  assert.equal(singleKeyFromAttribute(null), true);
  assert.equal(singleKeyFromAttribute(''), true);
  assert.equal(singleKeyFromAttribute('on'), true);
  assert.equal(singleKeyFromAttribute('off'), false);
  assert.equal(singleKeyFromAttribute('False'), false);
  const s = new PlayerSettings();
  let calls = 0;
  const off = s.subscribe(() => {
    calls += 1;
  });
  s.singleKeyShortcuts = false;
  s.singleKeyShortcuts = false;
  off();
  s.singleKeyShortcuts = true;
  assert.equal(calls, 1);
});

void test('pause, scrub and restart leave the player idle (no timer, no running animation)', async () => {
  const s = setup();
  const timers = { n: 0 };
  const real = { st: globalThis.setTimeout, si: globalThis.setInterval };
  Object.assign(globalThis, {
    setTimeout: () => ((timers.n += 1), 0),
    setInterval: () => ((timers.n += 1), 0),
  });
  try {
    s.transport.run({ type: 'toggle' });
    s.clock.advance(100);
    s.transport.run({ type: 'toggle' });
    assert.equal(s.clock.count('running'), 0, 'paused: nothing running');
    const scrub = s.bar.control('scrubber');
    scrub.value = '3';
    scrub.fire('input');
    s.transport.run({ type: 'restart' });
    await flush();
    assert.equal(s.clock.count('running'), 0);
    assert.equal(timers.n, 0);
  } finally {
    Object.assign(globalThis, { setTimeout: real.st, setInterval: real.si });
  }
});

void test('the key list matches the design language and the player architecture', () => {
  const rowsOf = (file: string, heading: string): string[][] => {
    const text = readFileSync(new URL(`../../../../docs/${file}`, import.meta.url), 'utf8');
    const at = text.indexOf(heading);
    assert.ok(at >= 0, `${file} has ${heading}`);
    const lines = text.slice(at).split('\n').slice(1);
    const out: string[][] = [];
    let started = false;
    for (const line of lines) {
      if (!line.startsWith('|')) {
        if (started) break;
        continue;
      }
      started = true;
      const cells = line
        .split('|')
        .slice(1, -1)
        .map((c) => c.trim());
      if (/^[-\s]+$/.test(cells.join('')) || cells[0] === 'Key') continue;
      out.push(cells);
    }
    return out;
  };
  const expected = KEY_LIST.map((r) => [r.key, r.action, r.scope]);
  // R24: the scrubber's arrows move one step until event positions exist.
  const planned = rowsOf('design-language.md', '### Key map').map((r) =>
    r[0] === 'Left, Right arrow' ? [r[0], 'Move by one step', r[2]] : r,
  );
  assert.deepEqual(planned, expected);
  assert.deepEqual(rowsOf('player-architecture.md', '### Key map'), expected);
});

void test('Page Up and Page Down on the scrubber move one step, in a lesson of 20 or more steps', () => {
  const trace = clone(example('toy-request-response.json'));
  const events: Record<string, unknown>[] = [
    { seq: 0, t: 0, kind: 'marker', actor: 'client', marker: 'm-0', payload: {} },
  ];
  for (let i = 1; i < 25; i++) {
    events.push({
      seq: i,
      t: i,
      kind: 'marker',
      actor: 'client',
      marker: `m-${String(i)}`,
      payload: {},
    });
  }
  const doc = new UiDocument();
  const host = doc.createElement('sd-player');
  const player = new Player();
  player.load({ trace: { ...trace, events } as never });
  assert.ok(player.stepCount >= 20);
  const transport = mountTransport({
    document: htmlDoc(doc),
    host: html(host),
    player,
    settings: new PlayerSettings(),
  });
  const scrub = ui(transport.element).control('scrubber');
  player.seek(10);
  assert.equal(scrub.fire('keydown', { key: 'PageUp' }).defaultPrevented, true);
  assert.equal(player.position, 11);
  scrub.fire('keydown', { key: 'PageDown' });
  scrub.fire('keydown', { key: 'PageDown' });
  assert.equal(player.position, 9);
  player.seek(0);
  scrub.fire('keydown', { key: 'PageDown' });
  assert.equal(player.position, 0);
});

void test('the key dialog id uses a prefix and the ? key returns focus to the focused control', () => {
  const s = setup();
  const next = s.bar.control('next');
  key(next, '?');
  assert.equal(s.transport.keyDialog.isOpen, true);
  const id = ui(s.transport.keyDialog.element).getAttribute('aria-labelledby');
  assert.match(id ?? '', /^ls-key-dialog-title-\d+$/);
  key(ui(s.transport.keyDialog.element), 'Escape');
  assert.equal(s.doc.activeElement, next);
});

void test('keymap edges: Back is one step, chords and text fields are left alone, a held key repeats nothing', () => {
  const s = setup();
  s.player.seek(5);
  key(s.host, 'ArrowLeft');
  assert.equal(s.player.position, 4, 'Back moves one step');
  key(s.host, 'ArrowRight', { altKey: true });
  key(s.host, 'ArrowLeft', { shiftKey: true });
  key(s.host, 'ArrowLeft', { ctrlKey: true });
  assert.equal(s.player.position, 4, 'Alt, Shift and Ctrl chords are not ours');
  for (const [tag, attrs] of [
    ['textarea', {}],
    ['div', { contenteditable: 'true' }],
    ['select', {}],
    ['input', { type: 'search' }],
  ] as const) {
    const el = s.doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    s.host.appendChild(el);
    key(el, 'ArrowLeft');
    key(el, '2');
    assert.equal(s.player.position, 4, `${tag} keeps its keys`);
  }
  assert.equal(controlOwnsKey({ tagName: 'INPUT', getAttribute: () => 'range' }, 'PageUp'), true);
  assert.equal(controlOwnsKey({ tagName: 'INPUT', getAttribute: () => 'range' }, 'PageDown'), true);
  const range = { tagName: 'INPUT', getAttribute: () => 'range' };
  for (const k of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'])
    assert.equal(controlOwnsKey(range, k), true, k);
  assert.equal(controlOwnsKey(range, 't'), false);
  // While the key list is open the player's other keys are quiet.
  key(s.host, '?');
  key(s.host, 'ArrowLeft');
  key(s.host, '1');
  assert.equal(s.player.position, 4);
  s.transport.keyDialog.close();
  // A held key does not toggle, restart or open the transcript again.
  key(s.host, ' ', { repeat: true });
  assert.equal(s.player.status, 'paused');
  key(s.host, 'Home', { repeat: true });
  assert.equal(s.player.position, 4);
  key(s.host, 't', { repeat: true });
  assert.equal(s.transcripts(), 0);
  key(s.host, 't');
  assert.equal(s.transcripts(), 1);
});

void test('the replay button is disabled before the first step and enabled once one has begun', () => {
  const s = setup();
  const replay = s.bar.querySelector('[data-control="replay"]');
  const off = (): string | null | undefined => replay?.getAttribute('aria-disabled');
  assert.equal(off(), 'true');
  // While the first step plays, and when it is paused in the middle, R has a step to replay.
  key(s.host, 'ArrowRight');
  assert.equal(off(), 'false');
  s.player.pause();
  assert.equal(s.player.position, 0);
  assert.equal(off(), 'false');
  s.player.seek(0);
  assert.equal(off(), 'true');
  s.player.seek(1);
  assert.equal(off(), 'false');
});
