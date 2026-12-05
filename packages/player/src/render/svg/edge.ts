// An edge (NEP-16 to NEP-22, PAL-16): its line in the channel's style, a filled arrowhead, the
// static chevrons while a message travels on it, and a state badge at the route's midpoint.
import type { EdgeSpec, Role } from '../../scene/types.ts';
import {
  ARROWHEAD_LENGTH,
  ARROWHEAD_WIDTH,
  CHEVRON_COUNT,
  CHEVRON_PITCH,
  CHEVRON_SIZE,
  EDGE_BADGE_SIZE,
} from './constants.ts';
import { classes, dimClass, spriteAt, type DrawContext } from './context.ts';
import type { Point } from './edge-router.ts';
import { useGlyph, type GlyphName } from './glyphs.ts';
import { h, num, type VNode } from './vtree.ts';

/**
 * The role an edge shows. A cross or hourglass badge shows Failed or Waiting. Otherwise the edge
 * takes the role of a message travelling on it (NEP-22), and returns to idle when the message is
 * received (kind table, `receive`). In reduced motion nothing travels, so a route lit this step
 * shows its message's role until the next step (A11Y-4).
 */
export function edgeRole(ctx: DrawContext, edge: EdgeSpec, travelling: Role | null): Role | null {
  const badge = ctx.state.edges.get(edge.id)?.badge ?? null;
  if (badge === 'cross') return 'failed';
  if (badge === 'hourglass') return 'waiting';
  if (travelling) return travelling;
  if (ctx.motion !== 'reduce' || !ctx.state.lit.has(`edge:${edge.id}`)) return null;
  for (const id of ctx.state.lit) {
    if (!id.startsWith('packet:')) continue;
    const msg = id.slice('packet:'.length).split('#')[0] ?? '';
    const info = ctx.state.messages.get(msg);
    if (info?.edge === edge.id && !info.ghost) return info.role;
  }
  return null;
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

/** NEP-20: the arrowhead, 8 px long and 6 px wide, with its tip at (0, 0), in px. */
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
 * #157 item 3: in reduced motion, a route lit this step whose only messages are ghost copies
 * (NEP-28) shows the ghost cue: the ghost colour and the static chevrons. The line keeps its own
 * style (PAL-16); the dashed outline is on the ghost packet that rests at the route's `to` end.
 */
export function ghostRoute(ctx: DrawContext, edge: EdgeSpec, role: Role | null): boolean {
  if (role !== null || ctx.motion !== 'reduce' || !ctx.state.lit.has(`edge:${edge.id}`))
    return false;
  for (const id of ctx.state.lit) {
    if (!id.startsWith('packet:')) continue;
    const [msg = '', copy] = id.slice('packet:'.length).split('#');
    const info = ctx.state.messages.get(msg);
    if (info?.edge === edge.id && (info.ghost || copy !== undefined)) return true;
  }
  return false;
}

/** The glyph of an edge badge: a cross, an hourglass, or the back arrow of a compensation. */
export function badgeGlyph(ctx: DrawContext, edge: EdgeSpec, role: Role | null): GlyphName | null {
  const badge = ctx.state.edges.get(edge.id)?.badge ?? null;
  if (badge === 'cross') return 'cross';
  if (badge === 'hourglass') return 'hourglass';
  return role === 'compensating' ? 'back' : null;
}

/**
 * `badgeAt` moves the badge off the midpoint (reduced motion, #157 item 6: a badge a resting
 * packet would cover sits beside it).
 */
export function drawEdge(
  ctx: DrawContext,
  edge: EdgeSpec,
  travelling: Role | null,
  badgeAt?: Point,
): VNode | null {
  const r = ctx.routes.get(edge.id);
  const tip = r?.points.at(-1);
  const before = r?.points.at(-2);
  if (!r || !tip || !before) return null;
  const id = `edge:${edge.id}`;
  const role = edgeRole(ctx, edge, travelling);
  const glyph = badgeGlyph(ctx, edge, role);
  const { style: line } = edge;
  const len = Math.hypot(tip.x - before.x, tip.y - before.y) || 1;
  const dir = { x: (tip.x - before.x) / len, y: (tip.y - before.y) / len };
  const ghost = ghostRoute(ctx, edge, role);
  const moving = role === 'in-flight' || role === 'compensating' || ghost;
  const badge = badgeAt ?? r.mid;
  return h(
    'g',
    {
      class: classes(
        'ls-edge',
        `ls-edge--${line}`,
        role && `ls-role--${role}`,
        ghost && 'ls-edge--ghost',
        dimClass(ctx, id),
      ),
      'data-id': id,
    },
    line === 'replication'
      ? h('path', { class: 'ls-edge__line ls-edge__line--outer', d: r.d })
      : null,
    h('path', { class: line === 'replication' ? 'ls-edge__gap' : 'ls-edge__line', d: r.d }),
    // Arrowhead and chevrons are sprites: drawn in px at their anchor (ID-6).
    h('path', {
      class: 'ls-edge__arrow',
      d: arrowhead(dir),
      transform: spriteAt(ctx, tip.x, tip.y),
    }),
    moving
      ? h('path', {
          class: 'ls-edge__chevrons',
          d: chevrons(r.midDir),
          transform: spriteAt(ctx, r.mid.x, r.mid.y),
        })
      : null,
    glyph
      ? h(
          'g',
          {
            class: 'ls-edge__badge',
            'data-id': badgeId(edge.id),
            transform: spriteAt(ctx, badge.x, badge.y),
          },
          useGlyph(
            ctx,
            glyph,
            -EDGE_BADGE_SIZE / 2,
            -EDGE_BADGE_SIZE / 2,
            EDGE_BADGE_SIZE,
            'ls-glyph',
          ),
        )
      : null,
  );
}
