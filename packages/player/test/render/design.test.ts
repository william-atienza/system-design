// The design review of #86, one test per item: what the renderer draws and what player.css says
// about it. Colours and dashes come from tokens, so the CSS side checks the token each rule uses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderFrameSvg } from '../../src/render/svg/renderer.ts';
import { sceneTree } from '../../src/render/svg/scene.ts';
import { motionSpecs, stageTree } from '../../src/render/svg/motion.ts';
import { attr, walk, type VNode } from '../../src/render/svg/vtree.ts';
import { litShare } from '../../src/render/svg/edge.ts';
import { makeContext } from '../../src/render/svg/context.ts';
import {
  CHIP_GLYPH_GAP,
  CHIP_HANG_INSET,
  CHIP_HEIGHT,
  CHIP_PADDING_X,
  GLYPH_SIZE,
  MONO_CHAR_WIDTH,
  NODE_PLATE_OFFSET,
  SCENE_SCALE_MIN,
} from '../../src/render/svg/constants.ts';
import { easings } from '../../src/scheduler/motion.ts';
import type { Animatable } from '../../src/anim/driver.ts';
import { FakeTimeline } from '../helpers.ts';
import { cases, frameAt, mirrored, transitionAt } from './cases.ts';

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
  // NEP-16, PAL-16: every rail has its bed and a muted line, and an idle one has no lit line.
  for (const e of edges) {
    assert.ok(classOf(e.children[0] ?? e).includes('ls-edge__bed'), 'the bed is under the line');
    assert.equal(find(e, byClass('ls-edge__lit')).length, 0);
  }
  assert.match(rule('.ls-edge__bed'), /stroke: var\(--ls-color-rule\)/);
  assert.match(rule('.ls-edge__bed'), /stroke-width: var\(--ls-stroke-bed\)/);
  assert.match(rule('.ls-edge__line'), /stroke: var\(--ls-color-muted\)/);
  assert.match(rule('.ls-edge__arrow'), /fill: var\(--ls-color-muted\)/);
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
  // The one opacity of player.css is the texture of a zone band (ID-11).
  assert.match(rule('.ls-zone__band'), /opacity: 0\.55/);
  assert.equal(css.match(/opacity/g)?.length, 1, 'nothing else in player.css uses opacity');
  // Nor does dimming change geometry or line style: only a node's outline gets thinner, and its
  // plate goes (PAL-12).
  for (const m of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const selector = (m[1] ?? '').trim();
    if (!selector.includes('.ls-dim')) continue;
    assert.doesNotMatch(m[2] ?? '', /stroke-dasharray/, selector);
    if (selector !== '.ls-dim > .ls-node__box')
      assert.doesNotMatch(m[2] ?? '', /stroke-width/, selector);
  }
  assert.match(rule('.ls-dim > .ls-node__box'), /stroke-width: var\(--ls-stroke-hair\)/);
  assert.match(rule('.ls-dim > .ls-node__plate'), /fill: none/);
  assert.match(rule('.ls-lit > .ls-node__plate'), /fill: var\(--ls-color-ink\)/);
  assert.match(rule('.ls-node__plate'), /fill: var\(--ls-color-rule\)/);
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

