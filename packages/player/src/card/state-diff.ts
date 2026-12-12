// The state diff (CARD-6): what a step changed, as one sentence per change with a glyph. It is
// read from the events of the step in the timeline the scene was built from, and values go
// through the scene's own `cellValue` and the shared amount formatter, so the card and the
// scene cannot disagree and no amount passes through a JavaScript number.
import { formatAmount, formatWireAmount, parseMoney } from '../money.ts';
import { quantityReading } from '../invariant-bar/quantity.ts';
import { cellValue } from '../scene/reducer.ts';
import { roleOfWord } from '../scene/vocabulary.ts';
import type { Timeline } from '../scheduler/timeline.ts';
import type { TraceEvent } from '../types/index.ts';
import { cellText } from '../render/svg/store-table.ts';
import { ROLE_GLYPH } from '../render/svg/glyphs.ts';
import type { GlyphName } from './types.ts';

export type DiffKind =
  | 'message'
  | 'dropped'
  | 'timeout'
  | 'row-added'
  | 'value-changed'
  | 'entry'
  | 'state'
  | 'invariant';

export interface DiffLine {
  readonly kind: DiffKind;
  readonly glyph: GlyphName;
  readonly text: string;
  /** The seq of the event that made the line. */
  readonly seq: number;
}

/**
 * A sentence that continues after a comma starts in lower case: `violated, past the 500 ms limit`.
 * Only the first letter changes, and only when the second character is not upper case (an
 * abbreviation such as "EUR" keeps its capitals).
 */
export function afterComma(text: string): string {
  const first = text.charAt(0);
  const second = text.charAt(1);
  return first !== first.toLowerCase() && second === second.toLowerCase()
    ? `${first.toLowerCase()}${text.slice(1)}`
    : text;
}

/** K-23: a slug is shown with its hyphens as spaces. */
const words = (slug: string): string => slug.replaceAll('-', ' ');

function line(kind: DiffKind, glyph: GlyphName, text: string, seq: number): DiffLine {
  return { kind, glyph, text, seq };
}

/** Every line of step `index`, in trace order. The caller cuts the list at DIFF_LINES_MAX. */
export function stateDiff(timeline: Timeline, index: number): DiffLine[] {
  const step = timeline.steps[index];
  if (!step) return [];
  const names = new Map(timeline.spec.nodes.map((n) => [n.id, n.name] as const));
  const edges = new Map(timeline.spec.edges.map((e) => [e.id, e] as const));
  const invariants = new Map(timeline.spec.invariants.map((i) => [i.id, i.label] as const));
  const name = (id: string): string => names.get(id) ?? words(id);
  const events: readonly TraceEvent[] = timeline.checked.trace.events;
  const out: DiffLine[] = [];
  for (let seq = step.first; seq < step.end; seq++) {
    const e = events[seq];
    if (!e || timeline.checked.unknown[seq] === true) continue;
    const at = `/events/${String(seq)}/payload`;
    switch (e.kind) {
      case 'send': {
        const to = edges.get(e.edge)?.to;
        const amount =
          e.payload.amount === undefined
            ? ''
            : `, amount ${formatAmount(parseMoney(e.payload.amount.minor, e.payload.amount.currency))}`;
        out.push(
          line(
            'message',
            'chevron',
            `${name(e.actor)} sends ${words(e.payload.op)}${to === undefined ? '' : ` to ${name(to)}`}${amount}.`,
            seq,
          ),
        );
        break;
      }
      case 'drop':
        out.push(line('dropped', 'cross', `A message is lost on ${words(e.edge)}.`, seq));
        break;
      case 'timeout':
        out.push(line('timeout', 'hourglass', `${name(e.actor)} stops waiting for a reply.`, seq));
        break;
      case 'row-insert': {
        const fields = Object.entries(e.payload.row).map(
          ([k, v]) => `${words(k)} ${cellText(cellValue(v, `${at}/row/${k}`))}`,
        );
        out.push(
          line(
            'row-added',
            'tick',
            `${name(e.actor)} adds a row to ${words(e.payload.table)}: ${e.payload.key}${fields.length > 0 ? `, ${fields.join(', ')}` : ''}.`,
            seq,
          ),
        );
        break;
      }
      case 'row-update': {
        for (const [i, c] of e.payload.changes.entries()) {
          const from = cellText(cellValue(c.from, `${at}/changes/${String(i)}/from`));
          const to = cellText(cellValue(c.to, `${at}/changes/${String(i)}/to`));
          out.push(
            line(
              'value-changed',
              'tick',
              `${name(e.actor)} changes ${words(c.field)} of ${e.payload.key} in ${words(e.payload.table)} from ${from} to ${to}.`,
              seq,
            ),
          );
        }
        break;
      }
      case 'post-entry': {
        const amount = formatAmount(parseMoney(e.payload.amount.minor, e.payload.amount.currency));
        out.push(
          line(
            'entry',
            'tick',
            `${name(e.actor)} posts ${e.payload.side} ${amount} to ${words(e.payload.account)}, entry ${e.payload.entry}.`,
            seq,
          ),
        );
        break;
      }
      case 'state': {
        const role = roleOfWord(e.payload.to);
        out.push(
          line(
            'state',
            role === null ? 'chevron' : ROLE_GLYPH[role],
            `${name(e.actor)} changes from ${words(e.payload.from)} to ${words(e.payload.to)}${e.payload.cause === 'fault' ? ', caused by a fault' : ''}.`,
            seq,
          ),
        );
        break;
      }
      case 'invariant': {
        const label = invariants.get(e.payload.id) ?? words(e.payload.id);
        // A quantity reads with its unit, against its bound when it has one; money as before.
        const reading = quantityReading(e.payload);
        const measured = reading === null ? formatWireAmount(e.payload.measured) : reading.value;
        const over = reading !== null && e.payload.status === 'violated' ? reading.detail : null;
        out.push(
          line(
            'invariant',
            e.payload.status === 'holds' ? 'tick' : 'cross',
            e.payload.status === 'holds'
              ? `${label}: holds, ${measured}.`
              : `${label}: violated, ${afterComma(over ?? `${measured}.`)}`,
            seq,
          ),
        );
        break;
      }
      default:
        break;
    }
  }
  return out;
}
