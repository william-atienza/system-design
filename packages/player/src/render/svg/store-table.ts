// The store node's mini table (NEP-10 to NEP-15, K-7, K-8) and the ledger's T-account (MON-7,
// MON-8, MON-15, MON-16, K-9). At most four body rows: the most recent, with a `+n` count of
// the hidden ones.
import { formatAmount } from '../../money.ts';
import { STORE_ROWS_MAX } from '../../scene/spec.ts';
import type { CellValue, EntryLine, RowState } from '../../scene/types.ts';
import {
  DATA_CHAR_WIDTH,
  GLYPH_SIZE,
  KEY_HASH_LENGTH,
  NODE_HEIGHT,
  STORE_COLUMNS_MAX,
  STORE_GUTTER_WIDTH,
  STORE_ROW_HEIGHT,
  STORE_WIDTH,
} from './constants.ts';
import { classes, px, type DrawContext } from './context.ts';
import {
  dataText,
  dataWidth,
  keyHash,
  keyTag,
  keyTagWidth,
  useGlyph,
  type GlyphName,
} from './glyphs.ts';
import { codePoints, cut, h, t, type VNode } from './vtree.ts';

/**
 * Table geometry in px inside the node's content group (ID-8). Row heights and the table width
 * are frame lengths, so they follow the scene scale; text, glyphs and the gutter are sprites.
 */
interface Layout {
  readonly width: number;
  readonly headerY: number;
  readonly row: number;
}

/** The widest key tag: `k:` and KEY_HASH_LENGTH characters, plus a 4 px gap to the next cell. */
const KEY_COLUMN_MIN = keyTagWidth(`k:${'0'.repeat(KEY_HASH_LENGTH)}`) + 4;

function layout(ctx: DrawContext): Layout {
  return {
    width: px(ctx, STORE_WIDTH),
    headerY: px(ctx, NODE_HEIGHT),
    row: px(ctx, STORE_ROW_HEIGHT),
  };
}

/** A store table's columns: the fields shown, and each column's left edge and width (0 is the key). */
export interface TableColumns {
  readonly fields: readonly string[];
  readonly x: readonly number[];
  readonly width: readonly number[];
}

/**
 * Column widths of a store table. An amount is never cut (TYP-10, MON-12, ruling on #86): a
 * column that holds an amount in any shown row gets the width of its widest amount first. The key
 * column is at least a key tag wide (MON-4); the other columns share what is left, and are cut.
 */
export function tableColumns(ctx: DrawContext, rows: readonly RowState[]): TableColumns {
  const fields = storeColumns(rows);
  const inner = layout(ctx).width - STORE_GUTTER_WIDTH;
  const { rows: shown } = visibleRows(rows);
  const key = Math.max(inner / STORE_COLUMNS_MAX, KEY_COLUMN_MIN);
  const even = (inner - key) / (STORE_COLUMNS_MAX - 1);
  const slots = Array.from({ length: STORE_COLUMNS_MAX - 1 }, (_, c) => {
    const f = fields[c];
    let need = 0;
    for (const r of shown) {
      const v = r.fields.find(([g]) => g === f)?.[1];
      if (f !== undefined && v?.type === 'money')
        need = Math.max(need, dataWidth(isHold(f) ? holdText(v) : cellText(v)) + 8);
    }
    return need;
  });
  const amounts = slots.reduce((a, n) => a + (n > 0 ? Math.max(n, even) : 0), 0);
  const others = slots.filter((n) => n === 0).length;
  const rest = others > 0 ? Math.max(0, (inner - key - amounts) / others) : 0;
  const width = [key, ...slots.map((n) => (n > 0 ? Math.max(n, even) : rest))];
  const x: number[] = [];
  let at = STORE_GUTTER_WIDTH;
  for (const w of width) {
    x.push(at);
    at += w;
  }
  return { fields, x, width };
}

/**
 * Width of one character of a table header (Sans 12 at 600, caps tracking), rounded up; the
 * header's `textLength` holds it to this, whatever the font.
 */
const HEAD_CHAR_WIDTH = 8;

/** The top of body row `i` (0 is the first row under the header). */
function rowTop(l: Layout, i: number): number {
  return l.headerY + l.row * (i + 1);
}

/** The baseline of 12 px text centred in a row that starts at `top`. */
function baseline(l: Layout, top: number): number {
  return top + l.row / 2 + 4;
}

/** NEP-13: a cell that does not fit is shortened with an ellipsis; the transcript has it whole. */
function fit(text: string, width: number, char = DATA_CHAR_WIDTH): string {
  const n = Math.floor((width - 8) / char);
  // A column too narrow for one character and an ellipsis shows nothing rather than overflow.
  if (n < 2 && codePoints(text).length > Math.max(n, 0)) return '';
  return cut(text, n);
}

/** A table cell: fitted to its column, with its advance fixed by textLength (WCAG 1.4.12). */
function cell(
  attrs: Readonly<Record<string, string | number | undefined>>,
  text: string,
  width: number,
): VNode {
  return dataText(attrs, fit(text, width));
}

