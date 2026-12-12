// The browser side of LessonPlayer.astro (P0-30 follow-up). For every `[data-player-mount]` on the
// page it reads the compiled lesson and its traces from the mount's data attributes, loads them
// into <sd-player> and gives the card its text with cardContent (P0-82). On a lesson page each
// part plays its own scenario's trace (#146): `data-scenarios` holds the traces besides the
// default one, and the player picks the trace of each step.
//
// - No request: the data is in the page, so the first frame never waits on the network, and the
//   script has no fetch() or other load with a variable target (`pnpm csp:check`).
// - No HTML sink: JSON.parse only, and the player sets every string with textContent, so Trusted
//   Types (P0-51) need no new policy.
// - Re-run (#145): a lesson page's mount names its module bundle and the bundle's SHA-384 digest
//   (`data-wasm-src`, `data-wasm-integrity`, written by the build). `rerun` runs the default
//   scenario through the WASM loader, which fetches the bundle on first use and compiles it only
//   if the digest matches. On any failure the default trace plays again, with every part's
//   scenario (#167), and the notice shows in the mount's polite live region. It is the `rerun` of
//   the ready event's detail.
// - Seed and URL state (P1-23, docs/url-state.md): a seed re-runs every scenario the steps use
//   and replaces all their traces at once, so the lesson keeps one story on one seed. The control
//   (seed.ts) and the page's fragment both call `rerun`. The fragment is hostile input: it is
//   parsed by the player's strict parser, checked against the lesson, and never reaches the DOM
//   except as fixed sentences. A lesson with no module reference has no re-run: its control is
//   disabled with the reason, and its authored traces play.
// - Compare mode (P1-24): a lesson with two designs or more (`data-compare`, data.ts) gets compare
//   mode, its toggle button and key C (wireCompare).
// - Ready only when everything loaded (#143): the card text is built and the player loaded before
//   the mount says `ready`. On any failure the mount says `failed`, the player and its controls
//   are hidden (site.css) and the "could not load" line shows; the static steps below the player
//   still tell the story.
import {
  cardContent,
  formatFragment,
  rerunLesson,
  WasmLoader,
  type CompiledLesson,
  mountCompare,
  mountFaultDeck,
  type FaultDeck,
  type SdPlayerElement,
  type Trace,
  type UrlState,
} from '@sda/player';
import { mountSeedControl, startupOf, type RerunFn, type SeedControl } from './seed.ts';

/** The event a mount dispatches on its wrapper once the player shows the first frame. */
export const READY_EVENT = 'sda-player-ready';
/**
 * The event a mount dispatches after each re-run, with `{ source, seed, text }`: `text` is the
 * module's own bytes for the default scenario (empty when the default run was kept).
 */
export const RERUN_EVENT = 'sda-player-rerun';

/**
 * JSON.parse with a shape check: an object with the array `key`, or with `list`, an array of
 * such objects.
 */
function parse(text: string, key: string, list = false): unknown {
  const value: unknown = JSON.parse(text);
  const ok = (v: unknown): boolean =>
    typeof v === 'object' && v !== null && Array.isArray((v as Record<string, unknown>)[key]);
  if (list ? !Array.isArray(value) || !value.every(ok) : !ok(value)) {
    throw new Error(`bad ${key} data`);
  }
  return value;
}

