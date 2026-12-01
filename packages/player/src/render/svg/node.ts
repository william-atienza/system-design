// A node (NEP-1 to NEP-6) and a store node (NEP-10 to NEP-12): box, spine, icon, name, chip,
// and the table or T-account. The box is a frame (scene px); its content is drawn at device size
// from the box's top-left corner (ID-6, ID-8).
import type { Chip, NodeSpec } from '../../scene/types.ts';
import { CHIP_HEIGHT, DOUBLE_OUTLINE_GAP, ICON_SIZE } from './constants.ts';
import { classes, compact, dimClass, px, spriteAt, type DrawContext } from './context.ts';
import { drawChip } from './chip.ts';
import { nodeBox } from './edge-router.ts';
import { useIcon } from './glyphs.ts';
import { storeTable, tAccount } from './store-table.ts';
import { STORE_ROWS_MAX } from '../../scene/spec.ts';
import { cut, h, t, type VNode } from './vtree.ts';

export const NAME_X = 48;
/** Name baseline and chip top, in px from the box's top: at scale 1, and below 0.86 (ID-8). */
export const NAME_Y = 26;
export const CHIP_Y = 34;
export const NAME_Y_COMPACT = 17;
export const CHIP_Y_COMPACT = 22;

export function chipY(ctx: DrawContext): number {
  return compact(ctx) ? CHIP_Y_COMPACT : CHIP_Y;
}

/** The px from the chip's left edge to the node's right edge. */
export function chipRoom(ctx: DrawContext, node: NodeSpec): number {
  return px(ctx, nodeBox(node).width) - NAME_X;
}

/**
 * Width of one character of the node name (Sans at 600) at 14 px, and at 12 px below scale 0.86,
 * rounded up, so a cut name never reaches the node's right edge.
 */
const NAME_CHAR_WIDTH = 9;
const NAME_CHAR_WIDTH_COMPACT = 8;
/** Room kept right of the name for the hidden-row count. */
const NAME_MARGIN = 48;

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
  const role = roleOf(chip);
  const small = compact(ctx);
  const nameY = small ? NAME_Y_COMPACT : NAME_Y;
  const content: VNode[] = [
    useIcon(ctx, node.icon, 16, small ? 8 : 12, ICON_SIZE),
    t(
      'text',
      {
        class: small ? 'ls-node__name ls-node__name--compact' : 'ls-node__name',
        x: NAME_X,
        y: nameY,
      },
      cut(
        node.name,
        Math.floor(
          (px(ctx, box.width) - NAME_X - NAME_MARGIN) /
            (small ? NAME_CHAR_WIDTH_COMPACT : NAME_CHAR_WIDTH),
        ),
      ),
    ),
  ];
  if (chip)
    content.push(drawChip(ctx, chip, NAME_X, chipY(ctx), chipId(node.id), chipRoom(ctx, node)));
  if (extraChip) content.push(extraChip);
  if (node.kind !== 'node') {
    const shown =
      node.kind === 'store'
        ? (ctx.state.rows.get(node.id) ?? []).length
        : (ctx.state.journal.get(node.id) ?? []).length;
    // NEP-12: rows trimmed from the scene count as hidden too.
    const hidden = Math.max(0, shown - STORE_ROWS_MAX) + (ctx.state.trimmed.get(node.id) ?? 0);
    if (hidden > 0)
      content.push(
        t(
          'text',
          { class: 'ls-node__hidden', x: px(ctx, box.width) - 12, y: nameY, 'text-anchor': 'end' },
          `+${String(hidden)}`,
        ),
      );
    if (node.kind === 'store')
      content.push(...storeTable(ctx, node.id, ctx.state.rows.get(node.id) ?? []));
    else content.push(...tAccount(ctx, node.id, ctx.state.journal.get(node.id) ?? [], node.rows));
  }
  // PAL-15: a double outline is a second 1 px line inside the first, 2 px apart (device px).
  const gap = DOUBLE_OUTLINE_GAP * ctx.sprite;
  // ID-6: the spine's 4 px thickness is a sprite, so it is drawn at 1 / scale across.
  const k = Math.round(ctx.sprite * 1000) / 1000;
  return h(
    'g',
    {
      class: classes('ls-node', `ls-node--${node.kind}`, `ls-role--${role}`, dimClass(ctx, id)),
      'data-id': id,
      transform: `translate(${String(box.x)} ${String(box.y)})`,
    },
    h('rect', { class: 'ls-node__box', width: box.width, height: box.height }),
    role === 'compensating'
      ? h('rect', {
          class: 'ls-node__inner',
          x: gap,
          y: gap,
          width: box.width - 2 * gap,
          height: box.height - 2 * gap,
        })
      : null,
    k === 1
      ? h('rect', { class: 'ls-node__spine', x: 0, y: 8, height: box.height - 16 })
      : h(
          'g',
          { transform: `scale(${String(k)} 1)` },
          h('rect', { class: 'ls-node__spine', x: 0, y: 8, height: box.height - 16 }),
        ),
    h('g', { class: 'ls-node__content', transform: spriteAt(ctx, 0, 0) }, ...content),
  );
}

export { CHIP_HEIGHT };
