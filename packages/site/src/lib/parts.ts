// The panels of lesson parts 6, 7 and 8 (P1-26, LSN-13): where the prose of a step splits. The
// text of the lesson never changes here; only the element that holds each piece does.
import type { Block } from './lessons.ts';

type Paragraph = Extract<Block, { kind: 'paragraph' }>;
type Table = Extract<Block, { kind: 'table' }>;
type List = Extract<Block, { kind: 'list' }>;

export interface TradeOff {
  /** The paragraphs before the table: what the figures are measured against. */
  readonly note: readonly Paragraph[];
  /** The word the note began with, and the mark after it, when the note began with `word`. */
  readonly lead: { readonly word: string; readonly mark: string } | undefined;
  readonly table: Table;
  readonly after: readonly Block[];
}

/**
 * Splits the prose of a trade-off step at its table, and takes the label `word` ("Indicative") off
 * the start of the note, so that the page can draw it as a chip. Undefined when the step has no
 * table of two columns after paragraphs only: such a step is plain prose.
 */
export function tradeOff(blocks: readonly Block[], word: string): TradeOff | undefined {
  const at = blocks.findIndex((b) => b.kind === 'table');
  const table = blocks[at];
  if (table?.kind !== 'table' || table.head.length !== 2) return undefined;
  const note = blocks.slice(0, at).filter((b) => b.kind === 'paragraph');
  if (note.length !== at) return undefined;
  const after = blocks.slice(at + 1);
  const [first, ...others] = note;
  const text = first?.children[0];
  if (first === undefined || text?.kind !== 'text' || !text.text.startsWith(word))
    return { note, lead: undefined, table, after };
  const [, mark = '', rest = ''] = /^([,.:;]?\s*)([^]*)$/.exec(text.text.slice(word.length)) ?? [];
  if (mark === '' && rest !== '') return { note, lead: undefined, table, after };
  const tail = first.children.slice(1);
  const children = rest === '' ? tail : [{ ...text, text: rest }, ...tail];
  return { note: [{ ...first, children }, ...others], lead: { word, mark }, table, after };
}

/** The first list of a step and the blocks around it; undefined when the step has no list. */
export function splitList(
  blocks: readonly Block[],
): { before: readonly Block[]; list: List; after: readonly Block[] } | undefined {
  const at = blocks.findIndex((b) => b.kind === 'list');
  const list = blocks[at];
  if (list?.kind !== 'list') return undefined;
  return { before: blocks.slice(0, at), list, after: blocks.slice(at + 1) };
}
