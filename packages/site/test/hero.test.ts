// The hero loop of the home page (P1-139, HOME-4 to HOME-6): the order of steps and holds, a stop
// that keeps its place, and the event name. The page's wiring is tested in e2e/a11y/home.spec.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  HERO_END_HOLD,
  HERO_HOLD,
  HERO_RATE,
  HeroLoop,
  READY_EVENT,
  slowed,
} from '../src/player/hero.ts';

type Outcome = 'finished' | 'cancelled';
type Handler = (event: { index: number }) => void;

/** A player and a driver that write what happens into one log. */
function fake(stepCount = 4) {
  const log: string[] = [];
  const handlers = new Map<string, Handler>();
  const player = {
    position: 0,
    stepCount,
    on(name: string, handler: Handler) {
      handlers.set(name, handler);
      return () => undefined;
    },
    step() {
      log.push(`step ${String(player.position + 1)}`);
      handlers.get('step-start')?.({ index: player.position });
      return Promise.resolve();
    },
    /** The step's motion ends. */
    land() {
      player.position += 1;
      handlers.get('step-complete')?.({ index: player.position - 1 });
    },
    pause: () => void log.push('pause'),
    seek(position: number) {
      player.position = position;
      log.push(`seek ${String(position)}`);
    },
  };
  let end: (outcome: Outcome) => void = () => undefined;
  const driver = {
    hold(ms: number) {
      log.push(`hold ${String(ms)}`);
      return {
        finished: new Promise<Outcome>((resolve) => (end = resolve)),
        pause: () => void log.push('hold pause'),
        resume: () => void log.push('hold resume'),
        cancel: () => {
          log.push('hold cancel');
          end('cancelled');
        },
      };
    },
  };
  const chunks: number[] = [];
  const loop = new HeroLoop(player as never, driver as never, (i) => chunks.push(i));
  const wait = async (): Promise<void> => {
    end('finished');
    await new Promise((resolve) => setImmediate(resolve));
  };
  return { log, player, loop, chunks, wait };
}

void test('the loop plays four chunks with a hold after each, a long one at the end, then again', async () => {
  const f = fake();
  f.loop.run();
  for (let i = 0; i < 4; i += 1) {
    f.player.land();
    await f.wait();
  }
  assert.deepEqual(f.log, [
    'step 1',
    `hold ${String(HERO_HOLD)}`,
    'step 2',
    `hold ${String(HERO_HOLD)}`,
    'step 3',
    `hold ${String(HERO_HOLD)}`,
    'step 4',
    `hold ${String(HERO_END_HOLD)}`,
    'seek 0',
    'step 1',
  ]);
  assert.equal(HERO_END_HOLD, 4 * HERO_HOLD);
  assert.deepEqual(f.chunks, [0, 1, 2, 3, 0], 'a caption for each chunk');
});

void test('a stop during a hold keeps the hold, and a run goes on with it', async () => {
  const f = fake();
  f.loop.run();
  f.player.land();
  f.loop.stop();
  assert.ok(f.log.includes('hold pause'));
  f.loop.run();
  f.loop.run();
  assert.equal(f.log.filter((l) => l === 'hold resume').length, 1, 'run may repeat');
  assert.equal(f.log.filter((l) => l.startsWith('step')).length, 1, 'no step before the hold ends');
  await f.wait();
  assert.equal(f.log.at(-1), 'step 2');
});

void test('a reset forgets the hold, so no step follows it', async () => {
  const f = fake();
  f.loop.run();
  f.player.land();
  f.loop.reset();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(f.log.at(-1), 'hold cancel');
  assert.equal(f.loop.running, false);
});

void test('the slowed driver takes two thirds of the rate, so a duration is 1.5 times its token', () => {
  const rates: number[] = [];
  const driver = slowed({
    play: (_s: unknown, _d: unknown, rate: number) => void rates.push(rate),
    hold: (_ms: number, rate: number) => void rates.push(rate),
  } as never);
  driver.play([], 100, 1);
  driver.hold(100, 1);
  assert.deepEqual(rates, [HERO_RATE, HERO_RATE]);
  assert.equal(1 / HERO_RATE, 1.5);
});

void test('the ready event name is the one the mount dispatches', () => {
  const mount = readFileSync(
    fileURLToPath(new URL('../src/player/mount.ts', import.meta.url)),
    'utf8',
  );
  assert.ok(mount.includes(`READY_EVENT = '${READY_EVENT}'`));
});
