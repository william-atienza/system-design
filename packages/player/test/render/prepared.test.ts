// Prepared and direct staging are the same staging (P0-41 slice 4, #201). A step prepared ahead,
// in units, then committed, draws the same live tree and binds the same keyframes to the same
// elements as a step staged in one go. This is what keeps the captures byte-identical. The same
// holds when the animations' effects are built ahead too, and only played in the commit (#234),
// and when the elements a step adds are built ahead and only put in place in the commit.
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
import { FakeDocument, FakeElement, normalise } from './fake-dom.ts';
import { cases, frameAt, transitionAt } from './cases.ts';
import { createWaapiDriver } from '../../src/anim/waapi-driver.ts';
import { createReducedDriver, REDUCED_MAX_MS } from '../../src/a11y/reduced-driver.ts';
import type { AnimationDriver } from '../../src/anim/driver.ts';
import { FakeTimeline } from '../helpers.ts';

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
        // Alternate a fully prepared step and a part-prepared one: the commit finishes the rest.
        const units = i % 2 === 0 ? 3 : 1 + (i % 4 === 1 ? 1 : 0);
        for (let u = 0; u < units; u++) assert.equal(prepared.advance(), true);
        assert.equal(prepared.done, units === 3);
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

void test('without an effect builder a preparation has three units and then nothing to do', () => {
  const [c] = cases();
  assert.ok(c);
  const prepared = mount().renderer.prepare?.(transitionAt(c.timeline, 0));
  assert.ok(prepared);
  for (let u = 0; u < 3; u++) {
    assert.equal(prepared.done, false);
    assert.equal(prepared.advance(), true);
  }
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
        const units = i % 2 === 0 ? 4 : 2;
        for (let u = 0; u < units; u++) assert.equal(prepared.advance(), true);
        assert.equal(prepared.done, units === 4);
        const before = effects.played;
        const specs = ahead.renderer.stage(tr, prepared);
        const b = snapshot(ahead, specs);
        assert.equal(
          b,
          snapshot(direct, direct.renderer.stage(tr)),
          `${c.name} stage ${String(i)}`,
        );
        assert.equal(effects.played - before, units === 4 ? specs.length : 0);
        direct.renderer.render(frameAt(c.timeline, i + 1));
        ahead.renderer.render(frameAt(c.timeline, i + 1));
      }
      assert.ok(effects.played > 0, `${c.name}: some step played a prepared effect`);
    }
  });
}

