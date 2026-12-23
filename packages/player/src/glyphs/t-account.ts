// The T-account glyph (P1-25, MON-7, MON-8, MON-15): account, Dr on the left, Cr on the right,
// one leg per row. A leg is posted by one `post-entry` event, so a model's two legs arrive as two
// calls to `postEntry`, in `seq` order, and the scheduler paces them `--ls-motion-gap` apart
// (MON-15); nothing here keeps a timer. Amounts come from minor-unit strings (`formatAmount`,
// BigInt, never a number). The drawing reuses the scene's table classes, so it needs no new CSS.
import { ERROR_TEXT } from '../errors.ts';
import { formatAmount, parseMoney, type Money } from '../money.ts';
import { STORE_ROWS_MAX } from '../scene/spec.ts';
import { STORE_ROW_HEIGHT, STORE_WIDTH } from '../render/svg/constants.ts';
import { monLayout, monLegCells, monHeads, widestText } from '../render/svg/mon7.ts';
import { h, type VNode } from '../render/svg/vtree.ts';
import type { EventPostEntry } from '../generated/trace-v1.ts';

export interface Leg {
  readonly entry: string;
  readonly account: string;
  readonly side: 'Dr' | 'Cr';
  readonly amount: Money;
}

export interface TAccountState {
  readonly legs: readonly Leg[];
}

/** The `payload` of a `post-entry` event, as the trace contract generates it. */
export type PostEntryPayload = EventPostEntry['payload'];

export const EMPTY_T_ACCOUNT: TAccountState = { legs: [] };

/** Post one leg. Returns a new state; the earlier legs are never changed (a posting is immutable). */
export function postEntry(state: TAccountState, payload: PostEntryPayload): TAccountState {
  // The contract types the side, but a payload is JSON: check it again at the boundary.
  const side: string = payload.side;
  if (side !== 'Dr' && side !== 'Cr') {
    throw new RangeError(ERROR_TEXT ? 'a leg is posted on Dr or Cr' : '');
  }
  const leg: Leg = {
    entry: payload.entry,
    account: payload.account,
    side,
    amount: parseMoney(payload.amount.minor, payload.amount.currency),
  };
  return { legs: [...state.legs, leg] };
}

export interface GlyphOptions {
  /** Written as `data-theme`; the colours come from the tokens of the hosting scene or page. */
  readonly theme?: 'sheet' | 'vault';
}

const ROW = STORE_ROW_HEIGHT;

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
 * form the T. When the amounts leave no room for an account name the table switches to journal
 * form: side label, account, one right-aligned amount column. The layout is the scene's own
 * (`render/svg/mon7.ts`); a hidden-leg count `+n` shows in the header past four legs.
 */
export function renderTAccount(state: TAccountState, options: GlyphOptions = {}): VNode {
  const shown = state.legs.slice(-STORE_ROWS_MAX);
  const hidden = state.legs.length - shown.length;
  const width = STORE_WIDTH;
  const head = ROW;
  const amounts = shown.map((l) => formatAmount(l.amount));
  const tl = monLayout(
    width,
    0,
    widestText(amounts),
    widestText(shown.map((l) => words(l.account))),
  );
  const bottom = head + Math.max(shown.length, 1) * ROW;
  const base = (row: number) => row * ROW + 16;

  const rows = shown.map((l, i) =>
    h(
      'g',
      {
        class: 'ls-row ls-row--leg',
        role: 'group',
        'aria-label': tAccountTranscript({ legs: [l] })[0],
      },
      ...monLegCells(tl, 0, base(i + 1), {
        side: l.side,
        account: l.account,
        amount: amounts[i] ?? '',
      }),
    ),
  );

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
    ...monHeads(tl, 0, base(0), hidden),
    h('line', { class: 'ls-taccount__rule', x1: 0, y1: head, x2: width, y2: head }),
    tl.journal
      ? null
      : h('line', { class: 'ls-taccount__rule', x1: tl.cr, y1: 4, x2: tl.cr, y2: bottom }),
    ...rows,
  );
}
