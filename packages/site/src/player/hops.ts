// The hop list and the run meters (P1-153; LSN-8, LSN-9; markup: components/Hops.astro). Both are
// read from the current trace, up to the steps completed, so a seek back shortens them. The meters
// count as TL-13 does (hops-model.ts). No timer and no layout read. A change shows 100 ms after
// its event, after the frames in which the player draws the step (#188). A new message moves one
// row to the top, so the other rows keep their text. Text by textContent, bars by an SVG attribute
// (MOT-20).
// The code is short on purpose: PERF-8 gives this script a ceiling.
import { MOTION, formatAmount, formatMs, packetLabel, parseMoney } from '@sda/player/core';
import type { TraceEvent } from '@sda/player/core';
import type { SdPlayerElement } from '@sda/player/element';
import { hopsAt, movedAt } from './hops-model.ts';

type Send = Extract<TraceEvent, { kind: 'send' }>;

const box = document.querySelector<HTMLElement>('[data-hops]');
const el = document.querySelector<SdPlayerElement>('[data-state="ready"] sd-player');

if (box && el) {
  const p = el.player;
  const list = box.querySelector('ol') as HTMLElement;
  const meters = box.querySelectorAll('.meter-value');
  const bars = box.querySelectorAll('rect');
  let last = 0;

  const money = (minor: bigint | string, currency: string): string =>
    formatAmount(parseMoney(String(minor), currency));
  const set = (node: Element, value: unknown): boolean => {
    const next = String(value);
    if (node.textContent === next) return false;
    node.textContent = next;
    return true;
  };

  const render = (): void => {
    const { checked, steps, spec } = p.timeline as NonNullable<typeof p.timeline>;
    const { events } = checked.trace;
    const name = (id?: string): string => spec.nodes.find((n) => n.id === id)?.name ?? '';
    // The events before `upto` are played.
    const upto = steps[p.position - 1]?.end ?? 0;
    const hops = hopsAt(checked.messages, upto);
    const count = hops.length;

    // Each new message takes the last row (the sixth child is "no message"), so the other rows
    // keep their text. The move starts the row's animation again (hops.css, M14).
    for (; last < count; last++) list.prepend(list.children[4] as Element);
    last = count;

    list.querySelectorAll<HTMLElement>('[data-row]').forEach((row, i) => {
      const n = count - i;
      const hop = hops[n - 1];
      row.hidden = !hop;
      if (!hop) return;
      const { actor, edge, payload } = events[hop.seq] as Send;
      const { amount } = payload;
      const values = [
        String(n).padStart(2, '0'),
        `${name(actor)} → ${name(spec.edges.find((x) => x.id === edge)?.to)}`,
        packetLabel(payload.op) +
          (amount && 'minor' in amount ? ` ${money(amount.minor, amount.currency)}` : ''),
        typeof hop.end === 'number' ? formatMs(hop.end) : box.dataset[hop.end],
      ];
      row.querySelectorAll('[data-t]').forEach((cell, k) => {
        set(cell, values[k]);
      });
      row.toggleAttribute('data-lost', hop.end === 'lost');
    });

    const now = movedAt(events, upto);
    const whole = Object.entries(movedAt(events));
    const [currency, total] = whole[0] ?? ['', 1n];
    const time = events[upto - 1]?.t ?? 0;
    const values = [
      formatMs(time),
      count,
      whole.map(([c]) => money(now[c] ?? 0n, c)).join(', ') || 0,
    ];
    [
      time / (events.at(-1)?.t || 1),
      count / (checked.messages.size || 1),
      Number(now[currency] ?? 0n) / Number(total),
    ].forEach((to, i) => {
      // MOT-9: a number crossfades and never counts.
      const value = meters[i] as Element;
      if (set(value, values[i])) value.animate({ opacity: [0, 1] }, MOTION.instant);
      // LSN-9: the bar is a cut in every motion mode.
      (bars[i] as Element).setAttribute('transform', `scale(${String(to)} 1)`);
    });
  };

  // An empty animation is the clock. Its time is in the delay: an active animation asks for a frame
  // at every refresh, and each frame leaves garbage (#250). The card, the timeline and the bar draw
  // in the first two frames after a step change, and the prefetch starts in the third. There is one
  // clock: a seek to another run gives three events.
  let clock: Animation | undefined;
  const later = (): void => {
    clock?.cancel();
    clock = el.animate([], { delay: 100, duration: 0 });
    clock.onfinish = render;
  };
  for (const type of ['load', 'seek', 'design', 'step-complete'])
    el.addEventListener(`sd-${type}`, later);
  render();
  box.hidden = false;
}
