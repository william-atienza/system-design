// One renderer, two outputs (P0-24): the DOM the patcher builds, written out by the browser's
// serialisation algorithm, equals the Node serialiser's string after normalisation. This holds
// for every frame and every staged step, patched in sequence into one live tree as a player does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSvgRenderer, renderFrameSvg } from '../../src/render/svg/renderer.ts';
import { sceneTree } from '../../src/render/svg/scene.ts';
import { stageTree } from '../../src/render/svg/motion.ts';
import { serialize } from '../../src/render/svg/serialize.ts';
import { build, patch, type PatchDocument } from '../../src/render/svg/patch.ts';
import { SVG_NS } from '../../src/render/svg/vtree.ts';
import { createWaapiDriver } from '../../src/anim/waapi-driver.ts';
import { Player } from '../../src/player/player.ts';
import { FakeTimeline, example, flush, lesson } from '../helpers.ts';
import { FakeDocument, FakeElement, normalise } from './fake-dom.ts';
import { cases, frameAt, transitionAt } from './cases.ts';

function dom(doc: FakeDocument): PatchDocument {
  return doc as unknown as PatchDocument;
}

function html(el: Element): string {
  return (el as unknown as FakeElement).html;
}

for (const motion of ['full', 'reduce'] as const) {
  void test(`Node serialiser equals the patched DOM, for every frame and step (${motion} motion)`, () => {
    for (const c of cases(motion)) {
      const doc = new FakeDocument();
      const first = sceneTree(frameAt(c.timeline, 0));
      const { root } = build(dom(doc), first);
      assert.equal(normalise(html(root)), normalise(serialize(first)), `${c.name} frame 0`);
      for (let i = 0; i < c.timeline.steps.length; i++) {
        const { tree } = stageTree(transitionAt(c.timeline, i), {});
        patch(dom(doc), root, tree);
        assert.equal(
          normalise(html(root)),
          normalise(serialize(tree)),
          `${c.name} stage ${String(i)}`,
        );
        const end = sceneTree(frameAt(c.timeline, i + 1));
        patch(dom(doc), root, end);
        assert.equal(
          normalise(html(root)),
          normalise(serialize(end)),
          `${c.name} frame ${String(i + 1)}`,
        );
      }
      // Seeking backwards patches to an earlier frame just as well.
      const back = sceneTree(frameAt(c.timeline, 0));
      patch(dom(doc), root, back);
      assert.equal(normalise(html(root)), normalise(serialize(back)), `${c.name} back to 0`);
    }
  });
}

void test('the root is an SVG element in the SVG namespace, and every element is', () => {
  const [c] = cases();
  assert.ok(c);
  const doc = new FakeDocument();
  const { root } = build(dom(doc), sceneTree(frameAt(c.timeline, 0)));
  const seen: FakeElement[] = [];
  const visit = (el: FakeElement) => {
    seen.push(el);
    el.children.forEach(visit);
  };
  visit(root as unknown as FakeElement);
  assert.equal(seen[0]?.localName, 'svg');
  assert.ok(seen.every((e) => e.namespaceURI === SVG_NS));
});

void test('an element that persists between frames keeps its identity', () => {
  const toy = cases().find((c) => c.name === 'toy');
  assert.ok(toy);
  const doc = new FakeDocument();
  const { root, ids } = build(dom(doc), sceneTree(frameAt(toy.timeline, 0)));
  const node = toy.timeline.spec.nodes[0];
  assert.ok(node);
  const before = ids.get(`node:${node.id}`);
  assert.ok(before);
  const after = patch(dom(doc), root, sceneTree(frameAt(toy.timeline, 1))).get(`node:${node.id}`);
  assert.equal(after, before);
});

void test('the renderer draws into its host and stages motion on the patched elements', async () => {
  const doc = new FakeDocument();
  const host = new FakeElement(SVG_NS, 'sd-player');
  const renderer = createSvgRenderer({ document: dom(doc), host: host as unknown as Element });
  const timeline = new FakeTimeline();
  const player = new Player({ renderer, driver: createWaapiDriver({ clock: timeline.clock }) });
  player.load({ trace: example('toy-request-response.json'), lesson: lesson('toy-lesson.json') });
  assert.equal(host.children.length, 1);
  const root = host.children[0];
  assert.ok(root);
  const toy = cases().find((c) => c.name === 'toy');
  assert.ok(toy);
  assert.equal(normalise(root.html), normalise(renderFrameSvg(frameAt(toy.timeline, 0))));

  const done = player.step();
  await flush();
  const animated = new Set<FakeElement>();
  const visit = (el: FakeElement) => {
    if (el.played.length > 0) animated.add(el);
    el.children.forEach(visit);
  };
  visit(root);
  assert.ok(animated.size > 0, 'the first step animates something');
  for (const el of animated) {
    for (const p of el.played) {
      for (const k of p.keyframes) {
        for (const prop of Object.keys(k)) {
          assert.ok(
            ['transform', 'opacity', 'offset', 'easing'].includes(prop),
            `animated ${prop}`,
          );
        }
      }
    }
  }
  timeline.advance(1e6);
  await done;
  assert.equal(host.children[0], root, 'the same root stays in the host');
  assert.equal(normalise(root.html), normalise(renderFrameSvg(frameAt(toy.timeline, 1))));
  renderer.destroy();
  assert.equal(host.children.length, 0);
});
