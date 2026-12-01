// Checks the generated guide types (P0-70) against the plan and against what `sdc build` emits.
// The type checks run under `pnpm typecheck`; the runtime checks under `pnpm test`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseMinorUnits } from './money.ts';
import {
  GUIDE_PARTS,
  GUIDE_SETS,
  type Block,
  type Guide,
  type GuideJson,
  type Inline,
} from './generated/guide-v1.ts';

// The compiled guide that crates/sdc/tests/guides.rs pins byte for byte.
const compiled = new URL(
  '../../../crates/sdc/tests/fixtures/guides/expected/nm1.guide.json',
  import.meta.url,
);

/** The text of an inline node. The switch has no default: a new kind fails the typecheck. */
function inlineText(node: Inline): string {
  switch (node.kind) {
    case 'text':
    case 'code':
      return node.text;
    case 'emphasis':
    case 'strong':
    case 'link':
      return node.children.map(inlineText).join('');
  }
}

/** The text of a block, as a renderer would walk it: one case per kind, no Markdown parser. */
function blockText(node: Block): string {
  switch (node.kind) {
    case 'paragraph':
    case 'heading':
      return node.children.map(inlineText).join('');
    case 'list':
      return node.items.map((item) => item.map(blockText).join(' ')).join(' ');
    case 'code-block':
      return node.text;
    case 'table':
      return [node.head, ...node.rows]
        .map((row) => row.map((cell) => cell.map(inlineText).join('')).join(' '))
        .join(' ');
  }
}

void test('the fixed lists match the plan', () => {
  assert.deepEqual(GUIDE_PARTS, ['stakes', 'worked-example', 'template', 'checklist']);
  assert.deepEqual(GUIDE_SETS, ['nm', 'tk']);
});

void test('a guide literal type-checks against the generated types', () => {
  const guide: Guide = {
    schema_version: '1.1',
    id: 'nm1',
    slug: 'peak-traffic',
    title: 'Size the payday peak',
    set: 'nm',
    status: 'draft',
    duration_minutes: 15,
    parts: {
      stakes: { amount: { minor: parseMinorUnits('250000000'), currency: 'PHP' } },
      'worked-example': { figures: [{ id: 'peak-factor', value: { rate: '8' } }] },
      template: {},
      checklist: {},
    },
  };
  assert.equal(guide.parts['worked-example'].figures?.length, 1);
});

void test('a compiled guide is walked by kind, with no Markdown left in it', () => {
  const guide = JSON.parse(readFileSync(compiled, 'utf8')) as GuideJson;
  const prose = guide.prose['en'];
  assert.ok(prose);
  for (const part of GUIDE_PARTS) {
    const text = prose[part].map(blockText).join(' ');
    assert.ok(text.length > 0, part);
    assert.doesNotMatch(text, /\*\*|^#|\]\(/m, part);
  }
  assert.match(prose.stakes.map(blockText).join(' '), /sizes for the average second/);
});
