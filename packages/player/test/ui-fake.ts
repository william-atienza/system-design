// A small interactive DOM for the transport, card, timeline and accessibility tests in Node:
// elements with attributes, children, events that bubble, focus and a `value`. It implements
// only what those components call. A host built here records every listener, so a test can
// prove nothing was bound anywhere else.
export interface FakeEvent {
  type: string;
  key?: string;
  clientX?: number;
  target: UiElement | null;
  /** focusout and blur: where focus goes; null when the window itself loses focus. */
  relatedTarget?: UiElement | null;
  ctrlKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  defaultPrevented: boolean;
  preventDefault(): void;
  stopPropagation(): void;
}

type Listener = (event: FakeEvent) => void;

export class UiDocument {
  activeElement: UiElement | null = null;
  readonly bound: { readonly target: string; readonly type: string }[] = [];
  createElement(tag: string): UiElement {
    return new UiElement(this, tag);
  }
  createElementNS(_ns: string, tag: string): UiElement {
    return new UiElement(this, tag);
  }
  createTextNode(text: string): UiElement {
    const node = new UiElement(this, '#text');
    node.textContent = text;
    return node;
  }
}

export class UiElement {
  readonly tagName: string;
  readonly ownerDocument: UiDocument;
  readonly attrs = new Map<string, string>();
  readonly children: UiElement[] = [];
  parentElement: UiElement | null = null;
  value = '';
  #text = '';
  readonly #listeners = new Map<string, Set<Listener>>();
  open = false;

  constructor(doc: UiDocument, tag: string) {
    this.ownerDocument = doc;
    this.tagName = tag.toUpperCase();
  }
  get textContent(): string {
    return this.children.length > 0 ? this.children.map((c) => c.textContent).join('') : this.#text;
  }
  set textContent(v: string) {
    for (const c of this.children) c.parentElement = null;
    this.children.length = 0;
    this.#text = v;
  }
  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null;
  }
  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
  }
  removeAttribute(name: string): void {
    this.attrs.delete(name);
  }
  appendChild(child: UiElement): UiElement {
    return this.insertBefore(child, null);
  }
  insertBefore(child: UiElement, ref: UiElement | null): UiElement {
    child.remove();
    this.#text = '';
    const at = ref === null ? this.children.length : this.children.indexOf(ref);
    this.children.splice(at < 0 ? this.children.length : at, 0, child);
    child.parentElement = this;
    return child;
  }
  get localName(): string {
    return this.tagName.toLowerCase();
  }
  getAttributeNames(): string[] {
    return [...this.attrs.keys()];
  }
  hasAttribute(name: string): boolean {
    return this.attrs.has(name);
  }
  /** Tests set this to give the element a size on screen. */
  rect = { left: 0, top: 0, width: 0, height: 0 };
  getBoundingClientRect(): { left: number; top: number; width: number; height: number } {
    return this.rect;
  }
  remove(): void {
    const p = this.parentElement;
    if (!p) return;
    p.children.splice(p.children.indexOf(this), 1);
    this.parentElement = null;
  }
  addEventListener(type: string, listener: Listener, capture?: boolean): void {
    this.ownerDocument.bound.push({ target: this.tagName, type });
    const key = capture === true ? `capture:${type}` : type;
    const set = this.#listeners.get(key) ?? new Set();
    set.add(listener);
    this.#listeners.set(key, set);
  }
  removeEventListener(type: string, listener: Listener, capture?: boolean): void {
    this.#listeners.get(capture === true ? `capture:${type}` : type)?.delete(listener);
  }
  /** The first descendant that matches `[name="value"]` (the only selector the tests need). */
  querySelector(selector: string): UiElement | null {
    const m = /^\[([\w-]+)([\^]?)="([^"]*)"\]$/.exec(selector);
    if (!m) throw new Error(`unsupported selector ${selector}`);
    const want = m[3] ?? '';
    return this.find((e) => {
      if (e === this) return false;
      const v = e.getAttribute(m[1] ?? '');
      return m[2] === '^' ? v !== null && v.startsWith(want) : v === want;
    });
  }
  prepend(child: UiElement): void {
    this.insertBefore(child, this.children[0] ?? null);
  }
  contains(other: UiElement | null): boolean {
    for (let n = other; n; n = n.parentElement) if (n === this) return true;
    return false;
  }
  listenerCount(type: string): number {
    return this.#listeners.get(type)?.size ?? 0;
  }
  focus(): void {
    this.ownerDocument.activeElement = this;
  }
  click(): void {
    this.fire('click');
  }
  showModal(): void {
    this.open = true;
  }
  close(): void {
    this.open = false;
    this.#dispatchHere(this.#make('close', this));
  }
  #make(type: string, target: UiElement, init: Partial<FakeEvent> = {}): FakeEvent {
    const event: FakeEvent = {
      type,
      target,
      defaultPrevented: false,
      preventDefault() {
        event.defaultPrevented = true;
      },
      stopPropagation() {
        (event as { stopped?: boolean }).stopped = true;
      },
      ...init,
    };
    return event;
  }
  #dispatchCapture(event: FakeEvent): void {
    for (const l of [...(this.#listeners.get(`capture:${event.type}`) ?? [])]) l(event);
  }
  #dispatchHere(event: FakeEvent): void {
    for (const l of [...(this.#listeners.get(event.type) ?? [])]) l(event);
  }
  /** Dispatch an event on this element: it bubbles up the parents until stopped. */
  fire(type: string, init: Partial<FakeEvent> = {}): FakeEvent {
    const event = this.#make(type, this, init);
    // Capture runs from the outermost ancestor down to the target's parent; then the target and
    // its ancestors in bubbling order.
    const path: UiElement[] = [];
    for (let n = this.parentElement; n; n = n.parentElement) path.unshift(n);
    for (const n of path) n.#dispatchCapture(event);
    this.bubble(event);
    return event;
  }
  bubble(event: FakeEvent): void {
    this.#dispatchHere(event);
    if ((event as { stopped?: boolean }).stopped === true) return;
    this.parentElement?.bubble(event);
  }
  find(pred: (e: UiElement) => boolean): UiElement | null {
    if (pred(this)) return this;
    for (const c of this.children) {
      const f = c.find(pred);
      if (f) return f;
    }
    return null;
  }
  control(name: string): UiElement {
    const el = this.find((e) => e.getAttribute('data-control') === name);
    if (!el) throw new Error(`no control ${name}`);
    return el;
  }
}

export const html = (v: UiElement): HTMLElement => v as unknown as HTMLElement;
export const htmlDoc = (v: UiDocument): Document => v as unknown as Document;
/** The fake behind a real-typed element the component returned. */
export const ui = (v: unknown): UiElement => v as UiElement;
