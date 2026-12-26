// Parts of a scene are drawn once and used again (#250, src/render/svg/reuse.ts). What is kept can
// never show: after play, a seek, a step back, a replay, a change of run or of scale, and when
// another scene of the same run leaves, the live scene is the one that a renderer with nothing
// kept draws.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSvgRenderer, type SvgRenderer } from '../../src/render/svg/renderer.ts';
import { reuse } from '../../src/render/svg/reuse.ts';
import { sceneTree } from '../../src/render/svg/scene.ts';
import { serialize } from '../../src/render/svg/serialize.ts';
import { attr, walk, type VNode } from '../../src/render/svg/vtree.ts';
import type { PatchDocument } from '../../src/render/svg/patch.ts';
import type { Timeline } from '../../src/scheduler/timeline.ts';
import { Player } from '../../src/player/player.ts';
import { flush } from '../helpers.ts';
import { FakeDocument, FakeElement, normalise } from './fake-dom.ts';
import { cases, frameAt, transitionAt } from './cases.ts';

interface Mount {
  readonly doc: FakeDocument;
  readonly host: FakeElement;
  readonly renderer: SvgRenderer;
}

function mount(): Mount {
  const doc = new FakeDocument();
  const host = new FakeElement('http://www.w3.org/1999/xhtml', 'div');
  const renderer = createSvgRenderer({
    document: doc as unknown as PatchDocument,
    host: host as unknown as Element,
    effects: null,
  });
  return { doc, host, renderer };
}

/** The live scene is frame `p` drawn with nothing kept: a copy of the timeline has new keys. */
function shows(m: Mount, timeline: Timeline, p: number, scale: number | undefined, what: string) {
  const fresh = sceneTree(frameAt(structuredClone(timeline), p), scale ? { scale } : {});
  assert.equal(normalise(m.host.html), normalise(`<div>${serialize(fresh)}</div>`), what);
  // The driver finds its elements here: the parts passed over are in it too.
  const ids = new Set<string>();
  walk(fresh, (n) => {
    const id = attr(n, 'data-id');
    if (id !== undefined) ids.add(id);
  });
  const { elements } = m.renderer.drawn;
  assert.deepEqual(new Set(elements.keys()), ids, `${what}: the ids`);
  for (const [id, el] of elements) {
    assert.equal(el.getAttribute('data-id'), id);
    let top = el as unknown as FakeElement;
    while (top.parent) top = top.parent;
    assert.equal(top, m.host, `${what}: ${id} is in the scene`);
  }
}

/** Play step `i` as the player does: prepare it, draw the last end frame, stage it, end it. */
function play(m: Mount, timeline: Timeline, i: number): void {
  const tr = transitionAt(timeline, i);
  const prepared = m.renderer.prepare?.(tr);
  while (prepared?.advance());
  m.renderer.render(frameAt(timeline, i));
  m.renderer.stage(tr, prepared);
  m.renderer.render(frameAt(timeline, i + 1));
}

for (const motion of ['full', 'reduce'] as const) {
  void test(`play, a seek, a step back and a replay show the right scene (${motion} motion)`, () => {
    for (const { name, timeline } of cases(motion)) {
      const m = mount();
      const n = timeline.steps.length;
      for (const round of ['play', 'replay']) {
        m.renderer.render(frameAt(timeline, 0));
        shows(m, timeline, 0, undefined, `${name} ${round} start`);
        for (let i = 0; i < n; i++) {
          play(m, timeline, i);
          shows(m, timeline, i + 1, undefined, `${name} ${round} ${String(i + 1)}`);
        }
        // Back one step at a time, then far: a frame that is no longer kept is drawn again.
        for (const p of [n - 1, Math.max(0, n - 2), 0, n, n >> 1]) {
          m.renderer.render(frameAt(timeline, p));
          shows(m, timeline, p, undefined, `${name} ${round} seek ${String(p)}`);
        }
      }
    }
  });
}

void test('a stage draws what a stage with nothing kept draws, after any seek', () => {
  for (const { name, timeline } of cases()) {
    const m = mount();
    for (let i = timeline.steps.length - 1; i >= 0; i--) {
      m.renderer.render(frameAt(timeline, i));
      m.renderer.stage(transitionAt(timeline, i));
      const fresh = mount();
      const copy = structuredClone(timeline);
      fresh.renderer.render(frameAt(copy, i));
      fresh.renderer.stage(transitionAt(copy, i));
      assert.equal(normalise(m.host.html), normalise(fresh.host.html), `${name} ${String(i)}`);
    }
  }
});

void test('a step prepared and then left by a seek leaves nothing in the scene', () => {
  for (const { name, timeline } of cases()) {
    const m = mount();
    m.renderer.render(frameAt(timeline, 0));
    for (let i = 0; i < timeline.steps.length; i++) {
      const prepared = m.renderer.prepare?.(transitionAt(timeline, i));
      while (prepared?.advance());
      for (const p of [i + 1, 0, i]) {
        m.renderer.render(frameAt(timeline, p));
        shows(m, timeline, p, undefined, `${name} ${String(i)}, seek ${String(p)}`);
      }
    }
  }
});

