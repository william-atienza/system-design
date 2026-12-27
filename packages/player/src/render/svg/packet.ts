// A packet (NEP-23 to NEP-28): pill, notched pill or hexagon, 22 px high and as wide
// as its label asks, with its role's glyph before the label, its amount tag and key tag (MON-2), a sequence stamp for a retry, and the
// INJECTED fault tag. It is drawn at device size, anchored on its route.
import type { PacketState, Role } from '../../scene/types.ts';
import {
  CHIP_HANG_INSET,
  CHIP_HEIGHT,
  CHIP_PADDING_X,
  GLYPH_SIZE,
  LONG_LABEL_CHAR_WIDTH,
  MONO_CHAR_WIDTH,
  PACKET_HEIGHT,
  PACKET_LABEL_CHEVRON,
  PACKET_LABEL_WIDE,
  PACKET_NOTCH,
  PACKET_POINT,
  PACKET_WIDTH_BASE,
  PACKET_WIDTH_PER_CHAR,
  PACKET_WIDTH_PER_CHAR_LONG,
  REST_PAST,
  STAMP_SIZE,
  TAG_GAP,
  TAG_HEIGHT,
} from './constants.ts';
import { classes, dimClass, spriteAt, type DrawContext } from './context.ts';
import { chipWidth } from './chip.ts';
import { along, nodeBox, placeDistance, type Box, type Point, type Route } from './edge-router.ts';
import { ARROWHEAD_LENGTH } from './constants.ts';
import { keyTag } from '../../glyphs/key-tag.ts';
import { stamp, stampWidth } from '../../glyphs/stamps.ts';
import { ROLE_GLYPH, amountTag, dataText, useGlyph } from './glyphs.ts';
import { codePoints, h, num, type VNode } from './vtree.ts';

/** NEP-23: a long label has narrower letters of the same size, so a full word takes less rail. */
const isLong = (label: string): boolean => codePoints(label).length > PACKET_LABEL_WIDE;

/**
 * NEP-23: whether a slip holds its role's glyph. A slip in flight with a very long label has no
 * chevron: the rail shows the direction. Each other role keeps its glyph (PAL-15).
 */
const hasGlyph = (packet: PacketState): boolean =>
  codePoints(packet.label).length <= PACKET_LABEL_CHEVRON || glyphOf(packet) !== 'chevron';

export function packetWidth(packet: PacketState): number {
  const each = isLong(packet.label) ? PACKET_WIDTH_PER_CHAR_LONG : PACKET_WIDTH_PER_CHAR;
  return (
    PACKET_WIDTH_BASE -
    (hasGlyph(packet) ? 0 : GLYPH_SIZE + TAG_GAP) +
    each * codePoints(packet.label).length
  );
}

/** The outline of a shape, centred on (0, 0). A response's notch is at its trailing end. */
export function packetPath(
  shape: PacketState['shape'],
  width: number,
  trailingLeft: boolean,
): string {
  const w = width / 2;
  const hh = PACKET_HEIGHT / 2;
  if (shape === 'event') {
    return `M${num(-w)},0 L${num(-w + PACKET_POINT)},${num(-hh)} H${num(w - PACKET_POINT)} L${num(w)},0 L${num(w - PACKET_POINT)},${num(hh)} H${num(-w + PACKET_POINT)} Z`;
  }
  if (shape === 'response') {
    const s = trailingLeft ? 1 : -1;
    // Round at the leading end, a V notch at the trailing end.
    return `M${num(-w * s)},${num(-hh)} H${num((w - hh) * s)} A${num(hh)},${num(hh)} 0 0 ${s > 0 ? '1' : '0'} ${num((w - hh) * s)},${num(hh)} H${num(-w * s)} L${num((-w + PACKET_NOTCH) * s)},0 Z`;
  }
  return `M${num(-w + hh)},${num(-hh)} H${num(w - hh)} A${num(hh)},${num(hh)} 0 0 1 ${num(w - hh)},${num(hh)} H${num(-w + hh)} A${num(hh)},${num(hh)} 0 0 1 ${num(-w + hh)},${num(-hh)} Z`;
}

