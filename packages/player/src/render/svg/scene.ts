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
import { charsIn, stamp } from './glyphs.ts';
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

/** How many lanes on each side of a route, along the port side, a badge search tries. */
const BADGE_LANES_PER_SIDE = 12;
/** How many rows beyond the first segment's straight part a badge search tries. */
const BADGE_ROWS_BEYOND = 8;

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

function grow(b: Box, by: number): Box {
  return { x: b.x - by, y: b.y - by, width: b.width + 2 * by, height: b.height + 2 * by };
}

/** The outward normal of the side of `box` that `p` lies on (a port). */
function outward(box: Box, p: { x: number; y: number }): { x: number; y: number } {
  const d = [
    [Math.abs(p.y - (box.y + box.height)), 0, 1],
    [Math.abs(p.y - box.y), 0, -1],
    [Math.abs(p.x - box.x), -1, 0],
    [Math.abs(p.x - (box.x + box.width)), 1, 0],
  ] as const;
  const best = d.reduce((m, c) => (c[0] < m[0] ? c : m));
  return { x: best[1], y: best[2] };
}

/**
 * Reduced-motion order badges (MON-9, NEP-30, A11Y-3, A11Y-5). Each sits beside its route, just
 * outside the from node, in the first free slot. Slots lie on a grid one stamp and a gap apart:
 * along the straight part of the first segment, in lanes on alternate sides of the route (that
 * is, along the port side), then in rows beyond the segment. A slot is free when it lies in the
 * scene, keeps ORDER_BADGE_OFFSET from every node, covers no packet, tag or stamp (`obstacles`)
 * and keeps TAG_GAP from every badge placed before it. A first segment of zero length takes the
 * port side's outward normal as its direction. The search is bounded; if no slot is free, the
 * badge takes the first slot, the one nearest its port.
 */
export function orderBadges(ctx: DrawContext, obstacles: readonly Box[]): VNode[] {
  if (ctx.motion !== 'reduce' || !ctx.step) return [];
  const out: VNode[] = [];
  const seen = new Set<string>();
  const clear = ORDER_BADGE_OFFSET * ctx.sprite - 0.01;
  const taken: Box[] = [
    ...obstacles,
    ...[...ctx.nodes.values()].map((n) => grow(nodeBox(n), clear)),
  ];
  const size = STAMP_SIZE * ctx.sprite;
  const scene: Box = { x: 0, y: 0, width: SCENE_WIDTH, height: SCENE_HEIGHT };
  const inside = (b: Box) =>
    b.x >= scene.x &&
    b.y >= scene.y &&
    b.x + b.width <= scene.width &&
    b.y + b.height <= scene.height;
  for (const intent of ctx.step.intents) {
    if (intent.kind !== 'appear' || intent.order === undefined) continue;
    const msg = intent.target.slice('packet:'.length).split('#')[0] ?? '';
    const edge = ctx.state.messages.get(msg)?.edge;
    const r = edge === undefined ? undefined : ctx.routes.get(edge);
    const start = r?.points[0];
    const next = r?.points[1];
    if (!r || !start || !next || seen.has(intent.target)) continue;
    seen.add(intent.target);
    let dx = Math.sign(next.x - start.x);
    let dy = Math.sign(next.y - start.y);
    if (dx === 0 && dy === 0) {
      const from = ctx.nodes.get(ctx.spec.edges.find((e) => e.id === edge)?.from ?? '');
      const n = from ? outward(nodeBox(from), start) : { x: 0, y: 1 };
      dx = n.x;
      dy = n.y;
    }
    // Slots in sprite px: one stamp and a gap apart, the first 8 px off the node side, along the
    // straight part of the first segment (it ends a corner radius before its bend).
    const pitch = STAMP_SIZE + TAG_GAP;
    const off = ORDER_BADGE_OFFSET + STAMP_SIZE / 2;
    const bend = r.points.length > 2 ? EDGE_RADIUS : 0;
    const segment = (Math.hypot(next.x - start.x, next.y - start.y) - bend) / ctx.sprite;
    const perLane = Math.max(1, charsIn(segment - off - STAMP_SIZE / 2, pitch) + 1);
    const slot = (row: number, lane: number): Box => {
      const along = off + row * pitch;
      const side = (lane % 2 === 0 ? 1 : -1) * (off + Math.floor(lane / 2) * pitch);
      const x = start.x + (dx * along + dy * side) * ctx.sprite;
      const y = start.y + (dy * along - dx * side) * ctx.sprite;
      return { x: x - size / 2, y: y - size / 2, width: size, height: size };
    };
    const free = (b: Box) => inside(b) && !taken.some((t) => overlaps(b, t));
    const lanes = 2 * BADGE_LANES_PER_SIDE;
    let box: Box | undefined;
    for (let lane = 0; lane < lanes && !box; lane++)
      for (let row = 0; row < perLane && !box; row++) {
        const b = slot(row, lane);
        if (free(b)) box = b;
      }
    for (let row = perLane; row < perLane + BADGE_ROWS_BEYOND && !box; row++)
      for (let lane = 0; lane < lanes && !box; lane++) {
        const b = slot(row, lane);
        if (free(b)) box = b;
      }
    box ??= slot(0, 0);
    // Badges keep a TAG_GAP apart, also across ports whose slot grids differ (QA #86).
    taken.push(grow(box, TAG_GAP * ctx.sprite - 0.01));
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
  // A11Y-11: nodes are in reading order, by zone and then left to right, so the focus order
  // follows the DOM order.
  const zoneOrder = new Map(frame.spec.zones.map((z, i) => [z.id, i] as const));
  const reading = [...frame.spec.nodes].sort(
    (a, b) => (zoneOrder.get(a.zone) ?? 0) - (zoneOrder.get(b.zone) ?? 0) || a.x - b.x || a.y - b.y,
  );
  const nodes = reading.map((n) => drawNode(ctx, n, extras.chips?.get(n.id) ?? null));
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
