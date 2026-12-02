// Hostile and broken results are refused before the scheduler sees them (S7).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isPlayerError } from '../../src/errors.ts';
import { Engine, REQUEST_MAX_BYTES, checkOutput, encodeRequest } from '../../src/wasm/index.ts';
import type { WasmApi } from '../../src/wasm/index.ts';
import { goldens } from './helpers.ts';

/** A function whose `length` is `n`, as a WebAssembly export's is. */
function arity<T extends (...args: never[]) => unknown>(n: number, fn: T): T {
  return Object.defineProperty(fn, 'length', { value: n });
}

const V1 = 65536;
const V2 = 131072;
const enc = (s: string): Uint8Array => new TextEncoder().encode(s);
const expect = { model: 'request-response', seed: '42' };
const happy = goldens().find((g) => g.name === 'toy-happy');
assert.ok(happy);

function refused(bytes: Uint8Array, code: string, e = expect): void {
  assert.throws(
    () => checkOutput(bytes, e),
    (err) => isPlayerError(err, code as 'wasm-bad-output'),
  );
}

void test('the golden passes and carries the run that was asked for', () => {
  const { trace, text } = checkOutput(enc(happy.expected), expect);
  assert.equal(trace.seed, '42');
  assert.equal(text, happy.expected);
});

void test('broken results are wasm-bad-output', () => {
  refused(new Uint8Array(17 * 1024 * 1024), 'wasm-bad-output');
  refused(Uint8Array.from([0xff, 0xfe]), 'wasm-bad-output');
  refused(enc('{'), 'wasm-bad-output');
  refused(enc('[]'), 'wasm-bad-output');
  refused(enc('null'), 'wasm-bad-output');
  refused(enc(happy.expected.replace('"seed":"42"', '"seed":"43"')), 'wasm-bad-output');
  refused(enc(happy.expected.replace('"request-response"', '"other"')), 'wasm-bad-output');
});

void test('a __proto__ key, a float, deep nesting and hidden characters are refused', () => {
  refused(
    enc(happy.expected.replace('"faults":[]', '"faults":[],"__proto__":{}')),
    'wasm-bad-output',
  );
  refused(enc(happy.expected.replace('"t":0', '"t":0.5')), 'wasm-bad-output');
  refused(enc(happy.expected.replace('"t":0', '"t":1e2')), 'wasm-bad-output');
  refused(enc('{"a":' + '['.repeat(11) + ']'.repeat(11) + '}'), 'wasm-bad-output');
  for (const hidden of ['\\u202e', '\\u200b', '\\u001b', '\\u2028']) {
    refused(enc(happy.expected.replace('"client"', `"cli${hidden}ent"`)), 'wasm-bad-output');
  }
});

void test('a major version the player does not read is a typed error', () => {
  assert.throws(
    () => checkOutput(enc(happy.expected.replace('"1.0"', '"2.0"')), expect),
    (e) => isPlayerError(e, 'wasm-bad-output') && /major version 2/.test(e.message),
  );
});

void test('an error object becomes run-refused with its message and path', () => {
  const refusal =
    '{"schema_version":"1.0","error":{"code":"unknown-model","message":"no model","path":"/model"}}';
  assert.throws(
    () => checkOutput(enc(refusal), expect),
    (e) => isPlayerError(e, 'run-refused') && e.message === 'no model' && e.path === '/model',
  );
  const long = refusal.replace('no model', 'x'.repeat(300));
  assert.throws(
    () => checkOutput(enc(long), expect),
    (e) => isPlayerError(e, 'run-refused') && e.message === 'the engine refused the request',
  );
});

// ---- the ABI wrapper against fake exports

function fakeApi(
  exportsOf: () => Record<string, unknown>,
  names = ['alloc', 'dealloc', 'memory', 'run', 'version'],
): WasmApi {
  return {
    compile: () => Promise.resolve({}),
    instantiate: () => Promise.resolve({ exports: exportsOf() }),
    Module: {
      imports: () => [],
      exports: () =>
        names.map((name) => ({ name, kind: name === 'memory' ? 'memory' : 'function' })),
    },
  };
}

