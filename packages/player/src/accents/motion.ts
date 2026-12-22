// The motion of a step beside what the core animates (MOT-16 to MOT-20, NEP-14, NEP-22a): the rail
// fills behind the packet, dashes flow on the filled part while it travels, an arrival and a drop
// ring once, and a new row rises. The node bump (MOT-19) is not built: it is the first accent to go
// when a frame row gets worse, and one did. Nothing here has a timer: every animation joins the
// step's batch, so it pauses, changes speed and ends with the step.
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
import type { EdgeSpec } from '../scene/types.ts';
import {
  FLOW_DASH_PERIOD,
  FLOW_SEGMENT_MIN,
  RING_SIZE_FROM,
  RING_SIZE_TO,
  ROW_ENTER_RISE,
} from './constants.ts';

/** Samples of a travel, as the packet's own keyframes have (render/svg/motion.ts). */
const SAMPLES = 12;

let clips = 0;

/** A place, a scale and a turn, as a transform: the same text in an attribute and in CSS. */
const at = (x: number, y: number, ux = 1, uy = 0): string =>
  `matrix(${[ux, uy, -uy, ux, num(x), num(y)].join()}) `;

export const play: NonNullable<Accents['play']> = (tr, batch, renderer) => {
  const { root, drawn } = renderer as SvgRenderer;
  const { scale = 1, elements } = drawn;
  const { step, after } = tr;
  const add = (part: BatchPart): void => batch.add?.(part);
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
   * What the frame after the commit does: the commit frame has the clips alone (PERF-1). One of
   * these may add more to the list, and the same frame runs that too.
   */
  const starts: (() => void)[] = [];
  let over = false;
  /** Run `then` at the time `start` of the step: a clock with no element waits, in the batch. */
  const wait = (start: number, then: () => void): void => {
    const clock = new Animation(new KeyframeEffect(null, null, start));
    clock.onfinish = () => {
      if (!over) then();
    };
    clock.play();
    add(clock);
  };
  /**
   * Animate what `find` gives from the time `start` of the step. An animation that waits out a
   * delay holds a paint layer for the whole wait, which made every frame of the step dearer
   * (PERF-1). So the element and its animation are made when the wait ends. The step's own clock
   * gives the animation its time.
   */
  const animate = (
    find: () => Element | undefined,
    frames: Keyframe[],
    start: number,
    duration: number,
    more?: KeyframeAnimationOptions,
  ): void => {
    starts.push(() => {
      wait(start, () => {
        const el = find();
        if (el)
          add(
            el.animate(frames, {
              delay: start,
              // An accent ends inside its step (MOT-18): one that starts late plays faster.
              duration: Math.min(duration, step.duration - start),
              easing: EASING.arrive,
              ...more,
            }),
          );
      });
    });
  };
  /** The one clip of every lit line that fills in this step: no strip reaches another rail. */
  let clip: Element | undefined;

  for (const { kind, target, start, duration, easing, from, to } of step.intents) {
    if (kind === 'row-insert' || kind === 'post-entry')
      animate(
        () => elements.get(target),
        [{ offset: 0, transform: at(0, ROW_ENTER_RISE) }],
        start,
        duration,
      );
    const [, msg, copy] = target.split(/[:#]/);
    const m = after.messages.get(msg as string);
    const r = routes.get(m?.edge as string);
    if (!m || !r) continue;
    const fail = kind === 'fail';
    if (fail || (kind === 'absorb' && !m.ghost && !copy)) {
      const { x, y } = fail ? r.mid : (r.points.at(-1) as Point);
      animate(
        () =>
          make(root, 'circle', {
            class: `ls-ring ls-role--${fail ? 'failed' : m.role}`,
          }),
        [
          { transform: at(x, y, (k * RING_SIZE_FROM) / RING_SIZE_TO), opacity: 1 },
          { transform: at(x, y, k) },
        ],
        start,
        MOTION.settle,
      );
    }
    const lit = elements.get(`lit:${m.edge}`);
    if (!from || !to || !lit) continue;
    const { style: channel } = spec.edges.find((e) => e.id === m.edge) as EdgeSpec;
    clip ??= make(root, 'clipPath', { id: `ls-fill-${String(++clips)}` });
    const url = `url(#${clip.id})`;
    const old = lit.getAttribute('class') as string;
    // The last change goes back first.
    undo.unshift(() => {
      lit.removeAttribute('clip-path');
      lit.setAttribute('class', old);
    });
    const d0 = placeDistance(r, from);
    const put = (): void => {
      lit.setAttribute('clip-path', url);
      // Until a drop, the line has the colour of the message.
      if (!m.ghost) lit.setAttribute('class', `ls-edge__lit ls-role--${m.role}`);
    };
    // The clip has no strip yet, so it hides a new line. The line of a packet that comes from a rest
    // on the rail is lit already: it stays so for this one frame.
    if (d0) starts.push(put);
    else put();
    const d1 = placeDistance(r, to);
    /** The length of the route up to the end of the segment. */
    let passed = 0;
    starts.push(() => {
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
        // Its first frame shows at once: what the packet crossed in an earlier step stays filled.
        const strip = make(clip as Element, 'rect', {
          ...frames[0],
          width: size,
        });
        animate(() => strip, frames, start, duration, { easing: 'linear', fill: 'both' });
        // At most two for a route, so two packets animate 12 elements or fewer (MOT-13).
        if (channel !== 'sync' || size < Math.max(FLOW_SEGMENT_MIN, r.length / 3)) return;
        animate(
          () =>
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
    });
  }

  const cleanup: Partial<BatchPart> = {
    // It has ended for the clock: only the end of the step calls it.
    playState: 'finished',
    cancel: () => {
      over = true;
      for (const back of undo) back();
    },
  };
  add(cleanup as BatchPart);
  // A clock of 1 ms ends in the next frame. One of 0 ms ends in this one.
  wait(1, () => {
    for (const start of starts) start();
  });
};
