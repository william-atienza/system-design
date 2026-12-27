// What every component needs to draw one frame.
import type { MotionMode } from '../../scheduler/motion.ts';
import type { TimelineStep } from '../../scheduler/timeline.ts';
import type { NodeSpec, RowState, SceneSpec, SceneState } from '../../scene/types.ts';
import { route, type Route } from './edge-router.ts';
import { EDGE_VERTICAL_MIN, SCENE_SCALE_MAX, SCENE_SCALE_MIN } from './constants.ts';
import { reuse } from './reuse.ts';
import { num } from './vtree.ts';

export interface DrawContext {
  readonly spec: SceneSpec;
  readonly state: SceneState;
  readonly motion: MotionMode;
  readonly step: TimelineStep | null;
  readonly nodes: ReadonlyMap<string, NodeSpec>;
  readonly routes: ReadonlyMap<string, Route>;
  /** MON-5: each key's pattern index, in first-appearance order. */
  readonly keys: ReadonlyMap<string, number>;
  /** Prefix of the `id` attributes, unique per player on a page. */
  readonly prefix: string;
  /** 1 / scene scale: sprites are drawn at device size (ID-6). */
  readonly sprite: number;
  /** The scene scale, 0.72 to 1 (ID-5): scene px to device px. */
  readonly scale: number;
  /**
   * In a stage, the old rows each store's crossfade twins show: the table's columns are sized
   * over them too, so the twin and the live row share columns and neither cuts an amount.
   */
  readonly twinRows?: ReadonlyMap<string, readonly RowState[]>;
}

/** What a scene spec alone gives: it is worked out once for each spec. */
const geometry = reuse<Pick<DrawContext, 'nodes' | 'routes' | 'keys'>>();

export function makeContext(
  spec: SceneSpec,
  state: SceneState,
  motion: MotionMode,
  step: TimelineStep | null,
  prefix: string,
  scale: number,
): DrawContext {
  const { nodes, routes, keys } = geometry(spec, [], () => {
    const nodes = new Map(spec.nodes.map((n) => [n.id, n]));
    const routes = new Map<string, Route>();
    for (const e of spec.edges) {
      const from = nodes.get(e.from);
      const to = nodes.get(e.to);
      if (!from || !to) continue;
      // NEP-18 rules 3b and 3c: another pair, from above, ends at the top port of the lower box.
      const [upper, lower] = to.y > from.y ? [from, to] : [to, from];
      const busy = spec.edges.some(
        (o) =>
          o.shift &&
          o.to === lower.id &&
          o.from !== upper.id &&
          lower.y - (nodes.get(o.from)?.y ?? lower.y) >= EDGE_VERTICAL_MIN,
      );
      routes.set(e.id, route(from, to, e.shift, busy));
    }
    return { nodes, routes, keys: new Map(spec.keys.map((k, i) => [k, i])) };
  });
  return { spec, state, motion, step, nodes, routes, keys, prefix, sprite: 1 / scale, scale };
}

/** A frame length in scene px, as device px inside a sprite group (ID-8). */
export function px(ctx: DrawContext, sceneLength: number): number {
  return Math.round(sceneLength * ctx.scale * 100) / 100;
}

/** The node-name type role is 12 / 16 below this scale, and a node's content packs tighter. */
export const COMPACT_SCALE = 0.86;

export function compact(ctx: DrawContext): boolean {
  return ctx.scale < COMPACT_SCALE;
}

/** PAL-11: `ls-dim` when the step lit something and not this element. */
export function dimClass(ctx: DrawContext, id: string): string | null {
  return ctx.state.lit.size > 0 && !ctx.state.lit.has(id) ? 'ls-dim' : null;
}

export function classes(...names: (string | null | false | undefined)[]): string {
  return names.filter((n): n is string => typeof n === 'string' && n.length > 0).join(' ');
}

/** ID-24: `ls-lit` on a node the step lit: its plate is ink. A dimmed node has none. */
export function litClass(ctx: DrawContext, id: string): string | null {
  return ctx.state.lit.has(id) ? 'ls-lit' : dimClass(ctx, id);
}

/** `translate(x y)`, with the sprite scale when it is not 1. */
export function spriteAt(ctx: DrawContext, x: number, y: number): string {
  const k = Math.round(ctx.sprite * 1000) / 1000;
  return k === 1
    ? `translate(${num(x)} ${num(y)})`
    : `translate(${num(x)} ${num(y)}) scale(${String(k)})`;
}

/** The scene scale an option asks for, clamped to SCENE_SCALE_MIN to SCENE_SCALE_MAX (ID-5). */
export function clampScale(scale: number | undefined): number {
  return Math.min(SCENE_SCALE_MAX, Math.max(SCENE_SCALE_MIN, scale ?? 1));
}
