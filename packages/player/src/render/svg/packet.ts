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
import { along, placeDistance, type Point } from './edge-router.ts';
import { amountTag, dataText, dataWidth, keyTag, stamp, useGlyph } from './glyphs.ts';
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
  // MON-2: a row to the right on a route through top and bottom ports, a stack below otherwise.
  const row = r.axis === 'vertical';
  const tags: VNode[] = [];
  let x = width / 2 + TAG_GAP;
  let y = PACKET_HEIGHT + TAG_GAP;
  const place = (w: number): [number, number] => {
    const pos: [number, number] = row ? [x, 0] : [-width / 2, y];
    if (row) x += w + TAG_GAP;
    else y += PACKET_HEIGHT + TAG_GAP;
    return pos;
  };
  // PAL-15: a compensating packet carries a back-arrow tag, so it differs from in-flight by more
  // than its colour.
  if (packetState(packet) === 'compensating') {
    const [bx, by] = place(PACKET_HEIGHT);
    tags.push(
      h(
        'g',
        { class: 'ls-tag ls-tag--back', transform: `translate(${num(bx)} ${num(by)})` },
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
      ),
    );
  }
  if (packet.amount) {
    const probe = amountTag(packet.amount, 0, 0);
    const [ax, ay] = place(probe.width);
    tags.push(amountTag(packet.amount, ax, ay).node);
  }
  if (packet.key !== null) {
    const probe = keyTag(ctx, packet.key, 0, 0, dim);
    const [kx, ky] = place(probe.width);
    tags.push(keyTag(ctx, packet.key, kx, ky, dim).node);
  }
  if (packet.injected) {
    const label = 'INJECTED';
    const w = 12 + dataWidth(label);
    const [fx, fy] = place(w);
    tags.push(
      h(
        'g',
        { class: 'ls-tag ls-tag--fault', transform: `translate(${num(fx)} ${num(fy)})` },
        h('rect', {
          class: 'ls-tag__box',
          x: 0,
          y: -PACKET_HEIGHT / 2,
          width: w,
          height: PACKET_HEIGHT,
        }),
        dataText({ class: 'ls-tag__text', x: 6, y: 4 }, label),
      ),
    );
  }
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
