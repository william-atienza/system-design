// The invariant bar (P1-22): state from the trace at a position, text and glyph for each status,
// the value line and the gauge as money from minor units, no live region of its own, and two bars
// on one host for compare mode.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Player } from '../player/player.ts';
import { mountLive } from '../a11y/live.ts';
import { createWaapiDriver } from '../anim/waapi-driver.ts';
import {
  example,
  FakeTimeline,
  flush,
  lesson,
  twoViolations,
  type FakeAnimation,
} from '../../test/helpers.ts';
import { UiDocument, UiElement, html, htmlDoc, ui } from '../../test/ui-fake.ts';
import { gaugeWords, mountInvariantBar } from './bar.ts';
import { BAR_MAX, barState, discrepancyOf, violationText } from './state.ts';
import { parseMoney } from '../money.ts';
import type { Trace } from '../types/index.ts';
import { readFileSync } from 'node:fs';
import { sentenceFor } from '../a11y/sentences.ts';
import { violationsIn } from '../a11y/live.ts';
import { stateDiff } from '../card/state-diff.ts';

function setup(trace: Trace | string = 'duplicate-without-key.json', withLesson = true) {
  const doc = new UiDocument();
  const host = doc.createElement('sd-player');
  const player = new Player();
  host.setAttribute('data-gauge-exact', 'expected');
  host.setAttribute('data-gauge-at-most', 'limit');
  host.setAttribute('data-gauge-from', '0');
  host.setAttribute('data-gauge-to', '2x');
  const words = gaugeWords(html(host));
  const bar = mountInvariantBar({ document: htmlDoc(doc), host: html(host), player, words });
  player.load({
    trace: typeof trace === 'string' ? example(trace) : trace,
    lesson: withLesson ? lesson('b1-lesson.json') : undefined,
  });
  return { doc, host, player, bar, el: ui(bar.element) };
}

/** A clock whose animations tell their end, as a real Animation does. */
function ticking() {
  const line = new FakeTimeline();
  const told = new Set<unknown>();
  const tick = async (ms: number): Promise<void> => {
    line.advance(ms);
    for (const a of line.animations as (FakeAnimation & { onfinish?: () => void })[])
      if (a.playState === 'finished' && !told.has(a)) {
        told.add(a);
        a.onfinish?.();
      }
    await flush();
  };
  return { driver: createWaapiDriver({ clock: line.clock }), tick };
}

for (const motion of ['full', 'reduce'] as const)
  void test(`in a step, a check changes at its event (${motion} motion)`, async () => {
    const { driver, tick } = ticking();
    const s = setup();
    s.player.setMotion(motion, driver);
    const check = s.player.timeline?.steps
      .flatMap((step, index) => step.intents.map((i) => ({ i, index })))
      .find(({ i }) => i.kind === 'invariant');
    assert.ok(check && check.i.start > 100);
    const first = () => {
      const row = rows(s.el)[0];
      assert.ok(row);
      return status(row);
    };
    s.player.seek(check.index);
    assert.equal(first(), 'unknown');
    void s.player.step();
    await flush();
    if (motion === 'full') {
      await tick(check.i.start - 1);
      assert.equal(first(), 'unknown', 'before its event');
    }
    // In reduced motion the scene has the end of the step at once, and so has the bar.
    if (motion === 'full') await tick(1);
    assert.equal(s.player.status, 'playing', 'the step still plays');
    assert.equal(first(), 'violated');
    // The step is left: the bar is again that of the position.
    s.player.seek(check.index);
    assert.equal(first(), 'unknown');
  });

const rows = (el: UiElement): UiElement[] => el.children[0]?.children ?? [];
const status = (row: UiElement): string | null => row.getAttribute('data-status');

