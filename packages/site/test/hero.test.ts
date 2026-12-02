// The hero's autoplay (P1-140): never under reduced motion, once otherwise, now or when ready.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  autoplay,
  READY_EVENT,
  silenceLive,
  wantsReducedMotion,
  whenInView,
} from '../src/player/hero.ts';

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

/** A player with two live regions. A region is heard only while it is live and not hidden. */
function livePlayer() {
  const heard: string[] = [];
  const region = (live: string) => {
    const attrs = new Map<string, string>([['aria-live', live]]);
    return {
      attrs,
      getAttribute: (n: string) => attrs.get(n) ?? null,
      setAttribute: (n: string, v: string) => attrs.set(n, v),
      removeAttribute: (n: string) => attrs.delete(n),
      say(text: string) {
        if (attrs.get('aria-live') !== 'off' && attrs.get('aria-hidden') !== 'true')
          heard.push(text);
      },
    };
  };
  const polite = region('polite');
  const assertive = region('assertive');
  const target = new EventTarget();
  const player = Object.assign(target, { querySelectorAll: () => [polite, assertive] });
  return { player, polite, heard };
}

void test('autoplay produces no live announcement; a learner action produces one', () => {
  const { player, polite, heard } = livePlayer();
  silenceLive(player as never);
  for (let step = 1; step <= 9; step += 1) polite.say(`Step ${String(step)} of 9`);
  assert.equal(heard.length, 0, 'nine autoplay steps, nothing heard');
  player.dispatchEvent(new Event('click'));
  polite.say('Step 8 of 9');
  assert.deepEqual(heard, ['Step 8 of 9']);
  assert.equal(polite.getAttribute('aria-live'), 'polite');
  assert.equal(polite.getAttribute('aria-hidden'), null);
});

void test('Tab and modifier keys do not wake the live regions; other keys and the slider do', () => {
  for (const key of ['Tab', 'Shift', 'Escape']) {
    const { player, polite } = livePlayer();
    silenceLive(player as never);
    player.dispatchEvent(Object.assign(new Event('keydown'), { key }));
    assert.equal(polite.getAttribute('aria-live'), 'off', key);
  }
  for (const [type, key] of [
    ['keydown', 'ArrowRight'],
    ['keydown', ' '],
    ['input', ''],
  ] as const) {
    const { player, polite } = livePlayer();
    silenceLive(player as never);
    player.dispatchEvent(Object.assign(new Event(type), { key }));
    assert.equal(polite.getAttribute('aria-live'), 'polite', `${type} ${key}`);
  }
});

void test('whenInView runs once the target is fully visible, and at once without the observer', () => {
  let runs = 0;
  let notify: (entries: { isIntersecting: boolean }[]) => void = () => undefined;
  let options: IntersectionObserverInit | undefined;
  class Fake {
    constructor(cb: typeof notify, o: IntersectionObserverInit) {
      notify = cb;
      options = o;
    }
    observe() {}
    disconnect() {}
  }
  whenInView({} as Element, () => (runs += 1), Fake as never);
  assert.equal(options?.threshold, 1, 'the whole transport bar must be in view');
  notify([{ isIntersecting: false }]);
  assert.equal(runs, 0);
  notify([{ isIntersecting: true }]);
  assert.equal(runs, 1);
  whenInView({} as Element, () => (runs += 1), undefined);
  assert.equal(runs, 2);
});
