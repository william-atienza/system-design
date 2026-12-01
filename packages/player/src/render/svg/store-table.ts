// The store node's mini table (NEP-10 to NEP-15, K-7, K-8) and the ledger's T-account (MON-7,
// MON-8, MON-15, MON-16, K-9). At most four body rows: the most recent, with a `+n` count of
// the hidden ones.
import { formatAmount } from '../../money.ts';
import { STORE_ROWS_MAX } from '../../scene/spec.ts';
import type { CellValue, EntryLine, RowState } from '../../scene/types.ts';
import {
  DATA_CHAR_WIDTH,
  GLYPH_SIZE,
  NODE_HEIGHT,
  STORE_COLUMNS_MAX,
  STORE_GUTTER_WIDTH,
  STORE_ROW_HEIGHT,
  STORE_WIDTH,
} from './constants.ts';
import type { DrawContext } from './context.ts';
import { keyHash, keyTag, useGlyph, type GlyphName } from './glyphs.ts';
import { h, t, type VNode } from './vtree.ts';

const COLUMN_WIDTH = (STORE_WIDTH - STORE_GUTTER_WIDTH) / STORE_COLUMNS_MAX;
const HEADER_Y = NODE_HEIGHT;

/** NEP-13: a cell that does not fit is shortened with an ellipsis; the transcript has it whole. */
function fit(text: string, width: number): string {
  const max = Math.floor((width - 8) / DATA_CHAR_WIDTH);
  return text.length <= max ? text : `${text.slice(0, Math.max(1, max - 1))}…`;
}

export function cellText(value: CellValue): string {
  switch (value.type) {
    case 'text':
      return value.text;
    case 'money':
      return formatAmount(value.money);
    case 'rate':
      return value.rate;
    case 'quantity':
      return `${value.qty} ${value.unit}`;
    case 'boolean':
      return value.value ? 'true' : 'false';
    case 'null':
      return '—';
  }
}

/** K-7: the key, then `status` if a row has it, then the first money field; gaps take the next field. */
export function storeColumns(rows: readonly RowState[]): string[] {
  const order: string[] = [];
  for (const r of rows) for (const [f] of r.fields) if (!order.includes(f)) order.push(f);
  const picks: string[] = [];
  if (order.includes('status')) picks.push('status');
  const money = order.find((f) =>
    rows.some((r) => r.fields.some(([g, v]) => g === f && v.type === 'money')),
  );
  if (money !== undefined && !picks.includes(money)) picks.push(money);
  for (const f of order) {
    if (picks.length >= STORE_COLUMNS_MAX - 1) break;
    if (!picks.includes(f)) picks.push(f);
  }
  return picks.slice(0, STORE_COLUMNS_MAX - 1);
}

function header(labels: readonly string[], widths: readonly number[]): VNode[] {
  let x = STORE_GUTTER_WIDTH;
  return labels.map((label, i) => {
    const node = t('text', { class: 'ls-table__head', x: x + 4, y: HEADER_Y + 16 }, label);
    x += widths[i] ?? COLUMN_WIDTH;
    return node;
  });
}

function gutter(ctx: DrawContext, glyph: GlyphName | null, y: number): VNode | null {
  return glyph
    ? useGlyph(
        ctx,
        glyph,
        2,
        y + (STORE_ROW_HEIGHT - GLYPH_SIZE) / 2,
        GLYPH_SIZE,
        'ls-table__glyph',
      )
    : null;
}

export function rowId(node: string, row: { table: string; key: string }): string {
  return `row:${node}/${row.table}/${row.key}`;
}

/** One store row at body index `i`; `suffix` names a crossfade twin. */
export function storeRow(
  ctx: DrawContext,
  node: string,
  row: RowState,
  columns: readonly string[],
  i: number,
  suffix = '',
): VNode {
  const y = HEADER_Y + STORE_ROW_HEIGHT * (i + 1);
  const dim = ctx.state.lit.size > 0 && !ctx.state.lit.has(`node:${node}`);
  const keyIsTag = ctx.keys.has(row.key);
  const cells: VNode[] = [];
  if (keyIsTag)
    cells.push(keyTag(ctx, row.key, STORE_GUTTER_WIDTH, y + STORE_ROW_HEIGHT / 2, dim).node);
  else
    cells.push(
      t(
        'text',
        { class: 'ls-table__cell', x: STORE_GUTTER_WIDTH + 4, y: y + 16 },
        fit(row.key, COLUMN_WIDTH),
      ),
    );
  columns.forEach((f, c) => {
    const value = row.fields.find(([g]) => g === f)?.[1];
    if (!value) return;
    const x = STORE_GUTTER_WIDTH + COLUMN_WIDTH * (c + 1);
    cells.push(
      t(
        'text',
        {
          class: `ls-table__cell${value.type === 'money' ? ' ls-amount' : ''}`,
          x: x + 4,
          y: y + 16,
        },
        fit(cellText(value), COLUMN_WIDTH),
      ),
    );
  });
  const full = [row.key, ...row.fields.map(([f, v]) => `${f} ${cellText(v)}`)].join(', ');
  return h(
    'g',
    {
      class: `ls-row${row.struck ? ' ls-row--struck' : ''}`,
      'data-id': `${rowId(node, row)}${suffix}`,
      'aria-label': full,
    },
    h('line', { class: 'ls-table__rule', x1: 0, y1: y, x2: STORE_WIDTH, y2: y }),
    gutter(ctx, row.glyph, y),
    ...cells,
    row.struck
      ? h('line', {
          class: 'ls-row__strike',
          x1: STORE_GUTTER_WIDTH,
          y1: y + 12,
          x2: STORE_WIDTH - 8,
          y2: y + 12,
        })
      : null,
  );
}

