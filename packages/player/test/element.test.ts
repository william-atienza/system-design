// <sd-player> against a minimal fake custom-element host: it registers once, forwards the API
// to the core and re-dispatches player events as `sd-*` CustomEvents on itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ELEMENT_NAME, defineSdPlayer, type SdPlayerElement } from '../src/element.ts';
import { example, lesson, twoViolations } from './helpers.ts';
import { UiDocument, UiElement } from './ui-fake.ts';
import { FakeDocument, FakeElement } from './render/fake-dom.ts';
import { SVG_NS } from '../src/render/svg/vtree.ts';

class FakeHTMLElement {
  readonly attrs = new Map<string, string>();
  readonly events: Event[] = [];
  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null;
  }
  dispatchEvent(event: Event): boolean {
    this.events.push(event);
    return true;
  }
}

class FakeRegistry {
  readonly defined = new Map<string, CustomElementConstructor>();
  get(name: string): CustomElementConstructor | undefined {
    return this.defined.get(name);
  }
  define(name: string, ctor: CustomElementConstructor): void {
    if (this.defined.has(name)) throw new Error('already defined');
    this.defined.set(name, ctor);
  }
}

void test('<sd-player> registers, plays and dispatches events on itself', async () => {
  const host = globalThis as { HTMLElement?: unknown };
  host.HTMLElement = FakeHTMLElement;
  try {
    const registry = new FakeRegistry();
    const reg = registry as unknown as CustomElementRegistry;
    assert.equal(defineSdPlayer(reg), true);
    assert.equal(defineSdPlayer(reg), true, 'a second call is a no-op');
    const Ctor = registry.get(ELEMENT_NAME);
    assert.ok(Ctor);
    const el = new Ctor() as SdPlayerElement & { readonly events: Event[] };
    el.load({ trace: example('idempotent-retry.json'), lesson: lesson('b1-lesson.json') });
    await el.step();
    el.speed = 2;
    assert.equal(el.speed, 2);
    assert.equal(el.player.motion, 'full');
    assert.deepEqual(
      el.events.map((e) => e.type),
      ['sd-load', 'sd-play', 'sd-step-start', 'sd-step-complete', 'sd-pause', 'sd-speed'],
    );
    const complete = el.events[3] as CustomEvent<{ index: number }>;
    assert.equal(complete.detail.index, 0);
    assert.equal(complete.bubbles, true);
  } finally {
    delete host.HTMLElement;
  }
});

void test('the motion attribute selects reduced motion', () => {
  const host = globalThis as { HTMLElement?: unknown };
  host.HTMLElement = class extends FakeHTMLElement {
    constructor() {
      super();
      this.attrs.set('motion', 'reduce');
    }
  };
  try {
    const registry = new FakeRegistry();
    defineSdPlayer(registry as unknown as CustomElementRegistry);
    const Ctor = registry.get(ELEMENT_NAME);
    assert.ok(Ctor);
    const el = new Ctor() as SdPlayerElement;
    assert.equal(el.player.motion, 'reduce');
  } finally {
    delete host.HTMLElement;
  }
});

