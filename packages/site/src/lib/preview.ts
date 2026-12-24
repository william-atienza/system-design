// The living previews of the lesson cards (HOME-9, P1-139). The build reads a lesson's own trace
// and makes two things from it: the drawing of the card (shapes with class names) and the CSS that
// moves it. The CSS goes into an external stylesheet through the Vite plugin below, because the
// page's CSP (`style-src 'self'`) refuses a <style> element and a style attribute.
//
// The CSS holds only numbers and names that this file makes from positions in a list (`pv0m1`: the
// second movement of the first card). No text of a lesson or a trace reaches it: a name, an id or
// a label from a trace is never written, so no trace can add a rule (test/preview.test.ts).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Trace } from '../../../player/src/generated/trace-v1.ts';
import { formatAmount, parseMoney } from '../../../player/src/money.ts';
import { EASING } from '../../../player/src/scheduler/motion.ts';
import { publishedLessons, traceFacts } from './home.ts';
import { loadLessons, type SiteLesson } from './lessons.ts';

/** How many packet movements a preview shows (HOME-9). A short run shows the one or two it has. */
export const PREVIEW_MOVES_MIN = 1;
export const PREVIEW_MOVES_MAX = 5;
/** The most stops that have room in a narrow card. */
export const NARROW_STOPS_MAX = 3;
/** The two actors of a lost message are enough for a preview from this number of movements. */
const PAIR_MOVES_MIN = 3;

/** One real message of the trace: from one stop to another, received or lost on the way. */
export interface Move {
  /** Positions in the preview's list of stops. */
  readonly from: number;
  readonly to: number;
  readonly lost: boolean;
  /** The sender waited before this message: the trace has a gap in time here. */
  readonly waited: boolean;
}

/** An actor as a stop on the rail. The name is text of the page, and never of the CSS. */
export interface Stop {
  readonly name: string;
  readonly icon: string;
}

export interface Preview {
  readonly wide: boolean;
  readonly stops: readonly Stop[];
  readonly moves: readonly Move[];
  /** The amount of the card, as "120.00 EUR", or "" when no message of the trace carries one. */
  readonly amount: string;
}

/** The actors of a compiled lesson's scene, in the lesson's order. */
export interface SceneActor {
  readonly id: string;
  readonly name: string;
  readonly icon: string;
}

/** A gap in simulated time that is long enough to read as a wait, in ms. */
const WAIT_MS = 50;

interface Message {
  readonly from: string;
  readonly to: string;
  readonly lost: boolean;
  readonly waited: boolean;
}

/** Every message of the trace that has an end: a receive or a drop. In trace order. */
function messages(trace: Trace): Message[] {
  const edges = new Map(trace.edges.map((e) => [e.id, e]));
  const ends = new Map<string, 'receive' | 'drop'>();
  for (const e of trace.events) {
    if ((e.kind === 'receive' || e.kind === 'drop') && !ends.has(e.payload.msg)) {
      ends.set(e.payload.msg, e.kind);
    }
  }
  const out: Message[] = [];
  let before = 0;
  for (const e of trace.events) {
    if (e.kind === 'send') {
      const edge = edges.get(e.edge);
      const end = ends.get(e.payload.msg);
      if (edge && end) {
        const { from, to } = edge;
        out.push({ from, to, lost: end === 'drop', waited: e.t - before >= WAIT_MS });
      }
    }
    before = e.t;
  }
  return out;
}

/** The messages between the two actors of the first lost one, or all when the run loses none. */
function lostPair(all: readonly Message[]): readonly Message[] {
  const lost = all.find((m) => m.lost);
  if (!lost) return all;
  return all.filter(
    (m) => (m.from === lost.from && m.to === lost.to) || (m.from === lost.to && m.to === lost.from),
  );
}

/**
 * The messages a preview shows. A run that loses a message shows the messages between the two
 * actors of the first lost one: the request, the loss, and what the design does next. A run that
 * loses none shows them all. Of more than five, the ones in the middle are left out, but never the
 * first lost one.
 */
function chosen(trace: Trace): Message[] {
  const all = messages(trace);
  const pair = lostPair(all);
  const pick = pair.length >= PAIR_MOVES_MIN ? pair : all;
  if (pick.length <= PREVIEW_MOVES_MAX) return pick;
  const head = Math.ceil(PREVIEW_MOVES_MAX / 2);
  // The loss is what such a run is about: when it is in the middle, the messages around it stay.
  const at = pick.findIndex((m) => m.lost);
  if (at >= head && at < pick.length - (PREVIEW_MOVES_MAX - head))
    return pick.slice(at - head + 1, at - head + 1 + PREVIEW_MOVES_MAX);
  return [...pick.slice(0, head), ...pick.slice(head - PREVIEW_MOVES_MAX)];
}

