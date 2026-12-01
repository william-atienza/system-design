// An edge (NEP-16 to NEP-22, PAL-16): its line in the channel's style, a filled arrowhead, the
// static chevrons while a message travels on it, and a state badge at the route's midpoint.
import type { EdgeSpec, Role } from '../../scene/types.ts';
import { CHEVRON_COUNT, CHEVRON_PITCH, CHEVRON_SIZE, EDGE_BADGE_SIZE } from './constants.ts';
import { classes, dimClass, spriteAt, type DrawContext } from './context.ts';
import type { Route } from './edge-router.ts';
import { useGlyph } from './glyphs.ts';
import { h, num, type VNode } from './vtree.ts';

/** The role an edge shows: its badge's, or the role of the message lit on it this step. */
export function edgeRole(ctx: DrawContext, edge: EdgeSpec): Role | null {
  const badge = ctx.state.edges.get(edge.id)?.badge ?? null;
  if (badge === 'cross') return 'failed';
  if (badge === 'hourglass') return 'waiting';
  if (!ctx.state.lit.has(`edge:${edge.id}`)) return null;
  for (const id of ctx.state.lit) {
    if (!id.startsWith('packet:')) continue;
    const msg = id.slice('packet:'.length).split('#')[0] ?? '';
    const info = ctx.state.messages.get(msg);
    if (info?.edge === edge.id && !info.ghost) return info.role;
  }
  return null;
}

/** NEP-22: three 6 px chevrons, 16 px apart, centred on the route, pointing to the `to` end. */
function chevrons(r: Route): string {
  const { x: dx, y: dy } = r.midDir;
  const parts: string[] = [];
  for (let i = 0; i < CHEVRON_COUNT; i++) {
    const s = (i - (CHEVRON_COUNT - 1) / 2) * CHEVRON_PITCH;
    const cx = r.mid.x + dx * s;
    const cy = r.mid.y + dy * s;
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

export function badgeId(edge: string): string {
  return `badge:${edge}`;
}

export function drawEdge(ctx: DrawContext, edge: EdgeSpec, travelling: boolean): VNode | null {
  const r = ctx.routes.get(edge.id);
  if (!r) return null;
  const id = `edge:${edge.id}`;
  const role = edgeRole(ctx, edge);
  const badge = ctx.state.edges.get(edge.id)?.badge ?? null;
  const { style: line } = edge;
  return h(
    'g',
    {
      class: classes('ls-edge', `ls-edge--${line}`, role && `ls-role--${role}`, dimClass(ctx, id)),
      'data-id': id,
    },
    line === 'replication'
      ? h('path', { class: 'ls-edge__line ls-edge__line--outer', d: r.d })
      : null,
    h('path', { class: line === 'replication' ? 'ls-edge__gap' : 'ls-edge__line', d: r.d }),
    h('path', { class: 'ls-edge__arrow', d: r.arrow }),
    travelling && role && role !== 'failed' && role !== 'waiting'
      ? h('path', { class: 'ls-edge__chevrons', d: chevrons(r) })
      : null,
    badge
      ? h(
          'g',
          {
            class: 'ls-edge__badge',
            'data-id': badgeId(edge.id),
            transform: spriteAt(ctx, r.mid.x, r.mid.y),
          },
          useGlyph(
            ctx,
            badge,
            -EDGE_BADGE_SIZE / 2,
            -EDGE_BADGE_SIZE / 2,
            EDGE_BADGE_SIZE,
            'ls-glyph',
          ),
        )
      : null,
  );
}
