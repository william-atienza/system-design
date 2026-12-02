// The loader against the real toy bundle (P0-29): the output is byte-identical to the committed
// golden (the engine's native output), a refused request is a typed error, and a re-run is fast.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isPlayerError } from '../../src/errors.ts';
import { encodeRequest, type RunRequest } from '../../src/wasm/index.ts';
import { ORIGIN, goldens, loader, realEnv } from './helpers.ts';

const toy = 'toy';

function requestOf(text: string): RunRequest {
  const doc = JSON.parse(text) as {
    model: string;
    scenario: string;
    seed: string;
    params: RunRequest['params'];
    faults: RunRequest['faults'];
  };
  return {
    model: doc.model,
    scenario: doc.scenario,
    seed: doc.seed,
    ...(doc.params ? { params: doc.params } : {}),
    ...(doc.faults ? { faults: doc.faults } : {}),
  };
}

void test('every golden request gives the golden bytes, through the real ABI', async () => {
  const l = loader(realEnv());
  for (const g of goldens()) {
    const result = await l.run(toy, requestOf(g.request));
    assert.equal(result.text, g.expected, g.name);
    assert.equal(result.trace.model, 'request-response');
  }
  assert.deepEqual(l.state(toy), { status: 'ready' });
});

void test('encodeRequest writes the committed request bytes', () => {
  for (const g of goldens()) {
    assert.equal(new TextDecoder().decode(encodeRequest(requestOf(g.request))), g.request, g.name);
  }
});

void test('the module is fetched once, from the same origin, and not before it is needed', async () => {
  const env = realEnv();
  const l = loader(env);
  assert.deepEqual(env.fetch.calls, []);
  assert.deepEqual(l.state(toy), { status: 'idle' });
  const g = goldens()[0];
  assert.ok(g);
  await l.run(toy, requestOf(g.request));
  await l.run(toy, requestOf(g.request));
  assert.deepEqual(env.fetch.calls, [`${ORIGIN}/wasm/toy.abc123.wasm`]);
});

void test('the engine refusing a request is run-refused with its own words and path', async () => {
  const l = loader(realEnv());
  const base = { model: 'request-response', scenario: 'happy-path', seed: 1n };
  await assert.rejects(
    l.run(toy, { ...base, faults: [{ id: 'f1', kind: 'drop', target: 'nowhere' }] }),
    (e) => isPlayerError(e, 'run-refused') && e.path === '/faults/0',
  );
  await assert.rejects(
    l.run(toy, { ...base, model: 'saga-v9' }),
    (e) => isPlayerError(e, 'run-refused') && e.path === '/model',
  );
});

void test('a numeric amount is refused before it reaches the module, and nothing is fetched', async () => {
  const env = realEnv();
  const l = loader(env);
  const request = {
    model: 'request-response',
    scenario: 'happy-path',
    seed: '1',
    params: { ['amount']: Number('12000') },
  } as unknown as RunRequest;
  await assert.rejects(l.run(toy, request), (e) => isPlayerError(e, 'invalid-money'));
  assert.deepEqual(env.fetch.calls, []);
});

void test('a re-run of the toy scenario takes 50 ms or less (Node, after warm-up)', async () => {
  const l = loader(realEnv());
  const g = goldens().find((x) => x.name === 'toy-lost-reply-naive');
  assert.ok(g);
  const request = requestOf(g.request);
  await l.run(toy, request);
  const start = performance.now();
  for (let i = 0; i < 10; i++) await l.run(toy, request);
  const total = performance.now() - start;
  assert.ok(total <= 500, `ten re-runs took ${total.toFixed(1)} ms`);
});

void test('preloadWhenIdle waits for idle time and loads once', async () => {
  const env = { ...realEnv() };
  const queued: (() => void)[] = [];
  const l = loader({ ...env, whenIdle: (cb) => queued.push(cb) });
  l.preloadWhenIdle(toy);
  assert.deepEqual(env.fetch.calls, []);
  queued.forEach((cb) => {
    cb();
  });
  await l.ensure(toy);
  assert.equal(env.fetch.calls.length, 1);
  assert.deepEqual(l.state(toy), { status: 'ready' });
});