/** A row's accessible name holds at most this many code points (AppSec #86). */
export const ROW_LABEL_MAX = 160;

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
  // One pass over every field: first-seen order and the fields that hold money somewhere.
  const order = new Set<string>();
  const money = new Set<string>();
  for (const r of rows)
    for (const [f, v] of r.fields) {
      order.add(f);
      if (v.type === 'money') money.add(f);
    }
  const picks = new Set<string>();
  if (order.has('status')) picks.add('status');
  for (const f of order)
    if (money.has(f)) {
      picks.add(f);
      break;
    }
  for (const f of order) {
    if (picks.size >= STORE_COLUMNS_MAX - 1) break;
    picks.add(f);
  }
  return [...picks];
}

/** A header fitted to its column, its advance fixed by textLength (ID-8, WCAG 1.4.12). */
function headText(x: number, y: number, label: string, width: number): VNode {
  const shown = fit(label, width, HEAD_CHAR_WIDTH);
  return t(
    'text',
    {
      class: 'ls-table__head',
      x,
      y,
      textLength: codePoints(shown).length * HEAD_CHAR_WIDTH,
      lengthAdjust: 'spacingAndGlyphs',
    },
    shown,
  );
}

function header(l: Layout, cols: TableColumns, labels: readonly string[]): VNode[] {
  return labels.map((label, i) =>
    headText((cols.x[i] ?? 0) + 4, baseline(l, l.headerY), label, cols.width[i] ?? 0),
  );
}

function gutter(ctx: DrawContext, l: Layout, glyph: GlyphName | null, y: number): VNode | null {
  return glyph
    ? useGlyph(ctx, glyph, 2, y + (l.row - GLYPH_SIZE) / 2, GLYPH_SIZE, 'ls-table__glyph')
    : null;
}

/** MON-12: a money field named hold or held, or ending in -hold, is a hold marker. */
function isHold(field: string): boolean {
  return /(^|-)(hold|held)$/.test(field);
}

export function rowId(node: string, row: { table: string; key: string }): string {
  return `row:${node}/${row.table}/${row.key}`;
}

/**
 * One store row at body index `i`. `twin` prefixes the id of a crossfade twin (`old:`): a prefix,
 * not a suffix, because a key is free text and `k/old` is a valid key, while no primary id starts
 * with `old:`.
 */
export function storeRow(
  ctx: DrawContext,
  node: string,
  row: RowState,
  cols: TableColumns,
  i: number,
  twin = '',
): VNode {
  const l = layout(ctx);
  const y = rowTop(l, i);
  const dim = ctx.state.lit.size > 0 && !ctx.state.lit.has(`node:${node}`);
  const keyIsTag = ctx.keys.has(row.key);
  const cells: VNode[] = [];
  if (keyIsTag) cells.push(keyTag(ctx, row.key, STORE_GUTTER_WIDTH, y + l.row / 2, dim).node);
  else
    cells.push(
      cell(
        { class: 'ls-table__cell', x: STORE_GUTTER_WIDTH + 4, y: baseline(l, y) },
        row.key,
        cols.width[0] ?? 0,
      ),
    );
  cols.fields.forEach((f, c) => {
    const value = row.fields.find(([g]) => g === f)?.[1];
    if (!value) return;
    const x = cols.x[c + 1] ?? 0;
    const hold = value.type === 'money' && isHold(f);
    const text = hold ? holdText(value) : cellText(value);
    cells.push(
      cell(
        {
          class: classes(
            'ls-table__cell',
            value.type === 'money' && 'ls-amount',
            hold && 'ls-hold',
          ),
          x: x + 4,
          y: baseline(l, y),
        },
        text,
        cols.width[c + 1] ?? 0,
      ),
    );
  });
  const full = cut(
    [row.key, ...row.fields.map(([f, v]) => `${f} ${cellText(v)}`)].join(', '),
    ROW_LABEL_MAX,
  );
  return h(
    'g',
    {
      class: `ls-row${row.struck ? ' ls-row--struck' : ''}`,
      'data-id': `${twin}${rowId(node, row)}`,
      role: 'group',
      'aria-label': full,
    },
    h('line', { class: 'ls-table__rule', x1: 0, y1: y, x2: l.width, y2: y }),
    gutter(ctx, l, row.glyph, y),
    ...cells,
    row.struck
      ? h('line', {
          class: 'ls-row__strike',
          x1: STORE_GUTTER_WIDTH,
          y1: y + l.row / 2,
          x2: l.width - 8,
          y2: y + l.row / 2,
        })
      : null,
  );
}

function holdText(value: CellValue): string {
  return value.type === 'money' ? `[${formatAmount(value.money)}]` : cellText(value);
}

/** The visible rows of a store: the most recent four (NEP-12). */
export function visibleRows<T>(rows: readonly T[]): { rows: readonly T[]; hidden: number } {
  const hidden = Math.max(0, rows.length - STORE_ROWS_MAX);
  return { rows: rows.slice(hidden), hidden };
}

