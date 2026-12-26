// The motion of a step beside what the core animates (MOT-16 to MOT-20, NEP-14, NEP-22a): the rail
// fills behind the packet, dashes flow on the filled part while it travels, an arrival and a drop
// ring once, and a new row rises. The node bump (MOT-19) is not built: it is the first accent to go
// when a frame row gets worse, and one did. Nothing here has a timer: every animation joins the
// step's batch, so it pauses, changes speed and ends with the step.
//
// The fill is the renderer's own lit line behind a clip: one strip for each straight segment of the
// route, scaled along the segment in step with the packet. The commit frame only hides the lit lines
// and the latency badges of the step, so it has less to lay out and paint.
// Each part is made when its event begins, so no one frame makes them all (MOT-18, PERF-1).
import type { Accents } from '../anim/accents.ts';
import type { BatchPart } from '../anim/driver.ts';
import { documentClock } from '../anim/waapi-driver.ts';
import { EASING, MOTION } from '../scheduler/motion.ts';
import { makeContext } from '../render/svg/context.ts';
import { ease, placeDistance, type Point, type Route } from '../render/svg/edge-router.ts';
import type { SvgRenderer } from '../render/svg/renderer.ts';
import { badgeId } from '../render/svg/edge.ts';
import { build } from '../render/svg/patch.ts';
import { h, num } from '../render/svg/vtree.ts';
import type { PacketPlace } from '../scene/types.ts';
import {
  FLOW_DASH_PERIOD,
  FLOW_SEGMENT_MIN,
  RING_SIZE_FROM,
  RING_SIZE_TO,
  QUIET,
  ROW_ENTER_RISE,
  SAMPLES,
} from './constants.ts';

let clips = 0;

/** A place, a scale and a turn, as a transform: the same text in an attribute and in CSS. */
const at = (x: number, y: number, ux = 1, uy = 0): string =>
  `matrix(${[ux, uy, -uy, ux, num(x), num(y)].join()}) `;

