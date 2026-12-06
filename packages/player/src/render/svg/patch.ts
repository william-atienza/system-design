// The DOM output of the renderer: applies a virtual tree to live SVG elements with DOM APIs only
// (createElementNS, setAttribute, textContent). Elements are matched by tag and `data-id`, so an
// element that persists between frames keeps its identity and can be animated. Only what changed
// since the last patch is written, found in script from the last tree each element received.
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

/**
 * What this patcher last wrote into an element: the virtual node, and the element children it
 * placed, in order (#188). The next patch diffs the new node against it in script, so an element
 * whose attributes did not change is neither read nor written, and only what changed reaches the
 * DOM. The patcher owns the elements it builds: a write by anyone else to an attribute that the
 * node also sets is not seen. A child added or removed by anyone else is: the element is then
 * read from the DOM as before.
 */
interface Applied {
  readonly node: VNode;
  readonly children: readonly Element[];
}
const applied = new WeakMap<Element, Applied>();

function syncAttrs(el: Element, node: VNode, last: VNode | undefined): void {
  if (last !== undefined) {
    const was = new Map(last.attrs);
    const wanted = new Set(node.attrs.map(([name]) => name));
    for (const [name] of last.attrs) if (!wanted.has(name)) el.removeAttribute(name);
    for (const [name, value] of node.attrs) {
      if (was.get(name) !== value) el.setAttribute(name, value);
    }
    return;
  }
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
  // A new element is empty: no need to read it.
  applied.set(el, { node: { tag: node.tag, attrs: [], children: [], text: null }, children: [] });
  update(doc, el, node, ids);
  return el;
}

function update(doc: PatchDocument, el: Element, node: VNode, ids: Map<string, Element>): void {
  const prior = applied.get(el);
  // Trust the record only while the element still has the children this patcher placed.
  const last =
    prior !== undefined && el.children.length === prior.children.length ? prior : undefined;
  syncAttrs(el, node, last?.node);
  const id = attr(node, 'data-id');
  if (id !== undefined) ids.set(id, el);
  if (node.text !== null) {
    const stale =
      last !== undefined
        ? last.node.text !== node.text || last.children.length > 0
        : el.textContent !== node.text || el.children.length > 0;
    if (stale) el.textContent = node.text;
    applied.set(el, { node, children: [] });
    return;
  }
  const existing = last !== undefined ? last.children : [...el.children];
  if (existing.length === 0) {
    const text = last !== undefined ? (last.node.text ?? '') : el.textContent;
    if (text !== '') el.textContent = '';
  }
  const pool = new Map<string, Element[]>();
  existing.forEach((child, i) => {
    const before = last?.node.children[i];
    const k = before !== undefined ? keyOf(before) : keyOfElement(child);
    pool.set(k, [...(pool.get(k) ?? []), child]);
  });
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
  // Put the kept children in order, moving only what is out of place. With a record, the order
  // is known without reading the DOM: nothing moves when the kept children are the old ones.
  const unchanged =
    last !== undefined &&
    kept.length === existing.length &&
    kept.every((child, i) => child === existing[i]);
  if (!unchanged) {
    kept.forEach((child, i) => {
      if (el.children[i] !== child) el.insertBefore(child, el.children[i] ?? null);
    });
  }
  applied.set(el, { node, children: kept });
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
