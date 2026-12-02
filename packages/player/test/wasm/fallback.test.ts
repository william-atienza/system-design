// The four fallback paths of P0-29, and the others: WebAssembly missing, the bundle missing,
// the bundle broken, the page's policy refusing it. Each leaves the default trace playing and
// gives a notice; none throws to the caller.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { example } from '../helpers.ts';
import {
  NOTICES,
  rerunOrDefault,
  type FallbackReason,
  type LoaderEnv,
  type RunRequest,
  type WasmApi,
} from '../../src/wasm/index.ts';
import { failing, loader, realEnv, serving, toyBundle } from './helpers.ts';

const request: RunRequest = { model: 'request-response', scenario: 'happy-path', seed: '42' };
const fallbackTrace = example('toy-request-response.json');

async function outcome(env: LoaderEnv, url?: (m: string) => string) {
  const l = loader(env, url);
  return { l, result: await rerunOrDefault((r) => l.run('toy', r), request, fallbackTrace) };
}

function assertDefault(
  result: Awaited<ReturnType<typeof outcome>>['result'],
  reason: FallbackReason,
): void {
  assert.ok(result.source === 'default');
  assert.equal(result.reason, reason);
  assert.equal(result.notice, NOTICES[reason]);
  assert.equal(result.trace, fallbackTrace);
}

const real = WebAssembly as unknown as WasmApi;

void test('WebAssembly undefined: the default trace and the notice, no uncaught error', async () => {
  const fetchFn = serving(toyBundle());
  const { result } = await outcome({ webAssembly: undefined, fetch: fetchFn });
  assertDefault(result, 'unsupported');
  assert.deepEqual(fetchFn.calls, []);
});

void test('a 404 for the bundle: the default trace and the notice', async () => {
  const { result, l } = await outcome({ webAssembly: real, fetch: failing(404) });
  assertDefault(result, 'fetch-failed');
  assert.deepEqual(l.state('toy'), { status: 'unavailable', reason: 'fetch-failed' });
});

void test('a network error or a redirect (fetch throws): the default trace', async () => {
  const env: LoaderEnv = { webAssembly: real, fetch: () => Promise.reject(new TypeError('x')) };
  assertDefault((await outcome(env)).result, 'fetch-failed');
});

void test('bytes that are not a module: instantiate-failed', async () => {
  const env: LoaderEnv = { webAssembly: real, fetch: serving(new TextEncoder().encode('<html>')) };
  assertDefault((await outcome(env)).result, 'instantiate-failed');
});

void test('a page policy that refuses WebAssembly: blocked', async () => {
  const blocked: WasmApi = {
    ...real,
    compile: () => Promise.reject(new EvalError('Refused to compile: Content Security Policy')),
    Module: real.Module,
  };
  const env: LoaderEnv = { webAssembly: blocked, fetch: serving(toyBundle()) };
  assertDefault((await outcome(env)).result, 'blocked');
});

void test('a module that declares an import is refused before it is instantiated', async () => {
  // magic, version; type section (one `() -> ()`); import section (`a.b`, a function).
  const withImport = Uint8Array.from([
    0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, 1, 4, 1, 0x60, 0, 0, 2, 7, 1, 1, 0x61, 1, 0x62, 0, 0,
  ]);
  let instantiated = false;
  const api: WasmApi = {
    ...real,
    instantiate: (...args) => {
      instantiated = true;
      return real.instantiate(...args);
    },
    Module: real.Module,
  };
  const env: LoaderEnv = { webAssembly: api, fetch: serving(withImport) };
  assertDefault((await outcome(env)).result, 'bad-module');
  assert.equal(instantiated, false);
});

void test('a module with the wrong exports is refused', async () => {
  // A valid empty module: it exports nothing.
  const empty = Uint8Array.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]);
  const env: LoaderEnv = { webAssembly: real, fetch: serving(empty) };
  assertDefault((await outcome(env)).result, 'bad-module');
});

void test('a bundle address on another origin is never fetched', async () => {
  const fetchFn = serving(toyBundle());
  for (const url of [
    'https://evil.example/toy.wasm',
    '//evil.example/toy.wasm',
    'data:text/plain,x',
    'javascript:0',
  ]) {
    const { result } = await outcome({ webAssembly: real, fetch: fetchFn }, () => url);
    assertDefault(result, 'cross-origin');
  }
  assert.deepEqual(fetchFn.calls, []);
});

void test('an oversized bundle is refused by its declared length', async () => {
  const fetchFn: LoaderEnv['fetch'] = () =>
    Promise.resolve(new Response(new Uint8Array(8), { headers: { 'content-length': '99999999' } }));
  assertDefault((await outcome({ webAssembly: real, fetch: fetchFn })).result, 'fetch-failed');
});

void test('a failure is remembered: no retry storm, and reset allows a new try', async () => {
  const fetchFn = failing(500);
  const l = loader({ webAssembly: real, fetch: fetchFn });
  for (let i = 0; i < 3; i++) {
    const r = await rerunOrDefault((q) => l.run('toy', q), request, fallbackTrace);
    assert.equal(r.source, 'default');
  }
  assert.equal(fetchFn.calls.length, 1);
  l.reset();
  await rerunOrDefault((q) => l.run('toy', q), request, fallbackTrace);
  assert.equal(fetchFn.calls.length, 2);
});

void test('the engine refusing the request falls back with its own words', async () => {
  const l = loader(realEnv());
  const bad: RunRequest = { ...request, faults: [{ id: 'f1', kind: 'drop', target: 'nowhere' }] };
  const r = await rerunOrDefault((q) => l.run('toy', q), bad, fallbackTrace);
  assert.ok(r.source === 'default');
  assert.equal(r.reason, 'refused');
  assert.match(r.detail ?? '', /target/);
});

void test('a request the loader will not send is thrown, not hidden by a fallback', async () => {
  const l = loader(realEnv());
  const bad = { ...request, seed: 42 } as unknown as RunRequest;
  await assert.rejects(rerunOrDefault((q) => l.run('toy', q), bad, fallbackTrace));
});

void test('a working re-run reports the wasm source', async () => {
  const { result } = await outcome(realEnv());
  assert.equal(result.source, 'wasm');
});
