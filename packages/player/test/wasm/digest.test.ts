// The verified module load (#145): the loader hashes the fetched bytes with SHA-384 and compiles
// them only when the digest equals the one the build gave. Every other outcome is a
// `WasmUnavailable`, so the page plays the default trace with a notice. The fetch keeps its rules:
// same origin, no credentials, no redirect, the size cap.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { example } from '../helpers.ts';
import {
  MODULE_MAX_BYTES,
  NOTICES,
  rerunOrDefault,
  WasmUnavailable,
  type DigestApi,
  type FetchLike,
  type RunRequest,
  type WasmApi,
} from '../../src/wasm/index.ts';
import { ORIGIN, goldens, loader, serving, sri, toyBundle } from './helpers.ts';

const request: RunRequest = { model: 'request-response', scenario: 'happy-path', seed: '42' };
const fallbackTrace = example('toy-request-response.json');
const real = WebAssembly as unknown as WasmApi;

/** Real WebAssembly that counts compile calls. */
function counting(): WasmApi & { compiled: number } {
  const api = {
    compiled: 0,
    compile(bytes: Uint8Array) {
      api.compiled += 1;
      return real.compile(bytes);
    },
    instantiate: real.instantiate.bind(real),
    Module: real.Module,
    Memory: real.Memory,
  } as unknown as WasmApi & { compiled: number };
  return api;
}

const tampered = (): Uint8Array => {
  const bytes = toyBundle().slice();
  const last = bytes.length - 1;
  bytes[last] = (bytes[last] ?? 0) ^ 1;
  return bytes;
};

void test('the toy bundle with its own digest runs and gives the golden bytes', async () => {
  const bytes = toyBundle();
  const l = loader({ webAssembly: real, fetch: serving(bytes) }, undefined, sri(bytes));
  const g = goldens().find((x) => x.name === 'toy-happy');
  assert.ok(g);
  const doc = JSON.parse(g.request) as RunRequest;
  const result = await l.run('toy', doc);
  assert.equal(result.text, g.expected);
});

void test('one changed byte: bad-module before compile, the default trace and the notice', async () => {
  const api = counting();
  const fetchFn = serving(tampered());
  const l = loader({ webAssembly: api, fetch: fetchFn }, undefined, sri(toyBundle()));
  const result = await rerunOrDefault((r) => l.run('toy', r), request, fallbackTrace);
  assert.ok(result.source === 'default');
  assert.equal(result.reason, 'bad-module');
  assert.equal(result.notice, NOTICES['bad-module']);
  assert.equal(result.trace, fallbackTrace);
  assert.equal(api.compiled, 0, 'nothing is compiled');
  assert.deepEqual(l.state('toy'), { status: 'unavailable', reason: 'bad-module' });
  // The failure is remembered: no second fetch.
  await rerunOrDefault((r) => l.run('toy', r), request, fallbackTrace);
  assert.equal(fetchFn.calls.length, 1);
});

void test('the right bundle with another digest is refused too', async () => {
  const api = counting();
  const other = sri(new TextEncoder().encode('another build'));
  const l = loader({ webAssembly: api, fetch: serving(toyBundle()) }, undefined, other);
  await assert.rejects(
    l.run('toy', request),
    (e) => e instanceof WasmUnavailable && e.reason === 'bad-module',
  );
  assert.equal(api.compiled, 0);
});

void test('a digest that is not a SHA-384 SRI value: refused before anything is fetched', async () => {
  const sha256 = `sha256-${'A'.repeat(43)}=`;
  for (const bad of ['', 'sha384-', sha256, `${sri(toyBundle())} `, sri(toyBundle()).slice(7)]) {
    const fetchFn = serving(toyBundle());
    const l = loader({ webAssembly: real, fetch: fetchFn }, undefined, bad);
    await assert.rejects(
      l.run('toy', request),
      (e) => e instanceof WasmUnavailable && e.reason === 'bad-module',
      JSON.stringify(bad),
    );
    assert.deepEqual(fetchFn.calls, [], JSON.stringify(bad));
  }
});

void test('no crypto.subtle (an insecure origin): unsupported, and nothing is fetched', async () => {
  const fetchFn = serving(toyBundle());
  const l = loader({ webAssembly: real, fetch: fetchFn, subtle: undefined });
  const result = await rerunOrDefault((r) => l.run('toy', r), request, fallbackTrace);
  assert.ok(result.source === 'default');
  assert.equal(result.reason, 'unsupported');
  assert.deepEqual(fetchFn.calls, []);
});

void test('a digest function that throws: unsupported, nothing compiled', async () => {
  const api = counting();
  const subtle: DigestApi = { digest: () => Promise.reject(new Error('no')) };
  const l = loader({ webAssembly: api, fetch: serving(toyBundle()), subtle });
  await assert.rejects(
    l.run('toy', request),
    (e) => e instanceof WasmUnavailable && e.reason === 'unsupported',
  );
  assert.equal(api.compiled, 0);
});

void test('the fetch keeps its rules: same origin, no credentials, no redirect', async () => {
  const seen: Parameters<FetchLike>[] = [];
  const bytes = toyBundle();
  const fetchFn: FetchLike = (url, init) => {
    seen.push([url, init]);
    return Promise.resolve(new Response(bytes.slice().buffer));
  };
  await loader({ webAssembly: real, fetch: fetchFn }, undefined, sri(bytes)).ensure('toy');
  assert.deepEqual(seen, [
    [
      `${ORIGIN}/wasm/toy.abc123.wasm`,
      { credentials: 'omit', redirect: 'error', cache: 'default' },
    ],
  ]);
  const off = loader(
    { webAssembly: real, fetch: serving(bytes) },
    () => 'https://evil.example/t.wasm',
  );
  await assert.rejects(
    off.ensure('toy'),
    (e) => e instanceof WasmUnavailable && e.reason === 'cross-origin',
  );
});

void test('the size cap still holds before the digest is computed', async () => {
  let hashed = 0;
  const subtle: DigestApi = {
    digest: (algorithm, data) => {
      hashed += 1;
      return crypto.subtle.digest(algorithm, data);
    },
  };
  const big = new Uint8Array(MODULE_MAX_BYTES + 1);
  const l = loader({ webAssembly: real, fetch: serving(big), subtle });
  await assert.rejects(
    l.ensure('toy'),
    (e) => e instanceof WasmUnavailable && e.reason === 'fetch-failed',
  );
  assert.equal(hashed, 0);
});
