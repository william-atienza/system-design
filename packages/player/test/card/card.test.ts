// The step card, state diff and checklist (P0-26): six card types with their labels, a diff
// list for the toy trace, a checklist that ticks in order and resets, and prose built from DOM
// nodes only.
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createWaapiDriver } from '../../src/anim/waapi-driver.ts';
import { mountCardPanel, type OutcomeDetail } from '../../src/card/panel.ts';
import { safeHref } from '../../src/card/prose.ts';
import { afterComma, stateDiff } from '../../src/card/state-diff.ts';
import { renderStepCard } from '../../src/card/step-card.ts';
import { tickedOutcomes } from '../../src/card/checklist.ts';
import { CARD_STYLES, type CardContent, type CardType } from '../../src/card/types.ts';
import { Player } from '../../src/player/player.ts';
import { buildTimeline } from '../../src/scheduler/timeline.ts';
import type { Trace } from '../../src/types/index.ts';
import { PlayerSettings } from '../../src/settings.ts';
import { mountTransport } from '../../src/transport/transport.ts';
import { FakeTimeline, RecordingRenderer, example, flush, lesson } from '../helpers.ts';
import { UiDocument, UiElement, html, htmlDoc, ui } from '../ui-fake.ts';

const content: CardContent = {
  steps: {
    ask: {
      title: 'The app asks for a balance',
      body: [
        {
          kind: 'paragraph',
          children: [
            { kind: 'text', text: 'One request, ' },
            { kind: 'strong', children: [{ kind: 'text', text: 'one reply' }] },
            { kind: 'text', text: '. <script>alert(1)</script>' },
          ],
        },
      ],
    },
    answer: { title: 'The service answers', body: [] },
    received: { title: 'The app has its answer', body: [] },
  },
  outcomes: [
    { id: 'o-ask', text: 'Name the two actors of a request.', step: 'ask' },
    { id: 'o-answer', text: 'Say what the reply carries.', step: 'answer' },
    { id: 'o-done', text: 'Check the result from the trace.', step: 'received' },
  ],
};

function setup(options: { content?: CardContent; onTranscript?: () => void } = {}) {
  const doc = new UiDocument();
  const host = doc.createElement('sd-player');
  const clock = new FakeTimeline();
  const player = new Player({
    renderer: new RecordingRenderer(clock),
    driver: createWaapiDriver({ clock: clock.clock }),
  });
  const ticks: OutcomeDetail[] = [];
  const panel = mountCardPanel({
    document: htmlDoc(doc),
    host: html(host),
    player,
    content: options.content ?? content,
    ...(options.onTranscript ? { onTranscript: options.onTranscript } : {}),
    onOutcome: (d) => ticks.push(d),
  });
  player.load({ trace: example('toy-request-response.json'), lesson: lesson('toy-lesson.json') });
  const el = ui(panel.element);
  return { doc, host, clock, player, panel, el, ticks };
}

const texts = (el: UiElement, pred: (e: UiElement) => boolean): string[] => {
  const out: string[] = [];
  const walk = (e: UiElement): void => {
    if (pred(e)) out.push(e.textContent);
    for (const c of e.children) walk(c);
  };
  walk(el);
  return out;
};

void test('each of the six card types renders its label, rule and title', () => {
  const doc = new UiDocument();
  const types = Object.keys(CARD_STYLES) as CardType[];
  assert.equal(types.length, 6);
  for (const type of types) {
    const root = doc.createElement('article');
    renderStepCard(
      htmlDoc(doc),
      html(root),
      { type, prose: { title: `Title of ${type}`, body: [] }, number: 1, count: 3 },
      'ls-',
    );
    const label = root.find((e) => e.getAttribute('class') === 'ls-card-label');
    assert.ok(label);
    assert.equal(label.textContent, CARD_STYLES[type].label, 'the label is text, not colour');
    assert.equal(root.getAttribute('data-card'), type);
    assert.equal(root.getAttribute('data-rule'), CARD_STYLES[type].rule);
    assert.equal(root.find((e) => e.tagName === 'H3')?.textContent, `Title of ${type}`);
    const glyph = root.find((e) => e.getAttribute('class')?.startsWith('ls-glyph') === true);
    assert.equal(glyph !== null, CARD_STYLES[type].glyph !== null);
  }
  // Only FAILURE uses a state colour (CARD-3): its rule is the one that says `failed`.
  assert.deepEqual(
    types.filter((t) => CARD_STYLES[t].rule.includes('failed')),
    ['failure'],
  );
});

