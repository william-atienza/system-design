// The transcript sentence of each event kind (A11Y-9, K-22 to K-24): the template of
// docs/design-language/kind-to-visual.md, with the actor names of the lesson, slugs shown with
// spaces, amounts from the shared formatter (amount, then currency code) and no value cut.
// `Dr` and `Cr` are written exactly so and carry their expansion for assistive technology.
import { formatAmount, formatWireAmount, parseMoney } from '../money.ts';
import { quantitySentence, quantityReading } from '../invariant-bar/quantity.ts';
import { violationText } from '../invariant-bar/state.ts';
import { cellValue } from '../scene/reducer.ts';
import { cellText } from '../render/svg/store-table.ts';
import type { Timeline } from '../scheduler/timeline.ts';
import type { TraceEvent } from '../types/index.ts';

/** A piece of a sentence: plain text, or an abbreviation with its expansion. */
export type Part = string | { readonly abbr: string; readonly title: string };

export interface Sentence {
  readonly parts: readonly Part[];
  /** The sentence as plain text, with `Dr` and `Cr` as written. */
  readonly text: string;
  /** The invariant column: `holds`, `violated`, or empty. */
  readonly invariant: 'holds' | 'violated' | '';
  /** The event kind, as the transcript shows it. */
  readonly kind: string;
  readonly actor: string;
}

const words = (slug: string): string => slug.replaceAll('-', ' ');
const money = (m: { minor: string; currency: string }): string =>
  formatAmount(parseMoney(m.minor, m.currency));

/** Join pieces that are present: `[, amount 120.00 EUR]` becomes part of the sentence. */
function plain(parts: readonly Part[]): string {
  return parts.map((p) => (typeof p === 'string' ? p : p.abbr)).join('');
}

export function sentenceFor(timeline: Timeline, e: TraceEvent): Sentence | null {
  const names = new Map(timeline.spec.nodes.map((n) => [n.id, n.name] as const));
  const edges = new Map(timeline.spec.edges.map((x) => [x.id, x] as const));
  const labels = new Map(timeline.spec.invariants.map((i) => [i.id, i.label] as const));
  const name = (id: string): string => names.get(id) ?? words(id);
  const labelOf = (msg: string): string => {
    const info = timeline.checked.messages.get(msg);
    const send = info ? timeline.checked.trace.events[info.sendSeq] : undefined;
    return send?.kind === 'send' ? words(send.payload.op).toUpperCase() : words(msg);
  };
  const done = (
    kind: string,
    actor: string,
    parts: Part[],
    invariant: Sentence['invariant'] = '',
  ): Sentence => ({ parts, text: plain(parts), invariant, kind, actor });
  const unknown = timeline.checked.unknown[e.seq] === true;
  if (unknown) return done('unknown', '', ['Unknown event skipped.']);
  switch (e.kind) {
    case 'marker':
      return null;
    case 'send': {
      const to = edges.get(e.edge)?.to;
      const p = e.payload;
      return done('send', name(e.actor), [
        `${name(e.actor)} sends ${labelOf(p.msg)}${to === undefined ? '' : ` to ${name(to)}`}`,
        ...(p.amount ? [`, amount ${money(p.amount)}`] : []),
        ...(p.key === undefined ? [] : [`, key ${p.key}`]),
        ...(p.attempt === undefined ? [] : [`, attempt ${String(p.attempt)}`]),
        ...(p.duplicate_of === undefined ? [] : [', a duplicate']),
        ...(p.injected === true ? [', injected by a fault'] : []),
        '.',
      ]);
    }
    case 'receive': {
      const from = edges.get(e.edge)?.from;
      const p = e.payload;
      const dup = timeline.checked.redeliveries.has(e.seq) || p.duplicate === true;
      return done('receive', name(e.actor), [
        `${name(e.actor)} receives ${labelOf(p.msg)}${from === undefined ? '' : ` from ${name(from)}`}`,
        ...(dup ? [', a duplicate delivery'] : []),
        ...(p.delayed_by === undefined || p.delayed_by === 0
          ? []
          : [`, delayed by ${String(p.delayed_by)} ms`]),
        ...(p.reordered === true ? [', out of order'] : []),
        '.',
      ]);
    }
    case 'drop': {
      const edge = edges.get(e.edge);
      return done('drop', '', [
        `Message ${labelOf(e.payload.msg)}${edge ? ` from ${name(edge.from)} to ${name(edge.to)}` : ''} is lost (${words(e.payload.reason)}).`,
      ]);
    }
    case 'timeout':
      return done('timeout', name(e.actor), [
        `${name(e.actor)} stops waiting for the reply to ${labelOf(e.payload.msg)} after ${String(e.payload.after)} ms.`,
      ]);
    case 'state': {
      const ref = e.payload.key ?? e.payload.ref;
      return done('state', name(e.actor), [
        `${name(e.actor)}${ref === undefined ? '' : `, ${ref}`} changes from ${words(e.payload.from)} to ${words(e.payload.to)}${e.payload.cause === 'fault' ? ', caused by a fault' : ''}.`,
      ]);
    }
    case 'row-insert': {
      const at = `/events/${String(e.seq)}/payload/row`;
      const fields = Object.entries(e.payload.row).map(
        ([k, v]) => `${words(k)} ${cellText(cellValue(v, `${at}/${k}`))}`,
      );
      return done('row-insert', name(e.actor), [
        `${name(e.actor)} inserts a row in ${words(e.payload.table)}: ${e.payload.key}${fields.length > 0 ? `, ${fields.join(', ')}` : ''}.`,
      ]);
    }
    case 'row-update': {
      const at = `/events/${String(e.seq)}/payload/changes`;
      const changes = e.payload.changes.map(
        (c, i) =>
          `${words(c.field)} from ${cellText(cellValue(c.from, `${at}/${String(i)}/from`))} to ${cellText(cellValue(c.to, `${at}/${String(i)}/to`))}`,
      );
      return done('row-update', name(e.actor), [
        `${name(e.actor)} updates ${e.payload.key} in ${words(e.payload.table)}: ${changes.join('; ')}.`,
      ]);
    }
    case 'post-entry': {
      const p = e.payload;
      return done('post-entry', name(e.actor), [
        `${name(e.actor)} posts `,
        { abbr: p.side, title: p.side === 'Dr' ? 'debit' : 'credit' },
        ` ${money(p.amount)} to ${words(p.account)}, entry ${p.entry}.`,
      ]);
    }
    case 'invariant': {
      const p = e.payload;
      const label = labels.get(p.id) ?? words(p.id);
      const reading = quantityReading(p);
      const text =
        p.status === 'holds'
          ? `${label}: holds, ${reading === null ? formatWireAmount(p.measured) : reading.value}.`
          : (quantitySentence(label, p) ??
            // The bar's own INV-5 sentence, so the discrepancy keeps its "+" here too.
            ('minor' in p.measured && 'minor' in p.expected
              ? violationText(
                  label,
                  parseMoney(p.measured.minor, p.measured.currency),
                  parseMoney(p.expected.minor, p.expected.currency),
                )
              : `${label}: violated. ${formatWireAmount(p.measured)}, expected ${formatWireAmount(p.expected)} (${formatWireAmount(p.discrepancy)}).`));
      return done('invariant', '', [text], p.status);
    }
    default:
      return done('unknown', '', ['Unknown event skipped.']);
  }
}
