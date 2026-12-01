// <sd-player> against a minimal fake custom-element host: it registers once, forwards the API
// to the core and re-dispatches player events as `sd-*` CustomEvents on itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ELEMENT_NAME, defineSdPlayer, type SdPlayerElement } from '../src/element.ts';
import { example, lesson } from './helpers.ts';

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