export function storeTable(ctx: DrawContext, node: string, rows: readonly RowState[]): VNode[] {
  const cols = tableColumns(ctx, rows);
  const { rows: shown } = visibleRows(rows);
  return [
    ...header(layout(ctx), cols, [
      'KEY',
      ...cols.fields.map((c) => c.replace(/-/g, ' ').toUpperCase()),
    ]),
    ...shown.map((r, i) => storeRow(ctx, node, r, cols, i)),
  ];
}

/** MON-7 columns at scale 1: account 128 px, then Dr and Cr. A side never drops below 80 px. */
const ACCOUNT_WIDTH = 128;
const SIDE_WIDTH_MIN = 80;

type TLayout = { side: number; dr: number; cr: number; account: number };

/**
 * The T-account's columns. A side is at least as wide as its widest amount, which is never cut
 * (TYP-10, ruling on #86); the account column gives way first and is cut.
 */
function tLayout(l: Layout, legs: readonly EntryLine[]): TLayout {
  const inner = l.width - STORE_GUTTER_WIDTH;
  const widest = legs.reduce((w, leg) => Math.max(w, dataWidth(formatAmount(leg.amount)) + 8), 0);
  // Two sides wider than the table cannot both fit: then each takes half, and only an amount
  // wider than that is cut (a stress case, such as large-values, that no lesson reaches).
  const side = Math.min(
    inner / 2,
    Math.max(
      SIDE_WIDTH_MIN,
      widest,
      (inner - (ACCOUNT_WIDTH * inner) / (STORE_WIDTH - STORE_GUTTER_WIDTH)) / 2,
    ),
  );
  const account = inner - 2 * side;
  const dr = STORE_GUTTER_WIDTH + account;
  return { side, dr, cr: dr + side, account };
}

export function legId(node: string, line: EntryLine): string {
  return `leg:${node}/${String(line.seq)}`;
}

/**
 * One T-account row: account, then the amount in its side's column (MON-8). A rule in
 * `--ls-color-rule` separates one journal entry from the next (K-9); rows of one entry have none.
 */
export function ledgerRow(
  ctx: DrawContext,
  node: string,
  line: EntryLine,
  i: number,
  newEntry: boolean,
  tl: TLayout,
): VNode {
  const l = layout(ctx);
  const y = rowTop(l, i);
  const glyph: GlyphName | null = line.reversal ? 'back' : line.fresh ? 'tick' : null;
  const x = line.side === 'Dr' ? tl.dr : tl.cr;
  return h(
    'g',
    {
      class: 'ls-row ls-row--leg',
      'data-id': legId(node, line),
      role: 'group',
      'aria-label': `${line.side === 'Dr' ? 'debit' : 'credit'} ${formatAmount(line.amount)} to ${line.account}, entry ${line.entry}`,
    },
    newEntry
      ? h('line', {
          class: 'ls-table__rule ls-table__rule--entry',
          x1: 0,
          y1: y,
          x2: l.width,
          y2: y,
        })
      : null,
    gutter(ctx, l, glyph, y),
    cell(
      { class: 'ls-table__cell', x: STORE_GUTTER_WIDTH + 4, y: baseline(l, y) },
      line.account.replace(/-/g, ' '),
      tl.account,
    ),
    cell(
      {
        class: 'ls-table__cell ls-amount',
        x: x + tl.side - 4,
        y: baseline(l, y),
        'text-anchor': 'end',
      },
      formatAmount(line.amount),
      tl.side,
    ),
  );
}

/**
 * MON-7: columns account, Dr and Cr. A 1 px rule in `--ls-color-ink` separates Dr from Cr, and
 * one under the header completes the T.
 */
export function tAccount(
  ctx: DrawContext,
  node: string,
  legs: readonly EntryLine[],
  rowsHigh: number,
): VNode[] {
  const l = layout(ctx);
  const { rows: shown } = visibleRows(legs);
  const tl = tLayout(l, shown);
  const top = rowTop(l, 0);
  const bottom = rowTop(l, rowsHigh);
  const head = baseline(l, l.headerY);
  return [
    headText(STORE_GUTTER_WIDTH + 4, head, 'ACCOUNT', tl.account),
    dataText(
      {
        class: 'ls-table__head ls-table__head--side',
        x: tl.dr + tl.side - 4,
        y: head,
        'text-anchor': 'end',
      },
      'Dr',
    ),
    dataText(
      {
        class: 'ls-table__head ls-table__head--side',
        x: tl.cr + tl.side - 4,
        y: head,
        'text-anchor': 'end',
      },
      'Cr',
    ),
    h('line', { class: 'ls-taccount__rule', x1: 0, y1: top, x2: l.width, y2: top }),
    h('line', { class: 'ls-taccount__rule', x1: tl.cr, y1: l.headerY + 4, x2: tl.cr, y2: bottom }),
    ...shown.map((leg, i) =>
      ledgerRow(ctx, node, leg, i, i > 0 && shown[i - 1]?.entry !== leg.entry, tl),
    ),
  ];
}

export { keyHash };
