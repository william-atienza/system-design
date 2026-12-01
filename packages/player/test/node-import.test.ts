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
