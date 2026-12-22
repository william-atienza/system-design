// The next step, prepared while a step plays (P0-41 slice 4, #201): the queue runs one unit per
// frame after the regions' frames, holds at most two entries with one unit in flight, drops a
// stale unit whole, and requests nothing once paused. The player queues step p + 1 and only that
// step, stages on demand after a seek, and draws exactly what direct staging draws. A step that
// switches scenario draws no frame in its commit: the staging draws over it (#234).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWaapiDriver } from '../src/anim/waapi-driver.ts';
import type { FrameSource } from '../src/player/frames.ts';
import { PREFETCH_DELAY, PREFETCH_ENTRIES, PrefetchQueue } from '../src/player/prefetch.ts';
import { Player } from '../src/player/player.ts';
import type { PreparedStage, StepTransition } from '../src/render/renderer.ts';
import { createSvgRenderer } from '../src/render/svg/renderer.ts';
import type { PatchDocument } from '../src/render/svg/patch.ts';
import type { Timeline } from '../src/scheduler/timeline.ts';
import type { Lesson, Trace } from '../src/types/index.ts';
import { readFileSync } from 'node:fs';
import { FakeTimeline, example, flush, lesson } from './helpers.ts';
import { FakeDocument, FakeElement } from './render/fake-dom.ts';

/** A frame source driven by hand: `frame()` runs the callbacks requested so far. */
class ManualFrames implements FrameSource {
  #next = 1;
  readonly waiting = new Map<number, () => void>();
  /** The most requests ever waiting at once. */
  most = 0;
  request(callback: () => void): number {
    const id = this.#next++;
    this.waiting.set(id, callback);
    this.most = Math.max(this.most, this.waiting.size);
    return id;
  }
  cancel(handle: number): void {
    this.waiting.delete(handle);
  }
  frame(n = 1): void {
    for (let i = 0; i < n; i++) {
      const now = [...this.waiting.values()];
      this.waiting.clear();
      for (const cb of now) cb();
    }
  }
}

/** A preparation of `units` units that logs each one. */
function fakePrepared(log: string[], name: string, units = 2): PreparedStage {
  let left = units;
  return {
    transition: {} as StepTransition,
    get done() {
      return left === 0;
    },
    advance() {
      if (left === 0) return false;
      left -= 1;
      log.push(`${name} unit`);
      return true;
    },
  };
}

/** 1, 2, ... n. */
const upTo = (n: number): number[] => [...Array(n).keys()].map((k) => k + 1);

const tl = (name: string): Timeline => ({ name }) as unknown as Timeline;

void test('the queue runs one unit per frame, after the regions have drawn', () => {
  const frames = new ManualFrames();
  const queue = new PrefetchQueue(frames, () => 1);
  const log: string[] = [];
  const a = tl('a');
  queue.schedule(a, 1, 1, () => {
    log.push('make');
    return fakePrepared(log, 'p');
  });
  assert.deepEqual(log, [], 'nothing runs when it is queued');
  frames.frame(PREFETCH_DELAY - 1);
  assert.deepEqual(log, [], 'no unit in the frames where the card, timeline and bar draw');
  frames.frame();
  assert.deepEqual(log, ['make']);
  frames.frame();
  assert.deepEqual(log, ['make', 'p unit']);
  frames.frame();
  assert.deepEqual(log, ['make', 'p unit', 'p unit']);
  assert.equal(queue.requested, false, 'done: no frame requested');
  assert.equal(frames.most, 1, 'one unit in flight');
  const prepared = queue.take(a, 1);
  assert.equal(prepared?.done, true);
  assert.deepEqual(queue.indexes, [], 'a taken entry leaves the queue');
  assert.equal(queue.take(a, 1), undefined);
});

