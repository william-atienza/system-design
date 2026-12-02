// The hero's autoplay (P1-140): never under reduced motion, once otherwise, now or when ready.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { autoplay, READY_EVENT, wantsReducedMotion } from '../src/player/hero.ts';

function fake(motion?: string) {
  const calls = { play: 0 };
  return {
    calls,
    getAttribute: (name: string) => (name === 'data-motion' ? (motion ?? null) : null),
    play: () => {
      calls.play += 1;
      return Promise.resolve();
    },
  };
}

void test('autoplay plays once when motion is allowed', () => {
  const p = fake('full');
  assert.equal(autoplay(p, { matches: false }), true);
  assert.equal(p.calls.play, 1);
});

void test('autoplay never plays under reduced motion, by system setting or by element', () => {
  const a = fake();
  assert.equal(autoplay(a, { matches: true }), false);
  const b = fake('reduce');
  assert.equal(autoplay(b, { matches: false }), false);
  assert.equal(a.calls.play + b.calls.play, 0);
  assert.equal(wantsReducedMotion({ matches: true }, fake()), true);
});

void test('the ready event name is the one the mount dispatches', () => {
  const mount = readFileSync(
    fileURLToPath(new URL('../src/player/mount.ts', import.meta.url)),
    'utf8',
  );
  assert.ok(mount.includes(`READY_EVENT = '${READY_EVENT}'`));
});
