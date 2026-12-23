// The panels of lesson parts 6 to 8 (P1-26): where a step's prose splits, and that no text is lost.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Block } from '../src/lib/lessons.ts';
import { splitList, tradeOff } from '../src/lib/parts.ts';

const p = (text: string): Block => ({ kind: 'paragraph', children: [{ kind: 'text', text }] });
const cell = (text: string) => [{ kind: 'text' as const, text }];
const table = (columns = 2): Block => ({
  kind: 'table',
  head: Array.from({ length: columns }, () => cell('h')),
  rows: [Array.from({ length: columns }, () => cell('v'))],
});
const textOf = (note: readonly { children: readonly unknown[] }[]): string =>
  note.flatMap((n) => n.children.map((c) => (c as { text: string }).text)).join('');

void test('the label comes off the start of the note, and the words stay the same', () => {
  for (const [text, mark, rest] of [
    ['Indicative, against stored balances.', ', ', 'against stored balances.'],
    ['Indicative. Verify with SME.', '. ', 'Verify with SME.'],
    ['Indicative (verify with SME).', ' ', '(verify with SME).'],
    ['Indicative', '', ''],
  ] as const) {
    const parts = tradeOff([p(text), table()], 'Indicative');
    assert.deepEqual(parts?.lead, { word: 'Indicative', mark }, text);
    assert.equal(textOf(parts.note), rest);
    assert.equal('Indicative' + mark + rest, text);
  }
});

void test('a note without the label is kept whole, so the page adds the label', () => {
  for (const text of ['Measured on one laptop.', 'Indicatively low.']) {
    const parts = tradeOff([p(text), table()], 'Indicative');
    assert.equal(parts?.lead, undefined);
    assert.equal(textOf(parts?.note ?? []), text);
  }
  assert.deepEqual(tradeOff([table()], 'Indicative')?.note, []);
});

void test('a step with no table of two columns is plain prose', () => {
  assert.equal(tradeOff([p('No table.')], 'Indicative'), undefined);
  assert.equal(tradeOff([p('Wide.'), table(3)], 'Indicative'), undefined);
  assert.equal(tradeOff([{ kind: 'code-block', text: 'x' }, table()], 'Indicative'), undefined);
});

void test('blocks around a table and around a list are kept in order', () => {
  assert.deepEqual(tradeOff([p('a'), table(), p('b')], 'Indicative')?.after, [p('b')]);
  const list: Block = { kind: 'list', ordered: false, items: [[p('x')]] };
  assert.deepEqual(splitList([p('a'), list, p('b')]), { before: [p('a')], list, after: [p('b')] });
  assert.equal(splitList([p('a')]), undefined);
});

// The disclaimer cannot be switched off: the component takes the prose and nothing else.
void test('the compliance note has two props: its blocks, and whether it is the last', () => {
  const file = fileURLToPath(new URL('../src/components/ComplianceNote.astro', import.meta.url));
  const props = /interface Props \{([^}]*)\}/.exec(readFileSync(file, 'utf8'))?.[1] ?? '';
  assert.deepEqual(props.match(/\w+(?=\??:)/g), ['blocks', 'last']);
});

void test('the three components ship no script and no inline style', () => {
  const dir = fileURLToPath(new URL('../src/components/', import.meta.url));
  const names = ['TradeOffTable.astro', 'WhenNotToUse.astro', 'ComplianceNote.astro'];
  assert.ok(names.every((n) => readdirSync(dir).includes(n)));
  for (const n of names)
    assert.doesNotMatch(readFileSync(dir + n, 'utf8'), /<script|client:|style=/, n);
});
