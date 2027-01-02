// Assemble one frame's virtual SVG tree, in the layer order of ID-4: pattern definitions, zone
// bands, rails, rail badges, nodes with their plates and chips, packets with their tags, order
// badges. Enforces the scale
// limits (NEP-31, PERF-1) as typed errors.
import { accents } from '../../anim/accents.ts';
import { ERROR_TEXT, PlayerError } from '../../errors.ts';
import {
  EDGES_MAX,
  NODES_MAX,
  SCENE_HEIGHT,
  SCENE_WIDTH,
  SVG_ELEMENTS_MAX,
} from '../../scheduler/motion.ts';
import type { EdgeSpec, NodeSpec, PacketState, Role, RowState } from '../../scene/types.ts';
import type { Frame } from '../renderer.ts';
import {
  EDGE_BADGE_SIZE,
  EDGE_RADIUS,
  KEY_PATTERNS_MAX,
  NODE_PLATE_OFFSET,
  ORDER_BADGE_OFFSET,
  REST_PAST,
  STAMP_SIZE,
  TAG_GAP,
} from './constants.ts';
import { clampScale, makeContext, spriteAt, type DrawContext } from './context.ts';
import { badgeGlyph, drawEdge, drawEdgeBadge, edgeRole, type BadgeSpot } from './edge.ts';
import { nodeBox, type Box, type Point } from './edge-router.ts';
import { stamp, stampWidth } from '../../glyphs/stamps.ts';
import { charsIn } from './glyphs.ts';
import { drawNode } from './node.ts';
import {
  chipBox,
  drawPacket,
  packetBoxes,
  stackResting,
  tagRowEnd,
  type RestingPacket,
} from './packet.ts';
import { restingPackets } from './rest.ts';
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
  readonly chips?: ReadonlyMap<string, readonly (VNode | null)[]>;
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

/**
 * Design's ruling on #180: a free order-badge slot farther than this from its route's line, in
 * scene px, is replaced by a spot on its own resting packet's tag row.
 */
const ATTACH_DISTANCE = 24;
/** Places tried along a packet's tag row for an attached order badge. */
const ATTACH_TRIES = 4;
/** How far (scene px at scale 1) along a packet's tag row a badge still reads as on that row. */
const OTHER_ROW_REACH = 28;

/** Boxes that only touch, to within rounding (0.01 scene px), do not overlap. */
const TOUCH = 0.01;

function overlaps(a: Box, b: Box): boolean {
  return (
    a.x < b.x + b.width - TOUCH &&
    b.x < a.x + a.width - TOUCH &&
    a.y < b.y + b.height - TOUCH &&
    b.y < a.y + a.height - TOUCH
  );
}

function grow(b: Box, by: number): Box {
  return { x: b.x - by, y: b.y - by, width: b.width + 2 * by, height: b.height + 2 * by };
}

/** The box whose centre is given in place of its corner. */
function centred(b: Box): Box {
  return { ...b, x: b.x - b.width / 2, y: b.y - b.height / 2 };
}

/** Whether a box lies in the scene. */
function inside(b: Box): boolean {
  return b.x >= 0 && b.y >= 0 && b.x + b.width <= SCENE_WIDTH && b.y + b.height <= SCENE_HEIGHT;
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

function centre(b: Box): Point {
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/** The distance from `p` to the nearest point of a route's line, in scene px. */
function distanceToRoute(points: readonly Point[], p: Point): number {
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (!a || !b) continue;
    const len2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
    const t =
      len2 === 0
        ? 0
        : Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / len2));
    best = Math.min(best, Math.hypot(p.x - (a.x + t * (b.x - a.x)), p.y - (a.y + t * (b.y - a.y))));
  }
  return best;
}

/** Thickness of a route line as an obstacle, in scene px: badges keep off other routes. */
const LINE_OBSTACLE = 2;

/** The box around a segment, `past` longer at each end. */
function lineBox(a: Point, b: Point, half: number, past: number): Box {
  const [x, y] = a.x === b.x ? [half, past] : [past, half];
  return {
    x: Math.min(a.x, b.x) - x,
    y: Math.min(a.y, b.y) - y,
    width: Math.abs(b.x - a.x) + 2 * x,
    height: Math.abs(b.y - a.y) + 2 * y,
  };
}

/**
 * Thin boxes along each segment of every route but `except`'s (#157 item 4), as far past its ends
 * as a packet may rest, so the row of such a packet does not pass around the end of a line.
 */
