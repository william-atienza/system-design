// The string output of the renderer, for Node (P0-21 prerender, golden frames). Every element is
// written with an explicit end tag, as the DOM's own serialisation does, so the string equals
// the browser's markup for the same tree after normalisation (test/render/dom.test.ts).
import type { VNode } from './vtree.ts';

function escapeText(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function serialize(node: VNode): string {
  const attrs = node.attrs.map(([n, v]) => ` ${n}="${escapeAttr(v)}"`).join('');
  const inner = node.text !== null ? escapeText(node.text) : node.children.map(serialize).join('');
  return `<${node.tag}${attrs}>${inner}</${node.tag}>`;
}
