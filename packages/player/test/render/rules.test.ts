// The renderer's hard rules: no style attribute and no <style> element in any output (S8), the
// scale limits as typed errors (NEP-31, PERF-1, MOT-13), and motion on transform and opacity only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isPlayerError } from '../../src/errors.ts';
import { renderFrameSvg } from '../../src/render/svg/renderer.ts';
import { motionSpecs, stageTree } from '../../src/render/svg/motion.ts';
import { serialize } from '../../src/render/svg/serialize.ts';
import { countElements, h, walk } from '../../src/render/svg/vtree.ts';
import { checkElementCount, sceneTree } from '../../src/render/svg/scene.ts';
import { ANIMATING_MAX, SVG_ELEMENTS_MAX } from '../../src/scheduler/motion.ts';
import { maxOverlap } from '../../src/scheduler/timeline.ts';
import type { Animatable } from '../../src/anim/driver.ts';
import type { Frame } from '../../src/render/renderer.ts';
import type { NodeSpec } from '../../src/scene/types.ts';
import { FakeTimeline } from '../helpers.ts';
import { cases, frameAt, transitionAt } from './cases.ts';

/** Every markup string the renderer writes for the examples: frames and staged steps, both motions. */
function outputs(): { name: string; svg: string }[] {
  const out: { name: string; svg: string }[] = [];
  for (const motion of ['full', 'reduce'] as const) {
    for (const c of cases(motion)) {
      for (let p = 0; p < c.timeline.frames.length; p++) {
        out.push({
          name: `${c.name} ${motion} frame ${String(p)}`,
          svg: renderFrameSvg(frameAt(c.timeline, p)),
        });
      }
      for (let i = 0; i < c.timeline.steps.length; i++) {
        out.push({
          name: `${c.name} ${motion} stage ${String(i)}`,
          svg: serialize(stageTree(transitionAt(c.timeline, i), {}).tree),
        });
      }
    }
  }
  return out;
}

void test('rendered output has no style= and no <style (S8)', () => {
  const all = outputs();
  assert.ok(all.length > 20);
  for (const { name, svg } of all) {
    assert.equal(svg.match(/style=/g), null, `${name} has style=`);
    assert.equal(svg.match(/<style/g), null, `${name} has <style`);
  }
  const css = readFileSync(new URL('../../src/styles/player.css', import.meta.url), 'utf8');
  // The scene-scoped theme blocks are verbatim copies of tokens.css (theme.test.ts checks them).
  const rest = css.replace(/\.ls-scene\[data-theme='(sheet|vault)'\] \{[^}]*\}/g, '');
  assert.notEqual(rest, css, 'the scoped theme blocks are there');
  assert.doesNotMatch(rest, /#[0-9a-f]{3,8}\b/i, 'player.css takes every colour from a token');
});

void test('the tree builder refuses a style or event attribute', () => {
  for (const name of ['style', 'onclick']) {
    assert.throws(
      () => h('rect', { [name]: 'x' }),
      (e: unknown) => isPlayerError(e) && e.code === 'invalid-call',
    );
  }
});

function frameWith(nodes: number, edges: number): Frame {
  const toy = cases().find((c) => c.name === 'toy');
  assert.ok(toy);
  const base = frameAt(toy.timeline, 0);
  const first = base.spec.nodes[0];
  assert.ok(first);
  const list: NodeSpec[] = Array.from({ length: nodes }, (_, i) => ({
    ...first,
    id: `n${String(i)}`,
    x: (i % 4) * 288 + 16,
    y: Math.floor(i / 4) * 160 + 48,
  }));
  const edgeList = Array.from({ length: edges }, (_, i) => ({
    id: `e${String(i)}`,
    from: 'n0',
    to: 'n1',
    style: 'sync' as const,
    shift: 0 as const,
  }));
  return { ...base, spec: { ...base.spec, nodes: list, edges: edgeList } };
}

void test('a 10-node scene is a typed scale-limit error (NEP-31)', () => {
  assert.doesNotThrow(() => renderFrameSvg(frameWith(9, 2)));
  assert.throws(
    () => renderFrameSvg(frameWith(10, 2)),
    (e: unknown) => isPlayerError(e) && e.code === 'scale-limit',
  );
});

