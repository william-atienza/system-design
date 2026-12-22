// The public player API: load, seek, step, play, pause, speed and events out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWaapiDriver } from '../src/anim/waapi-driver.ts';
import { isPlayerError } from '../src/errors.ts';
import { Player } from '../src/player/player.ts';
import type { PlayerEventType } from '../src/player/events.ts';
import { FakeTimeline, RecordingRenderer, example, flush, lesson } from './helpers.ts';

const retry = example('idempotent-retry.json');
const b1 = lesson('b1-lesson.json');

function record(player: Player): string[] {
  const log: string[] = [];
  const types: PlayerEventType[] = [
    'load',
    'step-start',
    'step-complete',
    'seek',
    'play',
    'pause',
    'finish',
    'speed',
  ];
  for (const type of types) player.on(type, (d) => log.push(`${type} ${JSON.stringify(d)}`));
  return log;
}

void test('a loaded player opens paused on the first frame (MOT-12)', () => {
  const renderer = new RecordingRenderer();
  const player = new Player({ renderer });
  const log = record(player);
  assert.equal(player.status, 'empty');
  player.load({ trace: retry, lesson: b1 });
  assert.equal(player.status, 'paused');
  assert.equal(player.position, 0);
  assert.equal(player.stepCount, 8);
  assert.equal(renderer.frames.length, 1);
  assert.equal(renderer.frames[0]?.step, null);
  assert.equal(renderer.frames[0].state, player.timeline?.frames[0]);
  assert.deepEqual(log, ['load {"steps":8}']);
});

void test('play runs every step in order and finishes', async () => {
  const renderer = new RecordingRenderer();
  const player = new Player({ renderer });
  player.load({ trace: retry, lesson: b1 });
  const log = record(player);
  await player.play();
  assert.equal(player.status, 'finished');
  assert.equal(player.position, 8);
  assert.deepEqual(log.slice(0, 3), [
    'play {"position":0}',
    'step-start {"index":0}',
    'step-complete {"index":0}',
  ]);
  assert.equal(log.at(-1), 'finish {"position":8}');
  assert.equal(log.filter((l) => l.startsWith('step-complete')).length, 8);
  assert.equal(renderer.staged.length, 8);
  // Playing again at the end does nothing.
  await player.play();
  assert.equal(log.filter((l) => l.startsWith('play')).length, 1);
});

void test('step plays one step and pauses', async () => {
  const player = new Player();
  player.load({ trace: retry, lesson: b1 });
  const log = record(player);
  await player.step();
  assert.equal(player.position, 1);
  assert.equal(player.status, 'paused');
  assert.deepEqual(log, [
    'play {"position":0}',
    'step-start {"index":0}',
    'step-complete {"index":0}',
    'pause {"position":1}',
  ]);
});

void test('seek shows a precomputed frame and validates its position', () => {
  const renderer = new RecordingRenderer();
  const player = new Player({ renderer });
  player.load({ trace: retry, lesson: b1 });
  player.seek(3);
  assert.equal(player.scene, player.timeline?.frames[3]);
  assert.equal(renderer.frames.at(-1)?.step?.index, 2);
  player.seek(8);
  assert.equal(player.status, 'finished');
  for (const bad of [-1, 9, 1.5, Number.NaN]) {
    assert.throws(
      () => {
        player.seek(bad);
      },
      (e: unknown) => isPlayerError(e, 'invalid-call'),
    );
  }
  player.seekMarker('reply-lost');
  assert.equal(player.position, 2);
  assert.throws(
    () => {
      player.seekMarker('nope');
    },
    (e: unknown) => isPlayerError(e, 'invalid-call'),
  );
});

void test('calls before a load are typed errors', () => {
  const player = new Player();
  assert.throws(
    () => {
      player.seek(0);
    },
    (e: unknown) => isPlayerError(e, 'invalid-call'),
  );
  assert.throws(
    () => player.play(),
    (e: unknown) => isPlayerError(e, 'invalid-call'),
  );
});

