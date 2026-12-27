// Node boxes, ports and edge routes (NEP-1, NEP-10, NEP-17, NEP-18). Pure functions of the
// scene spec, so the Node prerender and the browser compute the same geometry.
import type { EdgeSpec, NodeSpec } from '../../scene/types.ts';
import { EASING, type EasingToken } from '../../scheduler/motion.ts';
import {
  EDGE_BEND_OFFSET,
  EDGE_BEND_ROOM,
  EDGE_ENTRY,
  EDGE_PORT_SHIFT,
  EDGE_RADIUS,
  EDGE_VERTICAL_MIN,
  NODE_HEIGHT,
  NODE_WIDTH,
  STORE_BASE_HEIGHT,
  STORE_ROW_HEIGHT,
  STORE_WIDTH,
} from './constants.ts';
import { num } from './vtree.ts';

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The node's box: 272 by 64, or a store of 352 by 96 + 24 n (NEP-1, NEP-11). */
export function nodeBox(node: NodeSpec): Box {
  const width = node.kind === 'node' ? NODE_WIDTH : STORE_WIDTH;
  const height =
    node.kind === 'node' ? NODE_HEIGHT : STORE_BASE_HEIGHT + STORE_ROW_HEIGHT * node.rows;
  return { x: node.x - width / 2, y: node.y - height / 2, width, height };
}

/**
 * Which sides a route uses, for the tags of its packets. The one bend of a pair (rules 3a and 3c) is
 * `vertical`: the tags are in a row along the long part, off the other rail. The one bend of a side
 * entry (rule 3b) is `horizontal`: it ends at the side of a store.
 */
export type RouteAxis = 'vertical' | 'horizontal';

export interface Route {
  /** Polyline: the from port, the bends (none, two, or one for rules 3a to 3c), the to port. */
  readonly points: readonly Point[];
  readonly axis: RouteAxis;
  /** The corner radius (NEP-18 rule 4). */
  readonly radius: number;
  readonly length: number;
  /** How far along the route its one bend is; 0 for a straight route and for one with two. */
  readonly bend: number;
  readonly mid: Point;
  /** Unit direction of the route's middle: where chevrons point (NEP-22). */
  readonly midDir: Point;
  /** The side of the middle where its label goes, off the other rail: -1 left or up (NEP-34). */
  readonly side: number;
}

function dist(a: Point, b: Point): number {
  return Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
}

function unit(a: Point, b: Point): Point {
  const d = dist(a, b);
  return d === 0 ? { x: 0, y: 0 } : { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
}

/** The point at distance `s` along an orthogonal polyline, and its direction. */
export function along(points: readonly Point[], s: number): { p: Point; dir: Point } {
  let left = Math.max(0, s);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (!a || !b) break;
    const len = dist(a, b);
    const dir = unit(a, b);
    if (left <= len || i === points.length - 1) {
      const k = Math.min(left, len);
      return { p: { x: a.x + dir.x * k, y: a.y + dir.y * k }, dir };
    }
    left -= len;
  }
  const last = points[points.length - 1] ?? { x: 0, y: 0 };
  return { p: last, dir: { x: 0, y: 0 } };
}

function polylineLength(points: readonly Point[]): number {
  let n = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (a && b) n += dist(a, b);
  }
  return n;
}

/** Path data for a polyline with corners rounded to `r` (NEP-17, NEP-18 rule 4). */
function roundedPath(points: readonly Point[], radius: number): string {
  const first = points[0];
  if (!first) return '';
  let d = `M${num(first.x)},${num(first.y)}`;
  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    if (!p) break;
    const next = points[i + 1];
    // A path cut short after a corner bends inside what is left of it.
    const r = next ? Math.min(radius, dist(p, next)) : 0;
    if (!next || r <= 0) {
      d += ` L${num(p.x)},${num(p.y)}`;
      continue;
    }
    const prev = points[i - 1] ?? p;
    const din = unit(prev, p);
    const dout = unit(p, next);
    const a = { x: p.x - din.x * r, y: p.y - din.y * r };
    const cross = din.x * dout.y - din.y * dout.x;
    d += ` L${num(a.x)},${num(a.y)} a${num(r)},${num(r)} 0 0 ${cross > 0 ? '1' : '0'} ${num(din.x * r + dout.x * r)},${num(din.y * r + dout.y * r)}`;
  }
  return d;
}

