// Prepared and direct staging are the same staging (P0-41 slice 4, #201). A step prepared ahead,
// in units, then committed, draws the same live tree and binds the same keyframes to the same
// elements as a step staged in one go. This is what keeps the captures byte-identical. The same
// holds when the animations' effects are built ahead too, and only played in the commit (#234).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSvgRenderer,
  documentEffects,
  type EffectBuilder,
  type SvgRenderer,
} from '../../src/render/svg/renderer.ts';
import type {
  AnimationHandle,
  MotionAnimationOptions,
  MotionKeyframe,
} from '../../src/anim/driver.ts';
import type { PatchDocument } from '../../src/render/svg/patch.ts';
import type { MotionSpec } from '../../src/render/renderer.ts';
import { FakeDocument, FakeElement } from './fake-dom.ts';
import { cases, frameAt, transitionAt } from './cases.ts';

interface Mount {
  readonly renderer: SvgRenderer;
  readonly host: FakeElement;
}

function mount(effects: EffectBuilder | null = null): Mount {
  const doc = new FakeDocument();
  const host = new FakeElement('http://www.w3.org/1999/xhtml', 'div');
  const renderer = createSvgRenderer({
    document: doc as unknown as PatchDocument,
    host: host as unknown as Element,
    effects,
  });
  return { renderer, host };
}

interface FakeEffect {
  readonly keyframes: readonly MotionKeyframe[];
  readonly options: MotionAnimationOptions;
}

/**
 * An effect builder that does what the Web Animations API does: `play` animates the element with
 * the keyframes and options the effect was built with. It counts what it built and played.
 */
function fakeEffects(): EffectBuilder & { built: number; played: number } {
  const builder = {
    built: 0,
    played: 0,
    build(keyframes: readonly MotionKeyframe[], options: MotionAnimationOptions): FakeEffect {
      builder.built += 1;
      return { keyframes: keyframes.map((k) => ({ ...k })), options: { ...options } };
    },
    play(effect: unknown, el: Element) {
      builder.played += 1;
      const e = effect as FakeEffect;
      const handle = (el as unknown as FakeElement).animate([...e.keyframes], { ...e.options });
      return handle as unknown as AnimationHandle;
    },
  };
  return builder;
}

/** The live tree, then every animation each element was given, by element id, in order. */
function snapshot(m: Mount, specs: readonly MotionSpec[]): string {
  for (const s of specs) s.target.animate([...s.keyframes], { ...s.timing, fill: 'both' });
  const played: string[] = [];
  const walk = (el: FakeElement): void => {
    if (el.played.length > 0)
      played.push(`${el.getAttribute('id') ?? '?'} ${JSON.stringify(el.played)}`);
    el.played.length = 0;
    for (const k of el.kids) walk(k);
  };
  walk(m.host);
  return `${m.host.html}\n${specs.map((s) => String(s.intent)).join(',')}\n${played.join('\n')}`;
}

for (const motion of ['full', 'reduce'] as const) {
  void test(`a prepared step stages exactly as a direct one, every step of every case (${motion} motion)`, () => {
    for (const c of cases(motion)) {
      const direct = mount();
      const ahead = mount();
      direct.renderer.render(frameAt(c.timeline, 0));
      ahead.renderer.render(frameAt(c.timeline, 0));
      for (let i = 0; i < c.timeline.steps.length; i++) {
        const tr = transitionAt(c.timeline, i);
        const prepared = ahead.renderer.prepare?.(tr);
        assert.ok(prepared, 'the SVG renderer prepares');
        // Alternate a fully prepared step and a half-prepared one: the commit finishes the rest.
        const units = i % 2 === 0 ? 2 : 1;
        for (let u = 0; u < units; u++) assert.equal(prepared.advance(), true);
        assert.equal(prepared.done, units === 2);
        const a = snapshot(direct, direct.renderer.stage(tr));
        const b = snapshot(ahead, ahead.renderer.stage(tr, prepared));
        assert.equal(b, a, `${c.name} stage ${String(i)}`);
        direct.renderer.render(frameAt(c.timeline, i + 1));
        ahead.renderer.render(frameAt(c.timeline, i + 1));
        assert.equal(ahead.host.html, direct.host.html, `${c.name} frame ${String(i + 1)}`);
      }
    }
  });
}

