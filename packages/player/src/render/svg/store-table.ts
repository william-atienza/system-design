// The store node's mini table (NEP-10 to NEP-15, K-7, K-8) and the ledger's T-account (MON-7,
// MON-8, MON-15, MON-16, K-9). At most four body rows: the most recent, with a `+n` count of
// the hidden ones.
import { chipWord, isFailedValue, words } from '../../scene/vocabulary.ts';
import { formatAmount, formatWireAmount } from '../../money.ts';
import { STORE_ROWS_MAX } from '../../scene/spec.ts';
import type { CellValue, EntryLine, NodeSpec, RowState } from '../../scene/types.ts';
import {
  GLYPH_SIZE,
  KEY_HASH_LENGTH,
  NODE_HEIGHT,
  STORE_COLUMNS_MAX,
  STORE_GUTTER_WIDTH,
  STORE_ROW_HEIGHT,
  STORE_WIDTH,
  TAG_HEIGHT,
} from './constants.ts';
import { classes, px, type DrawContext } from './context.ts';
import { keyHash, keyTag, keyTagWidth } from '../../glyphs/key-tag.ts';
import { stamp, stampWidth } from '../../glyphs/stamps.ts';
import { charsIn, dataText, dataWidth, useGlyph, type GlyphName } from './glyphs.ts';
import {
  HEAD_CHAR_WIDTH,
  SIDE_LABEL_WIDTH,
  cell,
  headText,
  monHeads,
  monLayout,
  monLegCells,
  widestText,
  type TLayout,
} from './mon7.ts';
import { codePoints, cut, h, type VNode } from './vtree.ts';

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
  /** K-7: the last column of a named table: its header and its cells end at one edge. */
  readonly end: boolean;
}

/** The rows of one table in a store, and the line of its header (0 is the first line). */
export interface TableGroup {
  readonly line: number;
  readonly rows: readonly RowState[];
  readonly fields?: readonly string[] | undefined;
}

/**
 * K-7: the tables of a store. In a store whose columns the lesson names, the rows of each table
 * are together under a header of their own, in the order that the lesson gives. Any other store
 * is one table.
 */
export function tableGroups(
  rows: readonly RowState[],
  named: NodeSpec['columns'],
): readonly TableGroup[] {
  const shown = visibleRows(rows).rows;
  if (!named) return [{ line: 0, rows: shown }];
  const out: TableGroup[] = [];
  let line = 0;
  for (const table of new Set([...named, ...shown].map((x) => x.table))) {
    const own = shown.filter((r) => r.table === table);
    // An empty store shows the header of its first table.
    if (own.length === 0 && (shown.length > 0 || line > 0)) continue;
    out.push({ line, rows: own, fields: named.find((n) => n.table === table)?.fields });
    line += own.length + 1;
  }
  return out;
}

/** The space from the text of a named last column to the table's right edge, in px. */
const END_PAD = 8;

/**
 * A cell writes milliseconds as `ms`, as the invariant bar does (K-27), and a count of requests as
 * its number: the column says what it counts. The row's name has the word.
 */
const shortText = (v: CellValue): string =>
  cellText(v)
    .replace(/ milliseconds?$/, ' ms')
    .replace(/ requests?$/, '');

/** A row's text in a column: its field, and the field after a `+` beside it (`500.00 EUR v1`). */
function columnText(row: RowState, column: string): { value: CellValue | undefined; text: string } {
  const values = column.split('+').map((f) => row.fields.find(([g]) => g === f));
  const text = values.flatMap((c) =>
    c ? [c[1].type === 'money' && isHold(c[0]) ? holdText(c[1]) : shortText(c[1])] : [],
  );
  return { value: values[0]?.[1], text: text.join(' ') };
}

/** The heading of a column: the word of its first field. */
const heading = (column: string): string => chipWord(column.split('+')[0] ?? '');

