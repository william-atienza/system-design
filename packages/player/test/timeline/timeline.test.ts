// The timeline track (P0-27): lanes, bars, diamonds, flags, brackets, counters and selection, on
// the toy lesson, the B1 lesson, a faulted run and synthetic traces. A golden structure pins the
// toy track.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { Player } from '../../src/player/player.ts';
import { serialize } from '../../src/render/svg/serialize.ts';
import { countElements } from '../../src/render/svg/vtree.ts';
import { buildTimeline } from '../../src/scheduler/timeline.ts';
import { formatMs } from '../../src/format-ms.ts';
import {
  AXIS_HEIGHT,
  BRACKETS_MAX,
  GUTTER,
  HIT_MIN,
  MARKS_MAX,
  NODES_MAX,
  TICKS_MAX,
  TICK_CHAR,
  TICK_GAP,
  TIMELINE_ELEMENTS_MAX,
  computeTimeline,
  type StepSpan,
} from '../../src/timeline/layout.ts';
import { mountTimeline, positionAtX, type NarrowQuery } from '../../src/timeline/track.ts';
import { trackTree } from '../../src/timeline/view.ts';
import type { Trace } from '../../src/types/index.ts';
import { cases } from '../render/cases.ts';
import { clone, example, lesson } from '../helpers.ts';
import { UiDocument, UiElement, html, htmlDoc, ui } from '../ui-fake.ts';

const byName = (name: string) => {
  const c = cases().find((x) => x.name === name);
  assert.ok(c, name);
  return c.timeline;
};

function setup(
  trace: Trace,
  lessonName: string | null,
  onTranscript?: () => void,
  narrow?: NarrowQuery | null,
) {
  const doc = new UiDocument();
  const host = doc.createElement('sd-player');
  const player = new Player();
  const focused: string[] = [];
  const selected: { seq: number; id: string }[] = [];
  const tl = mountTimeline({
    document: htmlDoc(doc),
    host: html(host),
    player,
    focusNode: (id) => focused.push(id),
    onSelect: (d) => selected.push(d),
    ...(onTranscript ? { onTranscript } : {}),
    narrow: narrow ?? null,
  });
  player.load({ trace, ...(lessonName ? { lesson: lesson(lessonName) } : {}) });
  return { doc, host, player, tl, el: ui(tl.element), focused, selected };
}

void test('one lane per actor, in the scene order', () => {
  for (const name of ['toy', 'b1', 'faulted']) {
    const timeline = byName(name);
    const model = computeTimeline(timeline);
    assert.equal(model.lanes.length, timeline.spec.nodes.length, name);
    assert.deepEqual(
      model.lanes.map((l) => l.node),
      timeline.spec.nodes.map((n) => n.id),
    );
  }
});

void test('bar start and end match the trace times', () => {
  const timeline = byName('toy');
  const model = computeTimeline(timeline);
  const bars = model.marks.filter((m) => m.kind === 'bar');
  assert.deepEqual(
    bars.map((b) => [b.id, b.t0, b.t1, b.outcome, b.lane]),
    [
      ['bar:m1', 0, 40, 'committed', 0],
      ['bar:m2', 55, 95, 'committed', 1],
    ],
  );
  const [first, second] = bars;
  assert.ok(first && second);
  // x is linear in t over the axis, so the second bar starts later and ends at the axis end.
  assert.ok(second.x > first.x + first.width);
  assert.equal(model.tMax, 95);
  assert.equal(model.marks.length, 2, 'the toy run has two messages and no money');
  assert.equal(first.name, 'GET BALANCE, Mobile app to Balance service, 40 ms, received');
  assert.equal(second.name, 'BALANCE, Balance service to Mobile app, 40 ms, received');
});

void test('a violation yields exactly one flag; money yields diamonds on the store lane', () => {
  const timeline = byName('duplicate-without-key');
  const events = timeline.checked.trace.events;
  const violations = events.filter(
    (e) => e.kind === 'invariant' && e.payload.status === 'violated',
  );
  assert.ok(violations.length > 0);
  const model = computeTimeline(timeline);
  const flags = model.marks.filter((m) => m.kind === 'flag');
  assert.equal(flags.length, violations.length);
  for (const v of violations) assert.equal(flags.filter((f) => f.seq === v.seq).length, 1);
  assert.match(flags[0]?.name ?? '', /^Violated: /);
  const b1 = computeTimeline(byName('b1'));
  const diamonds = b1.marks.filter((m) => m.kind === 'diamond');
  assert.ok(diamonds.length >= 2);
  assert.ok(diamonds.every((d) => d.node !== null));
  const ledger = b1.lanes.findIndex((l) => l.node === 'ledger');
  assert.ok(
    diamonds.some((d) => d.lane === ledger),
    'a posting sits on the ledger lane',
  );
  assert.ok(b1.brackets.length >= 1, 'the two legs of a concurrent group are bracketed');
});

void test('outcomes: dropped, timed out, duplicate and in flight', () => {
  const b1 = computeTimeline(byName('b1'));
  const outcomes = b1.marks.filter((m) => m.kind === 'bar').map((m) => [m.id, m.outcome]);
  assert.ok(
    outcomes.some(([, o]) => o === 'failed'),
    'the lost reply is a failed bar',
  );
  assert.ok(outcomes.some(([, o]) => o === 'committed'));
  const dup = computeTimeline(byName('duplicate-delivery'));
  assert.ok(
    dup.marks.some((m) => m.outcome === 'ghost'),
    'a redelivery is a ghost bar',
  );
});

void test('counters: a debit before the first send counts, but not the opening entry', () => {
  const trace = clone(example('idempotent-retry.json'));
  const events = trace.events as unknown as { kind: string; seq: number; t: number }[];
  const debit = trace.events.find((e) => e.kind === 'post-entry' && e.payload.side === 'Dr');
  assert.ok(debit);
  const early = { ...clone(debit), t: 0 };
  events.unshift(early);
  events.forEach((e, seq) => {
    e.seq = seq;
  });
  const moved = () =>
    computeTimeline(buildTimeline({ trace, lesson: lesson('b1-lesson.json') }))
      .counters.at(-1)
      ?.moved.map((m) => `${m.minor} ${m.currency}`);
  // A withdrawal can commit before its reply, so its debit counts (TL-13).
  assert.deepEqual(moved(), ['24000 EUR']);
  Object.assign(early.payload, { transfer: 'opening' });
  assert.deepEqual(moved(), ['12000 EUR']);
});

