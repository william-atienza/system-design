// Where the scene camera looks (P1-147; CAM-4, CAM-5, CAM-14, RSP-5 to RSP-7). Pure functions of the
// lesson's steps and of the viewport's size: no DOM, no clock, no state. So a seek, a play and a
// replay of one step at one size end on the same view.
//
// A viewport that shows the whole scene gets one view for each step: the lit elements, at the
// highest automatic level at which they fit. A smaller one is a window on the scene at zoom 1. It
// moves inside the step, with the packets, and only when what it must show is not in it already.
import type { Player } from '../player/player.ts';
import { makeContext, type DrawContext } from '../render/svg/context.ts';
import { bendOf, nodeBox, type Box, type Route } from '../render/svg/edge-router.ts';
import { packetBoxes } from '../render/svg/packet.ts';
import type { NodeSpec, PacketPlace } from '../scene/types.ts';
import { MOTION } from '../scheduler/motion.ts';
import type { Intent, TimelineStep } from '../scheduler/timeline.ts';
import { packetLabel } from '../scene/vocabulary.ts';
import {
  CAMERA_AUTO_LEVELS,
  CAMERA_LIT_PADDING,
  CHIP_SPACE,
  CROP_PADDING,
  HERO_BADGE,
  HERO_MARKER,
  HERO_SPACE,
} from './constants.ts';

/** From and to, in scene px. */
export type Span = readonly [from: number, to: number];
/** A part of the scene: its span across, then its span down. The part that shows is a view. */
export type Area = readonly [x: Span, y: Span];

/** The sizes the camera works with. */
export interface Frame {
  /** The viewport at camera zoom 1, in scene px. */
  readonly size: readonly [width: number, height: number];
  /** The scene it may show, in scene px (CAM-4). */
  readonly world: readonly [width: number, height: number];
  /** The scene scale (ID-5). */
  readonly scale: number;
  /**
   * The home hero (HOME-3): its scene has empty space at both sides, which the camera may show, so
   * no edge cuts a slip or a marker at rest. Its whole scene never zooms.
   */
  readonly hero?: boolean;
}

/** One camera move of a step: ms from its start, at speed 1. */
export interface Move {
  readonly start: number;
  readonly end: number;
  readonly view: Area;
}

/** A step's moves and the view it ends on. The next step starts from that view. */
export interface StepPlan {
  readonly moves: readonly Move[];
  readonly to: Area;
}

/** The plan of the step `index`, from 0. */
export type Planner = (index: number) => StepPlan;

/** The same for the two axes. */
export const axes = <T>(of: (k: 0 | 1) => T): readonly [T, T] => [of(0), of(1)];
/** Whether it is true of both axes. */
const both = (of: (k: 0 | 1) => boolean): boolean => of(0) && of(1);

/** The view before the first step, and of a step that changes nothing (RSP-7). */
export const home = (f: Frame): Area => axes((k) => [0, f.size[k]]);

/** RSP-5: a window that does not show the whole scene. 2 px of tolerance, for rounding. */
export const cropped = (f: Frame): boolean => !both((k) => f.size[k] >= f.world[k] - 2);

/** The camera zoom of a view (CAM-2). */
export const zoomOf = (f: Frame, [x]: Area): number => f.size[0] / (x[1] - x[0]);

/** The area around `areas`, `margin` larger on each side. */
const around = (areas: readonly Area[], margin = 0): Area =>
  axes((k) => [
    Math.min(...areas.map((a) => a[k][0])) - margin,
    Math.max(...areas.map((a) => a[k][1])) + margin,
  ]);

const areaOf = (b: Box): Area => [
  [b.x, b.x + b.width],
  [b.y, b.y + b.height],
];

/** The box of the nodes. */
export const nodesArea = (nodes: readonly NodeSpec[], margin?: number): Area =>
  around(
    nodes.map((n) => areaOf(nodeBox(n))),
    margin,
  );

/**
 * The view at zoom `z` with `want` in the middle, moved by the least that keeps `must` whole and the
 * window on the scene (CAM-4). A `must` larger than the window fills it.
 */
