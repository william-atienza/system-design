// The motion of a step beside what the core animates (MOT-16 to MOT-20, NEP-14, NEP-22a): the rail
// fills behind the packet, dashes flow on the filled part while it travels, an arrival rings and
// bumps its node, a drop rings once, and a new row rises. Nothing here has a timer: every
// animation joins the step's batch, so it pauses, changes speed and ends with the step.
//
// The fill is the renderer's own lit line behind a clip: one strip for each straight segment of the
// route, scaled along the segment in step with the packet. The commit frame only puts the clips
// on, so no line shows before its packet. The rest starts in a later frame (MOT-18).
import type { Accents } from '../anim/accents.ts';
import type { BatchPart } from '../anim/driver.ts';
import { EASING, MOTION } from '../scheduler/motion.ts';
import { makeContext } from '../render/svg/context.ts';
import { ease, placeDistance, type Point } from '../render/svg/edge-router.ts';
import type { SvgRenderer } from '../render/svg/renderer.ts';
import { num } from '../render/svg/vtree.ts';
import {
  FLOW_DASH_PERIOD,
  FLOW_SEGMENT_MIN,
  NODE_BUMP_SCALE,
  RING_SIZE_FROM,
  RING_SIZE_TO,
  ROW_ENTER_RISE,
} from './constants.ts';

/** Samples of a travel, as the packet's own keyframes have (render/svg/motion.ts). */
const SAMPLES = 12;
/** Half the width of a strip, in scene px: past the lit line on each side at every scale. */
const STRIP = 6;

let clips = 0;

/** A place, a scale and a turn, as a transform: the same text in an attribute and in CSS. */
const at = (x: number, y: number, ux = 1, uy = 0): string =>
  `matrix(${[ux, uy, -uy, ux, num(x), num(y)].join()}) `;

