// The state diff (CARD-6): what a step changed, as one sentence per change with a glyph. It is
// read from the events of the step in the timeline the scene was built from, and values go
// through the scene's own `cellValue` and the shared amount formatter, so the card and the
// scene cannot disagree and no amount passes through a JavaScript number.
import { formatWireAmount } from '../money.ts';
import { quantityReading } from '../invariant-bar/quantity.ts';
import { isFailedValue, opWord, roleOfWord, words } from '../scene/vocabulary.ts';
import type { Timeline } from '../scheduler/timeline.ts';
import type { TraceEvent, Value } from '../types/index.ts';
import { ERROR_TEXT } from '../errors.ts';
import { cellText } from '../render/svg/store-table.ts';
import { cellValue } from '../scene/reducer.ts';
import type { EdgeSpec, SceneSpec } from '../scene/types.ts';
import { ROLE_GLYPH } from '../render/svg/glyphs.ts';
import type { GlyphName } from './types.ts';

// The words that the state diff and the transcript share (K-22 to K-24): the names a lesson gives,
// a value of the trace as text, and the sentence of a new row.
export interface SpecNames {
  /** An actor's name in the lesson, else its id in words. */
  readonly name: (actor: string) => string;
  /**
   * An invariant's label in the lesson, or undefined for one that the bar does not show: the live
   * region, the state diff and the transcript say nothing about a row that is not on the page.
   */
  readonly label: (invariant: string) => string | undefined;
  readonly edges: ReadonlyMap<string, EdgeSpec>;
}

export function specNames(spec: SceneSpec): SpecNames {
  const names = new Map(spec.nodes.map((n) => [n.id, n.name]));
  const labels = new Map(spec.invariants.map((i) => [i.id, i.label]));
  return {
    name: (id) => names.get(id) ?? words(id),
    label: (id) => labels.get(id),
    edges: new Map(spec.edges.map((e) => [e.id, e])),
  };
}

/** A value of event `seq` as text. `field` is its place in the payload, for an error's path. */
export function valueText(value: Value, seq: number, field: string): string {
  const path = ERROR_TEXT ? `/events/${String(seq)}/payload/${field}` : '';
  return cellText(cellValue(value, path));
}

/** `Payments DB adds a row to payments: k-1, amount 120.00 EUR.` */
export function rowAdded(
  { name }: SpecNames,
  { actor, seq, payload }: Extract<TraceEvent, { kind: 'row-insert' }>,
): string {
  const fields = Object.entries(payload.row).map(
    ([k, v]) => `, ${words(k)} ${valueText(v, seq, ERROR_TEXT ? `row/${k}` : '')}`,
  );
  return `${name(actor)} adds a row to ${words(payload.table)}: ${payload.key}${fields.join('')}.`;
}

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

/** Every line of step `index`, in trace order. The caller cuts the list at DIFF_LINES_MAX. */
export function stateDiff(timeline: Timeline, index: number): DiffLine[] {
  const step = timeline.steps[index];
  if (!step) return [];
  const names = specNames(timeline.spec);
  const { name, edges } = names;
  const events: readonly TraceEvent[] = timeline.checked.trace.events;
  const out: DiffLine[] = [];
  for (let seq = step.first; seq < step.end; seq++) {
    const e = events[seq];
    if (!e || timeline.checked.unknown[seq] === true) continue;
    const add = (kind: DiffKind, glyph: GlyphName, text: string): void => {
      out.push({ kind, glyph, text, seq });
    };
    switch (e.kind) {
      case 'send': {
        const to = edges.get(e.edge)?.to;
        const amount =
          e.payload.amount === undefined ? '' : `, amount ${formatWireAmount(e.payload.amount)}`;
        add(
          'message',
          'chevron',
          `${name(e.actor)} sends ${opWord(e.payload.op)}${to === undefined ? '' : ` to ${name(to)}`}${amount}.`,
        );
        break;
      }
      case 'drop':
        add('dropped', 'cross', `A message is lost on ${words(e.edge)}.`);
        break;
      case 'timeout':
        add('timeout', 'hourglass', `${name(e.actor)} stops waiting for a reply.`);
        break;
      case 'row-insert':
        add(
          'row-added',
          Object.values(e.payload.row).some(isFailedValue) ? 'cross' : 'tick',
          rowAdded(names, e),
        );
        break;
      case 'row-update': {
        for (const [i, c] of e.payload.changes.entries()) {
          const from = valueText(c.from, seq, ERROR_TEXT ? `changes/${String(i)}/from` : '');
          const to = valueText(c.to, seq, ERROR_TEXT ? `changes/${String(i)}/to` : '');
          add(
            'value-changed',
            isFailedValue(c.to) ? 'cross' : 'tick',
            `${name(e.actor)} changes ${words(c.field)} of ${e.payload.key} in ${words(e.payload.table)} from ${from} to ${to}.`,
          );
        }
        break;
      }
      case 'post-entry': {
        const amount = formatWireAmount(e.payload.amount);
        add(
          'entry',
          'tick',
          `${name(e.actor)} posts ${e.payload.side} ${amount} to ${words(e.payload.account)}, entry ${e.payload.entry}.`,
        );
        break;
      }
      case 'state': {
        const role = roleOfWord(e.payload.to);
        add(
          'state',
          role === null ? 'chevron' : ROLE_GLYPH[role],
          `${name(e.actor)} changes from ${words(e.payload.from)} to ${words(e.payload.to)}${e.payload.cause === 'fault' ? ', caused by a fault' : ''}.`,
        );
        break;
      }
      case 'invariant': {
        const label = names.label(e.payload.id);
        if (label === undefined) break;
        // A quantity reads with its unit, against its bound when it has one; money as before.
        const reading = quantityReading(e.payload);
        const measured = reading === null ? formatWireAmount(e.payload.measured) : reading.value;
        const over = reading !== null && e.payload.status === 'violated' ? reading.detail : null;
        add(
          'invariant',
          e.payload.status === 'holds' ? 'tick' : 'cross',
          e.payload.status === 'holds'
            ? `${label}: holds, ${measured}.`
            : `${label}: violated, ${afterComma(over ?? `${measured}.`)}`,
        );
        break;
      }
      default:
        break;
    }
  }
  return out;
}