function routeLines(ctx: DrawContext, except?: string): Box[] {
  const out: Box[] = [];
  for (const [id, r] of ctx.routes) {
    if (id === except) continue;
    for (let i = 1; i < r.points.length; i++) {
      const a = r.points[i - 1];
      const b = r.points[i];
      if (!a || !b) continue;
      out.push(lineBox(a, b, LINE_OBSTACLE / 2, REST_PAST * ctx.sprite));
    }
  }
  return out;
}

/** Steps tried each way from the midpoint, along the route and across it, for an edge badge. */
const EDGE_BADGE_STEPS = 6;

/** Steps along the route and across it. */
type Offset = readonly [number, number];

/**
 * The slots of a badge, nearest first, and never on the route itself. At one distance the order is
 * the order of the loops: ahead first, then the right side.
 */
const OFFSETS: Offset[] = [];
for (let a = EDGE_BADGE_STEPS; a >= -EDGE_BADGE_STEPS; a--)
  for (let b = EDGE_BADGE_STEPS; b >= -EDGE_BADGE_STEPS; b--) if (b !== 0) OFFSETS.push([a, b]);
const away = ([a, b]: Offset) => Math.max(Math.abs(a), Math.abs(b));
OFFSETS.sort(
  (p, q) => away(p) - away(q) || Math.abs(p[1]) - Math.abs(q[1]) || Math.abs(p[0]) - Math.abs(q[0]),
);

/**
 * Where each rail badge sits: beside the midpoint of its route (PAL-16), one badge and a gap from
 * the line, in the nearest free slot of a grid of that pitch. A slot is free when it lies in the
 * scene and covers no packet with its tags and stamp, no node or chip, no other route and no badge placed
 * before it (A11Y-33, #215, #157 item 6). A label (NEP-34) has its own size and
 * its own step across the rail. If no slot is free the badge takes the first.
 */
export function edgeBadgeSpots(
  ctx: DrawContext,
  packets: readonly Box[],
  travelling: ReadonlyMap<string, Role>,
): Map<string, BadgeSpot> {
  const spots = new Map<string, BadgeSpot>();
  const labels = accents.labels?.(ctx);
  const size = EDGE_BADGE_SIZE * ctx.sprite;
  const pitch = (EDGE_BADGE_SIZE + TAG_GAP) * ctx.sprite;
  // A node covers its plate too (ID-24): the badges are under both.
  const nodes = [...ctx.nodes.values()].map((n) => {
    const b = nodeBox(n);
    return { ...b, height: b.height + NODE_PLATE_OFFSET * ctx.sprite };
  });
  const placed: Box[] = [];
  // A cross marks the break where a dropped packet rests, so it takes the nearest slot first.
  const cross = (edge: EdgeSpec) => Number(ctx.state.edges.get(edge.id)?.badge === 'cross');
  for (const edge of [...ctx.spec.edges].sort((a, b) => cross(b) - cross(a))) {
    const label = labels?.get(edge.id);
    const r = ctx.routes.get(edge.id);
    if (!r || !(label ?? badgeGlyph(ctx, edge, edgeRole(ctx, edge, travelling.get(edge.id)))))
      continue;
    const taken = [...packets, ...placed, ...nodes, ...routeLines(ctx, edge.id)];
    const { x: dx, y: dy } = r.midDir;
    const shape = label ?? { width: size, height: size };
    /** One step across the rail. */
    const across = !label
      ? { x: -dy * pitch, y: dx * pitch }
      : dy
        ? { x: label.across, y: 0 }
        : { x: 0, y: label.across };
    const slot = ([a, b]: Offset): BadgeSpot => ({
      ...shape,
      x: r.mid.x + dx * a * pitch + across.x * b,
      y: r.mid.y + dy * a * pitch + across.y * b,
    });
    const free = (o: Offset) => {
      const b = centred(slot(o));
      return inside(b) && !taken.some((t) => overlaps(b, t));
    };
    // A label keeps to the outer side of its rail while a slot there is free.
    const spot = slot(
      (label && OFFSETS.find((o) => o[1] > 0 && free(o))) ?? OFFSETS.find(free) ?? [0, 1],
    );
    spots.set(edge.id, spot);
    placed.push(grow(centred(spot), TAG_GAP * ctx.sprite - 0.01));
  }
  return spots;
}

