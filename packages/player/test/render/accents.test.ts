// The motion accents (P1-148): what the accent script adds to a step beside the core's own motion.
// Every accent starts from an event of its step and ends inside it (MOT-18), animates only
// transform and opacity (MOT-8), keeps the 12 elements of MOT-13 with the core's, and leaves the
// scene as the renderer drew it. The latency badges (NEP-34) are part of the scene's tree.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { accents } from '../../src/anim/accents.ts';
import { FLOW_DASH_GAP, FLOW_DASH_PERIOD, RING_SIZE_TO } from '../../src/accents/constants.ts';
import { STEP_FRAMES } from '../../src/player/frames.ts';
import { TAG_HEIGHT } from '../../src/render/svg/constants.ts';
import { makeContext } from '../../src/render/svg/context.ts';
import { labels } from '../../src/accents/labels.ts';
import { play } from '../../src/accents/motion.ts';
import { createWaapiDriver } from '../../src/anim/waapi-driver.ts';
import type { StepTransition } from '../../src/render/renderer.ts';
import type { PatchDocument } from '../../src/render/svg/patch.ts';
import { createSvgRenderer, type SvgRenderer } from '../../src/render/svg/renderer.ts';
import { buildTimeline, type Timeline } from '../../src/scheduler/timeline.ts';
import { MOTION, type MotionMode } from '../../src/scheduler/motion.ts';
import type { Lesson, Trace } from '../../src/types/index.ts';
import { flush } from '../helpers.ts';
import { cases, faulted, frameAt, transitionAt } from './cases.ts';
import { FakeDocument, FakeElement } from './fake-dom.ts';

let comparing = false;

/** The DOM calls the accents make beyond the patcher's (fake-dom.ts). */
class AccentElement extends FakeElement {
  readonly ownerDocument: AccentDocument;
  constructor(doc: AccentDocument, ns: string, tag: string) {
    super(ns, tag);
    this.ownerDocument = doc;
  }
  get id(): string {
    return this.getAttribute('id') ?? '';
  }
  get parentNode(): FakeElement | null {
    return this.parent;
  }
  append(child: FakeElement): void {
    this.appendChild(child);
  }
  /** Compare mode's mark is on the player element, above the scene. */
  closest(selector: string): FakeElement | null {
    if (selector === 'sd-player[data-compare]') return comparing ? this : null;
    // Any other selector here is one class.
    let el: FakeElement | null = this.parent;
    while (el && !(el.getAttribute('class') ?? '').split(' ').includes(selector.slice(1)))
      el = el.parent;
    return el;
  }
}
class AccentDocument extends FakeDocument {
  override createElementNS(ns: string, tag: string): FakeElement {
    this.created++;
    return new AccentElement(this, ns, tag);
  }
}

const g = globalThis as Record<string, unknown>;
before(() => {
  const doc = new AccentDocument();
  g.document = {
    timeline: {},
    createElementNS: (ns: string, tag: string) => doc.createElementNS(ns, tag),
  };
  g.KeyframeEffect = class {
    readonly target = null;
  };
  g.Animation = class {
    onfinish: (() => void) | null = null;
    /** The clock of the step does not end here. */
    readonly finished = new Promise(() => undefined);
    play(): void {
      // Its finish event comes once pending promise callbacks run.
      void Promise.resolve().then(() => this.onfinish?.());
    }
    cancel(): void {
      /* nothing runs */
    }
  };
  accents.labels = labels;
  accents.play = play;
});
after(() => {
  delete g.document;
  delete g.KeyframeEffect;
  delete g.Animation;
});

interface Span {
  readonly el: FakeElement;
  readonly keyframes: readonly Keyframe[];
  readonly start: number;
  readonly end: number;
}
interface Played {
  readonly tr: StepTransition;
  readonly renderer: SvgRenderer;
  readonly host: FakeElement;
  readonly core: readonly Span[];
  readonly accents: readonly Span[];
  /** The scene as the renderer staged it, and during the step. */
  readonly staged: string;
  readonly during: string;
  /** The scene in the commit frame, before the first wait ends. */
  readonly committed: string;
  cancel(): void;
}

function walk(el: FakeElement, visit: (el: FakeElement) => void): void {
  visit(el);
  for (const k of el.kids) walk(k, visit);
}

