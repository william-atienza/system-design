// The DOM output of the renderer: applies a virtual tree to live SVG elements with DOM APIs only
// (createElementNS, setAttribute, textContent). Elements are matched by tag and `data-id`, so an
// element that persists between frames keeps its identity and can be animated. Only what changed
// since the last patch is written, found in script from the last tree each element received.
//
// The diff allocates as little as it can (#234): it runs in the commit frame, and its garbage was
// the largest share of the player's, which brings the collector into the frames of a long run.
// Attribute lists are short, so they are compared by scanning, not through maps; children whose
// keys are where they were are matched in place; and an element's record is updated, not
// replaced.
import { SVG_NS, attr, type VNode } from './vtree.ts';

/** The DOM surface the patcher uses. A browser Document satisfies it. */
export interface PatchDocument {
  createElementNS(ns: string, tag: string): Element;
}

function keyOf(node: VNode): string {
  return `${node.tag}#${attr(node, 'data-id') ?? ''}`;
}

/** Whether every node of `now` has the key (tag and `data-id`) of the node of `was` at its index. */
function sameKeys(was: readonly VNode[], now: readonly VNode[]): boolean {
  if (was.length !== now.length) return false;
  for (let i = 0; i < now.length; i++) {
    const a = was[i];
    const b = now[i];
    if (a === undefined || b === undefined || a.tag !== b.tag) return false;
    if (attr(a, 'data-id') !== attr(b, 'data-id')) return false;
  }
  return true;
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
  node: VNode;
  children: readonly Element[];
}
const applied = new WeakMap<Element, Applied>();
const NO_CHILDREN: readonly Element[] = Object.freeze([]);

/** Record what was written into `el`: in its record, if it has one. */
function record(
  el: Element,
  prior: Applied | undefined,
  node: VNode,
  children: readonly Element[],
) {
  if (prior === undefined) {
    applied.set(el, { node, children });
    return;
  }
  prior.node = node;
  prior.children = children;
}

function syncAttrs(el: Element, node: VNode, last: VNode | undefined): void {
  if (last !== undefined) {
    const was = last.attrs;
    const now = node.attrs;
    if (was === now) return;
    for (let i = 0; i < was.length; i++) {
      const name = was[i]?.[0];
      if (name !== undefined && attr(node, name) === undefined) el.removeAttribute(name);
    }
    for (let i = 0; i < now.length; i++) {
      const entry = now[i];
      if (entry !== undefined && attr(last, entry[0]) !== entry[1])
        el.setAttribute(entry[0], entry[1]);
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

/** Give `el` other attributes between two patches. The next patch reads what it has from the DOM. */
export function dress(el: Element, attrs: VNode['attrs']): void {
  applied.delete(el);
  for (const [name, value] of attrs) el.setAttribute(name, value);
}

/** Elements built before their commit (`buildAhead`), by the virtual node they were built from. */
const ahead = new WeakMap<VNode, { root: Element; ids: Map<string, Element> }>();

/**
 * Build the parts of `node` that are not drawn yet, off the page, so that the commit only puts
 * them in place. A part is a subtree whose `data-id` is not in `drawn`, or an old value (`old:`),
 * which leaves the scene before its step ends. An element is used once, and only by a patch to the
 * same virtual node.
 */
export function buildAhead(
  doc: PatchDocument,
  node: VNode,
  drawn: ReadonlyMap<string, Element>,
): void {
  for (const child of node.children) {
    const id = attr(child, 'data-id');
    if (id !== undefined && (!drawn.has(id) || id.startsWith('old:')))
      ahead.set(child, build(doc, child));
    else buildAhead(doc, child, drawn);
  }
}

function create(doc: PatchDocument, node: VNode, ids: Map<string, Element>): Element {
  const ready = ahead.get(node);
  if (ready !== undefined) {
    ahead.delete(node);
    for (const [id, made] of ready.ids) ids.set(id, made);
    return ready.root;
  }
  const el = doc.createElementNS(SVG_NS, node.tag);
  // A new element is empty: no need to read it.
  applied.set(el, {
    node: { tag: node.tag, attrs: [], children: [], text: null },
    children: NO_CHILDREN,
  });
  update(doc, el, node, ids);
  return el;
}

/** Give `ids` the elements of a node that is drawn as it is. */
function collect(el: Element, node: VNode, ids: Map<string, Element>): void {
  const id = attr(node, 'data-id');
  if (id !== undefined) ids.set(id, el);
  const children = applied.get(el)?.children ?? NO_CHILDREN;
  for (let i = 0; i < children.length; i++)
    collect(children[i] as Element, node.children[i] as VNode, ids);
}

function update(doc: PatchDocument, el: Element, node: VNode, ids: Map<string, Element>): void {
  const prior = applied.get(el);
  // Trust the record only while the element still has the children this patcher placed.
  const last =
    prior !== undefined && el.children.length === prior.children.length ? prior : undefined;
  // The same node as in the last patch (reuse.ts): everything in it is drawn already.
  if (last?.node === node) {
    collect(el, node, ids);
    return;
  }
  syncAttrs(el, node, last?.node);
  const id = attr(node, 'data-id');
  if (id !== undefined) ids.set(id, el);
  if (node.text !== null) {
    const stale =
      last !== undefined
        ? last.node.text !== node.text || last.children.length > 0
        : el.textContent !== node.text || el.children.length > 0;
    if (stale) el.textContent = node.text;
    record(el, prior, node, NO_CHILDREN);
    return;
  }
  const existing = last !== undefined ? last.children : [...el.children];
  if (existing.length === 0) {
    const text = last !== undefined ? (last.node.text ?? '') : el.textContent;
    if (text !== '') el.textContent = '';
  }
  // The usual case: every child is where it was. Match them in place, with no pool, nothing to
  // remove and nothing to move; the general match below would give the same elements.
  if (last !== undefined && sameKeys(last.node.children, node.children)) {
    for (let i = 0; i < node.children.length; i++) {
      const child = existing[i];
      const childNode = node.children[i];
      if (child !== undefined && childNode !== undefined) update(doc, child, childNode, ids);
    }
    record(el, prior, node, existing);
    return;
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
  record(el, prior, node, kept);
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
