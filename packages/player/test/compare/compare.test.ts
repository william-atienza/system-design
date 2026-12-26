// Compare mode (P1-24): the designs it pairs, the strip checked against both traces, steps lined
// up by marker with a hold where a side lacks one, and the one clock: B never commits in A's frame,
// A never starts a step before B has finished the last one, and seek, pause and speed reach both.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWaapiDriver } from '../../src/anim/waapi-driver.ts';
import { FrameQueue, type FrameSource } from '../../src/player/frames.ts';
import { Player } from '../../src/player/player.ts';
import { buildTimeline } from '../../src/scheduler/timeline.ts';
import { compareDesigns, defaultPair } from '../../src/compare/designs.ts';
import { hasEnded, stripRows, tally } from '../../src/compare/strip.ts';
import { barState } from '../../src/invariant-bar/state.ts';
import { LAG, linkClock } from '../../src/compare/clock.ts';
import type { Lesson, Trace } from '../../src/types/index.ts';
import { FakeTimeline, RecordingRenderer, clone, flush } from '../helpers.ts';

const golden = (id: string): Trace =>
  JSON.parse(
    readFileSync(
      new URL(`../../../../lessons/b1-idempotency-keys/golden/${id}.snap.json`, import.meta.url),
      'utf8',
    ),
  ) as Trace;
/** B1 as `sdc build` compiles it, without its prose. */
const b1 = JSON.parse(
  readFileSync(new URL('../fixtures/b1-compiled-lesson.json', import.meta.url), 'utf8'),
) as Lesson;
const naive = golden('naive-reply-lost');
const keyed = golden('keyed-reply-lost');

class ManualFrames implements FrameSource {
  #next = 1;
  readonly waiting = new Map<number, () => void>();
  request(callback: () => void): number {
    const id = this.#next++;
    this.waiting.set(id, callback);
    return id;
  }
  cancel(handle: number): void {
    this.waiting.delete(handle);
  }
  frame(): void {
    const now = [...this.waiting.values()];
    this.waiting.clear();
    for (const cb of now) cb();
  }
}

void test('B1 pairs its naive, fixed and two alternative designs, naive against fixed first', () => {
  const designs = compareDesigns(b1);
  assert.deepEqual(
    designs.map((d) => [d.scenario, d.name]),
    [
      ['naive-reply-lost', 'Naive design'],
      ['keyed-reply-lost', 'Fixed design'],
      ['unique-reference-reply-lost', 'Unique reference design'],
      ['dedupe-window-reply-lost', 'Dedupe window design'],
    ],
  );
  assert.deepEqual(defaultPair(b1, designs, 0), ['naive-reply-lost', 'keyed-reply-lost']);
  const alt = b1.steps.findIndex((s) => s.id === 'alt-unique-reference');
  assert.deepEqual(defaultPair(b1, designs, alt), [
    'keyed-reply-lost',
    'unique-reference-reply-lost',
  ]);
  assert.deepEqual(defaultPair(b1, designs, alt + 1), [
    'keyed-reply-lost',
    'dedupe-window-reply-lost',
  ]);
  // Without an alternative's run the pair falls back to the first two designs.
  assert.deepEqual(defaultPair(b1, designs.slice(0, 2), alt), [
    'naive-reply-lost',
    'keyed-reply-lost',
  ]);
});

void test('part 5 with more steps than alternatives: the extra steps pair the first one (B2)', () => {
  const lesson = {
    steps: ['fix', 'alternatives', 'alternatives', 'alternatives', 'trade-offs'].map((part) => ({
      part,
    })),
    parts: {
      break: { scenario: 'naive' },
      fix: { scenario: 'fixed' },
      alternatives: {
        designs: [
          { id: 'one', scenario: 'one' },
          { id: 'later', scenario: 'naive' },
        ],
      },
    },
  } as unknown as Lesson;
  const designs = compareDesigns(lesson);
  assert.deepEqual(
    designs.map((d) => d.scenario),
    ['naive', 'fixed', 'one'],
  );
  assert.deepEqual(
    lesson.steps.map((_, i) => defaultPair(lesson, designs, i)),
    [
      ['naive', 'fixed'],
      ['fixed', 'one'],
      ['fixed', 'one'],
      ['fixed', 'naive'],
      ['naive', 'fixed'],
    ],
  );
});