const actorsIn = (list: readonly Message[]): Set<string> =>
  new Set(list.flatMap((m) => [m.from, m.to]));

/** The width of a character of a stop's name, and the space at the two sides of a name, in px. */
const NAME_CHAR_WIDTH = 7.2;
const NAME_PADDING = 4;

/** A stop's name for a label. A word joiner keeps an id, such as `w-1`, on one line. */
export const labelOf = (name: string): string => name.replace(/-(?=\d)/g, '-\u2060');

/** Whether a narrow card has room for these stops: few enough, and each word fits its column. */
export function narrowFits(names: readonly string[]): boolean {
  const room = WIDTH.narrow / names.length - NAME_PADDING;
  const words = names.flatMap((name) => name.split(/\s|(?<=-)(?!\d)/));
  return names.length <= NARROW_STOPS_MAX && words.every((w) => w.length * NAME_CHAR_WIDTH <= room);
}

/**
 * The messages of a narrow card. When it has no room for the actors of the chosen ones, it shows
 * the longest part of the run, without a gap, whose actors fit. A part with the first lost message
 * comes first. With no such part it shows the messages between the two actors of the first lost one,
 * or one message.
 */
function chosenNarrow(trace: Trace, actors: readonly SceneActor[]): Message[] {
  const fits = (list: readonly Message[]): boolean => {
    const used = actorsIn(list);
    return narrowFits(actors.filter((a) => used.has(a.id)).map((a) => a.name));
  };
  const pick = chosen(trace);
  if (fits(pick)) return pick;
  const all = messages(trace);
  const lost = all.findIndex((m) => m.lost);
  const one = Math.max(lost, 0);
  let best = all.slice(one, one + 1);
  let bestScore = 0;
  for (let from = 0; from < all.length; from += 1) {
    for (let to = from + 1; to <= Math.min(all.length, from + PREVIEW_MOVES_MAX); to += 1) {
      const part = all.slice(from, to);
      if (!fits(part)) continue;
      const score = part.length + (lost >= from && lost < to ? PREVIEW_MOVES_MAX : 0);
      if (score > bestScore) [best, bestScore] = [part, score];
    }
  }
  if (lost < 0 || best.length > 1) return best;
  const pair = lostPair(all).slice(0, PREVIEW_MOVES_MAX);
  return fits(pair) ? pair : best;
}

/**
 * The preview of a trace. A wide card has every actor of the lesson as a stop; a narrow one has
 * the actors of its movements, so that a packet has a way to go. Throws when the trace has no
 * message: the lesson then needs a decision, not an empty card. `stakes` is the amount of the
 * lesson's stakes card. It comes before the first amount of the trace, which a fault can change.
 */
export function previewOf(
  trace: Trace,
  actors: readonly SceneActor[],
  wide: boolean,
  stakes?: { readonly minor: string; readonly currency: string },
): Preview {
  const picked = wide ? chosen(trace) : chosenNarrow(trace, actors);
  if (picked.length < PREVIEW_MOVES_MIN) {
    throw new Error(`a preview needs a message: ${trace.scenario}`);
  }
  const { amount } = traceFacts(trace);
  const used = actorsIn(picked);
  const shown = actors.filter((a) => wide || used.has(a.id));
  const at = (id: string): number => {
    const i = shown.findIndex((a) => a.id === id);
    if (i < 0) throw new Error(`a preview has no stop for the actor "${id}"`);
    return i;
  };
  return {
    wide,
    stops: shown.map(({ name, icon }) => ({ name, icon })),
    moves: picked.map((m) => ({
      from: at(m.from),
      to: at(m.to),
      lost: m.lost,
      waited: m.waited,
    })),
    amount: amount && stakes ? formatAmount(parseMoney(stakes.minor, stakes.currency)) : amount,
  };
}

// ---- Geometry, in units of the drawing ----

export const PREVIEW_HEIGHT = 132;
const WIDTH = { wide: 640, narrow: 200 } as const;
export const STOP_SIZE = 44;
export const SLIP = { width: 38, height: 20 } as const;
export const RAIL_Y = 68;
/** The lane of a message to the right is above the stops, and of one to the left under them. */
const LANE = STOP_SIZE / 2 + SLIP.height / 2 + 6;
/** How far a stop rises when a message arrives. */
const STOP_RISE = 4;