void test('6. a rail stays lit until the next step begins, as far as its message has come (NEP-22)', () => {
  for (const list of [all, reduced]) {
    let whole = 0;
    let half = 0;
    for (const name of ['toy', 'b1', 'faulted']) {
      const t = named(list, name);
      for (let p = 1; p < t.frames.length; p++) {
        const frame = frameAt(t, p);
        const ctx = makeContext(frame.spec, frame.state, frame.motion, frame.step, 'ls-', 1);
        for (const e of find(sceneTree(frame), byClass('ls-edge'))) {
          const id = (attr(e, 'data-id') ?? '').slice('edge:'.length);
          const lit = find(e, byClass('ls-edge__lit'));
          const where = `${name} ${t.motion} frame ${String(p)}: ${id}`;
          const cued = classOf(e).some((c) => c.startsWith('ls-role--') || c === 'ls-edge--ghost');
          assert.equal(lit.length, cued ? 1 : 0, `${where}: a lit line where there is a state`);
          if (frame.state.lit.has(`edge:${id}`)) assert.equal(lit.length, 1, `${where} is lit`);
          assert.equal(find(e, byClass('ls-edge__chevrons')).length, lit.length, where);
          if (!lit[0]) continue;
          // The hook of the rail motion (P1-148).
          assert.equal(attr(lit[0], 'data-id'), `lit:${id}`);
          const edge = frame.spec.edges.find((x) => x.id === id);
          assert.ok(edge);
          const share = litShare(ctx, edge);
          const reached = find(e, byClass('ls-edge__arrow--lit')).length === 1;
          assert.equal(reached, share === 1, `${where}: the arrowhead has its line's colour`);
          if (share === 1) whole++;
          else half++;
        }
      }
    }
    assert.ok(whole > 0 && half > 0, `${String(whole)} whole, ${String(half)} half`);
  }
  // A dropped message keeps its half in the failed colour.
  const drop = sceneTree(frameAt(named(all, 'faulted'), 4));
  const rail = find(drop, (n) => attr(n, 'data-id') === 'edge:api-to-broker')[0];
  assert.ok(rail && classOf(rail).includes('ls-role--failed'));
  const r = makeContext(
    named(all, 'faulted').spec,
    frameAt(named(all, 'faulted'), 4).state,
    'full',
    null,
    'ls-',
    1,
  ).routes.get('api-to-broker');
  const [lit] = find(rail, byClass('ls-edge__lit'));
  assert.ok(r && lit);
  assert.match(attr(lit, 'd') ?? '', new RegExp(`L${String(r.mid.x)},${String(r.mid.y)}$`));
});

