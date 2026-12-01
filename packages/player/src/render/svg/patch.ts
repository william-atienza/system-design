// The DOM output of the renderer: applies a virtual tree to live SVG elements with DOM APIs only
// (createElementNS, setAttribute, textContent). Elements are matched by tag and `data-id`, so an
// element that persists between frames keeps its identity and can be animated.
import { SVG_NS, attr, type VNode } from './vtree.ts';

/** The DOM surface the patcher uses. A browser Document satisfies it. */
export interface PatchDocument {
  createElementNS(ns: string, tag: string): Element;
}

function keyOf(node: VNode): string {
  return `${node.tag}#${attr(node, 'data-id') ?? ''}`;
}

function keyOfElement(el: Element): string {
  return `${el.localName}#${el.getAttribute('data-id') ?? ''}`;
}

function syncAttrs(el: Element, node: VNode): void {
  const wanted = new Map(node.attrs);
  for (const name of el.getAttributeNames()) {
    if (!wanted.has(name)) el.removeAttribute(name);
  }
  for (const [name, value] of node.attrs) {
    if (el.getAttribute(name) !== value) el.setAttribute(name, value);
  }
}

function create(doc: PatchDocument, node: VNode, ids: Map<string, Element>): Element {
  const el = doc.createElementNS(SVG_NS, node.tag);
  update(doc, el, node, ids);
  return el;
}

function update(doc: PatchDocument, el: Element, node: VNode, ids: Map<string, Element>): void {
  syncAttrs(el, node);
  const id = attr(node, 'data-id');
  if (id !== undefined) ids.set(id, el);
  if (node.text !== null) {
    if (el.textContent !== node.text || el.children.length > 0) el.textContent = node.text;
    return;
  }
  const existing = [...el.children];
  if (existing.length === 0 && el.textContent !== '') el.textContent = '';
  const pool = new Map<string, Element[]>();
  for (const child of existing) {
    const k = keyOfElement(child);
    pool.set(k, [...(pool.get(k) ?? []), child]);
  }
  const kept: Element[] = [];
  for (const childNode of node.children) {
    const list = pool.get(keyOf(childNode));
    const reuse = list?.shift();
    if (reuse) {
      update(doc, reuse, childNode, ids);
      kept.push(reuse);
    } else {
      kept.push(create(doc, childNode, ids));
    }
  }
  for (const list of pool.values()) for (const stale of list) stale.remove();
  // Put the kept children in order, moving only what is out of place.
  kept.forEach((child, i) => {
    if (el.children[i] !== child) el.insertBefore(child, el.children[i] ?? null);
  });
}

/**
 * Make `root` match `node` (the two must have the same tag). Returns every element that carries
 * a `data-id`, by id, for the animation driver.
 */
export function patch(doc: PatchDocument, root: Element, node: VNode): Map<string, Element> {
  const ids = new Map<string, Element>();
  update(doc, root, node, ids);
  return ids;
}

/** Create a fresh element tree for `node`. */
export function build(
  doc: PatchDocument,
  node: VNode,
): { root: Element; ids: Map<string, Element> } {
  const ids = new Map<string, Element>();
  return { root: create(doc, node, ids), ids };
}
