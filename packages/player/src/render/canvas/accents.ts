// CANVAS TRIAL, not live (task P1-32). The motion accents (accents/motion.ts) on the canvas: the
// same events, times and curves, as tracks of the canvas and with no element.
import type { Accents } from '../../anim/accents.ts';
import {
  FLOW_DASH_PERIOD,
  FLOW_SEGMENT_MIN,
  RING_SIZE_FROM,
  RING_SIZE_TO,
  ROW_ENTER_RISE,
} from '../../accents/constants.ts';
import { MOTION } from '../../scheduler/motion.ts';
import { makeContext } from '../svg/context.ts';
import { ease, placeDistance, type Point } from '../svg/edge-router.ts';
import { badgeId } from '../svg/edge.ts';
import type { Fill, Item } from './display.ts';
import type { CanvasRenderer } from './renderer.ts';
import { Track } from './track.ts';

export const playCanvas: NonNullable<Accents['play']> = (tr, batch, renderer) => {
  const { loop, items, rings, compiler, sprite, touch, touchBox } = (renderer as CanvasRenderer)
    .canvas;
  const { step, after } = tr;
  if (tr.motion === 'reduce') return;
  const { routes } = makeContext(tr.timeline.spec, after, 'full', step, '', 1 / sprite);
  const add = (
    timing: { delay: number; duration: number },
    apply: (time: number) => void,
    reset?: () => void,
  ): Track => {
    const track = new Track(loop, timing, apply, reset);
    batch.add?.(track);
    return track;
  };
  /** The badge that the last arrival of each rail shows (NEP-34). */
  const badges = new Map<string, () => void>();
  for (const i of step.intents) {
    const { kind, target, start, duration, easing, from, to } = i;
    const m = after.messages.get(target.split(/[:#]/)[1] as string);
    const arrived = kind === 'absorb' && m?.ghost === false;
    const badge = arrived ? items.get(badgeId(m.edge)) : undefined;
    if (arrived && badge && !after.edges.get(m.edge)?.badge) {
      badge.alpha = 0;
      badges.set(m.edge, () => {
        add({ delay: start, duration }, (t) => {
          badge.alpha = duration === 0 ? 1 : t / duration;
          touch(badge);
        });
      });
    }
    if (kind === 'row-insert' || kind === 'post-entry') {
      const row = items.get(`old:${target}`) ?? items.get(target);
      if (row)
        add({ delay: start, duration }, (t) => {
          touch(row);
          const rise = ROW_ENTER_RISE * (1 - ease('arrive', duration === 0 ? 1 : t / duration));
          row.move = rise === 0 ? null : [0, rise, 1];
          touch(row);
        });
    }
    const r = routes.get(m?.edge ?? '');
    if (!m || !r) continue;
    const fail = kind === 'fail';
    if (fail || (arrived && !target.includes('#'))) {
      const { x, y } = fail ? r.mid : (r.points.at(-1) as Point);
      const ring = { x, y, stroke: compiler.colour(fail ? 'failed' : m.role), k: 0, alpha: 0 };
      rings.add(ring);
      const reach = (RING_SIZE_TO / 2 + 2) * sprite;
      const life = Math.min(MOTION.settle, step.duration - start);
      add(
        { delay: start, duration: life },
        (t) => {
          const u = life === 0 ? 1 : ease('arrive', t / life);
          const least = RING_SIZE_FROM / RING_SIZE_TO;
          ring.k = sprite * (least + (1 - least) * u);
          ring.alpha = 1 - u;
          touchBox([x - reach, y - reach, x + reach, y + reach]);
        },
        () => rings.delete(ring),
      );
    }
    const lit = items.get(`lit:${m.edge}`);
    if (!from || !to || !lit) continue;
    const d0 = placeDistance(r, from);
    const d1 = placeDistance(r, to);
    const { style: channel } = tr.timeline.spec.edges.find((e) => e.id === m.edge) ?? {
      style: null,
    };
    const sync = channel === 'sync';
    const fill: Fill = {
      points: r.points,
      to: d0,
      stroke: m.ghost ? null : compiler.colour(m.role),
      dash: -1,
      least: Math.max(FLOW_SEGMENT_MIN, r.length / 3),
    };
    (lit.fills ??= []).push(fill);
    // Until its line is full, the arrowhead waits for the packet (accents.css).
    const arrow = arrowOf(items.get(`edge:${m.edge}`));
    if (arrow) arrow.muted = compiler.colour('muted');
    add(
      { delay: start, duration },
      (t) => {
        fill.to = d0 + (d1 - d0) * ease(easing, duration === 0 ? 1 : t / duration);
        fill.dash =
          sync && t < duration ? ((t % MOTION.settle) / MOTION.settle) * FLOW_DASH_PERIOD : -1;
        touch(lit);
      },
      () => {
        lit.fills = null;
        if (arrow) arrow.muted = null;
      },
    );
  }
  for (const show of badges.values()) show();
};

function arrowOf(edge: Item | undefined): Item | undefined {
  return edge?.children.find((c) => c.arrow);
}
