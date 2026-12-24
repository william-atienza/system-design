// What a hop added to a message, changed in it and removed from it (P1-284, INS-21 to INS-25):
// pure functions of the timeline, with no DOM. They read `content`, `made_from` and `reply_to` of
// trace contract 1.3 (ADR-016). No person writes a list of changes. Every value is a plain string.
import { specNames } from '../card/state-diff.ts';
import { formatWireAmount } from '../money.ts';
import type { Timeline } from '../scheduler/timeline.ts';
import type { TraceEvent, Value } from '../types/index.ts';
import type { FieldView } from './view.ts';

type Send = Extract<TraceEvent, { kind: 'send' }>;

export type Mark = 'added' | 'changed' | 'removed';
/** The parts of a message on the wire, in the order of the table. */
export const PARTS = ['line', 'headers', 'body'] as const;
export type PartId = (typeof PARTS)[number];

export interface FieldRow {
  /** The same for one field in each message, so an open detail and the focus stay with it. */
  readonly key: string;
  readonly part: PartId;
  /** The name as the sender wrote it. */
  readonly name: string;
  /** The value. For a removed field it is the value that the message before had. */
  readonly field: FieldView;
  readonly mark?: Mark;
  /** A changed field: the value before. */
  readonly before?: string;
  /** The name of the system that set this value, and the index of the step where it did so. */
  readonly actor: string;
  readonly step: number;
}

export interface ContentView {
  readonly format: string;
  readonly rows: readonly FieldRow[];
}

/** What the reader compares a message with. */
export type Base = 'hop' | 'attempt';

/** A value of the contract, as the reader sees it. */
export function fieldView(value: Value): FieldView {
  if (typeof value === 'string') return { type: 'text', text: value };
  const wire = JSON.stringify(value);
  if (value === null) return { type: 'empty', text: '\u2014', wire };
  if (typeof value === 'boolean') return { type: 'flag', text: wire };
  if ('rate' in value) return { type: 'rate', text: value.rate, wire };
  return { type: 'minor' in value ? 'money' : 'quantity', text: formatWireAmount(value), wire };
}

/** One spelling for equal values: an array in this place is also the order of the names. */
const same = (a: Value, b: Value): boolean => {
  const text = (v: Value): string =>
    JSON.stringify(v, ['currency', 'minor', 'qty', 'rate', 'unit']);
  return text(a) === text(b);
};

/** The `send` event of message `msg`, when it is before event `seq`. */
function sendOf({ checked }: Timeline, msg: string | undefined, seq: number): Send | undefined {
  const at = msg === undefined ? undefined : checked.messages.get(msg)?.sendSeq;
  const e = at === undefined || at >= seq ? undefined : checked.trace.events[at];
  return e?.kind === 'send' ? e : undefined;
}

function sendAt({ checked }: Timeline, seq: number): Send | undefined {
  const e = checked.trace.events[seq];
  return e?.kind === 'send' && !checked.unknown[seq] ? e : undefined;
}

/** The message and those it comes from, the newest first. A link goes only to an earlier event. */
function chain(timeline: Timeline, e: Send): Send[] {
  const out: Send[] = [];
  for (let now: Send | undefined = e; now;) {
    out.push(now);
    now = sendOf(timeline, now.payload.made_from ?? now.payload.reply_to, now.seq);
  }
  return out;
}

/**
 * The message to compare with, or undefined when there is none with content.
 *
 * - `hop`: the message that the sender received and made this one from.
 * - `attempt`: the same message of the attempt before. The trace has no link to it, because the
 *   sender of a retry did not receive the first one. It is the last earlier message with this
 *   operation on this edge, for the same payment: both come from one request, or from two requests
 *   with one reference or one key.
 */
