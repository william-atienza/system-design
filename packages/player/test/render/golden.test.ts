// Golden frames (P0-24): the serialised SVG of every step of the toy trace, in both themes, and of
// the B1 lesson in Sheet. A change to the drawing shows up as a diff of these files in review.
// Run with UPDATE_GOLDEN=1 to rewrite them after an intended change.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { renderFrameSvg } from '../../src/render/svg/renderer.ts';
import { cases, frameAt, mirrored } from './cases.ts';

const golden = new URL('./golden/', import.meta.url);
const update = process.env['UPDATE_GOLDEN'] === '1';

/** One element per line, so a golden diff reads element by element. */
function pretty(svg: string): string {
  return `${svg.replace(/></g, '>\n<')}\n`;
}

function check(file: string, actual: string): void {
  const url = new URL(file, golden);
  if (update || !existsSync(url)) {
    if (!update) assert.fail(`missing golden ${file}: run with UPDATE_GOLDEN=1`);
    mkdirSync(golden, { recursive: true });
    writeFileSync(url, actual);
    return;
  }
  assert.equal(
    actual,
    readFileSync(url, 'utf8'),
    `golden ${file} differs: run with UPDATE_GOLDEN=1 if intended`,
  );
}

const all = cases();
const toy = all.find((c) => c.name === 'toy');
const b1 = all.find((c) => c.name === 'b1');

void test('golden frames: every step of the toy trace, in Sheet and in Vault', () => {
  assert.ok(toy);
  assert.equal(toy.timeline.steps.length, 3);
  for (const theme of ['sheet', 'vault'] as const) {
    for (let p = 0; p <= toy.timeline.steps.length; p++) {
      check(
        `toy-${theme}-${String(p)}.svg`,
        pretty(renderFrameSvg(frameAt(toy.timeline, p), { theme, label: 'Toy scene' })),
      );
    }
  }
});

void test('a theme changes colour tokens only: Sheet and Vault frames differ only in data-theme (ID-21)', () => {
  assert.ok(toy);
  for (let p = 0; p <= toy.timeline.steps.length; p++) {
    const frame = frameAt(toy.timeline, p);
    const sheet = renderFrameSvg(frame, { theme: 'sheet' }).replace(' data-theme="sheet"', '');
    const vault = renderFrameSvg(frame, { theme: 'vault' }).replace(' data-theme="vault"', '');
    assert.equal(sheet, vault);
  }
});

void test('golden frames: every step of the B1 lesson (tables, ledger, money tags)', () => {
  assert.ok(b1);
  for (let p = 0; p <= b1.timeline.steps.length; p++) {
    check(
      `b1-sheet-${String(p)}.svg`,
      pretty(renderFrameSvg(frameAt(b1.timeline, p), { theme: 'sheet', label: 'B1 scene' })),
    );
  }
});

void test('the same frame renders to the same markup every time', () => {
  for (const c of all) {
    for (let p = 0; p < c.timeline.frames.length; p++) {
      const frame = frameAt(c.timeline, p);
      assert.equal(renderFrameSvg(frame), renderFrameSvg(frame), `${c.name} frame ${String(p)}`);
    }
  }
});

void test('golden frames: every step of a faulted run (async, replication, drop, timeout, compensation, hold, ghost)', () => {
  const faulted = all.find((c) => c.name === 'faulted');
  assert.ok(faulted);
  for (let p = 0; p <= faulted.timeline.steps.length; p++) {
    check(
      `faulted-sheet-${String(p)}.svg`,
      pretty(
        renderFrameSvg(frameAt(faulted.timeline, p), { theme: 'sheet', label: 'Faulted scene' }),
      ),
    );
  }
});

void test('golden frames: two stills of the faulted run with every message to the left (NEP-23)', () => {
  const still = cases('reduce').find((c) => c.name === 'faulted');
  assert.ok(still);
  for (const p of [3, 7]) {
    const frame = mirrored(frameAt(still.timeline, p));
    check(
      `faulted-mirrored-${String(p)}.svg`,
      pretty(renderFrameSvg(frame, { theme: 'sheet', label: 'Faulted scene, mirrored' })),
    );
  }
});
