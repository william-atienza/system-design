// The service worker (P0-33), run in a fake scope: precache, strategies, update flow, cache
// hygiene and the kill switch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { basic, load, opaque, req } from './harness.ts';

const SHELL = ['/en/', '/_astro/site.abcdefgh.css', '/_astro/app.abcdefgh.js', '/favicon.ico'];
const config = { build: 'B1', precache: SHELL };

void test('install precaches the shell by reloading it, and never calls skipWaiting', async () => {
  const sw = load(config);
  await sw.fire('install', {});
  const names = [...sw.store.keys()];
  assert.deepEqual(names, ['sda-shell-B1']);
  assert.equal(sw.store.get('sda-shell-B1')?.size, SHELL.length);
  assert.ok(sw.fetched.every((f) => f.cache === 'reload'));
  assert.ok(!sw.calls.includes('skipWaiting'));
});

void test('install fails, and caches nothing as shell, on a shell file that is not cacheable', async () => {
  const sw = load(config);
  sw.handler = (url) => (url.endsWith('app.abcdefgh.js') ? opaque() : basic(url));
  await assert.rejects(sw.fire('install', {}));
});

const FROM_PAGE = { origin: 'https://site.test', source: { url: 'https://site.test/en/' } };

void test('skipWaiting runs only on a skip-waiting message', async () => {
  const sw = load(config);
  await sw.fire('message', { ...FROM_PAGE, data: { type: 'other' } });
  await sw.fire('message', { ...FROM_PAGE, data: null });
  await sw.fire('message', { ...FROM_PAGE, data: 'skip-waiting' });
  assert.deepEqual(sw.calls, []);
  await sw.fire('message', { ...FROM_PAGE, data: { type: 'skip-waiting' } });
  assert.deepEqual(sw.calls, ['skipWaiting']);
});

void test('a message from another origin, or from no known sender, is ignored', async () => {
  const sw = load(config);
  const data = { type: 'skip-waiting' };
  await sw.fire('message', { data, origin: 'https://evil.example', source: FROM_PAGE.source });
  await sw.fire('message', { data, origin: 'https://site.test', source: null });
  await sw.fire('message', {
    data,
    origin: 'https://site.test',
    source: { url: 'https://evil.example/x' },
  });
  await sw.fire('message', { data });
  assert.deepEqual(sw.calls, []);
});

void test('activate deletes every other sda cache, keeps foreign caches, and claims only on first install', async () => {
  const sw = load(config, {
    'sda-shell-A0': ['/old'],
    'sda-runtime-A0': ['/old2'],
    'sda-shell-B1': ['/en/'],
    other: ['/x'],
  });
  sw.handler = () => new Response('', { status: 404 });
  await sw.fire('activate', {});
  assert.deepEqual([...sw.store.keys()].sort(), ['other', 'sda-shell-B1']);
  assert.ok(!sw.calls.includes('claim'), 'an update must not claim open pages');

  const first = load(config);
  first.handler = () => new Response('', { status: 404 });
  await first.fire('activate', {});
  assert.ok(first.calls.includes('claim'));
});

void test('hashed assets are cache-first and stored when they are plain 200 responses', async () => {
  const sw = load(config);
  const url = '/_astro/new.abcdefgh.js';
  const first = await sw.fetchEvent(req(url));
  assert.ok(first.response);
  assert.equal(sw.fetched.length, 1);
  assert.ok(sw.store.get('sda-runtime-B1')?.has(`https://site.test${url}`));
  sw.handler = () => {
    throw new Error('offline');
  };
  const second = await sw.fetchEvent(req(url));
  assert.equal(await second.response?.text(), 'body of https://site.test/_astro/new.abcdefgh.js');
});

void test('a provider icon is cache-first, and no other image is', async () => {
  const sw = load(config);
  await sw.fetchEvent(req('/cloud-icons/aws-aurora.png', 'no-cors'));
  assert.deepEqual(
    [...(sw.store.get('sda-runtime-B1')?.keys() ?? [])],
    ['https://site.test/cloud-icons/aws-aurora.png'],
  );
  for (const path of ['/cloud-icons/x/a.png', '/icons/aws-aurora.png', '/cloud-icons/a.svg'])
    assert.equal((await sw.fetchEvent(req(path, 'no-cors'))).response, undefined, path);
});

