// When the phone changes in a step (P1-144, PANE-11). This runs at build time, in Node: it reads the
// events of each step from the trace that the step plays, and AppPane.astro writes the times into the
// page. The script (src/player/app-pane.ts) only waits for them.
//
// A lesson names the screen that the customer sees at the end of a step. The phone must not show it
// before the event that gives it:
//
// - `sending`: the first event at the app, which is the tap or the message that it sends.
// - An answer (`done`, `failed`, `unknown`): the message or the timeout before the last change of the
//   app to that state. For `unknown`, the timeout of the app is such a change. Where there is none,
//   the last message that the app gets.
// - Any other screen: the last message that the app gets.
// - Where no message comes to the app: for a balance, the last row or posting that gives the amount.
//   Else the last message, row or posting of the step.
//
// Until then the phone shows what it had before the step, in the same run (PANE-10). A step with no
// event, and a change in the first `settle` of a step, show with the card.
import { Player } from '../../../player/src/player/player.ts';
import { MOTION } from '../../../player/src/scheduler/motion.ts';
import type { Timeline } from '../../../player/src/scheduler/timeline.ts';
import { roleOfWord } from '../../../player/src/scene/vocabulary.ts';
import type { LessonJson } from '../../../player/src/generated/lesson-v1.ts';
import type { Trace } from '../../../player/src/types/index.ts';
import { mountData } from '../player/data.ts';
import type { AppPaneModel, AppScreenId } from './app-pane.ts';
import type { SiteLesson } from './lessons.ts';

/** The icon of the customer's app in a scene. A scene without it has no app to get a message. */
const APP_ICON = 'mobile-app';
/** The role of the app's chip for each answer. */
const ANSWER: Partial<Record<AppScreenId, string>> = {
  done: 'committed',
  'done-both': 'committed',
  failed: 'failed',
  unknown: 'unknown',
};

/** One change in a step: its time in the step, in ms at 1x, and what it is. */
interface Change {
  readonly at: number;
  readonly kind: string;
  /** The node where it occurs; for a message, the one that sends or gets it. */
  readonly node: string | undefined;
  /** The role of the chip that it gives. */
  readonly role: string | undefined;
  /** The values that a row or a posting gives, as JSON. */
  readonly gives: string;
}

function changes(line: Timeline, index: number): Change[] {
  const edges = new Map(line.spec.edges.map((e) => [e.id, e]));
  return (line.steps[index]?.intents ?? []).flatMap((i): Change[] => {
    const event = line.checked.trace.events[i.seq];
    if (!event || i.kind === 'travel' || i.kind === 'invariant') return [];
    const edge = 'edge' in event ? edges.get(event.edge) : undefined;
    const row =
      event.kind === 'row-insert'
        ? Object.values(event.payload.row)
        : event.kind === 'row-update'
          ? event.payload.changes.map((c) => c.to)
          : event.kind === 'post-entry'
            ? event.payload.amount
            : '';
    return [
      {
        at: i.start,
        kind: i.kind,
        node: edge ? (i.kind === 'appear' ? edge.from : edge.to) : i.target.slice('node:'.length),
        role: event.kind === 'state' ? (roleOfWord(event.payload.to) ?? undefined) : undefined,
        gives: JSON.stringify(row),
      },
    ];
  });
}

/** The time in the step at which its screen shows, in ms at 1x. */
export function screenTime(
  line: Timeline,
  index: number,
  screen: AppScreenId,
  money?: { readonly minor: string; readonly currency: string },
): number {
  const all = changes(line, index);
  const app = line.spec.nodes.find((n) => n.icon === APP_ICON)?.id;
  const own = all.filter((c) => app !== undefined && c.node === app);
  if (screen === 'sending') return own[0]?.at ?? 0;
  const comes = (c: Change): boolean => c.kind === 'absorb' || c.kind === 'timeout';
  const answer =
    own.findLast((c) => c.role !== undefined && c.role === ANSWER[screen]) ??
    (screen === 'unknown' ? own.findLast((c) => c.kind === 'timeout') : undefined);
  const told = own.findLast((c) => comes(c) && (!answer || c.at <= answer.at)) ?? answer;
  if (told) return told.at;
  const given =
    screen === 'balance' && money
      ? all.findLast((c) =>
          c.gives.includes(`"minor":"${money.minor}","currency":"${money.currency}"`),
        )
      : undefined;
  return (given ?? all.findLast((c) => comes(c) || /^(row|post)-/.test(c.kind)))?.at ?? 0;
}

/** Per step: the view that the phone keeps at its start, and the time at which it shows its own. */
export type AppWait = { readonly was: number | undefined; readonly at: number } | undefined;

export function appWaits(lesson: SiteLesson, model: AppPaneModel, lessonsDir: string): AppWait[] {
  const data = mountData(lesson, lesson.scenario, lessonsDir, true);
  const json = JSON.parse(data.lesson) as LessonJson;
  const player = new Player();
  player.load({
    lesson: json,
    trace: JSON.parse(data.trace) as Trace,
    scenarios: JSON.parse(data.scenarios ?? '[]') as Trace[],
  });
  return lesson.steps.map((step, i): AppWait => {
    const view = model.own[i];
    const line = player.timelineAt(i);
    const before = lesson.steps.findLastIndex(
      (s, j) => j < i && model.own[j] !== undefined && s.scenario === step.scenario,
    );
    const was = model.own[before];
    if (!line || !step.app || view === undefined || view === was) return undefined;
    // A run starts with a phone that is ready.
    if (step.app.screen === 'idle' && was === undefined) return undefined;
    const name = step.app.amounts?.at(-1);
    const value = json.run_values?.find(
      (v) => v.name === (typeof name === 'object' ? name.value : name),
    );
    const money = value && 'money' in value ? value.money : undefined;
    const at = Math.round(screenTime(line, i, step.app.screen, money));
    return at > MOTION.settle ? { was, at } : undefined;
  });
}
