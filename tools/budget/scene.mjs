#!/usr/bin/env node
// Scene-complexity lint (P0-41 slice 2, docs/budgets.md): 400 SVG elements or fewer in a scene,
// 12 or fewer elements animating at once. It reads each built lesson page's player mount (the
// compiled lesson and its traces, exactly what the page plays), builds the player's own timelines
// in Node and renders every frame and every step's staging with the player's own renderer, in
// full and in reduced motion. No browser is needed. Limits come from budgets.json; the player's
// constants must equal them, so the runtime guard and the lint cannot drift apart.
// Usage: node tools/budget/scene.mjs [dist-dir]. BASE_PATH is not needed: only the HTML is read.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadParser, pagesOf } from './lib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dist = resolve(process.argv[2] ?? join(root, 'packages', 'site', 'dist'));
const budgets = JSON.parse(readFileSync(join(root, 'tools', 'budget', 'budgets.json'), 'utf8'));
const planned = {
  elements: budgets.scene.elements.limit,
  animating: budgets.scene.animating.limit,
};
// perf.test.mjs tightens a limit to show that the lint fails. The variables can only lower one.
const tighter = (name, limit) => {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value >= 0 ? Math.min(limit, value) : limit;
};
const limits = {
  elements: tighter('SCENE_LIMIT_ELEMENTS', planned.elements),
  animating: tighter('SCENE_LIMIT_ANIMATING', planned.animating),
};

const fail = (message) => {
  console.error(`budget:scene: ${message}`);
  process.exit(1);
};
if (!existsSync(dist)) fail(`${dist} does not exist; run \`pnpm --filter site build\` first`);

const src = (path) => import(pathToFileURL(join(root, 'packages', 'player', 'src', path)).href);
const [{ Player }, motion, { sceneTree }, { stageTree, motionSpecs }, vtree, { beginStep }, tl] =
  await Promise.all([
    src('player/player.ts'),
    src('scheduler/motion.ts'),
    src('render/svg/scene.ts'),
    src('render/svg/motion.ts'),
    src('render/svg/vtree.ts'),
    src('scene/reducer.ts'),
    src('scheduler/timeline.ts'),
  ]);

const problems = [];
if (motion.SVG_ELEMENTS_MAX !== planned.elements) {
  problems.push(
    `the player's SVG_ELEMENTS_MAX is ${motion.SVG_ELEMENTS_MAX}, budgets.json says ${planned.elements}`,
  );
}
if (motion.ANIMATING_MAX !== planned.animating) {
  problems.push(
    `the player's ANIMATING_MAX is ${motion.ANIMATING_MAX}, budgets.json says ${planned.animating}`,
  );
}

const parser = await loadParser(root);
const attr = (el, name) => el.attrs.find((a) => a.name === name)?.value;
const find = (node, out = []) => {
  if ('tagName' in node && attr(node, 'data-player-mount') !== undefined) out.push(node);
  for (const c of node.childNodes ?? []) find(c, out);
  return out;
};

/** A stand-in for an element: the renderer only needs something to hand the animations to. */
const fake = () => ({ animate: () => ({}) });

/** The largest scene and the most elements animating at once in one timeline. */
function measure(timeline) {
  let elements = 0;
  let animating = 0;
  for (let p = 0; p < timeline.frames.length; p++) {
    const frame = {
      spec: timeline.spec,
      state: timeline.frames[p],
      motion: timeline.motion,
      step: p === 0 ? null : (timeline.steps[p - 1] ?? null),
    };
    elements = Math.max(elements, vtree.countElements(sceneTree(frame)));
  }
  for (let i = 0; i < timeline.steps.length; i++) {
    const transition = {
      timeline,
      step: timeline.steps[i],
      before: beginStep(timeline.frames[i], i),
      after: timeline.frames[i + 1],
      motion: timeline.motion,
    };
    const { tree, segments } = stageTree(transition, {});
    elements = Math.max(elements, vtree.countElements(tree));
    const targets = new Map();
    vtree.walk(tree, (node) => {
      const id = node.attrs.find(([n]) => n === 'data-id')?.[1];
      if (id !== undefined) targets.set(id, fake());
    });
    // Each element's animations span from its first start to its last end.
    const spans = new Map();
    for (const s of motionSpecs(transition, {}, segments, targets)) {
      const end = s.timing.delay + s.timing.duration;
      const span = spans.get(s.target);
      spans.set(
        s.target,
        span
          ? { start: Math.min(span.start, s.timing.delay), end: Math.max(span.end, end) }
          : { start: s.timing.delay, end },
      );
    }
    animating = Math.max(
      animating,
      tl.maxOverlap(
        [...spans.values()].map((s) => ({ start: s.start, duration: s.end - s.start })),
      ),
    );
  }
  return { elements, animating };
}

const rows = [];
for (const page of pagesOf(dist)) {
  const doc = parser.parse(readFileSync(join(dist, page), 'utf8'));
  for (const mount of find(doc)) {
    const text = (name) => attr(mount, name);
    const lessonText = text('data-lesson');
    const traceText = text('data-trace');
    if (lessonText === undefined || traceText === undefined) continue;
    const input = {
      lesson: JSON.parse(lessonText),
      trace: JSON.parse(traceText),
      scenarios: text('data-scenarios') === undefined ? [] : JSON.parse(text('data-scenarios')),
    };
    for (const mode of ['full', 'reduce']) {
      const player = new Player({ motion: mode });
      player.load(input);
      const seen = new Set();
      for (let i = 0; i < player.stepCount; i++) {
        const timeline = player.timelineAt(i);
        if (!timeline || seen.has(timeline)) continue;
        seen.add(timeline);
        const m = measure(timeline);
        rows.push({ name: `${page}: ${timeline.checked.trace.scenario}, ${mode} motion`, ...m });
      }
    }
  }
}
if (rows.length === 0) fail('no lesson page (an element with data-player-mount) in the build');

const width = Math.max(...rows.map((r) => r.name.length));
console.log('budget:scene, scene complexity of every lesson timeline');
for (const r of rows) {
  const ok = r.elements <= limits.elements && r.animating <= limits.animating;
  if (!ok) problems.push(`${r.name} is over its limit`);
  console.log(
    `${ok ? 'ok  ' : 'OVER'} ${r.name.padEnd(width)}  elements ${String(r.elements).padStart(3)} of ${limits.elements}  animating ${String(r.animating).padStart(2)} of ${limits.animating}`,
  );
}
for (const p of problems) console.error(`budget:scene: ${p}`);
if (problems.length > 0) process.exit(1);
