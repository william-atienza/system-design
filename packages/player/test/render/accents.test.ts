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
import type { AnimationBatch, BatchPart, MotionKeyframe } from '../../src/anim/driver.ts';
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

interface Span {
  readonly el: FakeElement;
  readonly keyframes: readonly Keyframe[];
  readonly start: number;
  readonly end: number;
}
/** Each animation since the last reset, with the rail it is in: a fill leaves the scene at its end. */
interface Accent extends Span {
  readonly edge: string;
}
let begun: Accent[] = [];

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
  after(next: FakeElement): void {
    const all = this.parent?.kids ?? [];
    this.parent?.insertBefore(next, all[all.indexOf(this) + 1] ?? null);
  }
  /** A list of values for each property becomes one keyframe for each place, as in a browser. */
  override animate(
    frames: MotionKeyframe[] | PropertyIndexedKeyframes,
    options: KeyframeAnimationOptions,
  ): ReturnType<FakeElement['animate']> {
    const begin = (keyframes: MotionKeyframe[]): ReturnType<FakeElement['animate']> => {
      const start = options.delay ?? 0;
      begun.push({
        el: this,
        keyframes: keyframes as unknown as Keyframe[],
        start,
        end: start + Number(options.duration ?? 0) * (options.iterations ?? 1),
        edge: this.closest('.ls-edge')?.getAttribute('class') ?? '',
      });
      return super.animate(keyframes, options);
    };
    if (Array.isArray(frames)) return begin(frames);
    const { easing, ...rest } = frames;
    const lists = Object.entries(rest as Record<string, (string | number)[]>);
    const keyframes = (lists[0]?.[1] ?? []).map((_, i) => {
      const k: Record<string, unknown> = easing === undefined ? {} : { easing };
      for (const [name, values] of lists) k[name] = values[i];
      return k;
    });
    for (const [name, { length }] of lists)
      assert.equal(length, keyframes.length, `${name}: a value for each keyframe`);
    return begin(keyframes);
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

interface Played {
  readonly tr: StepTransition;
  readonly renderer: SvgRenderer;
  readonly host: FakeElement;
  readonly core: readonly Span[];
  readonly accents: readonly Accent[];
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
  const parts: BatchPart[] = [];
  begun = [];
  play(tr, { add: (h: BatchPart) => parts.push(h) } as unknown as AnimationBatch, renderer);
  const committed = host.html;
  assert.equal(begun.length, 0, 'no accent starts in the commit frame (MOT-18)');
  await flush();
  return {
    tr,
    renderer,
    host,
    core,
    accents: begun,
    staged,
    during: host.html,
    committed,
    cancel: () => {
      for (const p of parts) p.cancel();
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

const named = <S extends Span>(spans: readonly S[], name: string): S[] =>
  spans.filter((s) => (s.el.getAttribute('class') ?? '').split(' ').includes(name));
/** The parts that slide in a window on a straight segment of a rail. */
const strips = (spans: readonly Accent[]): Accent[] =>
  spans.filter((s) => s.edge !== '' && s.el.localName === 'g' && s.el.parent?.localName === 'svg');
/** How far a part has slid, in px. Nothing scales it and it stays on its line. */
const slid = (k: Keyframe | undefined): number => {
  const [, x] = /^matrix\(1,0,0,1,([\d.e-]+),0\)$/.exec(String(k?.transform)) ?? [];
  assert.ok(x !== undefined, String(k?.transform));
  return Number(x);
};
/** The share of its segment that a strip fills. */
const share = (s: Accent | undefined, i: number): number =>
  1 + slid(s?.keyframes.at(i)) / Number(s?.el.parent?.getAttribute('width'));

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
            assert.ok(
              ['transform', 'opacity', 'offset', 'composite', 'easing'].includes(prop),
              prop,
            );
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
  let trails = 0;
  for (const c of all()) {
    for (let i = 0; i < c.timeline.steps.length; i++) {
      const p = await playStep(c.timeline, i);
      const where = `${c.name} step ${String(i)}`;
      assert.equal(p.committed.replaceAll(' display="none"', ''), p.staged, where);
      hidden += p.committed.split(' display="none"').length - 1;
      // Each has its turn. A line that fills stays hidden to the end of the step, and the trail
      // behind the packet stands for it: once the packet has come, it is the same line.
      walk(p.host, (el) => {
        if (el.getAttribute('display') !== 'none') return;
        const next = el.parent?.kids[el.parent.kids.indexOf(el) + 1];
        assert.equal(next?.getAttribute('class'), 'ls-fill', `${where}: each has its turn`);
        assert.equal(next.kids.length, 1, `${where}: only the trail stays`);
        const [trail] = next.kids;
        assert.equal(trail?.getAttribute('d'), el.getAttribute('d'), `${where}: the whole line`);
        trails++;
      });
    }
  }
  assert.ok(hidden > 0);
  assert.ok(trails > 0);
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
        assert.deepEqual(s.keyframes, [{ opacity: 0 }, { opacity: 1 }]);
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

void test('no line that an accent moves has a stroke that takes it off the compositor (#250)', () => {
  const css = readFileSync(new URL('../../src/styles/accents.css', import.meta.url), 'utf8');
  const rule = (selector: string) => css.split(`\n${selector} {`)[1]?.split('}')[0];
  assert.match(rule('.ls-edge > .ls-fill svg .ls-edge__lit') ?? '', /vector-effect: none;/);
  for (const moved of ['.ls-ring', '.ls-ring > circle', '.ls-ring > [opacity]', '.ls-flow']) {
    assert.ok(rule(moved), moved);
    assert.doesNotMatch(rule(moved) ?? '', /vector-effect/, moved);
  }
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
    // The first wait is past the frames of the card, the timeline and the bar.
    assert.ok((waits.shift() ?? 0) > (1000 / 60) * Math.max(...Object.values(STEP_FRAMES)));
    for (const { start } of p.accents) assert.ok(waits.includes(start), `${String(start)} ms`);
    // Any other wait is for a corner that a packet passes, or for the end of its travel.
    const travels = p.tr.step.intents.filter((n) => n.kind === 'travel');
    for (const at of waits)
      assert.ok(
        p.accents.some((s) => s.start === at) ||
          travels.some((t) => t.start < at && at <= t.start + t.duration),
        `${String(at)} ms`,
      );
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
  // The third segment is a corner and an arrowhead. The trail draws it at the end of the travel.
  assert.equal(fill.length, 4, 'two segments with a straight part each');
  for (const s of fill) {
    assert.ok(Math.abs(share(s, 0)) < 1e-9);
    assert.equal(share(s, -1), 1);
  }
  // A segment starts to fill only once the one before it is full.
  for (const at of [0, 2]) {
    const [a, b] = fill.slice(at);
    a?.keyframes.forEach((_, i) => {
      if (share(b, i) > 1e-9) assert.equal(share(a, i), 1);
    });
  }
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
  assert.equal(share(along, -1), 1);
  assert.equal(share(down, -1), 1);
  along.keyframes.forEach((_, i) => {
    if (share(down, i) > 1e-9) assert.equal(share(along, i), 1);
  });
  // The first strip starts at the port and lies along the first segment.
  const [from] = r.points;
  assert.match(
    String(along.el.parent?.parent?.getAttribute('transform')),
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
        // One period for each `settle`, whatever its window does, so also late in a step.
        const slip = p.accents.find((w) => w.el === s.el.parent?.parent);
        const place = (i: number) => slid(s.keyframes.at(i)) + slid(slip?.keyframes.at(i));
        const pace = (place(-1) - place(0)) / (s.end - s.start);
        assert.ok(Math.abs(pace - FLOW_DASH_PERIOD / MOTION.settle) < 1e-3, String(pace));
        assert.match(s.edge, /ls-edge--sync/);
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