void test('part 5 that plays its second alternative pairs the first two (B7)', () => {
  const lesson = (plays: string): Lesson =>
    ({
      steps: ['fix', 'alternatives', 'alternatives', 'trade-offs'].map((part) => ({ part })),
      parts: {
        break: { scenario: 'naive' },
        fix: { scenario: 'fixed' },
        alternatives: {
          scenario: plays,
          designs: [
            { id: 'half-up', scenario: 'up' },
            { id: 'half-even', scenario: 'even' },
          ],
        },
      },
    }) as unknown as Lesson;
  const pairs = (plays: string): [string, string][] => {
    const l = lesson(plays);
    return l.steps.map((_, i) => defaultPair(l, compareDesigns(l), i));
  };
  assert.deepEqual(pairs('even'), [
    ['naive', 'fixed'],
    ['up', 'even'],
    ['up', 'even'],
    ['naive', 'fixed'],
  ]);
  // Only the runs on offer are chosen: without one of the two, the fix pairs with the other.
  const l = lesson('even');
  const some = (id: string) => compareDesigns(l).filter((d) => d.scenario !== id);
  assert.deepEqual(defaultPair(l, some('up'), 2), ['fixed', 'even']);
  assert.deepEqual(defaultPair(l, some('even'), 1), ['fixed', 'up']);
  assert.deepEqual(pairs('up').slice(1, 3), [
    ['fixed', 'up'],
    ['fixed', 'even'],
  ]);
});

/** The strip's counts, read straight off a trace's events before the event `end`. */
function counted(trace: Trace, end = trace.events.length) {
  const events = trace.events.slice(0, end);
  const inv = events.filter((e) => e.kind === 'invariant').at(-1);
  return {
    ms: Math.max(...events.map((e) => e.t)),
    messages: events.filter((e) => e.kind === 'send').length,
    writes: events.filter((e) => ['row-insert', 'row-update', 'post-entry'].includes(e.kind))
      .length,
    violated: inv?.kind === 'invariant' && inv.payload.status === 'violated' ? 1 : 0,
  };
}

void test('the strip matches both traces, at the end and part way', () => {
  const a = buildTimeline({ trace: naive, lesson: b1 });
  const b = buildTimeline({ trace: keyed, lesson: b1 });
  const end = a.steps.length;
  assert.deepEqual(tally(a, end), counted(naive));
  assert.deepEqual(tally(b, end), counted(keyed));
  assert.deepEqual(stripRows(a, b, end), [
    { label: 'Latency', a: '2 110 ms', b: '2 050 ms', diff: '−60 ms' },
    { label: 'Mes\u00adsages', a: '12 messages', b: '10 messages', diff: '−2 messages' },
    { label: 'Storage writes', a: '8 writes', b: '6 writes', diff: '−2 writes' },
    { label: 'In\u00advari\u00adants', a: '1 violated', b: 'Holds', diff: '−1 violated' },
  ]);
  // After `reply-lost`, before either resend: same time and messages, the key table's two writes.
  const p = b1.steps.findIndex((s) => s.id === 'reply-lost') + 1;
  const retry = (t: Trace) => t.events.findIndex((e) => e.marker === 'app-retry');
  const x = counted(naive, retry(naive));
  const y = counted(keyed, retry(keyed));
  assert.deepEqual({ ...tally(a, p), violated: 0 }, { ...x, violated: 0 });
  assert.deepEqual({ ...tally(b, p), violated: 0 }, { ...y, violated: 0 });
  assert.deepEqual(
    stripRows(a, b, p).map((r) => r.diff),
    ['Same', 'Same', '+2 writes', 'Same'],
  );
  assert.equal(stripRows(a, b, 0)[3]?.a, 'Not checked yet');
  assert.equal(stripRows(a, b, 0)[1]?.diff, 'Same');
});

void test('the strip counts each violated rule: money, quantity, or the two at once (D2)', () => {
  const file = (id: string) =>
    new URL(`../../../../lessons/d2-queues-and-logs/golden/${id}.snap.json`, import.meta.url);
  const run = (id: string) =>
    buildTimeline({ trace: JSON.parse(readFileSync(file(id), 'utf8')) as Trace });
  const [late, log, discard] = [run('queue-late'), run('log-late'), run('queue-discard')];
  assert.deepEqual(stripRows(late, log, Math.min(late.steps.length, log.steps.length))[3], {
    label: 'In\u00advari\u00adants',
    a: '2 violated',
    b: 'Holds',
    diff: '−2 violated',
  });
  // At each position, the count is that of the rows of the bar.
  for (const t of [late, log, discard])
    for (let p = 0; p <= t.steps.length; p++) {
      const rows = barState(t, p).items.map((i) => i.status);
      const checked = rows.some((s) => s !== 'unknown');
      const violated = rows.filter((s) => s === 'violated').length;
      assert.equal(tally(t, p).violated, checked ? violated : null, `position ${String(p)}`);
    }
  // The money rule alone: the queue with no dead letters.
  assert.equal(tally(discard, discard.steps.length).violated, 1);
});