void test('violation text is money from minor units, in the plan form', () => {
  assert.equal(
    violationText('Customer charged twice', parseMoney('24000', 'EUR'), parseMoney('12000', 'EUR')),
    'Customer charged twice: violated. 240.00 EUR, expected 120.00 EUR (+120.00 EUR).',
  );
  // Above 2^53 the difference is still exact, and a shortfall carries the minus sign (PAL-4).
  assert.equal(
    violationText(
      'x',
      parseMoney('9007199254740993', 'JPY'),
      parseMoney('9007199254740990', 'JPY'),
    ),
    'x: violated. 9\u202f007\u202f199\u202f254\u202f740\u202f993 JPY, expected 9\u202f007\u202f199\u202f254\u202f740\u202f990 JPY (+3 JPY).',
  );
  assert.equal(
    violationText('y', parseMoney('12000', 'EUR'), parseMoney('24000', 'EUR')),
    'y: violated. 120.00 EUR, expected 240.00 EUR (\u2212120.00 EUR).',
  );
});

void test('amounts use their currency exponent, three decimals for KWD and BHD', () => {
  assert.equal(
    violationText('k', parseMoney('1500', 'KWD'), parseMoney('500', 'KWD')),
    'k: violated. 1.500 KWD, expected 0.500 KWD (+1.000 KWD).',
  );
  assert.equal(
    violationText('b', parseMoney('1', 'BHD'), parseMoney('2001', 'BHD')),
    'b: violated. 0.001 BHD, expected 2.001 BHD (\u22122.000 BHD).',
  );
});

void test('amounts in two currencies show no difference, only the two amounts', () => {
  assert.equal(
    violationText('x', parseMoney('9007199254740993', 'JPY'), parseMoney('1', 'KWD')),
    'x: violated. 9\u202f007\u202f199\u202f254\u202f740\u202f993 JPY, expected 0.001 KWD.',
  );
  assert.equal(discrepancyOf(parseMoney('100', 'EUR'), parseMoney('100', 'USD')), null);
});

void test('a difference longer than 40 digits does not throw', () => {
  const big = '9'.repeat(40);
  const m = parseMoney(big, 'JPY');
  const n = parseMoney(big.slice(1), 'JPY');
  // 40 digits less 39 digits: still 40 digits, exact.
  assert.equal(discrepancyOf(m, n)?.minor, (BigInt(big) - BigInt(big.slice(1))).toString());
  // Two schema-valid 40-digit amounts of opposite sign differ by 41 digits: no difference is shown.
  const far = parseMoney(`-${big.slice(1)}`, 'JPY');
  assert.equal(discrepancyOf(m, far), null);
  const text = violationText('w', m, far);
  assert.ok(text.startsWith('w: violated. '));
  assert.ok(text.endsWith(' JPY.'));
  assert.ok(!text.includes('(+'));
});

void test('before the first event each invariant is not checked yet', () => {
  const s = setup();
  s.player.seek(0);
  const r = rows(s.el);
  assert.equal(r.length, 2);
  assert.ok(r.every((x) => status(x) === 'unknown'));
  assert.ok(r[0]?.textContent.includes('Not checked yet'));
  assert.equal(s.el.getAttribute('hidden'), null);
});

void test('the bar derives from the position: violated at the break, clear when scrubbed back', () => {
  const s = setup();
  const timeline = s.player.timeline;
  assert.ok(timeline);
  const at = timeline.stepOfSeq[7];
  assert.ok(at !== undefined);
  s.player.seek(at + 1);
  const r = rows(s.el);
  assert.equal(status(r[0] as UiElement), 'violated');
  assert.match(
    r[0]?.textContent ?? '',
    /Customer charged exactly onceViolated \u00b7 240\.00 EUR, expected 120\.00 EUR \(\+120\.00 EUR\)/,
  );
  assert.equal(s.el.getAttribute('data-state'), 'violated');
  s.player.seek(at);
  assert.notEqual(status(rows(s.el)[0] as UiElement), 'violated');
  assert.notEqual(s.el.getAttribute('data-state'), 'violated');
  // Same position, same bar: no hidden state.
  s.player.seek(at + 1);
  assert.equal(status(rows(s.el)[0] as UiElement), 'violated');
});

