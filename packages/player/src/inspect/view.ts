// What the payload inspector shows of a message (P1-280, INS-13 to INS-19): a pure function of the
// timeline, with no DOM. It reads trace events only, as the state diff and the transcript do, and
// it uses their names and their formatters, so the three cannot disagree. Every value is a plain
// string that the panel sets as text (INS-20).
//
// A message with no `content` shows the five fields and the two flags of its `send` event. The
// fields of a message with `content`, and their marks, are in content.ts (P1-284).
import { specNames } from '../card/state-diff.ts';
import { formatMs } from '../format-ms.ts';
import { applyEvent, thaw } from '../scene/reducer.ts';
import type { Timeline } from '../scheduler/timeline.ts';
import { fieldView } from './content.ts';

/** The fields in the order of the table (INS-17). Each is its own name in the trace. */
export const FIELDS = ['op', 'ref', 'key', 'amount', 'attempt'] as const;
export type FieldId = (typeof FIELDS)[number];

export interface FieldView {
  readonly type: 'text' | 'number' | 'money' | 'rate' | 'quantity' | 'flag' | 'empty';
  /** The value in full, as the reader sees it. */
  readonly text: string;
  /** The value as the trace carries it, when it is not the text that the reader sees. */
  readonly wire?: string;
}

/** What a fault did to the message (INS-14). */
export type FaultTag = 'injected' | 'duplicate' | 'lost';

export interface MessageView {
  /** The seq of its `send` event. */
  readonly seq: number;
  readonly from: string;
  readonly to: string;
  /** By the open requests of the scene (NEP-26). Null on an asynchronous rail, which has neither. */
  readonly kind: 'request' | 'reply' | null;
  /** The simulated send time, such as `2 000 ms`. */
  readonly at: string;
  readonly tags: readonly FaultTag[];
  /** When a lost message was lost. */
  readonly lostAt: string;
  /** The fields that the message carries. The panel says that the others are not in it. */
  readonly fields: Readonly<Partial<Record<FieldId, FieldView>>>;
}

/** The messages that step `index` sends, in trace order. A step with no events sends none. */
export function stepMessages(timeline: Timeline, index: number): MessageView[] {
  const step = timeline.steps[index];
  const frame = timeline.frames[index];
  if (!step || !frame) return [];
  const { trace, messages, unknown } = timeline.checked;
  const { name, edges } = specNames(timeline.spec);
  // The scene itself says if a message is a request or a reply, so the events of the step are
  // applied to a copy of the scene before it.
  const scene = thaw(frame);
  const out: MessageView[] = [];
  for (let seq = step.first; seq < step.end; seq++) {
    const e = trace.events[seq];
    if (!e) continue;
    applyEvent(scene, e, timeline.index, unknown[seq]);
    if (e.kind !== 'send' || unknown[seq]) continue;
    const { msg, op, ref, key, amount, attempt, injected, duplicate_of } = e.payload;
    const shape = scene.messages.get(msg)?.shape;
    const { endKind, endT } = messages.get(msg) ?? {};
    out.push({
      seq,
      from: name(e.actor),
      to: name(edges.get(e.edge)?.to ?? ''),
      kind: shape === 'response' ? 'reply' : shape === 'request' ? shape : null,
      at: formatMs(e.t),
      tags: [
        ...(injected ? (['injected'] as const) : []),
        ...(duplicate_of === undefined ? [] : (['duplicate'] as const)),
        ...(endKind === 'drop' ? (['lost'] as const) : []),
      ],
      lostAt: formatMs(endT ?? 0),
      fields: {
        op: fieldView(op),
        ...(ref === undefined ? {} : { ref: fieldView(ref) }),
        ...(key === undefined ? {} : { key: fieldView(key) }),
        ...(amount && { amount: fieldView(amount) }),
        ...(attempt === undefined ? {} : { attempt: { type: 'number', text: String(attempt) } }),
      },
    });
  }
  return out;
}
