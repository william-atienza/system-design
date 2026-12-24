// The MON-7 table layout, shared by the scene's ledger node (store-table.ts) and the T-account
// glyph (glyphs/t-account.ts), so the two cannot drift: the classic T (account, Dr, Cr), the
// journal form (side, account, one amount column), their headers and their leg cells. Header and
// cell text are fitted to their column and keep their advance (ID-8, WCAG 1.4.12). Lengths are in
// px at the table's own scale; `gutter` is the left margin the table keeps for glyphs.
import { words } from '../../scene/vocabulary.ts';
import { DATA_CHAR_WIDTH, STORE_WIDTH } from './constants.ts';
import { charsIn, dataText, dataWidth } from './glyphs.ts';
import { codePoints, cut, type VNode } from './vtree.ts';

type Attrs = Readonly<Record<string, string | number | undefined>>;

/**
 * Width of one character of a table header (Sans 12 at 600, caps tracking), rounded up; the
 * header's `textLength` holds it to this, whatever the font.
 */
export const HEAD_CHAR_WIDTH = 8;

/** NEP-13: a cell that does not fit is shortened with an ellipsis; the transcript has it whole. */
export function fit(text: string, width: number, char = DATA_CHAR_WIDTH): string {
  const n = charsIn(width - 8, char);
  // A column too narrow for one character and an ellipsis shows nothing rather than overflow.
  if (n < 2 && codePoints(text).length > Math.max(n, 0)) return '';
  return cut(text, n);
}

/** A table cell: fitted to its column, with its advance fixed by textLength (WCAG 1.4.12). */
export function cell(attrs: Attrs, text: string, width: number): VNode {
  return dataText(attrs, fit(text, width));
}

/** A header fitted to its column, its advance fixed by textLength (ID-8, WCAG 1.4.12). */
export function headText(x: number, y: number, label: string, width: number): VNode {
  const shown = fit(label, width, HEAD_CHAR_WIDTH);
  return dataText(
    {
      class: 'ls-table__head',
      x,
      y,
    },
    shown,
    HEAD_CHAR_WIDTH,
  );
}

/** MON-7 columns at scale 1: account 128 px, then Dr and Cr. A side never drops below 80 px. */
const ACCOUNT_WIDTH = 128;
const SIDE_WIDTH_MIN = 80;
/** The journal form's AMOUNT header: six characters at HEAD_CHAR_WIDTH and an 8 px pad. */
export const AMOUNT_HEAD_WIDTH = 6 * HEAD_CHAR_WIDTH + 8;
/** The journal form's side label column: `Dr` or `Cr` and an 8 px pad. */
export const SIDE_LABEL_WIDTH = dataWidth('Dr') + 8;

/**
 * The T-account's columns (MON-7). In the classic T, a side is at least as wide as its widest
 * amount, which is never cut (TYP-10, ruling on #86), and the account column gives way first.
 * When the widest amount (`widest`) makes that column too narrow for the longest account name
 * (`name`), or needs more than half the table, the table switches to journal form: one line per
 * leg with a narrow Dr or Cr label and one amount column across the rest of the table.
 */
export type TLayout =
  | {
      readonly journal: false;
      readonly side: number;
      readonly dr: number;
      readonly cr: number;
      readonly account: number;
      readonly widest: number;
    }
  | {
      readonly journal: true;
      readonly label: number;
      readonly column: number;
      readonly widest: number;
    };

/** The widest of these texts (amounts or account names), with its 8 px pad, in px. */
export function widestText(texts: readonly string[]): number {
  return texts.reduce((w, t) => Math.max(w, dataWidth(t) + 8), 0);
}

export function monLayout(width: number, gutter: number, widest: number, name: number): TLayout {
  const inner = width - gutter;
  const usual = Math.max(
    SIDE_WIDTH_MIN,
    (inner - (ACCOUNT_WIDTH * inner) / (STORE_WIDTH - gutter)) / 2,
  );
  const side = Math.max(usual, widest);
  const account = inner - 2 * side;
  if (widest > usual && account < name)
    return { journal: true, label: SIDE_LABEL_WIDTH, column: inner - SIDE_LABEL_WIDTH, widest };
  const dr = gutter + account;
  return { journal: false, side, dr, cr: dr + side, account, widest };
}

/**
 * The header row. `hidden` is the count of legs left out of a table that shows the latest few: its
 * `+n` sits right-aligned at the end of the account column (journal: just left of AMOUNT), and
 * the ACCOUNT header gives way to it.
 */
export function monHeads(tl: TLayout, gutter: number, y: number, hidden = 0): VNode[] {
  const more = hidden > 0 ? `+${String(hidden)}` : '';
  const moreWidth = more ? codePoints(more).length * HEAD_CHAR_WIDTH + 4 : 0;
  const mark = (x: number): VNode[] =>
    more
      ? [
          dataText(
            {
              class: 'ls-table__head ls-table__more',
              x,
              y,
              'text-anchor': 'end',
            },
            more,
            HEAD_CHAR_WIDTH,
          ),
        ]
      : [];
  if (tl.journal) {
    const slot = Math.max(tl.widest, AMOUNT_HEAD_WIDTH);
    const right = gutter + tl.label + tl.column;
    return [
      headText(gutter + tl.label + 4, y, 'ACCOUNT', tl.column - slot - moreWidth),
      ...mark(right - slot - 4),
      dataText(
        {
          class: 'ls-table__head',
          x: right - 4,
          y,
          'text-anchor': 'end',
        },
        'AMOUNT',
        HEAD_CHAR_WIDTH,
      ),
    ];
  }
  const side = (x: number, label: string) =>
    dataText({ class: 'ls-table__head ls-table__head--side', x, y, 'text-anchor': 'end' }, label);
  return [
    headText(gutter + 4, y, 'ACCOUNT', tl.account - moreWidth),
    ...mark(tl.dr - 4),
    side(tl.dr + tl.side - 4, 'Dr'),
    side(tl.cr + tl.side - 4, 'Cr'),
  ];
}

/** A leg's cells: account and amount in its side's column, or in journal form side, account, amount. */
export function monLegCells(
  tl: TLayout,
  gutter: number,
  y: number,
  leg: { readonly side: 'Dr' | 'Cr'; readonly account: string; readonly amount: string },
): VNode[] {
  const account = words(leg.account);
  if (tl.journal) {
    const right = gutter + tl.label + tl.column;
    return [
      dataText({ class: 'ls-table__cell ls-table__side', x: gutter + 4, y }, leg.side),
      cell(
        { class: 'ls-table__cell', x: gutter + tl.label + 4, y },
        account,
        tl.column - dataWidth(leg.amount) - 8,
      ),
      cell(
        { class: 'ls-table__cell ls-amount', x: right - 4, y, 'text-anchor': 'end' },
        leg.amount,
        tl.column,
      ),
    ];
  }
  const x = leg.side === 'Dr' ? tl.dr : tl.cr;
  return [
    cell({ class: 'ls-table__cell', x: gutter + 4, y }, account, tl.account),
    cell(
      { class: 'ls-table__cell ls-amount', x: x + tl.side - 4, y, 'text-anchor': 'end' },
      leg.amount,
      tl.side,
    ),
  ];
}
