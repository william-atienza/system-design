// The decide card (P1-27 slice 1, LSN-15): where the prose of a decide step divides. An author
// writes the situation, one question and the answer in that order, so the one question mark is the
// place. The text of the lesson never changes here; only the element that holds each piece does.
import type { Block, Inline } from './lessons.ts';

export interface Decide {
  /** What the learner knows. Empty when the step starts with its question. */
  readonly situation: readonly Block[];
  readonly question: readonly Inline[];
  /** The answer and its reason. */
  readonly answer: readonly Block[];
}

const plain = (nodes: readonly Inline[]): string =>
  nodes.map((n) => ('children' in n ? plain(n.children) : n.text)).join('');

/** The text of a block, for the count of question marks. A block with no prose of its own is ''. */
const textOf = (block: Block): string => {
  switch (block.kind) {
    case 'paragraph':
    case 'heading':
      return plain(block.children);
    case 'list':
      return block.items.flat().map(textOf).join('');
    default:
      return '';
  }
};

const text = (value: string): Inline[] => (value === '' ? [] : [{ kind: 'text', text: value }]);

/** The end of a sentence: its mark, a closing quotation mark or bracket if it has one, a space. */
const SENTENCE_END = /[.!]["\u201d')\]]*\s+/g;

/** Splits the nodes after the last sentence that ends in them: the question starts there. */
function lastSentence(nodes: readonly Inline[]): [Inline[], Inline[]] {
  for (let i = nodes.length - 1; i >= 0; i -= 1) {
    const node = nodes[i];
    if (node?.kind !== 'text') continue;
    const end = [...node.text.matchAll(SENTENCE_END)].at(-1);
    if (end === undefined) continue;
    const at = end.index + end[0].length;
    return [
      [...nodes.slice(0, i), ...text(node.text.slice(0, at).trimEnd())],
      [...text(node.text.slice(at)), ...nodes.slice(i + 1)],
    ];
  }
  return [[], [...nodes]];
}

/**
 * Divides a decide step at its question mark. Undefined when the step has not exactly one, when the
 * mark is not in the plain text of a paragraph, or when no answer follows it: such a step stays plain
 * prose, so its text can never be lost behind a control that says something else.
 */
export function decide(blocks: readonly Block[]): Decide | undefined {
  if (blocks.map(textOf).join('').split('?').length !== 2) return undefined;
  for (const [b, block] of blocks.entries()) {
    if (block.kind !== 'paragraph') continue;
    const n = block.children.findIndex((node) => node.kind === 'text' && node.text.includes('?'));
    const node = block.children[n];
    if (node?.kind !== 'text') continue;
    const cut = node.text.indexOf('?') + 1;
    const rest = node.text.slice(cut);
    if (rest !== '' && !/^\s/.test(rest)) return undefined;
    const [before, question] = lastSentence([
      ...block.children.slice(0, n),
      ...text(node.text.slice(0, cut)),
    ]);
    const tail = [...text(rest.trimStart()), ...block.children.slice(n + 1)];
    const paragraph = (children: Inline[]): Block[] =>
      children.length === 0 ? [] : [{ ...block, children }];
    const answer = [...paragraph(tail), ...blocks.slice(b + 1)];
    if (answer.length === 0) return undefined;
    return { situation: [...blocks.slice(0, b), ...paragraph(before)], question, answer };
  }
  return undefined;
}

/**
 * The step as far as its question, which is strong, as in the script. A step that does not divide
 * has no answer to hide, so it stays whole.
 */
export function decideAsk(blocks: readonly Block[]): readonly Block[] {
  const parts = decide(blocks);
  return parts === undefined
    ? blocks
    : [
        ...parts.situation,
        { kind: 'paragraph', children: [{ kind: 'strong', children: parts.question }] },
      ];
}