void test('counters: one total per currency, BigInt, never mixed', () => {
  const trace = clone(example('idempotent-retry.json'));
  const events = trace.events as unknown as { payload: Record<string, unknown>; seq: number }[];
  const leg = events[5];
  assert.ok(leg);
  leg.payload['side'] = 'Dr';
  leg.payload['amount'] = { minor: '5000', currency: 'USD' };
  const model = computeTimeline(buildTimeline({ trace, lesson: lesson('b1-lesson.json') }));
  const last = model.counters.at(-1);
  assert.ok(last);
  assert.deepEqual(
    last.moved.map((m) => `${m.minor} ${m.currency}`),
    ['12000 EUR', '5000 USD'],
  );
  assert.equal(model.counters[0]?.messages, 0);
  assert.equal(last.messages, 4);
  assert.equal(last.resends, 1, 'one send has an attempt number above 1');
  assert.equal(model.counters[0].resends, 0);
  assert.equal(last.elapsed, 1062);
  // A sum beyond 2^53 stays exact.
  const big = clone(example('large-values.json'));
  const bigModel = computeTimeline(buildTimeline({ trace: big }));
  for (const c of bigModel.counters) for (const m of c.moved) assert.match(m.minor, /^[0-9]+$/);
});

void test('the track is bounded: a long trace compresses the axis, not the elements', () => {
  const base = clone(example('toy-request-response.json'));
  const events: Record<string, unknown>[] = [];
  let seq = 0;
  events.push({ seq: seq++, t: 0, kind: 'marker', actor: 'client', marker: 'start', payload: {} });
  for (let i = 0; i < 300; i++) {
    events.push({
      seq: seq++,
      t: i * 3,
      kind: 'send',
      actor: 'client',
      edge: 'client-to-service',
      payload: { msg: `m${String(i)}`, op: 'ping' },
    });
    events.push({
      seq: seq++,
      t: i * 3 + 1,
      kind: 'receive',
      actor: 'service',
      edge: 'client-to-service',
      payload: { msg: `m${String(i)}` },
    });
  }
  const trace = { ...base, events } as unknown as Trace;
  const model = computeTimeline(buildTimeline({ trace, lesson: lesson('toy-lesson.json') }));
  assert.equal(model.marks.length, MARKS_MAX);
  assert.equal(model.truncated, 300 - MARKS_MAX);
  assert.equal(MARKS_MAX, 24);
  assert.ok(countElements(trackTree(model, 'ls-')) <= TIMELINE_ELEMENTS_MAX);
  for (const name of ['toy', 'b1', 'faulted', 'duplicate-without-key']) {
    const tree = trackTree(computeTimeline(byName(name)), 'ls-');
    assert.ok(countElements(tree) <= TIMELINE_ELEMENTS_MAX, name);
  }
});

