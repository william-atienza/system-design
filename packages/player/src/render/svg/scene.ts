// Assemble one frame's virtual SVG tree, in the layer order of ID-4: pattern definitions, zones,
// edges with their badges, nodes, packets with their tags, order badges. Enforces the scale
// limits (NEP-31, PERF-1) as typed errors.
import { PlayerError } from '../../errors.ts';
import {
  EDGES_MAX,
  NODES_MAX,
  SCENE_HEIGHT,
  SCENE_WIDTH,
  SVG_ELEMENTS_MAX,
} from '../../scheduler/motion.ts';
import type { PacketState, Role, RowState } from '../../scene/types.ts';
import type { Frame } from '../renderer.ts';
import {
  EDGE_RADIUS,
  KEY_PATTERNS_MAX,
  ORDER_BADGE_OFFSET,
  STAMP_SIZE,
  TAG_GAP,
} from './constants.ts';
import { clampScale, makeContext, spriteAt, type DrawContext } from './context.ts';
import { drawEdge } from './edge.ts';
import { nodeBox, type Box } from './edge-router.ts';
import { stamp } from './glyphs.ts';
import { drawNode } from './node.ts';
import { drawPacket, packetBoxes } from './packet.ts';
import { drawZones } from './zones.ts';
import { SVG_NS, countElements, h, type VNode } from './vtree.ts';

export interface SceneOptions {
  /** Prefix of `id` attributes, unique per player on a page. Default `ls-`. */
  readonly prefix?: string;
  /** Scene scale, 0.72 to 1 (ID-5). Sprites are drawn at 1 / scale. Default 1. */
  readonly scale?: number;
  /** `sheet` or `vault` sets `data-theme`; absent follows the system (ID-19). */
  readonly theme?: 'sheet' | 'vault' | undefined;
  /** The scene's accessible name. */
  readonly label?: string;
}

/** Extra elements a staging frame adds (crossfade twins and packets that appear in the step). */
export interface Extras {
  readonly packets?: readonly { packet: PacketState; id: string }[];
  readonly chips?: ReadonlyMap<string, VNode>;
  readonly rows?: readonly { readonly node: string; readonly row: VNode }[];
  /** The old rows of the crossfade twins, by store: tables size their columns over them too. */
  readonly twinRows?: ReadonlyMap<string, readonly RowState[]>;
}

/** MON-5: hue-neutral key patterns in order: diagonal lines, dots, horizontal lines, cross-hatch. */
const KEY_PATTERN_PATHS = [
  'M0,4 L4,0',
  'M1.5,2 a0.5,0.5 0 1 0 1,0 a0.5,0.5 0 1 0 -1,0',
  'M0,2 H4',
  'M0,4 L4,0 M0,0 L4,4',
];

function defs(ctx: DrawContext): VNode | null {
  const keys = ctx.spec.keys.slice(0, KEY_PATTERNS_MAX);
  if (keys.length === 0) return null;
  const patterns = keys.flatMap((_, i) =>
    ['', '-dim'].map((suffix) =>
      h(
        'pattern',
        {
          id: `${ctx.prefix}key-${String(i)}${suffix}`,
          width: 4,
          height: 4,
          patternUnits: 'userSpaceOnUse',
        },
        h('path', {
          class: `ls-key-pattern${suffix ? ' ls-key-pattern--dim' : ''}`,
          d: KEY_PATTERN_PATHS[i] ?? '',
        }),
      ),
    ),
  );
  return h('defs', {}, ...patterns);
}

/** A11Y-3 and NEP-30: in reduced motion, each message of the step gets an order badge at its from end. */
/** How many lanes beside a route a badge stack may use, on each side, before it gives up. */
const BADGE_LANES_MAX = 8;

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/**
 * Reduced-motion order badges (MON-9, A11Y-3, A11Y-5). Each sits beside its route, just outside
 * the from node, in the first free slot: along the straight part of the first segment, then in
 * further lanes beside it, then on the other side. A slot is free when the badge covers no node,
 * no packet or tag (`obstacles`) and keeps TAG_GAP from every badge placed before it. Edges that
 * fan out of one side share the port (NEP-18 rule 5); their first segments can differ in length,
 * so each badge takes the first free slot rather than a slot counted per port.
 */
