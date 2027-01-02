// What the invariant bar shows at one position, derived from the trace alone (P1-22). Nothing is
// stored: the same timeline and the same position always give the same items, so scrubbing back
// and forth cannot leave the bar in a state the trace does not hold.
import {
  formatAmount,
  formatSignedAmount,
  formatWireAmount,
  parseMinorUnits,
  parseMoney,
  type Money,
} from '../money.ts';
import type { Timeline } from '../scheduler/timeline.ts';
import {
  boundOf,
  quantityReading,
  quantitySentence,
  type Bound,
  type InvariantAmounts,
} from './quantity.ts';

/** The bar shows at most four invariants (the plan: "one to four"). */
export const BAR_MAX = 4;

export type BarStatus = 'unknown' | 'holds' | 'violated';

export interface BarItem {
  readonly id: string;
  readonly label: string;
  /** `unknown` until the first `invariant` event of this id has been applied. */
  readonly status: BarStatus;
  /** The value line (INV-11): the state's word and, once checked, the amounts of the trace. */
  readonly line: string;
  /** The amounts of `line` that stay whole when it wraps. */
  readonly keep: readonly string[];
  /** The gauge (INV-12): how full each half is, 0 to 1; null when there is nothing to compare to. */
  readonly gauge: readonly [number, number] | null;
  /** What the gauge's mark stands for: the expected value, or a limit that the value may reach. */
  readonly bound: Bound;
}

export interface BarState {
  readonly items: readonly BarItem[];
  /** Invariants beyond the first four, named in a line of text so none is dropped silently. */
  readonly more: number;
}

interface Occurrence {
  readonly seq: number;
  readonly violated: boolean;
  readonly amounts: InvariantAmounts;
}

const byTimeline = new WeakMap<Timeline, ReadonlyMap<string, readonly Occurrence[]>>();

function occurrences(timeline: Timeline): ReadonlyMap<string, readonly Occurrence[]> {
  const known = byTimeline.get(timeline);
  if (known) return known;
  const map = new Map<string, Occurrence[]>();
  for (const e of timeline.checked.trace.events) {
    if (e.kind !== 'invariant' || timeline.checked.unknown[e.seq] === true) continue;
    const list = map.get(e.payload.id) ?? [];
    list.push({ seq: e.seq, violated: e.payload.status === 'violated', amounts: e.payload });
    map.set(e.payload.id, list);
  }
  byTimeline.set(timeline, map);
  return map;
}

/**
 * The measured amount less the expected one, exact: BigInt on the minor-unit strings. Null when
 * the two are in different currencies (their difference means nothing) or when the result is
 * longer than a minor-unit string may be (two 40-digit amounts of opposite sign).
 */
export function discrepancyOf(measured: Money, expected: Money): Money | null {
  if (measured.currency !== expected.currency) return null;
  const diff = (BigInt(measured.minor) - BigInt(expected.minor)).toString();
  try {
    return { minor: parseMinorUnits(diff), currency: measured.currency };
  } catch (e) {
    if (e instanceof RangeError) return null;
    throw e;
  }
}

/**
 * The second line of INV-5: `240.00 EUR, expected 120.00 EUR (+120.00 EUR).` Without a
 * meaningful difference the two amounts stay and the parenthesis is left out.
 */
export function violationDetail(measured: Money, expected: Money): string {
  const diff = discrepancyOf(measured, expected);
  const amounts = `${formatAmount(measured)}, expected ${formatAmount(expected)}`;
  return diff === null ? `${amounts}.` : `${amounts} (${formatSignedAmount(diff)}).`;
}

/** The INV-5 sentence: `Customer charged exactly once: violated. 240.00 EUR, expected ...`. */
export function violationText(label: string, measured: Money, expected: Money): string {
  return `${label}: violated. ${violationDetail(measured, expected)}`;
}