/**
 * A packet at rest at its `to` end, with how far further back along its route (device px) the
 * places of the packets before it on the same edge put it, and how far beside it in scene px
 * (A11Y-33).
 */
export type RestingPacket = PacketState & { readonly rest?: number; readonly aside?: number };

/**
 * The distance along a route of a packet's place. At the midpoint each place behind the first is
 * the packet, its tags and a gap further back, so that no two packets share one (MOT-15).
 */
export function placeOf(
  ctx: DrawContext,
  r: Route,
  packet: PacketState,
  place: PacketState['place'],
): number {
  const at = placeDistance(r, place);
  if (place !== 'mid' || !packet.slot) return at;
  const { ahead, behind } = reach(ctx, packet, r.midDir, r);
  return Math.max(0, at - packet.slot * (ahead + behind + TAG_GAP) * ctx.sprite);
}

/**
 * How far a packet and its tags reach along its route's last segment, in device px from the
 * packet's centre: `ahead` toward the `to` end, `behind` toward the `from` end. On a route
 * that ends at a top or bottom port the tags sit in a row to the side, so only the shape counts.
 */
function reach(
  ctx: DrawContext,
  packet: PacketState,
  dir: Point,
  { axis }: Route,
): { ahead: number; behind: number } {
  const width = packetWidth(packet);
  if (Math.abs(dir.x) < Math.abs(dir.y))
    return { ahead: PACKET_HEIGHT / 2, behind: PACKET_HEIGHT / 2 };
  let min = -width / 2;
  let max = width / 2;
  if (packet.attempt !== null && packet.attempt > 1)
    min = -width / 2 - stampWidth(packet.attempt) - TAG_GAP;
  for (const slot of tagSlots(ctx, packet, width, axis === 'vertical')) {
    min = Math.min(min, slot.x);
    max = Math.max(max, slot.x + slot.width);
  }
  return dir.x >= 0 ? { ahead: max, behind: -min } : { ahead: -min, behind: max };
}

/** How far (scene px) a rest is tried, each way from the first place, and the step between tries. */
const REST_STEP = 2;

/**
 * A11Y-33: the distance along a route of a packet at rest at its `to` end. Its leading edge, tags
 * included, lies TAG_GAP clear of the arrowhead, so it stays off the receiving node (its name and
 * its chip). `rest` moves it along the route from there: positive further back, negative toward
 * the node. The least is the packet centred REST_PAST beyond the route's end.
 */
function restDistance(ctx: DrawContext, packet: RestingPacket): number {
  const r = ctx.routes.get(packet.edge);
  if (!r) return 0;
  const k = Math.round(ctx.sprite * 1000) / 1000;
  const { ahead, behind } = reach(ctx, packet, along(r.points, r.length).dir, r);
  const clear = (ARROWHEAD_LENGTH + TAG_GAP) * k;
  const rest = Math.max(-clear - (ahead + REST_PAST) * k, packet.rest ?? 0);
  return Math.max(Math.min(behind * k, r.length), r.length - ahead * k - clear - rest);
}

/** The box of a node's chip (NEP-7a), in scene px; none without a chip. */
export function chipBox(ctx: DrawContext, id = ''): Box[] {
  const node = ctx.nodes.get(id);
  const chip = ctx.state.nodes.get(id)?.chip;
  if (!node || !chip) return [];
  const b = nodeBox(node);
  const width = chipWidth(chip) * ctx.sprite;
  const height = CHIP_HEIGHT * ctx.sprite;
  const right = b.x + b.width - CHIP_HANG_INSET * ctx.sprite;
  return [{ x: right - width, y: b.y - height / 2, width, height }];
}

function crowds(a: readonly Box[], b: readonly Box[], gap: number): boolean {
  return a.some((p) =>
    b.some(
      (q) =>
        p.x < q.x + q.width + gap &&
        q.x < p.x + p.width + gap &&
        p.y < q.y + q.height + gap &&
        q.y < p.y + p.height + gap,
    ),
  );
}

