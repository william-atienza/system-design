// A small virtual SVG tree. The renderer builds one tree per frame; `serialize.ts` turns it into
// a string (Node, the P0-21 prerender) and `patch.ts` applies it to the DOM (the browser), so a
// prerendered frame and a live frame cannot drift. No attribute may set a style (PERF-5).
import { PlayerError } from '../../errors.ts';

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
  for (const [name, value] of Object.entries(attrs)) {
    if (BANNED_ATTRS.has(name) || name.startsWith('on')) {
      throw new PlayerError('invalid-call', `attribute ${name} is not allowed in a scene`);
    }
    if (value === null || value === undefined || value === false) continue;
    list.push([name, typeof value === 'number' ? num(value) : value]);
  }
  return {
    tag,
    attrs: list,
    children: children.filter((c): c is VNode => c !== null && c !== false),
    text: null,
  };
}

/** An element holding one text node. */
export function t(tag: string, attrs: Readonly<Record<string, AttrValue>>, text: string): VNode {
  return { ...h(tag, attrs), text };
}

/** Count elements, the root included (PERF-1). */
export function countElements(node: VNode): number {
  return node.children.reduce((n, c) => n + countElements(c), 1);
}

/** Visit every element, depth first. */
export function walk(node: VNode, visit: (node: VNode) => void): void {
  visit(node);
  for (const c of node.children) walk(c, visit);
}

export function attr(node: VNode, name: string): string | undefined {
  return node.attrs.find(([n]) => n === name)?.[1];
}
