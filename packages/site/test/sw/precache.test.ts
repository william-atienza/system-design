// What the shell of a build holds (P0-84, #275).
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { shellOf } from '../../src/sw/integration.ts';

const ON_FIRST_USE = [
  '_astro/app-pane.AbCd1234.css',
  '_astro/AppScript.astro_astro_type_script_index_0_lang.AbCd1234.js',
  '_astro/predict.AbCd1234.css',
  'cloud-icons/aws-aurora.png',
  '_astro/Predict.astro_astro_type_script_index_0_lang.AbCd1234.js',
];

void test('the pane, predict and icon assets are not precached, and still change the build id', () => {
  const dist = mkdtempSync(join(tmpdir(), 'sw-shell-'));
  try {
    mkdirSync(join(dist, '_astro'));
    mkdirSync(join(dist, 'cloud-icons'));
    writeFileSync(join(dist, 'index.html'), 'home');
    for (const path of ['_astro/player.AbCd1234.js', ...ON_FIRST_USE]) {
      writeFileSync(join(dist, path), path);
    }
    const before = shellOf(dist, '/');
    assert.deepEqual([...before.precache].sort(), ['/', '/_astro/player.AbCd1234.js']);
    for (const path of ON_FIRST_USE) {
      writeFileSync(join(dist, path), 'changed');
      assert.notEqual(shellOf(dist, '/').build, before.build, path);
      writeFileSync(join(dist, path), path);
    }
  } finally {
    rmSync(dist, { recursive: true, force: true });
  }
});