/**
 * A11Y-33: the packets at rest at their `to` end, each given a place that no packet already shown
 * shares (`fixed`: the packets the state keeps, such as a dropped one at its midpoint, then the
 * resting packets before it). A packet takes the first place, nearest its clear spot at the end,
 * that keeps TAG_GAP from them all and is off the chips of its two nodes, toward the node first
 * and then back along the route. If none does, it takes the first that keeps TAG_GAP, and so it
 * covers a chip; if none does, the first that touches no packet. Only when a route is too short
 * for that, the packet takes the place nearest the node where it covers no packet, even over the
 * node's side (it then may cover the node's name: the lesser loss, because a packet under another
 * one is lost). Three or more packets on short routes, or packets that still do not fit, rest in a
 * row across the rail at their clear spot. Other packets pass through unchanged.
 */
export function stackResting(
  ctx: DrawContext,
  packets: readonly PacketState[],
  fixed: readonly PacketState[] = [],
): RestingPacket[] {
  const k = Math.round(ctx.sprite * 1000) / 1000;
  const clear = (ARROWHEAD_LENGTH + TAG_GAP) * k;
  const step = REST_STEP * k;
  const gap = TAG_GAP * k - 0.01;
  /** A route too short for two packets, one short of each end. */
  const short = 2 * (clear + PACKET_HEIGHT * k);
  /** Whether a packet may cover a chip when it has no other place. */
  let loose = false;
  /** The text of the tables, set after the first placing: then no packet may cover any. */
  let texts: readonly Box[] = [];
  const boxes = (p: RestingPacket) => packetBoxes(ctx, p);
  /**
   * Place the packets in `order`; null when one has no place that covers no packet. With `near`,
   * a packet on a short route starts that far (scene px) toward the node and goes back from there.
   * `least` is the least gap between two packets. Once `texts` is set, `near` is for the rails that
   * end sideways, and a packet may go over the free edge of a node.
   */
  const place = (
    order: readonly PacketState[],
    near = 0,
    least = 0,
    taken: Box[] = fixed.flatMap(boxes),
  ): Map<PacketState, RestingPacket> | null => {
    const out = new Map<PacketState, RestingPacket>();
    for (const packet of order) {
      const r = ctx.routes.get(packet.edge);
      if (packet.place !== 'to' || !r) continue;
      const { ahead } = reach(ctx, packet, along(r.points, r.length).dir, r);
      const tries: number[] = [
        (texts.length ? r.axis === 'horizontal' : r.length < short) ? -near : 0,
      ];
      for (let d = step; d <= clear; d += step) tries.push(-d);
      for (let d = step; d <= r.length; d += step) tries.push(d);
      // Last resort: toward the node and over its side, as far as the route's end.
      const over: number[] = [];
      const most = clear + (ahead + REST_PAST) * k;
      for (let d = clear + step; d < most; d += step) over.push(-d);
      over.push(-most);
      const all = [...tries, ...over];
      const at = (rest: number) => boxes({ ...packet, rest });
      const edge = ctx.spec.edges.find((e) => e.id === packet.edge);
      const chip = [...chipBox(ctx, edge?.from), ...chipBox(ctx, edge?.to), ...texts];
      const rest =
        (texts.length ? all : tries).find(
          (t) => !crowds(at(t), taken, gap) && !crowds(at(t), chip, 0),
        ) ??
        (loose
          ? (tries.find((t) => !crowds(at(t), taken, gap)) ??
            all.find((t) => !crowds(at(t), taken, least)))
          : undefined);
      if (rest === undefined) return null;
      const next: RestingPacket = { ...packet, rest };
      taken.push(...boxes(next));
      out.set(packet, next);
    }
    return out;
  };
  /**
   * The `members` do not fit one after the other along their rails: each takes the next free place
   * in a row across them, in the order of the messages, with room for its order badge after its
   * tags. The row goes to the right, or up from a rail that ends sideways. The other packets then
   * take their usual places.
   */
  const row = (members: readonly PacketState[]): Map<PacketState, RestingPacket> => {
    const taken: Box[] = fixed.flatMap(boxes);
    const out = new Map<PacketState, RestingPacket>();
    for (const packet of members) {
      if (packet.place !== 'to') continue;
      const flat = packetPoint(ctx, packet, 'to')?.dir.x ?? 0;
      let next: RestingPacket = { ...packet, aside: 0 };
      for (let n = 1; n < ROW_MAX && crowds(boxes(next), taken, gap); n++)
        next = { ...packet, aside: flat ? -n * step : n * step };
      taken.push(...boxes(next));
      const end = tagRowEnd(ctx, next);
      if (end) {
        const size = STAMP_SIZE * k;
        taken.push({ x: end.right + TAG_GAP * k, y: end.y - size / 2, width: size, height: size });
      }
      out.set(packet, next);
    }
    const others = packets.filter((p) => !members.includes(p));
    return new Map([...out, ...(place(others, 0, 0, taken) ?? [])]);
  };
  // The step's order first, then the reverse: a packet placed first takes the best place, so the
  // order can decide whether the last one fits. Each order is tried clear of every chip first. Then with the packets of short routes nearer the
  // node, as little as a full gap takes, and last centred on their ends with what gap there is.
  // A short rail and its pair hold two packets. More of them would cover the names of both nodes.
  const crowd = packets.filter(
    (p) => p.place === 'to' && (ctx.routes.get(p.edge)?.length ?? short) < short,
  );
  const either = () => place(packets) ?? place([...packets].reverse());
  loose = crowd.length > 2;
  let placed = loose ? row(crowd) : either();
  loose = true;
  placed ??= either();
  for (let near = step; !placed && near < short / 2; near += step)
    placed = place(packets, near, gap);
  placed ??= place(packets, short / 2) ?? row(packets);
  // The text of each store with a row, from its name to the baseline of its last row.
  loose = false;
  texts = ctx.spec.nodes.flatMap((n) => {
    const b = nodeBox(n);
    return ctx.state.rows.get(n.id)?.length
      ? { ...b, y: b.y + 21, width: b.width - CHIP_PADDING_X * k, height: b.height - 36 }
      : [];
  });
  // A packet on the text of a table: the packets of a level rail share the free space at its two
  // ends. A packet that still covers text goes beside its rail, to the nearer side,
  // and its order badge takes a free slot.
  for (const packet of packets) {
    const covers = (p: RestingPacket) => crowds(boxes(p), texts, 0);
    let next = placed.get(packet);
    if (!next || !covers(next)) continue;
    placed = place(packets, clear) ?? placed;
    next = placed.get(packet) ?? next;
    placed.delete(packet);
    const taken = [...fixed, ...placed.values()].flatMap(boxes);
    for (let n = 1; n < ROW_MAX && (covers(next) || crowds(boxes(next), taken, gap)); n++)
      next = { ...packet, aside: n % 2 ? -n * step : n * step, rest: 0 };
    placed.set(packet, next);
  }
  return packets.map((p) => placed.get(p) ?? p);
}

