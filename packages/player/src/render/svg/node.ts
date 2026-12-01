// A node (NEP-1 to NEP-6) and a store node (NEP-10 to NEP-12): box, spine, icon, name, chip,
// and the table or T-account. The box is a frame (scene px); its content is drawn at device size
// from the box's top-left corner (ID-6, ID-8).
import type { Chip, NodeSpec } from '../../scene/types.ts';
import { CHIP_HEIGHT, ICON_SIZE, STORE_WIDTH } from './constants.ts';
import { classes, dimClass, spriteAt, type DrawContext } from './context.ts';
import { drawChip } from './chip.ts';
import { nodeBox } from './edge-router.ts';
import { useIcon } from './glyphs.ts';
import { storeTable, tAccount, visibleRows } from './store-table.ts';
import { h, t, type VNode } from './vtree.ts';

export const NAME_X = 48;
export const CHIP_Y = 34;

export function chipId(node: string): string {
  return `chip:${node}`;
}

/** The node's role: its chip's role, or Waiting while it waits after a timeout. */
function roleOf(chip: Chip | null): string {
  return chip?.role ?? 'none';
}

export function drawNode(ctx: DrawContext, node: NodeSpec, extraChip?: VNode | null): VNode {
  const box = nodeBox(node);
  const id = `node:${node.id}`;
  const chip = ctx.state.nodes.get(node.id)?.chip ?? null;
  const content: VNode[] = [
    useIcon(ctx, node.icon, 16, 12, ICON_SIZE),
    t('text', { class: 'ls-node__name', x: NAME_X, y: 26 }, node.name),
  ];
  if (chip) content.push(drawChip(ctx, chip, NAME_X, CHIP_Y, chipId(node.id)));
  if (extraChip) content.push(extraChip);
  if (node.kind === 'store') {
    const rows = ctx.state.rows.get(node.id) ?? [];
    const hidden = visibleRows(rows).hidden + (ctx.state.trimmed.get(node.id) ?? 0);
    if (hidden > 0)
      content.push(
        t(
          'text',
          { class: 'ls-node__hidden', x: STORE_WIDTH - 12, y: 26, 'text-anchor': 'end' },
          `+${String(hidden)}`,
        ),
      );
    content.push(...storeTable(ctx, node.id, rows));
  } else if (node.kind === 'ledger') {
    const legs = ctx.state.journal.get(node.id) ?? [];
    const hidden = visibleRows(legs).hidden + (ctx.state.trimmed.get(node.id) ?? 0);
    if (hidden > 0)
      content.push(
        t(
          'text',
          { class: 'ls-node__hidden', x: STORE_WIDTH - 12, y: 26, 'text-anchor': 'end' },
          `+${String(hidden)}`,
        ),
      );
    content.push(...tAccount(ctx, node.id, legs, node.rows));
  }
  return h(
    'g',
    {
      class: classes(
        'ls-node',
        `ls-node--${node.kind}`,
        `ls-role--${roleOf(chip)}`,
        dimClass(ctx, id),
      ),
      'data-id': id,
      transform: `translate(${String(box.x)} ${String(box.y)})`,
    },
    h('rect', { class: 'ls-node__box', width: box.width, height: box.height }),
    h('rect', { class: 'ls-node__spine', x: 0, y: 8, height: box.height - 16 }),
    h('g', { class: 'ls-node__content', transform: spriteAt(ctx, 0, 0) }, ...content),
  );
}

export { CHIP_HEIGHT };
