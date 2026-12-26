// The transcript sentence of each event kind (A11Y-9, K-22 to K-24): the template of
// docs/design-language/kind-to-visual.md, with the actor names of the lesson, slugs shown with
// spaces, amounts from the shared formatter (amount, then currency code) and no value cut.
// `Dr` and `Cr` are written exactly so and carry their expansion for assistive technology.
import { packetLabel, words } from '../scene/vocabulary.ts';
import { proseOf } from '../card/missing.ts';
import { CARD_STYLES, type CardContent } from '../card/types.ts';
import { formatWireAmount } from '../money.ts';
import { quantityReading } from '../invariant-bar/quantity.ts';
import { violationSentence } from '../invariant-bar/state.ts';
import { rowAdded, specNames, valueText } from '../card/state-diff.ts';
import { ERROR_TEXT } from '../errors.ts';
import type { Timeline, TimelineStep } from '../scheduler/timeline.ts';
import type { TraceEvent, Value } from '../types/index.ts';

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

/** Join pieces that are present: `[, amount 120.00 EUR]` becomes part of the sentence. */
function plain(parts: readonly Part[]): string {
  return parts.map((p) => (typeof p === 'string' ? p : p.abbr)).join('');
}

export function sentenceFor(timeline: Timeline, e: TraceEvent): Sentence | null {
  const names = specNames(timeline.spec);
  const { name, edges } = names;
  const labelOf = (msg: string): string => {
    const info = timeline.checked.messages.get(msg);
    const send = info ? timeline.checked.trace.events[info.sendSeq] : undefined;
    return send?.kind === 'send' ? packetLabel(send.payload.op) : words(msg);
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
        ...(p.amount ? [`, amount ${formatWireAmount(p.amount)}`] : []),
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
        ...(dup ? [', a duplicate'] : []),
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
    case 'row-insert':
      return done('row-insert', name(e.actor), [rowAdded(names, e)]);
    case 'row-update': {
      const value = (v: Value, i: number, side: string): string =>
        valueText(v, e.seq, ERROR_TEXT ? `changes/${String(i)}/${side}` : '');
      const changes = e.payload.changes.map(
        (c, i) => `${words(c.field)} from ${value(c.from, i, 'from')} to ${value(c.to, i, 'to')}`,
      );
      return done('row-update', name(e.actor), [
        `${name(e.actor)} changes ${e.payload.key} in ${words(e.payload.table)}: ${changes.join('; ')}.`,
      ]);
    }
    case 'post-entry': {
      const p = e.payload;
      return done('post-entry', name(e.actor), [
        `${name(e.actor)} posts `,
        { abbr: p.side, title: p.side === 'Dr' ? 'debit' : 'credit' },
        ` ${formatWireAmount(p.amount)} to ${words(p.account)}, entry ${p.entry}.`,
      ]);
    }
    case 'invariant': {
      const p = e.payload;
      const label = names.label(p.id);
      if (label === undefined) return null;
      const reading = quantityReading(p);
      const text =
        p.status === 'holds'
          ? `${label}: holds, ${reading === null ? formatWireAmount(p.measured) : reading.value}.`
          : violationSentence(label, p);
      return done('invariant', '', [text], p.status);
    }
    default:
      return done('unknown', '', ['Unknown event skipped.']);
  }
}

/** `Step 4 of 12. Failure. The reply is lost.` The title is left out when the card has none. */
export function stepSentence(
  timeline: Timeline,
  step: TimelineStep,
  content: CardContent | undefined,
): string {
  const label = step.card === null ? '' : CARD_STYLES[step.card].label;
  const prose = proseOf(timeline, step, content);
  return [
    `Step ${String(step.index + 1)} of ${String(timeline.steps.length)}.`,
    prose?.stage && `${prose.stage}.`,
    label && `${label.charAt(0)}${label.slice(1).toLowerCase()}.`,
    prose?.title,
  ]
    .filter(Boolean)
    .join(' ');
}
