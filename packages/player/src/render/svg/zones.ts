// Trust-zone bands (ID-9 to ID-13): a rule across the scene 32 scene px above the highest box of
// each zone after the first, and the zone's label below its rule.
import { SCENE_WIDTH } from '../../scheduler/motion.ts';
import { ZONE_LABEL_X, ZONE_RULE_OFFSET } from './constants.ts';
import { spriteAt, type DrawContext } from './context.ts';
import { nodeBox } from './edge-router.ts';
import { h, t, type VNode } from './vtree.ts';

export function drawZones(ctx: DrawContext): VNode[] {
  return ctx.spec.zones.map((zone, i) => {
    const tops = ctx.spec.nodes.filter((n) => n.zone === zone.id).map((n) => nodeBox(n).y);
    const rule = i === 0 ? 0 : Math.min(...tops) - ZONE_RULE_OFFSET;
    return h(
      'g',
      { class: 'ls-zone', 'data-id': `zone:${zone.id}` },
      i === 0
        ? null
        : h('line', { class: 'ls-zone__rule', x1: 0, y1: rule, x2: SCENE_WIDTH, y2: rule }),
      h(
        'g',
        { transform: spriteAt(ctx, ZONE_LABEL_X, rule) },
        t('text', { class: 'ls-zone__label', x: 0, y: 16 }, zone.label),
      ),
    );
  });
}