void test('a holding invariant shows a tick glyph, the word and the measured value', () => {
  const s = setup('idempotent-retry.json');
  s.player.seek(s.player.stepCount);
  const first = rows(s.el)[0];
  assert.ok(first);
  assert.equal(status(first), 'holds');
  assert.ok(first.find((e) => e.getAttribute('class')?.includes('ls-mark-tick') === true));
  assert.ok(first.textContent.includes('Holds'));
  assert.match(first.textContent, /\d+\.\d\d EUR/);
});

void test('the glyph is never the only signal: every row has a word', () => {
  const s = setup();
  const timeline = s.player.timeline;
  assert.ok(timeline);
  for (let p = 0; p <= s.player.stepCount; p++) {
    s.player.seek(p);
    for (const row of rows(s.el)) {
      assert.match(row.textContent, /Not checked yet|Holds \u00b7|Violated \u00b7/);
    }
  }
});

void test('at most four invariants show, and the rest are counted in words', () => {
  const s = setup();
  const timeline = s.player.timeline;
  assert.ok(timeline);
  const many = {
    ...timeline,
    spec: {
      ...timeline.spec,
      invariants: ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id, label: id })),
    },
  };
  const state = barState(many, 0);
  assert.equal(state.items.length, BAR_MAX);
  assert.equal(state.more, 2);
});

void test('the bar has no live region and sets no style or HTML', () => {
  const s = setup();
  s.player.seek(s.player.stepCount);
  assert.equal(
    s.el.find((e) => e.getAttribute('aria-live') !== null),
    null,
  );
  assert.equal(
    s.el.find((e) => e.getAttribute('role') === 'alert' || e.getAttribute('style') !== null),
    null,
  );
});

void test('exactly one assertive announcement per violation, however often the learner scrubs', () => {
  const doc = new UiDocument();
  const host = doc.createElement('sd-player');
  const player = new Player();
  mountInvariantBar({ document: htmlDoc(doc), host: html(host), player });
  const live = mountLive({
    document: htmlDoc(doc),
    host: html(host),
    player,
    content: () => undefined,
  });
  player.load({ trace: example('duplicate-without-key.json'), lesson: lesson('b1-lesson.json') });
  const timeline = player.timeline;
  assert.ok(timeline);
  const at = (timeline.stepOfSeq[7] ?? 0) + 1;
  const writes: string[] = [];
  const region = ui(live.assertive);
  const seen = (): void => {
    // The raw text: the region alternates a trailing no-break space, so each write differs.
    const t = region.textContent;
    if (t !== '' && writes.at(-1) !== t) writes.push(t);
  };
  player.seek(at);
  seen();
  player.seek(at); // same place again
  player.seek(Math.min(player.stepCount, at + 1));
  player.seek(at);
  seen();
  assert.equal(writes.length, 1, 'said once while the learner stays at or after the violation');
  assert.match(writes[0] ?? '', /Customer charged exactly once/);
  // Going back before it re-arms it, and arriving again says it again, once.
  player.seek(0);
  player.seek(at);
  seen();
  assert.equal(writes.length, 2, 'going back re-arms it: said once more, not before');
});

void test('two bars can share a page for compare mode, each with its own name and ids', () => {
  const doc = new UiDocument();
  const host = doc.createElement('sd-player');
  const a = new Player();
  const b = new Player();
  const barA = mountInvariantBar({
    document: htmlDoc(doc),
    host: html(host),
    player: a,
    label: 'Naive design invariants',
  });
  const barB = mountInvariantBar({
    document: htmlDoc(doc),
    host: html(host),
    player: b,
    label: 'Keyed design invariants',
  });
  a.load({ trace: example('duplicate-without-key.json'), lesson: lesson('b1-lesson.json') });
  b.load({ trace: example('idempotent-retry.json'), lesson: lesson('b1-lesson.json') });
  a.seek(a.stepCount);
  b.seek(b.stepCount);
  assert.equal(ui(barA.element).getAttribute('data-state'), 'violated');
  assert.equal(ui(barB.element).getAttribute('data-state'), 'holds');
  assert.notEqual(
    ui(barA.element).getAttribute('aria-label'),
    ui(barB.element).getAttribute('aria-label'),
  );
  barA.destroy();
  assert.equal(host.children.includes(ui(barA.element)), false);
});

