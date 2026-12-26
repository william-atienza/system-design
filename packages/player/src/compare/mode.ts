// Compare mode (P1-24): two designs of the lesson side by side, on one clock and one transport bar.
// Side A is the element's own player; side B is a second player core with its own scene and
// invariant bar. Both play the lesson's steps, each on its design's run, so the steps line up by
// marker (designs.ts) and the shared transport, card and timeline keep working. The layout follows
// CMP-2 at two widths, and the document order is the visual order in each (CMP-11): side by side
// from 768 px, then the deck, then the strip; below that, tabs that show one scene at a time, the
// deck, then a summary (the strip and both bars). The scene camera gives both scenes one view (CAM-12).
//
// Nothing is bound on the page: listeners sit on the element, its parts and one media-query list.
// No timer and no animation frame: the clock waits on frames of a FrameQueue (clock.ts).
import { make as element, type Attributes } from '../icon.ts';
import { STEP_FRAMES, FrameQueue, inFrame } from '../player/frames.ts';
import { Player } from '../player/player.ts';
import { driverFor, motionOf, type SdPlayerElement } from '../element.ts';
import { createSvgRenderer, sceneScale } from '../render/svg/renderer.ts';
import { gaugeWords, mountInvariantBar } from '../invariant-bar/bar.ts';
import { mountLive } from '../a11y/live.ts';
import type { Trace } from '../types/index.ts';
import { compareDesigns, defaultPair, type CompareDesign } from './designs.ts';
import { hasEnded, stripRows } from './strip.ts';
import { linkClock } from './clock.ts';

export interface Compare {
  readonly on: boolean;
  /** Side B's player core while compare mode is on. */
  readonly side: Player | null;
  /** Turn compare mode on or off (with no argument, the other way); true when it changed. */
  toggle(on?: boolean): boolean;
  /** Show `scenario` on side `k`; the other side's design swaps in, never a pair of one (CMP-1). */
  choose(k: 0 | 1, scenario: string): void;
}

let ids = 0;

/**
 * `region` is an empty polite live region that is in the page before this call. A screen reader can
 * miss a text that comes together with its region. Without it, this makes one.
 */