/** The most places, REST_STEP apart, that a packet of a row tries beside its rail. */
const ROW_MAX = 400;

/** Where a packet sits: a place on its edge's route. */
export function packetPoint(
  ctx: DrawContext,
  packet: RestingPacket,
  place: PacketState['place'],
): { p: Point; dir: Point } | null {
  const r = ctx.routes.get(packet.edge);
  if (!r) return null;
  const at = place === 'to' ? restDistance(ctx, packet) : placeOf(ctx, r, packet, place);
  const { p, dir } = along(r.points, at);
  const past = Math.max(0, at - r.length);
  const aside = packet.aside ?? 0;
  return {
    p: {
      x: p.x + dir.x * past + (dir.x ? 0 : aside),
      y: p.y + dir.y * past + (dir.x ? aside : 0),
    },
    dir,
  };
}

export function packetState(p: PacketState): Role | 'ghost' {
  if (p.ghost) return 'ghost';
  if (p.form === 'failed') return 'failed';
  if (p.form === 'waiting') return 'waiting';
  return p.role;
}

function glyphOf(packet: PacketState): (typeof ROLE_GLYPH)[Role] {
  const state = packetState(packet);
  return ROLE_GLYPH[state === 'ghost' ? packet.role : state];
}

/** The centre of a label beside a glyph, right of the packet's centre by half the glyph and its gap. */
const LABEL_X = (GLYPH_SIZE + TAG_GAP) / 2;

