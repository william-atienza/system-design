// The timeline controller (P0-27): builds the track once per trace and, as the player moves,
// changes only attributes: the band and the playhead by `transform`, a mark's phase, the counters
// by text replacement (once per step). Scrubbing starts no timer. Selecting a mark seeks the
// player and focuses the related node (TL-11). Listeners sit on the timeline's own container,
// inside the player element.
import { formatMs } from '../format-ms.ts';
import { formatAmount } from '../money.ts';
import type { Player } from '../player/player.ts';
import { build, type PatchDocument } from '../render/svg/patch.ts';
import {
  GUTTER,
  TRACK_WIDTH,
  TRACK_MIN_WIDTH,
  computeTimeline,
  type Mark,
  type TimelineModel,
} from './layout.ts';
import { trackTree } from './view.ts';

export interface TimelineOptions {
  readonly document: Document & PatchDocument;
  readonly host: HTMLElement;
  readonly player: Player;
  /** The scene sprite's id prefix (the renderer's default is `ls-`). */
  readonly spritePrefix?: string;
  /** Move focus to a scene node (the element looks it up in the scene). */
  readonly focusNode?: (id: string) => void;
  readonly onSelect?: (detail: { readonly seq: number; readonly id: string }) => void;
  /** Open the transcript. With it, the note on events left out of the track is a button; without
   * it, the note is plain text (nothing there to open). */
  readonly onTranscript?: () => void;
  /** The narrow layout's media query (TL-14, under 768 px the strip replaces the track). The
   * default is `matchMedia(NARROW_QUERY)` where the host has it; tests pass their own. */
  readonly narrow?: NarrowQuery | null;
}

/** The part of a MediaQueryList the timeline uses. */
export interface NarrowQuery {
  readonly matches: boolean;
  addEventListener(type: 'change', listener: () => void): void;
  removeEventListener(type: 'change', listener: () => void): void;
}

/** The width below which the track is hidden and the strip shows (timeline.css). */
export const NARROW_QUERY = '(max-width: 767px)';

export interface Timeline {
  readonly element: HTMLElement;
  readonly model: TimelineModel | null;
  /** Select the mark's event: seek past its step and focus its node. */
  select(id: string): void;
  /**
   * Move focus to a mark without seeking (P1-22): the mark in the track, its button in the strip
   * under 768 px (else the first one, else the region), or the toggle when the track is collapsed.
   * False when the timeline has no such mark.
   */
  focusMark(id: string): boolean;
  /** Select by event: the mark of that event, or just seek past its step when it has none. */
  selectEvent(seq: number): void;
  sync(): void;
  destroy(): void;
}

/** The position (steps completed) that a click at track x asks for, or 0 left of the lanes. */
export function positionAtX(model: TimelineModel, x: number): number {
  if (x <= GUTTER) return 0;
  for (const s of model.steps) if (x <= s.x1) return s.index + 1;
  return model.steps.length;
}

const METRICS = ['elapsed', 'resends', 'messages', 'moved'] as const;
const METRIC_LABEL: Readonly<Record<(typeof METRICS)[number], string>> = {
  elapsed: 'Simulated time',
  resends: 'Retries',
  messages: 'Messages sent',
  moved: 'Money moved',
};

