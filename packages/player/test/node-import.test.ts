// The core imports in Node with no DOM globals (P0-23 acceptance), because the build-time
// prerender (P0-21) runs the same code. A fresh Node process imports the package by its name.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const pkg = fileURLToPath(new URL('..', import.meta.url));

function run(code: string): string {
  return execFileSync(process.execPath, ['--input-type=module', '-e', code], {
    cwd: pkg,
    encoding: 'utf8',
  }).trim();
}

void test('@sda/player/core loads with no DOM reference error', () => {
  const out = run(`
    if (typeof document !== 'undefined' || typeof HTMLElement !== 'undefined') throw new Error('DOM present');
    const core = await import('@sda/player/core');
    const { readFileSync } = await import('node:fs');
    const trace = JSON.parse(readFileSync('../../docs/contracts/examples/idempotent-retry.json', 'utf8'));
    const player = new core.Player();
    player.load({ trace });
    await player.play();
    console.log(player.status, player.position, typeof core.buildTimeline);
  `);
  assert.equal(out, 'finished 7 function');
});

void test('@sda/player loads in Node and registers no element', () => {
  const out = run(`
    const m = await import('@sda/player');
    console.log(m.packageName, m.defineSdPlayer());
  `);
  assert.equal(out, '@sda/player false');
});

void test('the deep imports the site mounts use resolve, and none of them registers the element', () => {
  const out = run(`
    const element = await import('@sda/player/element');
    const card = await import('@sda/player/card');
    const compare = await import('@sda/player/compare');
    const deck = await import('@sda/player/fault-deck');
    console.log(typeof element.defineSdPlayer, typeof card.cardContent, typeof compare.mountCompare, typeof deck.mountFaultDeck);
  `);
  assert.equal(out, 'function function function function');
});

void test('error text: Node keeps every message, and an empty message is the code (P0-84)', () => {
  const out = run(`
    const { ERROR_TEXT, PlayerError } = await import('@sda/player/core');
    const full = new PlayerError('invalid-trace', 'a sentence', '/events/1');
    const coded = new PlayerError('invalid-trace', '');
    console.log(ERROR_TEXT, full.message, coded.message, coded.path);
  `);
  assert.equal(out, 'true a sentence invalid-trace undefined');
});

void test('the package marks only the element registration and the style sheets as side effects (P0-84)', async () => {
  const { readFileSync } = await import('node:fs');
  const json = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
    sideEffects: string[];
    exports: Record<string, string>;
  };
  assert.deepEqual(json.sideEffects, ['./src/index.ts', './src/styles/*']);
  for (const key of ['.', './core', './element', './card', './compare', './fault-deck']) {
    assert.ok(json.exports[key], key);
  }
});
