// The invariant bar (P1-22; INV-1 to INV-13): one row for each of one to four invariants above the
// scene, with an icon, the label, a value line and a gauge. A violation reads as money, or as a
// quantity with its unit. It follows the player's events and reads the timeline; it stores nothing
// but the nodes it draws. It owns no live region: the assertive announcement is the accessibility
// layer's, once per violation (A11Y-17 to A11Y-19). No timer, no HTML sink, no inline style: the
// gauge moves with Element.animate (MOT-20). It is a factory, so compare mode mounts one per design.
import { flag, make, makeSvg, type Content } from '../icon.ts';
import { iconNode } from '../icon.ts';
import type { Player } from '../player/player.ts';
import { EASING, MOTION } from '../scheduler/motion.ts';
import type { Bound } from './quantity.ts';
import { barState, type BarItem, type BarStatus } from './state.ts';

export interface InvariantBarOptions {
  readonly document: Document;
  readonly host: HTMLElement;
  readonly player: Player;
  /** The accessible name of the bar. Two bars on a page need two names. */
  readonly label?: string;
  /** The words of the gauge (INV-12), in the page's language. */
  readonly words?: GaugeWords;
}

/** The word at the gauge's mark for each bound, and the labels of the two ends of the track. */
export type GaugeWords = Readonly<Record<Bound | 'from' | 'to', string>>;

/** The gauge words of a player element: the page writes them as attributes, from its strings. */
export const gaugeWords = (el: Element): GaugeWords => ({
  exact: el.getAttribute('data-gauge-exact') ?? '',
  'at-most': el.getAttribute('data-gauge-at-most') ?? '',
  from: el.getAttribute('data-gauge-from') ?? '',
  to: el.getAttribute('data-gauge-to') ?? '',
});

export interface InvariantBar {
  readonly element: HTMLElement;
  sync(): void;
  destroy(): void;
}

/** INV-4: the shape carries the state, with the word beside it; the colour repeats it. */
const ICON: Readonly<Record<BarStatus, readonly [name: string, path: string]>> = {
  holds: ['tick', 'M5 12.5l4.5 4.5L19 7.5'],
  violated: ['cross', 'M6 6l12 12M18 6L6 18'],
  unknown: ['dash', 'M6 12h12'],
};

interface Row {
  readonly element: HTMLElement;
  draw(item: BarItem): void;
}

let counter = 0;