const SVG = 'http://www.w3.org/2000/svg';
/** The id of the drawn sprite: one per page, however many players it has. */
export const SPRITE_ID = 'ls-sprite';
/** What a sprite may hold (P0-07 build.mjs SHAPES and ROOT_ATTRS): nothing else is drawn. */
const SHAPES: Readonly<Record<string, readonly string[]>> = {
  path: ['d'],
  circle: ['cx', 'cy', 'r'],
  ellipse: ['cx', 'cy', 'rx', 'ry'],
  rect: ['x', 'y', 'width', 'height', 'rx'],
};
const ROOT = ['viewBox', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin'];

type SpriteData = {
  root: Record<string, string>;
  symbols: [string, string, [string, Record<string, string>][]][];
};

/**
 * Draws the P0-07 icon sprite into the page once (#153), with the player's `ls-` id prefix, from
 * the mount's `data-sprite`. createElementNS and setAttribute only, and only the shapes and
 * attributes of the sprite builder's allow-list: no HTML sink, no inline style.
 */
export function drawSprite(doc: Document, text: string | undefined): void {
  if (text === undefined || doc.getElementById(SPRITE_ID)) return;
  const data = JSON.parse(text) as SpriteData;
  const svg = doc.createElementNS(SVG, 'svg');
  svg.setAttribute('id', SPRITE_ID);
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'ls-sprite');
  for (const [id, title, shapes] of data.symbols) {
    const symbol = doc.createElementNS(SVG, 'symbol');
    symbol.setAttribute('id', `ls-${id}`);
    for (const name of ROOT) {
      const value = data.root[name];
      if (value !== undefined) symbol.setAttribute(name, value);
    }
    const t = doc.createElementNS(SVG, 'title');
    t.textContent = title;
    symbol.appendChild(t);
    for (const [tag, attrs] of shapes) {
      // Own keys only: a tag such as `constructor` or `__proto__` is not a shape.
      const allowed = Object.hasOwn(SHAPES, tag) ? SHAPES[tag] : undefined;
      if (!allowed) continue;
      const shape = doc.createElementNS(SVG, tag);
      for (const name of allowed) {
        const value = attrs[name];
        if (value !== undefined) shape.setAttribute(name, value);
      }
      symbol.appendChild(shape);
    }
    svg.appendChild(symbol);
  }
  doc.body.prepend(svg);
}

/**
 * The mount's re-run, or undefined when the page names no module bundle (the home hero, and
 * every lesson but those in RERUN_LESSONS). The default trace and `scenarios` are what the page
 * loaded: a fallback plays them again, so each part keeps its own scenario (#167).
 */
function rerunOf(
  root: HTMLElement,
  player: SdPlayerElement,
  lesson: CompiledLesson,
  trace: Trace,
  scenarios: readonly Trace[],
): RerunFn | undefined {
  const { wasmSrc: src, wasmIntegrity: integrity, scenario } = root.dataset;
  if (src === undefined || integrity === undefined || scenario === undefined) return undefined;
  const loader = new WasmLoader({
    url: () => src,
    digest: () => integrity,
    origin: root.ownerDocument.location.origin,
  });
  const notice = root.querySelector('[data-player-notice]');
  // A later re-run wins: the result of an earlier one that lands after it is dropped.
  let latest = 0;
  return async (seed, more = {}) => {
    const mine = (latest += 1);
    const state: UrlState = { ...more, ...(seed === undefined ? {} : { seed }) };
    const result = await rerunLesson({
      run: (r) => loader.run(src, r),
      lesson,
      scenario,
      state,
      played: { trace, scenarios },
    });
    if (mine !== latest) return result;
    player.load({ lesson, trace: result.trace, scenarios: result.scenarios });
    const text = result.source === 'wasm' ? '' : result.notice;
    // The same notice again is not announced again (#121).
    if (notice && notice.textContent !== text) notice.textContent = text;
    root.dispatchEvent(
      new CustomEvent(RERUN_EVENT, {
        bubbles: true,
        detail: {
          source: result.source,
          seed: state.seed ?? null,
          text: result.source === 'wasm' ? result.text : '',
        },
      }),
    );
    return result;
  };
}

/** The fault kind labels the page rendered, as data; anything that is not a string map is empty. */
function parseKinds(text: string | undefined): Record<string, string> {
  try {
    const value: unknown = JSON.parse(text ?? '{}');
    if (typeof value !== 'object' || value === null) return {};
    return Object.fromEntries(
      Object.entries(value).filter((e): e is [string, string] => typeof e[1] === 'string'),
    );
  } catch {
    return {};
  }
}