void test('prose is built from nodes with textContent: markup stays text', () => {
  const s = setup();
  const text = s.el.textContent;
  assert.match(text, /<script>alert\(1\)<\/script>/);
  assert.equal(
    s.el.find((e) => e.tagName === 'SCRIPT'),
    null,
  );
  assert.equal(s.el.find((e) => e.tagName === 'STRONG')?.textContent, 'one reply');
  assert.equal(safeHref('https://example.org/a'), 'https://example.org/a');
  assert.equal(safeHref('mailto:a@b.example'), 'mailto:a@b.example');
  assert.equal(safeHref('/docs/x'), '/docs/x');
  assert.equal(safeHref('javascript:alert(1)'), null);
  assert.equal(safeHref('java\tscript:alert(1)'), null);
  assert.equal(safeHref('//evil.example'), null);
  assert.equal(safeHref('data:text/html,x'), null);
});

void test('the card follows the step: first frame, playing, seek', async () => {
  const s = setup();
  const title = () => s.el.find((e) => e.tagName === 'H3')?.textContent;
  assert.equal(title(), 'The app asks for a balance');
  assert.equal(s.el.find((e) => e.tagName === 'ARTICLE')?.getAttribute('data-card'), 'situation');
  void s.player.step();
  assert.equal(title(), 'The app asks for a balance');
  s.clock.advance(60_000);
  await flush();
  s.player.seek(2);
  assert.equal(title(), 'The service answers');
  assert.equal(s.el.find((e) => e.tagName === 'ARTICLE')?.getAttribute('data-card'), 'mechanism');
  s.player.seek(3);
  assert.equal(title(), 'The app has its answer');
  s.player.seek(0);
  assert.equal(title(), 'The app asks for a balance');
});

void test('the state diff for the toy trace', () => {
  const s = setup();
  const timeline = s.player.timeline;
  assert.ok(timeline);
  const lines = [0, 1, 2].map((i) => stateDiff(timeline, i).map((l) => `${l.glyph}|${l.text}`));
  assert.deepEqual(lines, [
    [
      'chevron|Mobile app sends get balance to Balance service.',
      'chevron|Balance service changes from idle to working.',
      'chevron|Balance service changes from working to idle.',
    ],
    ['chevron|Balance service sends balance to Mobile app.'],
    [],
  ]);
});

void test('the state diff lists rows, values, entries and states with shared formatting', () => {
  const player = new Player();
  player.load({ trace: example('idempotent-retry.json'), lesson: lesson('b1-lesson.json') });
  const timeline = player.timeline;
  assert.ok(timeline);
  const all = timeline.steps.flatMap((s) => stateDiff(timeline, s.index));
  const kinds = new Set(all.map((l) => l.kind));
  for (const k of ['message', 'row-added', 'entry', 'invariant'])
    assert.ok(kinds.has(k as never), k);
  const entry = all.find((l) => l.kind === 'entry');
  assert.match(entry?.text ?? '', /posts (Dr|Cr) [\d.\s\u202f]+ [A-Z]{3} to /);
  assert.ok(
    all.every((l) => !/\bNaN\b|[£$€]/.test(l.text)),
    'no symbol, no number',
  );
});

void test('the diff is cut at six lines and the rest is counted', () => {
  const s = setup({ onTranscript: () => undefined });
  const player = new Player();
  player.load({ trace: example('idempotent-retry.json'), lesson: lesson('b1-lesson.json') });
  const timeline = player.timeline;
  assert.ok(timeline);
  const longest = timeline.steps.map((st) => stateDiff(timeline, st.index).length);
  assert.ok(Math.max(...longest) > 0);
  // A synthetic check of the cut through the panel: the toy step has one line, no "more".
  s.player.seek(1);
  assert.equal(texts(s.el, (e) => e.getAttribute('class') === 'ls-diff-more')[0], '');
});

