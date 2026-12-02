// A minimal DOM for tests in Node: only the calls the patcher and the driver make, plus
// `html`, the outerHTML a browser writes for an SVG element in an HTML document, by the HTML fragment
// serialisation algorithm. The patcher sees nothing else, so passing here means the
// patcher uses no DOM API beyond this surface.
import type { MotionKeyframe } from '../../src/anim/driver.ts';

export interface Played {
  readonly keyframes: readonly MotionKeyframe[];
  readonly options: KeyframeAnimationOptions;
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/\u00a0/g, '&nbsp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/\u00a0/g, '&nbsp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export class FakeElement {
  readonly namespaceURI: string;
  readonly localName: string;
  readonly attrs = new Map<string, string>();
  readonly kids: FakeElement[] = [];
  readonly played: Played[] = [];
  parent: FakeElement | null = null;
  text = '';
  /** DOM calls that changed this element, for counting work. */
  mutations = 0;

  constructor(ns: string, tag: string) {
    this.namespaceURI = ns;
    this.localName = tag;
  }

  get children(): FakeElement[] {
    return this.kids;
  }
  get textContent(): string {
    return this.kids.length > 0 ? this.kids.map((k) => k.textContent).join('') : this.text;
  }
  set textContent(value: string) {
    for (const k of this.kids) k.parent = null;
    this.kids.length = 0;
    this.text = value;
    this.mutations++;
  }
  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null;
  }
  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
    this.mutations++;
  }
  removeAttribute(name: string): void {
    this.attrs.delete(name);
    this.mutations++;
  }
  getAttributeNames(): string[] {
    return [...this.attrs.keys()];
  }
  appendChild(child: FakeElement): FakeElement {
    return this.insertBefore(child, null);
  }
  prepend(child: FakeElement): void {
    this.insertBefore(child, this.kids[0] ?? null);
  }
  insertBefore(child: FakeElement, ref: FakeElement | null): FakeElement {
    child.remove();
    this.text = '';
    const at = ref === null ? this.kids.length : this.kids.indexOf(ref);
    if (at < 0) throw new Error('NotFoundError');
    this.kids.splice(at, 0, child);
    child.parent = this;
    this.mutations++;
    return child;
  }
  remove(): void {
    const p = this.parent;
    if (!p) return;
    const at = p.kids.indexOf(this);
    if (at >= 0) p.kids.splice(at, 1);
    this.parent = null;
    p.mutations++;
  }
  animate(
    keyframes: MotionKeyframe[],
    options: KeyframeAnimationOptions,
  ): {
    finished: Promise<unknown>;
    playbackRate: number;
    play(): void;
    pause(): void;
    cancel(): void;
  } {
    this.played.push({ keyframes, options });
    return {
      finished: Promise.resolve(),
      playbackRate: 1,
      play: () => undefined,
      pause: () => undefined,
      cancel: () => undefined,
    };
  }
  get html(): string {
    const attrs = [...this.attrs].map(([n, v]) => ` ${n}="${escapeAttr(v)}"`).join('');
    const inner =
      this.kids.length > 0 ? this.kids.map((k) => k.html).join('') : escapeText(this.text);
    return `<${this.localName}${attrs}>${inner}</${this.localName}>`;
  }
}

export class FakeDocument {
  created = 0;
  createElement(tag: string): FakeElement {
    this.created++;
    return new FakeElement('http://www.w3.org/1999/xhtml', tag);
  }
  createElementNS(ns: string, tag: string): FakeElement {
    this.created++;
    return new FakeElement(ns, tag);
  }
}

/**
 * Normalise markup for comparison: entity spellings that mean the same character are unified,
 * and each start tag's attributes are sorted (a patched element keeps an old attribute in its old
 * place, which changes the order but not the element).
 */
export function normalise(markup: string): string {
  return markup
    .replace(/&nbsp;/g, '\u00a0')
    .replace(
      /<([a-zA-Z][\w-]*)((?:\s+[^\s=>]+="[^"]*")*)\s*>/g,
      (_, tag: string, attrs: string) => {
        const list = [...attrs.matchAll(/\s+([^\s=>]+)="([^"]*)"/g)].map(
          (m) => `${m[1] ?? ''}="${m[2] ?? ''}"`,
        );
        list.sort();
        return `<${tag}${list.map((a) => ` ${a}`).join('')}>`;
      },
    );
}
