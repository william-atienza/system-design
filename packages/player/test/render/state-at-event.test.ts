// A node shows a new state at its event (P1-144): its outline, its name for a screen reader and its
// chip change in one frame. Before the event, the node is as the step found it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSvgRenderer } from '../../src/render/svg/renderer.ts';
import type { PatchDocument } from '../../src/render/svg/patch.ts';
import { FakeDocument, FakeElement, normalise } from './fake-dom.ts';
import { cases, frameAt, transitionAt } from './cases.ts';

interface Running {
  readonly end: number;
  readonly play: { onfinish?: () => void; playState?: string };
}

function mount() {
  const host = new FakeElement('http://www.w3.org/1999/xhtml', 'div');
  const renderer = createSvgRenderer({
    document: new FakeDocument() as unknown as PatchDocument,
    host: host as unknown as Element,
    effects: null,
  });
  const find = (id: string, el: FakeElement = host): FakeElement | undefined => {
    if (el.getAttribute('data-id') === id) return el;
    for (const k of el.kids) {
      const found = find(id, k);
      if (found) return found;
    }
    return undefined;
  };
  return { renderer, host, find };
}
type Mount = ReturnType<typeof mount>;

/** The intents that change the state of a node. */
const TURN = /^(chip|timeout)$/;

/** What a node shows, and what a screen reader reads. */
const look = (m: Mount, node: string) => {
  const el = m.find(`node:${node}`);
  assert.ok(el);
  const role = /ls-role--(\S+)/.exec(el.getAttribute('class') ?? '')?.[1];
  return `${role ?? ''} | ${el.getAttribute('aria-label') ?? ''}`;
};

/** Put a step on the scene and start its animations, which end when `to` reaches their time. */
function start(m: Mount, c: ReturnType<typeof cases>[number], i: number) {
  m.renderer.render(frameAt(c.timeline, i));
  const left: Running[] = m.renderer.stage(transitionAt(c.timeline, i)).map((s) => ({
    end: s.timing.delay + s.timing.duration,
    play: s.target.animate([...s.keyframes], { ...s.timing, fill: 'both' }) as Running['play'],
  }));
  left.sort((a, b) => a.end - b.end);
  return (time: number): void => {
    while (left[0] && left[0].end <= time) {
      const { play } = left.shift() as Running;
      play.playState = 'finished';
      play.onfinish?.();
    }
  };
}

void test('full motion: the outline and the name of a node change at the event of its state', () => {
  let changes = 0;
  for (const c of cases())
    for (let i = 0; i < c.timeline.steps.length; i++) {
      const was = mount();
      was.renderer.render(frameAt(c.timeline, i));
      const end = mount();
      end.renderer.render(frameAt(c.timeline, i + 1));
      const m = mount();
      const to = start(m, c, i);
      const turns = (c.timeline.steps[i]?.intents ?? []).filter((n) => TURN.test(n.kind));
      const where = (node: string) => `${c.name} step ${String(i)} ${node}`;
      const name = (target: string) => target.slice('node:'.length);
      const firsts = new Map([...turns].reverse().map((n) => [name(n.target), n.start]));
      for (const [node, time] of [...firsts].sort((a, b) => a[1] - b[1])) {
        if (time === 0) continue;
        to(time - 1);
        assert.equal(look(m, node), look(was, node), `${where(node)}: before`);
      }
      const lasts = new Map(turns.map((n) => [name(n.target), n.start]));
      for (const [node, time] of [...lasts].sort((a, b) => a[1] - b[1])) {
        to(time);
        assert.equal(look(m, node), look(end, node), `${where(node)}: event`);
        changes++;
      }
      // The still of the step's end is the one of a seek, with every attribute.
      const seek = mount();
      for (const r of [m, seek]) r.renderer.render(frameAt(c.timeline, i + 1));
      assert.equal(normalise(m.host.html), normalise(seek.host.html));
    }
  assert.ok(changes > 3, `${String(changes)} changes`);
});

void test('a step that is left before its event gives the frame of a seek', () => {
  for (const c of cases())
    for (let i = 0; i < c.timeline.steps.length; i++) {
      const m = mount();
      start(m, c, i)(0);
      for (const at of [i + 1, i]) {
        const seek = mount();
        for (const r of [m, seek]) r.renderer.render(frameAt(c.timeline, at));
        assert.equal(normalise(m.host.html), normalise(seek.host.html), `${c.name} ${String(i)}`);
      }
    }
});

void test('reduced motion: a node has the state of the step’s end at once', () => {
  let nodes = 0;
  for (const c of cases('reduce'))
    for (let i = 0; i < c.timeline.steps.length; i++) {
      const m = mount();
      start(m, c, i);
      const end = mount();
      end.renderer.render(frameAt(c.timeline, i + 1));
      for (const n of c.timeline.steps[i]?.intents ?? []) {
        if (!TURN.test(n.kind)) continue;
        const node = n.target.slice('node:'.length);
        assert.equal(look(m, node), look(end, node));
        nodes++;
      }
    }
  assert.ok(nodes > 0);
});

void test('a chip that comes or goes in the step is not for a screen reader: the name has the state', () => {
  let old = 0;
  for (const motion of ['full', 'reduce'] as const)
    for (const c of cases(motion))
      for (let i = 0; i < c.timeline.steps.length; i++) {
        const m = mount();
        m.renderer.render(frameAt(c.timeline, i));
        m.renderer.stage(transitionAt(c.timeline, i));
        const turns = new Set(
          (c.timeline.steps[i]?.intents ?? [])
            .filter((n) => TURN.test(n.kind))
            .map((n) => n.target.slice('node:'.length)),
        );
        const walk = (el: FakeElement): void => {
          const id = el.getAttribute('data-id') ?? '';
          const chip = /^((?:old:)*)chip:(.*)$/.exec(id);
          if (chip) {
            const hidden = el.getAttribute('aria-hidden') === 'true';
            assert.equal(hidden, turns.has(chip[2] ?? ''), `${c.name} step ${String(i)} ${id}`);
            if (chip[1]) old++;
          }
          for (const k of el.kids) walk(k);
        };
        walk(m.host);
        // At rest, no chip is hidden.
        m.renderer.render(frameAt(c.timeline, i + 1));
        assert.ok(!/<g class="ls-chip[^>]*aria-hidden/.test(m.host.html));
      }
  assert.ok(old > 0, 'some step has an old chip');
});

void test('a node that starts to compensate in the step has its second outline ready, and the style sheet hides it until then', () => {
  let seen = 0;
  for (const c of cases())
    for (let i = 0; i < c.timeline.steps.length; i++) {
      const tr = transitionAt(c.timeline, i);
      const m = mount();
      const to = start(m, c, i);
      for (const n of tr.step.intents) {
        if (!TURN.test(n.kind)) continue;
        const node = n.target.slice('node:'.length);
        if (tr.after.nodes.get(node)?.chip?.role !== 'compensating') continue;
        const el = m.find(`node:${node}`);
        assert.ok(el);
        assert.ok(el.html.includes('ls-node__inner'));
        to(n.start);
        assert.ok(el.getAttribute('class')?.includes('ls-role--compensating'));
        seen++;
      }
    }
  assert.ok(seen > 0);
});
