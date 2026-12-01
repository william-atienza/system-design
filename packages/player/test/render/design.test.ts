// The design review of #86, one test per item: what the renderer draws and what player.css says
// about it. Colours and dashes come from tokens, so the CSS side checks the token each rule uses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderFrameSvg } from '../../src/render/svg/renderer.ts';
import { sceneTree } from '../../src/render/svg/scene.ts';
import { motionSpecs, stageTree } from '../../src/render/svg/motion.ts';
import { attr, walk, type VNode } from '../../src/render/svg/vtree.ts';
import { chipY } from '../../src/render/svg/node.ts';
import { COMPACT_SCALE } from '../../src/render/svg/context.ts';
import {
  CHIP_GLYPH_GAP,
  CHIP_HEIGHT,
  CHIP_PADDING_X,
  GLYPH_SIZE,
  MONO_CHAR_WIDTH,
  NODE_HEIGHT,
  SCENE_SCALE_MIN,
} from '../../src/render/svg/constants.ts';
import { easings } from '../../src/scheduler/motion.ts';
import type { Animatable } from '../../src/anim/driver.ts';
import { FakeTimeline } from '../helpers.ts';
import { cases, frameAt, transitionAt } from './cases.ts';

const css = readFileSync(new URL('../../src/styles/player.css', import.meta.url), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

/** The declarations of every rule whose selector list contains `selector`, joined. */
function rule(selector: string): string {
  const found: string[] = [];
  for (const m of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const selectors = (m[1] ?? '').split(',').map((s) => s.trim());
    if (selectors.includes(selector)) found.push(m[2] ?? '');
  }
  assert.ok(found.length > 0, `no rule for ${selector}`);
  return found.join('');
}

function classOf(node: VNode): string[] {
  return (attr(node, 'class') ?? '').split(' ');
}

function find(tree: VNode, test: (n: VNode) => boolean): VNode[] {
  const out: VNode[] = [];
  walk(tree, (n) => {
    if (test(n)) out.push(n);
  });
  return out;
}

const byClass = (c: string) => (n: VNode) => classOf(n).includes(c);
const all = cases();
const reduced = cases('reduce');
const named = (list: typeof all, name: string) => {
  const c = list.find((x) => x.name === name);
  assert.ok(c);
  return c.timeline;
};

void test('1. an idle edge has no role: it draws in muted', () => {
  const tree = sceneTree(frameAt(named(all, 'toy'), 0));
  const edges = find(tree, byClass('ls-edge'));
  assert.ok(edges.length > 0);
  for (const e of edges) assert.ok(!classOf(e).some((c) => c.startsWith('ls-role--')));
  assert.match(rule('.ls-edge__line'), /stroke: var\(--ls-role, var\(--ls-color-muted\)\)/);
  assert.match(rule('.ls-edge__arrow'), /fill: var\(--ls-role, var\(--ls-color-muted\)\)/);
});

void test('2. chips follow the cue table, Mono 12 at 400, and the box fits its word', () => {
  const b1 = named(all, 'b1');
  let seen = 0;
  for (let p = 0; p < b1.frames.length; p++) {
    for (const chip of find(sceneTree(frameAt(b1, p)), byClass('ls-chip'))) {
      const box = chip.children.find(byClass('ls-chip__box'));
      const word = chip.children.find(byClass('ls-chip__word'));
      assert.ok(box && word?.text);
      const glyph = chip.children.some(byClass('ls-chip__glyph')) ? GLYPH_SIZE + CHIP_GLYPH_GAP : 0;
      const fits = 2 * CHIP_PADDING_X + glyph + word.text.length * MONO_CHAR_WIDTH;
      assert.equal(Number(attr(box, 'width')), Math.round(fits * 100) / 100, word.text);
      assert.equal(
        Number(attr(word, 'textLength')),
        Math.round(word.text.length * MONO_CHAR_WIDTH * 100) / 100,
      );
      seen++;
    }
  }
  assert.ok(seen > 0);
  const w = rule('.ls-chip__word');
  assert.match(w, /font-family: var\(--ls-font-mono\)/);
  assert.match(w, /font-size: var\(--ls-text-12\)/);
  assert.match(w, /font-weight: var\(--ls-weight-regular\)/);
  assert.match(w, /fill: var\(--ls-color-ink\)/);
  assert.match(rule('.ls-chip__box'), /fill: var\(--ls-color-card\)/);
  assert.match(rule('.ls-chip.ls-role--committed > .ls-chip__box'), /fill: var\(--ls-role\)/);
  assert.match(
    rule('.ls-chip.ls-role--committed > .ls-chip__word'),
    /fill: var\(--ls-color-on-state\)/,
  );
  assert.match(rule('.ls-chip.ls-role--failed > .ls-chip__box'), /--ls-dash-broken/);
  assert.match(rule('.ls-chip.ls-role--waiting > .ls-chip__box'), /--ls-dash-dotted/);
});

void test('3. packet labels and the Dr / Cr headers are Mono 400', () => {
  for (const sel of ['.ls-packet__label', '.ls-table__head--side']) {
    const r = rule(sel);
    assert.match(r, /font-family: var\(--ls-font-mono\)/, sel);
    assert.match(r, /font-weight: var\(--ls-weight-regular\)/, sel);
  }
  const b1 = named(all, 'b1');
  const tree = sceneTree(frameAt(b1, b1.steps.length));
  const sides = find(tree, byClass('ls-table__head--side')).map((n) => n.text);
  assert.deepEqual(sides, ['Dr', 'Cr']);
});

void test('4. a node outline shows its state: broken, dotted, double', () => {
  assert.match(rule('.ls-node.ls-role--failed > .ls-node__box'), /--ls-dash-broken/);
  assert.match(rule('.ls-node.ls-role--waiting > .ls-node__box'), /--ls-dash-dotted/);
  const f = named(all, 'faulted');
  // After the timeout the API waits (dotted); once refunding it is compensating (double).
  const waiting = find(sceneTree(frameAt(f, 5)), (n) => attr(n, 'data-id') === 'node:api')[0];
  assert.ok(waiting && classOf(waiting).includes('ls-role--waiting'));
  const comp = find(sceneTree(frameAt(f, 6)), (n) => attr(n, 'data-id') === 'node:api')[0];
  assert.ok(comp && classOf(comp).includes('ls-role--compensating'));
  assert.ok(comp.children.some(byClass('ls-node__inner')), 'a second, inner outline');
});

void test('5. dimming is colour only and reaches every element of a dimmed subtree', () => {
  const dim = rule('.ls-scene .ls-dim');
  for (const token of [
    'ink',
    'muted',
    'in-flight',
    'committed',
    'failed',
    'compensating',
    'waiting',
  ])
    assert.match(dim, new RegExp(`--ls-color-${token}: var\\(--ls-color-dim\\)`), token);
  assert.doesNotMatch(css, /opacity/, 'nothing in player.css uses opacity');
  // Nor does dimming change geometry: no rule on a dimmed subtree sets a stroke width.
  for (const m of css.matchAll(/([^{}]+)\{([^}]*)\}/g))
    if ((m[1] ?? '').includes('.ls-dim'))
      assert.doesNotMatch(m[2] ?? '', /stroke-width|stroke-dasharray/, (m[1] ?? '').trim());
  const b1 = named(all, 'b1');
  let dimmed = 0;
  for (let p = 1; p < b1.frames.length; p++) {
    const frame = frameAt(b1, p);
    for (const n of find(sceneTree(frame), byClass('ls-node'))) {
      const lit = frame.state.lit.has(attr(n, 'data-id') ?? '');
      if (frame.state.lit.size > 0 && !lit) {
        assert.ok(classOf(n).includes('ls-dim'), `${attr(n, 'data-id') ?? ''} frame ${String(p)}`);
        dimmed++;
      }
    }
  }
  assert.ok(dimmed > 0);
});