/**
 * SVG path data, with rounded corners, from a route's `from` port along its first `length` scene
 * px: the bed runs the whole way, the line stops short of the arrowhead, and the lit line stops
 * where the message is (NEP-16, NEP-22).
 */
export function routePath(r: Pick<Route, 'points' | 'radius'>, length: number): string {
  const kept: Point[] = [];
  let left = length;
  r.points.forEach((p, i) => {
    const before = r.points[i - 1];
    if (left <= 0) return;
    if (before) {
      const len = dist(before, p);
      const { x, y } = unit(before, p);
      kept.push(left < len ? { x: before.x + x * left, y: before.y + y * left } : p);
      left -= len;
    } else kept.push(p);
  });
  return roundedPath(kept, r.radius);
}

/**
 * Route an edge between two nodes (NEP-18). `shift` is the edge spec's pair shift: -1 moves the
 * ports 8 scene px towards the top or left, 1 towards the bottom or right.
 *
 * A pair whose centres do not line up has one bend (rule 3a): from the side of the upper node to the
 * top of the lower one. The first edge goes around the second, so the two are 16 px apart all along.
 * Without EDGE_BEND_ROOM beside the upper node it keeps two bends, and `sdc check` refuses the scene.
 *
 * `busy` is true when another pair uses the top port of the lower node. A single edge from above then
 * goes down and enters the facing side of the store, under its top (rule 3b). A pair goes from the
 * bottom of the upper node to the middle of the facing side (rule 3c).
 */
export function route(
  from: NodeSpec,
  to: NodeSpec,
  shift: EdgeSpec['shift'],
  busy?: boolean,
): Route {
  const a = nodeBox(from);
  const b = nodeBox(to);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const off = shift * EDGE_PORT_SHIFT;
  let points: Point[];
  let axis: RouteAxis;
  let r: number;
  let side: number = shift || -1;
  if (Math.abs(dy) >= EDGE_VERTICAL_MIN) {
    axis = 'vertical';
    const p0 = { x: from.x + off, y: dy > 0 ? a.y + a.height : a.y };
    const p3 = { x: to.x + off, y: dy > 0 ? b.y : b.y + b.height };
    if (p0.x === p3.x) points = [p0, p3];
    else if (
      busy &&
      !shift &&
      to.kind !== 'node' &&
      b.y - p0.y >= EDGE_VERTICAL_MIN &&
      Math.abs(dx) >= b.width / 2 + EDGE_ENTRY
    ) {
      axis = 'horizontal';
      const y = b.y + EDGE_ENTRY;
      points = [p0, { x: p0.x, y }, { x: dx > 0 ? b.x : b.x + b.width, y }];
    } else if (shift && busy && Math.abs(dx) >= (dy > 0 ? b : a).width / 2 + EDGE_BEND_ROOM) {
      const [upper, lower, box] = dy > 0 ? [p0, to, b] : [p3, from, a];
      // Where the lower node is: 1 to the right of the upper one, -1 to the left.
      const way = Math.sign(dy * dx);
      const corner = { x: upper.x, y: lower.y - off * way };
      const end = { x: lower.x - (way * box.width) / 2, y: corner.y };
      points = [upper, corner, end];
      if (dy < 0) points.reverse();
      if (dist(corner, end) > dist(upper, corner)) side = -shift * way;
    } else if (shift && Math.abs(dx) >= (dy > 0 ? a : b).width / 2 + EDGE_BEND_ROOM) {
      const [upper, lower, top] = dy > 0 ? [from, p3, a] : [to, p0, b];
      // Where the lower node is: 1 to the right of the upper one, -1 to the left.
      const way = Math.sign(dy * dx);
      const corner = { x: lower.x - off - off * way, y: upper.y + off };
      points = [
        { x: upper.x + (way * top.width) / 2, y: corner.y },
        corner,
        { x: corner.x, y: lower.y },
      ];
      if (dy < 0) points.reverse();
      if (Math.abs(lower.y - corner.y) > dist(corner, points[dy > 0 ? 0 : 2] as Point))
        side = -shift * way;
    } else {
      const bend = Math.max(p0.y, p3.y) - EDGE_BEND_OFFSET;
      points = [p0, { x: p0.x, y: bend }, { x: p3.x, y: bend }, p3];
    }
    r = Math.min(EDGE_RADIUS, Math.abs(dx) / 2);
  } else {
    axis = 'horizontal';
    const p0 = { x: dx > 0 ? a.x + a.width : a.x, y: from.y + off };
    const p3 = { x: dx > 0 ? b.x : b.x + b.width, y: to.y + off };
    if (p0.y === p3.y) points = [p0, p3];
    else {
      const bend = Math.floor((p0.x + p3.x) / 2 / 8) * 8;
      points = [p0, { x: bend, y: p0.y }, { x: bend, y: p3.y }, p3];
    }
    r = Math.min(EDGE_RADIUS, Math.abs(dy) / 2);
  }
  const length = polylineLength(points);
  const mid = along(points, length / 2);
  const bend = points.length === 3 ? polylineLength(points.slice(0, 2)) : 0;
  return { points, axis, radius: r, length, bend, mid: mid.p, midDir: mid.dir, side };
}

