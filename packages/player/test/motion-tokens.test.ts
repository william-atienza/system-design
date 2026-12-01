// The motion constants in src/scheduler/motion.ts must equal the tokens of the Ledger Sheet
// specification (docs/design-language/tokens.md), the source of every value (P0-05), and the
// CSS custom properties the page loads (packages/tokens/src/motion.css, P0-06).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as motion from '../src/scheduler/motion.ts';

const tokens = readFileSync(
  new URL('../../../docs/design-language/tokens.md', import.meta.url),
  'utf8',
);

function row(name: string): string[] {
  const line = tokens.split('\n').find((l) => l.startsWith(`| \`${name}\``));
  assert.ok(line, `tokens.md has a row for ${name}`);
  return line
    .split('|')
    .slice(1, -1)
    .map((c) => c.trim().replace(/`/g, ''));
}

void test('durations match --ls-motion-* at normal and reduced motion', () => {
  const names: [keyof motion.DurationTokens, string][] = [
    ['instant', '--ls-motion-instant'],
    ['quick', '--ls-motion-quick'],
    ['travelMin', '--ls-motion-travel-min'],
    ['travelMax', '--ls-motion-travel-max'],
    ['settle', '--ls-motion-settle'],
    ['scene', '--ls-motion-scene'],
    ['gap', '--ls-motion-gap'],
  ];
  for (const [key, token] of names) {
    const [, full, reduced] = row(token);
    assert.equal(`${String(motion.MOTION[key])}ms`, full, token);
    assert.equal(`${String(motion.MOTION_REDUCED[key])}ms`, reduced, token);
  }
});

void test('easings match --ls-ease-*', () => {
  for (const key of ['travel', 'arrive', 'stop', 'fade'] as const) {
    const [, full, reduced] = row(`--ls-ease-${key}`);
    assert.equal(motion.EASING[key], full);
    assert.equal(motion.EASING_REDUCED[key], reduced === 'n/a' ? 'linear' : reduced);
  }
});

void test('player constants match the Player constants table', () => {
  const pairs: [string, number[]][] = [
    ['SCENE_WIDTH', [motion.SCENE_WIDTH, motion.SCENE_HEIGHT]],
    ['NODES_MAX', [motion.NODES_MAX, motion.EDGES_MAX]],
    ['PACKETS_VISIBLE_MAX', [motion.PACKETS_VISIBLE_MAX, motion.PACKETS_TRAVELLING_MAX]],
    ['SVG_ELEMENTS_MAX', [motion.SVG_ELEMENTS_MAX, motion.ANIMATING_MAX]],
    ['SPEEDS', [...motion.SPEEDS]],
    ['REDUCED_STEP_HOLD_MIN', [motion.REDUCED_STEP_HOLD_MIN]],
  ];
  for (const [name, values] of pairs) {
    const [, value = ''] = row(name);
    const numbers = (value.match(/[0-9.]+/g) ?? []).map(Number);
    assert.deepEqual(numbers.slice(0, values.length), values, name);
  }
});

const css = readFileSync(new URL('../../tokens/src/motion.css', import.meta.url), 'utf8');

/** The declarations of the first CSS block whose selector line starts with `selector`, from `from`. */
function block(selector: string, from = 0): Map<string, string> {
  const start = css.indexOf(`${selector} {`, from);
  assert.ok(start >= 0, `motion.css has a ${selector} block`);
  const body = css.slice(start, css.indexOf('}', start));
  return new Map(
    [...body.matchAll(/(--ls-[a-z-]+):\s*([^;]+);/g)].map((m) => [m[1] ?? '', (m[2] ?? '').trim()]),
  );
}

void test('durations and easings match packages/tokens motion.css, normal and reduced', () => {
  const full = block(':root');
  const media = css.indexOf('@media (prefers-reduced-motion: reduce)');
  assert.ok(media > 0, 'motion.css has a prefers-reduced-motion block');
  // Both reduced-motion blocks: the setting (data-motion) and the system preference.
  for (const reduced of [block("[data-motion='reduce']"), block(':root', media)]) {
    checkReduced(full, reduced);
  }
});

function checkReduced(full: Map<string, string>, reduced: Map<string, string>): void {
  const names: [keyof motion.DurationTokens, string][] = [
    ['instant', '--ls-motion-instant'],
    ['quick', '--ls-motion-quick'],
    ['travelMin', '--ls-motion-travel-min'],
    ['travelMax', '--ls-motion-travel-max'],
    ['settle', '--ls-motion-settle'],
    ['scene', '--ls-motion-scene'],
    ['gap', '--ls-motion-gap'],
  ];
  for (const [key, token] of names) {
    assert.equal(full.get(token), `${String(motion.MOTION[key])}ms`, token);
    assert.equal(reduced.get(token), `${String(motion.MOTION_REDUCED[key])}ms`, token);
  }
  for (const key of ['travel', 'arrive', 'stop', 'fade'] as const) {
    assert.equal(full.get(`--ls-ease-${key}`), motion.EASING[key], key);
  }
  for (const key of ['arrive', 'fade'] as const) {
    assert.equal(reduced.get(`--ls-ease-${key}`), motion.EASING_REDUCED[key], key);
  }
}
