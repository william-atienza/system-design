// Data for the home page (P1-139): the lesson cards, the planned list, and the hero's lesson.
// Pure functions, so the tests run them without a build.
import type { CompiledLesson } from '@sda/player/core';
import type { Trace } from '../../../player/src/generated/trace-v1.ts';
import { formatAmount, parseMoney } from '../../../player/src/money.ts';
import planned from '../data/planned-lessons.json' with { type: 'json' };
import { isCurriculum, type SiteLesson } from './lessons.ts';

/** One R1 lesson that has not been built yet (src/data/planned-lessons.json). */
export interface PlannedLesson {
  readonly id: string;
  readonly code: string;
  readonly title: string;
}

/** The planned rows, in curriculum order. */
export const PLANNED_LESSONS: readonly PlannedLesson[] = planned.lessons;

/** A row of the lessons section: a built lesson with its page, or a planned one with neither. */
export type GridRow =
  | { readonly kind: 'built'; readonly lesson: SiteLesson }
  | { readonly kind: 'planned'; readonly planned: PlannedLesson };

/**
 * The rows. Each planned lesson turns into the built lesson with the same id as soon as one
 * builds. A built curriculum lesson that is not in the planned list goes to its place in the
 * curriculum, before the first lesson with a later id: B5, B7 and C4
 * come after B3 and before D1, D2 comes after D1 and before D3, D4 and D7 come after D3 and before E1, and
 * E3 and E5 come after E2 and before G1.
 * The sample lesson is not one of them.
 */
export function gridRows(
  built: readonly SiteLesson[],
  plannedRows: readonly PlannedLesson[] = PLANNED_LESSONS,
): GridRow[] {
  const curriculum = built.filter(isCurriculum);
  const rows: GridRow[] = plannedRows.map((p) => {
    const lesson = curriculum.find((l) => l.id === p.id);
    return lesson ? { kind: 'built', lesson } : { kind: 'planned', planned: p };
  });
  const shown = new Set(plannedRows.map((p) => p.id));
  const idOf = (row: GridRow): string => (row.kind === 'built' ? row.lesson.id : row.planned.id);
  for (const lesson of curriculum.filter((l) => !shown.has(l.id))) {
    const later = rows.findIndex(
      (row) => idOf(row).localeCompare(lesson.id, 'en', { numeric: true }) > 0,
    );
    rows.splice(later < 0 ? rows.length : later, 0, { kind: 'built', lesson });
  }
  return rows;
}

/** The published lessons, in curriculum order: the cards of the page (HOME-8). */
export function publishedLessons(built: readonly SiteLesson[]): SiteLesson[] {
  return gridRows(built).flatMap((r) => (r.kind === 'built' ? [r.lesson] : []));
}

/** The lessons that are only planned, in curriculum order: "Next lessons" (HOME-8). */
export function plannedLessons(built: readonly SiteLesson[]): PlannedLesson[] {
  return gridRows(built).flatMap((r) => (r.kind === 'planned' ? [r.planned] : []));
}

// ---- The lesson path (HOME-8, P1-253) ----

/** The label of a curriculum module, by the letter of its lesson ids. */
export const PATH_LABELS = {
  a: 'path.group.a',
  b: 'path.group.b',
  c: 'path.group.c',
  d: 'path.group.d',
  e: 'path.group.e',
  g: 'path.group.g',
} as const;

/**
 * Where a card is on the path when the page has two columns: the first card of the page is `wide`,
 * the cards after it are in pairs, and a card without a partner is in the middle, on the line.
 */
export type PathSide = 'wide' | 'left' | 'right' | 'mid';

export interface PathGroup<T> {
  readonly letter: string;
  /** Absent for a module that is not in the first release: its group shows the letter alone. */
  readonly label: (typeof PATH_LABELS)[keyof typeof PATH_LABELS] | undefined;
  /** `card` is the position in the whole list: the generated preview rules use it. */
  readonly items: readonly { readonly item: T; readonly card: number; readonly side: PathSide }[];
}