const FAULT_LABEL = 'INJECTED';
/** FLT-5: the fault label is in the chip type role, so it has the chip word's advance. */
const FAULT_LABEL_WIDTH = FAULT_LABEL.length * MONO_CHAR_WIDTH;

/** One tag beside a packet: its left edge and centre line, in device px from the packet centre. */
interface TagSlot {
  readonly kind: 'back' | 'amount' | 'key' | 'fault';
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * MON-2: a row to the right on a route through top and bottom ports; otherwise a stack below,
 * centred on the packet. A fault tag keeps the height of a stamp (FLT-5).
 */
function tagSlots(ctx: DrawContext, packet: PacketState, width: number, row: boolean): TagSlot[] {
  const kinds: [TagSlot['kind'], number][] = [];
  if (packetState(packet) === 'compensating') kinds.push(['back', TAG_HEIGHT]);
  if (packet.amount) kinds.push(['amount', amountTag(packet.amount, 0, 0).width]);
  if (packet.key !== null) kinds.push(['key', keyTag(ctx, packet.key, 0, 0, false).width]);
  if (packet.injected) kinds.push(['fault', 12 + FAULT_LABEL_WIDTH]);
  let x = width / 2 + TAG_GAP;
  let y = PACKET_HEIGHT / 2 + TAG_GAP;
  return kinds.map(([kind, w]) => {
    const height = kind === 'fault' ? STAMP_SIZE : TAG_HEIGHT;
    const slot = {
      kind,
      x: row ? x : -w / 2,
      y: row ? 0 : y + height / 2,
      width: w,
      height,
    };
    x += w + TAG_GAP;
    y += height + TAG_GAP;
    return slot;
  });
}

/**
 * The boxes a drawn packet covers in scene px: its shape, its retry stamp and each tag (A11Y-3:
 * the order badges keep clear of them).
 */
export function packetBoxes(ctx: DrawContext, packet: RestingPacket): Box[] {
  const at = packetPoint(ctx, packet, packet.place);
  const r = ctx.routes.get(packet.edge);
  if (!at || !r) return [];
  const width = packetWidth(packet);
  // The sprite factor as spriteAt writes it, so the boxes match the drawn packet exactly.
  const k = Math.round(ctx.sprite * 1000) / 1000;
  const box = (x: number, y: number, w: number, hh: number): Box => ({
    x: at.p.x + x * k,
    y: at.p.y + y * k,
    width: w * k,
    height: hh * k,
  });
  const out = [box(-width / 2, -PACKET_HEIGHT / 2, width, PACKET_HEIGHT)];
  if (packet.attempt !== null && packet.attempt > 1) {
    const sw = stampWidth(packet.attempt);
    out.push(box(-width / 2 - sw - TAG_GAP, -STAMP_SIZE / 2, sw, STAMP_SIZE));
  }
  for (const slot of tagSlots(ctx, packet, width, r.axis === 'vertical'))
    out.push(box(slot.x, slot.y - slot.height / 2, slot.width, slot.height));
  return out;
}

/**
 * Where a badge attaches to a packet's tag row (#157 follow-up, Design's ruling on #180): the row
 * of a packet on a route through top and bottom ports. `y` is the row's centre line and `right`
 * the right edge of its last tag (the packet's own shape when it has no tag), in scene px. Null
 * where the tags stack below the packet (MON-2), which has no row.
 */
export function tagRowEnd(
  ctx: DrawContext,
  packet: PacketState,
): { readonly y: number; readonly right: number } | null {
  const r = ctx.routes.get(packet.edge);
  if (r?.axis !== 'vertical') return null;
  const boxes = packetBoxes(ctx, packet);
  const shape = boxes[0];
  if (!shape) return null;
  return {
    y: shape.y + shape.height / 2,
    right: Math.max(...boxes.map((b) => b.x + b.width)),
  };
}

export function drawPacket(
  ctx: DrawContext,
  packet: PacketState,
  id = `packet:${packet.id}`,
): VNode | null {
  const at = packetPoint(ctx, packet, packet.place);
  const r = ctx.routes.get(packet.edge);
  if (!at || !r) return null;
  const width = packetWidth(packet);
  const dim = dimClass(ctx, `packet:${packet.id}`) !== null;
  // The slip's leading end is its right end, except on a rail that runs to the left.
  const leadsRight = at.dir.x >= 0;
  const tags = tagSlots(ctx, packet, width, r.axis === 'vertical').map((slot) => {
    switch (slot.kind) {
      // PAL-15: a compensating packet carries a back-arrow tag, so it differs from in-flight by
      // more than its colour.
      case 'back':
        return h(
          'g',
          { class: 'ls-tag ls-tag--back', transform: `translate(${num(slot.x)} ${num(slot.y)})` },
          h('rect', {
            class: 'ls-tag__box',
            x: 0,
            y: -TAG_HEIGHT / 2,
            width: TAG_HEIGHT,
            height: TAG_HEIGHT,
          }),
          useGlyph(
            ctx,
            'back',
            (TAG_HEIGHT - GLYPH_SIZE) / 2,
            -GLYPH_SIZE / 2,
            GLYPH_SIZE,
            'ls-glyph',
          ),
        );
      case 'amount':
        return packet.amount ? amountTag(packet.amount, slot.x, slot.y).node : null;
      case 'key':
        return packet.key === null ? null : keyTag(ctx, packet.key, slot.x, slot.y, dim).node;
      case 'fault':
        return h(
          'g',
          { class: 'ls-tag ls-tag--fault', transform: `translate(${num(slot.x)} ${num(slot.y)})` },
          h('rect', {
            class: 'ls-tag__box',
            x: 0,
            y: -STAMP_SIZE / 2,
            width: slot.width,
            height: STAMP_SIZE,
          }),
          dataText(
            {
              class: 'ls-tag__text',
              x: 6,
              y: 4,
            },
            FAULT_LABEL,
            MONO_CHAR_WIDTH,
          ),
        );
    }
  });
  const state = packetState(packet);
  const glyph = glyphOf(packet);
  const glyphX = CHIP_PADDING_X - width / 2;
  const mirrored = glyph === 'chevron' && !leadsRight;
  return h(
    'g',
    {
      class: classes(
        'ls-packet',
        `ls-packet--${packet.shape}`,
        `ls-packet--${state}`,
        isLong(packet.label) && 'ls-packet--long',
        dim && 'ls-dim',
      ),
      'data-id': id,
      transform: spriteAt(ctx, at.p.x, at.p.y),
    },
    h('path', { class: 'ls-packet__shape', d: packetPath(packet.shape, width, leadsRight) }),
    // NEP-23: the role's glyph, a gap, then the label, both in the label's colour. The chevron
    // points to the leading end, so it is mirrored where it stands when that end is at the left.
    hasGlyph(packet)
      ? useGlyph(
          ctx,
          glyph,
          mirrored ? -glyphX - GLYPH_SIZE : glyphX,
          -GLYPH_SIZE / 2,
          GLYPH_SIZE,
          'ls-glyph ls-packet__glyph',
          mirrored ? 'scale(-1 1)' : undefined,
        )
      : null,
    dataText(
      {
        class: 'ls-packet__label',
        x: hasGlyph(packet) ? LABEL_X : 0,
        y: 4,
      },
      packet.label,
      isLong(packet.label) ? LONG_LABEL_CHAR_WIDTH : MONO_CHAR_WIDTH,
    ),
    packet.attempt !== null && packet.attempt > 1
      ? stamp(packet.attempt, -width / 2 - stampWidth(packet.attempt) / 2 - TAG_GAP, 0)
      : null,
    ...tags,
  );
}
