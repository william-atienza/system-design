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
  charsIn,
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

/** Rounding slack when a key tag is fitted to its column, in px: far below a visible pixel. */
export const KEY_FIT_SLACK = 1e-6;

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
  /** Amount fields left out whole because the amounts alone do not fit (`+n` in the header). */
  readonly dropped: readonly string[];
}

/** The width an amount column needs: its widest amount (a hold in brackets) and an 8 px pad. */
function amountNeed(field: string | undefined, rows: readonly RowState[]): number {
  let need = 0;
  if (field === undefined) return need;
  for (const r of rows) {
    const v = r.fields.find(([g]) => g === field)?.[1];
    if (v?.type === 'money')
      need = Math.max(need, dataWidth(isHold(field) ? holdText(v) : cellText(v)) + 8);
  }
  return need;
}

/**
 * Column widths of a store table; they never add up to more than the table (ID-8). An amount is
 * never cut (TYP-10, MON-12, ruling on #86), so the widths are given out in this order:
 *
 * 1. Each amount column gets its widest amount. If the amounts alone do not fit, the last amount
 *    column is left out whole, and the header shows `+n`; the row's accessible name and the
 *    transcript keep every field.
 * 2. Each other column gets up to its even share.
 * 3. The key column gets what is left, up to its share and with no floor: a key tag that no longer
 *    fits falls back to plain key text, cut, or to nothing.
 * 4. Anything still left widens the amount columns to their even share, then the key column.
 *
 * `twins` are old rows a stage crossfades out: their amounts are measured too (QA #86).
 */
export function tableColumns(
  ctx: DrawContext,
  rows: readonly RowState[],
  twins: readonly RowState[] = [],
): TableColumns {
  const inner = layout(ctx).width - STORE_GUTTER_WIDTH;
  // A stage sizes the columns over the old rows its crossfade twins show, too.
  const shown = [...visibleRows(rows).rows, ...twins];
  const slots = STORE_COLUMNS_MAX - 1;
  const keyShare = Math.max(inner / STORE_COLUMNS_MAX, KEY_COLUMN_MIN);
  const even = (inner - keyShare) / slots;
  let fields = storeColumns(rows);
  const dropped: string[] = [];
  let need = fields.map((f) => amountNeed(f, shown));
  while (need.reduce((a, n) => a + n, 0) > inner) {
    const last = need.findLastIndex((n) => n > 0);
    dropped.unshift(fields[last] ?? '');
    fields = fields.filter((_, i) => i !== last);
    need = need.filter((_, i) => i !== last);
  }
  // A slot with no field, or with a field that holds no amount, is an "other" column.
  const amount = Array.from({ length: slots }, (_, c) => need[c] ?? 0);
  let left = inner - amount.reduce((a, n) => a + n, 0);
  const others = amount.filter((n) => n === 0).length;
  const other = others > 0 ? Math.min(even, left / others) : 0;
  left -= other * others;
  let key = Math.min(keyShare, left);
  left -= key;
  const width = amount.map((n) => {
    if (n === 0) return other;
    const extra = Math.min(Math.max(0, even - n), left);
    left -= extra;
    return n + extra;
  });
  key += left;
  const all = [key, ...width];
  const x: number[] = [];
  let at = STORE_GUTTER_WIDTH;
  for (const w of all) {
    x.push(at);
    at += w;
  }
  return { fields, x, width: all, dropped };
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
  const n = charsIn(width - 8, char);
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
  const more = cols.dropped.length > 0 ? `+${String(cols.dropped.length)}` : '';
  // The `+n` marker sits at the right end of the header; every header keeps 4 px clear of it.
  const marker = more ? codePoints(more).length * HEAD_CHAR_WIDTH + 4 : 0;
  const heads = labels.map((label, i) => {
    const x = cols.x[i] ?? 0;
    const room = more ? Math.min(cols.width[i] ?? 0, l.width - x - marker) : (cols.width[i] ?? 0);
    return headText(x + 4, baseline(l, l.headerY), label, room);
  });
  if (more) {
    const n = cols.dropped.length;
    heads.push(
      h(
        'g',
        {
          class: 'ls-table__more',
          role: 'group',
          'aria-label': `${String(n)} more ${n === 1 ? 'column' : 'columns'}`,
        },
        t(
          'text',
          {
            class: 'ls-table__head',
            x: l.width - 4,
            y: baseline(l, l.headerY),
            'text-anchor': 'end',
            textLength: codePoints(more).length * HEAD_CHAR_WIDTH,
            lengthAdjust: 'spacingAndGlyphs',
            'aria-hidden': 'true',
          },
          more,
        ),
      ),
    );
  }
  return heads;
}