export const play: NonNullable<Accents['play']> = (tr, batch, renderer) => {
  const { root, drawn } = renderer as SvgRenderer;
  const { scale = 1, elements } = drawn;
  const { step, after } = tr;
  // Two scenes at once (compare mode) keep the core's motion alone: both with accents could pass
  // the 12 elements of MOT-13, and their paint costs a garbage collection in a frame (PERF-1).
  if (tr.motion === 'reduce' || !root || root.closest('sd-player[data-compare]')) return;
  const { routes, spec } = makeContext(tr.timeline.spec, after, 'full', step, '', scale);
  const k = 1 / scale;
  /** What the end of the step, or leaving it, does: the scene is then the renderer's again. */
  const undo: (() => void)[] = [];
  const make = (parent: Element, tag: string, attrs: Record<string, string | number>): Element => {
    const el = document.createElementNS(root.namespaceURI, tag);
    for (const name in attrs) el.setAttribute(name, String(attrs[name]));
    parent.append(el);
    undo.unshift(el.remove.bind(el));
    return el;
  };
  /**
   * Animate `el` from the time `start` of the step. An animation that waits out a delay holds a
   * paint layer for the whole wait, which made every frame of the step dearer (PERF-1). So a clock
   * with no element waits, in the batch, and the animation is made when that clock ends: never in
   * the commit frame, as a clock starts one frame later. The step's own clock gives its time.
   */
  const animate = (
    el: Element | undefined,
    frames: Keyframe[],
    start: number,
    duration: number,
    more?: KeyframeAnimationOptions,
  ): void => {
    const wait = new Animation(new KeyframeEffect(null, null, start));
    wait.play();
    batch.add?.(wait);
    wait.finished.then(
      () => {
        if (el)
          batch.add?.(
            el.animate(frames, {
              delay: start,
              // An accent ends inside its step (MOT-18): one that starts late plays faster.
              duration: Math.min(duration, step.duration - start),
              easing: EASING.arrive,
              ...more,
            }),
          );
      },
      () => undefined,
    );
  };
  /** The one clip of every lit line that fills in this step: no strip reaches another rail. */
  let clip: Element | undefined;

  for (const { kind, target, start, duration, easing, from, to } of step.intents) {
    if (kind === 'row-insert' || kind === 'post-entry')
      animate(
        elements.get(target),
        [{ offset: 0, transform: at(0, ROW_ENTER_RISE) }],
        start,
        duration,
      );
    const [, msg, copy] = target.split(/[:#]/);
    const m = after.messages.get(msg as string);
    const edge = spec.edges.find((e) => e.id === m?.edge);
    const r = routes.get(m?.edge as string);
    if (!m || !edge || !r) continue;
    const fail = kind === 'fail';
    if (fail || (kind === 'absorb' && !m.ghost && !copy)) {
      const { x, y } = fail ? r.mid : (r.points.at(-1) as Point);
      animate(
        make(root, 'circle', {
          class: `ls-ring ls-role--${fail ? 'failed' : m.role}`,
          r: RING_SIZE_TO / 2,
        }),
        [
          { transform: at(x, y, (k * RING_SIZE_FROM) / RING_SIZE_TO), opacity: 1 },
          { transform: at(x, y, k) },
        ],
        start,
        MOTION.settle,
      );
      if (!fail)
        // About its centre (accents.css), on top of the place its attribute gives it.
        animate(
          elements.get(`node:${edge.to}`),
          [{ offset: 0.5, composite: 'add', transform: at(0, 0, NODE_BUMP_SCALE) }],
          start,
          MOTION.quick,
        );
    }
    const lit = elements.get(`lit:${edge.id}`);
    if (!from || !to || !lit) continue;
    const { style: channel } = edge;
    clip ??= make(root, 'clipPath', { id: `ls-fill-${String(++clips)}` });
    const url = `url(#${clip.id})`;
    const old = lit.getAttribute('class') as string;
    // The last change goes back first.
    undo.unshift(() => {
      lit.removeAttribute('clip-path');
      lit.setAttribute('class', old);
    });
    lit.setAttribute('clip-path', url);
    // Until a drop, the line has the colour of the message.
    if (!m.ghost) lit.setAttribute('class', `ls-edge__lit ls-role--${m.role}`);
    const d0 = placeDistance(r, from);
    const d1 = placeDistance(r, to);
    /** The length of the route up to the end of the segment. */
    let passed = 0;
    r.points.slice(1).forEach((b, s) => {
      const a = r.points[s] as Point;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const size = Math.abs(dx + dy);
      const turn = at(a.x, a.y, dx / size, dy / size);
      passed += size;
      const frames = Array.from({ length: SAMPLES + 1 }, (_, u) => {
        const x = (d0 + (d1 - d0) * ease(easing, u / SAMPLES) - passed) / size + 1;
        return { transform: `${turn}scale(${String(Math.min(Math.max(x, 0), 1))},1)` };
      });
      animate(
        // Its first frame shows at once: what the packet crossed in an earlier step stays filled.
        make(clip as Element, 'rect', {
          ...frames[0],
          y: -STRIP,
          width: size,
          height: 2 * STRIP,
        }),
        frames,
        start,
        duration,
        { easing: 'linear', fill: 'both' },
      );
      // At most two for a route, so two packets animate 12 elements or fewer (MOT-13).
      if (channel !== 'sync' || size < Math.max(FLOW_SEGMENT_MIN, r.length / 3)) return;
      animate(
        make(make(lit.parentNode as Element, 'g', { 'clip-path': url }), 'path', {
          class: 'ls-flow',
          d: `M${String(-FLOW_DASH_PERIOD)} 0H${String(size * scale)}`,
        }),
        [
          { transform: turn + at(0, 0, k), opacity: 1 },
          { transform: turn + at(FLOW_DASH_PERIOD * k, 0, k), opacity: 1 },
        ],
        start,
        MOTION.settle,
        { easing: 'linear', iterations: duration / MOTION.settle },
      );
    });
  }

  const cleanup: Partial<BatchPart> = {
    // It has ended for the clock: only the end of the step calls it.
    playState: 'finished',
    cancel: () => {
      for (const back of undo) back();
    },
  };
  batch.add?.(cleanup as BatchPart);
};