void test('the checklist ticks in order, resets on restart and emits events', async () => {
  const s = setup();
  const box = (id: string) => s.el.find((e) => e.getAttribute('data-outcome') === id);
  const state = () =>
    ['o-ask', 'o-answer', 'o-done'].map((id) => box(id)?.getAttribute('aria-checked'));
  assert.deepEqual(state(), ['false', 'false', 'false']);
  assert.equal(box('o-ask')?.getAttribute('role'), 'checkbox');
  assert.equal(box('o-ask')?.getAttribute('aria-readonly'), 'true');
  for (let i = 0; i < 3; i++) {
    void s.player.step();
    s.clock.advance(60_000);
    await flush();
    assert.deepEqual(
      state(),
      ['o-ask', 'o-answer', 'o-done'].map((_, n) => String(n <= i)),
      `after step ${String(i + 1)}`,
    );
  }
  assert.deepEqual(
    s.ticks.map((t) => `${t.id}:${String(t.done)}`),
    ['o-ask:true', 'o-answer:true', 'o-done:true'],
  );
  s.player.seek(0);
  assert.deepEqual(state(), ['false', 'false', 'false'], 'restart resets');
  assert.deepEqual(
    s.ticks.slice(3).map((t) => `${t.id}:${String(t.done)}`),
    ['o-ask:false', 'o-answer:false', 'o-done:false'],
  );
  s.player.seek(2);
  assert.deepEqual(state(), ['true', 'true', 'false'], 'a seek ticks the steps before it');
});

void test('tickedOutcomes ignores a step the timeline does not hold', () => {
  const s = setup();
  const set = tickedOutcomes([{ id: 'x', text: 'x', step: 'no-such-step' }], s.player.timeline, 3);
  assert.equal(set.size, 0);
  assert.equal(tickedOutcomes(content.outcomes ?? [], null, 3).size, 0);
});

void test('the bottom sheet toggle names the card and keeps its state', () => {
  const s = setup();
  const button = s.el.find((e) => e.tagName === 'BUTTON');
  assert.ok(button);
  assert.equal(button.getAttribute('aria-expanded'), 'false');
  assert.match(button.textContent, /SITUATION, The app asks for a balance/);
  button.fire('click');
  assert.equal(button.getAttribute('aria-expanded'), 'true');
  assert.equal(s.el.getAttribute('data-sheet'), 'open');
  assert.equal(button.textContent, 'Hide step details');
});

void test('Escape closes the open sheet and returns focus to its toggle', () => {
  const s = setup();
  const button = s.el.find((e) => e.tagName === 'BUTTON');
  assert.ok(button);
  s.el.fire('keydown', { key: 'Escape' });
  assert.equal(s.el.getAttribute('data-sheet'), 'collapsed', 'closed already: nothing changes');
  button.fire('click');
  const inside = s.el.find((e) => e.getAttribute('class') === 'ls-card-sheet')?.children[0];
  assert.ok(inside);
  s.doc.activeElement = inside;
  const e = inside.fire('keydown', { key: 'Escape' });
  assert.equal(s.el.getAttribute('data-sheet'), 'collapsed');
  assert.equal(button.getAttribute('aria-expanded'), 'false');
  assert.equal(s.doc.activeElement, button);
  assert.equal((e as { stopped?: boolean }).stopped, true);
  button.fire('click');
  s.el.fire('keydown', { key: 'a' });
  assert.equal(s.el.getAttribute('data-sheet'), 'open', 'other keys leave it');
});

