// The compare strip (P1-24, CMP-6, CMP-7): four deltas between the two sides after the same number
// of steps: latency, messages, storage writes and invariant status. Each row has the label, side
// A's value, side B's value and the difference, B against A, with its sign or in words. Colour
// never says which side is better. Pure: it reads the two timelines and nothing else.
import type { Timeline } from '../scheduler/timeline.ts';
import { formatMs } from '../format-ms.ts';
import { barState } from '../invariant-bar/state.ts';

export interface StripRow {
  readonly label: string;
  readonly a: string;
  readonly b: string;
  readonly diff: string;
}

/** What one side's run did in its first `p` steps. */
export interface Tally {
  /** Simulated time of the last event played: the run's latency so far. */
  readonly ms: number;
  readonly messages: number;
  /** Rows inserted or updated, and ledger entries posted. */
  readonly writes: number;
  /** The rows of the invariant bar violated after step p, or null before the first check. */
  readonly violated: number | null;
}

export function tally(t: Timeline, p: number): Tally {
  let ms = 0;
  let messages = 0;
  let writes = 0;
  for (const s of t.steps.slice(0, p)) {
    for (let q = s.first; q < s.end; q++) {
      const e = t.checked.trace.events[q];
      if (!e || t.checked.unknown[q] === true) continue;
      ms = Math.max(ms, e.t);
      if (e.kind === 'send') messages += 1;
      else if (e.kind === 'row-insert' || e.kind === 'row-update' || e.kind === 'post-entry')
        writes += 1;
    }
  }
  // The bar's own rows, so the count and the bar cannot differ. The scene state has money only.
  const rows = barState(t, p).items.map((i) => i.status);
  return {
    ms,
    messages,
    writes,
    violated: rows.some((s) => s !== 'unknown')
      ? rows.filter((s) => s === 'violated').length
      : null,
  };
}

/**
 * Whether the run has ended after its first `p` steps: no later step holds an event of it. Before
 * that its numbers are of a part of the run, and they are not its result (CMP-13).
 */
export function hasEnded(t: Timeline, p: number): boolean {
  return (t.steps[p - 1]?.end ?? 0) >= t.checked.trace.events.length;
}

/** B against A: "+2", "-60" (with U+2212, the minus sign) before the unit, or "Same". */
function diff(a: number, b: number, unit: (n: number) => string): string {
  const d = b - a;
  return d === 0 ? 'Same' : `${d > 0 ? '+' : '\u2212'}${unit(Math.abs(d))}`;
}

/** A count with its unit, singular for one: "1 message", "3 writes". */
const count =
  (unit: string) =>
  (n: number): string =>
    `${String(n)} ${unit}${n === 1 ? '' : 's'}`;
const violated = (n: number): string => `${String(n)} violated`;

export function stripRows(a: Timeline, b: Timeline, p: number): StripRow[] {
  const x = tally(a, p);
  const y = tally(b, p);
  // A soft hyphen shows where a narrow column may break a long word.
  const rows: [string, keyof Tally, (n: number) => string][] = [
    ['Latency', 'ms', formatMs],
    ['Mes\u00adsages', 'messages', count('message')],
    ['Storage writes', 'writes', count('write')],
    ['In\u00advari\u00adants', 'violated', violated],
  ];
  return rows.map(([label, k, unit]) => {
    const [m, n] = [x[k], y[k]];
    const show = (v: number | null): string =>
      k !== 'violated' ? unit(v ?? 0) : v === null ? 'Not checked yet' : v ? unit(v) : 'Holds';
    return { label, a: show(m), b: show(n), diff: diff(m ?? 0, n ?? 0, unit) };
  });
}