export function baseOf(timeline: Timeline, seq: number, base: Base): number | undefined {
  const e = sendAt(timeline, seq);
  if (!e?.payload.content) return undefined;
  if (base === 'hop') {
    const from = sendOf(timeline, e.payload.made_from, seq);
    return from?.payload.content && from.seq;
  }
  const line = chain(timeline, e);
  const first = line.at(-1)?.payload;
  if (!first || !line.some((s) => (s.payload.attempt ?? 1) > 1)) return undefined;
  for (let at = seq - 1; at >= 0; at--) {
    const old = sendAt(timeline, at);
    if (!old?.payload.content || old.edge !== e.edge || old.payload.op !== e.payload.op) continue;
    const root = chain(timeline, old).at(-1)?.payload;
    if (
      root &&
      (root.msg === first.msg ||
        (root.ref !== undefined && root.ref === first.ref) ||
        (root.key !== undefined && root.key === first.key))
    )
      return at;
  }
  return undefined;
}

/** The request and the reply of the exchange that a message with content is in, by seq. */
export function exchangeOf(
  timeline: Timeline,
  seq: number,
): { readonly request: number; readonly reply: number | undefined } | undefined {
  const e = sendAt(timeline, seq);
  if (!e?.payload.content) return undefined;
  const asked = sendOf(timeline, e.payload.reply_to, seq);
  if (asked) return { request: asked.seq, reply: seq };
  const reply = timeline.checked.trace.events.find(
    (r) => r.kind === 'send' && r.payload.reply_to === e.payload.msg,
  )?.seq;
  // A message on a queue or in a file gets no reply, so it has no tabs.
  return reply === undefined && e.payload.content.format !== 'http-request'
    ? undefined
    : { request: seq, reply };
}

/** The fields of one part by key. Header names compare without case (ADR-016, decision 8). */
function fieldsOf(e: Send | undefined, part: PartId): Map<string, readonly [string, Value]> {
  return new Map(
    Object.entries(e?.payload.content?.[part] ?? {}).map(([name, value]) => [
      part === 'headers' ? name.toLowerCase() : name,
      [name, value],
    ]),
  );
}

/** The first message of the hops up to `e` that has the value of `e` in this field. */
function setBy(timeline: Timeline, e: Send, part: PartId, key: string, value: Value): Send {
  let at = e;
  for (;;) {
    const from = sendOf(timeline, at.payload.made_from, at.seq);
    const old = fieldsOf(from, part).get(key);
    if (!from || !old || !same(old[1], value)) return at;
    at = from;
  }
}

/**
 * The rows of a message with content, or undefined for a message with none. With `base` each field
 * that is not the same gets its mark. A removed field keeps its place in the order of the names.
 */
export function contentView(
  timeline: Timeline,
  seq: number,
  base?: number,
): ContentView | undefined {
  const e = sendAt(timeline, seq);
  if (!e?.payload.content) return undefined;
  const old = base === undefined ? undefined : sendAt(timeline, base);
  const { name: nameOf } = specNames(timeline.spec);
  const rows = PARTS.flatMap((part) => {
    const now = fieldsOf(e, part);
    const then = fieldsOf(old, part);
    return [...new Set([...now.keys(), ...then.keys()])]
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
      .flatMap((key): FieldRow[] => {
        const is = now.get(key);
        const was = then.get(key);
        const shown = is ?? was;
        const owner = is ? e : old;
        if (!shown || !owner) return [];
        const [name, value] = shown;
        let mark: Mark | undefined;
        if (!is) mark = 'removed';
        else if (old && !was) mark = 'added';
        else if (was && !same(is[1], was[1])) mark = 'changed';
        const source = setBy(timeline, owner, part, key, value);
        return [
          {
            key: `${part}-${key}`,
            part,
            name,
            field: fieldView(value),
            ...(mark && { mark }),
            ...(mark === 'changed' && was && { before: fieldView(was[1]).text }),
            actor: nameOf(source.actor),
            step: timeline.stepOfSeq[source.seq] ?? 0,
          },
        ];
      });
  });
  return { format: e.payload.content.format, rows };
}