void test('with an effect builder a preparation has four units; on demand nothing is built', () => {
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
  for (let u = 0; u < 4; u++) {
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

void test('the elements a step adds are built before the commit, which creates only the rest', () => {
  let ahead = 0;
  let commit = 0;
  let direct = 0;
  for (const c of cases()) {
    const doc = new FakeDocument();
    let made = 0;
    const counted = {
      createElementNS: (ns: string, tag: string) => {
        made += 1;
        return doc.createElementNS(ns, tag);
      },
    };
    const count = (run: () => void): number => {
      const from = made;
      run();
      return made - from;
    };
    const renderers = [0, 1].map(() =>
      createSvgRenderer({
        document: counted as unknown as PatchDocument,
        host: new FakeElement('http://www.w3.org/1999/xhtml', 'div') as unknown as Element,
        effects: null,
      }),
    );
    const [a, b] = renderers;
    assert.ok(a && b);
    for (const r of renderers) r.render(frameAt(c.timeline, 0));
    for (let i = 0; i < c.timeline.steps.length; i++) {
      const tr = transitionAt(c.timeline, i);
      const prepared = a.prepare?.(tr);
      assert.ok(prepared);
      ahead += count(() => {
        while (prepared.advance());
      });
      commit += count(() => a.stage(tr, prepared));
      direct += count(() => b.stage(tr));
      for (const r of renderers) r.render(frameAt(c.timeline, i + 1));
    }
  }
  assert.ok(ahead > 0);
  assert.equal(ahead + commit, direct, 'no element is built twice or for nothing');
  assert.ok(commit < direct / 2, `${String(commit)} of ${String(direct)} left to the commit`);
});

void test('an element made ahead goes into the scene once: seek, back and replay draw what a new renderer draws', () => {
  for (const c of cases()) {
    const used = mount(fakeEffects());
    // Forward, a seek back, one step back, then a replay of the whole run: each step is staged from
    // a preparation, and some preparations are made and then left (the learner went elsewhere).
    const last = c.timeline.steps.length;
    const forward = c.timeline.steps.map((_, i) => i);
    const path = [...forward, 0, Math.max(0, last - 1), Math.max(0, last - 2), ...forward];
    const seen = new Set<FakeElement>();
    for (const i of path) {
      const tr = transitionAt(c.timeline, i);
      used.renderer.render(frameAt(c.timeline, i));
      const left = used.renderer.prepare?.(transitionAt(c.timeline, (i + 1) % last));
      while (left?.advance());
      const prepared = used.renderer.prepare?.(tr);
      while (prepared?.advance());
      used.renderer.stage(tr, prepared);
      // Used a second time, the same preparation builds what it needs and shares no element.
      const twice = mount();
      twice.renderer.render(frameAt(c.timeline, i));
      twice.renderer.stage(tr);
      const where = `${c.name} step ${String(i)}`;
      assert.equal(normalise(used.host.html), normalise(twice.host.html), `${where}: the stage`);
      const now = new Set<FakeElement>();
      const walk = (el: FakeElement): void => {
        assert.ok(!now.has(el), `${where}: an element is in two places`);
        now.add(el);
        for (const k of el.kids) {
          assert.equal(k.parent, el, `${where}: a child knows its parent`);
          walk(k);
        }
      };
      walk(used.host);
      for (const el of now) seen.add(el);
      used.renderer.render(frameAt(c.timeline, i + 1));
      twice.renderer.render(frameAt(c.timeline, i + 1));
      assert.equal(normalise(used.host.html), normalise(twice.host.html), `${where}: the end`);
      // The same preparation again, after its elements were used and removed (Previous, then Next).
      used.renderer.render(frameAt(c.timeline, i));
      twice.renderer.render(frameAt(c.timeline, i));
      used.renderer.stage(tr, prepared);
      twice.renderer.stage(tr);
      assert.equal(normalise(used.host.html), normalise(twice.host.html), `${where}: used twice`);
    }
    assert.ok(seen.size > 0);
  }
});

void test('a preparation of another step, or for an old scale, is dropped and not drawn', () => {
  const b1 = cases().find((c) => c.name === 'b1');
  assert.ok(b1);
  const used = mount(fakeEffects());
  const direct = mount();
  for (const m of [used, direct]) m.renderer.render(frameAt(b1.timeline, 0));
  const other = used.renderer.prepare?.(transitionAt(b1.timeline, 1));
  const old = used.renderer.prepare?.(transitionAt(b1.timeline, 0));
  while (other?.advance());
  while (old?.advance());
  const tr = transitionAt(b1.timeline, 0);
  used.renderer.stage(tr, other);
  direct.renderer.stage(tr);
  assert.equal(normalise(used.host.html), normalise(direct.host.html), 'another step');
  for (const m of [used, direct]) {
    m.renderer.render(frameAt(b1.timeline, 0));
    m.renderer.setScale(0.8);
  }
  used.renderer.stage(old?.transition ?? tr, old);
  direct.renderer.stage(tr);
  assert.equal(normalise(used.host.html), normalise(direct.host.html), 'an old scale');
});

void test('documentEffects needs the Web Animations API: none in Node', () => {
  assert.equal(documentEffects(new FakeDocument() as unknown as PatchDocument), null);
});

/** Every animation each element was given, by element id, in order; the record is then cleared. */
function playedBy(host: FakeElement): string[] {
  const played: string[] = [];
  const walk = (el: FakeElement): void => {
    for (const p of el.played) played.push(`${el.getAttribute('id') ?? '?'} ${JSON.stringify(p)}`);
    el.played.length = 0;
    for (const k of el.kids) walk(k);
  };
  walk(host);
  return played;
}

/**
 * Stage every step of every case twice, prepared with effects and on demand, and play both
 * through `driverFor()`, as the player does in continuous play. Returns how many prepared
 * effects were played and every animation the prepared side's elements were given.
 */
function playThrough(
  motion: 'full' | 'reduce',
  driverFor: () => AnimationDriver,
  rate = 1,
): { effectsPlayed: number; animations: number; played: string[] } {
  let effectsPlayed = 0;
  let animations = 0;
  const all: string[] = [];
  for (const c of cases(motion)) {
    const direct = mount();
    const effects = fakeEffects();
    const ahead = mount(effects);
    const driver = driverFor();
    direct.renderer.render(frameAt(c.timeline, 0));
    ahead.renderer.render(frameAt(c.timeline, 0));
    for (let i = 0; i < c.timeline.steps.length; i++) {
      const tr = transitionAt(c.timeline, i);
      const prepared = ahead.renderer.prepare?.(tr);
      assert.ok(prepared);
      while (prepared.advance());
      driver.play(direct.renderer.stage(tr), 1000, rate);
      const specs = ahead.renderer.stage(tr, prepared);
      animations += specs.length;
      driver.play(specs, 1000, rate);
      const a = playedBy(direct.host);
      const b = playedBy(ahead.host);
      assert.deepEqual(b, a, `${c.name} step ${String(i)}: prepared plays what on-demand plays`);
      all.push(...b);
      direct.renderer.render(frameAt(c.timeline, i + 1));
      ahead.renderer.render(frameAt(c.timeline, i + 1));
    }
    effectsPlayed += effects.played;
  }
  return { effectsPlayed, animations, played: all };
}

void test("reduced motion: a prepared step plays the reduced driver's keyframes and timing, not its effects", () => {
  for (const rate of [1, 0.5, 2]) {
    const { effectsPlayed, played } = playThrough(
      'reduce',
      () => createReducedDriver(createWaapiDriver({ clock: new FakeTimeline().clock })),
      rate,
    );
    assert.ok(played.length > 0, 'some step animates in reduced motion');
    // A11Y-1 and A11Y-2: only opacity, linear, at most 120 ms of real time.
    for (const line of played) {
      const { keyframes, options } = JSON.parse(line.slice(line.indexOf(' ') + 1)) as {
        keyframes: MotionKeyframe[];
        options: MotionAnimationOptions;
      };
      assert.ok(
        keyframes.every((k) =>
          Object.keys(k).every((key) => key === 'opacity' || key === 'offset'),
        ),
        `opacity only: ${line}`,
      );
      assert.ok(options.duration <= REDUCED_MAX_MS * rate, `at most 120 ms: ${line}`);
      assert.equal(options.easing, 'linear', line);
    }
    // The effects were built from the full keyframes, so none of them is played.
    assert.equal(effectsPlayed, 0);
  }
});

void test('full motion: the WAAPI driver plays every prepared effect (the commit-frame gain is kept)', () => {
  const { effectsPlayed, animations } = playThrough('full', () =>
    createWaapiDriver({ clock: new FakeTimeline().clock }),
  );
  assert.ok(animations > 0);
  assert.equal(effectsPlayed, animations);
});

void test('a prepared effect is played only for the keyframes and options it was built from', () => {
  const b1 = cases().find((c) => c.name === 'b1');
  assert.ok(b1);
  const probe = mount();
  const at = b1.timeline.steps.findIndex((_, i) => {
    probe.renderer.render(frameAt(b1.timeline, i));
    return probe.renderer.stage(transitionAt(b1.timeline, i)).length > 0;
  });
  assert.ok(at >= 0);
  const effects = fakeEffects();
  const m = mount(effects);
  m.renderer.render(frameAt(b1.timeline, at));
  const tr = transitionAt(b1.timeline, at);
  const prepared = m.renderer.prepare?.(tr);
  assert.ok(prepared);
  while (prepared.advance());
  const [first] = m.renderer.stage(tr, prepared);
  assert.ok(first);
  const options = { ...first.timing, fill: 'both' as const };
  // Another duration, easing or keyframe list: el.animate with what was asked.
  first.target.animate([...first.keyframes], { ...options, duration: options.duration + 1 });
  first.target.animate([...first.keyframes], { ...options, easing: 'steps(2)' });
  first.target.animate([{ opacity: 0 }, { opacity: 1 }], options);
  assert.equal(effects.played, 0);
  // The same values in new objects: the effect.
  first.target.animate(
    first.keyframes.map((k) => ({ ...k })),
    options,
  );
  assert.equal(effects.played, 1);
});
