// The T-account glyph (P1-25, MON-7, MON-8, MON-15): account, Dr on the left, Cr on the right,
// one leg per row. A leg is posted by one `post-entry` event, so a model's two legs arrive as two
// calls to `postEntry`, in `seq` order, and the scheduler paces them `--ls-motion-gap` apart
// (MON-15); nothing here keeps a timer. Amounts come from minor-unit strings (`formatAmount`,
// BigInt, never a number). The drawing reuses the scene's table classes, so it needs no new CSS.
import { formatAmount, parseMoney, type Money } from '../money.ts';
import { STORE_ROWS_MAX } from '../scene/spec.ts';
import { STORE_ROW_HEIGHT, STORE_WIDTH } from '../render/svg/constants.ts';
import { charsIn, dataText, dataWidth } from '../render/svg/glyphs.ts';
import { cut, h, t, type VNode } from '../render/svg/vtree.ts';

export interface Leg {
  readonly entry: string;
  readonly account: string;
  readonly side: 'Dr' | 'Cr';
  readonly amount: Money;
}

export interface TAccountState {
  readonly legs: readonly Leg[];
}

/** The `payload` of a `post-entry` event (trace contract). */
export interface PostEntryPayload {
  readonly entry: string;
  readonly account: string;
  readonly side: string;
  readonly amount: { readonly minor: string; readonly currency: string };
}

export const EMPTY_T_ACCOUNT: TAccountState = { legs: [] };

/** Post one leg. Returns a new state; the earlier legs are never changed (a posting is immutable). */
export function postEntry(state: TAccountState, payload: PostEntryPayload): TAccountState {
  if (payload.side !== 'Dr' && payload.side !== 'Cr') {
    throw new RangeError('a leg is posted on Dr or Cr');
  }
  const leg: Leg = {
    entry: payload.entry,
    account: payload.account,
    side: payload.side,
    amount: parseMoney(payload.amount.minor, payload.amount.currency),
  };
  return { legs: [...state.legs, leg] };
}

export interface GlyphOptions {
  /** Written as `data-theme`; the colours come from the tokens of the hosting scene or page. */
  readonly theme?: 'sheet' | 'vault';
}

const ROW = STORE_ROW_HEIGHT;
const SIDE_MIN = 80;
const LABEL = dataWidth('Dr') + 8;

function words(id: string): string {
  return id.replace(/-/g, ' ');
}

/** The accessible name: what the glyph is and how many legs it shows. */
export function tAccountName(state: TAccountState): string {
  const n = state.legs.length;
  return `T-account, Dr left and Cr right: ${n === 0 ? 'no legs posted' : `${String(n)} ${n === 1 ? 'leg' : 'legs'} posted`}`;
}

/** The transcript: one line per leg, in posting order, whole (the drawing shows the latest four). */
export function tAccountTranscript(state: TAccountState): string[] {
  if (state.legs.length === 0) return ['T-account: nothing posted yet.'];
  return state.legs.map(
    (l) =>
      `${l.side === 'Dr' ? 'Debit' : 'Credit'} ${formatAmount(l.amount)} to ${words(l.account)}, entry ${l.entry}.`,
  );
}

/**
 * MON-7: columns account, Dr and Cr; a 1 px ink rule between Dr and Cr and one under the header
 * form the T. When the widest amount needs more than half the table the table switches to journal
 * form: side label, account, one right-aligned amount column.
 */
export function renderTAccount(state: TAccountState, options: GlyphOptions = {}): VNode {
  const shown = state.legs.slice(-STORE_ROWS_MAX);
  const hidden = state.legs.length - shown.length;
  const width = STORE_WIDTH;
  const head = ROW;
  const widest = shown.reduce((w, l) => Math.max(w, dataWidth(formatAmount(l.amount)) + 8), 0);
  const journal = widest > width / 2;
  const side = Math.max(SIDE_MIN, widest);
  const account = width - 2 * side;
  const dr = account;
  const cr = account + side;
  const bottom = head + Math.max(shown.length, 1) * ROW;
  const base = (row: number) => row * ROW + 16;

  const heads: VNode[] = journal
    ? [
        dataText({ class: 'ls-table__head ls-table__head--side', x: 4, y: base(0) }, 'Side'),
        dataText(
          { class: 'ls-table__head ls-table__head--side', x: LABEL + 4, y: base(0) },
          'Account',
        ),
        dataText(
          {
            class: 'ls-table__head ls-table__head--side',
            x: width - 4,
            y: base(0),
            'text-anchor': 'end',
          },
          'Amount',
        ),
      ]
    : [
        dataText({ class: 'ls-table__head ls-table__head--side', x: 4, y: base(0) }, 'Account'),
        dataText(
          {
            class: 'ls-table__head ls-table__head--side',
            x: dr + side - 4,
            y: base(0),
            'text-anchor': 'end',
          },
          'Dr',
        ),
        dataText(
          {
            class: 'ls-table__head ls-table__head--side',
            x: cr + side - 4,
            y: base(0),
            'text-anchor': 'end',
          },
          'Cr',
        ),
      ];

  const rows = shown.map((l, i) => {
    const y = base(i + 1);
    const amount = formatAmount(l.amount);
    const name = cut(
      words(l.account),
      charsIn((journal ? width - LABEL : account) - 12 - (journal ? dataWidth(amount) : 0)),
    );
    return h(
      'g',
      {
        class: 'ls-row ls-row--leg',
        role: 'group',
        'aria-label': tAccountTranscript({ legs: [l] })[0],
      },
      journal ? dataText({ class: 'ls-table__cell', x: 4, y }, l.side) : null,
      dataText({ class: 'ls-table__cell', x: journal ? LABEL + 4 : 4, y }, name),
      dataText(
        {
          class: 'ls-table__cell ls-amount',
          x: journal ? width - 4 : (l.side === 'Dr' ? dr : cr) + side - 4,
          y,
          'text-anchor': 'end',
        },
        amount,
      ),
    );
  });

  return h(
    'svg',
    {
      class: 'ls-glyph ls-glyph--t-account',
      role: 'img',
      'aria-label': tAccountName(state),
      width,
      height: bottom,
      viewBox: `0 0 ${String(width)} ${String(bottom)}`,
      'data-theme': options.theme,
    },
    ...heads,
    hidden > 0
      ? t('text', { class: 'ls-table__head', x: width - 4, y: base(0) }, `+${String(hidden)}`)
      : null,
    h('line', { class: 'ls-taccount__rule', x1: 0, y1: head, x2: width, y2: head }),
    journal ? null : h('line', { class: 'ls-taccount__rule', x1: cr, y1: 4, x2: cr, y2: bottom }),
    ...rows,
  );
}
