// Re-run, seed, fragment and fault deck of a lesson page whose lesson names a module bundle (P0-84,
// split out of mount.ts; the page emits this script only there). It runs after mount.ts, for each
// mount that says `ready`, so the first frame never waits on it. A mount that says `failed` is left
// alone, as before.
//
// - Re-run (#145): the mount names its module bundle and the bundle's SHA-384 digest
//   (`data-wasm-src`, `data-wasm-integrity`, written by the build). `rerun` runs the default
//   scenario through the WASM loader, which fetches the bundle on first use and compiles it only
//   if the digest matches. On any failure the default trace plays again, with every part's
//   scenario (#167), and the notice shows in the mount's polite live region. The re-run is the
//   `rerun` of the `sda-player-rerun-ready` event's detail.
// - Seed and URL state (P1-23, docs/url-state.md): a seed re-runs every scenario the steps use
//   and replaces all their traces at once, so the lesson keeps one story on one seed. The control
//   (seed.ts) and the page's fragment both call `rerun`. The fragment is hostile input: it is
//   parsed by the player's strict parser, checked against the lesson, and never reaches the DOM
//   except as fixed sentences.
// - Fault deck (P1-23 slice 2): see wireDeck.
import { formatFragment, rerunLesson, WasmLoader } from '@sda/player/core';
import type { CompiledLesson, Trace, UrlState } from '@sda/player/core';
import type { SdPlayerElement } from '@sda/player/element';
import { mountFaultDeck, type FaultDeck } from '@sda/player/fault-deck';
import { mountSeedControl, startupOf, type RerunFn, type SeedControl } from './seed.ts';

/**
 * The event a mount dispatches after each re-run, with `{ source, seed, text }`: `text` is the
 * module's own bytes for the default scenario (empty when the default run was kept).
 */
export const RERUN_EVENT = 'sda-player-rerun';
/** The event a mount dispatches once this script has wired it, with `{ player, rerun }`. */
export const RERUN_READY_EVENT = 'sda-player-rerun-ready';

/**
 * The mount's re-run, or undefined when the mount names no module bundle. The default trace and
 * `scenarios` are what the page loaded: a fallback plays them again, so each part keeps its own
 * scenario (#167).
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
  const note = root.querySelector('[data-deck-note]');
  const button = root.querySelector<HTMLButtonElement>('[data-deck-toggle]');
  const back = element.controls?.querySelector<HTMLElement>('[data-control="more"]');
  if (!button || !back) return undefined;
  if (rerun === undefined || control === undefined || dataset['hasModule'] !== 'true' || !wasm) {
    if (note && dataset['hasModule'] === 'true') note.textContent = dataset['msgBrowser'] ?? '';
    return undefined;
  }
  const { player } = element;
  const deck = mountFaultDeck({
    root: section,
    button,
    back,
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
  button.disabled = false;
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

/** Wires one ready mount: its re-run, seed control, fragment and fault deck. */
export function mountRerun(root: HTMLElement): void {
  const player = root.querySelector<SdPlayerElement>('sd-player');
  const { lesson: lessonText, trace: traceText, scenarios: scenariosText } = root.dataset;
  if (!player || lessonText === undefined || traceText === undefined) return;
  // The data mount.ts already read and shape-checked: the mount is `ready`.
  const lesson = JSON.parse(lessonText) as CompiledLesson;
  const trace = JSON.parse(traceText) as Trace;
  const scenarios = scenariosText === undefined ? [] : (JSON.parse(scenariosText) as Trace[]);
  const rerun = rerunOf(root, player, lesson, trace, scenarios);
  root.dispatchEvent(
    new CustomEvent(RERUN_READY_EVENT, { bubbles: true, detail: { player, rerun } }),
  );
  wireSeed(root, player, lesson, rerun, root.dataset.scenario);
}

for (const root of document.querySelectorAll<HTMLElement>('[data-player-mount]')) {
  if (root.dataset.state === 'ready') mountRerun(root);
}
