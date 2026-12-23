// The step card, state diff and checklist (P0-26): six card types with their labels, a diff
// list for the toy trace, outcomes that tick in order and reset, and prose built from DOM
// nodes only.
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createWaapiDriver } from '../../src/anim/waapi-driver.ts';
import { mountCardPanel, type OutcomeDetail } from '../../src/card/panel.ts';
import { renderBlocks, safeHref } from '../../src/card/prose.ts';
import { afterComma, stateDiff } from '../../src/card/state-diff.ts';
import { renderStepCard } from '../../src/card/step-card.ts';
import { tickedOutcomes } from '../../src/card/checklist.ts';
import { CARD_STYLES, type CardContent, type CardType } from '../../src/card/types.ts';
import { Player } from '../../src/player/player.ts';
import { buildTimeline } from '../../src/scheduler/timeline.ts';
import type { Trace } from '../../src/types/index.ts';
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

void test('the outcomes tick in order, reset on restart and reach the page as events (CARD-7)', async () => {
  const s = setup();
  for (let i = 0; i < 3; i++) {
    void s.player.step();
    s.clock.advance(60_000);
    await flush();
    assert.equal(s.ticks.length, i + 1, `after step ${String(i + 1)}`);
  }
  assert.deepEqual(
    s.ticks.map((t) => `${t.id}:${String(t.done)}`),
    ['o-ask:true', 'o-answer:true', 'o-done:true'],
  );
  s.player.seek(0);
  assert.deepEqual(
    s.ticks.slice(3).map((t) => `${t.id}:${String(t.done)}`),
    ['o-ask:false', 'o-answer:false', 'o-done:false'],
  );
  s.player.seek(2);
  assert.deepEqual(
    s.ticks.slice(6).map((t) => `${t.id}:${String(t.done)}`),
    ['o-ask:true', 'o-answer:true'],
    'a seek ticks the steps before it',
  );
});

void test('tickedOutcomes ignores a step the timeline does not hold', () => {
  const s = setup();
  const set = tickedOutcomes([{ id: 'x', text: 'x', step: 'no-such-step' }], s.player.timeline, 3);
  assert.equal(set.size, 0);
  assert.equal(tickedOutcomes(content.outcomes ?? [], null, 3).size, 0);
});

void test('no content: the card falls back to the step number and keeps working', () => {
  const doc = new UiDocument();
  const host = doc.createElement('sd-player');
  const player = new Player();
  const panel = mountCardPanel({ document: htmlDoc(doc), host: html(host), player });
  player.load({ trace: example('toy-request-response.json'), lesson: lesson('toy-lesson.json') });
  assert.equal(ui(panel.element).find((e) => e.tagName === 'H3')?.textContent, 'Step 1');
  panel.destroy();
  assert.equal(host.children.length, 0);
});

void test('the step card is in the page flow and only the scene wrapper scrolls (RSP-9)', () => {
  const css = (file: string) =>
    readFileSync(new URL(`../../src/styles/${file}`, import.meta.url), 'utf8');
  for (const file of ['player.css', 'card.css']) {
    for (const m of css(file).matchAll(/(?:^|\n)(sd-player)\s*\{([^}]*)\}/g)) {
      assert.doesNotMatch(m[2] ?? '', /overflow/, `${file}: sd-player must not scroll`);
    }
  }
  assert.match(css('player.css'), /\n\.ls-scene-scroll \{[^}]*overflow-x: auto/);
  assert.doesNotMatch(css('card.css'), /position: (sticky|fixed)|data-sheet/);
});

void test('a table in the prose has the name of its step, column headers and row headers', () => {
  const doc = new UiDocument();
  const root = doc.createElement('div');
  const cell = (text: string) => [{ kind: 'text' as const, text }];
  const table = {
    kind: 'table' as const,
    head: [cell('Quality'), cell('Fixed design')],
    rows: [[cell('Latency'), cell('One more write')]],
  };
  renderBlocks(htmlDoc(doc), html(root), [table], 0, 'What the key costs');
  const el = root.find((e) => e.tagName === 'TABLE');
  assert.equal(el?.getAttribute('aria-label'), 'What the key costs');
  assert.deepEqual(
    texts(root, (e) => e.tagName === 'TH' && e.getAttribute('scope') === 'col'),
    ['Quality', 'Fixed design'],
  );
  assert.deepEqual(
    texts(root, (e) => e.tagName === 'TH' && e.getAttribute('scope') === 'row'),
    ['Latency'],
  );
});

void test('amounts and keys in the prose are marked facts, and other numbers are not (TYP-16)', () => {
  const doc = new UiDocument();
  const root = doc.createElement('div');
  const text = 'Pay 2\u202f500.00 EUR with k:7f3a, not +120.00 EUR. 3 API calls, 200 OKs, k:7f.';
  renderBlocks(htmlDoc(doc), html(root), [
    { kind: 'paragraph', children: [{ kind: 'text', text }] },
  ]);
  assert.equal(root.textContent, text, 'the words stay as they are');
  assert.deepEqual(
    texts(root, (e) => e.getAttribute('class') === 'ls-fact'),
    ['2\u202f500.00 EUR', 'k:7f3a', '+120.00 EUR'],
  );
});

void test('a fact in the prose is found in linear time (js/polynomial-redos)', () => {
  const facts = (text: string): string[] => {
    const doc = new UiDocument();
    const root = doc.createElement('div');
    renderBlocks(htmlDoc(doc), html(root), [
      { kind: 'paragraph', children: [{ kind: 'text', text }] },
    ]);
    assert.equal(root.textContent, text);
    return texts(root, (e) => e.getAttribute('class') === 'ls-fact');
  };
  assert.deepEqual(facts('1.2.30 EUR, \u22125 USD, .5 EUR, x EUR, 7 EUR 8 EUR, 9 ABC'), [
    '2.30 EUR',
    '\u22125 USD',
    '5 EUR',
    '7 EUR',
    '8 EUR',
  ]);
  // A pattern that starts again at each digit needs about 10^11 steps here, which is minutes.
  const digits = '9'.repeat(400_000);
  const started = performance.now();
  assert.deepEqual(facts(digits), []);
  assert.deepEqual(facts(`${digits}.${digits} EURO`), []);
  assert.deepEqual(facts(`${digits} EUR`), [`${digits} EUR`]);
  assert.ok(performance.now() - started < 5_000, 'linear, not quadratic');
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
