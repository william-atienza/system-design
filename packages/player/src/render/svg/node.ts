// A node (NEP-1 to NEP-6) and a store node (NEP-10 to NEP-12): plate, box, icon tile,
// name, hanging chip, and the table or T-account. The box is a frame (scene px); its content is drawn at device size
// from the box's top-left corner (ID-6, ID-8).
import { words } from '../../scene/vocabulary.ts';
import type { Chip, NodeSpec } from '../../scene/types.ts';
import {
  DOUBLE_OUTLINE_GAP,
  ICON_TILE_SIZE,
  ICON_TILE_SIZE_STORE,
  NAME_GAP,
  NODE_HEIGHT,
  NODE_PLATE_OFFSET,
  TILE_ICON_SIZE,
  TILE_X,
} from './constants.ts';
import { classes, compact, litClass, px, spriteAt, type DrawContext } from './context.ts';
import { drawChip } from './chip.ts';
import { nodeBox, type Box } from './edge-router.ts';
import { dataWidth, useIcon, useLogo } from './glyphs.ts';
import { storeTable, tAccount } from './store-table.ts';
import { STORE_ROWS_MAX } from '../../scene/spec.ts';
import { reuse } from './reuse.ts';
import { codePoints, cut, h, t, type VNode } from './vtree.ts';