void test('a bad trace throws and keeps the loaded one', () => {
  const player = new Player();
  player.load({ trace: retry, lesson: b1 });
  player.seek(2);
  assert.throws(
    () => {
      player.loadTrace({ ...retry, schema_version: '9.0' });
    },
    (e: unknown) => isPlayerError(e, 'unsupported-version'),
  );
  assert.equal(player.position, 2);
  assert.equal(player.stepCount, 8);
});

void test('speed: 0.5, 1 and 2 only, applied to the running animations (MOT-11)', async () => {
  const clock = new FakeTimeline();
  const player = new Player({
    renderer: new RecordingRenderer(clock),
    driver: createWaapiDriver({ clock: clock.clock }),
  });
  player.load({ trace: retry, lesson: b1 });
  assert.throws(
    () => {
      player.setSpeed(3);
    },
    (e: unknown) => isPlayerError(e, 'invalid-call'),
  );
  player.setSpeed(2);
  void player.step();
  await flush();
  assert.ok(clock.animations.length > 0);
  assert.ok(clock.animations.every((a) => a.playbackRate === 2));
  player.setSpeed(0.5);
  assert.ok(
    clock.animations.filter((a) => a.playState === 'running').every((a) => a.playbackRate === 0.5),
  );
  player.pause();
});

void test('changing motion keeps the position and rebuilds the durations', () => {
  const player = new Player();
  player.load({ trace: retry, lesson: b1 });
  player.seek(4);
  player.setMotion('reduce');
  assert.equal(player.position, 4);
  assert.ok(player.timeline?.steps.every((s) => s.intents.every((i) => i.duration <= 120)));
  player.loadLesson(b1);
  assert.equal(player.position, 0);
});

void test('a renderer error stops playback with an error event, not a crash', async () => {
  const player = new Player({
    renderer: {
      render() {
        /* draws nothing */
      },
      stage() {
        throw new Error('boom');
      },
      destroy() {
        /* nothing */
      },
    },
  });
  player.load({ trace: retry, lesson: b1 });
  const errors: string[] = [];
  player.on('error', ({ error }) => errors.push(error.code));
  await player.play();
  assert.deepEqual(errors, ['invalid-call']);
  assert.equal(player.status, 'paused');
  assert.equal(player.position, 0);
});

void test('the trace can play without a lesson', async () => {
  const player = new Player();
  player.load({ trace: example('toy-request-response.json') });
  await player.play();
  assert.equal(player.position, 3);
  player.destroy();
  assert.equal(player.status, 'empty');
});

// The hold hook of a predict question (P1-143, PRD-10, PRD-11, PRD-13).
void test('a hold stops continuous play after a step as a pause, and refuses step and play', async () => {
  const player = new Player({ renderer: new RecordingRenderer() });
  player.load({ trace: retry, lesson: b1 });
  const log = record(player);
  const asked: boolean[] = [];
  let holding = false;
  player.on('step-complete', ({ index }) => {
    if (index === 1) holding = true;
  });
  player.hold = ({ request }) => {
    asked.push(request);
    return holding;
  };
  await player.play();
  // Steps 0 and 1 played; the loop paused at the end of step 1, as a step-by-step pause does.
  assert.equal(player.position, 2);
  assert.equal(player.status, 'paused');
  assert.equal(player.continuous, false);
  assert.equal(log.at(-1), 'pause {"position":2}');
  assert.equal(log.filter((l) => l.startsWith('step-start')).length, 2);
  // A request while held changes nothing: no event, no step, and the hook hears a request.
  const before = log.length;
  await player.step();
  await player.play();
  assert.equal(player.position, 2);
  assert.equal(log.length, before);
  assert.ok(asked.includes(true));
  // Released, play goes on to the end.
  holding = false;
  await player.play();
  assert.equal(player.status, 'finished');
  assert.equal(player.position, 8);
});

void test('a hold with no question changes nothing, and step-by-step play still pauses once per step', async () => {
  const player = new Player({ renderer: new RecordingRenderer() });
  player.load({ trace: retry, lesson: b1 });
  player.hold = () => false;
  await player.step();
  assert.equal(player.position, 1);
  assert.equal(player.status, 'paused');
  await player.play();
  assert.equal(player.status, 'finished');
});
