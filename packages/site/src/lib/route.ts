// The lesson route (P1-252, LSN-14): the Release 1 lessons as stops on one line, with the
// neighbours of the lesson on the page. Pure functions over the rows of the home page, so a lesson
// that is published joins the route and its neighbours with no change here.
import { gridRows, PLANNED_LESSONS, type PlannedLesson } from './home.ts';
import type { SiteLesson } from './lessons.ts';

/** What a stop is: the lesson on the page, a published lesson, or a lesson that has no page yet. */
export type StopState = 'here' | 'open' | 'planned';

export interface RouteStop {
  readonly id: string;
  readonly title: string;
  readonly state: StopState;
  /** The built lesson; absent on a planned stop. */
  readonly lesson?: SiteLesson;
}

export interface LessonRoute {
  readonly stops: readonly RouteStop[];
  /** The index of the lesson on the page; -1 for a lesson outside the route (the sample). */
  readonly at: number;
  /** The nearest published lessons on each side. A planned lesson has no page, so it is passed. */
  readonly previous: SiteLesson | undefined;
  readonly next: SiteLesson | undefined;
  /** The index of the stop of `next`; -1 when there is none. */
  readonly nextAt: number;
}

/** The route as the page of the lesson `id` shows it. */
export function lessonRoute(
  built: readonly SiteLesson[],
  id: string,
  planned: readonly PlannedLesson[] = PLANNED_LESSONS,
): LessonRoute {
  const stops = gridRows(built, planned).map((row): RouteStop => {
    if (row.kind === 'planned') return { ...row.planned, state: 'planned' };
    const { lesson } = row;
    return {
      id: lesson.id,
      title: lesson.title,
      state: lesson.id === id ? 'here' : 'open',
      lesson,
    };
  });
  const at = stops.findIndex((stop) => stop.state === 'here');
  const lessonOf = (list: readonly RouteStop[]): SiteLesson | undefined =>
    list.find((stop) => stop.lesson !== undefined)?.lesson;
  return {
    stops,
    at,
    previous: lessonOf(stops.slice(0, Math.max(at, 0)).reverse()),
    next: lessonOf(stops.slice(at + 1)),
    nextAt: stops.findIndex((stop, i) => i > at && stop.lesson !== undefined),
  };
}