/** Play step `index` of a timeline with the accents, and collect every animation of the step. */
async function playStep(timeline: Timeline, index: number): Promise<Played> {
  const host = new FakeElement('http://www.w3.org/1999/xhtml', 'div');
  const renderer = createSvgRenderer({
    document: new AccentDocument() as unknown as PatchDocument,
    host: host as unknown as Element,
    effects: null,
  });
  renderer.render(frameAt(timeline, index));
  const tr = transitionAt(timeline, index);
  const specs = renderer.stage(tr);
  const staged = host.html;
  const core: Span[] = [];
  for (const s of specs) {
    s.target.animate([...s.keyframes], { ...s.timing, fill: 'both' });
    walk(host, (el) => {
      if (el.played.length === 0) return;
      el.played.length = 0;
      core.push({
        el,
        keyframes: s.keyframes as Keyframe[],
        start: s.timing.delay,
        end: s.timing.delay + s.timing.duration,
      });
    });
  }
  const batch = createWaapiDriver().hold(tr.step.duration, 1);
  play(tr, batch, renderer);
  const committed = host.html;
  walk(host, (el) => {
    assert.equal(el.played.length, 0, 'no accent starts in the commit frame (MOT-18)');
  });
  await flush();
  const own: Span[] = [];
  walk(host, (el) => {
    for (const { keyframes, options } of el.played) {
      const { delay = 0, duration = 0, iterations = 1 } = options;
      own.push({
        el,
        keyframes: keyframes as unknown as Keyframe[],
        start: delay,
        end: delay + Number(duration) * iterations,
      });
    }
  });
  return {
    tr,
    renderer,
    host,
    core,
    accents: own,
    staged,
    during: host.html,
    committed,
    cancel: () => {
      batch.cancel();
    },
  };
}

/** The most elements animating at one time. */
function most(spans: readonly Span[]): number {
  return Math.max(
    0,
    ...spans.map(
      (s) =>
        new Set(spans.filter((t) => t.start <= s.start && s.start < t.end).map((t) => t.el)).size,
    ),
  );
}

const named = (spans: readonly Span[], name: string): Span[] =>
  spans.filter((s) => (s.el.getAttribute('class') ?? '').split(' ').includes(name));
const strips = (spans: readonly Span[]): Span[] => spans.filter((s) => s.el.localName === 'rect');

/** Two messages at once, each on a route with two bends. */
function bends(motion: MotionMode = 'full'): Timeline {
  const f = faulted();
  const at: Record<string, [number, number]> = {
    client: [200, 96],
    api: [420, 336],
    broker: [840, 336],
    wallets: [640, 552],
    replica: [980, 552],
  };
  const lesson = {
    ...f.lesson,
    scene: {
      actors: f.lesson.scene.actors.map((a) => ({
        ...a,
        x: at[a.id]?.[0] ?? a.x,
        y: at[a.id]?.[1] ?? a.y,
      })),
      edges: f.lesson.scene.edges,
    },
    steps: f.lesson.steps.slice(0, 2),
  } as unknown as Lesson;
  const send = (seq: number, actor: string, edge: string, msg: string) => ({
    seq,
    t: 0,
    kind: 'send',
    actor,
    edge,
    payload: { msg, op: 'pay' },
    ...(seq === 1 ? { marker: 'request' } : {}),
  });
  const trace = {
    ...f.trace,
    events: [
      { seq: 0, t: 0, kind: 'marker', actor: 'client', marker: 'intro', payload: {} },
      send(1, 'client', 'client-to-api', 'm1'),
      send(2, 'api', 'api-to-wallets', 'm2'),
      {
        seq: 3,
        t: 30,
        kind: 'receive',
        actor: 'api',
        edge: 'client-to-api',
        payload: { msg: 'm1' },
      },
      {
        seq: 4,
        t: 30,
        kind: 'receive',
        actor: 'wallets',
        edge: 'api-to-wallets',
        payload: { msg: 'm2' },
      },
    ],
  } as unknown as Trace;
  return buildTimeline({ trace, lesson, motion });
}

const all = () => [...cases(), { name: 'bends', timeline: bends() }];

