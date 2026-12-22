// The hop list and the run meters (P1-153; LSN-8, LSN-9; markup: components/Hops.astro). Both are
// read from the current trace, up to the steps completed, so a seek back shortens them. The meters
// count as TL-13 does (hops-model.ts). No timer: a change shows in the next frame of the document
// timeline, never in the commit frame of the scene (#188). Text by textContent, bars by an SVG
// attribute (MOT-20).
// The code is short on purpose: PERF-8 gives this script a ceiling.
import { EASING, MOTION, formatAmount, formatMs, packetLabel, parseMoney } from '@sda/player/core';
import type { TraceEvent } from '@sda/player/core';
import type { SdPlayerElement } from '@sda/player/element';
import { hopsAt, movedAt } from './hops-model.ts';

type Send = Extract<TraceEvent, { kind: 'send' }>;

const box = document.querySelector<HTMLElement>('[data-hops]');
const el = document.querySelector<SdPlayerElement>('[data-state="ready"] sd-player');

if (box && el) {
  const p = el.player;
  const all = (s: string): NodeListOf<HTMLElement> => box.querySelectorAll(s);
  const rows = all('[data-row]');
  // Four texts for each row, then the three meter numbers.
  const texts = all('[data-t]');
  const bars = all('rect');
  let last = 0;

  const money = (minor: bigint | string, currency: string): string =>
    formatAmount(parseMoney(String(minor), currency));
  const set = (i: number, value: unknown): boolean => {
    const node = texts[i] as Element;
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
    const still = p.motion === 'reduce';

    rows.forEach((row, i) => {
      const n = count - i;
      const hop = hops[n - 1];
      row.hidden = !hop;
      if (!hop) return;
      const { actor, edge, payload } = events[hop.seq] as Send;
      const { amount } = payload;
      [
        String(n).padStart(2, '0'),
        `${name(actor)} → ${name(spec.edges.find((x) => x.id === edge)?.to)}`,
        packetLabel(payload.op) +
          (amount && 'minor' in amount ? ` ${money(amount.minor, amount.currency)}` : ''),
        typeof hop.end === 'number' ? formatMs(hop.end) : box.dataset[hop.end],
      ].forEach((value, k) => {
        set(i * 4 + k, value);
      });
      row.toggleAttribute('data-lost', hop.end === 'lost');
      // M14: a new row fades in and drops 6 px; reduced motion only fades.
      if (n > last)
        row.animate(
          { opacity: [0, 1], ...(still ? {} : { transform: ['translateY(-6px)', 'none'] }) },
          still ? MOTION.instant : { duration: MOTION.quick, easing: EASING.arrive },
        );
    });
    last = count;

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
      if (set(20 + i, values[i]))
        (texts[20 + i] as Element).animate({ opacity: [0, 1] }, MOTION.instant);
      // LSN-9: the bar is a cut in every motion mode.
      (bars[i] as Element).setAttribute('transform', `scale(${String(to)} 1)`);
    });
  };

  // An empty animation ends at the next frame of the timeline.
  const later = (): void => {
    void el.animate([], 1).finished.then(render);
  };
  for (const type of ['load', 'seek', 'design', 'step-complete'])
    el.addEventListener(`sd-${type}`, later);
  render();
  box.hidden = false;
}
