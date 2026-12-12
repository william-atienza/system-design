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
import { SVG_NS, h, t } from '../../src/render/svg/vtree.ts';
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

void test('a patch writes only what changed and reads back nothing it wrote (#188)', () => {
  const toy = cases().find((c) => c.name === 'toy');
  assert.ok(toy);
  const proto = FakeElement.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
  const calls = { read: 0, write: 0 };
  const names = {
    read: ['getAttribute', 'getAttributeNames'],
    write: ['setAttribute', 'removeAttribute'],
  };
  const saved = new Map<string, (...a: unknown[]) => unknown>();
  for (const [kind, list] of Object.entries(names)) {
    for (const name of list) {
      const original = proto[name];
      assert.ok(original);
      saved.set(name, original);
      proto[name] = function (this: unknown, ...a: unknown[]) {
        calls[kind as 'read' | 'write'] += 1;
        return original.apply(this, a);
      };
    }
  }
  try {
    const doc = new FakeDocument();
    const first = sceneTree(frameAt(toy.timeline, 0));
    const { root } = build(dom(doc), first);
    assert.equal(calls.read, 0, 'building reads nothing');
    calls.write = 0;
    patch(dom(doc), root, sceneTree(frameAt(toy.timeline, 0)));
    assert.deepEqual(calls, { read: 0, write: 0 }, 'the same frame again: no read, no write');
    const next = sceneTree(frameAt(toy.timeline, 1));
    patch(dom(doc), root, next);
    assert.equal(calls.read, 0, 'the next frame: still no read');
    assert.ok(calls.write > 0, 'and it writes what changed');
    assert.equal(normalise(html(root)), normalise(serialize(next)));
  } finally {
    for (const [name, original] of saved) proto[name] = original;
  }
});