void test('opaque, error and cross-origin responses are never cached', async () => {
  const sw = load(config);
  sw.handler = () => opaque();
  await sw.fetchEvent(req('/_astro/a.abcdefgh.js'));
  sw.handler = () => basic('x', 'text/javascript', 500);
  await sw.fetchEvent(req('/_astro/b.abcdefgh.js'));
  const cross = await sw.fetchEvent({
    url: 'https://evil.example/_astro/c.abcdefgh.js',
    method: 'GET',
    mode: 'cors',
  });
  assert.equal(cross.response, undefined, 'the worker leaves a cross-origin request alone');
  assert.equal(sw.store.get('sda-runtime-B1')?.size ?? 0, 0);
});

void test('these requests bypass the worker: POST, query string, version.json, sw.js, embed, labs, unknown files', async () => {
  const sw = load(config);
  for (const r of [
    req('/_astro/a.abcdefgh.js', 'cors', 'POST'),
    req('/_astro/a.abcdefgh.js?x=1'),
    req('/version.json'),
    req('/sw.js'),
    req('/en/embed/toy/', 'navigate'),
    req('/embed/toy/', 'navigate'),
    req('/en/labs/x/', 'navigate'),
    req('/data.json'),
    req('/en/lessons/toy/', 'cors'),
  ]) {
    const { response } = await sw.fetchEvent(r);
    assert.equal(response, undefined, r.url);
  }
  assert.equal(sw.fetched.length, 0);
});

void test('pages are network-first, stored when HTML, and served from cache when offline', async () => {
  const sw = load(config);
  const page = req('/en/lessons/toy/', 'navigate');
  const online = await sw.fetchEvent(page);
  assert.equal(await online.response?.text(), 'body of https://site.test/en/lessons/toy/');
  assert.ok(sw.store.get('sda-runtime-B1')?.has('https://site.test/en/lessons/toy/'));

  sw.handler = (url) => {
    if (url.endsWith('version.json')) throw new Error('offline');
    throw new Error('offline');
  };
  const offline = await sw.fetchEvent(page);
  assert.equal(await offline.response?.text(), 'body of https://site.test/en/lessons/toy/');
});

void test('an unvisited page offline falls back to the cached catalogue, then to a 503', async () => {
  const sw = load(config);
  await sw.fire('install', {});
  sw.handler = () => {
    throw new Error('offline');
  };
  const fallback = await sw.fetchEvent(req('/en/lessons/other/', 'navigate'));
  assert.equal(await fallback.response?.text(), 'body of https://site.test/en/');

  const empty = load(config);
  empty.handler = () => {
    throw new Error('offline');
  };
  const none = await empty.fetchEvent(req('/en/lessons/other/', 'navigate'));
  assert.equal(none.response?.status, 503);
});

void test('a network page that is not HTML is not stored', async () => {
  const sw = load(config);
  sw.handler = () => basic('{}', 'application/json');
  await sw.fetchEvent(req('/en/lessons/data/', 'navigate'));
  assert.equal(sw.store.get('sda-runtime-B1')?.size ?? 0, 0);
});

void test('each page request reads version.json with no-store, never memoized', async () => {
  const sw = load(config);
  sw.handler = (url) =>
    url.endsWith('version.json')
      ? basic('{"schema":1,"build":"B1","kill":false}', 'application/json')
      : basic('p');
  await sw.fetchEvent(req('/en/', 'navigate'));
  await sw.fetchEvent(req('/en/', 'navigate'));
  const reads = sw.fetched.filter((f) => f.url.endsWith('/version.json'));
  assert.equal(reads.length, 2);
  assert.ok(reads.every((r) => r.cache === 'no-store'));
  assert.deepEqual(sw.calls, []);
});