/** The seed the lesson's default scenario is authored with. */
function authoredSeed(lesson: CompiledLesson, scenario: string | undefined): string {
  return lesson.scenarios.find((s) => s.id === scenario)?.seed ?? '0';
}

/**
 * The fault deck of a lesson page (P1-23 slice 2). It lists the faults the lesson declares for the
 * scenario of the step in view; a toggle re-runs that scenario at the page's seed, keeps the step
 * in view, and writes the fragment through the seed control. Without a re-run (no module, no
 * WebAssembly) it stays disabled, with its reason on the page. Key `F` is heard by the player
 * element only, so it opens the deck only while the player has focus.
 */
function wireDeck(
  root: HTMLElement,
  element: SdPlayerElement,
  lesson: CompiledLesson,
  rerun: RerunFn | undefined,
  control: SeedControl | undefined,
  wasm: boolean,
): FaultDeck | undefined {
  const section = root.querySelector<HTMLElement>('[data-fault-deck]');
  if (!section) return undefined;
  const { dataset } = section;
  const note = section.querySelector('[data-deck-note]');
  if (rerun === undefined || control === undefined || dataset['hasModule'] !== 'true' || !wasm) {
    if (note && dataset['hasModule'] === 'true') note.textContent = dataset['msgBrowser'] ?? '';
    return undefined;
  }
  const { player } = element;
  const deck = mountFaultDeck({
    root: section,
    lesson,
    labels: {
      fault: dataset['msgFault'] ?? '',
      kinds: parseKinds(dataset['msgKinds']),
      none: dataset['msgNone'] ?? '',
      busy: dataset['msgBusy'] ?? '',
      failed: dataset['msgFailed'] ?? '',
      done: dataset['msgDone'] ?? '',
      noFaults: dataset['msgNoFaults'] ?? '',
      check: dataset['msgCheck'] ?? '',
    },
    scenario: () => {
      const index = Math.max(0, Math.min(player.position, player.stepCount) - 1);
      return player.timelineAt(index)?.checked.trace.scenario ?? null;
    },
    state: () => control.state,
    summary: (scenario) => {
      for (let i = 0; i < player.stepCount; i += 1) {
        const run = player.timelineAt(i)?.checked.trace;
        if (run?.scenario !== scenario) continue;
        const last = run.events.findLast((e) => e.kind === 'invariant');
        return {
          events: run.events.length,
          invariant:
            last?.kind === 'invariant'
              ? { id: last.payload.id, status: last.payload.status }
              : null,
        };
      }
      return null;
    },
    // The page's re-run goes through the seed control, which keeps the latest request only. A
    // new run starts at the first step, paused (FLT-7): load() does that, so nothing seeks back.
    apply: (scenario, faults) =>
      new Promise((resolve) => {
        const { seed } = control.state;
        const target: UrlState = { ...(seed === undefined ? {} : { seed }), scenario, faults };
        control.apply(target, (shown) => {
          if (shown) {
            root.ownerDocument.defaultView?.history.replaceState(
              null,
              '',
              `#${formatFragment(target)}`,
            );
          }
          resolve(shown);
        });
      }),
  });
  if (!deck) return undefined;
  section.querySelector<HTMLButtonElement>('[data-deck-toggle]')?.removeAttribute('disabled');
  if (note) note.textContent = dataset['msgHelp'] ?? '';
  for (const type of ['sd-load', 'sd-seek', 'sd-step-complete']) {
    element.addEventListener(type, () => {
      deck.refresh();
    });
  }
  element.onFaultsKey = () => deck.toggleOpen();
  return deck;
}

/**
 * The seed control and the fragment of a lesson page. The first frame never waits on this: it
 * runs after the mount is ready, and a failure leaves the authored traces playing.
 */