function gutter(
  ctx: DrawContext,
  l: Layout,
  glyph: GlyphName | null,
  y: number,
  cls = 'ls-table__glyph',
): VNode | null {
  return glyph ? useGlyph(ctx, glyph, 2, y + (l.row - GLYPH_SIZE) / 2, GLYPH_SIZE, cls) : null;
}

/** K-25: a row whose `status` is the word `unknown`. The word is exact, as everywhere (K-10). */
export function isUnknownRow(row: RowState): boolean {
  const v = row.fields.find(([f]) => f === 'status')?.[1];
  return v?.type === 'text' && v.text === 'unknown';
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
  // A key tag that no longer fits its column falls back to plain key text, cut (ruling on #86).
  // The column widths are sums of fractions, so a column sized to the tag can come out a hair
  // short of it (91.19999… for 91.2 below scale 0.84, #157 item 1): compare within KEY_FIT_SLACK.
  const keyIsTag =
    ctx.keys.has(row.key) &&
    (cols.width[0] ?? 0) + KEY_FIT_SLACK >= keyTagWidth(keyHash(row.key)) + 4;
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
  // A dropped amount is always in the accessible name (ruling on #86): it is kept outside the
  // ROW_LABEL_MAX cap, after the rest. At most two fields can be dropped.
  const named = (fs: readonly (readonly [string, CellValue])[]) =>
    fs.map(([f, v]) => `${f} ${cellText(v)}`);
  const kept = row.fields.filter(([f]) => !cols.dropped.includes(f));
  const out = row.fields.filter(([f]) => cols.dropped.includes(f));
  const full = [cut([row.key, ...named(kept)].join(', '), ROW_LABEL_MAX), ...named(out)].join(', ');
  return h(
    'g',
    {
      class: `ls-row${row.struck ? ' ls-row--struck' : ''}`,
      'data-id': `${twin}${rowId(node, row)}`,
      role: 'group',
      'aria-label': full,
    },
    h('line', { class: 'ls-table__rule', x1: 0, y1: y, x2: l.width, y2: y }),
    // NEP-15, K-25: while the status is `unknown`, the question mark in Muted replaces the tick
    // and stays on later steps; no dashed outline is drawn on a row.
    isUnknownRow(row)
      ? gutter(ctx, l, 'unknown', y, 'ls-table__glyph ls-table__glyph--unknown')
      : gutter(ctx, l, row.glyph, y),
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
  const cols = tableColumns(ctx, rows, ctx.twinRows?.get(node));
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
/** The journal form's AMOUNT header: six characters at HEAD_CHAR_WIDTH and an 8 px pad. */
const AMOUNT_HEAD_WIDTH = 6 * HEAD_CHAR_WIDTH + 8;

/**
 * The T-account's columns (MON-7). In the classic T, a side is at least as wide as its widest
 * amount, which is never cut (TYP-10, ruling on #86), and the account column gives way first.
 * When the widest amount needs more than half the table, the two sides cannot both hold it: the
 * table switches to journal form, one line per leg with a narrow Dr or Cr label and one amount
 * column across the rest of the table. At 0.72 that classic limit is 15 code points an amount; the
 * journal form holds JOURNAL_CAPACITY code points (28 at 0.72, 42 at 1), and the NEP-4-style lint
 * for amount length belongs to P0-19.
 */
type TLayout =
  | { readonly journal: false; side: number; dr: number; cr: number; account: number }
  | { readonly journal: true; label: number; column: number };

/** The journal form's side label column: `Dr` or `Cr` and an 8 px pad. */
const SIDE_LABEL_WIDTH = dataWidth('Dr') + 8;

/** The longest amount, in code points, the journal form holds whole at this table width. */
export function journalCapacity(tableWidth: number): number {
  return charsIn(tableWidth - STORE_GUTTER_WIDTH - SIDE_LABEL_WIDTH - 8);
}

function tLayout(l: Layout, legs: readonly EntryLine[]): TLayout {
  const inner = l.width - STORE_GUTTER_WIDTH;
  const widest = legs.reduce((w, leg) => Math.max(w, dataWidth(formatAmount(leg.amount)) + 8), 0);
  if (widest > inner / 2)
    return { journal: true, label: SIDE_LABEL_WIDTH, column: inner - SIDE_LABEL_WIDTH };
  const side = Math.max(
    SIDE_WIDTH_MIN,
    widest,
    (inner - (ACCOUNT_WIDTH * inner) / (STORE_WIDTH - STORE_GUTTER_WIDTH)) / 2,
  );
  const account = inner - 2 * side;
  const dr = STORE_GUTTER_WIDTH + account;
  return { journal: false, side, dr, cr: dr + side, account };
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
    ...legCells(l, line, y, tl),
  );
}

/** A leg's cells: account and amount in its side's column, or in journal form side, account, amount. */
function legCells(l: Layout, line: EntryLine, y: number, tl: TLayout): VNode[] {
  const amount = formatAmount(line.amount);
  const account = line.account.replace(/-/g, ' ');
  if (tl.journal) {
    const right = STORE_GUTTER_WIDTH + tl.label + tl.column;
    return [
      dataText(
        { class: 'ls-table__cell ls-table__side', x: STORE_GUTTER_WIDTH + 4, y: baseline(l, y) },
        line.side,
      ),
      cell(
        { class: 'ls-table__cell', x: STORE_GUTTER_WIDTH + tl.label + 4, y: baseline(l, y) },
        account,
        tl.column - dataWidth(amount) - 8,
      ),
      cell(
        {
          class: 'ls-table__cell ls-amount',
          x: right - 4,
          y: baseline(l, y),
          'text-anchor': 'end',
        },
        amount,
        tl.column,
      ),
    ];
  }
  const x = line.side === 'Dr' ? tl.dr : tl.cr;
  return [
    cell(
      { class: 'ls-table__cell', x: STORE_GUTTER_WIDTH + 4, y: baseline(l, y) },
      account,
      tl.account,
    ),
    cell(
      {
        class: 'ls-table__cell ls-amount',
        x: x + tl.side - 4,
        y: baseline(l, y),
        'text-anchor': 'end',
      },
      amount,
      tl.side,
    ),
  ];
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
  const rows = shown.map((leg, i) =>
    ledgerRow(ctx, node, leg, i, i > 0 && shown[i - 1]?.entry !== leg.entry, tl),
  );
  const underline = h('line', {
    class: 'ls-taccount__rule',
    x1: 0,
    y1: top,
    x2: l.width,
    y2: top,
  });
  if (tl.journal) {
    const widest = Math.max(0, ...shown.map((leg) => dataWidth(formatAmount(leg.amount)) + 8));
    return [
      headText(
        STORE_GUTTER_WIDTH + tl.label + 4,
        head,
        'ACCOUNT',
        tl.column - Math.max(widest, AMOUNT_HEAD_WIDTH),
      ),
      t(
        'text',
        {
          class: 'ls-table__head',
          x: STORE_GUTTER_WIDTH + tl.label + tl.column - 4,
          y: head,
          'text-anchor': 'end',
          textLength: AMOUNT_HEAD_WIDTH - 8,
          lengthAdjust: 'spacingAndGlyphs',
        },
        'AMOUNT',
      ),
      underline,
      ...rows,
    ];
  }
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
    underline,
    h('line', { class: 'ls-taccount__rule', x1: tl.cr, y1: l.headerY + 4, x2: tl.cr, y2: bottom }),
    ...rows,
  ];
}

export { keyHash };