export const lookAt = (f: Frame, z: number, want: Area, must = want): Area =>
  axes((k) => {
    const size = f.size[k] / z;
    const space = f.hero && k === 0 ? HERO_SPACE : 0;
    const ends = [must[k][0], must[k][1] - size];
    const middle = (want[k][0] + want[k][1] - size) / 2;
    const near = Math.max(Math.min(...ends), Math.min(middle, Math.max(...ends)));
    const from = Math.max(-space, Math.min(near, f.world[k] - size + space));
    return [from, from + size];
  });

/** `view`, moved by `by` scene px, or as far as the scene goes (CAM-4). */
export const pan = (f: Frame, view: Area, by: readonly [x: number, y: number]): Area =>
  lookAt(
    f,
    zoomOf(f, view),
    axes((k) => [view[k][0] + by[k], view[k][1] + by[k]]),
  );

/** Whether `view` shows all of `area` that is on the scene. */
export const shows = (f: Frame, view: Area, area: Area): boolean =>
  both(
    (k) =>
      view[k][0] <= Math.max(area[k][0], 0) + 0.5 &&
      view[k][1] >= Math.min(area[k][1], f.world[k]) - 0.5,
  );

/** Whether a view can hold `area` at zoom `z`. */
const fits = (f: Frame, area: Area, z = 1): boolean =>
  both((k) => area[k][1] - area[k][0] <= f.size[k] / z);

/** Whether the two areas have a part in common. */
const meet = (a: Area, b: Area): boolean => both((k) => a[k][0] < b[k][1] && b[k][0] < a[k][1]);

