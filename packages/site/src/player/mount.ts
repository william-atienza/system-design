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
//   scenario (#167), and the notice shows in the mount's polite live region. No control calls it
//   yet: the fault deck (P1-23) will. It is the `rerun` of the ready event's detail.
// - Ready only when everything loaded (#143): the card text is built and the player loaded before
//   the mount says `ready`. On any failure the mount says `failed`, the player and its controls
//   are hidden (site.css) and the "could not load" line shows; the static steps below the player
//   still tell the story.
import {
  cardContent,
  rerunOrDefault,
  WasmLoader,
  type CompiledLesson,
  type Rerun,
  type RunRequest,
  type SdPlayerElement,
  type Trace,
} from '@sda/player';

/** The event a mount dispatches on its wrapper once the player shows the first frame. */
export const READY_EVENT = 'sda-player-ready';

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

/** A re-run of the default scenario, at its own seed or at `seed` (a decimal string). */
export type RerunFn = (seed?: string) => Promise<Rerun>;

/** The run request of the lesson's `scenario`. A fault with no parameters sends none. */
export function requestOf(lesson: CompiledLesson, scenario: string, seed?: string): RunRequest {
  const s = lesson.scenarios.find((x) => x.id === scenario);
  if (s === undefined) throw new Error(`no scenario ${scenario}`);
  const faults = (s.faults ?? []).map(({ params, ...fault }) =>
    params === undefined || Object.keys(params).length === 0 ? fault : { ...fault, params },
  );
  return {
    model: s.model,
    scenario: s.id,
    seed: seed ?? s.seed,
    ...(s.params === undefined ? {} : { params: s.params }),
    ...(faults.length === 0 ? {} : { faults }),
  };
}

/**
 * The mount's re-run, or undefined when the page names no module bundle (the home hero). The
 * default trace and `scenarios` are what the page loaded: a fallback plays them again, so each
 * part keeps its own scenario (#167).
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
  return async (seed) => {
    const request = requestOf(lesson, scenario, seed);
    const result = await rerunOrDefault((r) => loader.run(src, r), request, trace);
    const shown = result.source === 'wasm' ? result.trace : trace;
    player.load({ lesson, trace: shown, scenarios });
    const text = result.source === 'wasm' ? '' : result.notice;
    // The same notice again is not announced again (#121).
    if (notice && notice.textContent !== text) notice.textContent = text;
    return result;
  };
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
