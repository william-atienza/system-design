// Data for the home page (P1-140): the lessons grid and the static sample flow. Pure functions,
// so the tests run them without a build.
import type { Trace } from '../../../player/src/generated/trace-v1.ts';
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

/** A row of the lessons grid: a built lesson with its page, or a planned one with neither. */
export type GridRow =
  | { readonly kind: 'built'; readonly lesson: SiteLesson }
  | { readonly kind: 'planned'; readonly planned: PlannedLesson };

/**
 * The grid rows. Each planned lesson turns into the built lesson with the same id as soon as one
 * builds. Built curriculum lessons that are not in the planned list follow, in build order.
 * The sample lesson is not part of the grid.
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
  for (const lesson of curriculum) if (!shown.has(lesson.id)) rows.push({ kind: 'built', lesson });
  return rows;
}

/**
 * The steps of the toy lesson that tell the sample flow, in the order the trace plays them: the
 * amount at stake, the first attempt, the lost reply, and the retry that the key answers.
 */
export const FLOW_STEP_IDS = ['stakes', 'first-attempt', 'reply-lost', 'key-found'] as const;

/** One step of the static sample flow, with the text the lesson page also shows. */
export interface FlowStep {
  readonly id: string;
  readonly title: string;
  readonly body: SiteLesson['prose']['steps'][string]['body'];
}

/** The static sequence for the reduced-motion variant. The build fails if a step is missing. */
export function flowSteps(lesson: SiteLesson): FlowStep[] {
  return FLOW_STEP_IDS.map((id) => {
    const prose = lesson.prose.steps[id];
    if (prose?.title === undefined) throw new Error(`sample flow: step "${id}" has no card text`);
    return { id, title: prose.title, body: prose.body };
  });
}

/** What the animation shows, read from the trace itself. */
export interface FlowFacts {
  /** The amount of the payment, as "120.00 EUR". */
  readonly amount: string;
  /** Replies the fault dropped. */
  readonly lostReplies: number;
  /** Requests the client sent again after a timeout. */
  readonly retries: number;
  /** Distinct payments posted to the ledger. */
  readonly charges: number;
}

function money(minor: string, currency: string): string {
  const digits = minor.padStart(3, '0');
  return `${digits.slice(0, -2)}.${digits.slice(-2)} ${currency}`;
}

/** The facts of a trace of the toy request-response model. */
export function flowFacts(trace: Trace): FlowFacts {
  let amount = '';
  let lostReplies = 0;
  let retries = 0;
  const transfers = new Set<string>();
  for (const event of trace.events) {
    const payload = event.payload as Record<string, unknown>;
    if (event.kind === 'send' && amount === '') {
      const a = payload['amount'] as { minor: string; currency: string } | undefined;
      if (a) amount = money(a.minor, a.currency);
    }
    if (event.kind === 'drop') lostReplies += 1;
    if (event.kind === 'send' && event.marker === 'retry') retries += 1;
    if (event.kind === 'post-entry' && payload['side'] === 'Dr') {
      transfers.add(String(payload['transfer']));
    }
  }
  return { amount, lostReplies, retries, charges: transfers.size };
}