/**
 * Reduced-motion order badges (MON-9, NEP-30, A11Y-3, A11Y-5). Each sits beside its route, just
 * outside the from node, in the first free slot. Slots lie on a grid one stamp and a gap apart:
 * along the straight part of the first segment, in lanes on alternate sides of the route (that
 * is, along the port side), then in rows beyond the segment. A slot is free when it lies in the
 * scene, keeps ORDER_BADGE_OFFSET from every node, half a TAG_GAP from every packet
 * (`packets`), covers no obstacle (`obstacles`) and keeps TAG_GAP from every badge placed before
 * it. A first segment of zero length takes the port side's outward normal as its direction. The
 * search is bounded; if no slot is free, the badge takes the first slot, the one nearest its port.
 *
 * Attached to its packet (Design's ruling on #180): when the route's own resting packet (`packets`)
 * covers the nearest slots and the free slot found is more than ATTACH_DISTANCE from
 * the route's line, the badge sits on that packet's tag row instead: centred on the row, one
 * TAG_GAP after the last tag, or just before the packet. It does so only where that spot is free by
 * the same rules, or where the spot before the packet is on the rail itself and empty; else it
 * keeps the free slot. A route whose tags stack below its packet has no row and is unchanged.
 * Round 3: the search skips slots level with another packet's tag row (within one badge slot of it),
 * and a badge left on one moves to its own packet's row the same way.
 */