/** The INV-5 sentence of any violated invariant: the live region and the transcript say it alike. */
export function violationSentence(label: string, payload: InvariantAmounts): string {
  const { measured, expected, discrepancy } = payload;
  return (
    quantitySentence(label, payload) ??
    ('minor' in measured && 'minor' in expected
      ? violationText(
          label,
          parseMoney(measured.minor, measured.currency),
          parseMoney(expected.minor, expected.currency),
        )
      : // Money amounts of mixed kinds never pass the trace check; say the amounts plainly.
        `${label}: violated. ${formatWireAmount(measured)}, expected ${formatWireAmount(expected)} (${formatWireAmount(discrepancy)}).`)
  );
}

/** `part` of `whole` as a number from 0 to 1, by whole thousandths: the exact amounts stay strings. */
function share(part: bigint, whole: bigint): number {
  if (part <= 0n) return 0;
  return part >= whole ? 1 : Number((part * 1000n) / whole) / 1000;
}

const integerOf = (a: InvariantAmounts['measured']): bigint =>
  BigInt('minor' in a ? a.minor : a.qty);

/**
 * INV-12: the first half fills to the expected value, the second with what is over it. The track
 * is there for the whole run when the run expects more than zero at any check, and it is empty
 * before the first check and while zero is expected. Otherwise there is no gauge.
 */
function gaugeOf(list: readonly Occurrence[], last: Occurrence | undefined): BarItem['gauge'] {
  if (!list.some((o) => integerOf(o.amounts.expected) > 0n)) return null;
  const expected = last ? integerOf(last.amounts.expected) : 0n;
  if (!last || expected <= 0n) return [0, 0];
  const measured = integerOf(last.amounts.measured);
  return [share(measured, expected), share(measured - expected, expected)];
}

/** The amounts of a checked row (INV-11), after its word. */
function reading(o: Occurrence): { text: string; keep: readonly string[] } {
  const { measured, expected } = o.amounts;
  if ('minor' in measured && 'minor' in expected) {
    const have = parseMoney(measured.minor, measured.currency);
    const want = parseMoney(expected.minor, expected.currency);
    const amounts = [formatAmount(have), formatAmount(want)];
    if (!o.violated) return { text: amounts.join(', expected '), keep: amounts };
    const gap = discrepancyOf(have, want);
    return {
      text: violationDetail(have, want).slice(0, -1),
      keep: gap === null ? amounts : [...amounts, formatSignedAmount(gap)],
    };
  }
  const q = quantityReading(o.amounts);
  if (!q) return { text: '', keep: [] };
  if (!o.violated && boundOf(o.amounts) === 'exact') {
    return { text: `${q.keep[0] ?? ''}, expected ${q.keep[1] ?? ''}`, keep: q.keep.slice(0, 2) };
  }
  const text = q.detail.slice(0, -1);
  return { text: text.charAt(0).toLowerCase() + text.slice(1), keep: q.keep };
}

/** The bar at a position, or in a step: once the events before the seq `applied` have occurred. */
export function barState(
  timeline: Timeline,
  position: number,
  applied = timeline.frames[position]?.applied ?? 0,
): BarState {
  const specs = timeline.spec.invariants;
  const items = specs.slice(0, BAR_MAX).map((spec): BarItem => {
    const list = occurrences(timeline).get(spec.id) ?? [];
    const last = list.findLast((o) => o.seq < applied);
    const status = !last ? 'unknown' : last.violated ? 'violated' : 'holds';
    const read = last && reading(last);
    const amounts = (last ?? list[0])?.amounts;
    const word = { unknown: 'Not checked yet', holds: 'Holds', violated: 'Violated' }[status];
    return {
      id: spec.id,
      label: spec.label,
      status,
      line: read ? `${word} \u00b7 ${read.text}` : word,
      keep: read?.keep ?? [],
      gauge: gaugeOf(list, last),
      bound: amounts ? boundOf(amounts) : 'exact',
    };
  });
  return { items, more: Math.max(0, specs.length - BAR_MAX) };
}
