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
// - This is the core only (P0-84): the mount, the sprite and the card text. Everything a page
//   uses beside it is its own plain script, which the page emits only where it is used, so a page
//   pays for nothing it does not use: re-run, seed, fragment and fault deck (rerun.ts, pages whose
//   lesson names a module), the "cannot change the runs" notice (no-rerun.ts, the other lesson pages)
//   and compare mode (compare.ts, lessons with two designs or more). They run after this script,
//   once the mount says `ready`, so the first frame never waits on them. Compare mode itself and the
//   payload inspector load with `import()` at the first press (ADR-014).
// - Ready only when everything loaded (#143): the card text is built and the player loaded before
//   the mount says `ready`. On any failure the mount says `failed`, the player and its controls
//   are hidden (site.css) and the "did not load" line shows; the static steps below the player
//   still tell the story.
import { defineSdPlayer, type SdPlayerElement } from '@sda/player/element';
import { cardContent } from '@sda/player/card';
import type { CompiledLesson, Trace } from '@sda/player/core';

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
  image: ['href', 'x', 'y', 'width', 'height'],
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
  const stages = root.dataset.stages;
  const labels = stages === undefined ? undefined : (JSON.parse(stages) as Record<string, string>);
  const content = cardContent(lesson, root.dataset.lang, labels);
  drawSprite(root.ownerDocument, root.dataset.sprite);
  player.load({ lesson, trace, scenarios });
  player.loadContent(content);
  root.querySelector('.player-fallback')?.remove();
  // The page's own entries of the "More" menu (LSN-6), in the page's order.
  for (const entry of root.querySelectorAll<HTMLElement>('[data-menu]')) {
    entry.hidden = false;
    player.menu?.append(entry);
  }
  root.dataset.state = 'ready';
  root.dispatchEvent(new CustomEvent(READY_EVENT, { bubbles: true, detail: { player } }));
  return player;
}

defineSdPlayer();
for (const root of document.querySelectorAll<HTMLElement>('[data-player-mount]')) {
  try {
    mountPlayer(root);
  } catch (error: unknown) {
    root.dataset.state = 'failed';
    root.querySelector('[data-player-error]')?.removeAttribute('hidden');
    console.error('player:', error);
  }
}