void test('a preparation made before a scale or label change is not used', () => {
  const b1 = cases().find((c) => c.name === 'b1');
  assert.ok(b1);
  const direct = mount();
  const ahead = mount();
  for (const m of [direct, ahead]) m.renderer.render(frameAt(b1.timeline, 0));
  const tr = transitionAt(b1.timeline, 0);
  const prepared = ahead.renderer.prepare?.(tr);
  assert.ok(prepared);
  while (prepared.advance());
  for (const m of [direct, ahead]) {
    m.renderer.setScale(0.8);
    m.renderer.setLabel('Scene: another');
  }
  assert.equal(
    snapshot(ahead, ahead.renderer.stage(tr, prepared)),
    snapshot(direct, direct.renderer.stage(tr)),
  );
});

void test('a preparation has two units and then nothing to do', () => {
  const [c] = cases();
  assert.ok(c);
  const prepared = mount().renderer.prepare?.(transitionAt(c.timeline, 0));
  assert.ok(prepared);
  assert.equal(prepared.done, false);
  assert.equal(prepared.advance(), true);
  assert.equal(prepared.done, false);
  assert.equal(prepared.advance(), true);
  assert.equal(prepared.done, true);
  assert.equal(prepared.advance(), false);
});

for (const motion of ['full', 'reduce'] as const) {
  void test(`effects built ahead play exactly what el.animate plays, every step of every case (${motion} motion)`, () => {
    for (const c of cases(motion)) {
      const direct = mount();
      const effects = fakeEffects();
      const ahead = mount(effects);
      direct.renderer.render(frameAt(c.timeline, 0));
      ahead.renderer.render(frameAt(c.timeline, 0));
      for (let i = 0; i < c.timeline.steps.length; i++) {
        const tr = transitionAt(c.timeline, i);
        const prepared = ahead.renderer.prepare?.(tr);
        assert.ok(prepared);
        // Odd steps stop before the effects' unit: the commit then uses el.animate.
        const units = i % 2 === 0 ? 3 : 2;
        for (let u = 0; u < units; u++) assert.equal(prepared.advance(), true);
        assert.equal(prepared.done, units === 3);
        const before = effects.played;
        const specs = ahead.renderer.stage(tr, prepared);
        const b = snapshot(ahead, specs);
        assert.equal(
          b,
          snapshot(direct, direct.renderer.stage(tr)),
          `${c.name} stage ${String(i)}`,
        );
        assert.equal(effects.played - before, units === 3 ? specs.length : 0);
        direct.renderer.render(frameAt(c.timeline, i + 1));
        ahead.renderer.render(frameAt(c.timeline, i + 1));
      }
      assert.ok(effects.played > 0, `${c.name}: some step played a prepared effect`);
    }
  });
}

void test('with an effect builder a preparation has three units; on demand nothing is built', () => {
  const b1 = cases().find((c) => c.name === 'b1');
  assert.ok(b1);
  // The first step that moves something.
  const probe = mount();
  const at = b1.timeline.steps.findIndex((_, i) => {
    probe.renderer.render(frameAt(b1.timeline, i));
    return probe.renderer.stage(transitionAt(b1.timeline, i)).length > 0;
  });
  assert.ok(at >= 0 && at + 1 < b1.timeline.steps.length);
  const effects = fakeEffects();
  const m = mount(effects);
  m.renderer.render(frameAt(b1.timeline, at));
  const tr = transitionAt(b1.timeline, at);
  const prepared = m.renderer.prepare?.(tr);
  assert.ok(prepared);
  for (let u = 0; u < 3; u++) {
    assert.equal(prepared.done, false);
    assert.equal(prepared.advance(), true);
  }
  assert.equal(prepared.done, true);
  assert.equal(prepared.advance(), false);
  const specs = m.renderer.stage(tr, prepared);
  assert.ok(specs.length > 0);
  assert.equal(effects.built, specs.length, 'one effect per animation drawn');
  // A target plays its effect once; asked again, it falls back to el.animate.
  const first = specs[0];
  assert.ok(first);
  first.target.animate([...first.keyframes], { ...first.timing, fill: 'both' });
  first.target.animate([...first.keyframes], { ...first.timing, fill: 'both' });
  assert.equal(effects.played, 1);
  // Staged on demand (no preparation), the builder is not used.
  const built = effects.built;
  m.renderer.render(frameAt(b1.timeline, at + 1));
  m.renderer.stage(transitionAt(b1.timeline, at + 1));
  assert.equal(effects.built, built);
});

void test('documentEffects needs the Web Animations API: none in Node', () => {
  assert.equal(documentEffects(new FakeDocument() as unknown as PatchDocument), null);
});