export function previewWidth(p: Pick<Preview, 'wide'>): number {
  return p.wide ? WIDTH.wide : WIDTH.narrow;
}

/** The centre of stop `i`: the middle of one of equal columns, so the labels under it line up. */
export function stopX(p: Preview, i: number): number {
  return ((i + 0.5) * previewWidth(p)) / p.stops.length;
}

// ---- Time, as shares of one turn ----

/** The turn: a short start, the movements, and a hold on the last frame. */
const TURN = { start: 3, end: 84, clear: 97 } as const;
/** A wait counts as this share of a movement. */
const WAIT_SHARE = 0.7;
/** The longest movement, so that a run of one or two messages keeps the pace of a run of three. */
const MOVE_MAX = 24;
/** The pause between two movements, as a share of a movement. */
const GAP_SHARE = 0.22;
/** A slip appears or goes in this share of the turn. */
const FADE = 1.2;

interface Span {
  readonly start: number;
  readonly end: number;
}

/** When each movement starts and ends, in percent of the turn. */
export function moveSpans(moves: readonly Move[]): Span[] {
  const gaps = moves.map((m, i) => (i === 0 ? 0 : m.waited ? WAIT_SHARE : GAP_SHARE));
  const units = moves.length + gaps.reduce((a: number, b) => a + b, 0);
  const unit = Math.min((TURN.end - TURN.start) / units, MOVE_MAX);
  let at: number = TURN.start;
  return moves.map((_, i) => {
    const start = at + (gaps[i] ?? 0) * unit;
    at = start + unit;
    return { start, end: at };
  });
}

/** A number for the CSS: finite, with at most two decimals. */
function n(value: number): string {
  if (!Number.isFinite(value)) throw new Error('a preview needs finite numbers');
  return String(Math.round(value * 100) / 100);
}

type Frame = readonly [at: number, x: number, y: number, opacity: number, ease?: boolean];

const shift = (x: number, y: number): string => `transform:translate(${n(x)}px,${n(y)}px)`;

function keyframes(name: string, frames: readonly Frame[]): string {
  const body = frames
    .map(([at, x, y, opacity, ease]) => {
      const easing = ease === true ? `;animation-timing-function:${EASING.travel}` : '';
      return `${n(at)}%{${shift(x, y)};opacity:${n(opacity)}${easing}}`;
    })
    .join('');
  return `@keyframes ${name}{${body}}`;
}

/** The class of a part: made here from positions only. `m` a slip, `x` a lost slip, `s` a stop. */
export function partClass(card: number, kind: 'm' | 'x' | 's', index: number): string {
  return `pv${n(card)}${kind}${n(index)}`;
}

/**
 * The CSS of one preview. Each part has its place on the last frame as a plain rule, which is what
 * reduced motion shows; with motion allowed it also has an animation of one turn. The page's own
 * stylesheet holds the duration and the play state (home.css).
 */
export function previewCss(p: Preview, card: number): string {
  const spans = moveSpans(p.moves);
  const still: string[] = [];
  const frames: string[] = [];
  const names: string[] = [];
  const add = (name: string, rest: string, list: readonly Frame[]): void => {
    if (rest !== '') still.push(`.${name}{${rest}}`);
    frames.push(keyframes(name, list));
    names.push(`.${name}{animation-name:${name}}`);
  };
  const last = p.moves.length - 1;
  const arrivals = new Map<number, number[]>();
  p.moves.forEach((m, i) => {
    const span = spans[i] as Span;
    const y = RAIL_Y + (m.to > m.from ? -LANE : LANE);
    const a = stopX(p, m.from);
    const b = m.lost ? (a + stopX(p, m.to)) / 2 : stopX(p, m.to);
    const first = i === 0;
    // The last slip rests where it arrived until the turn ends.
    const gone = i === last ? TURN.clear : span.end;
    const list: Frame[] = [];
    if (first) list.push([0, a, y, 1]);
    else list.push([0, a, y, 0], [span.start - FADE, a, y, 0]);
    list.push([span.start, a, y, 1, true], [span.end, b, y, 1]);
    if (gone !== span.end) list.push([gone, b, y, 1]);
    list.push([gone + FADE, b, y, 0], [100, b, y, 0]);
    add(
      partClass(card, 'm', i),
      `${shift(b, y)};opacity:${i === last && !m.lost ? '1' : '0'}`,
      list,
    );
    if (m.lost) {
      add(partClass(card, 'x', i), shift(b, y), [
        [0, b, y, 0],
        [span.end, b, y, 0],
        [span.end + FADE, b, y, 1],
        [TURN.clear, b, y, 1],
        [TURN.clear + FADE, b, y, 0],
        [100, b, y, 0],
      ]);
    } else arrivals.set(m.to, [...(arrivals.get(m.to) ?? []), span.end]);
  });
  for (const [stop, times] of arrivals) {
    const list: Frame[] = [[0, 0, 0, 1]];
    for (const t of times) {
      list.push([t - FADE, 0, 0, 1], [t + FADE, 0, -STOP_RISE, 1], [t + 3 * FADE, 0, 0, 1]);
    }
    list.push([100, 0, 0, 1]);
    add(partClass(card, 's', stop), '', list);
  }
  return `${still.join('')}${frames.join('')}@media (prefers-reduced-motion:no-preference){${names.join('')}}`;
}

