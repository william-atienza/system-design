// The balance meter glyph (P1-25, MON-10 to MON-12): an amount with a bar 2 px high under it. A new
// balance replaces the old by a crossfade of `--ls-motion-quick` (240 ms), done by a CSS animation
// on two layers: the old digits never count, no timer runs here, and the bar changes in one step
// at the midpoint. Amounts are minor-unit strings; the bar's length is exact BigInt maths.
import { ERROR_TEXT } from '../errors.ts';
import { addMinorUnits, formatAmount, parseMinorUnits, parseMoney, type Money } from '../money.ts';
import { dataText } from '../render/svg/glyphs.ts';
import { h, num, type VNode } from '../render/svg/vtree.ts';
import type { GlyphOptions, PostEntryPayload } from './t-account.ts';

/** MON-12: a meter says which balance it shows. Holds are never added into the available one. */
export type BalanceKind = 'ledger' | 'available';

export interface BalanceMeterState {
  readonly kind: BalanceKind;
  readonly account: string;
  readonly balance: Money;
  /** The balance before the last change, drawn as the fading-out layer; null at rest. */
  readonly previous: Money | null;
  /** The greatest balance the account reaches in the run so far (MON-10). */
  readonly peak: Money;
}

export function newBalanceMeter(
  kind: BalanceKind,
  account: string,
  balance: Money,
): BalanceMeterState {
  const zero = { ...balance, minor: parseMinorUnits('0') };
  return { kind, account, balance, previous: null, peak: greater(balance, zero) };
}

function greater(a: Money, b: Money): Money {
  return BigInt(a.minor) >= BigInt(b.minor) ? a : b;
}

function same(a: Money, b: Money): void {
  if (a.currency !== b.currency)
    throw new RangeError(ERROR_TEXT ? 'a meter holds one currency' : '');
}

/** The next balance. The old one stays as `previous` for the crossfade. */
export function setBalance(state: BalanceMeterState, balance: Money): BalanceMeterState {
  same(state.balance, balance);
  return { ...state, balance, previous: state.balance, peak: greater(state.peak, balance) };
}

/**
 * Apply one `post-entry` leg to the meter. `normal` is the account's normal side: a leg on that
 * side adds to the balance, a leg on the other subtracts.
 */
export function applyPostEntry(
  state: BalanceMeterState,
  payload: PostEntryPayload,
  normal: 'Dr' | 'Cr',
): BalanceMeterState {
  // The contract types the side, but a payload is JSON: check it again at the boundary.
  const side: string = payload.side;
  if (side !== 'Dr' && side !== 'Cr')
    throw new RangeError(ERROR_TEXT ? 'a leg is on Dr or Cr' : '');
  const leg = parseMoney(payload.amount.minor, payload.amount.currency);
  same(state.balance, leg);
  const delta =
    payload.side === normal ? leg.minor : parseMinorUnits((-BigInt(leg.minor)).toString());
  return setBalance(state, { ...state.balance, minor: addMinorUnits(state.balance.minor, delta) });
}

const WIDTH = 240;
const HEIGHT = 44;
const BAR_Y = 36;
const BAR_HEIGHT = 2;
const LABELS: Record<BalanceKind, string> = {
  ledger: 'Ledger balance',
  available: 'Available balance',
};

/** The bar's filled length in px: balance over peak, exact, 0 for a balance at or below zero. */
export function fillLength(balance: Money, peak: Money): number {
  const b = BigInt(balance.minor);
  const p = BigInt(peak.minor);
  if (b <= 0n || p <= 0n) return 0;
  const share = b >= p ? p : b;
  return Number((share * BigInt(WIDTH) * 100n) / p) / 100;
}

function words(id: string): string {
  return id.replace(/-/g, ' ');
}

export function balanceMeterName(state: BalanceMeterState): string {
  return `${LABELS[state.kind]} of ${words(state.account)}: ${formatAmount(state.balance)}`;
}

export function balanceMeterTranscript(state: BalanceMeterState): string[] {
  const { balance, previous, peak } = state;
  const b = BigInt(balance.minor);
  const p = BigInt(peak.minor);
  const percent = b <= 0n || p <= 0n ? 0n : b >= p ? 100n : (b * 100n) / p;
  const lines = [
    `${LABELS[state.kind]} of ${words(state.account)}: ${formatAmount(balance)}, ${String(percent)}% of its peak ${formatAmount(peak)}.`,
  ];
  if (previous) lines.push(`It was ${formatAmount(previous)}.`);
  return lines;
}

function layer(money: Money, fill: number, cls: string, hidden: boolean): VNode {
  return h(
    'g',
    { class: cls, 'aria-hidden': hidden ? 'true' : null },
    dataText({ class: 'ls-meter__amount ls-amount', x: 0, y: 30 }, formatAmount(money)),
    h('rect', {
      class: 'ls-meter__fill',
      x: 0,
      y: BAR_Y,
      width: Math.max(fill, 0),
      height: BAR_HEIGHT,
    }),
  );
}

export function renderBalanceMeter(state: BalanceMeterState, options: GlyphOptions = {}): VNode {
  const { balance, previous, peak } = state;
  const fading = previous !== null;
  return h(
    'svg',
    {
      class: 'ls-glyph ls-glyph--balance-meter',
      role: 'img',
      'aria-label': balanceMeterName(state),
      width: WIDTH,
      height: HEIGHT,
      viewBox: `0 0 ${num(WIDTH)} ${num(HEIGHT)}`,
      'data-theme': options.theme,
    },
    dataText({ class: 'ls-meter__label ls-table__head', x: 0, y: 12 }, LABELS[state.kind]),
    h('rect', { class: 'ls-meter__track', x: 0, y: BAR_Y, width: WIDTH, height: BAR_HEIGHT }),
    previous
      ? layer(previous, fillLength(previous, peak), 'ls-meter__layer ls-meter__layer--old', true)
      : null,
    layer(
      balance,
      fillLength(balance, peak),
      fading ? 'ls-meter__layer ls-meter__layer--new' : 'ls-meter__layer',
      false,
    ),
  );
}