void test('the queue holds at most two entries', () => {
  const frames = new ManualFrames();
  const queue = new PrefetchQueue(frames, () => 1);
  const log: string[] = [];
  const a = tl('a');
  for (let i = 1; i <= 4; i++) queue.schedule(a, i, 1, () => fakePrepared(log, String(i)));
  assert.equal(PREFETCH_ENTRIES, 2);
  assert.deepEqual(queue.indexes, [3, 4]);
  assert.equal(frames.waiting.size, 1, 'one unit in flight');
  assert.equal(queue.take(a, 1), undefined, 'an entry pushed out is gone');
  assert.equal(queue.take(tl('b'), 4), undefined, 'the timeline is part of the key');
});

void test('pause keeps what is built and requests nothing; a stale unit is dropped whole', () => {
  const frames = new ManualFrames();
  let generation = 1;
  const queue = new PrefetchQueue(frames, () => generation);
  const log: string[] = [];
  const a = tl('a');
  queue.schedule(a, 1, 1, () => fakePrepared(log, 'p'));
  frames.frame(PREFETCH_DELAY + 1);
  assert.deepEqual(log, ['p unit']);
  queue.pause();
  assert.equal(frames.waiting.size, 0, 'paused: no frame requested');
  generation = 2;
  // Resumed: the same step under the new generation carries on where it stopped.
  queue.schedule(a, 1, 2, () => {
    throw new Error('the kept entry is not rebuilt');
  });
  frames.frame(PREFETCH_DELAY);
  assert.deepEqual(log, ['p unit', 'p unit']);
  // A unit of an older generation (a seek or load happened since) is dropped with its entry.
  queue.schedule(a, 2, 2, () => fakePrepared(log, 'q'));
  generation = 3;
  frames.frame(PREFETCH_DELAY + 2);
  assert.deepEqual(queue.indexes, [1]);
  assert.equal(frames.waiting.size, 0);
  queue.clear();
  assert.deepEqual(queue.indexes, []);
});

void test('with no frame source nothing is queued', () => {
  const queue = new PrefetchQueue(null, () => 1);
  queue.schedule(tl('a'), 1, 1, () => {
    throw new Error('never made');
  });
  assert.deepEqual(queue.indexes, []);
});

interface Rig {
  readonly player: Player;
  readonly host: FakeElement;
  readonly clock: FakeTimeline;
  /** Index of every step prepared, in order. */
  readonly prepared: number[];
  /** For every step staged: its index and whether it came prepared. */
  readonly staged: string[];
  /** For every frame drawn (render): the position of the player when it was drawn. */
  readonly drawn: number[];
}

const site = new URL('../../site/fixtures/', import.meta.url);
const read = (path: string): unknown => JSON.parse(readFileSync(new URL(path, site), 'utf8'));

type Load = Parameters<Player['load']>[0];
const LOADS: Record<string, () => Load> = {
  b1: () => ({ trace: example('idempotent-retry.json'), lesson: lesson('b1-lesson.json') }),
  // The toy lesson over its scenarios: a step that crosses to another scenario's timeline (#146).
  'toy over its scenarios': () => {
    const t = (id: string): Trace => read(`traces/toy/${id}.json`) as Trace;
    const fixed = t('fixed-reply-lost');
    return {
      lesson: read('lessons/toy/lesson.json') as Lesson,
      trace: fixed,
      scenarios: [t('happy-path'), t('naive-reply-lost'), fixed],
    };
  },
};

function rig(
  frames: FrameSource | null,
  load: Load = LOADS.b1?.() as Load,
  motion: 'full' | 'reduce' = 'full',
): Rig {
  const doc = new FakeDocument();
  const host = new FakeElement('http://www.w3.org/1999/xhtml', 'div');
  const renderer = createSvgRenderer({
    document: doc as unknown as PatchDocument,
    host: host as unknown as Element,
  });
  const clock = new FakeTimeline();
  const prepared: number[] = [];
  const staged: string[] = [];
  const index = (tr: StepTransition): number => tr.timeline.steps.indexOf(tr.step);
  const prepare = renderer.prepare?.bind(renderer);
  assert.ok(prepare, 'the SVG renderer prepares');
  const stage = renderer.stage.bind(renderer);
  renderer.prepare = (tr) => {
    prepared.push(index(tr));
    return prepare(tr);
  };
  renderer.stage = (tr, p) => {
    staged.push(`${String(index(tr))}${p ? ' prepared' : ''}`);
    return stage(tr, p);
  };
  const drawn: number[] = [];
  const render = renderer.render.bind(renderer);
  renderer.render = (frame) => {
    drawn.push(player.position);
    render(frame);
  };
  const player = new Player({
    renderer,
    driver: createWaapiDriver({ clock: clock.clock }),
    frames,
    motion,
  });
  player.load(load);
  return { player, host, clock, prepared, staged, drawn };
}