void test('a 13-edge scene is a typed scale-limit error (NEP-31)', () => {
  assert.throws(
    () => renderFrameSvg(frameWith(4, 13)),
    (e: unknown) => isPlayerError(e) && e.code === 'scale-limit',
  );
});

void test('every example scene stays within 400 SVG elements (PERF-1)', () => {
  for (const c of cases()) {
    for (let p = 0; p < c.timeline.frames.length; p++) {
      const n = countElements(sceneTree(frameAt(c.timeline, p)));
      assert.ok(n <= SVG_ELEMENTS_MAX, `${c.name} frame ${String(p)}: ${String(n)} elements`);
    }
  }
});

void test('staged motion animates only transform and opacity, on at most 12 elements at once', () => {
  for (const motion of ['full', 'reduce'] as const) {
    for (const c of cases(motion)) {
      for (let i = 0; i < c.timeline.steps.length; i++) {
        const tr = transitionAt(c.timeline, i);
        const { tree, segments } = stageTree(tr, {});
        const fake = new FakeTimeline();
        const elements = new Map<string, Animatable>();
        walk(tree, (node) => {
          const id = node.attrs.find(([n]) => n === 'data-id')?.[1];
          if (id !== undefined) elements.set(id, fake.element());
        });
        for (const id of segments.keys())
          assert.ok(elements.has(id), `${c.name} step ${String(i)}: ${id} is drawn`);
        const specs = motionSpecs(tr, {}, segments, elements);
        for (const s of specs) {
          for (const k of s.keyframes) {
            for (const prop of Object.keys(k))
              assert.ok(['transform', 'opacity', 'offset', 'easing'].includes(prop), prop);
          }
          const offsets = s.keyframes.map((k) => k.offset ?? 0);
          assert.deepEqual(
            offsets,
            [...offsets].sort((a, b) => a - b),
            'offsets never go back',
          );
          if (motion === 'reduce')
            assert.ok(
              s.keyframes.every((k) => k.transform === undefined),
              'reduced motion moves nothing',
            );
        }
        const spans = new Map<Animatable, { start: number; end: number }>();
        for (const s of specs) {
          const span = spans.get(s.target);
          const end = s.timing.delay + s.timing.duration;
          spans.set(
            s.target,
            span
              ? { start: Math.min(span.start, s.timing.delay), end: Math.max(span.end, end) }
              : { start: s.timing.delay, end },
          );
        }
        const overlap = maxOverlap(
          [...spans.values()].map((s) => ({ start: s.start, duration: s.end - s.start })),
        );
        assert.ok(
          overlap <= ANIMATING_MAX,
          `${c.name} step ${String(i)}: ${String(overlap)} at once`,
        );
      }
    }
  }
});

void test('rows the scene trimmed still count in the hidden-row label', () => {
  const b1 = cases().find((c) => c.name === 'b1');
  assert.ok(b1);
  const frame = frameAt(b1.timeline, b1.timeline.steps.length);
  const store = frame.spec.nodes.find((n) => n.kind === 'store');
  assert.ok(store);
  const shown = frame.state.rows.get(store.id)?.length ?? 0;
  const hidden = Math.max(0, shown - 4) + 40;
  const svg = renderFrameSvg({
    ...frame,
    state: { ...frame.state, trimmed: new Map([[store.id, 40]]) },
  });
  assert.match(svg, new RegExp(`>\\+${String(hidden)}</text>`));
});

void test('PERF-1 at the boundary: 400 SVG elements draw, 401 are a scale-limit', () => {
  const tree = (n: number) =>
    h(
      'svg',
      {},
      ...Array.from({ length: n - 1 }, (_, i) => h('rect', { 'data-id': `r${String(i)}` })),
    );
  assert.equal(countElements(tree(SVG_ELEMENTS_MAX)), 400);
  assert.doesNotThrow(() => checkElementCount(tree(SVG_ELEMENTS_MAX)));
  assert.throws(
    () => checkElementCount(tree(SVG_ELEMENTS_MAX + 1)),
    (e: unknown) => isPlayerError(e, 'scale-limit') && /not 401/.test((e as Error).message),
  );
});