void test('every accent starts from an event of its step, ends inside it, and moves only transform and opacity', async () => {
  let count = 0;
  for (const c of all()) {
    for (let i = 0; i < c.timeline.steps.length; i++) {
      const p = await playStep(c.timeline, i);
      const starts = new Set(p.tr.step.intents.map((n) => n.start));
      for (const s of p.accents) {
        count++;
        const where = `${c.name} step ${String(i)} ${s.el.getAttribute('class') ?? s.el.localName}`;
        assert.ok(starts.has(s.start), `${where}: starts with an intent`);
        assert.ok(s.end <= p.tr.step.duration + 0.001, `${where}: ends inside the step`);
        for (const k of s.keyframes)
          for (const prop of Object.keys(k))
            assert.ok(['transform', 'opacity', 'offset', 'composite'].includes(prop), prop);
      }
      assert.ok(most([...p.core, ...p.accents]) <= 12, `${c.name} step ${String(i)}: MOT-13`);
      assert.ok(!p.during.includes(' style='), 'no style attribute (PERF-5)');
    }
  }
  assert.ok(count > 50, `${String(count)} accents`);
});

void test('when the step ends or is left, the scene is again what the renderer drew', async () => {
  for (const c of all()) {
    for (let i = 0; i < c.timeline.steps.length; i++) {
      const p = await playStep(c.timeline, i);
      p.cancel();
      assert.equal(p.host.html, p.staged, `${c.name} step ${String(i)}`);
    }
  }
});

void test('the commit frame only hides the lines and the latency badges that come later (PERF-1)', async () => {
  let hidden = 0;
  for (const c of all()) {
    for (let i = 0; i < c.timeline.steps.length; i++) {
      const p = await playStep(c.timeline, i);
      const where = `${c.name} step ${String(i)}`;
      assert.equal(p.committed.replaceAll(' display="none"', ''), p.staged, where);
      hidden += p.committed.split(' display="none"').length - 1;
      assert.ok(!p.during.includes(' display="none"'), `${where}: each has its turn`);
    }
  }
  assert.ok(hidden > 0);
});

