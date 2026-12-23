// What the hop list and the money meter read from a trace (P1-153; LSN-8, LSN-9, TL-13). No DOM,
// so test/hops.test.ts runs it in Node. `upto` counts the events played.
import type { CheckedTrace, TraceEvent } from '@sda/player/core';

/**
 * The messages sent, oldest first. A redelivery adds none. `end` is the time to the first receive,
 * `'lost'` for a drop, or `'air'` (in flight) while there is no receive or drop yet.
 */
export const hopsAt = (messages: CheckedTrace['messages'], upto: number) =>
  [...messages.values()]
    .filter((m) => m.sendSeq < upto)
    .map((m) => ({
      seq: m.sendSeq,
      end:
        (m.endSeq ?? upto) < upto
          ? m.endKind === 'drop'
            ? ('lost' as const)
            : (m.endT as number) - m.sendT
          : ('air' as const),
    }));

/** Money moved per currency (LSN-9): the debits of each entry but the opening one. */
export const movedAt = (events: readonly TraceEvent[], upto?: number): Record<string, bigint> => {
  const sums: Record<string, bigint> = {};
  for (const e of events.slice(0, upto))
    if (e.kind === 'post-entry' && e.payload.side === 'Dr' && e.payload.transfer !== 'opening') {
      const { currency, minor } = e.payload.amount;
      sums[currency] = (sums[currency] ?? 0n) + BigInt(minor);
    }
  return sums;
};