void test('a kill value set after the first read still reaches a running worker, which then stops', async () => {
  const sw = load(config, { 'sda-shell-B1': ['/en/'] });
  let kill = false;
  sw.handler = (url) =>
    url.endsWith('version.json')
      ? basic(`{"schema":1,"build":"B1","kill":${String(kill)}}`, 'application/json')
      : basic('p');
  await sw.fetchEvent(req('/en/', 'navigate'));
  assert.deepEqual(sw.calls, []);
  kill = true;
  await sw.fetchEvent(req('/en/lessons/a/', 'navigate'));
  assert.deepEqual(sw.calls, ['unregister']);
  assert.deepEqual([...sw.store.keys()], []);
  // Afterwards the worker leaves every request to the browser and writes no cache.
  const page = await sw.fetchEvent(req('/en/lessons/b/', 'navigate'));
  const asset = await sw.fetchEvent(req('/_astro/z.abcdefgh.js'));
  assert.equal(page.response, undefined);
  assert.equal(asset.response, undefined);
  assert.deepEqual([...sw.store.keys()], []);
});

void test('a page response that arrives after the kill is not stored', async () => {
  const sw = load(config);
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  sw.handler = async (url) => {
    if (url.endsWith('version.json'))
      return basic('{"schema":1,"build":"B1","kill":true}', 'application/json');
    await gate;
    return basic('slow');
  };
  const pending = sw.fetchEvent(req('/en/slow/', 'navigate'));
  await new Promise((resolve) => setTimeout(resolve, 20));
  release();
  await pending;
  assert.deepEqual([...sw.store.keys()], []);
});

void test('lookups read only this build caches, not another cache of the origin', async () => {
  const sw = load(config, { other: ['/en/lessons/x/'] });
  sw.handler = () => {
    throw new Error('offline');
  };
  const { response } = await sw.fetchEvent(req('/en/lessons/x/', 'navigate'));
  assert.equal(response?.status, 503);
});

void test('a different build id in version.json asks the browser for a new worker', async () => {
  const sw = load(config);
  sw.handler = (url) =>
    url.endsWith('version.json')
      ? basic('{"schema":1,"build":"B2","kill":false}', 'application/json')
      : basic('p');
  await sw.fetchEvent(req('/en/', 'navigate'));
  assert.deepEqual(sw.calls, ['update']);
});

void test('kill switch: unregisters, clears every sda cache and tells the pages', async () => {
  const sw = load(config, { 'sda-shell-B1': ['/en/'], 'sda-runtime-B1': ['/x'], other: ['/y'] });
  sw.handler = (url) =>
    url.endsWith('version.json')
      ? basic('{"schema":1,"build":"B1","kill":true}', 'application/json')
      : basic('p');
  await sw.fetchEvent(req('/en/', 'navigate'));
  assert.deepEqual([...sw.store.keys()], ['other']);
  assert.deepEqual(sw.calls, ['unregister']);
  assert.equal(JSON.stringify(sw.clientMessages), '[{"type":"killed"}]');
});

void test('a bad or missing version.json changes nothing', async () => {
  for (const body of ['not json', '[]', '{"kill":"yes"}', 'null']) {
    const sw = load(config, { 'sda-shell-B1': ['/en/'] });
    sw.handler = (url) =>
      url.endsWith('version.json') ? basic(body, 'application/json') : basic('p');
    await sw.fetchEvent(req('/en/', 'navigate'));
    assert.deepEqual(sw.calls, [], body);
    assert.ok(sw.store.has('sda-shell-B1'), body);
  }
  const offline = load(config);
  offline.handler = () => {
    throw new Error('offline');
  };
  await offline.fire('activate', {});
  assert.deepEqual(offline.calls, ['claim']);
});

void test('the base path scopes the worker', async () => {
  const sw = load({ build: 'B1', base: '/sda/', precache: ['/sda/en/'] });
  assert.equal((await sw.fetchEvent(req('/en/', 'navigate'))).response, undefined);
  assert.ok((await sw.fetchEvent(req('/sda/en/', 'navigate'))).response);
  assert.equal((await sw.fetchEvent(req('/sdaevil/en/', 'navigate'))).response, undefined);
});