void test('7. a compensating message has a back-arrow tag and its edge a back-arrow badge', () => {
  const tree = sceneTree(frameAt(named(all, 'faulted'), 6));
  const packet = find(tree, byClass('ls-packet--compensating'))[0];
  assert.ok(packet);
  assert.ok(find(packet, byClass('ls-tag--back')).length === 1);
  const edge = find(tree, (n) => attr(n, 'data-id') === 'edge:api-to-wallets')[0];
  assert.ok(edge && classOf(edge).includes('ls-role--compensating'));
  // ID-4: rail badges are above every rail.
  const badge = find(tree, (n) => attr(n, 'data-id') === 'badge:api-to-wallets')[0];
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
  for (const cls of ['ls-edge__arrow', 'ls-node__content', 'ls-zone__label']) {
    assert.ok(sprites(cls).length > 0, cls);
    for (const t of sprites(cls)) assert.match(t, /scale\(1\.389\)/, cls);
  }
  // NEP-7a, ID-24: the chip hangs by half its height, 10 px inside the right side, and the plate
  // lies 4 px lower, at every scale.
  for (const scale of [SCENE_SCALE_MIN, 0.8, 1]) {
    const tree = sceneTree(frameAt(b1, b1.steps.length), { scale });
    const chips = find(tree, byClass('ls-chip'));
    assert.ok(chips.length > 0);
    for (const node of find(tree, byClass('ls-node'))) {
      const box = node.children.find(byClass('ls-node__box'));
      const plate = node.children.find(byClass('ls-node__plate'));
      assert.ok(box && plate);
      assert.ok(Math.abs(Number(attr(plate, 'y')) * scale - NODE_PLATE_OFFSET) < 0.01);
      const chip = find(node, byClass('ls-chip'))[0];
      if (!chip) continue;
      const [, x = '', y = ''] =
        /translate\(([-\d.]+) ([-\d.]+)\)/.exec(attr(chip, 'transform') ?? '') ?? [];
      const width = Number(attr(chip.children[0] ?? chip, 'width'));
      const right = Number(attr(box, 'width')) * scale - (Number(x) + width);
      assert.ok(Math.abs(right - CHIP_HANG_INSET) < 0.02, `scale ${String(scale)}`);
      assert.equal(Number(y), -CHIP_HEIGHT / 2);
    }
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

void test('14. a touched row has the mark and its glyph, for one step only (NEP-15a, PAL-19)', () => {
  let marks = 0;
  for (const name of ['b1', 'faulted']) {
    const t = named(all, name);
    for (let p = 0; p < t.frames.length; p++) {
      const frame = frameAt(t, p);
      const tree = sceneTree(frame);
      for (const node of find(tree, byClass('ls-node')))
        for (const row of find(node, byClass('ls-row'))) {
          if (find(row, byClass('ls-row__mark')).length === 0) continue;
          marks++;
          assert.ok(!classOf(node).includes('ls-dim'), 'no mark on a dimmed node (PAL-18)');
          assert.equal(find(row, byClass('ls-table__glyph')).length, 1, 'never the mark alone');
        }
      const touched = [...frame.state.rows.values()].flat().filter((r) => r.glyph !== null).length;
      const fresh = [...frame.state.journal.values()].flat().filter((l) => l.fresh).length;
      assert.equal(find(tree, byClass('ls-row__mark')).length, touched + fresh);
    }
  }
  assert.ok(marks > 0);
  assert.match(rule('.ls-row__mark'), /fill: var\(--ls-color-mark\)/);
  assert.match(rule('.ls-row__mark ~ .ls-table__cell'), /fill: var\(--ls-color-ink\)/);
});

void test('15. bands under the second and fourth zones, a label at the right edge of each (ID-11, ID-12)', () => {
  const frame = frameAt(named(all, 'b1'), 0);
  const tree = sceneTree(frame);
  const bands = find(tree, byClass('ls-zone__band'));
  assert.equal(bands.length, Math.floor(frame.spec.zones.length / 2));
  for (const b of bands) assert.equal(attr(b, 'width'), '1200');
  const rules = find(tree, byClass('ls-zone__rule')).map((r) => Number(attr(r, 'y1')));
  assert.equal(rules.length, frame.spec.zones.length - 1);
  assert.equal(Number(attr(bands[0] ?? tree, 'y')), rules[0]);
  const labels = find(tree, byClass('ls-zone__label'));
  assert.deepEqual(
    labels.map((l) => attr(l, 'transform')),
    [0, ...rules].map((y) => `translate(1200 ${String(y)})`),
  );
  assert.match(rule('.ls-zone__label'), /text-anchor: end/);
  assert.match(rule('.ls-zone__rule'), /stroke-dasharray: var\(--ls-dash-zone\)/);
});

void test('a zone with no height has no band (the hero of the home page)', () => {
  const frame = frameAt(named(all, 'b1'), 0);
  const [first, second, ...rest] = frame.spec.zones;
  assert.ok(first && second && rest[0]);
  // The second zone is now below the third, so it would end above its own start.
  const nodes = frame.spec.nodes.map((n) => (n.zone === second.id ? { ...n, y: 640 } : n));
  const tree = sceneTree({ ...frame, spec: { ...frame.spec, nodes } });
  const bands = find(tree, byClass('ls-zone__band'));
  assert.equal(bands.length, Math.floor(frame.spec.zones.length / 2) - 1);
  for (const b of bands) assert.ok(Number(attr(b, 'height')) > 0);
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

void test('the chevron of a slip points to its leading end (NEP-23)', () => {
  let left = 0;
  let right = 0;
  for (const c of reduced)
    for (let p = 0; p <= c.timeline.steps.length; p++) {
      const shown = frameAt(c.timeline, p);
      for (const { spec, state: own, ...rest } of [shown, mirrored(shown)]) {
        // A long label has no chevron, so each packet has a short one here.
        const short = [...own.packets].map(([id, q]) => [id, { ...q, label: 'PAY' }] as const);
        const state = { ...own, packets: new Map(short) };
        const { routes } = makeContext(spec, state, 'reduce', null, 'ls-', 1);
        const tree = sceneTree({ spec, state, ...rest });
        for (const packet of state.packets.values()) {
          const drawn = find(tree, (n) => attr(n, 'data-id') === `packet:${packet.id}`)[0];
          const glyph = drawn && find(drawn, byClass('ls-packet__glyph'))[0];
          const points = routes.get(packet.edge)?.points;
          if (!glyph || !points || !String(attr(glyph, 'href')).endsWith('glyph-chevron')) continue;
          // Every route that this check meets keeps one sign of x from its start to its end.
          const dx = (points.at(-1)?.x ?? 0) - (points[0]?.x ?? 0);
          const transform = attr(glyph, 'transform');
          assert.equal(transform, dx < 0 ? 'scale(-1 1)' : undefined, `${c.name} ${packet.id}`);
          // Mirrored or not, the glyph stands at the left of the label.
          const x = Number(attr(glyph, 'x'));
          assert.ok((dx < 0 ? -x - 12 : x) < 0, `${c.name} ${packet.id}: left of the label`);
          if (dx < 0) left++;
          else right++;
        }
      }
    }
  assert.ok(left > 0 && right > 0, `${String(left)} to the left, ${String(right)} to the right`);
});