const idOf = (target: string): string => target.split(/[:/#]/)[1] as string;

/** The rail of a message: nothing for another scene id. */
const railOf = (ctx: DrawContext, target: string) =>
  ctx.spec.edges.find((e) => e.id === ctx.state.messages.get(idOf(target))?.edge);

/** A message's slip and its tags at a place of its rail: nothing for another scene id. */
const slip = (ctx: DrawContext, target: string, place: PacketPlace): Area[] => {
  const m = ctx.state.messages.get(idOf(target));
  return m && target.startsWith('packet')
    ? packetBoxes(ctx, { ...m, id: m.msg, label: packetLabel(m.op), place, form: 'flight' }).map(
        areaOf,
      )
    : [];
};

/** A node's box, for its id or for the scene id of a part of it. */
const spot = (ctx: DrawContext, id: string): Area[] => {
  const node = ctx.nodes.get(id);
  return node ? [nodesArea([node])] : [];
};

/** The lit elements of a step: its nodes, and its slips at the end of their rails. */
const litOf = (ctx: DrawContext): Area[] =>
  [...ctx.state.lit].flatMap((id) => [
    ...slip(ctx, id, 'to'),
    ...(id.startsWith('node') ? spot(ctx, idOf(id)) : []),
  ]);

/**
 * CAM-5, where the viewport shows the whole scene: the lit elements at 1.3 or 1.15, or all of it.
 * The hero, and a step that lights nothing, show all of it.
 */
function litView(lit: readonly Area[], f: Frame): Area {
  for (const z of lit[0] && !f.hero ? CAMERA_AUTO_LEVELS : []) {
    // The padding is in device px, so the zoom does not make it larger.
    const area = around(lit, CAMERA_LIT_PADDING / f.scale / z);
    if (fits(f, area, z)) return lookAt(f, z, area);
  }
  return home(f);
}

/** A change in place: a table's row, a line of an account or a node's chip. */
const still = (i?: Intent): boolean => /chip|row|post/.test(i?.kind as string);

/** CAM-14: the moves of a window in one step, from the view `from`. */
function track(ctx: DrawContext, f: Frame, step: TimelineStep, from: Area): Move[] {
  const moves: Move[] = [];
  const margin = f.hero ? CROP_PADDING / 2 : CROP_PADDING;
  let view = from;
  /** The time from which the camera is free: what it showed last has ended. */
  let free = 0;
  const hold = (...parts: Area[][]): Area => around(parts.flat(), margin);
  const room = (id: string): Area => hold(spot(ctx, id));
  /** Whether a window can hold the two, with less than the usual space around them. */
  const join = (a: Area, b: Area): boolean => fits(f, around([a, b], -margin));
  /** Show `seen`, which `want` and `must` place, unless the view shows it already. */
  const go = (start: number, end: number, want: Area, must = want, seen = want): void => {
    if (shows(f, view, seen)) return;
    view = lookAt(f, 1, want, must);
    moves.push({ start, end: Math.max(start, Math.min(end, step.duration)), view });
    free = end;
  };
  /** What a window can have to follow. */
  const events = step.intents.filter((i) => still(i) || /travel|absorb|timeout/.test(i.kind));
  const last = events.at(-1);
  /**
   * The change on which a step that ends with a change of state must end. A node that fails comes
   * before each place that the window cannot hold with it. A node that starts to wait is for the
   * next step, so the table that changed last stays.
   */
  const role = ctx.state.nodes.get(idOf(last?.target ?? ''))?.chip?.role;
  const final = /failed|unknown/.test(role as string)
    ? last
    : role === 'waiting' && events.findLast((i) => /row|post|timeout/.test(i.kind));
  events.forEach((i, n) => {
    const { start, target, kind } = i;
    const end = start + i.duration;
    const early = Math.max(free, start - MOTION.settle);
    const edge = railOf(ctx, target);
    if (kind === 'travel' && edge) {
      const source = spot(ctx, edge.from);
      const goal = spot(ctx, edge.to);
      const message = slip(ctx, target, i.to as PacketPlace);
      const want = hold(source, goal, message);
      const rail = hold(source, goal);
      if (fits(f, rail)) {
        let row = want;
        if (f.hero) {
          // The end of the row comes before the side of a node. A still has an order marker there.
          // Where its row does not fit, the badge at the start is all out: no edge cuts it.
          const [left, right] = want[0];
          let end = i.duration ? right : right + HERO_MARKER;
          let start = Math.max(left, end - f.size[0]);
          if (end > right && start > left + 1) {
            start = left + HERO_BADGE;
            end = start + f.size[0];
          }
          row = [[start, end], want[1]];
        }
        go(early, early + MOTION.settle, row, f.hero ? row : rail);
      } else {
        // RSP-6: the window starts on the source, then goes to the other end with the slip. A slip
        // that is lost on the way ends at the middle of the rail.
        const lost = i.to === 'mid';
        const first = room(edge.from);
        const begin = shows(f, view, first) ? Math.max(free, start) : (early + end) / 2;
        go(early, begin, hold(source, slip(ctx, target, 'from')), first, first);
        // Up and down it is on the node only, so a chip above the other end is whole or all out.
        const last = lost ? hold(message) : room(edge.to);
        // It leans to a packet that a drop left there, so that its tags and its badge show. The hero
        // keeps its own rule.
        const left = [...ctx.state.packets.values()].find((p) => !f.hero && p.form === 'failed');
        const lean = left ? hold(packetBoxes(ctx, left).map(areaOf)) : hold(goal, message);
        // NEP-18 rule 3a: with one bend, it goes by the corner, where the packet turns.
        const [u, corner] = bendOf(ctx.routes.get(edge.id) as Route, i.easing);
        const turn = lost ? begin : begin + (end - begin) * u;
        if (turn > begin) go(begin, turn, hold([corner]));
        go(turn, end, lost ? want : [lean[0], last[1]], last, last);
      }
    } else if (kind !== 'absorb') {
      // A place that changes just before a packet leaves gets no move: the window would go there
      // and back with no time to read it. Of places that change in turn it goes to the first.
      const rest = events.slice(n);
      const next = rest.find((o) => !still(o));
      const brief =
        still(i) && (still(events[n - 1]) || (next && next.start < start + 2 * MOTION.settle));
      const own = room(idOf(target));
      const other = room(idOf((final || i).target));
      const place = next || shows(f, view, own) || join(own, other) ? own : other;
      const middle = lookAt(f, 1, place);
      const [[x0, x1], y] = place;
      let must = place;
      // A node's chip is at its right.
      let seen: Area = target.startsWith('node') ? [[(x0 + x1) / 2, x1], y] : place;
      // Where they fit, the window also holds the places that change next, and each node that its
      // edge would cut.
      for (const { id } of ctx.spec.nodes) {
        const near = room(id);
        const turns = rest
          .slice(1)
          .some((o) => o.start < (next?.start ?? 1 / 0) && idOf(o.target) === id);
        if ((turns || meet(middle, near)) && join(must, near)) {
          must = around([must, near]);
          if (turns) seen = around([seen, near]);
        }
      }
      if (!brief) go(early, early + MOTION.settle, place, must, seen);
    }
    free = Math.max(free, end);
  });
  return moves;
}

/** A run at one step. */
interface Run {
  readonly step: TimelineStep;
  readonly ctx: DrawContext;
}

/**
 * CAM-12: the window of the two runs of compare mode at one step. It is the smallest window that
 * holds what both light. Where that is too large, it holds the node that receives last in each run.
 * Then it takes in each node that its edge would cut, where there is room, with the chip above it.
 */
function shared(runs: readonly Run[], f: Frame, lit: readonly Area[]): Area {
  /** `areas` with the space around them, and above them the space of a chip. */
  const room = (areas: readonly Area[]): Area => {
    const [x, [top, bottom]] = around(areas, CROP_PADDING);
    return [x, [top - CHIP_SPACE, bottom]];
  };
  const all = lit[0] ? room(lit) : home(f);
  /** In each run, the node that receives last, then the slip that it gets, with its tags. */
  const ends = runs.map(({ step, ctx }) => {
    const target =
      step.intents.findLast((i) => i.kind === 'travel' && i.to !== 'mid')?.target ?? '';
    return [spot(ctx, railOf(ctx, target)?.to ?? ''), slip(ctx, target, 'to')] as const;
  });
  const goal = ends.flatMap(([node]) => node);
  let must = goal[0]
    ? ([room(ends.flat(2)), room(goal)].find((a) => fits(f, a)) ?? around(goal, CROP_PADDING))
    : lit[0] && all;
  let view = lookAt(f, 1, all, must || all);
  for (const { ctx } of runs)
    for (const node of ctx.spec.nodes) {
      const near = room([nodesArea([node])]);
      const pair = must ? around([must, near]) : near;
      if (meet(view, near) && !shows(f, view, near) && fits(f, pair))
        view = lookAt(f, 1, all, (must = pair));
    }
  return view;
}

/**
 * The camera's plan of each step, made when a step is first asked for: a bar that gets one more line
 * can resize the scenes in the frame of a step change, and that frame needs the plan of one step.
 * A window that follows one run starts each step where the one before ends.
 * With `side`, the second run of compare mode, the two scenes have one view (CAM-12): a step has
 * one move, to the smallest window that holds what both runs light. A window too small for that
 * holds the node that receives last in each run.
 */
export function planner(player: Player, f: Frame, side?: Player | null): Planner {
  const plans: StepPlan[] = [];
  const make = (index: number): StepPlan => {
    const runs = [player, side].flatMap((p) => {
      const line = p?.timelineAt(index);
      const step = line?.steps[index];
      const state = line?.frames[index + 1];
      return line && step && state
        ? [{ step, ctx: makeContext(line.spec, state, 'full', step, '', f.scale) }]
        : [];
    });
    const [run] = runs;
    const lit = runs.flatMap((r) => litOf(r.ctx));
    /** A window on the scene. With one run it follows the lit elements (CAM-14). */
    const crop = cropped(f) && (side ?? lit[0]);
    const before = (): Area => (index > 0 ? at(index - 1).to : home(f));
    const moves = !run
      ? []
      : crop && !side
        ? track(run.ctx, f, run.step, before())
        : [{ start: 0, end: MOTION.settle, view: crop ? shared(runs, f, lit) : litView(lit, f) }];
    return { moves, to: moves.at(-1)?.view ?? before() };
  };
  const at: Planner = (index) => (plans[index] ??= make(index));
  return at;
}

/** The plans of all the steps, in step order. */
export const plan = (player: Player, f: Frame, side?: Player | null): StepPlan[] =>
  Array.from({ length: player.stepCount }, (_, index) => index).map(planner(player, f, side));