/** Distance along a route of a packet place. */
export function placeDistance(r: Route, place: 'from' | 'mid' | 'to'): number {
  return place === 'from' ? 0 : place === 'mid' ? r.length / 2 : r.length;
}

/** Parse an easing token's cubic-bezier, or null for linear. */
function bezier(token: EasingToken): [number, number, number, number] | null {
  const m = /cubic-bezier\(([^)]+)\)/.exec(EASING[token]);
  if (!m?.[1]) return null;
  const [x1 = 0, y1 = 0, x2 = 1, y2 = 1] = m[1].split(',').map((v) => Number(v.trim()));
  return [x1, y1, x2, y2];
}

/** What `ease` gave: every travel is sampled at the same few fractions. */
const eased: Record<string, number> = {};

/** Eased progress (0 to 1) at time fraction `x` for an easing token. */
export function ease(token: EasingToken, x: number): number {
  return (eased[token + String(x)] ??= solve(token, x));
}

/** The cubic Bézier of an easing token at `x`, solved by bisection. */
function solve(token: EasingToken, x: number): number {
  const c = bezier(token);
  if (!c) return x;
  const [x1, y1, x2, y2] = c;
  const at = (p1: number, p2: number, s: number) =>
    3 * (1 - s) * (1 - s) * s * p1 + 3 * (1 - s) * s * s * p2 + s * s * s;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (at(x1, x2, mid) < x) lo = mid;
    else hi = mid;
  }
  return at(y1, y2, (lo + hi) / 2);
}

/**
 * The bend of a route, for the camera: the part of a travel's time after which a message is there,
 * to 1/32 (0 with no bend), and its place, as the span across and the span down.
 */
export function bendOf(
  { points, length, bend }: Route,
  easing: EasingToken,
): [time: number, place: [x: [number, number], y: [number, number]]] {
  const { x, y } = points[1] as Point;
  let u = 0;
  while (length * ease(easing, u) < bend) u += 1 / 32;
  return [
    u,
    [
      [x, x],
      [y, y],
    ],
  ];
}
