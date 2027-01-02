// What fades out leaves the scene when its fade ends (P1-148, PERF-1), and no element that a fade
// took away is missed: not later in its step, and not in the next one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSvgRenderer, type SvgRenderer } from '../../src/render/svg/renderer.ts';
import { motionKeyframes, stageTree } from '../../src/render/svg/motion.ts';
import { attr, walk } from '../../src/render/svg/vtree.ts';
import type { PatchDocument } from '../../src/render/svg/patch.ts';
import type { MotionSpec } from '../../src/render/renderer.ts';
import { reduceSpecs } from '../../src/a11y/reduced-driver.ts';
import { FakeDocument, FakeElement, normalise } from './fake-dom.ts';
import { cases, frameAt, transitionAt } from './cases.ts';

interface Fade {
  onfinish?: () => void;
  playState?: string;
}

function mount(): { renderer: SvgRenderer; host: FakeElement } {
  const host = new FakeElement('http://www.w3.org/1999/xhtml', 'div');
  const renderer = createSvgRenderer({
    document: new FakeDocument() as unknown as PatchDocument,
    host: host as unknown as Element,
    effects: null,
  });
  return { renderer, host };
}

/** Start a step's animations, as the driver does; each handle has what the renderer waits for. */
const start = (specs: readonly MotionSpec[]): Fade[] =>
  specs.map(
    (s) => s.target.animate([...s.keyframes], { ...s.timing, fill: 'both' }) as unknown as Fade,
  );

const count = (el: FakeElement): number => el.kids.reduce((n, k) => n + count(k), 1);

for (const motion of ['full', 'reduce'] as const) {
  void test(`what fades out leaves, and each later frame is that of a new renderer (${motion})`, () => {
    let left = 0;
    for (const c of cases(motion)) {
      const used = mount();
      used.renderer.render(frameAt(c.timeline, 0));
      for (let i = 0; i < c.timeline.steps.length; i++) {
        const tr = transitionAt(c.timeline, i);
        const prepared = used.renderer.prepare?.(tr);
        while (prepared?.advance());
        const specs = used.renderer.stage(tr, prepared);
        const where = `${c.name} step ${String(i)}`;
        const fresh = mount();
        fresh.renderer.render(frameAt(c.timeline, i));
        fresh.renderer.stage(tr);
        assert.equal(normalise(used.host.html), normalise(fresh.host.html), `${where}: the stage`);
        const before = count(used.host);
        const fades = start(motion === 'reduce' ? reduceSpecs(specs) : specs);
        for (const f of fades) {
          f.playState = 'finished';
          f.onfinish?.();
        }
        left += before - count(used.host);
        // Every second step goes straight to the next stage, as continuous play does.
        if (i % 2 === 0) continue;
        used.renderer.render(frameAt(c.timeline, i + 1));
        fresh.renderer.render(frameAt(c.timeline, i + 1));
        assert.equal(normalise(used.host.html), normalise(fresh.host.html), `${where}: the end`);
      }
    }
    assert.ok(left > 0, 'some element left');
  });

  void test(`no element comes back in its step after it fades out (${motion})`, () => {
    for (const c of cases(motion))
      for (let i = 0; i < c.timeline.steps.length; i++) {
        const tr = transitionAt(c.timeline, i);
        for (const a of motionKeyframes(tr, {}, stageTree(tr, {}).segments)) {
          const values = a.keyframes.flatMap((k) => (k.opacity === undefined ? [] : [k.opacity]));
          const gone = values.findIndex((v, n) => v === 0 && (values[n - 1] ?? 0) > 0);
          if (gone >= 0) assert.ok(!values.slice(gone).some((v) => v > 0), `${c.name} ${a.id}`);
        }
      }
  });
}

void test('a fade that the driver cancelled takes nothing away: the next step can use the element', () => {
  for (const c of cases()) {
    const m = mount();
    for (let i = 0; i < c.timeline.steps.length; i++) {
      m.renderer.render(frameAt(c.timeline, i));
      const fades = start(m.renderer.stage(transitionAt(c.timeline, i)));
      const { html } = m.host;
      for (const f of fades) {
        f.playState = 'idle';
        f.onfinish?.();
      }
      assert.equal(m.host.html, html);
    }
  }
});

void test('an old row is hidden from a screen reader, and the row of the end is not', () => {
  let old = 0;
  for (const c of cases())
    for (let i = 0; i < c.timeline.steps.length; i++) {
      const { tree } = stageTree(transitionAt(c.timeline, i), {});
      let hidden = 0;
      walk(tree, (n) => {
        // The chips of a node that changes have their own test (state-at-event.test.ts).
        if (attr(n, 'aria-hidden') === 'true' && !attr(n, 'data-id')?.includes('chip:'))
          walk(n, (k) => {
            const id = attr(k, 'data-id');
            if (id === undefined) return;
            assert.match(id, /^(old:)+row:/);
            hidden++;
          });
      });
      let all = 0;
      walk(tree, (n) => {
        if (/^(old:)+row:/.test(attr(n, 'data-id') ?? '')) all++;
      });
      assert.equal(hidden, all);
      old += all;
    }
  assert.ok(old > 0, 'some step has an old row');
});