function orderBadges(ctx: DrawContext, obstacles: readonly Box[]): VNode[] {
  if (ctx.motion !== 'reduce' || !ctx.step) return [];
  const out: VNode[] = [];
  const seen = new Set<string>();
  const taken: Box[] = [...obstacles, ...[...ctx.nodes.values()].map(nodeBox)];
  const size = STAMP_SIZE * ctx.sprite;
  for (const intent of ctx.step.intents) {
    if (intent.kind !== 'appear' || intent.order === undefined) continue;
    const msg = intent.target.slice('packet:'.length).split('#')[0] ?? '';
    const edge = ctx.state.messages.get(msg)?.edge;
    const r = edge === undefined ? undefined : ctx.routes.get(edge);
    const start = r?.points[0];
    const next = r?.points[1];
    if (!r || !start || !next || seen.has(intent.target)) continue;
    seen.add(intent.target);
    const dx = Math.sign(next.x - start.x);
    const dy = Math.sign(next.y - start.y);
    // Slots in sprite px: one stamp and a gap apart, the first 8 px off the node side, along the
    // straight part of the first segment (it ends a corner radius before its bend).
    const pitch = STAMP_SIZE + TAG_GAP;
    const off = ORDER_BADGE_OFFSET + STAMP_SIZE / 2;
    const bend = r.points.length > 2 ? EDGE_RADIUS : 0;
    const segment = (Math.hypot(next.x - start.x, next.y - start.y) - bend) / ctx.sprite;
    const perLane = Math.max(1, Math.floor((segment - off - STAMP_SIZE / 2) / pitch) + 1);
    const slot = (n: number): Box => {
      const lane = Math.floor(n / perLane);
      const along = off + (n % perLane) * pitch;
      const side = (lane % 2 === 0 ? 1 : -1) * (off + Math.floor(lane / 2) * pitch);
      const x = start.x + (dx * along + dy * side) * ctx.sprite;
      const y = start.y + (dy * along - dx * side) * ctx.sprite;
      return { x: x - size / 2, y: y - size / 2, width: size, height: size };
    };
    const slots = perLane * 2 * BADGE_LANES_MAX;
    let n = 0;
    while (n < slots - 1 && taken.some((b) => overlaps(slot(n), b))) n++;
    const box = slot(n);
    // Badges keep a TAG_GAP apart, also across ports whose slot grids differ (QA #86).
    const gap = TAG_GAP * ctx.sprite - 0.01;
    taken.push({
      x: box.x - gap,
      y: box.y - gap,
      width: box.width + 2 * gap,
      height: box.height + 2 * gap,
    });
    out.push(
      h(
        'g',
        {
          class: 'ls-order',
          'data-id': `order:${intent.target}`,
          transform: spriteAt(ctx, box.x + size / 2, box.y + size / 2),
        },
        stamp(intent.order, 0, 0),
      ),
    );
  }
  return out;
}

export function checkScale(frame: Frame): void {
  if (frame.spec.nodes.length > NODES_MAX) {
    throw new PlayerError(
      'scale-limit',
      `a scene has at most ${String(NODES_MAX)} nodes, not ${String(frame.spec.nodes.length)}`,
    );
  }
  if (frame.spec.edges.length > EDGES_MAX) {
    throw new PlayerError(
      'scale-limit',
      `a scene has at most ${String(EDGES_MAX)} edges, not ${String(frame.spec.edges.length)}`,
    );
  }
}

export function sceneTree(frame: Frame, options: SceneOptions = {}, extras: Extras = {}): VNode {
  checkScale(frame);
  const scale = clampScale(options.scale);
  const base = makeContext(
    frame.spec,
    frame.state,
    frame.motion,
    frame.step,
    options.prefix ?? 'ls-',
    scale,
  );
  const ctx: DrawContext = extras.twinRows ? { ...base, twinRows: extras.twinRows } : base;
  // NEP-22: an edge takes the state of a message travelling on it; ghosts do not colour it.
  const travelling = new Map<string, Role>();
  for (const p of [
    ...frame.state.packets.values(),
    ...(extras.packets ?? []).map((e) => e.packet),
  ]) {
    if (p.form === 'flight' && !p.ghost && !travelling.has(p.edge)) travelling.set(p.edge, p.role);
  }
  const obstacles = [
    ...frame.state.packets.values(),
    ...(extras.packets ?? []).map((e) => e.packet),
  ].flatMap((p) => packetBoxes(ctx, p));
  const packets = [
    ...[...frame.state.packets.values()].map((p) => drawPacket(ctx, p)),
    ...(extras.packets ?? []).map(({ packet, id }) => drawPacket(ctx, packet, id)),
  ];
  const nodes = frame.spec.nodes.map((n) => drawNode(ctx, n, extras.chips?.get(n.id) ?? null));
  const rows = (extras.rows ?? []).map(({ node, row }) => {
    const spec = ctx.nodes.get(node);
    if (!spec) return null;
    const box = nodeBox(spec);
    return h(
      'g',
      { class: 'ls-node ls-node--twin', transform: `translate(${String(box.x)} ${String(box.y)})` },
      h('g', { transform: spriteAt(ctx, 0, 0) }, row),
    );
  });
  const tree = h(
    'svg',
    {
      xmlns: SVG_NS,
      class: 'ls-scene',
      viewBox: `0 0 ${String(SCENE_WIDTH)} ${String(SCENE_HEIGHT)}`,
      role: 'group',
      'aria-label': options.label ?? 'Scene',
      'data-theme': options.theme,
      'data-motion': frame.motion === 'reduce' ? 'reduce' : undefined,
    },
    defs(ctx),
    h('g', { class: 'ls-layer ls-layer--zones' }, ...drawZones(ctx)),
    h(
      'g',
      { class: 'ls-layer ls-layer--edges' },
      ...frame.spec.edges.map((e) => drawEdge(ctx, e, travelling.get(e.id) ?? null)),
    ),
    h('g', { class: 'ls-layer ls-layer--nodes' }, ...nodes, ...rows),
    h('g', { class: 'ls-layer ls-layer--packets' }, ...packets),
    h('g', { class: 'ls-layer ls-layer--badges' }, ...orderBadges(ctx, obstacles)),
  );
  return checkElementCount(tree);
}

/** PERF-1: a scene of more than SVG_ELEMENTS_MAX elements, the root included, is a scale-limit. */
export function checkElementCount(tree: VNode): VNode {
  const count = countElements(tree);
  if (count > SVG_ELEMENTS_MAX) {
    throw new PlayerError(
      'scale-limit',
      `a scene has at most ${String(SVG_ELEMENTS_MAX)} SVG elements, not ${String(count)}`,
    );
  }
  return tree;
}

export { makeContext };
