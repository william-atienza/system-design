// A rail (NEP-16 to NEP-22, PAL-16): a bed, a line in the channel's style and a filled arrowhead;
// while lit, the lit line as far as the message has come, with its static chevrons; and a state
// badge beside the route's midpoint.
import type { BadgeLabel } from '../../anim/accents.ts';
import type { EdgeSpec, Role } from '../../scene/types.ts';
import {
  ARROWHEAD_LENGTH,
  ARROWHEAD_WIDTH,
  CHEVRON_COUNT,
  CHEVRON_PITCH,
  CHEVRON_SIZE,
  EDGE_BADGE_SIZE,
  NODE_PLATE_OFFSET,
} from './constants.ts';
import { classes, dimClass, spriteAt, type DrawContext } from './context.ts';
import { along, routePath, type Box, type Point } from './edge-router.ts';
import { useGlyph, type GlyphName } from './glyphs.ts';
import { reuse } from './reuse.ts';
import { h, num, type VNode } from './vtree.ts';

/** Whether the step lit a packet of the message, one of its redeliveries (`#2`) included. */
function litMessage(ctx: DrawContext, msg: string): boolean {
  for (const id of ctx.state.lit)
    if (id.startsWith('packet:') && id.slice('packet:'.length).split('#')[0] === msg) return true;
  return false;
}

/**
 * The role a rail shows. A cross or hourglass badge shows Failed or Waiting. Otherwise the rail
 * takes the role of a message that travels or rests on it, or that the step sent or received
 * (NEP-22: a rail stays lit until the next step begins). An idle rail has none.
 */
export function edgeRole(
  ctx: DrawContext,
  edge: EdgeSpec,
  travelling: Role | undefined,
): Role | null {
  const badge = ctx.state.edges.get(edge.id)?.badge;
  if (badge === 'cross') return 'failed';
  if (badge === 'hourglass') return 'waiting';
  if (travelling) return travelling;
  for (const info of ctx.state.messages.values())
    if (info.edge === edge.id && !info.ghost && litMessage(ctx, info.msg)) return info.role;
  return null;
}

/**
 * How far along its route a rail is lit, 0 to 1 (NEP-22): the whole of it once a message has been
 * received, half of it while the message rests at the midpoint or was dropped there.
 */
export function litShare(ctx: DrawContext, edge: EdgeSpec): number {
  const badge = ctx.state.edges.get(edge.id)?.badge;
  if (badge !== 'cross')
    for (const info of ctx.state.messages.values())
      if (info.edge === edge.id && info.received > 0 && (badge || litMessage(ctx, info.msg)))
        return 1;
  return 0.5;
}

/** NEP-22: three 6 px chevrons, 16 px apart, centred on (0, 0), pointing along `dir`, in px. */
function chevrons(dir: Point): string {
  const { x: dx, y: dy } = dir;
  const parts: string[] = [];
  for (let i = 0; i < CHEVRON_COUNT; i++) {
    const s = (i - (CHEVRON_COUNT - 1) / 2) * CHEVRON_PITCH;
    const cx = dx * s;
    const cy = dy * s;
    const half = CHEVRON_SIZE / 2;
    // A V whose point faces along the direction.
    const bx = cx - dx * half;
    const by = cy - dy * half;
    parts.push(
      `M${num(bx - dy * half)},${num(by + dx * half)} L${num(cx + dx * half)},${num(cy + dy * half)} L${num(bx + dy * half)},${num(by - dx * half)}`,
    );
  }
  return parts.join(' ');
}

/** NEP-20: the arrowhead, 8 px long and 9 px wide, with its tip at (0, 0), in px. */
function arrowhead(dir: Point): string {
  const { x: dx, y: dy } = dir;
  const bx = -dx * ARROWHEAD_LENGTH;
  const by = -dy * ARROWHEAD_LENGTH;
  const w = ARROWHEAD_WIDTH / 2;
  return `M0,0 L${num(bx - dy * w)},${num(by + dx * w)} L${num(bx + dy * w)},${num(by - dx * w)} Z`;
}

export function badgeId(edge: string): string {
  return `badge:${edge}`;
}

/**
 * #157 item 3: a route lit this step whose only messages are ghost copies (NEP-28) shows the ghost
 * cue: the ghost colour and the static chevrons. The line keeps its own style (PAL-16); the dashed
 * outline is on the ghost packet.
 */