void test('6. an edge goes idle once its message is received; reduced motion keeps the lit route', () => {
  const toy = named(all, 'toy');
  // After the last step every message has arrived: no edge has a role or chevrons.
  const end = sceneTree(frameAt(toy, toy.steps.length));
  assert.equal(find(end, byClass('ls-edge__chevrons')).length, 0);
  for (const e of find(end, byClass('ls-edge')))
    assert.ok(!classOf(e).some((c) => c.startsWith('ls-role--')));
  // In reduced motion nothing travels, so the lit route carries the role and its chevrons.
  const r = named(reduced, 'toy');
  let lit = 0;
  for (let p = 1; p < r.frames.length; p++) {
    const frame = frameAt(r, p);
    for (const e of find(sceneTree(frame), byClass('ls-edge'))) {
      if (!frame.state.lit.has(attr(e, 'data-id') ?? '')) continue;
      assert.ok(
        classOf(e).some((c) => c.startsWith('ls-role--')),
        'a lit edge has a role',
      );
      assert.ok(e.children.some(byClass('ls-edge__chevrons')), 'and chevrons, not colour alone');
      lit++;
    }
  }
  assert.ok(lit > 0);
});

void test('7. a compensating message has a back-arrow tag and its edge a back-arrow badge', () => {
  const tree = sceneTree(frameAt(named(all, 'faulted'), 6));
  const packet = find(tree, byClass('ls-packet--compensating'))[0];
  assert.ok(packet);
  assert.ok(find(packet, byClass('ls-tag--back')).length === 1);
  const edge = find(tree, (n) => attr(n, 'data-id') === 'edge:api-to-wallets')[0];
  assert.ok(edge && classOf(edge).includes('ls-role--compensating'));
  const badge = find(edge, byClass('ls-edge__badge'))[0];
  assert.ok(badge);
  assert.match(attr(badge.children[0] ?? badge, 'href') ?? '', /glyph-back$/);
});