void test('two invariants violated at once: each row has its own value line', () => {
  const s = setup(twoViolations());
  s.player.seek(s.player.stepCount);
  assert.deepEqual(rows(s.el).map(status), ['violated', 'violated']);
  // Computed from the minor units (360.00 less 120.00), not read from the trace's discrepancy field.
  assert.match(rows(s.el)[1]?.textContent ?? '', /\(\+240\.00 EUR\)/);
});

void test('the list says when it has exactly two rows, for the side-by-side form (INV-2)', () => {
  const list = (el: UiElement) => el.children[0];
  // With no lesson, the rows are the invariants that the trace checks.
  const s = setup(undefined, false);
  assert.equal(rows(s.el).length, 1);
  assert.equal(list(s.el)?.getAttribute('data-pair'), null);
  // The next run has two invariants, and the one after it has one again.
  s.player.load({ trace: twoViolations() });
  assert.equal(list(s.el)?.getAttribute('data-pair'), '');
  s.player.load({ trace: example('duplicate-without-key.json') });
  assert.equal(list(s.el)?.getAttribute('data-pair'), null);
});

void test('a row shows its label once and its amounts on the value line (INV-3, INV-11)', () => {
  const s = setup();
  s.player.seek((s.player.timeline?.stepOfSeq[7] ?? 0) + 1);
  const row = rows(s.el)[0];
  assert.ok(row);
  const text = (cls: string): string | undefined =>
    row.find((e) => e.getAttribute('class') === cls)?.textContent;
  assert.equal(text('ls-inv-label'), 'Customer charged exactly once');
  assert.equal(
    text('ls-inv-value'),
    'Violated \u00b7 240.00 EUR, expected 120.00 EUR (+120.00 EUR)',
  );
});

void test('the gauge: half full when it holds, both halves when doubled, none at zero (INV-12)', () => {
  const s = setup();
  const t = s.player.timeline;
  assert.ok(t);
  const at = (t.stepOfSeq[7] ?? 0) + 1;
  assert.deepEqual(barState(t, 0).items[0]?.gauge, [0, 0], 'empty before the first check');
  assert.deepEqual(barState(t, at).items[0]?.gauge, [1, 1], '240 of 120: full, and as much over');
  const held = setup('idempotent-retry.json').player;
  assert.ok(held.timeline);
  assert.deepEqual(barState(held.timeline, held.stepCount).items[0]?.gauge, [1, 0]);
  const quantity = setup(atMost(), false).player;
  assert.ok(quantity.timeline);
  // 610 ms against a limit of 500 ms: the excess is 110 of 500.
  assert.deepEqual(barState(quantity.timeline, quantity.stepCount).items[0]?.gauge, [1, 0.22]);
  // The mark says what it stands for: an expected amount, or a limit.
  const word = (el: UiElement) =>
    el.find((e) => e.getAttribute('class') === 'ls-gauge-word')?.textContent;
  assert.equal(word(s.el), 'expected');
  assert.equal(word(ui(setup(atMost(), false).bar.element)), 'limit');
  // It repeats the value line, so assistive technology skips it (INV-13).
  const gauge = s.el.find((e) => e.getAttribute('class') === 'ls-gauge');
  assert.equal(gauge?.getAttribute('aria-hidden'), 'true');
  // The labels of the ends are the page's words.
  assert.equal(gauge.textContent, '0expected2x');
  // The run expects zero at first and more later: the track is there, empty, at every position.
  const rise = atMost();
  const early = rise.events.find((e) => e.kind === 'invariant');
  assert.ok(early);
  (early.payload as unknown as Record<string, { qty: string }>)['expected'] = {
    ...(early.payload as unknown as Record<string, { qty: string }>)['expected'],
    qty: '0',
  };
  const rising = setup(rise, false).player;
  assert.ok(rising.timeline);
  assert.deepEqual(barState(rising.timeline, 0).items[0]?.gauge, [0, 0]);
  assert.deepEqual(barState(rising.timeline, 1).items[0]?.gauge, [0, 0]);
  // A run that expects zero at every check has no gauge.
  const zero = atMost();
  for (const e of zero.events) {
    if (e.kind !== 'invariant') continue;
    const p = e.payload as unknown as Record<string, { qty: string }>;
    const measured = p['measured'];
    if (!measured || !p['expected'] || !p['discrepancy']) continue;
    p['expected'].qty = '0';
    p['discrepancy'].qty = measured.qty;
    (p as Record<string, unknown>)['status'] = measured.qty === '0' ? 'holds' : 'violated';
  }
  const none = setup(zero, false);
  assert.equal(barState(none.player.timeline as never, 0).items[0]?.gauge, null);
});