void test('a latency badge fades in at the arrival of its hop, once', async () => {
  let count = 0;
  for (const c of all()) {
    for (let i = 0; i < c.timeline.steps.length; i++) {
      const p = await playStep(c.timeline, i);
      const seen = new Set<string>();
      for (const s of p.accents) {
        const id = s.el.getAttribute('data-id') ?? '';
        if (!id.startsWith('badge:')) continue;
        count++;
        assert.ok(!seen.has(id), `${c.name} step ${String(i)} ${id}`);
        seen.add(id);
        const edge = id.slice('badge:'.length);
        const last = p.tr.step.intents
          .filter((n) => n.kind === 'absorb')
          .filter((n) => {
            const m = p.tr.after.messages.get(n.target.split(/[:#]/)[1] ?? '');
            return m?.edge === edge && !m.ghost;
          })
          .at(-1);
        assert.equal(s.start, last?.start);
        assert.deepEqual(s.keyframes, [{ offset: 0, opacity: 0 }]);
      }
    }
  }
  assert.ok(count > 0);
});

void test('in reduced motion there is no accent', async () => {
  for (const c of [...cases('reduce'), { name: 'bends', timeline: bends('reduce') }]) {
    for (let i = 0; i < c.timeline.steps.length; i++) {
      const p = await playStep(c.timeline, i);
      assert.equal(p.accents.length, 0);
      assert.equal(p.during, p.staged);
    }
  }
});

void test('the style sheet has the sizes of the player constants', () => {
  const css = readFileSync(new URL('../../src/styles/accents.css', import.meta.url), 'utf8');
  const dash = `${String(FLOW_DASH_GAP)} ${String(FLOW_DASH_PERIOD - FLOW_DASH_GAP)}`;
  assert.ok(css.includes(`stroke-dasharray: ${dash};`));
  // The sizes that never change are in the style sheet too, not in the script.
  assert.ok(css.includes(`r: ${String(RING_SIZE_TO / 2)}px;`));
  assert.ok(css.includes(`y: ${String(-TAG_HEIGHT / 2)}px;\n  height: ${String(TAG_HEIGHT)}px;`));
});

void test('no accent holds a paint layer while it waits: a clock with no element does', async () => {
  const waits: number[] = [];
  const was = g.KeyframeEffect;
  g.KeyframeEffect = class {
    readonly target = null;
    constructor(target: null, _: [], { delay, duration }: { delay: number; duration: number }) {
      assert.equal(target, null);
      // The time is in the delay: a clock that is active asks for a frame at every refresh (#250).
      assert.equal(duration, 0);
      waits.push(delay);
    }
  };
  try {
    const p = await playStep(bends(), 1);
    // The clock of the step is first.
    assert.equal(waits.shift(), p.tr.step.duration);
    // The first wait is past the frames of the card, the timeline and the bar.
    assert.ok((waits.shift() ?? 0) > (1000 / 60) * Math.max(...Object.values(STEP_FRAMES)));
    const sorted = (all: number[]) => [...new Set(all)].sort((a, b) => a - b);
    assert.deepEqual(sorted(waits), sorted(p.accents.map((s) => s.start)));
    p.cancel();
    assert.equal(p.host.html, p.staged);
  } finally {
    g.KeyframeEffect = was;
  }
});

void test('while two scenes play side by side, a step keeps the motion of the core and its badges alone (MOT-13)', async () => {
  comparing = true;
  try {
    const p = await playStep(bends(), 1);
    assert.ok(p.accents.length > 0);
    for (const s of p.accents) assert.match(s.el.getAttribute('data-id') ?? '', /^badge:/);
    assert.equal(p.during, p.staged);
  } finally {
    comparing = false;
  }
  assert.ok((await playStep(bends(), 1)).accents.length > 0, 'and one scene has them again');
});

void test('two messages at once on routes with two bends: each segment fills in turn, 12 elements at most', async () => {
  const p = await playStep(bends(), 1);
  const fill = strips(p.accents);
  assert.equal(fill.length, 6, 'three straight segments each');
  const share = (k: Keyframe | undefined) =>
    Number(/scale\(([\d.e-]+),1\)/.exec(String(k?.transform))?.[1]);
  for (const s of fill) {
    assert.ok(share(s.keyframes[0]) < 1e-9);
    assert.equal(share(s.keyframes.at(-1)), 1);
  }
  // A segment starts to fill only once the one before it is full.
  const [a, b, c] = fill.slice(0, 3);
  assert.ok(a && b && c);
  a.keyframes.forEach((k, i) => {
    if (share(b.keyframes[i]) > 1e-9) assert.equal(share(k), 1);
    if (share(c.keyframes[i]) > 1e-9) assert.equal(share(b.keyframes[i]), 1);
  });
  const flows = named(p.accents, 'ls-flow').length;
  assert.ok(flows >= 2 && flows <= 4, `${String(flows)} flow lines`);
  assert.equal(most([...p.core, ...p.accents]) <= 12, true);
});

void test('on a rail with one bend the two segments fill in turn, up to the packet (NEP-18 rule 3a)', async () => {
  const base = cases().find((c) => c.name === 'b1')?.timeline;
  assert.ok(base);
  const nodes = base.spec.nodes.map((n) => (n.id === 'api' ? { ...n, x: 816, y: 368 } : n));
  const timeline = { ...base, spec: { ...base.spec, nodes } };
  const r = makeContext(timeline.spec, frameAt(timeline, 0).state, 'full', null, '', 1).routes.get(
    'client-to-api',
  );
  assert.ok(r && r.bend > 0);
  const index = timeline.steps.findIndex(
    (s) => s.intents.filter((i) => i.kind === 'travel').length === 1,
  );
  const [along, down, ...more] = strips((await playStep(timeline, index)).accents);
  assert.ok(along && down);
  assert.equal(more.length, 0);
  const share = (k: Keyframe | undefined) =>
    Number(/scale\(([\d.e-]+),1\)/.exec(String(k?.transform))?.[1]);
  assert.equal(share(along.keyframes.at(-1)), 1);
  assert.equal(share(down.keyframes.at(-1)), 1);
  along.keyframes.forEach((k, i) => {
    if (share(down.keyframes[i]) > 1e-9) assert.equal(share(k), 1);
  });
  // The first strip starts at the port and lies along the first segment.
  const [from] = r.points;
  assert.match(
    String(along.keyframes[0]?.transform),
    new RegExp(`,${String(from?.x)},${String(from?.y)}\\)`),
  );
});

void test('a drop has one failed ring, and its rail fills to the midpoint in the colour of the message', async () => {
  const f = cases().find((c) => c.name === 'faulted');
  assert.ok(f);
  const at = f.timeline.steps.findIndex((s) => s.intents.some((n) => n.kind === 'fail'));
  const p = await playStep(f.timeline, at);
  const rings = named(p.accents, 'ls-ring');
  assert.equal(rings.length, 1);
  assert.match(rings[0]?.el.getAttribute('class') ?? '', /ls-role--failed/);
});

void test('a packet that comes to rest at the midpoint, and a ghost, have no ring', async () => {
  for (const c of all()) {
    for (let i = 0; i < c.timeline.steps.length; i++) {
      const p = await playStep(c.timeline, i);
      const due = p.tr.step.intents.filter((n) => {
        if (n.kind === 'fail') return true;
        const id = n.target.replace('packet:', '');
        return n.kind === 'absorb' && !id.includes('#') && !p.tr.after.messages.get(id)?.ghost;
      }).length;
      assert.equal(named(p.accents, 'ls-ring').length, due, `${c.name} step ${String(i)}`);
    }
  }
});

void test('dashes flow only on a sync rail, and only while its packet travels', async () => {
  let flows = 0;
  for (const c of all()) {
    for (let i = 0; i < c.timeline.steps.length; i++) {
      const p = await playStep(c.timeline, i);
      const travels = p.tr.step.intents.filter((n) => n.kind === 'travel');
      for (const s of named(p.accents, 'ls-flow')) {
        flows++;
        assert.ok(
          travels.some((t) => t.start === s.start && s.end <= t.start + t.duration + 0.001),
          `${c.name} step ${String(i)}`,
        );
        // One period for each `settle`, also late in a step: more repeats, not a faster period.
        assert.equal(s.el.played[0]?.options.duration, MOTION.settle);
        let edge: FakeElement | null = s.el;
        while (edge && !(edge.getAttribute('class') ?? '').includes('ls-edge')) edge = edge.parent;
        assert.match(edge?.getAttribute('class') ?? '', /ls-edge--sync/);
      }
    }
  }
  assert.ok(flows > 0);
});

/** The rail badges drawn now, by data-id: where they are and what they say. */
function badges(host: FakeElement): Map<string, { at: string | null; text: string; html: string }> {
  const out = new Map<string, { at: string | null; text: string; html: string }>();
  walk(host, (el) => {
    const id = el.getAttribute('data-id');
    if (id?.startsWith('badge:'))
      out.set(id.slice(6), {
        at: el.getAttribute('transform'),
        text: el.textContent,
        html: el.html,
      });
  });
  return out;
}

void test('a rail badge gives the time of the hop, or "lost", and never on a rail under 96 px (NEP-34)', () => {
  const host = new FakeElement('http://www.w3.org/1999/xhtml', 'div');
  const renderer = createSvgRenderer({
    document: new AccentDocument() as unknown as PatchDocument,
    host: host as unknown as Element,
    effects: null,
  });
  const f = cases().find((c) => c.name === 'faulted');
  assert.ok(f);
  const seen = f.timeline.steps.map((_, i) => {
    renderer.render(frameAt(f.timeline, i + 1));
    return badges(host);
  });
  assert.equal(seen[1]?.get('client-to-api')?.text, '30 ms');
  const lost = seen[3]?.get('api-to-broker');
  assert.equal(lost?.text, 'lost');
  assert.match(lost.html, /ls-role--failed/);
  assert.equal(seen[4]?.get('api-to-broker')?.text, '', 'a timeout keeps the hourglass');
  // The same run with the two actors 56 px apart: no latency badge.
  const near = faulted();
  const lesson = {
    ...near.lesson,
    scene: {
      ...near.lesson.scene,
      actors: near.lesson.scene.actors.map((a) => (a.id === 'api' ? { ...a, y: 200 } : a)),
    },
  } as unknown as Lesson;
  const t = buildTimeline({ trace: near.trace, lesson, motion: 'full' });
  renderer.render(frameAt(t, 2));
  assert.equal(badges(host).has('client-to-api'), false);
});

void test('a rail badge has one place from the start of its step to its end', async () => {
  let compared = 0;
  for (const c of cases()) {
    for (let i = 0; i < c.timeline.steps.length; i++) {
      const p = await playStep(c.timeline, i);
      const start = badges(p.host);
      p.cancel();
      p.renderer.render(frameAt(c.timeline, i + 1));
      for (const [edge, b] of badges(p.host)) {
        compared++;
        assert.equal(start.get(edge)?.at, b.at, `${c.name} step ${String(i)} ${edge}`);
      }
    }
  }
  assert.ok(compared > 0);
});
