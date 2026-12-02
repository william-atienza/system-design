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
import { startServiceWorker, watchOnline } from '../../src/sw/ui.ts';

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

void test('retire unregisters only this scope and deletes only sda caches', async () => {
  const unregistered: string[] = [];
  const names = new Set(['sda-shell-A', 'sda-runtime-A', 'other']);
  const reg = (scope: string) => ({
    scope,
    unregister: () => (unregistered.push(scope), Promise.resolve(true)),
  });
  await retire(
    () => Promise.resolve([reg('https://u.github.io/sda/'), reg('https://u.github.io/other/')]),
    { keys: () => Promise.resolve([...names]), delete: (n) => Promise.resolve(names.delete(n)) },
    '/sda/',
  );
  assert.deepEqual(unregistered, ['https://u.github.io/sda/']);
  assert.deepEqual([...names], ['other']);
});

function pageWindow(kill: boolean) {
  const registered: string[] = [];
  const unregistered: string[] = [];
  const button = { disabled: false, addEventListener: () => undefined };
  const prompt = {
    hidden: true,
    dataset: { swUrl: '/sda/sw.js', swScope: '/sda/', swVersion: '/sda/version.json' },
    querySelector: () => button,
  };
  const win = {
    location: {
      pathname: '/sda/en/',
      href: 'https://u.github.io/sda/en/',
      reload: () => undefined,
    },
    isSecureContext: true,
    navigator: {
      serviceWorker: {
        controller: null,
        register: (url: string) => (registered.push(url), Promise.reject(new Error('no'))),
        getRegistrations: () =>
          Promise.resolve([
            {
              scope: 'https://u.github.io/sda/',
              unregister: () => (unregistered.push('sda'), Promise.resolve(true)),
            },
          ]),
        addEventListener: () => undefined,
      },
    },
    fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve({ kill }) }),
    caches: { keys: () => Promise.resolve([]), delete: () => Promise.resolve(true) },
  } as Record<string, unknown>;
  win.self = win;
  win.top = win;
  return { win, prompt, registered, unregistered };
}

void test('startServiceWorker registers nothing on the kill value and retires the registration', async () => {
  const { win, prompt, registered, unregistered } = pageWindow(true);
  await startServiceWorker(win as unknown as Window, prompt as unknown as HTMLElement);
  assert.deepEqual(registered, []);
  assert.deepEqual(unregistered, ['sda']);
});

void test('startServiceWorker registers when there is no kill value', async () => {
  const { win, prompt, registered } = pageWindow(false);
  await assert.rejects(
    startServiceWorker(win as unknown as Window, prompt as unknown as HTMLElement),
  );
  assert.deepEqual(registered, ['/sda/sw.js']);
});