void test('no mark overlaps another on a lane, and every mark is a control with a name', () => {
  for (const name of ['b1', 'faulted', 'duplicate-delivery']) {
    const model = computeTimeline(byName(name));
    for (const kind of ['diamond', 'flag'] as const) {
      const seen = new Set<string>();
      for (const m of model.marks.filter((x) => x.kind === kind)) {
        const k = `${String(m.lane)}:${String(m.x)}`;
        assert.ok(!seen.has(k), `${name}: two ${kind}s at ${k}`);
        seen.add(k);
      }
    }
    assert.ok(model.marks.every((m) => m.name.length > 0));
  }
  const tree = serialize(trackTree(computeTimeline(byName('b1')), 'ls-'));
  assert.match(tree, /role="button" tabindex="-1" aria-label="PAY, Mobile app to Payments API/);
  assert.doesNotMatch(tree, /style=/);
});

void test('seek keeps the band and the playhead aligned at every step', () => {
  const s = setup(example('idempotent-retry.json'), 'b1-lesson.json');
  const model = s.tl.model;
  assert.ok(model);
  const svg = s.el.find((e) => e.getAttribute('data-id') === 'timeline');
  assert.ok(svg);
  const band = () =>
    svg.find((e) => e.getAttribute('data-id') === 'band')?.getAttribute('transform');
  const head = () =>
    svg.find((e) => e.getAttribute('data-id') === 'playhead')?.getAttribute('transform');
  const n = s.player.stepCount;
  assert.ok(n >= 3);
  const bands = new Set<string>();
  for (let p = 0; p <= n; p++) {
    s.player.seek(p);
    const shown = Math.max(0, p - 1);
    const span: StepSpan | undefined = model.steps[shown];
    assert.ok(span);
    assert.equal(
      band()?.startsWith(`translate(${String(span.x0)} 0)`),
      true,
      `band at ${String(p)}`,
    );
    const edge: number = p > 0 ? span.x1 : span.x0;
    assert.equal(head(), `translate(${String(edge)} 0)`, `playhead at ${String(p)}`);
    bands.add(band() ?? '');
  }
  assert.ok(bands.size >= 3, 'the band moves');
});

void test('counters update once per step by text replacement', () => {
  const s = setup(example('idempotent-retry.json'), 'b1-lesson.json');
  const metric = (k: string) => s.el.find((e) => e.getAttribute('data-metric') === k)?.textContent;
  assert.equal(metric('messages'), '0');
  assert.equal(metric('elapsed'), formatMs(0));
  assert.equal(metric('moved'), 'none');
  s.player.seek(s.player.stepCount);
  assert.equal(metric('messages'), '4');
  assert.equal(metric('elapsed'), '1 062 ms');
  assert.match(metric('moved') ?? '', /^120\.00 EUR$/);
  s.player.seek(0);
  assert.equal(metric('messages'), '0');
});

void test('marks change phase with the position: future, active, done', () => {
  const s = setup(example('toy-request-response.json'), 'toy-lesson.json');
  const phase = (id: string) =>
    s.el.find((e) => e.getAttribute('data-id') === id)?.getAttribute('data-phase');
  assert.deepEqual([phase('bar:m1'), phase('bar:m2')], ['future', 'future']);
  s.player.seek(1);
  assert.deepEqual([phase('bar:m1'), phase('bar:m2')], ['done', 'future']);
  s.player.seek(3);
  assert.deepEqual([phase('bar:m1'), phase('bar:m2')], ['done', 'done']);
  s.player.seek(0);
  assert.deepEqual([phase('bar:m1'), phase('bar:m2')], ['future', 'future']);
});

void test('click or Enter on a bar selects its event and focuses the related node', () => {
  const s = setup(example('toy-request-response.json'), 'toy-lesson.json');
  const bar = s.el.find((e) => e.getAttribute('data-id') === 'bar:m2');
  assert.ok(bar);
  const inner = bar.children[0];
  assert.ok(inner);
  inner.fire('click');
  assert.deepEqual(s.focused, ['service'], 'the sender of the reply');
  assert.equal(s.player.position, 2, 'the playhead is past the step that holds the event');
  assert.equal(bar.getAttribute('aria-current'), 'true');
  assert.deepEqual(s.selected, [{ seq: 5, id: 'bar:m2' }]);
  s.player.seek(0);
  bar.fire('keydown', { key: 'Enter' });
  assert.deepEqual(s.focused, ['service', 'service']);
  bar.fire('keydown', { key: 'a' });
  assert.equal(s.focused.length, 2);
  s.tl.select('bar:m1');
  assert.equal(s.focused.at(-1), 'client');
});

void test('a click on the track moves the playhead; a click left of the lanes restarts', () => {
  const s = setup(example('toy-request-response.json'), 'toy-lesson.json');
  const model = s.tl.model;
  assert.ok(model);
  const svg = s.el.find((e) => e.getAttribute('data-id') === 'timeline');
  assert.ok(svg);
  svg.rect = { left: 100, top: 0, width: 1200, height: 100 };
  const lastSpan = model.steps.at(-1);
  assert.ok(lastSpan);
  svg.fire('click', { clientX: 100 + lastSpan.x1 });
  assert.equal(s.player.position, 3);
  svg.fire('click', { clientX: 100 + 10 });
  assert.equal(s.player.position, 0);
  assert.equal(positionAtX(model, 0), 0);
  assert.equal(positionAtX(model, 99999), 3);
});

void test('the strip lists the marks of the current step; the toggle keeps its state', () => {
  const s = setup(example('toy-request-response.json'), 'toy-lesson.json');
  const items = () => s.el.find((e) => e.getAttribute('class') === 'ls-tl-strip')?.children.length;
  assert.equal(items(), 1, 'step 0 holds the request');
  s.player.seek(2);
  assert.equal(items(), 1, 'step 1 holds the reply');
  s.player.seek(0);
  const strip = s.el.find((e) => e.getAttribute('class') === 'ls-tl-strip');
  const button = strip?.find((e) => e.tagName === 'BUTTON');
  assert.ok(button);
  assert.match(button.textContent, /^GET BALANCE, Mobile app to Balance service/);
  button.fire('click');
  assert.equal(s.player.position, 1);
  const toggle = s.el.find((e) => e.getAttribute('class')?.includes('ls-tl-toggle') === true);
  assert.ok(toggle);
  toggle.fire('click');
  assert.equal(s.el.getAttribute('data-open'), 'false');
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
});

void test('nothing is bound outside the timeline, and destroy releases it', () => {
  const s = setup(example('toy-request-response.json'), 'toy-lesson.json');
  assert.equal(
    s.doc.bound.every((b) => !/^(DOCUMENT|WINDOW|BODY|HTML)$/.test(b.target)),
    true,
  );
  s.tl.destroy();
  assert.equal(s.host.children.length, 0);
  assert.equal(s.el.listenerCount('click'), 0);
});

void test('golden structure: the toy track', () => {
  const svg = serialize(trackTree(computeTimeline(byName('toy')), 'ls-')).replace(/></g, '>\n<');
  const url = new URL('./golden/toy-track.svg', import.meta.url);
  if (process.env['UPDATE_GOLDEN'] === '1' || !existsSync(url)) {
    if (process.env['UPDATE_GOLDEN'] !== '1')
      assert.fail('missing golden: run with UPDATE_GOLDEN=1');
    mkdirSync(new URL('./golden/', import.meta.url), { recursive: true });
    writeFileSync(url, `${svg}\n`);
    return;
  }
  assert.equal(`${svg}\n`, readFileSync(url, 'utf8'));
});

void test('both themes: the track styles use tokens only', () => {
  const css = readFileSync(new URL('../../src/styles/timeline.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/, 'no hard-coded colour');
  assert.match(css, /var\(--ls-color-in-flight\)/);
  assert.match(css, /var\(--ls-color-failed\)/);
});

void test('UiElement helpers', () => {
  const doc = new UiDocument();
  const a: UiElement = doc.createElement('a');
  assert.equal(a.localName, 'a');
});

function pings(count: number): Trace {
  const base = clone(example('toy-request-response.json'));
  const events: Record<string, unknown>[] = [];
  let seq = 0;
  events.push({ seq: seq++, t: 0, kind: 'marker', actor: 'client', marker: 'start', payload: {} });
  for (let i = 0; i < count; i++) {
    events.push({
      seq: seq++,
      t: i * 3,
      kind: 'send',
      actor: 'client',
      edge: 'client-to-service',
      payload: { msg: `m${String(i)}`, op: 'ping' },
    });
    events.push({
      seq: seq++,
      t: i * 3 + 1,
      kind: 'receive',
      actor: 'service',
      edge: 'client-to-service',
      payload: { msg: `m${String(i)}` },
    });
  }
  return { ...base, events } as unknown as Trace;
}

void test('the limits are pinned: marks, brackets, ticks and the element bound', () => {
  assert.equal(MARKS_MAX, 24);
  assert.equal(BRACKETS_MAX, 4);
  assert.equal(TICKS_MAX, 5);
  assert.equal(TIMELINE_ELEMENTS_MAX, 180);
  assert.equal(NODES_MAX, 9);
  // The worst case by the parts: NODES_MAX lanes of 3, MARKS_MAX flags of 5 (the dearest mark),
  // TICKS_MAX ticks of 2, BRACKETS_MAX brackets of 2, band, playhead (3), the svg and its groups.
  const worst = NODES_MAX * 3 + MARKS_MAX * 5 + TICKS_MAX * 2 + BRACKETS_MAX * 2 + 1 + 3 + 6;
  assert.ok(worst <= TIMELINE_ELEMENTS_MAX, String(worst));
});

void test('a long trace keeps a mark in every step it can, and says what it left out', () => {
  const timeline = buildTimeline({ trace: pings(300), lesson: lesson('toy-lesson.json') });
  const model = computeTimeline(timeline);
  assert.ok(model.truncated > 0);
  const stepsWithMarks = new Set(model.marks.map((m) => m.step));
  const stepsAvailable = new Set(
    timeline.checked.trace.events
      .filter((e) => e.kind === 'send')
      .map((e) => timeline.stepOfSeq[e.seq] ?? 0),
  );
  assert.equal(stepsWithMarks.size, Math.min(MARKS_MAX, stepsAvailable.size));
  // Without a handler the note is plain text; with one it is a button that opens the transcript.
  const plain = setup(pings(300), 'toy-lesson.json');
  const note = plain.el.find((e) => e.getAttribute('class') === 'ls-tl-more-note');
  assert.ok(note);
  assert.match(note.textContent, /^\d+ more marks not on the track$/);
  assert.equal(
    plain.el.find((e) => e.getAttribute('class')?.includes('ls-tl-more-button') === true),
    null,
  );
  let opened = 0;
  const wired = setup(pings(300), 'toy-lesson.json', () => (opened += 1));
  const button = wired.el.find(
    (e) => e.getAttribute('class')?.includes('ls-tl-more-button') === true,
  );
  assert.ok(button);
  assert.match(button.textContent, /^\d+ more marks not on the track, listed in the transcript$/);
  button.fire('click');
  assert.equal(opened, 1);
  const none = setup(example('toy-request-response.json'), 'toy-lesson.json');
  assert.equal(none.el.find((e) => e.getAttribute('class') === 'ls-tl-more')?.children.length, 0);
});

void test('violation flags are kept first and bars never crowd them out', () => {
  const src = byName('duplicate-without-key');
  const events = src.checked.trace.events;
  const violated = events.filter((e) => e.kind === 'invariant' && e.payload.status === 'violated');
  assert.ok(violated.length >= 1);
  const flags = computeTimeline(src).marks.filter((m) => m.kind === 'flag');
  assert.equal(flags.length, violated.length, 'every violation is drawn');
  // The same violation at the end of a trace of 300 bars still gets its flag.
  const crowded = clone(pings(300)) as unknown as { events: Record<string, unknown>[] };
  const last = crowded.events.at(-1);
  assert.ok(last);
  const first = violated[0];
  assert.ok(first);
  crowded.events.push({
    ...(clone(first) as unknown as Record<string, unknown>),
    seq: crowded.events.length,
    t: (last['t'] as number) + 1,
  });
  const timeline = buildTimeline({
    trace: crowded as unknown as Trace,
    lesson: lesson('toy-lesson.json'),
  });
  const model = computeTimeline(timeline);
  const kept = model.marks.filter((m) => m.kind === 'flag');
  assert.equal(kept.length, 1);
  assert.equal(model.marks.length, MARKS_MAX);
});

void test('the track is laid out at the width it is given, with ticks and labels inside it', () => {
  for (const name of ['toy', 'b1', 'faulted']) {
    for (const width of [480, 720, 1200, 1600]) {
      const model = computeTimeline(byName(name), width);
      assert.equal(model.width, width);
      const tree = serialize(trackTree(model, 'ls-'));
      assert.match(
        tree,
        new RegExp(
          `width="${String(width)}" height="${String(model.height)}" viewBox="0 0 ${String(width)} ${String(model.height)}"`,
        ),
      );
      for (const tick of model.ticks) assert.ok(tick.x <= width, `${name} ${String(width)}`);
      assert.equal(model.ticks.at(-1)?.anchor, 'end', 'the last label ends at its tick');
      for (const b of model.brackets) {
        assert.ok(b.labelX >= GUTTER && b.labelX + 76 <= width, `${name}: label inside`);
      }
      for (const m of model.marks) assert.ok(m.x <= width, `${name}: ${m.id} inside`);
    }
  }
});

void test('every mark has a pointer target of 24 px or more that overlaps no other and no handle', () => {
  for (const name of ['toy', 'b1', 'faulted', 'duplicate-delivery']) {
    for (const width of [480, 1200]) {
      const model = computeTimeline(byName(name), width);
      const rects = model.marks.map((m) => ({ id: m.id, lane: m.lane, ...m.hit }));
      for (const r of rects) {
        assert.ok(r.width >= HIT_MIN, `${name}: ${r.id} is ${String(r.width)} wide`);
        assert.ok(r.y >= AXIS_HEIGHT, 'below the axis band, where the handle is');
      }
      for (const a of rects) {
        for (const b of rects) {
          if (a.id >= b.id || a.lane !== b.lane) continue;
          const apart = a.x + a.width <= b.x + 0.05 || b.x + b.width <= a.x + 0.05;
          assert.ok(apart, `${name}@${String(width)}: ${a.id} overlaps ${b.id}`);
        }
      }
    }
  }
  const tree = serialize(trackTree(computeTimeline(byName('b1')), 'ls-'));
  assert.match(tree, /class="ls-tl-handle" x="-22" y="0" width="44" height="44"/);
});

void test('the strip lists a bar in the step it ends in, and says when a step has no marks', () => {
  const s = setup(example('toy-request-response.json'), 'toy-lesson.json');
  const model = s.tl.model;
  assert.ok(model);
  const strip = s.el.find((e) => e.getAttribute('class') === 'ls-tl-strip');
  assert.ok(strip);
  const bar = model.marks.find(
    (m) => m.kind === 'bar' && m.endStep !== null && m.endStep !== m.step,
  );
  if (bar?.endStep != null) {
    s.player.seek(bar.endStep + 1);
    assert.ok(
      strip.find((e) => e.getAttribute('data-mark') === bar.id),
      'listed at its end',
    );
  }
  const tl = setup(pings(60), 'toy-lesson.json');
  const list = tl.el.find((e) => e.getAttribute('class') === 'ls-tl-strip');
  assert.ok(list);
  const empty = tl.tl.model?.steps.findIndex(
    (_, i) =>
      !tl.tl.model?.marks.some((m) => m.step === i || (m.kind === 'bar' && m.endStep === i)),
  );
  if (empty !== undefined && empty >= 0) {
    tl.player.seek(empty + 1);
    assert.equal(list.children[0]?.textContent, 'No marks in this step');
  }
});

void test('the marks are one tab stop: arrows, Home and End rove, and the transport hears nothing', () => {
  const s = setup(example('idempotent-retry.json'), 'b1-lesson.json');
  const marks = s.el.find((e) => e.getAttribute('data-id') === 'timeline');
  assert.ok(marks);
  assert.equal(marks.getAttribute('role'), 'toolbar');
  const all = (): UiElement[] => {
    const out: UiElement[] = [];
    marks.find((e) => {
      if (e.getAttribute('data-seq') !== null) out.push(e);
      return false;
    });
    return out;
  };
  const stops = () => all().filter((e) => e.getAttribute('tabindex') === '0');
  assert.equal(stops().length, 1, 'exactly one tab stop');
  assert.equal(all().filter((e) => e.getAttribute('tabindex') === '-1').length, all().length - 1);
  let leaked = 0;
  s.host.addEventListener('keydown', () => (leaked += 1));
  const first = all()[0];
  assert.ok(first);
  const ev = first.fire('keydown', { key: 'ArrowRight' });
  assert.equal(ev.defaultPrevented, true);
  assert.equal(s.doc.activeElement, all()[1]);
  assert.equal(all()[1]?.getAttribute('tabindex'), '0');
  assert.equal(stops().length, 1);
  all()[1]?.fire('keydown', { key: 'End' });
  assert.equal(s.doc.activeElement, all().at(-1));
  all().at(-1)?.fire('keydown', { key: 'ArrowRight' });
  assert.equal(s.doc.activeElement, all().at(-1), 'it stops at the end');
  all().at(-1)?.fire('keydown', { key: 'Home' });
  assert.equal(s.doc.activeElement, all()[0]);
  all()[0]?.fire('keydown', { key: 'Enter' });
  all()[0]?.fire('keydown', { key: ' ' });
  assert.equal(leaked, 0, 'the keys are the track, not the transport');
});

void test('a mark that is not reached is dim by colour, not by opacity; outcomes use the dash tokens', () => {
  const css = readFileSync(new URL('../../src/styles/timeline.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /opacity/);
  assert.match(css, /var\(--ls-color-dim\)/);
  assert.match(css, /bar-failed \.ls-tl-shape \{[^}]*var\(--ls-dash-broken\)/);
  assert.match(css, /bar-waiting \.ls-tl-shape \{[^}]*var\(--ls-dash-dotted\)/);
  assert.match(css, /bar-ghost \.ls-tl-shape \{[^}]*var\(--ls-dash-ghost\)/);
  assert.doesNotMatch(css, /stroke-width: [0-9.]+;/, 'stroke widths are tokens');
});

void test('a track resized by its container is laid out again at the new width', () => {
  const g = globalThis as { ResizeObserver?: unknown };
  let fire: () => void = () => undefined;
  g.ResizeObserver = class {
    constructor(cb: () => void) {
      fire = cb;
    }
    observe(): void {}
    disconnect(): void {}
  };
  try {
    const s = setup(example('toy-request-response.json'), 'toy-lesson.json');
    assert.equal(s.tl.model?.width, 1200);
    const track = s.el.find((e) => e.getAttribute('class') === 'ls-tl-track');
    assert.ok(track);
    track.rect = { left: 0, top: 0, width: 700, height: 100 };
    s.player.seek(2);
    s.tl.select('bar:m1');
    fire();
    assert.equal(s.tl.model.width, 700);
    assert.equal(s.player.position, 1, 'the position is kept');
  } finally {
    delete g.ResizeObserver;
  }
});

void test('a rebuild at a step uses the observed width and reads no layout (#188)', () => {
  const g = globalThis as { ResizeObserver?: unknown };
  let fire: (entries: unknown[]) => void = () => undefined;
  g.ResizeObserver = class {
    constructor(cb: (entries: unknown[]) => void) {
      fire = cb;
    }
    observe(): void {}
    disconnect(): void {}
  };
  try {
    const s = setup(example('toy-request-response.json'), 'toy-lesson.json');
    const track = s.el.find((e) => e.getAttribute('class') === 'ls-tl-track');
    assert.ok(track);
    fire([{ borderBoxSize: [{ inlineSize: 700.6 }], contentRect: { width: 700.6 } }]);
    assert.equal(s.tl.model?.width, 700, 'laid out at the observed width');
    let reads = 0;
    const read = track.getBoundingClientRect.bind(track);
    track.getBoundingClientRect = () => {
      reads += 1;
      return read();
    };
    // A load (or another scenario's trace, #146) rebuilds the track in the middle of a task.
    s.player.load({
      trace: example('toy-request-response.json'),
      lesson: lesson('toy-lesson.json'),
    });
    assert.equal(s.tl.model.width, 700);
    assert.equal(reads, 0, 'no getBoundingClientRect after the step writes');
  } finally {
    delete g.ResizeObserver;
  }
});

void test('the playhead handle is a 44 by 44 target in the axis band (TL-9)', () => {
  assert.equal(AXIS_HEIGHT, 44);
  const tree = serialize(trackTree(computeTimeline(byName('b1')), 'ls-'));
  assert.match(tree, /class="ls-tl-handle" x="-22" y="0" width="44" height="44"/);
});

void test('the outcome glyph is hidden until the outcome happens (TL-4)', () => {
  const css = readFileSync(new URL('../../src/styles/timeline.css', import.meta.url), 'utf8');
  assert.match(css, /\.ls-tl-mark \.ls-tl-glyph \{[^}]*visibility: hidden/);
  assert.match(css, /\[data-phase='done'\] \.ls-tl-glyph[^{]*\{[^}]*visibility: visible/);
  // A bar before its step is `future`, so its glyph is hidden by that rule.
  const s = setup(example('idempotent-retry.json'), 'b1-lesson.json');
  const bar = s.el.find((e) => e.getAttribute('data-id') === 'bar:m2');
  assert.equal(bar?.getAttribute('data-phase'), 'future');
  s.player.seek(s.player.stepCount);
  assert.equal(bar.getAttribute('data-phase'), 'done');
});

void test('tick labels never meet at any width, 768 included (RSP-10)', () => {
  for (const name of ['toy', 'b1', 'faulted']) {
    for (const width of [480, 600, 768, 800, 849, 900, 1200]) {
      const model = computeTimeline(byName(name), width);
      const spans = model.ticks.map((k) => {
        const w = `${String(k.t)} ms`.length * TICK_CHAR;
        return k.anchor === 'end'
          ? { from: k.x - 3 - w, to: k.x - 3 }
          : { from: k.x + 3, to: k.x + 3 + w };
      });
      for (let i = 1; i < spans.length; i++) {
        const a = spans[i - 1];
        const b = spans[i];
        assert.ok(
          a && b && a.to + TICK_GAP <= b.from,
          `${name}@${String(width)}: tick ${String(i)}`,
        );
      }
      assert.equal(model.ticks.at(-1)?.t, model.tMax, 'the end label stays');
      assert.equal(model.ticks[0]?.t, 0, 'the first stays');
    }
  }
  // Where labels would meet, one is dropped.
  const narrow = computeTimeline(byName('b1'), 480);
  assert.ok(narrow.ticks.length < TICKS_MAX);
});

void test('a rebuild by a resize keeps focus on the roved mark (2.4.3, 2.4.7)', () => {
  const g = globalThis as { ResizeObserver?: unknown };
  let fire: () => void = () => undefined;
  g.ResizeObserver = class {
    constructor(cb: () => void) {
      fire = cb;
    }
    observe(): void {}
    disconnect(): void {}
  };
  try {
    const s = setup(example('idempotent-retry.json'), 'b1-lesson.json');
    const find = (id: string) => s.el.find((e) => e.getAttribute('data-id') === id);
    const mark = find('bar:m3');
    assert.ok(mark);
    mark.fire('focusin');
    mark.focus();
    assert.equal(s.doc.activeElement?.getAttribute('data-id'), 'bar:m3');
    const track = s.el.find((e) => e.getAttribute('class') === 'ls-tl-track');
    assert.ok(track);
    track.rect = { left: 0, top: 0, width: 700, height: 100 };
    fire();
    const again = find('bar:m3');
    assert.ok(again && again !== mark, 'the track was rebuilt');
    // Compare ids, not nodes: a failing deepEqual on two DOM trees runs out of memory.
    assert.ok(s.doc.activeElement === again, 'focus is on the new node, not the removed one');
    assert.equal(
      s.doc.activeElement.getAttribute('data-id'),
      'bar:m3',
      'focus is on the same mark in the new track',
    );
    // Focus that was elsewhere stays there.
    const other = s.doc.createElement('button');
    other.setAttribute('data-id', 'other');
    s.host.appendChild(other);
    other.focus();
    track.rect = { left: 0, top: 0, width: 640, height: 100 };
    fire();
    assert.equal(s.doc.activeElement.getAttribute('data-id'), 'other');
  } finally {
    delete g.ResizeObserver;
  }
});

void test('the gutter, the axis and the bracket labels are not read inside the toolbar', () => {
  const tree = serialize(trackTree(computeTimeline(byName('b1')), 'ls-'));
  for (const c of ['ls-tl-lanes', 'ls-tl-axis', 'ls-tl-brackets'])
    assert.match(tree, new RegExp(`class="${c}" aria-hidden="true"`));
});

void test('a crowded B1 keeps a mark in every step that had one: the pick is not in trace order', () => {
  const base = clone(example('idempotent-retry.json'));
  const first = computeTimeline(buildTimeline({ trace: base, lesson: lesson('b1-lesson.json') }));
  const stepsBefore = new Set(first.marks.map((m) => m.step));
  assert.ok(stepsBefore.size >= 3);
  assert.equal(first.truncated, 0);
  const events = base.events as unknown as Record<string, unknown>[];
  const crowd: Record<string, unknown>[] = [];
  for (let i = 0; i < 300; i++) {
    crowd.push({
      seq: 0,
      t: 0,
      kind: 'send',
      actor: 'client',
      edge: 'client-to-api',
      payload: { msg: `p${String(i)}`, op: 'ping' },
    });
    crowd.push({
      seq: 0,
      t: 0,
      kind: 'receive',
      actor: 'api',
      edge: 'client-to-api',
      payload: { msg: `p${String(i)}` },
    });
  }
  const all = [events[0], ...crowd, ...events.slice(1)].map((e, seq) => ({ ...e, seq }));
  const trace = { ...base, events: all } as unknown as Trace;
  const timeline = buildTimeline({ trace, lesson: lesson('b1-lesson.json') });
  const model = computeTimeline(timeline);
  assert.ok(model.truncated > 0);
  assert.equal(model.marks.length, MARKS_MAX);
  const stepsAfter = new Set(model.marks.map((m) => m.step));
  // The 300 pings sit in the first step. Every later step that held a mark still holds one:
  // a pick in trace order would spend all 24 marks on the crowd.
  for (const step of stepsBefore) assert.ok(stepsAfter.has(step), `step ${String(step)}`);
  assert.ok(model.marks.filter((m) => m.step === 0).length < MARKS_MAX);
});

void test('brackets are capped at four, however many concurrent groups there are', () => {
  const base = clone(example('toy-request-response.json'));
  const events: Record<string, unknown>[] = [
    { seq: 0, t: 0, kind: 'marker', actor: 'client', marker: 'start', payload: {} },
  ];
  for (let g = 0; g < 8; g++) {
    for (const [actor, edge] of [
      ['client', 'client-to-service'],
      ['service', 'service-to-client'],
    ] as const) {
      events.push({
        seq: events.length,
        t: g * 10,
        kind: 'send',
        actor,
        edge,
        concurrent: `g${String(g)}`,
        payload: { msg: `${actor}${String(g)}`, op: 'ping' },
      });
    }
  }
  const trace = { ...base, events } as unknown as Trace;
  const model = computeTimeline(buildTimeline({ trace, lesson: lesson('toy-lesson.json') }));
  assert.equal(model.brackets.length, BRACKETS_MAX);
});

void test('more violations than marks are capped at MARKS_MAX flags', () => {
  const src = byName('duplicate-without-key');
  const violated = src.checked.trace.events.find(
    (e) => e.kind === 'invariant' && e.payload.status === 'violated',
  );
  assert.ok(violated);
  const base = clone(example('duplicate-without-key.json'));
  const events = [...(base.events as unknown as Record<string, unknown>[])];
  const template = clone(violated) as unknown as Record<string, unknown>;
  const lastT = events.at(-1)?.['t'] as number;
  for (let i = 0; i < 40; i++) events.push({ ...template, seq: events.length, t: lastT + i });
  const trace = { ...base, events } as unknown as Trace;
  const model = computeTimeline(buildTimeline({ trace }));
  assert.equal(model.marks.length, MARKS_MAX);
  assert.ok(model.marks.every((m) => m.kind === 'flag'));
  assert.ok(model.truncated > 0);
});

/** A media query the test flips: `cross(true)` is the window going under 768 px. */
function fakeNarrow(matches: boolean) {
  const listeners = new Set<() => void>();
  const query = {
    matches,
    addEventListener(_type: 'change', l: () => void) {
      listeners.add(l);
    },
    removeEventListener(_type: 'change', l: () => void) {
      listeners.delete(l);
    },
  };
  const cross = (to: boolean): void => {
    query.matches = to;
    for (const l of [...listeners]) l();
  };
  return { query, cross, listeners };
}

const markOf = (e: UiElement | null): string | null =>
  e === null ? null : (e.getAttribute('data-mark') ?? e.getAttribute('data-id'));

void test('crossing under 768 px moves focus from the track to the strip (2.4.3, 2.4.7)', () => {
  const mq = fakeNarrow(false);
  const s = setup(example('idempotent-retry.json'), 'b1-lesson.json', undefined, mq.query);
  s.player.seek(2);
  const strip = s.el.find((e) => e.getAttribute('class') === 'ls-tl-strip');
  assert.ok(strip);
  const stripIds = (): string[] => {
    const out: string[] = [];
    for (const li of strip.children) {
      const id = li.children[0]?.getAttribute('data-mark');
      if (id) out.push(id);
    }
    return out;
  };
  const inStrip = stripIds();
  assert.ok(inStrip.length > 0, 'the step has marks in the strip');
  const id = inStrip[inStrip.length - 1] ?? '';
  // The roved mark is in the strip: focus goes to its button.
  const mark = s.el.find((e) => e.getAttribute('data-id') === id);
  assert.ok(mark);
  mark.fire('focusin');
  mark.focus();
  mq.cross(true);
  assert.equal(s.doc.activeElement?.getAttribute('class'), 'ls-button ls-tl-strip-mark');
  assert.equal(markOf(s.doc.activeElement), id, 'the same mark, in the strip');
  // The roved mark is not in the strip: focus goes to the first strip button.
  mq.cross(false);
  const away = s.el.find(
    (e) =>
      e.getAttribute('data-seq') !== null && !inStrip.includes(e.getAttribute('data-id') ?? ''),
  );
  assert.ok(away);
  away.fire('focusin');
  away.focus();
  mq.cross(true);
  assert.equal(markOf(s.doc.activeElement), inStrip[0], 'the first strip button');
  // Focus dropped to <body> before the change: the last place in the track still counts.
  // Chromium fires focusout with relatedTarget null as CSS hides the track, before `change`.
  mq.cross(false);
  mark.fire('focusin');
  mark.fire('focusout', { relatedTarget: null });
  s.doc.activeElement = null;
  mq.cross(true);
  assert.equal(markOf(s.doc.activeElement), id);
});

void test('crossing back over 768 px moves focus from the strip to the track (2.4.3, 2.4.7)', () => {
  const mq = fakeNarrow(true);
  const s = setup(example('idempotent-retry.json'), 'b1-lesson.json', undefined, mq.query);
  s.player.seek(2);
  const strip = s.el.find((e) => e.getAttribute('class') === 'ls-tl-strip');
  const button = strip?.children.at(-1)?.children[0];
  assert.ok(button);
  const id = button.getAttribute('data-mark');
  button.fire('focusin');
  button.focus();
  mq.cross(false);
  assert.equal(s.doc.activeElement?.getAttribute('data-id'), id, 'the same mark, in the track');
  assert.equal(s.doc.activeElement.getAttribute('tabindex'), '0', 'and it is the roved stop');
  // A collapsed track (768 to 1199 px): its toggle takes focus.
  mq.cross(true);
  const toggle = s.el.find((e) => e.getAttribute('class')?.includes('ls-tl-toggle') === true);
  assert.ok(toggle);
  toggle.fire('click');
  button.fire('focusin');
  const again = strip.children.at(-1)?.children[0];
  assert.ok(again);
  again.fire('focusin');
  again.focus();
  mq.cross(false);
  assert.ok(s.doc.activeElement === toggle, 'the toggle of the collapsed track');
  // Focus on another control is left where it is.
  toggle.fire('click');
  const other = s.doc.createElement('button');
  other.setAttribute('data-id', 'other');
  s.host.appendChild(other);
  mq.cross(true);
  other.focus();
  mq.cross(false);
  assert.equal(s.doc.activeElement.getAttribute('data-id'), 'other');
  // Focus that left the timeline for another control is no longer the timeline's.
  mq.cross(true);
  const first = strip.children[0]?.children[0];
  assert.ok(first);
  first.fire('focusin');
  first.fire('focusout', { relatedTarget: other });
  s.doc.activeElement = null;
  mq.cross(false);
  assert.equal(s.doc.activeElement, null, 'nothing is moved');
  s.tl.destroy();
  assert.equal(mq.listeners.size, 0, 'destroy removes the media query listener');
});

void test('a step with no marks in the strip sends focus to the timeline region', () => {
  const mq = fakeNarrow(false);
  const s = setup(pings(60), 'toy-lesson.json', undefined, mq.query);
  const model = s.tl.model;
  assert.ok(model);
  const empty = model.steps.findIndex(
    (_, i) => !model.marks.some((m) => m.step === i || (m.kind === 'bar' && m.endStep === i)),
  );
  assert.ok(empty >= 0, 'pings(60) leaves a step without a mark on the track');
  s.player.seek(empty + 1);
  const mark = s.el.find((e) => e.getAttribute('data-seq') !== null);
  assert.ok(mark);
  mark.fire('focusin');
  mark.focus();
  mq.cross(true);
  assert.ok(s.doc.activeElement === s.el, 'the timeline region');
  assert.equal(s.el.getAttribute('tabindex'), '-1');
});

void test('one mark left out is said in the singular', () => {
  const plain = setup(pings(MARKS_MAX + 1), 'toy-lesson.json');
  assert.equal(plain.tl.model?.truncated, 1);
  const note = plain.el.find((e) => e.getAttribute('class') === 'ls-tl-more-note');
  assert.equal(note?.textContent, '1 more mark not on the track');
  const wired = setup(pings(MARKS_MAX + 1), 'toy-lesson.json', () => undefined);
  const button = wired.el.find(
    (e) => e.getAttribute('class')?.includes('ls-tl-more-button') === true,
  );
  assert.equal(button?.textContent, '1 more mark not on the track, listed in the transcript');
});

void test('the playhead line lets pointer events through to the marks', () => {
  const css = readFileSync(new URL('../../src/styles/timeline.css', import.meta.url), 'utf8');
  assert.match(css, /\.ls-tl-playhead line \{[^}]*pointer-events: none/);
});

/** Whether a node is still in the strip (a removed button has lost its parent). */
const inStripNow = (strip: UiElement, e: UiElement | null): boolean => {
  for (let n = e; n; n = n.parentElement) if (n === strip) return true;
  return false;
};

void test('a resize rebuild after the breakpoint keeps focus on the strip button (2.4.3)', () => {
  const g = globalThis as { ResizeObserver?: unknown };
  let fire: () => void = () => undefined;
  g.ResizeObserver = class {
    constructor(cb: () => void) {
      fire = cb;
    }
    observe(): void {}
    disconnect(): void {}
  };
  try {
    const mq = fakeNarrow(false);
    const s = setup(example('idempotent-retry.json'), 'b1-lesson.json', undefined, mq.query);
    s.player.seek(2);
    const strip = s.el.find((e) => e.getAttribute('class') === 'ls-tl-strip');
    assert.ok(strip);
    const id = strip.children.at(-1)?.children[0]?.getAttribute('data-mark');
    assert.ok(id);
    const mark = s.el.find((e) => e.getAttribute('data-id') === id);
    assert.ok(mark);
    mark.fire('focusin');
    mark.focus();
    // 200% zoom from 1280: the media query changes first, then the track is resized.
    mq.cross(true);
    const before = s.doc.activeElement;
    assert.equal(before?.getAttribute('data-mark'), id);
    const track = s.el.find((e) => e.getAttribute('class') === 'ls-tl-track');
    assert.ok(track);
    track.rect = { left: 0, top: 0, width: 640, height: 100 };
    fire();
    assert.equal(s.tl.model?.width, 640, 'the track was rebuilt');
    assert.ok(s.doc.activeElement !== before, 'the strip was redrawn');
    assert.equal(s.doc.activeElement?.getAttribute('data-mark'), id, 'the same mark');
    assert.ok(inStripNow(strip, s.doc.activeElement), 'on a button that is in the strip');
  } finally {
    delete g.ResizeObserver;
  }
});

void test('a step change redraws the strip under focus without dropping it (2.4.3)', () => {
  const s = setup(
    example('idempotent-retry.json'),
    'b1-lesson.json',
    undefined,
    fakeNarrow(true).query,
  );
  s.player.seek(2);
  const strip = s.el.find((e) => e.getAttribute('class') === 'ls-tl-strip');
  assert.ok(strip);
  const button = strip.children[0]?.children[0];
  assert.ok(button);
  button.fire('focusin');
  button.focus();
  // ArrowRight or End with focus in the strip steps the player; the strip is drawn again.
  for (let p = 3; p <= s.player.stepCount; p++) {
    s.player.seek(p);
    const active = s.doc.activeElement;
    assert.ok(active !== null && active !== button, `step ${String(p)}: a new node`);
    const onButton = inStripNow(strip, active);
    const onRegion = active === s.el;
    assert.ok(onButton || onRegion, `step ${String(p)}: focus stays in the timeline`);
    if (onButton) assert.equal(active.getAttribute('class'), 'ls-button ls-tl-strip-mark');
    if (onRegion) {
      assert.equal(s.el.getAttribute('tabindex'), '-1');
      break;
    }
  }
  // A step with no marks sends focus to the timeline region.
  const e = setup(pings(60), 'toy-lesson.json', undefined, fakeNarrow(true).query);
  const model = e.tl.model;
  assert.ok(model);
  const empty = model.steps.findIndex(
    (_, i) => !model.marks.some((m) => m.step === i || (m.kind === 'bar' && m.endStep === i)),
  );
  assert.ok(empty > 0);
  e.player.seek(empty);
  const list = e.el.find((x) => x.getAttribute('class') === 'ls-tl-strip');
  const first = list?.children[0]?.children[0];
  assert.ok(first);
  assert.ok(first.getAttribute('data-mark'), 'the step before holds a mark');
  first.focus();
  e.player.seek(empty + 1);
  assert.ok(e.doc.activeElement === e.el, 'the timeline region');
  // A bar listed in the step it starts in and the step it ends in keeps focus on its mark.
  const t = setup(
    example('idempotent-retry.json'),
    'b1-lesson.json',
    undefined,
    fakeNarrow(true).query,
  );
  const bar = t.tl.model?.marks.find(
    (m) => m.kind === 'bar' && m.endStep !== null && m.endStep > m.step,
  );
  assert.ok(bar?.kind === 'bar' && bar.endStep !== null, 'B1 has a bar over two steps');
  t.player.seek(bar.step + 1);
  const tStrip = t.el.find((x) => x.getAttribute('class') === 'ls-tl-strip');
  assert.ok(tStrip);
  const own = tStrip.find((x) => x.getAttribute('data-mark') === bar.id);
  assert.ok(own);
  own.focus();
  t.player.seek(bar.endStep + 1);
  assert.ok(t.doc.activeElement !== own, 'the strip was redrawn');
  assert.equal(t.doc.activeElement?.getAttribute('data-mark'), bar.id, 'the same mark');
  assert.ok(inStripNow(tStrip, t.doc.activeElement));
});

void test('the collapse toggle is a timeline place: under 768 px focus goes to the strip', () => {
  const mq = fakeNarrow(false);
  const s = setup(example('idempotent-retry.json'), 'b1-lesson.json', undefined, mq.query);
  s.player.seek(2);
  const strip = s.el.find((e) => e.getAttribute('class') === 'ls-tl-strip');
  assert.ok(strip);
  const firstId = strip.children[0]?.children[0]?.getAttribute('data-mark');
  assert.ok(firstId);
  const toggle = s.el.find((e) => e.getAttribute('class')?.includes('ls-tl-toggle') === true);
  assert.ok(toggle);
  toggle.fire('focusin');
  toggle.focus();
  mq.cross(true);
  assert.equal(s.doc.activeElement?.getAttribute('data-mark'), firstId, 'the first strip button');
  // Focus already dropped to <body> from the hidden toggle: the same.
  mq.cross(false);
  toggle.fire('focusin');
  // Chromium fires focusout (relatedTarget null) when CSS hides the side, before `change`.
  toggle.fire('focusout', { relatedTarget: null });
  s.doc.activeElement = null;
  mq.cross(true);
  const after = s.doc.activeElement as UiElement | null;
  assert.equal(after?.getAttribute('data-mark'), firstId);
});

void test('a change that leaves focus on the side that still shows moves nothing', () => {
  const mq = fakeNarrow(true);
  const s = setup(example('idempotent-retry.json'), 'b1-lesson.json', undefined, mq.query);
  s.player.seek(2);
  const strip = s.el.find((e) => e.getAttribute('class') === 'ls-tl-strip');
  const last = strip?.children.at(-1)?.children[0];
  assert.ok(last);
  last.fire('focusin');
  last.focus();
  // Still narrow (a change event that does not cross, or one fired twice): focus stays.
  mq.cross(true);
  assert.ok(s.doc.activeElement === last, 'the strip button keeps focus');
  // Wide, with focus in the track: a second wide change leaves it on its mark.
  mq.cross(false);
  const onTrack = s.doc.activeElement as UiElement | null;
  assert.equal(onTrack?.getAttribute('data-id'), last.getAttribute('data-mark'));
  mq.cross(false);
  assert.ok(s.doc.activeElement === onTrack);
});

void test('the retry counter reads "Retries N" and shows only from the first retry (TL-13)', () => {
  const wrapOf = (s: ReturnType<typeof setup>) =>
    s.el.find((e) => e.getAttribute('data-metric') === 'resends')?.parentElement ?? null;
  // A happy path with an attempt number on its only send: no counter.
  const happy = setup(example('toy-request-response.json'), null);
  const sends = (happy.player.timeline?.checked.trace.events ?? []).filter(
    (e) => e.kind === 'send',
  );
  assert.ok(sends.length > 0);
  happy.player.seek(happy.player.stepCount);
  assert.equal(wrapOf(happy)?.hasAttribute('hidden'), true, 'no resend, no counter');
  // The retry trace: attempt 1 then attempt 2. One resend, so the counter appears.
  const retry = setup(example('idempotent-retry.json'), 'b1-lesson.json');
  const label = () => wrapOf(retry)?.children[0]?.textContent;
  const value = () =>
    retry.el.find((e) => e.getAttribute('data-metric') === 'resends')?.textContent;
  assert.equal(label(), 'Retries');
  assert.equal(wrapOf(retry)?.hasAttribute('hidden'), true, 'hidden before the first send');
  retry.player.seek(retry.player.stepCount);
  assert.equal(wrapOf(retry)?.hasAttribute('hidden'), false);
  assert.equal(value(), '1', 'two sends carry an attempt, one of them above 1');
  retry.player.seek(0);
  assert.equal(wrapOf(retry)?.hasAttribute('hidden'), true, 'a seek back hides it again');
});

void test('a send with attempt 1 is not a resend, and attempt 2 and 3 are (TL-13)', () => {
  const trace = clone(example('idempotent-retry.json'));
  const sends = trace.events.filter((e) => e.kind === 'send') as unknown as {
    payload: { attempt?: number };
  }[];
  for (const e of sends) delete e.payload.attempt;
  assert.equal(computeTimeline(buildTimeline({ trace })).counters.at(-1)?.resends, 0);
  sends.forEach((e, i) => (e.payload.attempt = i + 1));
  assert.equal(
    computeTimeline(buildTimeline({ trace })).counters.at(-1)?.resends,
    sends.length - 1,
  );
});

void test('an at-most flag reads as the bar does, lower case after a comma (#237)', () => {
  const trace = JSON.parse(
    readFileSync(new URL('../fixtures/at-most-two-violations.json', import.meta.url), 'utf8'),
  ) as Trace;
  const model = computeTimeline(buildTimeline({ trace }));
  const names = model.marks.filter((m) => m.kind === 'flag').map((m) => m.name);
  assert.equal(names.length, 2);
  assert.match(
    names[0] ?? '',
    /^Violated: reply in budget, past the 500 ms limit \(\d+ ms measured\), /,
  );
  assert.match(names[1] ?? '', /^Violated: queue wait, past the 1\u202f000 ms limit /);
  for (const n of names) assert.doesNotMatch(n, /measured \d+ milliseconds/);
});
