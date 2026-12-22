// A small virtual SVG tree. The renderer builds one tree per frame; `serialize.ts` turns it into
// a string (Node, the P0-21 prerender) and `patch.ts` applies it to the DOM (the browser), so a
// prerendered frame and a live frame cannot drift. No attribute may set a style (PERF-5).
import { ERROR_TEXT, PlayerError } from '../../errors.ts';

export const SVG_NS = 'http://www.w3.org/2000/svg';

/** One element: a tag, attributes in a fixed order, and children (elements or one text). */
export interface VNode {
  readonly tag: string;
  readonly attrs: readonly (readonly [string, string])[];
  readonly children: readonly VNode[];
  /** Text content. An element has text or children, never both. */
  readonly text: string | null;
}

export type AttrValue = string | number | null | undefined | false;

const BANNED_ATTRS = new Set(['style']);

/**
 * Code points a scene never shows (ruling (c) on #86): C0, DEL and C1 controls (Cc), format
 * characters (Cf: the bidi embeddings, overrides, isolates and marks, zero-width characters,
 * U+FEFF, tag characters), the line and paragraph separators, lone surrogates (Cs) and the
 * noncharacters (U+FDD0 to U+FDEF and U+xFFFE, U+xFFFF, which XML forbids). ZWNJ (U+200C) and
 * ZWJ (U+200D) are kept, by ruling: emoji sequences and Persian and Indic scripts need them, and
 * they cannot reorder text. Every other one becomes U+FFFD, so a label cannot reorder its
 * neighbours or hide text.
 */
const UNSAFE_TEXT =
  /(?![\u200C\u200D])[\p{Cc}\p{Cf}\p{Cs}\p{Noncharacter_Code_Point}\u2028\u2029]/gu;

/** Text as a scene shows it: every unsafe code point replaced with U+FFFD. */
export function cleanText(text: string): string {
  return text.replace(UNSAFE_TEXT, '\uFFFD');
}

/** The code points of `text`, so a cut never splits a surrogate pair. */
export function codePoints(text: string): string[] {
  return Array.from(text);
}

/** The first `n` code points of `text`, with an ellipsis when it was cut. */
export function cut(text: string, n: number): string {
  const cps = codePoints(text);
  return cps.length <= n ? text : `${cps.slice(0, Math.max(1, n - 1)).join('')}\u2026`;
}

/** Format a number for an attribute: at most two decimals, no exponent, no "-0". */
export function num(n: number): string {
  const r = Math.round(n * 100) / 100;
  return Object.is(r, -0) ? '0' : String(r);
}

/** Build an element. Attributes with null, undefined or false values are left out. */
export function h(
  tag: string,
  attrs: Readonly<Record<string, AttrValue>>,
  ...children: (VNode | null | false)[]
): VNode {
  const list: [string, string][] = [];
  // Every element of every frame passes here: no array for each attribute (#234).
  for (const name in attrs) {
    const value = attrs[name];
    if (BANNED_ATTRS.has(name) || name.startsWith('on')) {
      throw new PlayerError(
        'invalid-call',
        ERROR_TEXT ? `attribute ${name} is not allowed in a scene` : '',
      );
    }
    if (value === null || value === undefined || value === false) continue;
    if (typeof value === 'number') list.push([name, num(value)]);
    else list.push([name, name === 'aria-label' ? cleanText(value) : value]);
  }
  return {
    tag,
    attrs: list,
    children: children.every(Boolean) ? (children as VNode[]) : children.filter((c) => !!c),
    text: null,
  };
}

/** An element holding one text node. */
export function t(tag: string, attrs: Readonly<Record<string, AttrValue>>, text: string): VNode {
  return { ...h(tag, attrs), text: cleanText(text) };
}

/** Count elements, the root included (PERF-1). */
export function countElements(node: VNode): number {
  let n = 1;
  for (let i = 0; i < node.children.length; i++) n += countElements(node.children[i] as VNode);
  return n;
}

/** Visit every element, depth first. */
export function walk(node: VNode, visit: (node: VNode) => void): void {
  visit(node);
  for (const c of node.children) walk(c, visit);
}

export function attr(node: VNode, name: string): string | undefined {
  // Not `([n]) => ...`: taking an entry apart makes an iterator for each one (#234). No `find`: it
  // makes a function for each call (#250).
  for (let i = 0; i < node.attrs.length; i++) {
    const entry = node.attrs[i];
    if (entry !== undefined && entry[0] === name) return entry[1];
  }
  return undefined;
}