void test('the wrapper frees the result even when it is out of bounds, and refuses it', async () => {
  const memory = { buffer: new ArrayBuffer(1024) };
  const freed: [number, number][] = [];
  const api = fakeApi(() => ({
    memory,
    alloc: arity(1, () => 16),
    dealloc: arity(2, (ptr: number, len: number) => freed.push([ptr, len])),
    run: arity(2, () => (900n << 32n) | 500n),
    version: arity(0, () => V1),
  }));
  const engine = await Engine.open(api, {});
  assert.throws(
    () => engine.call(enc('{}')),
    (e) => isPlayerError(e, 'wasm-bad-output'),
  );
  assert.deepEqual(freed, [[900, 500]]);
});

void test('the wrapper refuses a module with a wrong version or extra exports', async () => {
  const exportsOf = () => ({
    memory: { buffer: new ArrayBuffer(8) },
    alloc: arity(1, () => 0),
    dealloc: arity(2, () => undefined),
    run: arity(2, () => 0n),
    version: arity(0, () => V2),
  });
  await assert.rejects(Engine.open(fakeApi(exportsOf), {}), (e) =>
    isPlayerError(e, 'wasm-bad-module'),
  );
  await assert.rejects(
    Engine.open(
      fakeApi(() => ({}), ['alloc', 'dealloc', 'memory', 'run', 'version', 'extra']),
      {},
    ),
    (e) => isPlayerError(e, 'wasm-bad-module'),
  );
});

void test('alloc returning 0 and an oversized request are refused without a call to run', async () => {
  let ran = false;
  const api = fakeApi(() => ({
    memory: { buffer: new ArrayBuffer(8) },
    alloc: arity(1, () => 0),
    dealloc: arity(2, () => undefined),
    run: arity(2, () => {
      ran = true;
      return 0n;
    }),
    version: arity(0, () => V1),
  }));
  const engine = await Engine.open(api, {});
  assert.throws(
    () => engine.call(enc('{}')),
    (e) => isPlayerError(e, 'run-refused'),
  );
  assert.throws(
    () => engine.call(new Uint8Array(REQUEST_MAX_BYTES + 1)),
    (e) => isPlayerError(e, 'run-refused'),
  );
  assert.equal(ran, false);
});

void test('encodeRequest refuses what the contract refuses', () => {
  const base = { model: 'request-response', scenario: 's', seed: '1' };
  const bad = (r: object): void => {
    assert.throws(
      () => encodeRequest({ ...base, ...r }),
      (e) => isPlayerError(e),
    );
  };
  bad({ seed: 1 });
  bad({ seed: '-1' });
  bad({ seed: 18446744073709551616n });
  bad({ model: 'Not A Slug' });
  bad({ params: { 'bad key': 'x' } });
  bad({ params: { amount: { minor: '12.5', currency: 'EUR' } } });
  bad({ params: { amount: { minor: '1', currency: 'XXX' } } });
  bad({ params: { amount: { minor: Number('1'), currency: 'EUR' } } });
  bad({ params: { text: `a${String.fromCharCode(0x202e)}b` } });
  bad({ params: { rate: { rate: '0.1234567890123456789' } } });
  bad({ params: { q: { qty: '1.5', unit: 'messages' } } });
  bad({
    faults: Array.from({ length: 33 }, (_, n) => ({
      id: `f${String(n)}`,
      kind: 'drop',
      target: 'a',
    })),
  });
  assert.equal(
    new TextDecoder().decode(encodeRequest({ ...base, seed: 18446744073709551615n })),
    '{"schema_version":"1.0","model":"request-response","scenario":"s","seed":"18446744073709551615","params":{},"faults":[]}',
  );
});
