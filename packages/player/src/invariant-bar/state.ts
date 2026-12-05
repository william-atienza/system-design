// What the invariant bar shows at one position, derived from the trace alone (P1-22). Nothing is
// stored: the same timeline and the same position always give the same items, so scrubbing back
// and forth cannot leave the bar in a state the trace does not hold.
import { formatAmount, formatSignedAmount, parseMinorUnits, type Money } from '../money.ts';
import type { Timeline } from '../scheduler/timeline.ts';

/** The bar shows at most four invariants (the plan: "one to four"). */
export const BAR_MAX = 4;

export type BarStatus = 'unknown' | 'holds' | 'violated';

export interface BarItem {
  readonly id: string;
  readonly label: string;
  /** `unknown` until the first `invariant` event of this id has been applied. */
  readonly status: BarStatus;
  /** The measured value, formatted from its minor-unit string, or null while unknown. */
  readonly measured: string | null;
  /** The INV-5 sentence, `Label: violated. 240.00 EUR, expected 120.00 EUR (+120.00 EUR).`, or null. */
  readonly violation: string | null;
  /** The second line of that sentence, `240.00 EUR, expected 120.00 EUR (+120.00 EUR).`, or null. */
  readonly detail: string | null;
  /** The seq of the event that began the current violation (its timeline flag), or null. */
  readonly seq: number | null;
}

export interface BarState {
  readonly items: readonly BarItem[];
  /** Invariants beyond the first four, named in a line of text so none is dropped silently. */
  readonly more: number;
}

interface Occurrence {
  readonly seq: number;
  readonly violated: boolean;
}

const byTimeline = new WeakMap<Timeline, ReadonlyMap<string, readonly Occurrence[]>>();

function occurrences(timeline: Timeline): ReadonlyMap<string, readonly Occurrence[]> {
  const known = byTimeline.get(timeline);
  if (known) return known;
  const map = new Map<string, Occurrence[]>();
  for (const e of timeline.checked.trace.events) {
    if (e.kind !== 'invariant' || timeline.checked.unknown[e.seq] === true) continue;
    const list = map.get(e.payload.id) ?? [];
    list.push({ seq: e.seq, violated: e.payload.status === 'violated' });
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

/** The first event of the violation that is in force at `applied` events, or null. */
function violationStart(list: readonly Occurrence[] | undefined, applied: number): number | null {
  if (!list) return null;
  let start: number | null = null;
  for (const o of list) {
    if (o.seq >= applied) break;
    if (!o.violated) start = null;
    else start ??= o.seq;
  }
  return start;
}

export function barState(timeline: Timeline, position: number): BarState {
  const frame = timeline.frames[position];
  const specs = timeline.spec.invariants;
  const items: BarItem[] = [];
  for (const spec of specs.slice(0, BAR_MAX)) {
    const cell = frame?.invariants.get(spec.id);
    if (!cell) {
      items.push({
        id: spec.id,
        label: spec.label,
        status: 'unknown',
        measured: null,
        violation: null,
        detail: null,
        seq: null,
      });
      continue;
    }
    const seq =
      cell.status === 'violated'
        ? violationStart(occurrences(timeline).get(spec.id), frame?.applied ?? 0)
        : null;
    items.push({
      id: spec.id,
      label: spec.label,
      status: cell.status,
      measured: formatAmount(cell.measured),
      violation:
        cell.status === 'violated' ? violationText(spec.label, cell.measured, cell.expected) : null,
      detail: cell.status === 'violated' ? violationDetail(cell.measured, cell.expected) : null,
      seq,
    });
  }
  return { items, more: Math.max(0, specs.length - BAR_MAX) };
}