export function ghostRoute(ctx: DrawContext, edge: EdgeSpec, role: Role | null): boolean {
  if (role !== null) return false;
  for (const info of ctx.state.messages.values())
    if (info.edge === edge.id && info.ghost && litMessage(ctx, info.msg)) return true;
  return false;
}

/** The glyph of an edge badge: a cross, an hourglass, or the back arrow of a compensation. */
export function badgeGlyph(ctx: DrawContext, edge: EdgeSpec, role: Role | null): GlyphName | null {
  return ctx.state.edges.get(edge.id)?.badge ?? (role === 'compensating' ? 'back' : null);
}

/** A line of a rail in its channel's style: a double line is a wide stroke with its gap on top. */
function strokes(
  cls: string,
  channel: EdgeSpec['style'],
  d: string,
  id?: string,
): (VNode | null)[] {
  return [
    h('path', { class: cls, 'data-id': id, d }),
    channel === 'replication' ? h('path', { class: 'ls-edge__gap', d }) : null,
  ];
}

const rails = reuse<VNode>();

/**
 * A rail. The lit line is one path with the id `lit:<edge>`, drawn from the `from` end (NEP-22),
 * so that the rail motion (P1-148) can find it and hold it back while its packet travels.
 */
export function drawEdge(
  ctx: DrawContext,
  edge: EdgeSpec,
  travelling: Role | undefined,
): VNode | null {
  const r = ctx.routes.get(edge.id);
  const tip = r?.points.at(-1);
  if (!r || !tip) return null;
  const { style: channel } = edge;
  const id = `edge:${edge.id}`;
  const role = edgeRole(ctx, edge, travelling);
  const ghost = ghostRoute(ctx, edge, role);
  const share = role || ghost ? litShare(ctx, edge) : 0;
  const dim = dimClass(ctx, id);
  return rails(edge, [r, ctx.scale, role, ghost, share, dim], () => {
    const line = r.length - ARROWHEAD_LENGTH;
    const { dir } = along(r.points, r.length);
    const centre = along(r.points, (r.length * share) / 2);
    // A node's plate lies below it (ID-24): an arrowhead that comes from below points at the plate.
    const drop = dir.y < 0 ? NODE_PLATE_OFFSET * ctx.sprite : 0;
    return h(
      'g',
      {
        class: classes(
          'ls-edge',
          `ls-edge--${channel}`,
          role && `ls-role--${role}`,
          ghost && 'ls-edge--ghost',
          dim,
        ),
        'data-id': id,
      },
      h('path', { class: 'ls-edge__bed', d: routePath(r, r.length) }),
      ...strokes('ls-edge__line', channel, routePath(r, line)),
      ...(share > 0
        ? strokes(
            'ls-edge__lit',
            channel,
            routePath(r, Math.min(line, r.length * share)),
            `lit:${edge.id}`,
          )
        : []),
      // Arrowhead and chevrons are sprites: drawn in px at their anchor (ID-6). The arrowhead has
      // the colour of the line it ends (NEP-20), so it is lit when the lit line reaches it.
      h('path', {
        class: classes('ls-edge__arrow', share === 1 && 'ls-edge__arrow--lit'),
        d: arrowhead(dir),
        transform: spriteAt(ctx, tip.x, tip.y + drop),
      }),
      share > 0
        ? h('path', {
            class: 'ls-edge__chevrons',
            d: chevrons(centre.dir),
            transform: spriteAt(ctx, centre.p.x, centre.p.y),
          })
        : null,
    );
  });
}

/** A rail badge's centre and size, in scene px. The accents' label for it also draws itself. */
export type BadgeSpot = Box & Partial<BadgeLabel>;

/** The state badge of a rail, at `at`: its layer is above every rail and below the nodes (ID-4). */
export function drawEdgeBadge(
  ctx: DrawContext,
  edge: EdgeSpec,
  travelling: Role | undefined,
  at: BadgeSpot | undefined,
): VNode | null {
  if (at?.draw) return at.draw(at);
  const role = edgeRole(ctx, edge, travelling);
  const glyph = badgeGlyph(ctx, edge, role);
  if (!glyph || !at) return null;
  return h(
    'g',
    {
      class: classes(
        'ls-edge__badge',
        role && `ls-role--${role}`,
        dimClass(ctx, `edge:${edge.id}`),
      ),
      'data-id': badgeId(edge.id),
      transform: spriteAt(ctx, at.x, at.y),
    },
    useGlyph(ctx, glyph, -EDGE_BADGE_SIZE / 2, -EDGE_BADGE_SIZE / 2, EDGE_BADGE_SIZE, 'ls-glyph'),
  );
}