/** Let step `i` of `r` end, and any A11Y-6 hold after it. */
async function finishStep(r: Rig, starts: number[], i: number): Promise<void> {
  while (r.player.status === 'playing' && starts.length === i + 1) {
    r.clock.advance(1e6);
    await flush();
  }
}

for (const [name, load] of Object.entries(LOADS)) {
  for (const motion of ['full', 'reduce'] as const) {
    void test(`in play, only step p + 1 is prepared, and it draws what direct staging draws (${name}, ${motion} motion)`, async () => {
      const frames = new ManualFrames();
      const ahead = rig(frames, load(), motion);
      const direct = rig(null, load(), motion);
      const steps = ahead.player.stepCount;
      assert.ok(steps > 3);
      const starts: number[] = [];
      const directStarts: number[] = [];
      ahead.player.on('step-start', ({ index }) => starts.push(index));
      direct.player.on('step-start', ({ index }) => directStarts.push(index));
      const a = ahead.player.play();
      const d = direct.player.play();
      await flush();
      for (let i = 0; i < steps; i++) {
        assert.equal(starts.at(-1), i);
        assert.equal(ahead.host.html, direct.host.html, `step ${String(i)} draws the same`);
        frames.frame(PREFETCH_DELAY + 4);
        // While step p plays, the queue holds step p + 1 and nothing else.
        assert.deepEqual(ahead.prepared, upTo(Math.min(i + 1, steps - 1)));
        assert.equal(frames.waiting.size, 0, 'prepared in full, then no frame requested');
        await finishStep(ahead, starts, i);
        await finishStep(direct, directStarts, i);
      }
      await Promise.all([a, d]);
      assert.equal(ahead.player.status, 'finished');
      assert.equal(ahead.host.html, direct.host.html, 'the end frame is the same');
      assert.equal(frames.most, 1, 'one unit in flight');
      assert.deepEqual(
        ahead.staged,
        [...Array(steps).keys()].map((k) => (k === 0 ? '0' : `${String(k)} prepared`)),
        'every step after the first comes prepared',
      );
      assert.ok(
        direct.staged.every((x) => !x.includes('prepared')),
        'no frame source: on demand',
      );
    });
  }
}

void test('paused, nothing is staged; a seek stages on demand; Previous is unchanged', async () => {
  const frames = new ManualFrames();
  const r = rig(frames);
  void r.player.play();
  await flush();
  frames.frame(PREFETCH_DELAY + 1);
  assert.deepEqual(r.prepared, [1]);
  r.player.pause();
  assert.equal(frames.waiting.size, 0, 'paused: no frame requested');
  frames.frame(10);
  // Resume: the kept entry for step 1 carries on and is used.
  void r.player.play();
  await flush();
  frames.frame(PREFETCH_DELAY + 4);
  assert.deepEqual(r.prepared, [1], 'the kept entry is not prepared again');
  r.clock.advance(1e6);
  await flush();
  assert.deepEqual(r.staged, ['0', '1 prepared']);
  // A seek, forward or back (Previous is seek(p - 1)), drops the queue: the next step is built on
  // demand, and nothing is prepared for the step before.
  r.player.seek(3);
  assert.equal(frames.waiting.size, 0);
  r.player.seek(2);
  void r.player.step();
  await flush();
  assert.deepEqual(r.staged.slice(2), ['2']);
  frames.frame(PREFETCH_DELAY + 1);
  assert.deepEqual(r.prepared, [1, 3], 'step() queues p + 1 while it plays');
  r.clock.advance(1e6);
  await flush();
  assert.equal(r.player.status, 'paused');
  assert.equal(frames.waiting.size, 0, 'after step(), paused: no frame requested');
  assert.ok(
    r.prepared.every((p, n) => n === 0 || p > (r.prepared[n - 1] ?? 0)),
    'never a step before',
  );
});

