// The page side of the service worker (P0-33): when to register, and the update flow.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isKilled,
  register,
  retire,
  shouldRegister,
  type ContainerLike,
} from '../../src/sw/register.ts';
import { watchOnline } from '../../src/sw/ui.ts';

const env = { pathname: '/en/lessons/x/', base: '/', framed: false, secure: true, supported: true };

void test('registers on a normal page and refuses embeds, labs, frames and insecure contexts', () => {
  assert.equal(shouldRegister(env), true);
  assert.equal(shouldRegister({ ...env, pathname: '/en/embed/x/' }), false);
  assert.equal(shouldRegister({ ...env, pathname: '/embed/x/' }), false);
  assert.equal(shouldRegister({ ...env, pathname: '/en/labs/x/' }), false);
  assert.equal(shouldRegister({ ...env, framed: true }), false);
  assert.equal(shouldRegister({ ...env, secure: false }), false);
  assert.equal(shouldRegister({ ...env, supported: false }), false);
  assert.equal(shouldRegister({ ...env, base: '/sda/' }), false);
  assert.equal(shouldRegister({ ...env, base: '/sda/', pathname: '/sda/en/embed/x/' }), false);
  assert.equal(shouldRegister({ ...env, base: '/sda/', pathname: '/sda/en/' }), true);
});

function fake(controller: unknown, waiting: boolean) {
  const sent: unknown[] = [];
  const worker = {
    state: 'installing',
    listener: undefined as undefined | (() => void),
    addEventListener(_t: 'statechange', l: () => void) {
      this.listener = l;
    },
    postMessage: (m: unknown) => sent.push(m),
  };
  let found: undefined | (() => void);
  let changed: undefined | (() => void);
  const registration = {
    installing: worker,
    waiting: waiting ? worker : null,
    addEventListener: (_t: 'updatefound', l: () => void) => (found = l),
  };
  const container: ContainerLike = {
    controller,
    register: () => Promise.resolve(registration),
    addEventListener: (_t, l) => (changed = l),
  };
  return { container, worker, sent, found: () => found?.(), changed: () => changed?.() };
}

void test('update flow: prompt on a waiting worker, reload only after the learner confirms', async () => {
  const f = fake({}, false);
  const prompts: (() => void)[] = [];
  let reloads = 0;
  await register(f.container, '/sw.js', '/', {
    onUpdateReady: (c) => prompts.push(c),
    reload: () => reloads++,
  });
  f.found();
  f.worker.state = 'installed';
  f.worker.listener?.();
  assert.equal(prompts.length, 1);
  f.changed();
  assert.equal(reloads, 0, 'no reload before the learner confirms');
  prompts[0]?.();
  assert.deepEqual(f.sent, [{ type: 'skip-waiting' }]);
  f.changed();
  assert.equal(reloads, 1);
});

void test('the first install (no controller) neither prompts nor reloads', async () => {
  const f = fake(null, false);
  let prompts = 0;
  let reloads = 0;
  await register(f.container, '/sw.js', '/', {
    onUpdateReady: () => prompts++,
    reload: () => reloads++,
  });
  f.found();
  f.worker.state = 'installed';
  f.worker.listener?.();
  f.changed();
  assert.deepEqual([prompts, reloads], [0, 0]);
});

void test('a worker already waiting when the page loads is offered at once', async () => {
  const f = fake({}, true);
  let prompts = 0;
  await register(f.container, '/sw.js', '/', {
    onUpdateReady: () => prompts++,
    reload: () => undefined,
  });
  assert.equal(prompts, 1);
});

void test('the offline indicator follows the online and offline events', () => {
  const listeners: Record<string, () => void> = {};
  const seen: boolean[] = [];
  watchOnline(
    { navigator: { onLine: false }, addEventListener: (t, l) => (listeners[t] = l) },
    (online) => seen.push(online),
  );
  listeners.online?.();
  listeners.offline?.();
  assert.deepEqual(seen, [false, true, false]);
});

const answer =
  (body: unknown, ok = true) =>
  () =>
    Promise.resolve({ ok, json: () => Promise.resolve(body) });

void test('the page reads the kill value before registering, with no-store', async () => {
  let init: unknown;
  const load = (_u: string, i: { cache: 'no-store' }) => {
    init = i;
    return answer({ schema: 1, build: 'x', kill: true })();
  };
  assert.equal(await isKilled(load, '/version.json'), true);
  assert.deepEqual(init, { cache: 'no-store' });
  assert.equal(await isKilled(answer({ kill: false }), '/v'), false);
  assert.equal(await isKilled(answer({ kill: 'true' }), '/v'), false);
  assert.equal(await isKilled(answer(null), '/v'), false);
  assert.equal(await isKilled(answer({ kill: true }, false), '/v'), false);
  assert.equal(await isKilled(() => Promise.reject(new Error('offline')), '/v'), false);
});

void test('retire unregisters every registration and deletes only sda caches', async () => {
  const unregistered: number[] = [];
  const names = new Set(['sda-shell-A', 'sda-runtime-A', 'other']);
  await retire(
    () =>
      Promise.resolve(
        [0, 1].map((n) => ({ unregister: () => (unregistered.push(n), Promise.resolve(true)) })),
      ),
    { keys: () => Promise.resolve([...names]), delete: (n) => Promise.resolve(names.delete(n)) },
  );
  assert.deepEqual(unregistered, [0, 1]);
  assert.deepEqual([...names], ['other']);
});