/** The width an amount column needs: its widest amount (a hold in brackets) and an 8 px pad. */
function amountNeed(field: string, rows: readonly RowState[]): number {
  let need = 0;
  for (const r of rows) {
    const { value, text } = columnText(r, field);
    if (value?.type === 'money') need = Math.max(need, dataWidth(text) + 8);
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
 * 5. If that cuts a header or a text and the table can hold each column whole, the key column and
 *    the last column get what they need, and the column between them gets the rest (NEP-13).
 *
 * `named` are the columns that the lesson names (K-7); without it `storeColumns` picks them. A
 * named last column keeps END_PAD to the edge.
 * `twins` are old rows a stage crossfades out: their amounts are measured too (QA #86).
 */
export function tableColumns(
  ctx: DrawContext,
  rows: readonly RowState[],
  twins: readonly RowState[] = [],
  named?: readonly string[],
): TableColumns {
  const inner = layout(ctx).width - STORE_GUTTER_WIDTH;
  // A stage sizes the columns over the old rows its crossfade twins show, too.
  const shown = [...visibleRows(rows).rows, ...twins];
  const slots = STORE_COLUMNS_MAX - 1;
  const keyShare = Math.max(inner / STORE_COLUMNS_MAX, KEY_COLUMN_MIN);
  const even = (inner - keyShare) / slots;
  let fields = named ?? storeColumns(rows);
  const dropped: string[] = [];
  const end = !!named;
  const tail = (i: number) => (end && i === fields.length - 1 ? END_PAD - 4 : 0);
  let need = fields.map((f, i) => {
    const n = amountNeed(f, shown);
    return n && n + tail(i);
  });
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
  const whole = [
    Math.max(
      ...shown.map((r) => (ctx.keys.has(r.key) ? KEY_COLUMN_MIN : dataWidth(r.key) + 8)),
      3 * HEAD_CHAR_WIDTH + 8,
    ),
    ...fields.map(
      (f, i) =>
        Math.max(
          codePoints(heading(f)).length * HEAD_CHAR_WIDTH,
          ...shown.map((r) => dataWidth(columnText(r, f).text)),
        ) +
        8 +
        tail(i),
    ),
  ];
  let all = [key, ...width];
  const rest = inner - whole.reduce((a, n) => a + n, 0);
  if (dropped.length === 0 && rest >= 0 && whole.some((n, i) => n > (all[i] ?? 0) + KEY_FIT_SLACK))
    all = whole.map((n, i) => (i === Math.max(0, whole.length - 2) ? n + rest : n));
  const x: number[] = [];
  let at = STORE_GUTTER_WIDTH;
  for (const w of all) {
    x.push(at);
    at += w;
  }
  return { fields, x, width: all, dropped, end: end && dropped.length === 0 };
}

/** The top of body row `i` (0 is the first row under the header). */
function rowTop(l: Layout, i: number): number {
  return l.headerY + l.row * (i + 1);
}

/** The baseline of 12 px text centred in a row that starts at `top`. */
function baseline(l: Layout, top: number): number {
  return top + l.row / 2 + 4;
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
      return formatWireAmount(value);
    case 'boolean':
      return value.value ? 'true' : 'false';
    case 'null':
      return '—';
  }
}

/** K-7, when the lesson names no columns: the key, then `status` if a row has it, then the first money field; gaps take the next field. */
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

function header(l: Layout, cols: TableColumns, line: number): VNode[] {
  const labels = ['KEY', ...cols.fields.map(heading)];
  const y = baseline(l, l.headerY + l.row * line);
  const more = cols.dropped.length > 0 ? `+${String(cols.dropped.length)}` : '';
  // The `+n` marker sits at the right end of the header; every header keeps 4 px clear of it.
  const marker = more ? codePoints(more).length * HEAD_CHAR_WIDTH + 4 : 0;
  const heads = labels.map((label, i) => {
    const x = cols.x[i] ?? 0;
    const room = more ? Math.min(cols.width[i] ?? 0, l.width - x - marker) : (cols.width[i] ?? 0);
    if (cols.end && i === labels.length - 1) return endText('ls-table__head', l, y, label);
    return headText(x + 4, y, label, room);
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
        dataText(
          {
            class: 'ls-table__head',
            x: l.width - 4,
            y,
            'text-anchor': 'end',
            'aria-hidden': 'true',
          },
          more,
          HEAD_CHAR_WIDTH,
        ),
      ),
    );
  }
  // A rule in ink separates two tables of one store.
  if (line > 0) {
    const top = l.headerY + l.row * line;
    heads.push(h('line', { class: 'ls-node__rule', x1: 0, y1: top, x2: l.width, y2: top }));
  }
  return heads;
}

/** The header or a cell of a named last column: whole, and END_PAD from the table's edge. */
function endText(cls: string, l: Layout, y: number, text: string): VNode {
  return dataText(
    { class: cls, x: l.width - END_PAD, y, 'text-anchor': 'end' },
    text,
    cls === 'ls-table__head' ? HEAD_CHAR_WIDTH : undefined,
  );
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

/**
 * NEP-15a, PAL-19: the mark behind a row the current step inserted or updated, inside the node's
 * outline. The row's gutter glyph is the sign; the mark is never alone.
 */
function mark(l: Layout, y: number): VNode {
  return h('rect', {
    class: 'ls-row__mark',
    x: 2,
    y: y + 1,
    width: l.width - 4,
    height: l.row - 2,
  });
}

/** Whether a row's field holds a word. The word is exact, as everywhere (K-10). */
const says = (row: RowState, field: string, word: string): boolean => {
  const v = row.fields.find(([f]) => f === field)?.[1];
  return v?.type === 'text' && v.text === word;
};

/** K-25: a row whose `status` is the word `unknown`. */
export const isUnknownRow = (row: RowState): boolean => says(row, 'status', 'unknown');

/** K-31: a row with a value `failed` or `wrong`. */
const isFailedRow = (row: RowState): boolean =>
  row.fields.some(([, v]) => isFailedValue(cellText(v)));

/**
 * K-31: a row with a value `failed` or `wrong` keeps the cross, because a tick looks like a success.
 * K-29: an open break keeps the hourglass, and a cleared break keeps the tick. K-30: a row that a
 * person must look at keeps the hourglass, because a tick looks like a success.
 */
const rowGlyph = (row: RowState): GlyphName | null =>
  isFailedRow(row)
    ? 'cross'
    : says(row, 'resolution', 'open') || says(row, 'status', 'needs-repair')
      ? 'hourglass'
      : says(row, 'resolution', 'cleared')
        ? 'tick'
        : row.glyph;

/** MON-12: a money field named hold or held, or ending in -hold, is a hold marker. */
function isHold(field: string): boolean {
  return /(^|-)(hold|held)$/.test(field);
}

export function rowId(node: string, row: { table: string; key: string }): string {
  return `row:${node}/${row.table}/${row.key}`;
}

/**
 * One store row at line `i` under the first header. `twin` prefixes the id of a crossfade twin (`old:`): a prefix,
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
  if (keyIsTag) {
    // A row is 17.28 px high at scale 0.72: the tag stays inside it.
    const height = Math.min(TAG_HEIGHT, l.row - 2);
    cells.push(keyTag(ctx, row.key, STORE_GUTTER_WIDTH, y + l.row / 2, dim, height).node);
  } else
    cells.push(
      cell(
        { class: 'ls-table__cell', x: STORE_GUTTER_WIDTH + 4, y: baseline(l, y) },
        row.key,
        cols.width[0] ?? 0,
      ),
    );
  cols.fields.forEach((column, c) => {
    const { value, text } = columnText(row, column);
    if (!value) return;
    const x = cols.x[c + 1] ?? 0;
    // K-28: the sequence number of a row is a stamp (MON-9).
    if (column === 'seq' && value.type === 'text' && /^\d+$/.test(value.text)) {
      const n = Number(value.text);
      cells.push(stamp(n, x + 4 + stampWidth(n) / 2, y + l.row / 2));
      return;
    }
    const cls = classes(
      'ls-table__cell',
      value.type === 'money' && 'ls-amount',
      isFailedValue(text) && 'ls-failed',
      value.type === 'money' && isHold(column) && 'ls-hold',
    );
    const line = baseline(l, y);
    cells.push(
      cols.end && c === cols.fields.length - 1
        ? endText(cls, l, line, text)
        : cell({ class: cls, x: x + 4, y: line }, text, cols.width[c + 1] ?? 0),
    );
  });
  // A dropped amount is always in the accessible name (ruling on #86): it is kept outside the
  // ROW_LABEL_MAX cap, after the rest. At most two fields can be dropped.
  const named = (fs: readonly (readonly [string, CellValue])[]) =>
    // A deleted message reads "p1, deleted", not "p1, sent deleted".
    fs.map(([f, v]) => `${f} ${cellText(v)}`.replace(/.* deleted$/, 'deleted'));
  const gone = cols.dropped.flatMap((c) => c.split('+'));
  const kept = row.fields.filter(([f]) => !gone.includes(f));
  const out = row.fields.filter(([f]) => gone.includes(f));
  const full = [cut([row.key, ...named(kept)].join(', '), ROW_LABEL_MAX), ...named(out)].join(', ');
  return h(
    'g',
    {
      class: `ls-row${row.struck ? ' ls-row--struck' : ''}${isFailedRow(row) ? ' ls-failed' : ''}`,
      'data-id': `${twin}${rowId(node, row)}`,
      role: 'group',
      'aria-label': full,
    },
    h('line', { class: 'ls-table__rule', x1: 0, y1: y, x2: l.width, y2: y }),
    row.glyph === null ? null : mark(l, y),
    // NEP-15, K-25: while the status is `unknown`, the question mark in Muted replaces the tick
    // and stays on later steps; no dashed outline is drawn on a row.
    isUnknownRow(row)
      ? gutter(ctx, l, 'unknown', y, 'ls-table__glyph ls-table__glyph--unknown')
      : gutter(ctx, l, rowGlyph(row), y),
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
  return tableGroups(rows, ctx.nodes.get(node)?.columns).flatMap((g) => {
    const cols = groupColumns(ctx, g, ctx.twinRows?.get(node));
    return [
      ...header(layout(ctx), cols, g.line),
      ...g.rows.map((r, i) => storeRow(ctx, node, r, cols, g.line + i)),
    ];
  });
}

/** The columns of one table of a store, over the old rows of that table too. */
export function groupColumns(
  ctx: DrawContext,
  { rows, fields }: TableGroup,
  twins: readonly RowState[] = [],
): TableColumns {
  const own = fields ? twins.filter((t) => t.table === rows[0]?.table) : twins;
  return tableColumns(ctx, rows, own, fields);
}

/** The longest amount, in code points, the journal form holds whole at this table width. */
export function journalCapacity(tableWidth: number): number {
  return charsIn(tableWidth - STORE_GUTTER_WIDTH - SIDE_LABEL_WIDTH - 8);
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
    line.fresh ? mark(l, y) : null,
    gutter(ctx, l, glyph, y),
    ...monLegCells(tl, STORE_GUTTER_WIDTH, baseline(l, y), {
      side: line.side,
      account: line.account,
      amount: formatAmount(line.amount),
    }),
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
  const tl = monLayout(
    l.width,
    STORE_GUTTER_WIDTH,
    widestText(shown.map((leg) => formatAmount(leg.amount))),
    widestText(shown.map((leg) => words(leg.account))),
  );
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
  return [
    ...monHeads(tl, STORE_GUTTER_WIDTH, head),
    underline,
    ...rows,
    // Over the marks of the touched rows, so that the T stays whole.
    ...(tl.journal
      ? []
      : [
          h('line', {
            class: 'ls-taccount__rule',
            x1: tl.cr,
            y1: l.headerY + 4,
            x2: tl.cr,
            y2: bottom,
          }),
        ]),
  ];
}

export { keyHash };
