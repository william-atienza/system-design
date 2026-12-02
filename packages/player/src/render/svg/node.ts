// A node (NEP-1 to NEP-6) and a store node (NEP-10 to NEP-12): box, spine, icon, name, chip,
// and the table or T-account. The box is a frame (scene px); its content is drawn at device size
// from the box's top-left corner (ID-6, ID-8).
import type { Chip, NodeSpec } from '../../scene/types.ts';
import { CHIP_HEIGHT, DOUBLE_OUTLINE_GAP, ICON_SIZE } from './constants.ts';
import { classes, compact, dimClass, px, spriteAt, type DrawContext } from './context.ts';
import { drawChip } from './chip.ts';
import { nodeBox } from './edge-router.ts';
import { dataWidth, useIcon } from './glyphs.ts';
import { storeTable, tAccount } from './store-table.ts';
import { STORE_ROWS_MAX } from '../../scene/spec.ts';
import { codePoints, cut, h, t, type VNode } from './vtree.ts';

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
 * NEP-4 is the authoring rule: a name fits one line at scale 0.72, about 20 characters, and is
 * never cut. `sdc check` does not enforce it yet: the lesson schema allows 32 characters
 * (`MAX_ACTOR_NAME_LEN`) and the NEP-4 lint is pending in P0-19, and a trace played without a
 * lesson names a node by its slug, of up to 64. Until that lint exists, a longer name is cut to
 * NAME_MAX code points as a safety net, and the node then carries the full name as its accessible
 * name.
 */
export const NAME_MAX = 20;

/** A cut name's accessible name holds at most this many code points (AppSec #86). */
export const NAME_LABEL_MAX = 256;

/**
 * Conservative advance of one node-name character in px, plain and with WCAG 1.4.12 text spacing
 * (letter spacing 0.12 em, word spacing 0.16 em), for the 14 px role and the 12 px compact role.
 */
const NAME_CHAR = { plain: 8, spaced: 9.2 } as const;
const NAME_CHAR_COMPACT = { plain: 7, spaced: 7.9 } as const;

/**
 * The node name, fitted to its room. A name that text spacing could push past the room gets a
 * `textLength` (with `lengthAdjust="spacing"`, so the glyphs keep their shape) of its plain
 * advance, capped at the room: user spacing then cannot move it off the node (WCAG 1.4.12).
 */
function nameText(name: string, x: number, y: number, room: number, small: boolean): VNode {
  const shown = cut(name, NAME_MAX);
  const n = codePoints(shown).length;
  const w = small ? NAME_CHAR_COMPACT : NAME_CHAR;
  const fixed = n * w.spaced > room;
  return t(
    'text',
    {
      class: small ? 'ls-node__name ls-node__name--compact' : 'ls-node__name',
      x,
      y,
      textLength: fixed ? Math.min(room, n * w.plain) : undefined,
      lengthAdjust: fixed ? 'spacing' : undefined,
    },
    shown,
  );
}

export function chipId(node: string): string {
  return `chip:${node}`;
}

/** The node's role: its chip's role, or Waiting while it waits after a timeout. */
function roleOf(chip: Chip | null): string {
  return chip?.role ?? 'none';
}

/** The hidden-row count's right edge, in px from the box's right edge. */
const HIDDEN_END = 12;

/** NEP-12: rows beyond the four shown, and rows trimmed from the scene, are hidden. */
function hiddenRows(ctx: DrawContext, node: NodeSpec): number {
  const shown =
    node.kind === 'store'
      ? (ctx.state.rows.get(node.id) ?? []).length
      : (ctx.state.journal.get(node.id) ?? []).length;
  return Math.max(0, shown - STORE_ROWS_MAX) + (ctx.state.trimmed.get(node.id) ?? 0);
}

/**
 * A11Y-12: `<actor>, <icon>, <Zone> zone, state: <state>`, for example "Payments API, payments
 * service, Services zone, state: replaying". A node with no chip has no state clause.
 */
export function nodeName(ctx: DrawContext, node: NodeSpec, chip: Chip | null): string {
  const zone = ctx.spec.zones.find((z) => z.id === node.zone)?.label ?? node.zone;
  const zoneText = `${zone.charAt(0)}${zone.slice(1).toLowerCase()} zone`;
  // The icon word says what kind of thing the node is; where it only repeats the name ("Ledger,
  // ledger") it is left out, so a screen reader does not say the same word twice.
  const icon = node.icon.replaceAll('-', ' ');
  const parts = [
    cut(node.name, NAME_LABEL_MAX),
    ...(icon.toLowerCase() === node.name.toLowerCase() ? [] : [icon]),
    zoneText,
    ...(chip ? [`state: ${chip.word.replaceAll('-', ' ')}`] : []),
  ];
  return parts.join(', ');
}

export function drawNode(ctx: DrawContext, node: NodeSpec, extraChip?: VNode | null): VNode {
  const box = nodeBox(node);
  const id = `node:${node.id}`;
  const chip = ctx.state.nodes.get(node.id)?.chip ?? null;
  const role = roleOf(chip);
  const small = compact(ctx);
  const nameY = small ? NAME_Y_COMPACT : NAME_Y;
  const hidden = node.kind === 'node' ? 0 : hiddenRows(ctx, node);
  const hiddenText = hidden > 0 ? `+${String(hidden)}` : '';
  // The name ends 8 px inside the box, or 4 px before the hidden-row count (NEP-12).
  const nameEnd = px(ctx, box.width) - (hidden > 0 ? HIDDEN_END + dataWidth(hiddenText) + 4 : 8);
  const content: VNode[] = [
    useIcon(ctx, node.icon, 16, small ? 8 : 12, ICON_SIZE),
    nameText(node.name, NAME_X, nameY, nameEnd - NAME_X, small),
  ];
  if (chip)
    content.push(drawChip(ctx, chip, NAME_X, chipY(ctx), chipId(node.id), chipRoom(ctx, node)));
  if (extraChip) content.push(extraChip);
  if (node.kind !== 'node') {
    if (hidden > 0)
      content.push(
        h(
          'g',
          {
            class: 'ls-node__more',
            role: 'group',
            'aria-label': `${String(hidden)} more ${hidden === 1 ? 'row' : 'rows'}`,
          },
          t(
            'text',
            {
              class: 'ls-node__hidden',
              x: px(ctx, box.width) - HIDDEN_END,
              y: nameY,
              'text-anchor': 'end',
              'aria-hidden': 'true',
            },
            hiddenText,
          ),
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
      // A11Y-12: a focusable group named by its actor, icon, zone and state. A name cut by the
      // safety net keeps its full text in the accessible name.
      role: 'group',
      tabindex: '0',
      'aria-label': nodeName(ctx, node, chip),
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