void test('<sd-player> sets the scene scale from its own width with a ResizeObserver (ID-5)', () => {
  const g = globalThis as { HTMLElement?: unknown; ResizeObserver?: unknown };
  const observers: {
    callback: (entries: { contentRect: { width: number } }[]) => void;
    observed: unknown[];
    disconnected: boolean;
  }[] = [];
  g.ResizeObserver = class {
    readonly record: (typeof observers)[number];
    constructor(callback: (typeof observers)[number]['callback']) {
      this.record = { callback, observed: [], disconnected: false };
      observers.push(this.record);
    }
    observe(target: unknown) {
      this.record.observed.push(target);
    }
    disconnect() {
      this.record.disconnected = true;
    }
  };
  g.HTMLElement = class extends FakeElement {
    readonly ownerDocument = new FakeDocument();
    constructor() {
      super(SVG_NS, ELEMENT_NAME);
    }
    dispatchEvent(): boolean {
      return true;
    }
  };
  try {
    const registry = new FakeRegistry();
    defineSdPlayer(registry as unknown as CustomElementRegistry);
    const Ctor = registry.get(ELEMENT_NAME);
    assert.ok(Ctor);
    const el = new Ctor() as unknown as SdPlayerElement & {
      readonly children: readonly FakeElement[];
      connectedCallback(): void;
      disconnectedCallback(): void;
    };
    el.setAttribute('controls', 'off');
    el.setAttribute('card', 'off');
    el.setAttribute('timeline', 'off');
    el.setAttribute('a11y', 'off');
    el.setAttribute('invariants', 'off');
    el.connectedCallback();
    el.load({ trace: example('toy-request-response.json'), lesson: lesson('toy-lesson.json') });
    const [observer] = observers;
    assert.ok(observer);
    assert.deepEqual(observer.observed, [el], 'only the element itself is observed');
    const wrapper = el.children[0];
    assert.equal(wrapper?.getAttribute('class'), 'ls-scene-scroll');
    assert.equal(wrapper.getAttribute('role'), 'group', 'the scene wrapper is a group');
    assert.equal(wrapper.getAttribute('aria-label'), 'Scene area', 'named "Scene area"');
    const svg = () => wrapper.children[0]?.html ?? '';
    assert.doesNotMatch(svg(), / scale\(/, 'scale 1 draws sprites unscaled');
    observer.callback([{ contentRect: { width: 900 } }]);
    // 900 / 1200 = 0.75: sprites are drawn at 1 / 0.75.
    assert.match(svg(), / scale\(1\.333\)/);
    observer.callback([{ contentRect: { width: 400 } }]);
    assert.match(svg(), / scale\(1\.389\)/, 'clamped to 0.72');
    el.disconnectedCallback();
    assert.equal(observer.disconnected, true);
    // A DOM move reconnects the element: it observes itself again and the scale still follows.
    el.connectedCallback();
    const again = observers[1];
    assert.ok(again, 'a new observer after the move');
    assert.deepEqual(again.observed, [el]);
    assert.equal(el.children.length, 1, 'the same single scene, not a second renderer');
    again.callback([{ contentRect: { width: 1200 } }]);
    assert.doesNotMatch(svg(), / scale\(/, 'back to scale 1');
    again.callback([{ contentRect: { width: 900 } }]);
    assert.match(svg(), / scale\(1\.333\)/);
  } finally {
    delete g.HTMLElement;
    delete g.ResizeObserver;
  }
});

void test('<sd-player> sends a flag back to the bar button of the invariant its event names', () => {
  const g = globalThis as { HTMLElement?: unknown };
  const doc = new UiDocument();
  g.HTMLElement = class extends UiElement {
    constructor() {
      super(doc, ELEMENT_NAME);
    }
    dispatchEvent(): boolean {
      return true;
    }
  };
  try {
    const registry = new FakeRegistry();
    defineSdPlayer(registry as unknown as CustomElementRegistry);
    const Ctor = registry.get(ELEMENT_NAME);
    assert.ok(Ctor);
    const el = new Ctor() as unknown as SdPlayerElement & UiElement & { connectedCallback(): void };
    for (const off of ['controls', 'card', 'a11y']) el.setAttribute(off, 'off');
    el.connectedCallback();
    el.load({ trace: twoViolations(), lesson: lesson('b1-lesson.json') });
    el.player.seek(el.player.stepCount);
    const focused = (): UiElement | null => doc.activeElement;
    for (const [seq, id] of [
      ['8', 'debits-equal-credits'],
      ['7', 'charged-once'],
    ] as const) {
      doc.activeElement = null;
      // The flag's own mark takes the click; the element maps its seq to the invariant itself.
      const flag = el.find((e) => e.getAttribute('data-id') === `flag:${seq}`);
      assert.ok(flag, `flag ${seq} is drawn`);
      flag.fire('click');
      assert.equal(focused()?.tagName, 'BUTTON');
      assert.equal(focused()?.getAttribute('data-id'), id);
      assert.equal(focused()?.getAttribute('data-seq'), seq);
    }
  } finally {
    delete g.HTMLElement;
  }
});