function wireSeed(
  root: HTMLElement,
  element: SdPlayerElement,
  lesson: CompiledLesson,
  rerun: RerunFn | undefined,
  scenario: string | undefined,
): void {
  const doc = root.ownerDocument;
  const form = root.querySelector<HTMLFormElement>('[data-seed-control]');
  // Only a lesson page has the control; the home hero reads no fragment.
  if (!form) return;
  const notice = root.querySelector('[data-player-notice]');
  const wasm = typeof WebAssembly === 'object';
  const canRerun = rerun !== undefined && scenario !== undefined && wasm;
  const control = mountSeedControl(
    form,
    { rerun, authoredSeed: authoredSeed(lesson, scenario), wasm },
    (fragment) => {
      doc.defaultView?.history.replaceState(null, '', `#${fragment}`);
    },
  );
  const deck = wireDeck(root, element, lesson, rerun, control, wasm);
  const show = (text: string): void => {
    if (notice && notice.textContent !== text) notice.textContent = text;
  };
  // The run on screen is derived from the fragment, every time: no fragment, a step anchor or a
  // refused fragment is the default authored run, and a refused one adds its fixed sentence.
  const apply = (initial: boolean): void => {
    let start = startupOf(doc.location.hash, lesson, scenario ?? '', canRerun);
    if (start.kind === 'none') {
      if (initial) return;
      start = { kind: 'run', state: {} };
    }
    const text = start.kind === 'notice' ? start.text : '';
    if (control === undefined) {
      if (text) show(text);
      return;
    }
    deck?.release();
    control.apply(start.kind === 'run' ? start.state : {}, (shown) => {
      if (text || shown) show(text);
      deck?.refresh();
    });
  };
  apply(true);
  // A link pasted into the same tab only changes the fragment: read it the same way.
  doc.defaultView?.addEventListener('hashchange', () => {
    apply(false);
  });
}

/**
 * Compare mode (P1-24) on a lesson with two designs or more: the page's toggle button and key C,
 * which works while the player has focus. The button says whether it is on (`aria-pressed`).
 */
function wireCompare(root: HTMLElement, element: SdPlayerElement): void {
  const compare = mountCompare(element);
  const button = root.querySelector<HTMLButtonElement>('[data-compare-toggle]');
  if (!button) return;
  button.disabled = false;
  button.addEventListener('click', () => {
    compare.toggle();
  });
  element.addEventListener('sd-compare', () => {
    button.setAttribute('aria-pressed', String(compare.on));
  });
}

/** Loads one mount's lesson and traces into its <sd-player>. */
export function mountPlayer(root: HTMLElement): SdPlayerElement {
  const player = root.querySelector<SdPlayerElement>('sd-player');
  const { lesson: lessonText, trace: traceText, scenarios: scenariosText } = root.dataset;
  if (!player || lessonText === undefined || traceText === undefined) {
    throw new Error('incomplete player mount');
  }
  const lesson = parse(lessonText, 'steps') as CompiledLesson;
  const trace = parse(traceText, 'events') as Trace;
  const scenarios =
    scenariosText === undefined ? [] : (parse(scenariosText, 'events', true) as Trace[]);
  const content = cardContent(lesson, root.dataset.lang);
  drawSprite(root.ownerDocument, root.dataset.sprite);
  player.load({ lesson, trace, scenarios });
  player.loadContent(content);
  root.querySelector('.player-fallback')?.remove();
  root.dataset.state = 'ready';
  const rerun = rerunOf(root, player, lesson, trace, scenarios);
  root.dispatchEvent(new CustomEvent(READY_EVENT, { bubbles: true, detail: { player, rerun } }));
  wireSeed(root, player, lesson, rerun, root.dataset.scenario);
  if (root.dataset.compare !== undefined) wireCompare(root, player);
  return player;
}

for (const root of document.querySelectorAll<HTMLElement>('[data-player-mount]')) {
  try {
    mountPlayer(root);
  } catch (error: unknown) {
    root.dataset.state = 'failed';
    root.querySelector('[data-player-error]')?.removeAttribute('hidden');
    console.error('player:', error);
  }
}