export const play: NonNullable<Accents['play']> = (tr, batch, renderer) => {
  const {
    root,
    drawn: { scale = 1, elements },
  } = renderer as SvgRenderer;
  const { step, after } = tr;
  if (tr.motion === 'reduce' || !root) return;
  // The mount has `data-compare` too, so the selector names the player.
  // Two scenes at once (compare mode) keep the core's motion and the badges: both with every accent
  // could pass the 12 elements of MOT-13, and their paint costs a garbage collection in a frame
  // (PERF-1).
  const compare = root.closest('sd-player[data-compare]');
  /** What the end of the step, or leaving it, does: the scene is then the renderer's again. */
  const undo: (() => void)[] = [];
  let over = false;
  const add = (part: BatchPart): void => batch.add?.(part);
  const make = (parent: Element, tag: string, attrs: Record<string, string | number>): Element => {
    const el = build(document, h(tag, attrs)).root;
    parent.append(el);
    undo.unshift(el.remove.bind(el));
    return el;
  };
  /** Write an attribute of the renderer's own element. The last change goes back first. */
  const set = (el: Element | undefined, name: string, value: string): void => {
    if (!el) return;
    const old = el.getAttribute(name);
    undo.unshift(() => {
      if (old) el.setAttribute(name, old);
      else el.removeAttribute(name);
    });
    el.setAttribute(name, value);
  };
  /** Take an element out of layout and paint until its event. */
  const hide = (id: string): void => {
    set(elements.get(id), 'display', 'none');
  };
  /**
   * Run `then` at the time `start` of the step: a clock with no element waits, in the batch. An
   * animation that waits out a delay holds a paint layer for the whole wait, which made every
   * frame of the step dearer (PERF-1).
   */
  const wait = (start: number, then: () => void): void => {
    const clock = documentClock(start) as unknown as Animation;
    clock.onfinish = () => {
      if (!over) then();
    };
    add(clock);
  };
  let routes: ReadonlyMap<string, Route>;
  const k = 1 / scale;
  /** The one clip of every line that fills in this step: no strip reaches another rail. */
  let clip: Element | undefined;
  /**
   * What to do once the frames after the commit are done: for each event, and for each rail the
   * badge that its last arrival shows (NEP-34).
   */
  const quiet = new Map<unknown, () => void>();
  for (const i of step.intents) {
    const { kind, target, start, duration, easing, from, to } = i;
    const m = after.messages.get(target.split(/[:#]/)[1] as string);
    const arrived = kind === 'absorb' && m?.ghost === false;
    /** Animate from the start of the event, which has come: the step's clock gives the time. */
    const animate = (
      el: Element,
      frames: Keyframe[],
      more?: KeyframeAnimationOptions,
    ): Animation => {
      const animation = el.animate(frames, { delay: start, duration, ...more });
      add(animation);
      return animation;
    };
    /** Show and animate an element of the renderer when the event comes. */
    const enter = (id: string, frames: Keyframe[], more?: KeyframeAnimationOptions): void => {
      wait(start, () => {
        // A new row that changes later in the step shows as its twin first (render/svg/motion.ts).
        const el = elements.get(`old:${id}`) ?? elements.get(id);
        if (!el) return;
        el.removeAttribute('display');
        animate(el, frames, more);
      });
    };
    // The core fades in a cross or an hourglass.
    if (arrived && !after.edges.get(m.edge)?.badge) {
      const id = badgeId(m.edge);
      hide(id);
      quiet.set(m.edge, enter.bind(null, id, [{ offset: 0, opacity: 0 }]));
    }
    if (compare) continue;
    // The line of a packet that comes from a rest on the rail is lit already: it stays so.
    if (m && from === 'from') hide(`lit:${m.edge}`);
    quiet.set(i, () => {
      if (kind === 'row-insert' || kind === 'post-entry')
        enter(target, [{ offset: 0, transform: at(0, ROW_ENTER_RISE) }], { easing: EASING.arrive });
      const r = routes.get(m?.edge as string);
      if (!m || !r) return;
      const fail = kind === 'fail';
      if (fail || (arrived && !target.includes('#')))
        wait(start, () => {
          const { x, y } = fail ? r.mid : (r.points.at(-1) as Point);
          const ring = make(root, 'circle', {
            class: `ls-ring ls-role--${fail ? 'failed' : m.role}`,
          });
          animate(
            ring,
            [
              { transform: at(x, y, (k * RING_SIZE_FROM) / RING_SIZE_TO), opacity: 1 },
              { transform: at(x, y, k) },
            ],
            // It ends inside its step (MOT-18): one that starts late plays faster.
            { easing: EASING.arrive, duration: Math.min(MOTION.settle, step.duration - start) },
            // It leaves when it ends: a step can have 16 (PERF-1).
          ).onfinish = ring.remove.bind(ring);
        });
      const lit = elements.get(`lit:${m.edge}`);
      if (!from || !lit) return;
      // Dashes flow on a sync rail alone.
      const rail = lit.closest('.ls-edge--sync');
      const d0 = placeDistance(r, from);
      const d1 = placeDistance(r, to as PacketPlace);
      const fill = (): void => {
        const strips = (clip ??= make(root, 'clipPath', { id: `ls-fill-${num(++clips)}` }));
        const url = `url(#${strips.id})`;
        set(lit, 'clip-path', url);
        // Until a drop, the line has the colour of the message.
        if (!m.ghost) set(lit, 'class', `ls-edge__lit ls-role--${m.role}`);
        lit.removeAttribute('display');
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
          // Its first frame shows at once: what the packet crossed in an earlier step stays filled.
          const strip = make(strips, 'rect', { ...frames[0], width: size });
          animate(strip, frames, { fill: 'both' });
          // At most two for a route, so two packets animate 12 elements or fewer (MOT-13).
          if (!rail || size < Math.max(FLOW_SEGMENT_MIN, r.length / 3)) return;
          animate(
            make(make(rail, 'g', { 'clip-path': url }), 'path', {
              class: 'ls-flow',
              d: `M${String(-FLOW_DASH_PERIOD)} 0H${num(size * scale)}`,
            }),
            [
              { transform: turn + at(0, 0, k), opacity: 1 },
              { transform: turn + at(FLOW_DASH_PERIOD * k, 0, k), opacity: 1 },
            ],
            // It repeats a period for as long as the packet travels.
            {
              duration: MOTION.settle,
              iterations: duration / MOTION.settle,
            },
          );
        });
      };
      if (d0) fill();
      else wait(start, fill);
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

  // The frames after the commit draw the card, the timeline and the bar. Then the waits begin.
  wait(QUIET, () => {
    routes = makeContext(tr.timeline.spec, after, 'full', step, '', scale).routes;
    for (const run of quiet.values()) run();
  });
};