void test('8. the T is ink; the entry separator alone is in the rule colour', () => {
  assert.match(rule('.ls-taccount__rule'), /stroke: var\(--ls-color-ink\)/);
  assert.match(rule('.ls-table__rule'), /stroke: var\(--ls-color-rule\)/);
  const b1 = named(all, 'b1');
  const tree = sceneTree(frameAt(b1, b1.steps.length));
  const ledger = find(tree, (n) => attr(n, 'data-id') === 'node:ledger')[0];
  assert.ok(ledger);
  assert.equal(find(ledger, byClass('ls-taccount__rule')).length, 2, 'header rule and Dr|Cr rule');
  const legs = find(ledger, byClass('ls-row--leg'));
  assert.ok(legs.length >= 2);
  const entries = new Set(legs.map((l) => (attr(l, 'aria-label') ?? '').replace(/.*entry /, '')));
  assert.equal(
    find(ledger, byClass('ls-table__rule--entry')).length,
    Math.max(0, entries.size - 1),
  );
});

void test('9. below scale 1: frames keep their stroke, sprites scale, content stays in the box', () => {
  for (const sel of ['.ls-node__box', '.ls-edge__line', '.ls-zone__rule'])
    assert.match(rule(sel), /vector-effect: non-scaling-stroke/, sel);
  const b1 = named(all, 'b1');
  const frame = frameAt(b1, 2);
  const small = sceneTree(frame, { scale: SCENE_SCALE_MIN });
  const sprites = (cls: string) => find(small, byClass(cls)).map((n) => attr(n, 'transform') ?? '');
  for (const cls of ['ls-edge__arrow', 'ls-node__content']) {
    assert.ok(sprites(cls).length > 0, cls);
    for (const t of sprites(cls)) assert.match(t, /scale\(1\.389\)/, cls);
  }
  // Node content in device px: the chip's bottom stays inside the box at every scale.
  for (const scale of [SCENE_SCALE_MIN, 0.8, COMPACT_SCALE - 0.01, COMPACT_SCALE, 0.9, 1]) {
    const ctx = { scale, sprite: 1 / scale } as Parameters<typeof chipY>[0];
    assert.ok(chipY(ctx) + CHIP_HEIGHT <= NODE_HEIGHT * scale, `scale ${String(scale)}`);
  }
  const names = find(small, byClass('ls-node__name'));
  assert.ok(names.length > 0);
  for (const n of names) assert.ok(classOf(n).includes('ls-node__name--compact'));
  assert.match(rule('.ls-node__name--compact'), /font-size: var\(--ls-text-12\)/);
  for (const n of find(sceneTree(frame, { scale: 1 }), byClass('ls-node__name')))
    assert.ok(!classOf(n).includes('ls-node__name--compact'));
});

void test('11. reduced motion uses the reduced easings', () => {
  const r = named(reduced, 'b1');
  const allowed = new Set([...Object.values(easings('reduce')), 'linear']);
  let n = 0;
  for (let i = 0; i < r.steps.length; i++) {
    const tr = transitionAt(r, i);
    const { tree, segments } = stageTree(tr, {});
    const fake = new FakeTimeline();
    const elements = new Map<string, Animatable>();
    walk(tree, (node) => {
      const id = attr(node, 'data-id');
      if (id !== undefined) elements.set(id, fake.element());
    });
    for (const s of motionSpecs(tr, {}, segments, elements))
      for (const k of s.keyframes)
        if (k.easing !== undefined) {
          assert.ok(allowed.has(k.easing), k.easing);
          n++;
        }
  }
  assert.ok(n > 0);
});

void test('12. "no fill" is the card colour', () => {
  assert.match(rule('.ls-packet--ghost .ls-packet__shape'), /fill: var\(--ls-color-card\)/);
  assert.match(rule('.ls-packet--failed .ls-packet__shape'), /fill: var\(--ls-color-card\)/);
  assert.match(rule('.ls-packet--waiting .ls-packet__shape'), /fill: var\(--ls-color-card\)/);
  assert.match(rule('.ls-packet--waiting .ls-packet__label'), /fill: var\(--ls-color-waiting\)/);
  assert.match(rule('.ls-scene[data-theme]'), /background-color: var\(--ls-color-canvas\)/);
  assert.doesNotMatch(css, /fill: transparent/);
});

void test('13. the hold marker stays ink, in brackets', () => {
  assert.match(rule('.ls-amount.ls-hold'), /fill: var\(--ls-color-ink\)/);
  const tree = sceneTree(frameAt(named(all, 'faulted'), 2));
  const hold = find(tree, byClass('ls-hold'))[0];
  assert.ok(hold?.text);
  assert.match(hold.text, /^\[.*\]$/);
});

void test('rows and legs with an accessible name are groups', () => {
  const b1 = named(all, 'b1');
  const tree = sceneTree(frameAt(b1, b1.steps.length));
  const labelled = find(
    tree,
    (n) => n.tag === 'g' && attr(n, 'aria-label') !== undefined && n !== tree,
  );
  assert.ok(labelled.length > 0);
  for (const g of labelled) assert.equal(attr(g, 'role'), 'group');
});

void test('scene frames carry no opacity attribute (dimming is by token)', () => {
  for (const c of all)
    for (let p = 0; p < c.timeline.frames.length; p++)
      assert.doesNotMatch(renderFrameSvg(frameAt(c.timeline, p)), /opacity=/);
});