export function mountTimeline(options: TimelineOptions): Timeline {
  const { document: doc, host, player } = options;
  const prefix = options.spritePrefix ?? 'ls-';
  const root = doc.createElement('section');
  root.setAttribute('class', 'ls-timeline');
  root.setAttribute('aria-label', 'Timeline');
  root.setAttribute('data-open', 'true');
  root.setAttribute('hidden', '');

  const toggle = doc.createElement('button');
  toggle.setAttribute('type', 'button');
  toggle.setAttribute('class', 'ls-button ls-tl-toggle');
  toggle.setAttribute('aria-expanded', 'true');
  toggle.textContent = 'Hide timeline';
  root.appendChild(toggle);

  const body = doc.createElement('div');
  body.setAttribute('class', 'ls-tl-body');
  root.appendChild(body);
  const track = doc.createElement('div');
  track.setAttribute('class', 'ls-tl-track');
  body.appendChild(track);

  // TL-13: four counters at the right end, in the amount type role.
  const metrics = doc.createElement('dl');
  metrics.setAttribute('class', 'ls-tl-metrics');
  const metricEls = new Map<string, Element>();
  const metricWraps = new Map<string, Element>();
  for (const key of METRICS) {
    const wrap = doc.createElement('div');
    const dt = doc.createElement('dt');
    dt.textContent = METRIC_LABEL[key];
    const dd = doc.createElement('dd');
    dd.setAttribute('data-metric', key);
    wrap.appendChild(dt);
    wrap.appendChild(dd);
    metrics.appendChild(wrap);
    metricEls.set(key, dd);
    metricWraps.set(key, wrap);
  }
  body.appendChild(metrics);

  // TL-14: below 768 px the track gives way to a strip of the current step's marks.
  const strip = doc.createElement('ul');
  strip.setAttribute('class', 'ls-tl-strip');
  strip.setAttribute('aria-label', 'Marks of the current step');
  root.appendChild(strip);

  // Events left out of the track are said in words, never dropped silently.
  const more = doc.createElement('div');
  more.setAttribute('class', 'ls-tl-more');
  root.appendChild(more);

  host.appendChild(root);

  let model: TimelineModel | null = null;
  let ids = new Map<string, Element>();
  let svg: Element | null = null;
  let shown = -1;
  let position = -1;
  let selected: string | null = null;
  /** The mark that is the track's one tab stop (roving tabindex). */
  let rove: string | null = null;
  let drawnWidth = 0;

  const marksOf = (): readonly Mark[] => model?.marks ?? [];

  /** The strip's mark buttons, in order. */
  let stripButtons: HTMLElement[] = [];
  const drawStrip = (): void => {
    // Redrawing replaces the buttons: focus on one goes back to the new button for the same
    // mark, else the first button, else the timeline region, never to <body> (2.4.3, 2.4.7).
    const active = doc.activeElement;
    const hadFocus = isInside(active, strip);
    const focusedMark = hadFocus ? markIdOf(active) : null;
    strip.textContent = '';
    stripButtons = [];
    let count = 0;
    for (const m of marksOf()) {
      // A bar belongs to the step it starts in and the step it ends in.
      if (m.step !== shown && !(m.kind === 'bar' && m.endStep === shown)) continue;
      count += 1;
      const li = doc.createElement('li');
      const b = doc.createElement('button');
      b.setAttribute('type', 'button');
      b.setAttribute('class', 'ls-button ls-tl-strip-mark');
      b.setAttribute('data-mark', m.id);
      b.textContent = m.name;
      li.appendChild(b);
      strip.appendChild(li);
      stripButtons.push(b);
    }
    if (count === 0 && model) {
      const li = doc.createElement('li');
      li.setAttribute('class', 'ls-tl-strip-empty');
      li.textContent = 'No marks in this step';
      strip.appendChild(li);
    }
    if (!hadFocus) return;
    const target =
      stripButtons.find((b) => b.getAttribute('data-mark') === focusedMark) ?? stripButtons[0];
    if (target) target.focus();
    else focusRegion();
  };

  const drawMore = (): void => {
    more.textContent = '';
    const n = model?.truncated ?? 0;
    if (n === 0) return;
    const text = `${String(n)} more ${n === 1 ? 'mark' : 'marks'} not on the track`;
    const open = options.onTranscript;
    if (open) {
      const b = doc.createElement('button');
      b.setAttribute('type', 'button');
      b.setAttribute('class', 'ls-button ls-tl-more-button');
      b.textContent = `${text}, listed in the transcript`;
      b.addEventListener('click', open);
      more.appendChild(b);
    } else {
      const p = doc.createElement('p');
      p.setAttribute('class', 'ls-tl-more-note');
      p.textContent = text;
      more.appendChild(p);
    }
  };

  const activeMark = (): string | null => {
    const all = marksOf();
    if (rove !== null && all.some((m) => m.id === rove)) return rove;
    if (selected !== null) return selected;
    return (all.find((m) => m.step === shown) ?? all[0])?.id ?? null;
  };

  const phaseOf = (m: Mark, p: number): string => {
    if (p <= m.step) return 'future';
    if (m.kind !== 'bar') return 'done';
    return m.endStep !== null && m.endStep < p ? 'done' : 'active';
  };

  const drawMetrics = (p: number): void => {
    const c = model?.counters[p];
    if (!c) return;
    const set = (key: string, text: string): void => {
      const el = metricEls.get(key);
      if (el && el.textContent !== text) el.textContent = text;
    };
    set('elapsed', formatMs(c.elapsed));
    set('resends', String(c.resends));
    // TL-13: the resend counter is shown only once a request has been sent again.
    const wrap = metricWraps.get('resends');
    if (c.resends >= 1) wrap?.removeAttribute('hidden');
    else wrap?.setAttribute('hidden', '');
    set('messages', String(c.messages));
    // One total per currency, never mixed.
    set('moved', c.moved.length === 0 ? 'none' : c.moved.map((m) => formatAmount(m)).join(', '));
  };

  const update = (): void => {
    if (!model) return;
    const p = player.position;
    const span = model.steps[Math.min(shown, model.steps.length - 1)];
    if (span) {
      const band = ids.get('band');
      band?.setAttribute(
        'transform',
        `translate(${String(span.x0)} 0) scale(${String(Math.max(1, span.x1 - span.x0))} 1)`,
      );
      // Aligned with the band: its left edge before a step plays, its right edge after.
      const head = ids.get('playhead');
      const at = p > 0 ? (model.steps[p - 1]?.x1 ?? span.x1) : span.x0;
      head?.setAttribute('transform', `translate(${String(at)} 0)`);
    }
    const active = activeMark();
    for (const m of model.marks) {
      const el = ids.get(m.id);
      if (!el) continue;
      const stop = m.id === active ? '0' : '-1';
      if (el.getAttribute('tabindex') !== stop) el.setAttribute('tabindex', stop);
      const phase = phaseOf(m, p);
      if (el.getAttribute('data-phase') !== phase) el.setAttribute('data-phase', phase);
      const current = m.step === shown;
      if ((el.getAttribute('data-current') === 'true') !== current) {
        if (current) el.setAttribute('data-current', 'true');
        else el.removeAttribute('data-current');
      }
      if (m.id === selected) el.setAttribute('aria-current', 'true');
      else if (el.getAttribute('aria-current') !== null) el.removeAttribute('aria-current');
    }
    if (p !== position) drawMetrics(p);
    position = p;
  };

  const fit = (w: number): number =>
    w > 0 ? Math.max(TRACK_MIN_WIDTH, Math.floor(w)) : TRACK_WIDTH;
  /**
   * The track's width as the resize observer last reported it, after a layout. A rebuild at a step
   * (another scenario's marks, #146) reads this and not the DOM: a DOM read there would come after
   * the step's writes and force a style and layout pass in the middle of the step (#188).
   */
  let observed: number | null = null;
  const measure = (): number => observed ?? fit(track.getBoundingClientRect().width);

  /** Lay the track out at its measured width: one user unit is one pixel. `fresh` starts over. */
  const rebuild = (fresh = true): void => {
    // A rebuild replaces the marks: focus that was on one goes to the same stop in the new track.
    const focused = svg !== null && isInside(doc.activeElement, svg);
    svg?.remove();
    svg = null;
    model = null;
    const timeline = player.timeline;
    if (!timeline) {
      root.setAttribute('hidden', '');
      drawMore();
      return;
    }
    drawnWidth = measure();
    model = computeTimeline(timeline, drawnWidth);
    const built = build(doc, trackTree(model, prefix));
    svg = built.root;
    ids = built.ids;
    track.appendChild(svg);
    root.removeAttribute('hidden');
    if (fresh) {
      selected = null;
      rove = null;
      shown = Math.max(0, player.position - 1);
    }
    position = -1;
    drawStrip();
    drawMore();
    update();
    if (focused) {
      const id = activeMark();
      if (id !== null) (ids.get(id) as HTMLElement | undefined)?.focus();
    }
  };

  const resize = (entries?: readonly ResizeObserverEntry[]): void => {
    // An observer that reports no size makes the next measure read the DOM.
    const entry = entries?.[entries.length - 1];
    observed = entry ? fit(entry.borderBoxSize[0]?.inlineSize ?? entry.contentRect.width) : null;
    if (!player.timeline || Math.abs(measure() - drawnWidth) < 1) return;
    rebuild(false);
  };
  const host_: { ResizeObserver?: typeof ResizeObserver } = globalThis;
  const observer = host_.ResizeObserver ? new host_.ResizeObserver(resize) : null;
  observer?.observe(track);

  const show = (index: number): void => {
    if (index !== shown) {
      shown = index;
      drawStrip();
    }
    update();
  };

  const select = (id: string): void => {
    const m = marksOf().find((x) => x.id === id);
    if (!m) return;
    selected = id;
    rove = id;
    const count = player.stepCount;
    try {
      player.seek(Math.min(count, m.step + 1));
    } catch {
      return;
    }
    update();
    if (m.node !== null) options.focusNode?.(m.node);
    options.onSelect?.({ seq: m.seq, id });
  };

  const markIdOf = (target: unknown): string | null => {
    let node = target as Element | null;
    while (node) {
      const id = node.getAttribute('data-seq') === null ? null : node.getAttribute('data-id');
      if (id !== null) return id;
      const strip = node.getAttribute('data-mark');
      if (strip !== null) return strip;
      node = node.parentElement;
    }
    return null;
  };

  const isInside = (target: Element | null, ancestor: Element): boolean => {
    for (let n = target; n; n = n.parentElement) if (n === ancestor) return true;
    return false;
  };

  const onClick = (event: Event): void => {
    const id = markIdOf(event.target);
    if (id !== null) {
      select(id);
      return;
    }
    // A click on the track itself moves the playhead (TL-10): no dragging needed.
    if (!model || !svg || !isInside(event.target as Element | null, svg)) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;
    const x = (((event as MouseEvent).clientX - rect.left) / rect.width) * model.width;
    try {
      player.seek(positionAtX(model, x));
    } catch {
      /* a position the player refuses changes nothing */
    }
  };

  const MOVES = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];

  /** Roving focus along the marks in trace order; the keys are the track's, not the transport's. */
  const moveFocus = (e: KeyboardEvent, id: string): void => {
    const all = marksOf();
    const at = all.findIndex((m) => m.id === id);
    if (at < 0) return;
    const last = all.length - 1;
    const to =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? last
          : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
            ? Math.max(0, at - 1)
            : Math.min(last, at + 1);
    const next = all[to];
    if (!next) return;
    e.preventDefault();
    e.stopPropagation();
    rove = next.id;
    update();
    (ids.get(next.id) as HTMLElement | undefined)?.focus();
  };

  const onKey = (event: Event): void => {
    const e = event as KeyboardEvent;
    const id = markIdOf(e.target);
    if (id === null) return;
    const inTrack = svg !== null && isInside(e.target as Element | null, svg);
    if (inTrack && MOVES.includes(e.key)) {
      moveFocus(e, id);
      return;
    }
    if (e.key !== 'Enter' && e.key !== ' ') return;
    // A native <button> in the strip clicks itself on Enter and Space: act once, from the click.
    if ((e.target as Element).tagName.toLowerCase() === 'button') return;
    e.preventDefault();
    // The key is the mark's: it must not also toggle or step the transport.
    e.stopPropagation();
    select(id);
  };

  const onFocusIn = (event: Event): void => {
    const id = markIdOf(event.target);
    if (id !== null && svg !== null && isInside(event.target as Element | null, svg)) rove = id;
  };

  // 2.4.3 and 2.4.7: crossing the 768 px breakpoint hides the track or the strip that holds
  // focus, which would drop it to <body>. Focus goes to the same mark on the other side: the
  // strip's button for the roved mark, or the roved mark in the track (the toggle when the track
  // is collapsed). Under 768 px without that button it goes to the first one, else the region.
  /** Where focus was in the timeline: kept because the browser may move it before `change`. */
  let lastFocus: { readonly where: 'track' | 'strip'; readonly id: string | null } | null = null;
  const focusPlace = (target: Element | null): typeof lastFocus => {
    if (svg !== null && isInside(target, svg)) return { where: 'track', id: markIdOf(target) };
    // The collapse toggle is the track's side too: it is hidden under 768 px.
    if (target === toggle) return { where: 'track', id: null };
    if (isInside(target, strip)) return { where: 'strip', id: markIdOf(target) };
    return null;
  };
  const focusRegion = (): void => {
    root.setAttribute('tabindex', '-1');
    root.focus();
  };
  const onBreakpoint = (): void => {
    const active = doc.activeElement;
    // Focus already on <body> (or nowhere) may have been dropped by the hidden side: use the
    // last place it had in the timeline. Focus on another control is left alone.
    const dropped = active === null || active === doc.body;
    const was = dropped ? lastFocus : focusPlace(active);
    if (!was || !model) return;
    const narrowNow = narrow?.matches === true;
    if (narrowNow === (was.where === 'strip')) return;
    if (narrowNow) {
      const target =
        stripButtons.find((b) => b.getAttribute('data-mark') === was.id) ?? stripButtons[0];
      if (target) target.focus();
      else focusRegion();
    } else {
      if (root.getAttribute('data-open') === 'false') {
        toggle.focus();
        return;
      }
      if (was.id !== null && ids.has(was.id)) rove = was.id;
      update();
      // A strip button names a mark, and every mark is drawn in the track: there is always one.
      const id = activeMark();
      const target = id === null ? undefined : ids.get(id);
      (target as HTMLElement | undefined)?.focus();
    }
  };
  const onFocusTrack = (event: Event): void => {
    lastFocus = focusPlace(event.target as Element | null);
  };
  const onFocusOut = (event: Event): void => {
    // Focus that moves to another control outside the timeline is no longer the timeline's. A
    // null relatedTarget is kept: Chromium fires it when CSS hides the focused side, before the
    // media query's `change`, and that is exactly the place `change` must restore.
    const to = (event as FocusEvent).relatedTarget as Element | null;
    if (to !== null && !isInside(to, root)) lastFocus = null;
  };
  const narrow =
    options.narrow !== undefined
      ? options.narrow
      : typeof matchMedia === 'function'
        ? matchMedia(NARROW_QUERY)
        : null;
  narrow?.addEventListener('change', onBreakpoint);

  const onToggle = (): void => {
    const open = root.getAttribute('data-open') !== 'true';
    root.setAttribute('data-open', open ? 'true' : 'false');
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle.textContent = open ? 'Hide timeline' : 'Show timeline';
  };

  root.addEventListener('click', onClick);
  root.addEventListener('keydown', onKey);
  root.addEventListener('focusin', onFocusIn);
  root.addEventListener('focusin', onFocusTrack);
  root.addEventListener('focusout', onFocusOut);
  toggle.addEventListener('click', onToggle);

  const unsubscribe = [
    player.on('load', () => {
      rebuild();
    }),
    // Another scenario's trace has other marks (#146). rebuild() keeps focus in the track.
    player.on('design', () => {
      rebuild();
    }),
    player.on('seek', () => {
      show(Math.max(0, player.position - 1));
    }),
    player.on('step-start', ({ index }) => {
      show(index);
    }),
    player.on('step-complete', ({ index }) => {
      show(index);
    }),
  ];
  if (player.timeline) rebuild();

  return {
    element: root,
    get model() {
      return model;
    },
    select,
    focusMark(id) {
      if (!marksOf().some((m) => m.id === id)) return false;
      if (root.getAttribute('data-open') === 'false') {
        toggle.focus();
        return true;
      }
      if (narrow?.matches === true) {
        // The strip lists one step's marks: show the step of this mark, so its button exists and
        // Enter on it is the way back to the bar.
        const m = marksOf().find((x) => x.id === id);
        if (m) show(m.step);
        const target =
          stripButtons.find((b) => b.getAttribute('data-mark') === id) ?? stripButtons[0];
        if (target) target.focus();
        else focusRegion();
        return true;
      }
      rove = id;
      update();
      (ids.get(id) as HTMLElement | undefined)?.focus();
      return true;
    },
    selectEvent(seq) {
      const m = marksOf().find((x) => x.seq === seq);
      if (m) {
        select(m.id);
        return;
      }
      const step = player.timeline?.stepOfSeq[seq];
      if (step === undefined) return;
      try {
        player.seek(Math.min(player.stepCount, step + 1));
      } catch {
        /* a position the player refuses changes nothing */
      }
    },
    sync: update,
    destroy() {
      root.removeEventListener('click', onClick);
      root.removeEventListener('keydown', onKey);
      root.removeEventListener('focusin', onFocusIn);
      root.removeEventListener('focusin', onFocusTrack);
      root.removeEventListener('focusout', onFocusOut);
      narrow?.removeEventListener('change', onBreakpoint);
      observer?.disconnect();
      for (const u of unsubscribe) u();
      root.remove();
    },
  };
}