export function orderBadges(
  ctx: DrawContext,
  obstacles: readonly Box[],
  packets: readonly RestingPacket[] = [],
): VNode[] {
  if (ctx.motion !== 'reduce' || !ctx.step) return [];
  const out: VNode[] = [];
  const seen = new Set<string>();
  const clear = ORDER_BADGE_OFFSET * ctx.sprite - 0.01;
  const bare = [...ctx.nodes.values()].map(nodeBox);
  const nodeBoxes = bare.map((b) => grow(b, clear));
  const taken: Box[] = [
    ...obstacles,
    ...packets.flatMap((p) => packetBoxes(ctx, p)).map((b) => grow(b, (TAG_GAP / 2) * ctx.sprite)),
    ...nodeBoxes,
  ];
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
    // #157 item 4: the rows of a lane stay in the from half of the route, so a badge never reads
    // as sitting at the to end.
    const reach = Math.min(segment, r.length / 2 / ctx.sprite);
    const perLane = Math.max(1, charsIn(reach - off - STAMP_SIZE / 2, pitch) + 1);
    const wide = stampWidth(intent.order) * ctx.sprite;
    const slot = (row: number, lane: number): Box => {
      const along = off + row * pitch;
      const side = (lane % 2 === 0 ? 1 : -1) * (off + Math.floor(lane / 2) * pitch);
      const x = start.x + (dx * along + dy * side) * ctx.sprite;
      const y = start.y + (dy * along - dx * side) * ctx.sprite;
      return { x: x - wide / 2, y: y - size / 2, width: wide, height: size };
    };
    // #157 item 4: a badge never sits on another route's line, nor beyond one as seen from its
    // own route, so on a short pair of edges each badge stays beside its own route's `from` end.
    const lines = routeLines(ctx, edge);
    const span = (b: Box): Box => {
      const cx = b.x + b.width / 2;
      const cy = b.y + b.height / 2;
      // The foot of the slot on its own route's first segment, and the span between them.
      // A route that shares this one's line (a fan from one port) is not beyond it, so the span
      // starts just off the line.
      const t = (cx - start.x) * dx + (cy - start.y) * dy;
      const fx = start.x + dx * t + Math.sign(cx - start.x - dx * t) * LINE_OBSTACLE;
      const fy = start.y + dy * t + Math.sign(cy - start.y - dy * t) * LINE_OBSTACLE;
      return {
        x: Math.min(fx, cx),
        y: Math.min(fy, cy),
        width: Math.abs(cx - fx),
        height: Math.abs(cy - fy),
      };
    };
    const free = (b: Box) =>
      inside(b) &&
      !taken.some((t) => overlaps(b, t)) &&
      !lines.some((t) => overlaps(b, t) || overlaps(span(b), t));
    // Round 3 (A11Y-3): a slot level with another packet's tag row, within one badge slot of it,
    // reads as that packet's badge (B1 steps 5 and 9: the request's "1" beside "PAID"). The search
    // skips such slots; a badge left on one is moved to its own packet's row below.
    const onOtherRow = (b: Box): boolean =>
      packets.some(
        (p) =>
          p.id !== msg &&
          packetBoxes(ctx, p).some(
            (q) =>
              centre(b).y >= q.y - 0.5 &&
              centre(b).y <= q.y + q.height + 0.5 &&
              Math.max(q.x - (b.x + b.width), b.x - (q.x + q.width)) < OTHER_ROW_REACH * ctx.sprite,
          ),
      );
    const lanes = 2 * BADGE_LANES_PER_SIDE;
    let box: Box | undefined;
    // The first free slot by the route's line that does not read as another packet's badge; the
    // first free slot if none (a slot far from the line, or past the first segment, is the attach rule's
    // business, below).
    const search = (ok: (b: Box) => boolean, beyond = true): Box | undefined => {
      let found: Box | undefined;
      for (let lane = 0; lane < lanes && !found; lane++)
        for (let row = 0; row < perLane && !found; row++) {
          const b = slot(row, lane);
          if (free(b) && ok(b)) found = b;
        }
      for (let row = perLane; beyond && row < perLane + BADGE_ROWS_BEYOND && !found; row++)
        for (let lane = 0; lane < lanes && !found; lane++) {
          const b = slot(row, lane);
          if (free(b) && ok(b)) found = b;
        }
      return found;
    };
    // A11Y-33: in a row of packets, each badge has its place after its own packet.
    const member = packets.find((p) => p.id === msg && p.aside !== undefined && p.rest !== 0);
    const end = member && tagRowEnd(ctx, member);
    box = end
      ? { x: end.right + TAG_GAP * ctx.sprite, y: end.y - size / 2, width: wide, height: size }
      : (search(
          (b) => !onOtherRow(b) && distanceToRoute(r.points, centre(b)) <= ATTACH_DISTANCE,
          false,
        ) ?? search(() => true));
    // The badge's own packet (never another packet of the route, such as a dropped reply at the
    // midpoint) if it covers the nearest slots. Else, when the free slot drifted far from the route's line (the partner's tags cover the
    // slots beside it, on a pair of routes 16 px apart), the route's own packet wherever it rests:
    // its row is the nearest place that is still its own (A11Y-3 and A11Y-33).
    const astray = (b: Box): boolean =>
      distanceToRoute(r.points, centre(b)) > ATTACH_DISTANCE || onOtherRow(b);
    const own =
      packets.find(
        (p) =>
          p.id === msg &&
          packetBoxes(ctx, p).some((b) => overlaps(b, slot(0, 0)) || overlaps(b, slot(0, 1))),
      ) ??
      (box && distanceToRoute(r.points, centre(box)) > ATTACH_DISTANCE
        ? packets.find((p) => p.id === msg && p.place === 'to')
        : undefined) ??
      (box && onOtherRow(box) ? packets.find((p) => p.id === msg) : undefined);
    const row = own && !end ? tagRowEnd(ctx, own) : null;
    if (box && row && astray(box)) {
      // One gap after the row, or a badge and a gap further when an edge badge took that place.
      for (let n = 0; n < ATTACH_TRIES; n++) {
        const x = row.right + TAG_GAP * ctx.sprite + n * (wide + TAG_GAP * ctx.sprite);
        const attached = { x, y: row.y - size / 2, width: wide, height: size };
        if (!free(attached)) continue;
        box = attached;
        break;
      }
      // Else just before the packet's row (its stamp, if it has one, comes before the shape): the
      // other side of a route whose partner's line lies across the row (a pair of routes 16 px
      // apart).
      const boxes = packetBoxes(ctx, own as PacketState);
      const left = Math.min(...boxes.map((b) => b.x));
      if (astray(box)) {
        const before = {
          x: left - TAG_GAP * ctx.sprite - wide,
          y: row.y - size / 2,
          width: wide,
          height: size,
        };
        // The packet can rest past a bend, and `free` judges a place from the first segment and
        // keeps it clear of each node. A place on the rail itself, just before the packet, needs
        // only to be empty (D2 step 12).
        const onRail = (b: Box): boolean =>
          distanceToRoute(r.points, centre(b)) < 1 &&
          ![...taken.filter((t) => !nodeBoxes.includes(t)), ...bare, ...lines].some((t) =>
            overlaps(b, t),
          );
        if (free(before) || onRail(before)) box = before;
      }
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
          transform: spriteAt(ctx, box.x + box.width / 2, box.y + size / 2),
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
      ERROR_TEXT
        ? `a scene has at most ${String(NODES_MAX)} nodes, not ${String(frame.spec.nodes.length)}`
        : '',
    );
  }
  if (frame.spec.edges.length > EDGES_MAX) {
    throw new PlayerError(
      'scale-limit',
      ERROR_TEXT
        ? `a scene has at most ${String(EDGES_MAX)} edges, not ${String(frame.spec.edges.length)}`
        : '',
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
  // Reduced motion: the step's packets rest where their motion ends (#157 item 5).
  const resting = stackResting(ctx, restingPackets(frame.state, frame.step, frame.motion), [
    ...frame.state.packets.values(),
  ]);
  const all = [
    ...frame.state.packets.values(),
    ...resting,
    ...(extras.packets ?? []).map((e) => e.packet),
  ];
  // NEP-22: an edge takes the state of a message travelling on it; ghosts do not colour it.
  const travelling = new Map<string, Role>();
  for (const p of all) {
    if (p.form === 'flight' && !p.ghost && !travelling.has(p.edge)) travelling.set(p.edge, p.role);
  }
  // A rail badge keeps one place from the start of the step to its end: in full motion the packets
  // that arrive are gone by then, the others rest at the midpoint (MOT-15), and there are no order
  // badges.
  // A slip is as wide here as its tags: no badge sits in the corner between them.
  // In a row of packets, the order badge has its place after its packet, so the row keeps that room.
  const badgeRoom = (p: RestingPacket) =>
    frame.motion === 'reduce' && p.aside !== undefined && p.rest !== 0 && tagRowEnd(ctx, p)
      ? (TAG_GAP + STAMP_SIZE) * ctx.sprite
      : 0;
  const packetObstacles = all.flatMap((p) => {
    if (frame.motion === 'full' && frame.state.messages.get(p.msg)?.received) return [];
    const boxes = packetBoxes(ctx, frame.motion === 'full' ? { ...p, place: 'mid' } : p);
    const x = Math.min(...boxes.map((b) => b.x));
    const width = Math.max(...boxes.map((b) => b.x + b.width)) - x + badgeRoom(p);
    return boxes.map((b) => ({ ...b, x, width }));
  });
  packetObstacles.push(...frame.spec.nodes.flatMap((n) => chipBox(ctx, n.id)));
  const spots = edgeBadgeSpots(ctx, packetObstacles, travelling);
  const obstacles = [...packetObstacles, ...[...spots.values()].map(centred)];
  const packets = [
    ...[...frame.state.packets.values(), ...resting].map((p) => drawPacket(ctx, p)),
    ...(extras.packets ?? []).map(({ packet, id }) => drawPacket(ctx, packet, id)),
  ];
  // A11Y-11: nodes are in reading order, by zone and then left to right, so the focus order
  // follows the DOM order.
  const zoneOrder = new Map(frame.spec.zones.map((z, i) => [z.id, i] as const));
  const reading = [...frame.spec.nodes].sort(
    (a, b) => (zoneOrder.get(a.zone) ?? 0) - (zoneOrder.get(b.zone) ?? 0) || a.x - b.x || a.y - b.y,
  );
  const nodes = reading.map((n) => drawNode(ctx, n, extras.chips?.get(n.id)));
  // The old rows of a store are in one group, so a step with many of them stays under PERF-1.
  const old = extras.rows ?? [];
  const rows = [...new Set(old.map((o) => o.node))].map((node) => {
    const { x, y } = nodeBox(ctx.nodes.get(node) as NodeSpec);
    return h(
      'g',
      {
        class: 'ls-node ls-node--twin',
        transform: spriteAt(ctx, x, y),
        // A screen reader finds each row once: the row of the step's end.
        'aria-hidden': 'true',
      },
      ...old.map((o) => o.node === node && o.row),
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
      ...frame.spec.edges.map((e) => drawEdge(ctx, e, travelling.get(e.id))),
      ...frame.spec.edges.map((e) => drawEdgeBadge(ctx, e, travelling.get(e.id), spots.get(e.id))),
    ),
    h('g', { class: 'ls-layer ls-layer--nodes' }, ...nodes, ...rows),
    h('g', { class: 'ls-layer ls-layer--packets' }, ...packets),
    h(
      'g',
      { class: 'ls-layer ls-layer--badges' },
      ...orderBadges(ctx, obstacles, [...frame.state.packets.values(), ...resting]),
    ),
  );
  return checkElementCount(tree);
}

/** PERF-1: a scene of more than SVG_ELEMENTS_MAX elements, the root included, is a scale-limit. */
export function checkElementCount(tree: VNode): VNode {
  const count = countElements(tree);
  if (count > SVG_ELEMENTS_MAX) {
    throw new PlayerError(
      'scale-limit',
      ERROR_TEXT
        ? `a scene has at most ${String(SVG_ELEMENTS_MAX)} SVG elements, not ${String(count)}`
        : '',
    );
  }
  return tree;
}

export { makeContext };