/** The visible rows of a store: the most recent four (NEP-12). */
export function visibleRows<T>(rows: readonly T[]): { rows: readonly T[]; hidden: number } {
  const hidden = Math.max(0, rows.length - STORE_ROWS_MAX);
  return { rows: rows.slice(hidden), hidden };
}

export function storeTable(ctx: DrawContext, node: string, rows: readonly RowState[]): VNode[] {
  const columns = storeColumns(rows);
  const { rows: shown } = visibleRows(rows);
  return [
    ...header(['KEY', ...columns.map((c) => c.replace(/-/g, ' ').toUpperCase())], []),
    ...shown.map((r, i) => storeRow(ctx, node, r, columns, i)),
  ];
}

const ACCOUNT_WIDTH = 128;
const SIDE_WIDTH = (STORE_WIDTH - STORE_GUTTER_WIDTH - ACCOUNT_WIDTH) / 2;
const DR_X = STORE_GUTTER_WIDTH + ACCOUNT_WIDTH;
const CR_X = DR_X + SIDE_WIDTH;

export function legId(node: string, line: EntryLine): string {
  return `leg:${node}/${String(line.seq)}`;
}

/** One T-account row: account, then the amount in its side's column (MON-8). */
export function ledgerRow(
  ctx: DrawContext,
  node: string,
  line: EntryLine,
  i: number,
  newEntry: boolean,
): VNode {
  const y = HEADER_Y + STORE_ROW_HEIGHT * (i + 1);
  const glyph: GlyphName | null = line.reversal ? 'back' : line.fresh ? 'tick' : null;
  const x = line.side === 'Dr' ? DR_X : CR_X;
  return h(
    'g',
    {
      class: 'ls-row ls-row--leg',
      'data-id': legId(node, line),
      'aria-label': `${line.side === 'Dr' ? 'debit' : 'credit'} ${formatAmount(line.amount)} to ${line.account}, entry ${line.entry}`,
    },
    h('line', {
      class: newEntry ? 'ls-table__rule ls-table__rule--entry' : 'ls-table__rule',
      x1: 0,
      y1: y,
      x2: STORE_WIDTH,
      y2: y,
    }),
    gutter(ctx, glyph, y),
    t(
      'text',
      { class: 'ls-table__cell', x: STORE_GUTTER_WIDTH + 4, y: y + 16 },
      fit(line.account.replace(/-/g, ' '), ACCOUNT_WIDTH),
    ),
    t(
      'text',
      { class: 'ls-table__cell ls-amount', x: x + SIDE_WIDTH - 4, y: y + 16, 'text-anchor': 'end' },
      fit(formatAmount(line.amount), SIDE_WIDTH),
    ),
  );
}

/** MON-7: columns account, Dr and Cr; a vertical rule between Dr and Cr and one under the header. */
export function tAccount(
  ctx: DrawContext,
  node: string,
  legs: readonly EntryLine[],
  rowsHigh: number,
): VNode[] {
  const { rows: shown } = visibleRows(legs);
  const bottom = HEADER_Y + STORE_ROW_HEIGHT * (rowsHigh + 1);
  return [
    t('text', { class: 'ls-table__head', x: STORE_GUTTER_WIDTH + 4, y: HEADER_Y + 16 }, 'ACCOUNT'),
    t(
      'text',
      {
        class: 'ls-table__head ls-table__head--side',
        x: DR_X + SIDE_WIDTH - 4,
        y: HEADER_Y + 16,
        'text-anchor': 'end',
      },
      'Dr',
    ),
    t(
      'text',
      {
        class: 'ls-table__head ls-table__head--side',
        x: CR_X + SIDE_WIDTH - 4,
        y: HEADER_Y + 16,
        'text-anchor': 'end',
      },
      'Cr',
    ),
    h('line', { class: 'ls-taccount__rule', x1: CR_X, y1: HEADER_Y + 4, x2: CR_X, y2: bottom }),
    ...shown.map((l, i) => ledgerRow(ctx, node, l, i, i > 0 && shown[i - 1]?.entry !== l.entry)),
  ];
}

export { keyHash };