export function mountInvariantBar(options: InvariantBarOptions): InvariantBar {
  const { document: doc, host, player } = options;
  const id = `ls-inv-${String((counter += 1))}`;
  const span = (cls: string, content?: Content): HTMLElement => make(doc, 'span', cls, content);

  const list = make(doc, 'ul', 'ls-inv-list');
  const more = make(doc, 'p', 'ls-inv-more');
  const root = make(
    doc,
    'section',
    {
      class: 'ls-inv-bar',
      'aria-label': options.label ?? 'Invariants',
      'data-state': 'unknown',
      hidden: '',
    },
    [list, more],
  );
  host.prepend(root);

  /**
   * Move one half of a gauge: a scale along the track, or a cut in reduced motion (INV-12). The
   * SVG attribute holds the value, so nothing animates at rest or in reduced motion (A11Y-1).
   */
  const mover = (el: Element): ((to: number) => void) => {
    let at = 0;
    return (to) => {
      if (to === at) return;
      el.setAttribute('transform', `scale(${String(to)} 1)`);
      if (typeof el.animate === 'function' && !el.closest('[data-motion="reduce"]'))
        el.animate(
          [{ transform: `scaleX(${String(at)})` }, { transform: `scaleX(${String(to)})` }],
          {
            duration: MOTION.settle,
            easing: EASING.travel,
          },
        );
      at = to;
    };
  };

  const createGauge = (index: number): { element: HTMLElement; draw(item: BarItem): void } => {
    const word = span('ls-gauge-word');
    // The part over the expected value: a 45 degree hatch, so it never reads by colour alone.
    const hatch = `${id}-hatch-${String(index)}`;
    const whole = { width: '100%', height: '100%' };
    const box = { width: '50%', height: '100%', transform: 'scale(0 1)' };
    const fill = makeSvg(doc, 'rect', { ...box, class: 'ls-gauge-fill' });
    const over = makeSvg(doc, 'rect', { ...box, class: 'ls-gauge-over', fill: `url(#${hatch})` });
    const pattern = makeSvg(
      doc,
      'pattern',
      {
        id: hatch,
        width: '6',
        height: '6',
        patternUnits: 'userSpaceOnUse',
        patternTransform: 'rotate(45)',
      },
      [makeSvg(doc, 'rect', { width: '4', height: '6' })],
    );
    // The half over the mark has a viewport of its own that starts there, so its scale does too.
    const half = makeSvg(doc, 'svg', { x: '50%', ...whole }, [pattern, over]);
    const element = make(doc, 'span', { class: 'ls-gauge', 'aria-hidden': 'true' }, [
      span('ls-gauge-end', options.words?.from ?? ''),
      word,
      span('ls-gauge-end', options.words?.to ?? ''),
      span('ls-gauge-track', [makeSvg(doc, 'svg', whole, [fill, half]), span('ls-gauge-mark')]),
    ]);
    const moveFill = mover(fill);
    const moveOver = mover(over);
    return {
      element,
      draw({ gauge, bound }) {
        word.textContent = options.words?.[bound] ?? '';
        flag(element, 'hidden', !gauge);
        moveFill(gauge?.[0] ?? 0);
        moveOver(gauge?.[1] ?? 0);
      },
    };
  };

  /** The value line, with each amount whole when it wraps. */
  const valueLine = (item: BarItem): HTMLElement => {
    const value = span('ls-inv-value');
    let from = 0;
    for (const text of item.keep) {
      const at = item.line.indexOf(text, from);
      if (at < 0) continue;
      value.appendChild(doc.createTextNode(item.line.slice(from, at)));
      value.appendChild(span('ls-inv-amount', text));
      from = at + text.length;
    }
    value.appendChild(doc.createTextNode(item.line.slice(from)));
    return value;
  };

  const createRow = (index: number): Row => {
    const icon = span('ls-inv-icon');
    const label = span('ls-inv-label');
    const text = span('ls-inv-text', [label]);
    const gauge = createGauge(index);
    const element = make(doc, 'li', 'ls-inv', [icon, text, gauge.element]);
    let value: HTMLElement | null = null;
    let line = '';
    let status = '';
    return {
      element,
      draw(item) {
        element.setAttribute('data-id', item.id);
        if (label.textContent !== item.label) label.textContent = item.label;
        if (item.status !== status) {
          status = item.status;
          element.setAttribute('data-status', status);
          const [name, path] = ICON[item.status];
          icon.textContent = '';
          icon.appendChild(iconNode(doc, name, path, 14));
        }
        // A new line is a new node, so the style sheet fades it in once (INV-7).
        if (item.line !== line || !value) {
          line = item.line;
          value?.remove();
          value = valueLine(item);
          text.appendChild(value);
        }
        gauge.draw(item);
      },
    };
  };

  let rows: Row[] = [];
  /** Draw the bar at the player's position, or once the events before `applied` have occurred. */
  const show = (applied?: number): void => {
    const timeline = player.timeline;
    const { items, more: rest } = timeline
      ? barState(timeline, player.position, applied)
      : { items: [], more: 0 };
    flag(root, 'hidden', items.length === 0);
    if (rows.length !== items.length) {
      list.textContent = '';
      rows = items.map((_, i) => createRow(i));
      for (const row of rows) list.appendChild(row.element);
      // INV-2: two rows can stand side by side. An attribute costs less than `:has()` in the sheet.
      flag(list, 'data-pair', rows.length === 2);
    }
    items.forEach((item, i) => rows[i]?.draw(item));
    more.textContent =
      rest === 0
        ? ''
        : `${String(rest)} more ${rest === 1 ? 'invariant is' : 'invariants are'} not on the bar`;
    root.setAttribute(
      'data-state',
      items.some((i) => i.status === 'violated')
        ? 'violated'
        : items.every((i) => i.status === 'holds')
          ? 'holds'
          : 'unknown',
    );
  };

  const draw = (): void => {
    show();
  };

  const unsubscribe = [
    player.on('load', draw),
    player.on('seek', draw),
    player.on('step-complete', draw),
    // The next step may play another run: its rows must not keep the last run's violation.
    player.on('design', draw),
    // A check changes at its event. The end of the step draws it again, for a step that has no clock.
    player.on('step-start', ({ index }) => {
      for (const i of player.timeline?.steps[index]?.intents ?? [])
        if (i.kind === 'invariant')
          player.at(i.start, () => {
            show(i.seq + 1);
          });
    }),
  ];
  draw();

  return {
    element: root,
    sync: draw,
    destroy() {
      for (const u of unsubscribe) u();
      root.remove();
    },
  };
}