void test('steps line up by marker, and a side that lacks a marker holds still there', () => {
  const a = buildTimeline({ trace: naive, lesson: b1 });
  const b = buildTimeline({ trace: keyed, lesson: b1 });
  assert.equal(a.steps.length, b.steps.length);
  for (const [i, s] of a.steps.entries()) {
    const t = b.steps[i] ?? s;
    assert.equal(t.marker, s.marker);
    // Each side opens a step at the same marker of its own run.
    if (s.end > s.first && t.end > t.first && i > 0)
      assert.equal(
        keyed.events[t.first]?.marker,
        naive.events[s.first]?.marker,
        `step ${String(i)}`,
      );
  }
  // Take `charged` out of side B: its step `good-day` is empty there, and `one-tap` runs on.
  const lacking = clone(keyed);
  for (const e of lacking.events)
    if (e.marker === 'charged') delete (e as { marker?: string }).marker;
  const c = buildTimeline({ trace: lacking, lesson: b1 });
  const good = b1.steps.findIndex((s) => s.id === 'good-day');
  assert.equal(c.steps[good]?.first, c.steps[good]?.end, 'B holds in good-day');
  assert.ok((a.steps[good]?.end ?? 0) > (a.steps[good]?.first ?? 0), 'A plays good-day');
  assert.ok(!c.steps[good]?.intents.some((i) => i.seq >= 0), 'nothing of B moves in it');
});

/** Two players linked as compare mode links them, on one fake clock and hand-run frames. */
function linked() {
  const frames = new ManualFrames();
  const clock = new FakeTimeline();
  const make = (): Player =>
    new Player({
      renderer: new RecordingRenderer(clock),
      driver: createWaapiDriver({ clock: clock.clock }),
      frames: null,
    });
  const a = make();
  const b = make();
  a.load({ lesson: b1, trace: naive });
  b.load({ lesson: b1, trace: keyed });
  const unlink = linkClock(a, b, new FrameQueue(frames));
  let frame = 0;
  const log: { side: string; type: string; index: number; frame: number }[] = [];
  for (const [side, p] of [
    ['a', a],
    ['b', b],
  ] as const) {
    for (const type of ['step-start', 'step-complete'] as const)
      p.on(type, ({ index }) => log.push({ side, type, index, frame }));
  }
  /**
   * One frame: the callbacks requested in an earlier frame run, then the clock moves 16 ms (a
   * frame request is a 1 ms animation, which finishes in the next animation update).
   */
  const tick = async (): Promise<void> => {
    frame += 1;
    frames.frame();
    await flush();
    clock.advance(16);
    await flush();
  };
  return { a, b, log, tick, unlink, frames };
}

void test('one clock: B commits LAG frames after A, A waits for B, both reach the end', async () => {
  const { a, b, log, tick } = linked();
  const done = a.play();
  await flush();
  for (let n = 0; n < 20_000 && (a.status !== 'finished' || b.status !== 'finished'); n++)
    await tick();
  await done;
  assert.equal(a.position, a.stepCount);
  assert.equal(b.position, b.stepCount);
  const at = (side: string, type: string, index: number): number =>
    log.find((e) => e.side === side && e.type === type && e.index === index)?.frame ?? -1;
  let shared = 0;
  for (let i = 0; i < a.stepCount; i++) {
    const fa = at('a', 'step-start', i);
    const fb = at('b', 'step-start', i);
    assert.ok(fa >= 0 && fb >= 0, `both sides start step ${String(i)}`);
    assert.equal(fb, fa + LAG, `B starts step ${String(i)} ${String(LAG)} frames after A`);
    if (fa === fb) shared += 1;
    if (i > 0) {
      assert.ok(
        fa > at('b', 'step-complete', i - 1),
        `A starts step ${String(i)} after B finished step ${String(i - 1)}`,
      );
    }
  }
  assert.equal(shared, 0, 'no frame holds both commits');
});

void test('seek, pause and speed reach side B; a pause at a boundary stops B there', async () => {
  const { a, b, tick } = linked();
  a.seek(3);
  assert.equal(b.position, 3);
  a.setSpeed(2);
  assert.equal(b.speed, 2);
  void a.play();
  for (let n = 0; n < 5; n++) await tick();
  assert.equal(b.status, 'playing');
  a.pause();
  assert.equal(b.status, 'paused');
  a.seek(0);
  // A single step: both play step 0, then both stop at position 1.
  void a.step();
  for (let n = 0; n < 2000 && (a.status === 'playing' || b.status === 'playing'); n++) await tick();
  assert.equal(a.position, 1);
  assert.equal(b.position, 1);
  assert.equal(b.status, 'paused');
});

void test('unlinked, the players run alone again and wait on nothing', async () => {
  const { a, b, unlink, frames } = linked();
  unlink();
  assert.equal(a.gate, null);
  assert.equal(b.gate, null);
  a.seek(2);
  assert.equal(b.position, 0, 'a seek no longer reaches B');
  await flush();
  assert.equal(frames.waiting.size, 0);
});

void test('CMP-13: a run has ended when no later step holds an event of it', () => {
  for (const trace of [naive, keyed]) {
    const t = buildTimeline({ trace, lesson: b1 });
    // Each B1 run is over at step 5. The steps after it hold no event of the run.
    assert.deepEqual(
      [0, 1, 4, 5, 6, t.steps.length].map((p) => hasEnded(t, p)),
      [false, false, false, true, true, true],
    );
  }
});
