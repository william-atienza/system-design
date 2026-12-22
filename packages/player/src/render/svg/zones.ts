// Trust-zone bands (ID-9 to ID-13). A zone reaches from its own rule, 32 scene px above its highest
// box, to the next zone's rule; the first starts at the scene's top edge. The second and fourth
// zones have a fill, and every zone has its label, right-aligned under its rule. Where the places of
// the actors leave a zone no height, as in the hero of the home page, it has no fill.
import { SCENE_HEIGHT, SCENE_WIDTH } from '../../scheduler/motion.ts';
import { ZONE_LABEL_DROP, ZONE_LABEL_INSET, ZONE_RULE_OFFSET } from './constants.ts';
import { spriteAt, type DrawContext } from './context.ts';
import { nodeBox } from './edge-router.ts';
import { reuse } from './reuse.ts';
import { h, t, type VNode } from './vtree.ts';

const bands = reuse<(VNode | null)[]>();

export function drawZones(ctx: DrawContext): (VNode | null)[] {
  return bands(ctx.spec, [ctx.scale], () => zoneBands(ctx));
}

function zoneBands(ctx: DrawContext): (VNode | null)[] {
  const { zones, nodes } = ctx.spec;
  const tops = zones.map((zone, i) =>
    i === 0
      ? 0
      : Math.min(...nodes.filter((n) => n.zone === zone.id).map((n) => nodeBox(n).y)) -
        ZONE_RULE_OFFSET,
  );
  return zones.flatMap((zone, i) => {
    const y = tops[i] ?? 0;
    const height = (tops[i + 1] ?? SCENE_HEIGHT) - y;
    return [
      i % 2 === 0 || height <= 0
        ? null
        : h('rect', {
            class: 'ls-zone__band',
            y,
            width: SCENE_WIDTH,
            height,
          }),
      i === 0 ? null : h('line', { class: 'ls-zone__rule', x1: 0, y1: y, x2: SCENE_WIDTH, y2: y }),
      t(
        'text',
        {
          class: 'ls-zone__label',
          'data-id': `zone:${zone.id}`,
          x: -ZONE_LABEL_INSET,
          y: ZONE_LABEL_DROP,
          transform: spriteAt(ctx, SCENE_WIDTH, y),
        },
        zone.label,
      ),
    ];
  });
}
