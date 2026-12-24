// The motion of a step beside what the core animates (MOT-16 to MOT-20, NEP-14, NEP-22a): the rail
// fills behind the packet, dashes flow on the filled part while it travels, an arrival and a drop
// ring once, and a new row rises. The node bump (MOT-19) is not built: it is the first accent to go
// when a frame row gets worse, and one did. Nothing here has a timer: every animation joins the
// step's batch, so it pauses, changes speed and ends with the step.
//
// Only the compositor moves an accent: a frame of the main thread lays out and paints the scene, and
// leaves garbage that a collector must sweep in one long frame (#250). So nothing animates a clip or
// a line with `non-scaling-stroke`. The fill is a line for each straight segment of the route, which
// slides in a fixed window in step with the packet. A trail in the place of the renderer's lit line
// follows: it grows at each corner and at the end. The commit frame only hides the lit lines and the latency badges of
// the step, so it has less to lay out and paint.
// Each part is made when its event begins, so no one frame makes them all (MOT-18, PERF-1).
import type { Accents } from '../anim/accents.ts';
import type { BatchPart } from '../anim/driver.ts';
import { documentClock } from '../anim/waapi-driver.ts';
import { EASING, MOTION } from '../scheduler/motion.ts';
import { makeContext } from '../render/svg/context.ts';
import {
  along,
  ease,
  placeDistance,
  routePath,
  type Point,
  type Route,
} from '../render/svg/edge-router.ts';
import type { SvgRenderer } from '../render/svg/renderer.ts';
import { badgeId } from '../render/svg/edge.ts';
import { ARROWHEAD_LENGTH } from '../render/svg/constants.ts';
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

