// The Unknown state (P0-05, K-13, K-25, K-26): the word selects a role, the chip draws the
// question-mark glyph and the long-dash-short outline, and the words stay "unknown" in the
// accessible name and the transcript. Colour is never the only cue (PAL-1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTimeline } from '../../src/scheduler/timeline.ts';
import { sceneTree } from '../../src/render/svg/scene.ts';
import { sentenceFor } from '../../src/a11y/sentences.ts';
import { roleOfWord } from '../../src/scene/vocabulary.ts';
import { ROLE_GLYPH } from '../../src/render/svg/glyphs.ts';
import { attr, walk, type VNode } from '../../src/render/svg/vtree.ts';
import type { Trace } from '../../src/types/index.ts';
import { faulted, frameAt } from './cases.ts';

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');
const css = read('../../src/styles/player.css').replace(/\/\*[\s\S]*?\*\//g, '');

function unknownRun() {
  const f = faulted();
  const events = f.trace.events.map((e) =>
    e.kind === 'state' && e.payload.to === 'refunding'
      ? { ...e, payload: { ...e.payload, to: 'unknown' } }
      : e,
  );
  const trace = { ...f.trace, events } as unknown as Trace;
  return buildTimeline({ trace, lesson: f.lesson });
}

function unknownRow() {
  const f = faulted();
  const events = f.trace.events.map((e) =>
    // The row enters with status unknown, so later steps (which change nothing in it) keep it.
    e.kind === 'row-insert'
      ? { ...e, payload: { ...e.payload, row: { ...e.payload.row, status: 'unknown' } } }
      : e.kind === 'row-update'
        ? {
            ...e,
            payload: {
              ...e.payload,
              changes: [{ field: 'status', from: 'unknown', to: 'cancelled' }],
            },
          }
        : e,
  );
  const trace = { ...f.trace, events } as unknown as Trace;
  return buildTimeline({ trace, lesson: f.lesson });
}

function find(tree: VNode, test: (n: VNode) => boolean): VNode[] {
  const out: VNode[] = [];
  walk(tree, (n) => {
    if (test(n)) out.push(n);
  });
  return out;
}

void test('the word unknown selects the Unknown role, and only that exact word', () => {
  assert.equal(roleOfWord('unknown'), 'unknown');
  assert.equal(roleOfWord('Unknown'), null);
  assert.equal(roleOfWord('UNKNOWN'), null);
  assert.equal(roleOfWord('unknown-outcome'), null);
  assert.equal(ROLE_GLYPH.unknown, 'unknown');
});

void test('the chip draws the question-mark glyph, the word and the Unknown role', () => {
  const t = unknownRun();
  let chips = 0;
  for (let p = 0; p < t.frames.length; p++) {
    for (const chip of find(sceneTree(frameAt(t, p)), (n) =>
      (attr(n, 'class') ?? '').includes('ls-chip '),
    )) {
      const word = chip.children.find((c) => attr(c, 'class') === 'ls-chip__word');
      if (word?.text !== 'UNKNOWN') continue;
      chips++;
      assert.ok((attr(chip, 'class') ?? '').includes('ls-role--unknown'));
      const use = chip.children.find((c) => attr(c, 'class') === 'ls-chip__glyph');
      assert.match(attr(use as VNode, 'href') ?? '', /glyph-unknown$/);
    }
  }
  assert.ok(chips > 0, 'a frame shows the UNKNOWN chip');
});

void test('the node says "state: unknown" and the transcript says "changes from timed out to unknown"', () => {
  const t = unknownRun();
  const last = frameAt(t, t.frames.length - 1);
  const api = find(sceneTree(last), (n) => attr(n, 'data-id') === 'node:api')[0];
  assert.ok(api);
  assert.match(attr(api, 'aria-label') ?? '', /state: unknown$/);
  const event = t.checked.trace.events.find(
    (e) => e.kind === 'state' && e.payload.to === 'unknown',
  );
  assert.ok(event);
  const sentence = sentenceFor(t, event);
  assert.match(sentence?.text ?? '', /changes from timed out to unknown/);
});

void test('the outline and the colour are in the CSS: long-dash-short, Muted, never colour alone', () => {
  const rule = (sel: string): string =>
    [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)]
      .filter((m) => (m[1] ?? '').split(',').some((s) => s.trim() === sel))
      .map((m) => m[2] ?? '')
      .join('');
  assert.match(rule('.ls-scene .ls-role--unknown'), /--ls-role: var\(--ls-color-muted\)/);
  assert.match(rule('.ls-chip.ls-role--unknown > .ls-chip__box'), /--ls-dash-unknown/);
  assert.match(rule('.ls-node.ls-role--unknown > .ls-node__box'), /--ls-dash-unknown/);
  // The outline differs from every other role's dash (PAL-1).
  const tokens = read('../../../tokens/src/tokens.css');
  const dashes = [...tokens.matchAll(/--ls-dash-([a-z]+):\s*([^;]+);/g)].map((m) => m[2]);
  assert.equal(new Set(dashes).size, dashes.length);
});

void test('a row with status unknown shows the Muted question mark in its gutter, and says unknown', () => {
  const t = unknownRow();
  let seen = 0;
  for (let p = 0; p < t.frames.length; p++) {
    for (const row of find(sceneTree(frameAt(t, p)), (n) =>
      (attr(n, 'class') ?? '').startsWith('ls-row'),
    )) {
      const label = attr(row, 'aria-label') ?? '';
      const glyphs = row.children.filter((c) =>
        (attr(c, 'class') ?? '').includes('ls-table__glyph'),
      );
      if (!/status unknown/.test(label)) {
        assert.ok(!glyphs.some((g) => /glyph-unknown$/.test(attr(g, 'href') ?? '')));
        continue;
      }
      seen++;
      assert.equal(glyphs.length, 1, 'one gutter glyph, no tick');
      assert.match(attr(glyphs[0] as VNode, 'href') ?? '', /glyph-unknown$/);
      assert.ok((attr(glyphs[0] as VNode, 'class') ?? '').includes('ls-table__glyph--unknown'));
      assert.ok(!row.children.some((c) => (attr(c, 'class') ?? '').includes('dash')));
    }
  }
  assert.ok(seen >= 3, 'the glyph stays on later steps until the status changes');
  assert.match(css, /\.ls-table__glyph--unknown\s*\{[^}]*--ls-color-muted/);
});