void test('after a seek, Back and a replay, the prefetching player draws what a direct one draws', async () => {
  for (const load of Object.values(LOADS)) {
    const frames = new ManualFrames();
    const ahead = rig(frames, load());
    const direct = rig(null, load());
    const both = [ahead, direct];
    const same = (where: string) => {
      assert.equal(ahead.host.html, direct.host.html, where);
    };
    const step = async (where: string, units: number): Promise<void> => {
      for (const r of both) void r.player.step();
      await flush();
      same(`${where}: the stage`);
      // The next step is prepared in part or in full while this one plays.
      frames.frame(units);
      for (const r of both) r.clock.advance(1e6);
      await flush();
      same(`${where}: the end`);
    };
    await step('step 0', PREFETCH_DELAY + 6);
    await step('step 1, prepared', PREFETCH_DELAY + 6);
    // Step 2 is prepared now, and the learner goes elsewhere: it is dropped, not drawn later.
    for (const r of both) r.player.seek(0);
    same('restart');
    await step('step 0 again', PREFETCH_DELAY + 1);
    for (const r of both) r.player.seek(3);
    same('seek');
    for (const r of both) r.player.seek(2);
    same('back');
    await step('step 2 after Back', PREFETCH_DELAY + 6);
    // Replay: the step just shown, from its start.
    for (const r of both) r.player.seek(2);
    await step('step 2 replayed', PREFETCH_DELAY + 6);
    assert.ok(ahead.prepared.length > 0);
    assert.ok(
      ahead.staged.some((x) => !x.includes('prepared')),
      'a stale preparation is not used after a seek',
    );
  }
});

for (const motion of ['full', 'reduce'] as const) {
  void test(`a step that switches scenario draws no frame in its commit (#234, ${motion} motion)`, async () => {
    const load = LOADS['toy over its scenarios'];
    assert.ok(load);
    const r = rig(new ManualFrames(), load(), motion);
    const designs: number[] = [];
    r.player.on('design', ({ position }) => designs.push(position));
    const starts: number[] = [];
    r.player.on('step-start', ({ index }) => starts.push(index));
    r.drawn.length = 0;
    const done = r.player.play();
    await flush();
    for (let i = 0; i < r.player.stepCount; i++) await finishStep(r, starts, i);
    await done;
    assert.ok(designs.length > 0, 'the run crosses to another scenario');
    const steps = r.player.stepCount;
    // Full motion: only the last end frame is drawn; the staging draws everything else. Reduced
    // motion draws every step's end frame (A11Y-1), and still no frame at a switch.
    assert.deepEqual(
      r.drawn,
      motion === 'full' ? [steps] : [...Array(steps).keys()].map((k) => k + 1),
    );
  });
}

void test('a staging that fails at a switch still draws the frame it switched to', async () => {
  const load = LOADS['toy over its scenarios'];
  assert.ok(load);
  const r = rig(null, load());
  const first = [...Array(r.player.stepCount).keys()].find(
    (i) => i > 0 && r.player.timelineAt(i) !== r.player.timelineAt(i - 1),
  );
  assert.ok(first !== undefined, 'the toy lesson switches scenario');
  r.player.seek(first);
  const errors: string[] = [];
  r.player.on('error', ({ error }) => errors.push(error.message));
  // Make the staging fail: the driver refuses the step.
  r.player.setMotion('full', {
    play: () => {
      throw new Error('refused');
    },
    hold: () => {
      throw new Error('refused');
    },
  });
  r.drawn.length = 0;
  await r.player.step();
  await flush();
  assert.deepEqual(errors, ['refused']);
  assert.equal(r.player.timeline, r.player.timelineAt(first), 'on the switched-to timeline');
  assert.deepEqual(r.drawn.at(-1), first, 'the frame at the switch is drawn');
});
