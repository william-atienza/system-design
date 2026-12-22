// The route (LSN-5): every step is a stop on one line, grouped under the name of its part. For
// assistive technology and the keyboard it is one slider, a native range that covers the line; the
// stops are pointer targets only and are hidden from it. A stop's state is its size and shape as
// well as its colour. State is set with attributes, and the style sheet moves it by `transform`
// and `opacity`.
import type { Player } from '../player/player.ts';

export interface Route {
  readonly element: HTMLElement;
  readonly slider: HTMLInputElement;
  /** Draw the stops of the loaded lesson. */
  build(): void;
  sync(): void;
  /** Watch the width of the line, or stop: only a route in the document has a width. */
  readonly watch: (on: boolean) => void;
}

/** The name of a part on the route: its id in words. */
const partName = (part: string): string => (part === 'when-not' ? 'when not' : part);

export function createRoute(
  doc: Document,
  player: Player,
  titleOf: (index: number) => string | undefined,
  seek: (position: number) => void,
): Route {
  const element = doc.createElement('div');
  element.setAttribute('class', 'ls-route');
  const slider = doc.createElement('input');
  for (const [key, value] of [
    ['type', 'range'],
    ['class', 'ls-scrubber'],
    ['data-control', 'scrubber'],
    ['aria-label', 'Position'],
    ['min', '0'],
    ['step', '1'],
  ] as const)
    slider.setAttribute(key, value);
  const parts = doc.createElement('div');
  parts.setAttribute('class', 'ls-route-parts');
  parts.setAttribute('aria-hidden', 'true');
  element.appendChild(slider);
  element.appendChild(parts);

  let stops: HTMLElement[] = [];
  let groups: HTMLElement[] = [];
  let shown = -1;

  const build = (): void => {
    parts.textContent = '';
    stops = [];
    groups = [];
    shown = -1;
    const steps = player.lesson?.steps ?? [];
    let line: HTMLElement | null = null;
    let last: string | undefined;
    for (let i = 0; i < player.stepCount; i += 1) {
      const step = steps[i];
      if (line === null || step?.part !== last) {
        last = step?.part;
        const group = doc.createElement('span');
        group.setAttribute('class', 'ls-route-part');
        const name = doc.createElement('span');
        name.setAttribute('class', 'ls-route-name');
        name.textContent = partName(last ?? '');
        line = doc.createElement('span');
        line.setAttribute('class', 'ls-route-line');
        group.appendChild(name);
        group.appendChild(line);
        parts.appendChild(group);
        groups.push(group);
      }
      const stop = doc.createElement('span');
      stop.setAttribute('class', 'ls-stop');
      stop.setAttribute('data-step', String(i));
      if (step?.predict !== undefined) stop.setAttribute('data-ask', '');
      const title = titleOf(i);
      if (title !== undefined) stop.setAttribute('title', title);
      const dot = doc.createElement('span');
      dot.setAttribute('class', 'ls-stop-dot');
      stop.appendChild(dot);
      line.appendChild(stop);
      stops.push(stop);
    }
  };

  const mark = (el: HTMLElement | undefined, at: string | null): void => {
    if (!el || el.getAttribute('data-at') === at) return;
    if (at === null) el.removeAttribute('data-at');
    else el.setAttribute('data-at', at);
  };

  const sync = (): void => {
    const count = player.stepCount;
    const position = player.position;
    slider.setAttribute('max', String(count));
    slider.value = String(position);
    const title = position > 0 ? titleOf(position - 1) : undefined;
    slider.setAttribute(
      'aria-valuetext',
      `Step ${String(position)} of ${String(count)}${title === undefined ? '' : `: ${title}`}`,
    );
    // The current stop is the step the card shows: the one in progress, else the last completed.
    const now = Math.max(0, player.shownStep);
    stops.forEach((stop, i) => {
      mark(stop, i < now ? 'done' : i === now ? 'now' : null);
    });
    const current = stops[now];
    for (const group of groups) mark(group, current && group.contains(current) ? 'now' : null);
    if (now === shown || !current) return;
    shown = now;
    follow();
  };

  // On a narrow screen the line scrolls inside itself, never the page, and keeps the current stop
  // in view. The places are read after a layout, never in the middle of a step (#188); null while
  // the line fits.
  let places: readonly number[] | null = null;
  const follow = (): void => {
    if (places) element.scrollLeft = places[shown] ?? 0;
  };
  const host: { ResizeObserver?: typeof ResizeObserver } = globalThis;
  const observer =
    host.ResizeObserver &&
    new host.ResizeObserver(() => {
      const width = element.clientWidth;
      places =
        element.scrollWidth > width
          ? stops.map((stop) => stop.offsetLeft + stop.offsetWidth / 2 - width / 2)
          : null;
      follow();
    });
  const watch = (on: boolean): void => {
    observer?.disconnect();
    if (!on) return;
    observer?.observe(element);
    observer?.observe(parts);
  };

  element.addEventListener('click', (event) => {
    let node = event.target as Element | null;
    while (node && node !== element && node.getAttribute('data-step') === null) {
      node = node.parentElement;
    }
    const step = node?.getAttribute('data-step') ?? null;
    if (step !== null) seek(Number(step) + 1);
  });

  return { element, slider, build, sync, watch };
}
