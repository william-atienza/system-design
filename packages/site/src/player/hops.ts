// The hop list and the run meters (P1-153; LSN-8, LSN-9; markup: components/Hops.astro). Both are
// read from the current trace, up to the steps completed, so a seek back shortens them. The meters
// count as TL-13 does. No timer: a change shows in the next frame of the document timeline, never
// in the commit frame of the scene (#188). Text by textContent, bars by an SVG attribute (MOT-20).
// The code is short on purpose: PERF-8 gives this script a ceiling.
import { EASING, MOTION, formatAmount, packetLabel, parseMoney } from '@sda/player/core';
import type { TraceEvent } from '@sda/player/core';
import type { SdPlayerElement } from '@sda/player/element';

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
  const shares = [0, 0, 0];
  let last = 0;

  const ms = (t: number): string => `${t.toLocaleString('en').replace(',', '\u202f')} ms`;
  const money = (minor: bigint, currency: string): string =>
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
    const hops = [...checked.messages.values()].filter((m) => m.sendSeq < upto);
    const count = hops.length;
    const still = p.motion === 'reduce';

    rows.forEach((row, i) => {
      const n = count - i;
      const hop = hops[n - 1];
      row.hidden = !hop;
      if (!hop) return;
      const { actor, edge, payload, t } = events[hop.sendSeq] as Send;
      const { amount } = payload;
      const done = (hop.endSeq ?? upto) < upto;
      const lost = done && hop.endKind === 'drop';
      [
        String(n).padStart(2, '0'),
        `${name(actor)} → ${name(spec.edges.find((x) => x.id === edge)?.to)}`,
        packetLabel(payload.op) +
          (amount && 'minor' in amount
            ? ` ${formatAmount(parseMoney(amount.minor, amount.currency))}`
            : ''),
        box.dataset[lost ? 'lost' : 'air'],
      ].forEach((value, k) => {
        set(i * 4 + k, k > 2 && done && !lost ? ms((hop.endT as number) - t) : value);
      });
      row.toggleAttribute('data-lost', lost);
      // M14: a new row fades in and drops 6 px; reduced motion only fades.
      if (n > last)
        row.animate(
          { opacity: [0, 1], ...(still ? {} : { translate: ['0 -6px', '0'] }) },
          still ? MOTION.instant : { duration: MOTION.quick, easing: EASING.arrive },
        );
    });
    last = count;

    // Money moved per currency (TL-13: the debits), in the first `to` events.
    const moved = (to: number): Record<string, bigint> => {
      const sums: Record<string, bigint> = {};
      for (const e of events.slice(0, to))
        if (e.kind === 'post-entry' && e.payload.side === 'Dr') {
          const { currency, minor } = e.payload.amount;
          sums[currency] = (sums[currency] ?? 0n) + BigInt(minor);
        }
      return sums;
    };
    const now = moved(upto);
    const whole = Object.entries(moved(events.length));
    const [currency, total] = whole[0] ?? ['', 1n];
    const time = events[upto - 1]?.t ?? 0;
    const values = [ms(time), count, whole.map(([c]) => money(now[c] ?? 0n, c)).join(', ') || 0];
    [
      time / (events.at(-1)?.t || 1),
      count / (checked.messages.size || 1),
      Number(now[currency] ?? 0n) / Number(total),
    ].forEach((to, i) => {
      // MOT-9: a number crossfades and never counts.
      if (set(20 + i, values[i]))
        (texts[20 + i] as Element).animate({ opacity: [0, 1] }, MOTION.instant);
      const from = shares[i] as number;
      shares[i] = to;
      const bar = bars[i] as Element;
      bar.setAttribute('transform', `scale(${String(to)} 1)`);
      // A cut in compare mode too: with two scenes, this animation breaks the frame row.
      if (!still && to !== from && !el.hasAttribute('data-compare'))
        bar.animate(
          { transform: [`scaleX(${String(from)})`, `scaleX(${String(to)})`] },
          MOTION.settle,
        );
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