/** A place, a scale and a turn, as a transform: the same text in an attribute and in CSS. */
const at = (x: number, y: number, ux = 1, uy = 0): string =>
  `matrix(${[ux, uy, -uy, ux, num(x), num(y)].join()})`;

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
  const make = (
    parent: Element,
    tag: string,
    attrs: Record<string, string | number> = {},
  ): Element => {
    const el = build(document, h(tag, attrs)).root;
    parent.append(el);
    undo.push(el.remove.bind(el));
    return el;
  };
  /** Take an element out of layout and paint: until its event, or until the end of the step. */
  const hide = (id: string): void => {
    const el = elements.get(id);
    el?.setAttribute('display', 'none');
    undo.push(() => el?.removeAttribute('display'));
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
      frames: PropertyIndexedKeyframes,
      more?: KeyframeAnimationOptions,
    ): void => {
      add(el.animate(frames, { delay: start, duration, ...more }));
    };
    /** Show and animate an element of the renderer when the event comes. */
    const enter = (id: string, frames: PropertyIndexedKeyframes): void => {
      wait(start, () => {
        const el = elements.get(id);
        if (!el) return;
        el.removeAttribute('display');
        animate(el, frames);
      });
    };
    // The core fades in a cross or an hourglass.
    if (arrived && !after.edges.get(m.edge)?.badge) {
      const id = badgeId(m.edge);
      hide(id);
      quiet.set(m.edge, enter.bind(null, id, { opacity: [0, 1] }));
    }
    if (compare) continue;
    // The line of a packet that comes from a rest on the rail is lit already: it stays so.
    if (m && from === 'from') hide(`lit:${m.edge}`);
    quiet.set(i, () => {
      if (kind === 'row-insert' || kind === 'post-entry')
        enter(target, { transform: [at(0, ROW_ENTER_RISE), at(0, 0)], easing: EASING.arrive });
      const r = routes.get(m?.edge as string);
      if (!m || !r) return;
      const fail = kind === 'fail';
      if (fail || (arrived && !target.includes('#')))
        wait(start, () => {
          const { x, y } = fail ? r.mid : (r.points.at(-1) as Point);
          const ring = make(root, 'g', { class: `ls-ring ls-role--${fail ? 'failed' : m.role}` });
          make(ring, 'circle');
          // A second outline makes up for the small scale of the first frames (accents.css).
          // It fades with the slip (MOT-16).
          animate(make(ring, 'circle', { opacity: 0 }), { opacity: [1, 0] });
          animate(
            ring,
            {
              transform: [at(x, y, (k * RING_SIZE_FROM) / RING_SIZE_TO), at(x, y, k)],
              opacity: [1, 0],
              easing: EASING.arrive,
            },
            // It ends inside its step (MOT-18): one that starts late plays faster.
            { duration: Math.min(MOTION.settle, step.duration - start) },
          );
        });
      const lit = elements.get(`lit:${m.edge}`);
      if (!from || !lit) return;
      const d0 = placeDistance(r, from);
      const d1 = placeDistance(r, to as PacketPlace);
      const end = Math.min(d1, r.length - ARROWHEAD_LENGTH);
      /** Where the packet is at each sample of its travel, as a distance along the route. */
      const places = Array.from(
        { length: SAMPLES + 1 },
        (_, i) => d0 + (d1 - d0) * ease(easing, i / SAMPLES),
      );
      const fill = (): void => {
        // Until the end of the step, these lines stand for the lit line. Until a drop, they have the
        // colour of the message.
        hide(`lit:${m.edge}`);
        const cls = `ls-edge__lit ls-role--${m.ghost ? '' : m.role}`;
        const rail = make(root, 'g', { class: 'ls-fill' });
        lit.after(rail);
        const trail = make(rail, 'path', { class: cls });
        const reveal = (d: number): void => {
          trail.setAttribute('d', routePath(r, d));
        };
        reveal(d0);
        const moving = make(rail, 'g');
        /** The length of the route up to the end of the segment. */
        let passed = 0;
        r.points.slice(1).forEach((b, s) => {
          const a = r.points[s] as Point;
          const size = Math.abs(b.x - a.x + b.y - a.y);
          // The straight part of the segment. The trail draws a corner when the packet has passed it.
          const lo = s && passed + r.radius;
          const turn = places.findIndex((d) => d >= passed);
          if (turn > 0) wait(start + (duration * turn) / SAMPLES, reveal.bind(null, lo));
          passed += size;
          const hi = Math.min(passed - r.radius, end);
          const width = (hi - lo) * scale;
          if (width <= 0 || hi <= d0) return;
          const { p, dir } = along(r.points, lo);
          // Two windows, in px: one lies on the segment, one slides along it with the packet.
          const bed = make(moving, 'g', { transform: at(p.x, p.y, dir.x * k, dir.y * k) });
          const slip = make(make(bed, 'svg', { y: -6, width }), 'g');
          const view = make(slip, 'svg', { width });
          /** Longer than each rail: the windows cut it. */
          const line = (cls: string): Element =>
            make(view, 'path', { class: cls, d: 'M-1600 6H1600' });
          /** Move a part along the segment with the packet, or against it. */
          const move = (el: Element, way: number, pace: number): void => {
            animate(
              el,
              {
                transform: places.map((d, i) =>
                  at(way * (Math.min(Math.max(d, lo), hi) - hi) * scale + pace * i, 0),
                ),
              },
              { fill: 'both' },
            );
          };
          line(cls);
          move(slip, 1, 0);
          // Dashes flow on a sync rail alone. At most two for a route, so two packets animate 12
          // elements or fewer (MOT-13). They move a period for each `settle`, whatever the window does.
          if (lit.closest('.ls-edge--sync') && size >= Math.max(FLOW_SEGMENT_MIN, r.length / 3))
            move(line('ls-flow'), -1, (duration * FLOW_DASH_PERIOD) / MOTION.settle / SAMPLES);
        });
        // The gaps of a dashed line stay where they are.
        make(moving, 'path', { class: 'ls-fill__gaps', d: routePath(r, end) });
        wait(start + duration, () => {
          moving.remove();
          reveal(end);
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
