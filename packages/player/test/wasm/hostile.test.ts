// A hostile or broken module never makes the re-run throw: every case here falls back to the
// default trace with a notice, and after a trap the instance is not used again (AppSec, #115).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { example } from '../helpers.ts';
import {
  NOTICES,
  rerunOrDefault,
  type FallbackReason,
  type RunRequest,
  type WasmApi,
} from '../../src/wasm/index.ts';
import { failing, loader, serving } from './helpers.ts';
import { hostileModule, type Hostile } from './modules.ts';

const request: RunRequest = { model: 'request-response', scenario: 'happy-path', seed: '42' };
const fallbackTrace = example('toy-request-response.json');
const real = WebAssembly as unknown as WasmApi;

async function fallsBack(h: Hostile, reason: FallbackReason) {
  const fetchFn = serving(hostileModule(h));
  const l = loader({ webAssembly: real, fetch: fetchFn });
  const run = (r: RunRequest) => l.run('toy', r);
  const result = await rerunOrDefault(run, request, fallbackTrace);
  assert.ok(result.source === 'default', 'the default trace is shown');
  assert.equal(result.reason, reason);
  assert.equal(result.notice, NOTICES[reason]);
  assert.equal(result.trace, fallbackTrace);
  return { l, fetchFn, run };
}

void test('run traps (unreachable): bad-module, and the instance is never reused', async () => {
  const { l, fetchFn, run } = await fallsBack({ run: { trap: true } }, 'bad-module');
  assert.deepEqual(l.state('toy'), { status: 'unavailable', reason: 'bad-module' });
  const again = await rerunOrDefault(run, request, fallbackTrace);
  assert.ok(again.source === 'default');
  assert.equal(fetchFn.calls.length, 1);
});

void test('run returns a negative i64: read as unsigned, then out of bounds', async () => {
  await fallsBack({ run: { packed: -1n } }, 'bad-output');
});

void test('run returns a pointer outside the memory', async () => {
  await fallsBack({ run: { packed: (900_000n << 32n) | 10n } }, 'bad-output');
});

void test('an out-of-range result retires the engine: no second run on the same instance', async () => {
  const { l, fetchFn, run } = await fallsBack(
    { run: { packed: (900_000n << 32n) | 10n } },
    'bad-output',
  );
  assert.deepEqual(l.state('toy'), { status: 'unavailable', reason: 'bad-module' });
  const again = await rerunOrDefault(run, request, fallbackTrace);
  assert.ok(again.source === 'default');
  assert.equal(fetchFn.calls.length, 1);
});

void test('memory exported as a function', async () => {
  await fallsBack({ memory: 'function', run: { trap: true } }, 'bad-module');
});

void test('memory exported as a global', async () => {
  await fallsBack({ memory: 'global', run: { trap: true } }, 'bad-module');
});

void test('alloc typed (i64) -> i64 fails the arity-and-type use, not the player', async () => {
  await fallsBack({ allocI64: true, run: { trap: true } }, 'bad-module');
});

void test('run returns {} : not a trace, so a fallback and not a throw', async () => {
  await fallsBack({ run: { result: '{}' } }, 'bad-output');
});

void test('run returns only a schema version', async () => {
  await fallsBack({ run: { result: '{"schema_version":"1.0"}' } }, 'bad-output');
});

void test('run returns a trace with a wrong shape', async () => {
  await fallsBack(
    {
      run: {
        result:
          '{"schema_version":"1.0","model":"request-response","seed":"42","actors":5,"edges":[],"events":[]}',
      },
    },
    'bad-output',
  );
});

void test('a 404 is still a fetch failure, with the same shape', async () => {
  const l = loader({ webAssembly: real, fetch: failing(404) });
  const r = await rerunOrDefault((q) => l.run('toy', q), request, fallbackTrace);
  assert.ok(r.source === 'default');
});
