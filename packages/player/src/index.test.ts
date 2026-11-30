import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packageName } from './index.ts';

void test('stub exports its package name', () => {
  assert.equal(packageName, '@sda/player');
});
