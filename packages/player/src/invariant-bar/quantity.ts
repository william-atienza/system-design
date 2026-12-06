// A quantity on the invariant bar, in the state diff and in the sentences (P1-22, #156 slice 2).
// INV-3 and INV-5 for a quantity: the count with its unit, never as money. Every count stays a
// decimal string. An at-most violation reads as passing the limit, with the amount as measured. This file is the one place that reads the contract 1.2 `bound`: the rest asks `boundOf`.
import { formatCount, type WireAmount } from '../money.ts';

/** The payload of an `invariant` event, as far as the bar reads it. */
export interface InvariantAmounts {
  readonly measured: WireAmount;
  readonly expected: WireAmount;
  readonly discrepancy: WireAmount;
}

export type Bound = 'exact' | 'at-most';

type Quantity = { readonly qty: string; readonly unit: string };
const isQuantity = (a: WireAmount): a is Quantity => 'qty' in a;

/**
 * The bound of an invariant: `"exact"` unless the trace says `"at-most"`. Contract 1.2 (#221,
 * ADR-002) puts the optional `bound` on the invariant payload, after `status`; the trace check
 * has already refused it on money and in a trace older than 1.2.
 */
export function boundOf(payload: InvariantAmounts): Bound {
  return (payload as { bound?: unknown }).bound === 'at-most' ? 'at-most' : 'exact';
}

/** A unit as the bar writes it: the usual abbreviation, otherwise the slug in words. */
const SHORT: Readonly<Record<string, string>> = { milliseconds: 'ms', seconds: 's' };
export const unitWords = (unit: string): string => SHORT[unit] ?? unit.replaceAll('-', ' ');

const withUnit = (q: Quantity): string => `${formatCount(q.qty)} ${unitWords(q.unit)}`;
const signed = (q: Quantity): string => `${/^[1-9]/.test(q.qty) ? '+' : ''}${withUnit(q)}`;

export interface QuantityReading {
  /** The cell's value: `110 of 500 ms` while an at-most bound holds, `45 ms` otherwise. */
  readonly value: string;
  /** The violated line after the word "violated": `Past the 500 ms limit (610 ms measured).` */
  readonly detail: string;
  /** The amounts of `detail` that must not break across lines. */
  readonly keep: readonly string[];
}

/** The reading of a quantity invariant, or null when its amounts are money. */
export function quantityReading(payload: InvariantAmounts): QuantityReading | null {
  const { measured, expected, discrepancy } = payload;
  if (!isQuantity(measured) || !isQuantity(expected) || !isQuantity(discrepancy)) return null;
  if (boundOf(payload) === 'at-most') {
    if (/[1-9]/.test(discrepancy.qty)) {
      // Violated: the limit and the measured amount, each labelled. Never "N of M" or an overrun
      // (ruling 1, wave 2, until contract 1.3, #229): a late reply and a lost one read alike.
      const limit = withUnit(expected);
      const have = withUnit(measured);
      const line = `Past the ${limit} limit (${have} measured)`;
      return { value: line, detail: `${line}.`, keep: [limit, have] };
    }
    const against = `${formatCount(measured.qty)} of ${withUnit(expected)}`;
    return { value: against, detail: `${against}.`, keep: [against] };
  }
  const have = withUnit(measured);
  const want = withUnit(expected);
  const gap = signed(discrepancy);
  return {
    value: have,
    detail: `${have}, expected ${want} (${gap}).`,
    keep: [have, want, gap],
  };
}

/** The INV-5 sentence of a quantity invariant, for the live region, the transcript and the bar. */
export function quantitySentence(label: string, payload: InvariantAmounts): string | null {
  const reading = quantityReading(payload);
  return reading === null ? null : `${label}: violated. ${reading.detail}`;
}
