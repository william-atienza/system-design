// How the player makes its own elements outside the scene, and its small drawn icon (P0-95).
// Attributes are set in the order given, text goes in with `textContent`, and nothing here is an
// HTML sink.
export type Attributes = Readonly<Record<string, string>>;

/** What an element holds: a text, or elements and text nodes. A null is left out. */
export type Content = string | readonly (Node | null | undefined)[];

function fill<T extends Element>(el: T, attributes: Attributes, content: Content): T {
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
  if (typeof content === 'string') el.textContent = content;
  else for (const child of content) if (child) el.appendChild(child);
  return el;
}

/** An HTML element. A text in place of the attributes is its class. */
export function make<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  attributes: Attributes | string = {},
  content: Content = [],
): HTMLElementTagNameMap[K] {
  return fill(
    doc.createElement(tag),
    typeof attributes === 'string' ? { class: attributes } : attributes,
    content,
  );
}

/** An SVG element. */
export function makeSvg(
  doc: Document,
  tag: string,
  attributes: Attributes,
  content: Content = [],
): Element {
  return fill(doc.createElementNS('http://www.w3.org/2000/svg', tag), attributes, content);
}

/** A native `<button>`. */
export function makeButton(
  doc: Document,
  attributes: Attributes,
  content: Content,
  cls = 'ls-button',
): HTMLButtonElement {
  return make(doc, 'button', { type: 'button', class: cls, ...attributes }, content);
}

/** Set an attribute without a value, or take it away. */
export function flag(el: Element, name: string, on: boolean): void {
  if (on) el.setAttribute(name, '');
  else el.removeAttribute(name);
}

/**
 * A small drawn icon for the player's own controls and the invariant bar: one path on a 24 px
 * grid, stroke only, in the current colour. It is decoration, so it is hidden from assistive
 * technology; the words beside it carry the meaning (PAL-2). It does not use the scene's sprite,
 * so a control never depends on it.
 */
export function iconNode(doc: Document, name: string, path: string, size = 18): Element {
  return makeSvg(
    doc,
    'svg',
    {
      class: `ls-mark ls-mark-${name}`,
      viewBox: '0 0 24 24',
      width: String(size),
      height: String(size),
      'aria-hidden': 'true',
      focusable: 'false',
    },
    [makeSvg(doc, 'path', { d: path })],
  );
}
