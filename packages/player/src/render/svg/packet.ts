// A packet (NEP-23 to NEP-28): pill, notched pill or hexagon, 16 px high and 12 + 8 px per label
// character wide, with its amount tag and key tag (MON-2), a sequence stamp for a retry, and the
// INJECTED fault tag. It is drawn at device size, anchored on its route.
import type { PacketState } from '../../scene/types.ts';
import {
  GLYPH_SIZE,
  MONO_CHAR_WIDTH,
  PACKET_HEIGHT,
  PACKET_NOTCH,
  PACKET_POINT,
  PACKET_WIDTH_BASE,
  PACKET_WIDTH_PER_CHAR,
  STAMP_SIZE,
  TAG_GAP,
} from './constants.ts';
import { classes, dimClass, spriteAt, type DrawContext } from './context.ts';
import { along, placeDistance, type Box, type Point } from './edge-router.ts';
import { ARROWHEAD_LENGTH } from './constants.ts';
import { keyTag } from '../../glyphs/key-tag.ts';
import { stamp, stampWidth } from '../../glyphs/stamps.ts';
import { amountTag, useGlyph } from './glyphs.ts';
import { codePoints, h, num, t, type VNode } from './vtree.ts';

export function packetWidth(label: string): number {
  return PACKET_WIDTH_BASE + PACKET_WIDTH_PER_CHAR * codePoints(label).length;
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
 * places of the packets before it on the same edge put it (A11Y-33).
 */
export type RestingPacket = PacketState & { readonly rest?: number };

/**
 * How far a packet and its tags reach along its route's last segment, in device px from the
 * packet's centre: `ahead` toward the `to` end, `behind` toward the `from` end. On a route
 * through top and bottom ports the tags sit in a row to the side, so only the shape counts.
 */
function reach(
  ctx: DrawContext,
  packet: PacketState,
  dir: Point,
): { ahead: number; behind: number } {
  const width = packetWidth(packet.label);
  if (Math.abs(dir.x) < Math.abs(dir.y))
    return { ahead: PACKET_HEIGHT / 2, behind: PACKET_HEIGHT / 2 };
  let min = -width / 2;
  let max = width / 2;
  if (packet.attempt !== null && packet.attempt > 1)
    min = -width / 2 - stampWidth(packet.attempt) - TAG_GAP;
  for (const slot of tagSlots(ctx, packet, width, false)) {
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
 * the node. The least is the packet centred on the route's end, where the old rest was.
 */
function restDistance(ctx: DrawContext, packet: RestingPacket): number {
  const r = ctx.routes.get(packet.edge);
  if (!r) return 0;
  const k = Math.round(ctx.sprite * 1000) / 1000;
  const { ahead, behind } = reach(ctx, packet, along(r.points, r.length).dir);
  const clear = (ARROWHEAD_LENGTH + TAG_GAP) * k;
  const rest = Math.max(-clear - ahead * k, packet.rest ?? 0);
  return Math.max(Math.min(behind * k, r.length), r.length - ahead * k - clear - rest);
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
 * that keeps TAG_GAP from them all, toward the node first and then back along the route; if none
 * does, the first that touches none. Only when a route is too short for that, the packet takes
 * the place nearest the node where it covers no packet, even over the node's side (it then may
 * cover the node's name or chip: the lesser loss, because a packet under another one is lost),
 * else, after trying the reverse order, all rest centred on their route's end. Other packets pass through unchanged.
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
  /** Place the packets in `order`; null when one has no place that covers no packet. */
  const place = (order: readonly PacketState[]): Map<PacketState, RestingPacket> | null => {
    const taken: Box[] = fixed.flatMap((p) => packetBoxes(ctx, p));
    const out = new Map<PacketState, RestingPacket>();
    for (const packet of order) {
      const r = ctx.routes.get(packet.edge);
      if (packet.place !== 'to' || !r) continue;
      const tries: number[] = [0];
      for (let d = step; d <= clear; d += step) tries.push(-d);
      for (let d = step; d <= r.length; d += step) tries.push(d);
      // Last resort: toward the node and over its side, as far as the route's end.
      const { ahead } = reach(ctx, packet, along(r.points, r.length).dir);
      const over: number[] = [];
      for (let d = clear + step; d < clear + ahead * k; d += step) over.push(-d);
      over.push(-clear - ahead * k);
      const at = (rest: number) => packetBoxes(ctx, { ...packet, rest });
      const rest =
        tries.find((t) => !crowds(at(t), taken, gap)) ??
        tries.find((t) => !crowds(at(t), taken, 0)) ??
        over.find((t) => !crowds(at(t), taken, 0));
      if (rest === undefined) return null;
      const next: RestingPacket = { ...packet, rest };
      taken.push(...packetBoxes(ctx, next));
      out.set(packet, next);
    }
    return out;
  };
  // The step's order first, then the reverse: a packet placed first takes the best place, so the
  // order can decide whether the last one fits.
  const placed = place(packets) ?? place([...packets].reverse());
  // None fits with the others: every one rests centred on its route's end, where the old rest was.
  return packets.map((p) =>
    p.place !== 'to' ? p : (placed?.get(p) ?? { ...p, rest: Number.NEGATIVE_INFINITY }),
  );
}

/** Where a packet sits: a place on its edge's route. */
export function packetPoint(
  ctx: DrawContext,
  packet: RestingPacket,
  place: PacketState['place'],
): { p: Point; dir: Point } | null {
  const r = ctx.routes.get(packet.edge);
  if (!r) return null;
  return along(r.points, place === 'to' ? restDistance(ctx, packet) : placeDistance(r, place));
}

export function packetState(p: PacketState): string {
  if (p.ghost) return 'ghost';
  if (p.form === 'failed') return 'failed';
  if (p.form === 'waiting') return 'waiting';
  return p.role;
}

const FAULT_LABEL = 'INJECTED';
/** FLT-5: the fault label is in the chip type role, so it has the chip word's advance. */
const FAULT_LABEL_WIDTH = FAULT_LABEL.length * MONO_CHAR_WIDTH;

/** One tag beside a packet: its left edge and centre line, in device px from the packet centre. */
interface TagSlot {
  readonly kind: 'back' | 'amount' | 'key' | 'fault';
  readonly x: number;
  readonly y: number;
  readonly width: number;
}

/** MON-2: a row to the right on a route through top and bottom ports, a stack below otherwise. */
function tagSlots(ctx: DrawContext, packet: PacketState, width: number, row: boolean): TagSlot[] {
  const kinds: [TagSlot['kind'], number][] = [];
  if (packetState(packet) === 'compensating') kinds.push(['back', PACKET_HEIGHT]);
  if (packet.amount) kinds.push(['amount', amountTag(packet.amount, 0, 0).width]);
  if (packet.key !== null) kinds.push(['key', keyTag(ctx, packet.key, 0, 0, false).width]);
  if (packet.injected) kinds.push(['fault', 12 + FAULT_LABEL_WIDTH]);
  let x = width / 2 + TAG_GAP;
  let y = PACKET_HEIGHT + TAG_GAP;
  return kinds.map(([kind, w]) => {
    const slot = row ? { kind, x, y: 0, width: w } : { kind, x: -width / 2, y, width: w };
    if (row) x += w + TAG_GAP;
    else y += PACKET_HEIGHT + TAG_GAP;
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
  const width = packetWidth(packet.label);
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
    out.push(box(slot.x, slot.y - PACKET_HEIGHT / 2, slot.width, PACKET_HEIGHT));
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
  const width = packetWidth(packet.label);
  const dim = dimClass(ctx, `packet:${packet.id}`) !== null;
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
            y: -PACKET_HEIGHT / 2,
            width: PACKET_HEIGHT,
            height: PACKET_HEIGHT,
          }),
          useGlyph(
            ctx,
            'back',
            (PACKET_HEIGHT - GLYPH_SIZE) / 2,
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
            y: -PACKET_HEIGHT / 2,
            width: slot.width,
            height: PACKET_HEIGHT,
          }),
          t(
            'text',
            {
              class: 'ls-tag__text',
              x: 6,
              y: 4,
              textLength: FAULT_LABEL_WIDTH,
              lengthAdjust: 'spacingAndGlyphs',
            },
            FAULT_LABEL,
          ),
        );
    }
  });
  return h(
    'g',
    {
      class: classes(
        'ls-packet',
        `ls-packet--${packet.shape}`,
        `ls-packet--${packetState(packet)}`,
        dim && 'ls-dim',
      ),
      'data-id': id,
      transform: spriteAt(ctx, at.p.x, at.p.y),
    },
    h('path', { class: 'ls-packet__shape', d: packetPath(packet.shape, width, at.dir.x >= 0) }),
    t(
      'text',
      {
        class: 'ls-packet__label',
        y: 4,
        textLength: codePoints(packet.label).length * MONO_CHAR_WIDTH,
        lengthAdjust: 'spacingAndGlyphs',
      },
      packet.label,
    ),
    packet.attempt !== null && packet.attempt > 1
      ? stamp(packet.attempt, -width / 2 - stampWidth(packet.attempt) / 2 - TAG_GAP, 0)
      : null,
    ...tags,
  );
}