// ---- The build ----

/** The previews of the published lessons, in the order of the cards. The first card is wide. */
export function buildPreviews(lessonsDir: string): { lesson: SiteLesson; preview: Preview }[] {
  const root = dirname(lessonsDir.replace(/[\\/]+$/, ''));
  return publishedLessons(loadLessons(lessonsDir)).map((lesson, i) => {
    const file = join(lessonsDir, lesson.id, 'lesson.json');
    const compiled = JSON.parse(readFileSync(file, 'utf8')) as {
      scene: { actors: readonly SceneActor[] };
      parts: { stakes?: { amount?: { minor: string; currency: string } } };
    };
    // checkLesson proved that the default scenario has a trace and that its path is safe.
    const path = lesson.traces[lesson.scenario] ?? '';
    const trace = JSON.parse(readFileSync(join(root, path), 'utf8')) as Trace;
    const stakes = compiled.parts.stakes?.amount;
    return { lesson, preview: previewOf(trace, compiled.scene.actors, i === 0, stakes) };
  });
}

/** The import that index.astro uses for the generated stylesheet. */
export const PREVIEW_CSS_ID = 'virtual:home-previews.css';

/** Vite: gives the page the generated rules as a stylesheet, which the build hashes and links. */
export function previewStyles(lessonsDir: () => string): {
  name: string;
  resolveId: (id: string) => string | undefined;
  load: (id: string) => string | undefined;
} {
  const resolved = `\0${PREVIEW_CSS_ID}`;
  return {
    name: 'sda-home-previews',
    resolveId: (id) => (id === PREVIEW_CSS_ID ? resolved : undefined),
    load: (id) =>
      id === resolved
        ? buildPreviews(lessonsDir())
            .map(({ preview }, i) => previewCss(preview, i))
            .join('\n')
        : undefined,
  };
}

// ---- Icons ----

type Shape = readonly [tag: string, attributes: Readonly<Record<string, string>>];

/** The 24 px shapes of an actor's icon as path data, from the sprite data of astro.config.mjs. */
export function iconPath(sprite: string, icon: string): string {
  const { symbols } = JSON.parse(sprite) as { symbols: [string, string, Shape[]][] };
  const symbol = symbols.find(([id]) => id === `actor-${icon}`);
  if (!symbol) throw new Error(`the sprite has no icon "${icon}"`);
  return symbol[2].map(([tag, a]) => shapePath(tag, a)).join('');
}

function shapePath(tag: string, a: Readonly<Record<string, string>>): string {
  const v = (name: string): number => Number(a[name] ?? 0);
  if (tag === 'path') return a['d'] ?? '';
  if (tag === 'circle' || tag === 'ellipse') {
    const rx = tag === 'circle' ? v('r') : v('rx');
    const ry = tag === 'circle' ? v('r') : v('ry');
    const arc = `a${n(rx)} ${n(ry)} 0 1 0`;
    return `M${n(v('cx') - rx)} ${n(v('cy'))}${arc}${n(2 * rx)} 0${arc}${n(-2 * rx)} 0`;
  }
  if (tag === 'rect') {
    const [w, h, r] = [v('width'), v('height'), v('rx')];
    const corner = (x: number, y: number): string => `a${n(r)} ${n(r)} 0 0 1 ${n(x)} ${n(y)}`;
    return `M${n(v('x') + r)} ${n(v('y'))}h${n(w - 2 * r)}${corner(r, r)}v${n(h - 2 * r)}${corner(-r, r)}h${n(2 * r - w)}${corner(-r, -r)}v${n(2 * r - h)}${corner(r, -r)}z`;
  }
  throw new Error(`an icon shape "${tag}" has no path form`);
}