void test('a change of run and of scale draws the scene of the new run at the new scale', () => {
  const all = cases();
  const m = mount();
  let scale: number | undefined;
  for (let p = 0; p < 6; p++) {
    for (const { name, timeline } of all) {
      const at = Math.min(p, timeline.steps.length);
      m.renderer.render(frameAt(timeline, at));
      shows(m, timeline, at, scale, `${name} ${String(at)}`);
      scale = scale === 0.8 ? 1 : 0.8;
      m.renderer.setScale(scale);
      shows(m, timeline, at, scale, `${name} ${String(at)} at ${String(scale)}`);
    }
  }
});

void test('a change of scale in a step keeps the scene of the step, and its end has the new scale', () => {
  for (const { name, timeline } of cases()) {
    const m = mount();
    m.renderer.render(frameAt(timeline, 0));
    for (let i = 0; i < timeline.steps.length; i++) {
      const scale = i % 2 === 0 ? 0.8 : 1;
      m.renderer.stage(transitionAt(timeline, i));
      const step = m.host.html;
      m.renderer.setScale(scale);
      assert.equal(m.host.html, step, `${name} ${String(i)}`);
      m.renderer.render(frameAt(timeline, i + 1));
      shows(m, timeline, i + 1, scale, `${name} ${String(i + 1)}`);
    }
  }
});

void test('two scenes of one run share no element, and one that leaves takes nothing with it', () => {
  for (const { name, timeline } of cases()) {
    const [a, b] = [mount(), mount()];
    for (const m of [a, b]) m.renderer.render(frameAt(timeline, 0));
    const n = timeline.steps.length;
    for (let i = 0; i < n; i++) {
      // Both prepare before either draws: an element built ahead goes to one of them only.
      const tr = transitionAt(timeline, i);
      const ready = [a, b].map((m) => m.renderer.prepare?.(tr));
      for (const p of ready) while (p?.advance());
      [a, b].forEach((m, k) => m.renderer.stage(tr, ready[k]));
      for (const m of [a, b]) {
        m.renderer.render(frameAt(timeline, i + 1));
        shows(m, timeline, i + 1, undefined, `${name} ${String(i + 1)}`);
      }
      shows(a, timeline, i + 1, undefined, `${name} ${String(i + 1)}, the first again`);
    }
    b.renderer.destroy();
    assert.equal(b.host.kids.length, 0);
    shows(a, timeline, n, undefined, `${name} after the other scene left`);
    a.renderer.render(frameAt(timeline, 0));
    shows(a, timeline, 0, undefined, `${name} back at the start`);
  }
});

void test('the same frame again is the same nodes, and patching it touches and makes nothing', () => {
  const b1 = cases().find((c) => c.name === 'b1');
  assert.ok(b1);
  const p = b1.timeline.steps.length;
  const parts = (): VNode[] => {
    const out: VNode[] = [];
    walk(sceneTree(frameAt(b1.timeline, p)), (n) => {
      if (/^(node|edge|zone):/.test(attr(n, 'data-id') ?? '')) out.push(n);
    });
    return out;
  };
  const [first, again] = [parts(), parts()];
  assert.ok(first.length > 6);
  first.forEach((n, i) => {
    assert.equal(again[i], n, attr(n, 'data-id'));
  });
  const m = mount();
  m.renderer.render(frameAt(b1.timeline, p));
  const made = m.doc.created;
  m.renderer.render(frameAt(b1.timeline, p));
  assert.equal(m.doc.created, made);
});

void test('reuse keeps the last two results of a key, and compares every input', () => {
  const kept = reuse<object>();
  const [key, other] = [{}, {}];
  let drawn = 0;
  const get = (k: object, ...inputs: unknown[]) => kept(k, inputs, () => ({ n: ++drawn }));
  const a = get(key, 1, 'x');
  assert.equal(get(key, 1, 'x'), a);
  assert.notEqual(get(key, 1), a, 'fewer inputs');
  assert.equal(get(key, 1, 'x'), a, 'the one before the last');
  assert.notEqual(get(other, 1, 'x'), a, 'another key');
  get(key, 2);
  get(key, 3);
  assert.notEqual(get(key, 1, 'x'), a, 'only two are kept');
});

void test('play and seek show the same frame object, so what one drew the other uses', async () => {
  const toy = cases().find((c) => c.name === 'toy');
  assert.ok(toy);
  const player = new Player();
  player.load({ trace: toy.timeline.checked.trace });
  void player.play();
  for (let n = 0; n < 200 && player.status !== 'finished'; n++) await flush();
  assert.equal(player.status, 'finished');
  assert.equal(player.scene, player.timeline?.frames[player.stepCount]);
});