export function mountCompare(host: SdPlayerElement, region: HTMLElement | null = null): Compare {
  const doc = host.ownerDocument;
  const a = host.player;
  // The parts of compare mode are parts of the stage card, which then spans the shell (CMP-2).
  const stage = host.stage ?? host;
  const make = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    cls = '',
    attributes: Attributes = {},
    text = '',
  ): HTMLElementTagNameMap[K] => element(doc, tag, { class: cls, ...attributes }, text);
  const id = `ls-cmp-${String((ids += 1))}`;
  let pair: [string, string] = ['', ''];
  let side: Player | null = null;
  /** The traces the page loaded, kept while compare mode shows other runs. */
  let saved: readonly Trace[] = [];
  let unlink: (() => void) | null = null;
  let stop: (() => void) | null = null;
  let own = false;
  let shown = 0;

  const designs = (): CompareDesign[] => {
    const list = side ? saved : a.traces;
    return compareDesigns(a.lesson).filter((d) => list.some((t) => t.scenario === d.scenario));
  };
  const status = region ?? make('div', 'ls-sr-only', { role: 'status' });
  if (!region) host.append(status);

  const sides = ['a', 'b'].map((s, k) => {
    const section = make('section', 'ls-cmp-side', { 'data-side': s, id: id + s });
    const select = make('select', 'ls-cmp-select', { 'aria-label': `Design ${s.toUpperCase()}` });
    select.addEventListener('change', () => {
      api.choose(k as 0 | 1, select.value);
    });
    const tab = make('button', 'ls-cmp-tab', { type: 'button', 'aria-controls': section.id });
    tab.addEventListener('click', () => {
      show(k);
    });
    // CMP-13: whether the run has ended at the step in view. A sign (compare.css) and a word.
    const mark = make('span', 'ls-cmp-mark');
    return {
      section,
      select,
      tab,
      mark,
      bar: null as HTMLElement | null,
      scene: null as Element | null,
    };
  });
  const [x, y] = sides as [(typeof sides)[0], (typeof sides)[0]];
  // Below 768 px one scene shows at a time; a pressed button says which (CMP-2 "tabs").
  const tabs = make('div', 'ls-cmp-tabs');
  tabs.append(x.tab, y.tab);
  const summary = make('div', 'ls-cmp-summary');
  const strip = make('table', 'ls-cmp-strip');
  const caption = strip.createCaption();
  const head = strip.createTHead().insertRow();
  const rows = strip.createTBody();

  const mid = matchMedia('(min-width: 768px)');
  const kind = (): string => (mid.matches ? 'wide' : 'tabs');

  const show = (k: number): void => {
    shown = k;
    const tabbed = kind() === 'tabs';
    sides.forEach((s, i) => {
      s.tab.setAttribute('aria-pressed', String(i === k));
      s.section.hidden = tabbed && i !== k;
    });
  };

  /** Put the parts in the document order of the current layout; focus stays where it was. */
  const arrange = (): void => {
    const focus = doc.activeElement;
    const tabbed = kind() === 'tabs';
    host.setAttribute('data-compare', kind());
    for (const s of sides) {
      s.section.append(
        ...[s.select, tabbed ? null : s.bar, s.scene].filter((n): n is Element => n !== null),
      );
    }
    // The scenes and the deck come first, in one view. What sums up the two runs comes after.
    stage.prepend(x.section, y.section);
    if (tabbed) {
      summary.append(strip, ...[x.bar, y.bar].filter((n): n is HTMLElement => n !== null));
      stage.prepend(tabs);
      stage.append(summary);
    } else {
      summary.remove();
      tabs.remove();
      stage.append(strip);
    }
    show(shown);
    if (focus instanceof HTMLElement && focus !== doc.activeElement) focus.focus();
  };

  /** The names on everything that names a side: regions, tabs, bars, scenes, the strip. */
  const fill = (): void => {
    const list = designs();
    const names = pair.map((p) => list.find((d) => d.scenario === p)?.name ?? p);
    caption.textContent = `Compare: ${names.join(' and ')}`;
    head.replaceChildren(
      ...['', ...names, 'Differ\u00adence'].map((t) => make('th', '', { scope: 'col' }, t)),
    );
    sides.forEach((s, k) => {
      const name = names[k] ?? '';
      head.cells[k + 1]?.append(' ', s.mark);
      s.section.setAttribute('aria-label', name);
      s.tab.textContent = name;
      s.bar?.setAttribute('aria-label', `Invariants: ${name}`);
      s.scene?.setAttribute('aria-label', `Scene area: ${name}`);
      s.select.value = pair[k] ?? '';
    });
  };

  const update = (): void => {
    const [ta, tb] = [a.timeline, side?.timeline];
    if (!ta || !tb || !side) return;
    const { position } = side;
    [ta, tb].forEach((t, k) => {
      const mark = sides[k]?.mark;
      const ended = hasEnded(t, position);
      // It changes one time or two in a run: the other steps write nothing.
      if (!mark || mark.dataset['ended'] === String(ended)) return;
      mark.dataset['ended'] = String(ended);
      mark.textContent = ended ? 'Ended' : 'Not ended';
    });
    rows.replaceChildren(
      ...stripRows(ta, tb, position).map((r) => {
        const tr = make('tr');
        tr.append(make('th', '', { scope: 'row' }, r.label));
        for (const v of [r.a, r.b, r.diff]) tr.insertCell().textContent = v;
        return tr;
      }),
    );
  };

  /** Load both sides on the runs of the pair at A's position; the clock links them. */
  const load = (b: Player): void => {
    const [ta, tb] = pair.map((p) => saved.find((t) => t.scenario === p));
    if (!ta || !tb) return;
    const position = a.position;
    unlink?.();
    own = true;
    try {
      a.load({ lesson: a.lesson, trace: ta });
      b.load({ lesson: a.lesson, trace: tb });
      a.seek(Math.min(position, a.stepCount));
      b.seek(a.position);
    } finally {
      own = false;
    }
    unlink = linkClock(a, b);
    fill();
    update();
  };

  const enter = (): boolean => {
    const list = designs();
    if (list.length < 2 || !a.timeline) return false;
    saved = a.traces;
    pair = defaultPair(a.lesson, list, Math.max(0, a.position - 1));
    for (const s of sides)
      s.select.replaceChildren(
        ...list.map((d) => make('option', '', { value: d.scenario }, d.name)),
      );
    x.bar = stage.querySelector(':scope > .ls-inv-bar');
    x.scene = stage.querySelector(':scope > .ls-scene-scroll');
    // The scene camera moves the two scenes as one (CAM-12); `data-camera` makes this its viewport.
    const scene = (y.scene = make('div', 'ls-scene-scroll', { role: 'group', 'data-camera': '' }));
    const motion = motionOf(host);
    const b = (side = new Player({ driver: driverFor(motion), motion }));
    const renderer = createSvgRenderer({
      document: doc,
      host: scene,
      label: `Scene: ${a.lesson?.title ?? ''}`,
    });
    // CMP-5: the same scale as side A, which follows the width of its own viewport (element.ts).
    const fit = new ResizeObserver(() => {
      renderer.setScale(sceneScale(x.scene?.clientWidth ?? scene.clientWidth));
    });
    fit.observe(scene);
    b.setRenderer(renderer);
    const queue = new FrameQueue();
    const late = inFrame(b, queue, STEP_FRAMES.bar);
    const bar = x.bar
      ? mountInvariantBar({ document: doc, host: y.section, player: late, words: gaugeWords(host) })
      : null;
    y.bar = bar?.element ?? null;
    // Side B's violations, said once each and beginning with its design (live.ts, CMP-9). The
    // step itself is said once, by side A: B's polite region is not on the page.
    const live =
      host.getAttribute('a11y') === 'off'
        ? null
        : mountLive({ document: doc, host, player: b, content: () => undefined });
    live?.polite.remove();
    const offs = [
      late.on('step-complete', update),
      late.on('seek', update),
      // A load compare mode did not make (a re-run at another seed) ends compare mode: the page's
      // new runs stay on side A.
      a.on('load', () => {
        if (!own) leave(false);
      }),
    ];
    mid.addEventListener('change', arrange);
    stop = () => {
      for (const f of offs) f();
      mid.removeEventListener('change', arrange);
      live?.destroy();
      bar?.destroy();
      fit.disconnect();
      b.destroy();
      queue.flush();
    };
    shown = 0;
    load(b);
    arrange();
    // CMP-2: the two scenes and the deck show together.
    stage.scrollIntoView();
    return true;
  };

  /** Leave compare mode; with `restore`, side A plays the page's runs again at its position. */
  const leave = (restore: boolean): void => {
    unlink?.();
    stop?.();
    unlink = stop = side = null;
    for (const n of [x.section, y.section, summary, tabs, strip]) n.remove();
    x.scene?.setAttribute('aria-label', 'Scene area');
    x.bar?.setAttribute('aria-label', 'Invariants');
    stage.prepend(...[x.bar, x.scene].filter((n): n is Element => n !== null));
    // The next time makes a new scene box: a side has three parts, one for each row (compare.css).
    y.scene?.remove();
    y.bar = y.scene = null;
    host.removeAttribute('data-compare');
    const [trace, ...scenarios] = saved;
    if (restore && trace) {
      const position = a.position;
      a.load({ lesson: a.lesson, trace, scenarios });
      a.seek(Math.min(position, a.stepCount));
    }
    tell();
  };

  const tell = (): void => {
    status.textContent = side ? `Compare mode on. ${caption.textContent}.` : 'Compare mode off.';
    host.dispatchEvent(new CustomEvent('sd-compare', { bubbles: true }));
  };

  const api: Compare = {
    get on() {
      return side !== null;
    },
    get side() {
      return side;
    },
    toggle(on = !side) {
      if (on === !!side || (on && !enter())) return false;
      if (on) tell();
      else leave(true);
      return true;
    },
    choose(k, scenario) {
      if (!side || pair[k] === scenario || !designs().some((d) => d.scenario === scenario)) return;
      if (pair[1 - k] === scenario) pair[1 - k] = pair[k];
      pair[k] = scenario;
      load(side);
      tell();
    },
  };
  host.compare = api;
  host.onCompareKey = () => api.toggle();
  return api;
}