/** The cards in their order, in one group for each module. */
export function pathGroups<T extends { readonly lesson: Pick<SiteLesson, 'id'> }>(
  cards: readonly T[],
): PathGroup<T>[] {
  const labels = new Map(Object.entries(PATH_LABELS));
  const groups = new Map<string, { item: T; card: number }[]>();
  cards.forEach((item, card) => {
    const letter = item.lesson.id.charAt(0);
    groups.set(letter, [...(groups.get(letter) ?? []), { item, card }]);
  });
  return [...groups].map(([letter, items]) => {
    const wide = items[0]?.card === 0 ? 1 : 0;
    const side = (i: number): PathSide => {
      if (i < wide) return 'wide';
      if ((i - wide) % 2 === 1) return 'right';
      return i === items.length - 1 ? 'mid' : 'left';
    };
    return {
      letter: letter.toUpperCase(),
      label: labels.get(letter),
      items: items.map((entry, i) => ({ ...entry, side: side(i) })),
    };
  });
}

// ---- The hero (HOME-3, HOME-4) ----

/** The lesson and the scenario that the hero plays. */
export const HERO_LESSON = 'b1';
export const HERO_SCENARIO = 'keyed-reply-lost';

/** The markers at which the four chunks of the loop begin (HOME-4). */
export const HERO_MARKERS = ['start', 'key-inserted', 'debit-sent', 'app-retry'] as const;

/**
 * The hero scene (HOME-3): the centre of each actor of B1, in scene px on the 8 px grid. It has
 * two columns: the app, the gateway and the keys at the left, and the core banking ledger, the
 * service and its payment records at the right. The gateway and the service share one long rail.
 * The rail of the app is vertical, so its slips have their tags in a row at their right and a
 * phone shows both slips of a still whole, with the keys under them.
 */
export const HERO_VIEW = { x: 0, y: 0, width: 1248, height: 504 } as const;
export const HERO_PLACES: Readonly<Record<string, { readonly x: number; readonly y: number }>> = {
  app: { x: 152, y: 48 },
  gateway: { x: 152, y: 216 },
  keys: { x: 192, y: 424 },
  ledger: { x: 1056, y: 72 },
  payments: { x: 1056, y: 216 },
  'core-banking': { x: 1056, y: 416 },
};

/**
 * The lesson that the hero hands to the player: the actors, icons, names and edges of B1, each
 * actor at its place in the hero scene, and one step for each chunk. It has no text: the captions
 * are strings of the page. An actor without a place fails the build.
 */
export function heroLesson(lesson: CompiledLesson): CompiledLesson {
  return {
    id: lesson.id,
    title: lesson.title,
    invariants: [],
    prose: {},
    scene: {
      ...lesson.scene,
      actors: lesson.scene.actors.map((actor) => {
        const place = HERO_PLACES[actor.id];
        if (place === undefined) throw new Error(`the hero scene has no place for "${actor.id}"`);
        return { ...actor, ...place };
      }),
    },
    steps: HERO_MARKERS.map((marker) => ({
      id: `hero-${marker}`,
      part: 'fix',
      card: 'mechanism',
      marker,
      scenario: HERO_SCENARIO,
    })),
  } as unknown as CompiledLesson;
}

/** What a run shows, read from its trace. */
export interface TraceFacts {
  /** The amount of the first message that carries one, as "120.00 EUR". */
  readonly amount: string;
  /** Messages the fault dropped. */
  readonly lost: number;
  /** Messages sent again with a later attempt number. */
  readonly resends: number;
  /** Distinct transfers posted to the ledger. */
  readonly charges: number;
}

/** The facts of a trace. The captions of the hero are tested against them. */
export function traceFacts(trace: Trace): TraceFacts {
  let amount = '';
  let lost = 0;
  let resends = 0;
  const transfers = new Set<string>();
  for (const event of trace.events) {
    const payload = event.payload as Record<string, unknown>;
    if (event.kind === 'send') {
      const money = payload['amount'] as { minor: string; currency: string } | undefined;
      if (money && amount === '') amount = formatAmount(parseMoney(money.minor, money.currency));
      if (Number(payload['attempt'] ?? 1) > 1) resends += 1;
    }
    if (event.kind === 'drop') lost += 1;
    if (event.kind === 'post-entry' && payload['side'] === 'Dr') {
      transfers.add(String(payload['transfer']));
    }
  }
  return { amount, lost, resends, charges: transfers.size };
}