void test('Escape anywhere in the player closes the open sheet; focus outside it stays put', () => {
  const s = setup();
  const transport = mountTransport({
    document: htmlDoc(s.doc),
    host: html(s.host),
    player: s.player,
    settings: new PlayerSettings(),
  });
  const toggle = s.el.find((e) => e.getAttribute('class')?.includes('ls-sheet-toggle') === true);
  assert.ok(toggle);
  toggle.fire('click');
  assert.equal(s.el.getAttribute('data-sheet'), 'open');
  // A transport button comes after the sheet in tab order: Escape from it clears the sheet.
  const play = ui(transport.element).control('play');
  s.doc.activeElement = play;
  const e = play.fire('keydown', { key: 'Escape' });
  assert.equal(s.el.getAttribute('data-sheet'), 'collapsed');
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(s.doc.activeElement, play, 'focus outside the sheet stays where it was');
  assert.equal(e.defaultPrevented, true);
  // An open dialog owns Escape: the sheet stays open behind it.
  toggle.fire('click');
  transport.keyDialog.open(html(play));
  const dialog = ui(transport.keyDialog.element);
  const close = dialog.find((n) => n.tagName === 'BUTTON');
  assert.ok(close);
  close.fire('keydown', { key: 'Escape' });
  assert.equal(transport.keyDialog.isOpen, false, 'the dialog closed');
  assert.equal(s.el.getAttribute('data-sheet'), 'open', 'the sheet did not');
  // An event inside an open <dialog> that did not stop it is not the sheet's either.
  const other = s.doc.createElement('dialog');
  other.open = true;
  const inner = s.doc.createElement('button');
  other.appendChild(inner);
  s.host.appendChild(other);
  inner.fire('keydown', { key: 'Escape' });
  assert.equal(s.el.getAttribute('data-sheet'), 'open');
  // Unmounting removes the host listener.
  assert.equal(s.host.listenerCount('keydown'), 2, 'the transport and the sheet');
  s.panel.destroy();
  assert.equal(s.host.listenerCount('keydown'), 1, 'only the transport is left');
  transport.destroy();
  assert.equal(s.host.listenerCount('keydown'), 0);
});

void test('focus leaving the panel for another control closes the open sheet (2.4.11)', () => {
  const s = setup();
  const toggle = s.el.find((e) => e.getAttribute('class')?.includes('ls-sheet-toggle') === true);
  assert.ok(toggle);
  const outside = s.doc.createElement('button');
  s.host.appendChild(outside);
  const inside = s.el.find((e) => e.getAttribute('class') === 'ls-card-sheet')?.children[0];
  assert.ok(inside);
  toggle.fire('click');
  // A move inside the panel keeps it open.
  toggle.fire('focusout', { relatedTarget: inside });
  assert.equal(s.el.getAttribute('data-sheet'), 'open');
  // The window losing focus (relatedTarget null) keeps it open.
  inside.fire('focusout', { relatedTarget: null });
  assert.equal(s.el.getAttribute('data-sheet'), 'open');
  // Focus moving to a control outside the panel closes it.
  inside.fire('focusout', { relatedTarget: outside });
  assert.equal(s.el.getAttribute('data-sheet'), 'collapsed');
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  assert.match(toggle.textContent, /^Show step details/);
  // A collapsed sheet stays collapsed.
  toggle.fire('focusout', { relatedTarget: outside });
  assert.equal(s.el.getAttribute('data-sheet'), 'collapsed');
  s.panel.destroy();
  assert.equal(s.el.listenerCount('focusout'), 0, 'destroy removes the focusout listener');
});

void test('an unticked item hides its tick and keeps its box; the tick does not fade (CARD-7)', () => {
  const css = readFileSync(new URL('../../src/styles/card.css', import.meta.url), 'utf8');
  assert.match(
    css,
    /\[aria-checked='false'\] \.ls-glyph use \{[^}]*visibility: hidden/,
    'the tick is hidden while unticked',
  );
  assert.match(css, /\.ls-glyph \{[^}]*border: 1px solid var\(--ls-color-dim\)/, 'the box stays');
  assert.doesNotMatch(css, /transition: color/);
  assert.match(css, /\[aria-checked='true'\] \.ls-glyph \{[^}]*color: var\(--ls-color-canvas\)/);
});

