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
import { amountTag, keyTag, stamp, useGlyph } from './glyphs.ts';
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

/** Where a packet sits: a place on its edge's route. */
export function packetPoint(
  ctx: DrawContext,
  packet: PacketState,
  place: PacketState['place'],
): { p: Point; dir: Point } | null {
  const r = ctx.routes.get(packet.edge);
  if (!r) return null;
  return along(r.points, placeDistance(r, place));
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
export function packetBoxes(ctx: DrawContext, packet: PacketState): Box[] {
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
  if (packet.attempt !== null && packet.attempt > 1)
    out.push(box(-width / 2 - STAMP_SIZE - TAG_GAP, -STAMP_SIZE / 2, STAMP_SIZE, STAMP_SIZE));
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
      ? stamp(packet.attempt, -width / 2 - STAMP_SIZE / 2 - TAG_GAP, 0)
      : null,
    ...tags,
  );
}