/** A node's chip, placed from the node's size at the scene scale (NEP-7a). */
export function nodeChip(
  ctx: DrawContext,
  node: NodeSpec,
  chip: Chip,
  id: string,
  hidden?: boolean,
): VNode {
  return drawChip(ctx, chip, px(ctx, nodeBox(node).width), px(ctx, NODE_HEIGHT), id, hidden);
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
/** CLD-29: line 2 with a nearest service, "Your code + " and 15 characters at most. */
const JOB_MAX = 27;
/** CLD-29: the icon of the nearest service. */
const NEAREST_SIZE = 16;

/** A cut name's accessible name holds at most this many code points (AppSec #86). */
export const NAME_LABEL_MAX = 256;

/**
 * Advance of one node-name character in px: plain, near the mean of the font, and conservative with WCAG 1.4.12 text spacing
 * (letter spacing 0.12 em, word spacing 0.16 em), for the 14 px role and the 12 px compact role.
 */
const NAME_CHAR = { plain: 7, spaced: 9.2 } as const;
const NAME_CHAR_COMPACT = { plain: 6, spaced: 7.9 } as const;

/**
 * The node name, fitted to its room. A name that text spacing could push past the room gets a
 * `textLength` (with `lengthAdjust="spacing"`, so the glyphs keep their shape) of its plain
 * advance, capped at the room: user spacing then cannot move it off the node (WCAG 1.4.12).
 */
function nameText(
  name: string,
  x: number,
  y: number,
  room: number,
  small: boolean,
  max = NAME_MAX,
): VNode {
  const shown = cut(name, max);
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
  // CLD-11: a job takes its place.
  const icon = node.job ?? words(node.icon);
  const parts = [
    cut(node.name, NAME_LABEL_MAX),
    ...(icon.toLowerCase() === node.name.toLowerCase() ? [] : [icon]),
    zoneText,
    ...(chip ? [`state: ${words(chip.word)}`] : []),
  ];
  return parts.join(', ');
}

/** What a node holds but its chip, and the whole of a node, as they were last drawn. */
const contents = reuse<readonly VNode[]>();
const nodes = reuse<VNode>();

export function drawNode(
  ctx: DrawContext,
  node: NodeSpec,
  extraChips?: readonly (VNode | null)[],
): VNode {
  const box = nodeBox(node);
  const id = `node:${node.id}`;
  const chip = ctx.state.nodes.get(node.id)?.chip ?? null;
  const lit = litClass(ctx, id);
  // The table or the T-account, by the rows and legs themselves: every frame has its own lists.
  const inside = contents(
    node,
    [
      ctx.scale,
      ctx.prefix,
      ctx.keys,
      lit === 'ls-dim',
      ctx.state.trimmed.get(node.id),
      ...(ctx.state.rows.get(node.id) ?? []),
      ...(ctx.state.journal.get(node.id) ?? []),
      null,
      ...(ctx.twinRows?.get(node.id) ?? []),
    ],
    () => nodeContent(ctx, node),
  );
  // The old chips of a crossfade are of one step alone.
  if (extraChips) return wholeNode(ctx, node, box, id, chip, lit, inside, extraChips);
  return nodes(node, [inside, chip, lit, ctx.spec.zones], () =>
    wholeNode(ctx, node, box, id, chip, lit, inside),
  );
}

/** The icon tile, the name, and the table or the T-account with its rule. */
function nodeContent(ctx: DrawContext, node: NodeSpec): VNode[] {
  const box = nodeBox(node);
  const small = compact(ctx);
  // The name row: the whole of a node, the part above the table of a store (NEP-2, NEP-10).
  const row = px(ctx, NODE_HEIGHT);
  const tile = node.kind === 'node' ? ICON_TILE_SIZE : ICON_TILE_SIZE_STORE;
  const nameX = TILE_X + tile + NAME_GAP;
  // The baseline that centres the 14 px role, or the 12 px one, in the row. With a job, the two
  // lines are centred as one (CLD-7).
  const nameY = row / 2 + (node.job ? (small ? -1 : -4) : small ? 4 : 5);
  const hidden = node.kind === 'node' ? 0 : hiddenRows(ctx, node);
  const hiddenText = hidden > 0 ? `+${String(hidden)}` : '';
  // The name ends 8 px inside the box, or 4 px before the hidden-row count (NEP-12).
  const nameEnd = px(ctx, box.width) - (hidden > 0 ? HIDDEN_END + dataWidth(hiddenText) + 4 : 8);
  const content: VNode[] = [
    h('rect', {
      class: classes('ls-node__tile', node.logo && 'ls-node__tile--logo'),
      x: TILE_X,
      y: (row - tile) / 2,
      width: tile,
      height: tile,
    }),
    node.logo
      ? useLogo(ctx, node.logo, TILE_X, (row - tile) / 2, tile)
      : useIcon(
          ctx,
          node.icon,
          TILE_X + (tile - TILE_ICON_SIZE) / 2,
          (row - TILE_ICON_SIZE) / 2,
          TILE_ICON_SIZE,
        ),
    nameText(node.name, nameX, nameY, nameEnd - nameX, small),
  ];
  // CLD-10: the job is the second name text; player.css finds it by its place.
  if (node.job) {
    // CLD-29: the icon of the nearest service ends line 2, on white. It comes after the text, because
    // player.css finds the job by its place.
    const size = node.nearest ? NEAREST_SIZE : 0;
    const x = px(ctx, box.width) - 8 - size;
    const end = node.nearest ? x - 4 : nameEnd;
    content.push(nameText(node.job, nameX, row / 2 + 13, end - nameX, true, JOB_MAX));
    if (node.nearest) {
      const y = row / 2 + 1;
      content.push(
        h('rect', { class: 'ls-node__tile ls-node__tile--logo', x, y, width: size, height: size }),
        useLogo(ctx, node.nearest, x, y, size),
      );
    }
  }
  if (node.kind !== 'node') {
    // NEP-10: a rule in ink between the name row and the table.
    content.push(
      h('line', { class: 'ls-node__rule', x1: 0, y1: row, x2: px(ctx, box.width), y2: row }),
    );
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
  return content;
}

function wholeNode(
  ctx: DrawContext,
  node: NodeSpec,
  box: Box,
  id: string,
  chip: Chip | null,
  lit: string | null,
  inside: readonly VNode[],
  extraChips?: readonly (VNode | null)[],
): VNode {
  const role = roleOf(chip);
  /** The node changes in this step. Its name says the state of each moment, so its chips do not. */
  const turns = !!extraChips;
  // PAL-15: a double outline is a second 1 px line inside the first, 2 px apart (device px).
  const gap = DOUBLE_OUTLINE_GAP * ctx.sprite;
  return h(
    'g',
    {
      class: classes('ls-node', `ls-node--${node.kind}`, `ls-role--${role}`, lit),
      'data-id': id,
      transform: `translate(${String(box.x)} ${String(box.y)})`,
      // A11Y-12: a focusable group named by its actor, icon, zone and state. A name cut by the
      // safety net keeps its full text in the accessible name.
      role: 'group',
      tabindex: '0',
      'aria-label': nodeName(ctx, node, chip),
    },
    // ID-24, ID-6: the plate is the box's shape, a fixed px lower at every scene scale.
    h('rect', {
      class: 'ls-node__plate',
      y: NODE_PLATE_OFFSET * ctx.sprite,
      width: box.width,
      height: box.height,
    }),
    h('rect', { class: 'ls-node__box', width: box.width, height: box.height }),
    // The style sheet hides it in each other state. A node that changes in the step can need it then.
    role === 'compensating' || turns
      ? h('rect', {
          class: 'ls-node__inner',
          x: gap,
          y: gap,
          width: box.width - 2 * gap,
          height: box.height - 2 * gap,
        })
      : null,
    h(
      'g',
      { class: 'ls-node__content', transform: spriteAt(ctx, 0, 0) },
      ...inside,
      // The chip hangs over the outline and is drawn last.
      chip && nodeChip(ctx, node, chip, chipId(node.id), turns),
      ...(extraChips ?? []),
    ),
  );
}