function atMost(): Trace {
  return JSON.parse(
    readFileSync(
      new URL('../../test/fixtures/at-most-two-violations.json', import.meta.url),
      'utf8',
    ),
  ) as Trace;
}

void test('a quantity against its bound: "110 of 500 ms", the limit when violated, never money', () => {
  const s = setup(atMost(), false);
  // Before the replies: both hold, the cell reads the measured value against the bound.
  s.player.seek(1);
  const held = rows(s.el);
  assert.equal(held.length, 2);
  assert.deepEqual(held.map(status), ['holds', 'holds']);
  assert.match(held[0]?.textContent ?? '', /0 of 500 ms/);
  assert.match(held[1]?.textContent ?? '', /0 of 1\u202f000 ms/);
  s.player.seek(s.player.stepCount);
  const text = rows(s.el).map((r) => r.textContent);
  assert.match(
    text[0] ?? '',
    /reply in budgetViolated \u00b7 past the 500 ms limit \(610 ms measured\)/,
  );
  assert.match(
    text[1] ?? '',
    /queue waitViolated \u00b7 past the 1\u202f000 ms limit \(1\u202f200 ms measured\)/,
  );
  assert.doesNotMatch(text.join(' '), /[A-Z]{3}\b/);
  assert.doesNotMatch(text.join(' '), /\d of \d|over by/);
  // The announcement, the transcript and the state diff say the same.
  const t = s.player.timeline;
  assert.ok(t);
  const ev = t.checked.trace.events;
  const e9 = ev[9];
  assert.ok(e9);
  assert.equal(
    sentenceFor(t, e9)?.text,
    'reply in budget: violated. Past the 500 ms limit (610 ms measured).',
  );
  assert.deepEqual(
    violationsIn(t, t.steps.length - 1).map((v) => v.text),
    [
      'reply in budget: violated. Past the 500 ms limit (610 ms measured).',
      'queue wait: violated. Past the 1\u202f000 ms limit (1\u202f200 ms measured).',
    ],
  );
  const diff = stateDiff(t, t.steps.length - 1)
    .filter((l) => l.kind === 'invariant')
    .map((l) => l.text);
  assert.deepEqual(diff, [
    'reply in budget: violated, past the 500 ms limit (610 ms measured).',
    'queue wait: violated, past the 1\u202f000 ms limit (1\u202f200 ms measured).',
  ]);
});

void test('without a bound a quantity is an equality, and the bar says expected and the gap', () => {
  // The same trace read as exact (1.1): no bound, and the gap is measured minus expected, which
  // the trace check re-derives (#221), so every invariant is restated under the exact rule.
  const trace = atMost();
  (trace as { schema_version: string }).schema_version = '1.1';
  for (const e of trace.events) {
    if (e.kind !== 'invariant') continue;
    const p = e.payload as unknown as Record<string, unknown> & {
      measured: { qty: string };
      expected: { qty: string };
      discrepancy: { qty: string };
    };
    delete p['bound'];
    const gap = BigInt(p.measured.qty) - BigInt(p.expected.qty);
    p.discrepancy = { ...p.discrepancy, qty: String(gap) };
    p['status'] = gap === 0n ? 'holds' : 'violated';
  }
  const s = setup(trace, false);
  s.player.seek(s.player.stepCount);
  assert.match(
    rows(s.el)[0]?.textContent ?? '',
    /reply in budgetViolated \u00b7 610 ms, expected 500 ms \(\+110 ms\)/,
  );
});
