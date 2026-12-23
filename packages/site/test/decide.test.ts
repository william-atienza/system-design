// The decide card (P1-27, LSN-15): where a decide step divides, that no text is lost, and which
// authored steps do not divide.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { decide, decideAsk } from '../src/lib/decide.ts';
import type { Block, Inline } from '../src/lib/lessons.ts';

const p = (...children: (string | Inline)[]): Block => ({
  kind: 'paragraph',
  children: children.map((c) => (typeof c === 'string' ? { kind: 'text', text: c } : c)),
});
const words = (nodes: readonly Inline[]): string =>
  nodes.map((n) => ('children' in n ? words(n.children) : n.text)).join('');
const said = (blocks: readonly Block[]): string =>
  blocks.map((b) => (b.kind === 'paragraph' ? words(b.children) : `[${b.kind}]`)).join(' | ');
const pieces = (...blocks: Block[]): string[] | undefined => {
  const d = decide(blocks);
  return d && [said(d.situation), words(d.question), said(d.answer)];
};

void test('the situation, the question and the answer divide at the one question mark', () => {
  assert.deepEqual(pieces(p('A pays 120.00 EUR. Hold it, or retry? Hold it. It is safe.')), [
    'A pays 120.00 EUR.',
    'Hold it, or retry?',
    'Hold it. It is safe.',
  ]);
  // A sentence can end inside quotation marks or brackets.
  assert.deepEqual(pieces(p('The reply was "not found". Wait, or fail? Wait.'))?.slice(0, 2), [
    'The reply was "not found".',
    'Wait, or fail?',
  ]);
  assert.deepEqual(pieces(p('Hold it, or retry? Hold it.')), [
    '',
    'Hold it, or retry?',
    'Hold it.',
  ]);
});

void test('marked words, more paragraphs and lists keep their place', () => {
  const key: Inline = { kind: 'code', text: 'k-1' };
  assert.deepEqual(pieces(p('Key ', key, ' came. Use ', key, ' again? No, ', key, ' is old.')), [
    'Key k-1 came.',
    'Use k-1 again?',
    'No, k-1 is old.',
  ]);
  const list: Block = { kind: 'list', ordered: false, items: [[p('one')]] };
  assert.deepEqual(pieces(p('First.'), p('Second. Go?'), p('Yes.'), list), [
    'First. | Second.',
    'Go?',
    'Yes. | [list]',
  ]);
});

void test('a step that has not exactly one question with an answer after it is not divided', () => {
  for (const step of [
    [p('Set a key scope.')],
    [p('Hold it? Or retry? Hold it.')],
    [p('Hold it, or retry?')],
    [
      p('Hold it, or retry? Hold it.'),
      { kind: 'heading', level: 3, children: [{ kind: 'text', text: 'Why?' }] },
    ],
    [
      p(
        'Hold it, or ',
        { kind: 'strong', children: [{ kind: 'text', text: 'retry?' }] },
        ' Hold it.',
      ),
    ],
    [p('Open a?b now.')],
  ] as Block[][])
    assert.equal(decide(step), undefined, said(step));
});

void test('the text for the player ends at the question, and a step that does not divide is whole', () => {
  const step = [p('First.'), p('Second. Go?'), p('Yes.')];
  assert.equal(said(decideAsk(step)), 'First. | Second. | Go?');
  assert.equal(said(step), 'First. | Second. Go? | Yes.');
  const whole = [p('Set a key scope.')];
  assert.equal(decideAsk(whole), whole);
});

const LESSONS = fileURLToPath(new URL('../../../lessons/', import.meta.url));

/** The decide steps of every authored lesson: "<lesson> <step>" and the text of the step. */
function authored(): [string, string][] {
  return readdirSync(LESSONS, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .flatMap(({ name }) => {
      const toml = readFileSync(`${LESSONS}${name}/lesson.toml`, 'utf8');
      const ids = toml
        .split(/^\[\[/m)
        .filter((t) => t.startsWith('steps]]') && /^part = "decide"$/m.test(t))
        .map((t) => /^id = "([^"]+)"$/m.exec(t)?.[1] ?? '');
      const sections = readFileSync(`${LESSONS}${name}/steps.en.md`, 'utf8').split(/^## /m);
      return ids.map((id): [string, string] => {
        const section = sections.find((x) => new RegExp(`^${id}(:|\\n)`).test(x));
        assert.ok(section, `${name}: no text for the step "${id}"`);
        return [`${name} ${id}`, section.split('\n').slice(1).join('\n').trim()];
      });
    });
}

void test('every decide step of the curriculum divides; the sample lesson has no question', () => {
  const steps = authored();
  assert.ok(steps.length > 30);
  const whole = steps.filter(([, body]) => {
    const parts = pieces(...body.split(/\n\n+/).map((t) => p(t.replace(/\n/g, ' '))));
    // No word is lost: the three pieces are the step.
    if (parts) assert.equal(parts.filter((x) => x !== '').join(' '), body.replace(/\s*\n+/g, ' '));
    return parts === undefined;
  });
  assert.deepEqual(
    whole.map(([name]) => name),
    ['toy-request-response decide'],
  );
});