void test('a child added by someone else makes the patcher read the element again', () => {
  const toy = cases().find((c) => c.name === 'toy');
  assert.ok(toy);
  const doc = new FakeDocument();
  const tree = sceneTree(frameAt(toy.timeline, 0));
  const { root } = build(dom(doc), tree);
  (root as unknown as FakeElement).appendChild(new FakeElement(SVG_NS, 'circle'));
  patch(dom(doc), root, tree);
  assert.equal(normalise(html(root)), normalise(serialize(tree)), 'the stray child is removed');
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

void test('patching between any two frames, in either order, equals the Node serialiser', () => {
  for (const c of cases()) {
    const n = c.timeline.frames.length;
    const trees = Array.from({ length: n }, (_, p) => sceneTree(frameAt(c.timeline, p)));
    for (let from = 0; from < n; from++) {
      for (let to = 0; to < n; to++) {
        const start = trees[from];
        const end = trees[to];
        assert.ok(start && end);
        const doc = new FakeDocument();
        const { root } = build(dom(doc), start);
        patch(dom(doc), root, end);
        assert.equal(
          normalise(html(root)),
          normalise(serialize(end)),
          `${c.name} frame ${String(from)} to ${String(to)}`,
        );
      }
    }
  }
});

/** The last B1 frame, with one store row whose key and value hold markup characters. */
function markupFrame(key: string, value: string) {
  const b1 = cases().find((c) => c.name === 'b1');
  assert.ok(b1);
  const frame = frameAt(b1.timeline, b1.timeline.frames.length - 1);
  const store = frame.spec.nodes.find((x) => x.kind === 'store');
  assert.ok(store);
  const rows = frame.state.rows.get(store.id) ?? [];
  const [first, ...others] = rows;
  assert.ok(first);
  const fields = first.fields.map(([f, v]) =>
    v.type === 'text' ? ([f, { ...v, text: value }] as const) : ([f, v] as const),
  );
  const row = { ...first, key, fields };
  const nodes = frame.spec.nodes.map((x) => (x.id === store.id ? { ...x, name: value } : x));
  return {
    ...frame,
    spec: { ...frame.spec, nodes },
    state: { ...frame.state, rows: new Map([...frame.state.rows, [store.id, [row, ...others]]]) },
  };
}

void test('markup characters and U+00A0 in lesson and trace text are escaped in both outputs', () => {
  const nbsp = String.fromCodePoint(0xa0);
  const text = `a&b<c>"d${nbsp}e`;
  const frame = markupFrame(`k"${nbsp}<&>`, text);
  const tree = sceneTree(frame);
  const svg = serialize(tree);
  // Text content: & < > escaped; the quote may stay as it is in text.
  assert.ok(svg.includes(`>a&amp;b&lt;c&gt;"d${nbsp}e</text>`), 'node name escaped as text');
  // Attribute values: the quote is escaped too, or the attribute would end early.
  assert.match(
    svg,
    new RegExp(`aria-label="k&quot;${nbsp}&lt;&amp;&gt;, `),
    'row label escaped as attribute',
  );
  assert.doesNotMatch(svg, /aria-label="k"/, 'no raw quote ends an attribute');
  const doc = new FakeDocument();
  const { root } = build(dom(doc), tree);
  assert.equal(normalise(html(root)), normalise(svg));
});

void test('bidi controls, format characters, separators, lone surrogates and noncharacters become U+FFFD', () => {
  const bad = [
    0x202e, 0x2066, 0x200b, 0xfeff, 0xe0041, 0x2028, 0x2029, 0x07, 0xd800, 0x061c, 0x200f, 0x85,
    0xfffe, 0xffff, 0xfdd0, 0x1fffe,
  ];
  const unsafe = bad.map((cp, i) => `${String(i)}${String.fromCodePoint(cp)}`).join('');
  const svg = renderFrameSvg(markupFrame(unsafe, unsafe));
  const expected = bad.map((_, i) => `${String(i)}${String.fromCodePoint(0xfffd)}`).join('');
  // A name over 20 code points is cut (NEP-4 guard); its first 19 are all BMP here.
  assert.ok(svg.includes(`>${expected.slice(0, 19)}`), 'node name cleaned');
  assert.ok(svg.includes(`aria-label="${expected}, `), 'row label cleaned');
  // Only data-id keeps the raw key: it names the element for the patcher and is never shown.
  const shown = svg.replace(/ data-id="[^"]*"/g, '');
  for (const cp of bad)
    assert.ok(!shown.includes(String.fromCodePoint(cp)), `U+${cp.toString(16)} is gone`);
  // Ordinary text, a no-break space and an astral character are kept.
  // ZWNJ and ZWJ are kept by ruling: emoji sequences and Persian and Indic scripts need them.
  const fine = `caf${String.fromCodePoint(0xe9, 0xa0)}${String.fromCodePoint(0x1f4b6)}${String.fromCodePoint(0x1f469, 0x200d, 0x1f4bb)}${String.fromCodePoint(0x645, 0x200c, 0x6cc)}`;
  assert.ok(renderFrameSvg(markupFrame('k', fine)).includes(`>${fine}</text>`));
});

void test('an attribute the next frame does not have is removed from the live element', () => {
  const doc = new FakeDocument();
  const before = h(
    'svg',
    { xmlns: SVG_NS, class: 'ls-scene' },
    h('g', { class: 'ls-row', 'data-id': 'row:a', role: 'group', 'aria-label': 'k' }),
    t(
      'text',
      { class: 'ls-chip__word', 'data-id': 'w', textLength: 30, lengthAdjust: 'spacingAndGlyphs' },
      'IDLE',
    ),
  );
  const after = h(
    'svg',
    { xmlns: SVG_NS, class: 'ls-scene' },
    h('g', { class: 'ls-row', 'data-id': 'row:a' }),
    t('text', { class: 'ls-chip__word', 'data-id': 'w' }, 'IDLE'),
  );
  const { root } = build(dom(doc), before);
  const [row, word] = (root as unknown as FakeElement).children;
  assert.ok(row && word);
  patch(dom(doc), root, after);
  assert.equal((root as unknown as FakeElement).children[0], row, 'the row is kept, not rebuilt');
  assert.equal((root as unknown as FakeElement).children[1], word);
  assert.equal(row.attrs.has('role'), false, 'role removed');
  assert.equal(row.attrs.has('aria-label'), false, 'aria-label removed');
  assert.equal(word.attrs.has('textLength'), false, 'textLength removed');
  assert.equal(word.attrs.has('lengthAdjust'), false, 'lengthAdjust removed');
  assert.equal(normalise(html(root)), normalise(serialize(after)));
});

void test('children in place are matched in place; moved, added or removed ones by key (#234)', () => {
  const doc = new FakeDocument();
  const g = (children: ReturnType<typeof h>[]) => h('g', { 'data-id': 'root' }, ...children);
  const kid = (id: string, fill: string) => h('rect', { 'data-id': id, fill });
  const { root, ids } = build(dom(doc), g([kid('a', 'red'), kid('b', 'red'), h('line', {})]));
  const a = ids.get('a');
  const b = ids.get('b');
  // The same keys in the same places: same elements, only the changed attribute written.
  const same = patch(dom(doc), root, g([kid('a', 'blue'), kid('b', 'red'), h('line', {})]));
  assert.equal(same.get('a'), a);
  assert.equal(same.get('b'), b);
  assert.equal(a?.getAttribute('fill'), 'blue');
  // Swapped, one added and one removed: elements follow their keys.
  const moved = patch(dom(doc), root, g([kid('b', 'red'), kid('c', 'red'), kid('a', 'blue')]));
  assert.equal(moved.get('a'), a);
  assert.equal(moved.get('b'), b);
  assert.equal(html(root), serialize(g([kid('b', 'red'), kid('c', 'red'), kid('a', 'blue')])));
});
