// Copies that must not drift from their source: the scene-scoped theme blocks in player.css against
// the theme blocks of tokens.css (ID-19, ID-21), and the player's named constants against the
// "Player constants" table of docs/design-language/tokens.md (ID-3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as svgConstants from '../../src/render/svg/constants.ts';
import * as accentConstants from '../../src/accents/constants.ts';
import * as cameraConstants from '../../src/camera/constants.ts';
import * as motionConstants from '../../src/scheduler/motion.ts';
import * as specConstants from '../../src/scene/spec.ts';
import { renderFrameSvg } from '../../src/render/svg/renderer.ts';
import { cases, frameAt } from './cases.ts';

function read(path: string): string {
  return readFileSync(new URL(path, import.meta.url), 'utf8');
}

/** The declarations of the one rule with exactly this selector, in source order. */
function declarations(css: string, selector: string): string[] {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const found = [...css.matchAll(new RegExp(`(?:^|\\n)${escaped} \\{([^}]*)\\}`, 'g'))];
  assert.equal(found.length, 1, `one rule ${selector}`);
  return (found[0]?.[1] ?? '')
    .split(';')
    .map((d) => d.trim())
    .filter((d) => d !== '');
}

void test('the scene-scoped theme blocks are verbatim copies of the tokens.css theme blocks', () => {
  const tokens = read('../../../tokens/src/tokens.css');
  const player = read('../../src/styles/player.css');
  const colours = (list: string[]) =>
    list.filter((d) => d.startsWith('--ls-color-') || d.startsWith('color-scheme'));
  for (const theme of ['sheet', 'vault'] as const) {
    const source = colours(declarations(tokens, `[data-theme='${theme}']`));
    assert.ok(source.length >= 24, `${theme}: tokens.css has its colour block`);
    assert.deepEqual(declarations(player, `.ls-scene[data-theme='${theme}']`), source, theme);
  }
});

void test('a theme option puts data-theme on the scene root, which the scoped blocks match', () => {
  const toy = cases().find((c) => c.name === 'toy');
  assert.ok(toy);
  const frame = frameAt(toy.timeline, 0);
  assert.match(
    renderFrameSvg(frame, { theme: 'vault' }),
    /^<svg[^>]* class="ls-scene"[^>]* data-theme="vault"/,
  );
  assert.doesNotMatch(renderFrameSvg(frame), /data-theme=/);
});

/** Every name in the Player constants table, with the numbers its value cell gives it. */
function specTable(): Map<string, number[]> {
  const md = read('../../../../docs/design-language/tokens.md');
  const start = md.indexOf('## Player constants');
  assert.ok(start >= 0, 'tokens.md has the Player constants table');
  const end = md.indexOf('\n## ', start + 1);
  const rows = md
    .slice(start, end < 0 ? undefined : end)
    .split('\n')
    .filter((l) => l.startsWith('| `'));
  const table = new Map<string, number[]>();
  for (const row of rows) {
    const [, names = '', value = ''] = row.split('|');
    const ids = [...names.matchAll(/`([A-Z0-9_]+)`/g)].map((m) => m[1] ?? '');
    const numbers = [...value.matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
    if (ids.length === 1 && numbers.length > 1) table.set(ids[0] ?? '', numbers);
    else {
      assert.equal(ids.length, numbers.length, `one value per name: ${row}`);
      ids.forEach((id, i) => table.set(id, [numbers[i] ?? Number.NaN]));
    }
  }
  return table;
}

void test('the player constants equal the Player constants table of tokens.md (ID-3)', () => {
  const table = specTable();
  assert.ok(table.size > 60, `${String(table.size)} names in the table`);
  const modules: Record<string, unknown>[] = [
    svgConstants,
    motionConstants,
    specConstants,
    accentConstants,
    cameraConstants,
  ];
  let checked = 0;
  for (const [name, expected] of table) {
    const owner = modules.find((m) => Object.hasOwn(m, name));
    if (!owner) continue;
    const actual = owner[name];
    const values = Array.isArray(actual) ? actual : [actual];
    assert.deepEqual(values, expected, name);
    checked++;
  }
  // Every constant the renderer and scheduler define that the table names is checked.
  assert.ok(checked >= 35, `${String(checked)} constants checked`);
  for (const name of Object.keys(svgConstants)) {
    if (table.has(name)) continue;
    assert.ok(RENDERER_ONLY.has(name), `${name} is in the table or listed as renderer-only`);
  }
});

/**
 * Sizes the renderer names that the table does not list: drawing details below the level of a
 * rule (heights of glyph boxes, character widths of the mono faces, the node base height).
 */
const RENDERER_ONLY = new Set([
  'STORE_BASE_HEIGHT',
  'EDGE_VERTICAL_MIN',
  'EDGE_RADIUS',
  'STAMP_SIZE',
  'CHIP_HEIGHT',
  'GLYPH_SIZE',
  'MONO_CHAR_WIDTH',
  'DATA_CHAR_WIDTH',
]);
