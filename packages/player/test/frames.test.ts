// A step change split over frames (#188): the queue runs late calls in order, a stop runs what
// waits at once, and a region's player hears a step's events late only while the player plays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWaapiDriver } from '../src/anim/waapi-driver.ts';
import { FrameQueue, STEP_FRAMES, inFrame, type FrameSource } from '../src/player/frames.ts';
import { Player } from '../src/player/player.ts';
import { FakeTimeline, RecordingRenderer, example, flush, lesson } from './helpers.ts';

/** A frame source driven by hand: `frame()` runs the callbacks requested so far. */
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

void test('the queue runs each call after its frames, earliest first, in queue order', () => {
  const frames = new ManualFrames();
  const queue = new FrameQueue(frames);
  const log: string[] = [];
  queue.later(2, () => log.push('timeline'));
  queue.later(1, () => log.push('card'));
  queue.later(2, () => log.push('bar'));
  assert.deepEqual(log, []);
  assert.equal(frames.waiting.size, 1, 'one frame request at a time');
  frames.frame();
  assert.deepEqual(log, ['card']);
  frames.frame();
  assert.deepEqual(log, ['card', 'timeline', 'bar']);
  assert.equal(frames.waiting.size, 0, 'nothing left requested');
  assert.equal(queue.pending, 0);
});

void test('a flush runs everything at once and leaves no frame requested', () => {
  const frames = new ManualFrames();
  const queue = new FrameQueue(frames);
  const log: string[] = [];
  queue.later(2, () => log.push('timeline'));
  queue.later(1, () => log.push('card'));
  queue.flush();
  assert.deepEqual(log, ['card', 'timeline']);
  assert.equal(frames.waiting.size, 0);
});

void test('with no frame source every call runs at once', () => {
  const queue = new FrameQueue(null);
  const log: string[] = [];
  queue.later(2, () => log.push('now'));
  assert.deepEqual(log, ['now']);
});

void test('a region hears a step in play late, and everything before a stop', async () => {
  const frames = new ManualFrames();
  const queue = new FrameQueue(frames);
  const clock = new FakeTimeline();
  const player = new Player({
    renderer: new RecordingRenderer(clock),
    driver: createWaapiDriver({ clock: clock.clock }),
  });
  // As the element does: any other event runs what waits first.
  for (const type of ['seek', 'pause', 'finish', 'load', 'play'] as const) {
    player.on(type, () => {
      queue.flush();
    });
  }
  const card = inFrame(player, queue, STEP_FRAMES.card);
  const log: string[] = [];
  card.on('step-start', ({ index }) =>
    log.push(`start ${String(index)} at ${String(card.position)}`),
  );
  card.on('step-complete', ({ index }) => log.push(`complete ${String(index)}`));
  card.on('seek', ({ position }) => log.push(`seek ${String(position)}`));
  player.load({ trace: example('idempotent-retry.json'), lesson: lesson('b1-lesson.json') });
  assert.equal(card.stepCount, player.stepCount, 'the region reads the same player');

  const done = card.step();
  await flush();
  assert.deepEqual(log, [], 'step-start waits for the next frame while playing');
  frames.frame();
  assert.deepEqual(log, ['start 0 at 0']);
  clock.advance(1e6);
  await done;
  // The step ended and the player paused: the pause ran the waiting completion at once.
  assert.deepEqual(log, ['start 0 at 0', 'complete 0']);
  assert.equal(frames.waiting.size, 0, 'a paused player leaves no frame requested');
  card.seek(0);
  const last: string | undefined = log[log.length - 1];
  assert.equal(last, 'seek 0', 'a seek is heard at once');
});

void test('a late listener reads the player as it was when the event was sent', () => {
  const frames = new ManualFrames();
  const queue = new FrameQueue(frames);
  const listeners: ((d: { index: number }) => void)[] = [];
  const fake = {
    status: 'playing',
    position: 1,
    timeline: 'scenario-a',
    stepCount: 9,
    scene: null,
    scenario: 'a',
    on(_type: string, listener: (d: { index: number }) => void) {
      listeners.push(listener);
      return () => undefined;
    },
  };
  const bar = inFrame(fake as unknown as Player, queue, STEP_FRAMES.bar);
  const seen: string[] = [];
  bar.on('step-complete', ({ index }) => {
    seen.push(`${String(index)} ${String(bar.position)} ${bar.timeline as unknown as string}`);
  });
  for (const l of listeners) l({ index: 0 });
  // The next step starts in the same task and moves to another scenario's timeline.
  fake.timeline = 'scenario-b';
  frames.frame();
  frames.frame();
  assert.deepEqual(seen, ['0 1 scenario-a']);
  assert.equal(bar.timeline, 'scenario-b', 'outside a late listener: the player as it is');
});