void test('the page keeps focused controls clear of the sticky sheet (2.4.11)', () => {
  const css = readFileSync(new URL('../../src/styles/card.css', import.meta.url), 'utf8');
  const media = css.slice(css.indexOf('@media (max-width: 767px)'));
  assert.match(media, /\nhtml \{|\s+html \{[^}]*scroll-padding-block-end: 96px/);
  assert.match(media, /max-block-size: 96px/, 'the same 96 px the collapsed sheet covers');
});

void test('no content: the card falls back to the step number and keeps working', () => {
  const doc = new UiDocument();
  const host = doc.createElement('sd-player');
  const player = new Player();
  const panel = mountCardPanel({ document: htmlDoc(doc), host: html(host), player });
  player.load({ trace: example('toy-request-response.json'), lesson: lesson('toy-lesson.json') });
  assert.equal(ui(panel.element).find((e) => e.tagName === 'H3')?.textContent, 'Step 1');
  assert.equal(
    ui(panel.element)
      .find((e) => e.getAttribute('class') === 'ls-checklist')
      ?.getAttribute('hidden'),
    '',
  );
  panel.destroy();
  assert.equal(host.children.length, 0);
});

void test('the sheet sticks to the viewport: sd-player is not a scroll container, the scene wrapper is', () => {
  const css = (file: string) =>
    readFileSync(new URL(`../../src/styles/${file}`, import.meta.url), 'utf8');
  const rule = (text: string, selector: string): string => {
    const at = text.indexOf(`\n${selector} {`);
    assert.ok(at >= 0, selector);
    return text.slice(at, text.indexOf('}', at));
  };
  for (const file of ['player.css', 'card.css']) {
    const text = css(file);
    for (const m of text.matchAll(/(?:^|\n)(sd-player)\s*\{([^}]*)\}/g)) {
      assert.doesNotMatch(m[2] ?? '', /overflow/, `${file}: sd-player must not scroll`);
    }
  }
  assert.match(rule(css('player.css'), '.ls-scene-scroll'), /overflow-x: auto/);
  const card = css('card.css');
  assert.match(card, /\.ls-card-panel\s*\{[^}]*position: sticky/);
  assert.match(card, /\[data-sheet='collapsed'\]\s*\{[^}]*max-block-size: 96px/);
});

void test('the six card labels are the design language literals', () => {
  assert.deepEqual(
    Object.values(CARD_STYLES).map((s) => s.label),
    ['SITUATION', 'FAILURE', 'MECHANISM', 'TRADE-OFF', 'DECISION', 'EVIDENCE'],
  );
});

void test('more than six changes: six lines, "n more", a <p> without a handler, a <button> with one', () => {
  const make = (onTranscript?: () => void) => {
    const doc = new UiDocument();
    const host = doc.createElement('sd-player');
    const player = new Player();
    const panel = mountCardPanel({
      document: htmlDoc(doc),
      host: html(host),
      player,
      ...(onTranscript ? { onTranscript } : {}),
    });
    player.load({ trace: example('idempotent-retry.json'), lesson: lesson('b1-lesson.json') });
    return { player, el: ui(panel.element) };
  };
  const timeline = make().player.timeline;
  assert.ok(timeline);
  const step = timeline.steps.findIndex((_, i) => stateDiff(timeline, i).length === 7);
  assert.ok(step >= 0, 'b1 has a step with 7 diff lines');
  const plain = make();
  plain.player.seek(step + 1);
  const more = plain.el.find((e) => e.getAttribute('class') === 'ls-diff-more');
  assert.equal(more?.textContent, '1 more change not shown');
  assert.equal(more.children.length, 0, 'plain text, no control');
  assert.equal(
    plain.el.find((e) => e.getAttribute('class') === 'ls-diff')?.find((e) => e.tagName === 'UL')
      ?.children.length,
    6,
  );
  let opened = 0;
  const wired = make(() => {
    opened += 1;
  });
  wired.player.seek(step + 1);
  const link = wired.el.find((e) => e.getAttribute('class') === 'ls-link');
  assert.equal(link?.tagName, 'BUTTON');
  link.fire('click');
  assert.equal(opened, 1);
});

void test('a violated line continues in lower case after the comma (#237)', () => {
  const trace = JSON.parse(
    readFileSync(new URL('../fixtures/at-most-two-violations.json', import.meta.url), 'utf8'),
  ) as Trace;
  const timeline = buildTimeline({ trace });
  const lines = timeline.steps.flatMap((s) => stateDiff(timeline, s.index)).map((l) => l.text);
  const violated = lines.filter((l) => l.includes(': violated, '));
  assert.equal(violated.length, 2);
  assert.ok(
    violated.includes('reply in budget: violated, past the 500 ms limit (610 ms measured).'),
  );
  assert.ok(violated.every((l) => !/violated, [A-Z]/.test(l)));
  assert.equal(afterComma('Past the limit'), 'past the limit');
  assert.equal(afterComma('EUR 5'), 'EUR 5');
  assert.equal(afterComma('240.00 EUR'), '240.00 EUR');
});
