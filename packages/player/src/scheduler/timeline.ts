// The scheduler: trace -> timeline. It runs once per trace load and derives, for every step, the
// events it holds, the animation intents of those events with their start times and durations,
// and the scene state at each step boundary. Scrubbing is then a lookup, never a re-simulation.
//
// Sources: docs/design-language/kind-to-visual.md (K-1 to K-21) and the motion rules of
// docs/design-language.md (MOT-1 to MOT-15, A11Y-1 to A11Y-3).
import type { Lesson, TraceEvent } from '../types/index.ts';
import type { CardType } from '../generated/lesson-v1.ts';
import { buildSceneSpec } from '../scene/spec.ts';
import {
  applyEvent,
  beginStepWork,
  freeze,
  initialScene,
  invariantUnchanged,
  sceneIndex,
  thaw,
  type SceneIndex,
} from '../scene/reducer.ts';
import { ERROR_TEXT, PlayerError } from '../errors.ts';
import { INTENTS_PER_STEP_MAX, STEPS_MAX } from './budgets.ts';
import type { PacketPlace, SceneSpec, SceneState } from '../scene/types.ts';
import {
  durations,
  travelTime,
  type DurationTokens,
  type EasingToken,
  type MotionMode,
} from './motion.ts';
import { checkTrace, type CheckedTrace, type MessageIndex } from './trace-check.ts';
import type { Trace } from '../types/index.ts';

/** What an intent does. The renderer turns each into transform or opacity keyframes. */
export type IntentKind =
  /** A step bound to a lesson step begins: the card changes (`quick`). */
  | 'card'
  /** The current-step band moves (`settle`). */
  | 'band'
  /** A packet appears at the `from` port (`instant`). */
  | 'appear'
  /** A packet travels between two places on its route. */
  | 'travel'
  /** A delayed packet waits at the midpoint in its Waiting form (`quick`). */
  | 'wait'
  /** A packet is absorbed by the receiving node (`instant`). */
  | 'absorb'
  /** A dropped packet takes its failed form; the edge shows a cross badge (`instant`). */
  | 'fail'
  /** A node takes the Waiting cues and the chip TIMEOUT; the edge an hourglass (`instant`). */
  | 'timeout'
  /** A node's chip changes (`instant`). */
  | 'chip'
  /** A row fades into a store table (`quick`). */
  | 'row-insert'
  /** Cells of a row crossfade (`quick`). */
  | 'row-update'
  /** One leg appears in a T-account (`quick`). */
  | 'post-entry'
  /** An invariant cell changes (`instant`). */
  | 'invariant';

/** One animation intent. Times are ms from the start of the step, at speed 1x. */
export interface Intent {
  /** The event that causes it, or -1 for the step's own card and band. */
  readonly seq: number;
  readonly kind: IntentKind;
  /**
   * The scene id it acts on: `step`, `node:<id>`, `edge:<id>`, `packet:<id>`,
   * `row:<node>/<table>/<key>`, `leg:<node>/<seq>` or `invariant:<id>`.
   */
  readonly target: string;
  readonly start: number;
  readonly duration: number;
  readonly easing: EasingToken;
  /** travel: from and to places on the route. */
  readonly from?: PacketPlace;
  readonly to?: PacketPlace;
  /** appear and travel: the packet's order badge in this step (A11Y-3). */
  readonly order?: number;
}

/** A step: a contiguous run of events, opened by the marker a lesson step binds to (K-18). */
export interface TimelineStep {
  readonly index: number;
  /** The lesson step's id and card, or null when the trace plays without a lesson. */
  readonly id: string | null;
  readonly card: CardType | null;
  readonly marker: string | null;
  /** Events [first, end) by seq. Several lesson steps bound to one marker: the first holds them. */
  readonly first: number;
  readonly end: number;
  readonly intents: readonly Intent[];
  /** When the last intent ends, at 1x. */
  readonly duration: number;
  /** The most intents running at one moment (MOT-13 allows 12 animated elements). */
  readonly maxConcurrent: number;
}

export interface Timeline {
  readonly motion: MotionMode;
  readonly spec: SceneSpec;
  readonly steps: readonly TimelineStep[];
  /**
   * Scene state at each step boundary: `frames[p]` is the scene after the first p steps, so
   * `frames[0]` is the first frame (PERF-6) and `frames[steps.length]` the end of the run.
   */
  readonly frames: readonly SceneState[];
  /** Every marker in the trace, to the index of the step that holds it. */
  readonly markers: ReadonlyMap<string, number>;
  /** For each event seq, the index of the step that holds it. */
  readonly stepOfSeq: readonly number[];
  /** Lesson step ids whose marker is missing from the trace or out of order: they hold no events. */
  readonly unbound: readonly string[];
  /** Seqs of events skipped because their kind is unknown (K-4), for the transcript. */
  readonly skipped: readonly number[];
  readonly checked: CheckedTrace;
  readonly index: SceneIndex;
}

export interface TimelineInput {
  readonly trace: Trace;
  readonly lesson?: Lesson | undefined;
  readonly motion?: MotionMode | undefined;
  /**
   * Which lesson steps play this trace (#146, part scenarios); the others hold no events here.
   * The first step that plays it opens at seq 0. Default: every step.
   */
  readonly plays?: readonly boolean[] | undefined;
}

interface StepBounds {
  readonly id: string | null;
  readonly card: CardType | null;
  readonly marker: string | null;
  readonly bound: boolean;
  first: number;
  end: number;
}

/** K-18: split the events into steps at the markers that lesson steps bind to. */
function partition(
  trace: Trace,
  lesson: Lesson | undefined,
  plays?: readonly boolean[],
): { bounds: StepBounds[]; unbound: string[] } {
  const events = trace.events;
  const markerSeq = new Map<string, number>();
  for (const e of events)
    if (e.marker !== undefined && !markerSeq.has(e.marker)) markerSeq.set(e.marker, e.seq);
  const bounds: StepBounds[] = [];
  const unbound: string[] = [];
  if (lesson && lesson.steps.length > STEPS_MAX) {
    throw new PlayerError(
      'scale-limit',
      ERROR_TEXT ? `a timeline has at most ${String(STEPS_MAX)} steps` : '',
      '/steps',
    );
  }
  if (lesson && lesson.steps.length > 0) {
    const claimed = new Set<string>();
    let last = -1;
    let first = true;
    for (const [i, s] of lesson.steps.entries()) {
      const mine = plays?.[i] ?? true;
      const at = markerSeq.get(s.marker);
      // The first step (that plays this trace) opens at seq 0, so no event before it is lost.
      const start = first && mine ? 0 : at;
      const usable = mine && start !== undefined && start > last && !claimed.has(s.marker);
      if (mine) {
        if (at === undefined) unbound.push(s.id);
        claimed.add(s.marker);
        first = false;
      }
      if (usable) last = start;
      bounds.push({
        id: s.id,
        card: s.card,
        marker: s.marker,
        bound: usable,
        first: usable ? start : -1,
        end: -1,
      });
    }
  } else {
    bounds.push({
      id: null,
      card: null,
      marker: events[0]?.marker ?? null,
      bound: true,
      first: 0,
      end: -1,
    });
    for (const e of events) {
      if (e.seq > 0 && e.marker !== undefined) {
        if (bounds.length >= STEPS_MAX) {
          throw new PlayerError(
            'scale-limit',
            ERROR_TEXT
              ? `a timeline has at most ${String(STEPS_MAX)} steps; each marker opens one`
              : '',
            ERROR_TEXT ? `/events/${String(e.seq)}/marker` : '',
          );
        }
        bounds.push({ id: null, card: null, marker: e.marker, bound: true, first: e.seq, end: -1 });
      }
    }
  }
  // A bound step runs to the next bound step; an unbound one is empty, after the bound one before it.
  let next = events.length;
  for (let i = bounds.length - 1; i >= 0; i--) {
    const b = bounds[i];
    if (b?.bound === true) {
      b.end = next;
      next = b.first;
    }
  }
  let cursor = 0;
  for (const b of bounds) {
    if (b.bound) cursor = b.end;
    else b.first = b.end = cursor;
  }
  return { bounds, unbound };
}

interface Draft {
  readonly kind: IntentKind;
  readonly target: string;
  readonly at: number;
  readonly duration: number;
  readonly easing: EasingToken;
  readonly from?: PacketPlace;
  readonly to?: PacketPlace;
  readonly order?: number;
}

/** A sequence builder: each piece starts where the previous one ended. */
class Seq {
  readonly drafts: Draft[] = [];
  at = 0;
  add(
    kind: IntentKind,
    target: string,
    duration: number,
    easing: EasingToken,
    extra: Partial<Draft> = {},
  ): void {
    this.drafts.push({ kind, target, at: this.at, duration, easing, ...extra });
    this.at += duration;
  }
}

function latency(m: MessageIndex): number {
  return m.endT === null ? 0 : m.endT - m.sendT;
}

/** The intents of one event, relative to its own start. Empty for an event with no visual. */
function eventIntents(
  event: TraceEvent,
  state: SceneState,
  checked: CheckedTrace,
  step: { first: number; end: number },
  d: DurationTokens,
  motion: MotionMode,
  order: number | undefined,
): Draft[] {
  const s = new Seq();
  const inStep = (seq: number | null) => seq !== null && seq >= step.first && seq < step.end;
  switch (event.kind) {
    case 'send': {
      const m = checked.messages.get(event.payload.msg);
      if (!m) return [];
      const target = `packet:${m.msg}`;
      const whole = travelTime(latency(m), motion);
      const half = whole / 2;
      const o = order === undefined ? {} : { order };
      s.add('appear', target, d.instant, 'fade', o);
      if (inStep(m.endSeq) && m.endKind === 'receive') {
        if (m.delayedBy > 0) {
          s.add('travel', target, half, 'travel', { from: 'from', to: 'mid', ...o });
          s.add('wait', target, d.quick, 'fade');
          s.add('travel', target, half, 'arrive', { from: 'mid', to: 'to', ...o });
        } else {
          s.add('travel', target, whole, 'travel', { from: 'from', to: 'to', ...o });
        }
      } else if (inStep(m.endSeq) && m.endKind === 'drop') {
        s.add('travel', target, half, 'stop', { from: 'from', to: 'mid', ...o });
      } else {
        // MOT-15 and K-20: the packet travels to the midpoint and rests there.
        s.add('travel', target, half, 'travel', { from: 'from', to: 'mid', ...o });
      }
      return s.drafts;
    }
    case 'receive': {
      const m = checked.messages.get(event.payload.msg);
      if (!m) return [];
      if (checked.redeliveries.has(event.seq)) {
        // A same-id redelivery has no send of its own: a ghost crosses the whole route in the
        // minimum travel time (kind-to-visual, `duplicate: true`).
        const info = state.messages.get(m.msg);
        const target = `packet:${m.msg}#${String((info?.received ?? 1) + 1)}`;
        const o = order === undefined ? {} : { order };
        s.add('appear', target, d.instant, 'fade', o);
        s.add('travel', target, d.travelMin, 'travel', { from: 'from', to: 'to', ...o });
        s.add('absorb', target, d.instant, 'fade');
        return s.drafts;
      }
      const target = `packet:${m.msg}`;
      if (!inStep(m.sendSeq)) {
        if (m.delayedBy > 0) s.add('wait', target, d.quick, 'fade');
        s.add('travel', target, travelTime(latency(m), motion) / 2, 'arrive', {
          from: 'mid',
          to: 'to',
        });
      }
      s.add('absorb', target, d.instant, 'fade');
      return s.drafts;
    }
    case 'drop':
      s.add('fail', `packet:${event.payload.msg}`, d.instant, 'fade');
      return s.drafts;
    case 'timeout':
      s.add('timeout', `node:${event.actor}`, d.instant, 'fade');
      return s.drafts;
    case 'state':
      s.add('chip', `node:${event.actor}`, d.instant, 'fade');
      return s.drafts;
    case 'row-insert':
      s.add(
        'row-insert',
        `row:${event.actor}/${event.payload.table}/${event.payload.key}`,
        d.quick,
        'arrive',
      );
      return s.drafts;
    case 'row-update':
      s.add(
        'row-update',
        `row:${event.actor}/${event.payload.table}/${event.payload.key}`,
        d.quick,
        'fade',
      );
      return s.drafts;
    case 'post-entry':
      s.add('post-entry', `leg:${event.actor}/${String(event.seq)}`, d.quick, 'arrive');
      return s.drafts;
    case 'invariant':
      if (invariantUnchanged(state, event)) return [];
      s.add('invariant', `invariant:${event.payload.id}`, d.instant, 'fade');
      return s.drafts;
    case 'marker':
      return [];
  }
}

/** The most intervals [start, start + duration) that overlap at one instant. */
export function maxOverlap(intervals: readonly { start: number; duration: number }[]): number {
  const edges: [number, number][] = [];
  for (const i of intervals) {
    if (i.duration <= 0) continue;
    edges.push([i.start, 1], [i.start + i.duration, -1]);
  }
  edges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let now = 0;
  let max = 0;
  for (const [, delta] of edges) {
    now += delta;
    max = Math.max(max, now);
  }
  return max;
}

function isMessageMotion(event: TraceEvent, checked: CheckedTrace): boolean {
  return event.kind === 'send' || (event.kind === 'receive' && checked.redeliveries.has(event.seq));
}

/**
 * Schedule one step. Events play in seq order, each after the one before it ends plus the gap
 * (MOT-3, K-21); events of one `concurrent` group start together (MOT-5), except `post-entry`
 * legs, which keep the gap between them (MON-15). An event with no visual takes no time.
 */
function scheduleStep(
  bounds: StepBounds,
  index: number,
  start: SceneState,
  checked: CheckedTrace,
  sceneIdx: SceneIndex,
  d: DurationTokens,
  motion: MotionMode,
  withCard: boolean,
  progress: { seq: number } = { seq: -1 },
): { step: TimelineStep; end: SceneState } {
  const intents: Intent[] = [];
  if (withCard && bounds.id !== null) {
    intents.push({
      seq: -1,
      kind: 'card',
      target: 'step',
      start: 0,
      duration: d.quick,
      easing: 'fade',
    });
    intents.push({
      seq: -1,
      kind: 'band',
      target: 'step',
      start: 0,
      duration: d.settle,
      easing: 'travel',
    });
  }
  const state = thaw(start);
  beginStepWork(state, index);
  let cursor = 0;
  let first = true;
  let group: { id: string; start: number; kind: string } | null = null;
  let orderNo = 0;
  let orderGroup: string | null = null;
  for (let seq = bounds.first; seq < bounds.end; seq++) {
    const event = checked.trace.events[seq];
    progress.seq = seq;
    if (!event) break;
    const unknown = checked.unknown[seq] === true;
    let order: number | undefined;
    if (!unknown && isMessageMotion(event, checked)) {
      // A11Y-3: badges count from 1 in each step; concurrent messages share a number.
      if (event.concurrent === undefined || event.concurrent !== orderGroup) orderNo += 1;
      orderGroup = event.concurrent ?? null;
      order = orderNo;
    }
    const drafts = unknown ? [] : eventIntents(event, state, checked, bounds, d, motion, order);
    applyEvent(state, event, sceneIdx, unknown);
    if (drafts.length === 0) continue;
    const together: boolean =
      group !== null &&
      event.concurrent === group.id &&
      !(event.kind === 'post-entry' && group.kind === 'post-entry');
    const at: number = together && group ? group.start : first ? 0 : cursor + d.gap;
    let end = at;
    for (const draft of drafts) {
      const intent: Intent = {
        seq: event.seq,
        kind: draft.kind,
        target: draft.target,
        start: at + draft.at,
        duration: draft.duration,
        easing: draft.easing,
        ...(draft.from === undefined ? {} : { from: draft.from }),
        ...(draft.to === undefined ? {} : { to: draft.to }),
        ...(draft.order === undefined ? {} : { order: draft.order }),
      };
      intents.push(intent);
      end = Math.max(end, intent.start + intent.duration);
    }
    group =
      event.concurrent === undefined ? null : { id: event.concurrent, start: at, kind: event.kind };
    cursor = Math.max(cursor, end);
    first = false;
    if (intents.length > INTENTS_PER_STEP_MAX) {
      throw new PlayerError(
        'scale-limit',
        ERROR_TEXT ? `a step has at most ${String(INTENTS_PER_STEP_MAX)} animation intents` : '',
        ERROR_TEXT ? `/events/${String(event.seq)}` : '',
      );
    }
  }
  const duration = intents.reduce((m, i) => Math.max(m, i.start + i.duration), 0);
  const step: TimelineStep = {
    index,
    id: bounds.id,
    card: bounds.card,
    marker: bounds.marker,
    first: bounds.first,
    end: bounds.end,
    intents,
    duration,
    maxConcurrent: maxOverlap(intents.filter((i) => i.seq >= 0)),
  };
  return { step, end: freeze(state) };
}

/**
 * Build the timeline for a trace and, optionally, its lesson. Pure: the same input gives a
 * deeply equal timeline. Throws a PlayerError for a trace it cannot play.
 */
export function buildTimeline(input: TimelineInput): Timeline {
  const progress = { seq: -1 };
  try {
    return build(input, progress);
  } catch (e) {
    if (e instanceof PlayerError) throw e;
    // The checks are a subset of the contract (P0-29 runs all of it). A shape they do not cover
    // still ends as a typed error at the event being read, never a bare TypeError.
    const detail = e instanceof Error ? e.message.slice(0, 200) : 'unreadable trace';
    throw new PlayerError(
      'invalid-trace',
      ERROR_TEXT ? `the trace cannot be read: ${detail}` : '',
      progress.seq >= 0 ? `/events/${String(progress.seq)}` : '',
    );
  }
}

function build(input: TimelineInput, progress: { seq: number }): Timeline {
  const motion = input.motion ?? 'full';
  const checked = checkTrace(input.trace, progress);
  progress.seq = -1;
  const spec = buildSceneSpec(checked, input.lesson);
  const lastSeq = new Map([...checked.messages].map(([msg, m]) => [msg, m.lastSeq]));
  const idx = sceneIndex(spec, lastSeq, checked.rowFirst, checked.reversals);
  const d = durations(motion);
  const { bounds, unbound } = partition(input.trace, input.lesson, input.plays);
  const frames: SceneState[] = [initialScene(spec)];
  const steps: TimelineStep[] = [];
  const stepOfSeq: number[] = [];
  for (const [i, b] of bounds.entries()) {
    const before = frames[i] ?? initialScene(spec);
    const { step, end } = scheduleStep(
      b,
      i,
      before,
      checked,
      idx,
      d,
      motion,
      input.lesson !== undefined,
      progress,
    );
    steps.push(step);
    frames.push(end);
    for (let seq = b.first; seq < b.end; seq++) stepOfSeq[seq] = i;
  }
  const markers = new Map<string, number>();
  for (const e of input.trace.events) {
    if (e.marker !== undefined && !markers.has(e.marker))
      markers.set(e.marker, stepOfSeq[e.seq] ?? 0);
  }
  return {
    motion,
    spec,
    steps,
    frames,
    markers,
    stepOfSeq,
    unbound,
    skipped: checked.unknown.flatMap((u, seq) => (u ? [seq] : [])),
    checked,
    index: idx,
  };
}

/**
 * Apply one step's events to a scene, one event at a time. The player does not use this path:
 * continuous play and seek both read `frames`. The tests check that both give equal scenes.
 */
export function applyStep(timeline: Timeline, state: SceneState, index: number): SceneState {
  const step = timeline.steps[index];
  if (!step) return state;
  const next = thaw(state);
  beginStepWork(next, index);
  for (let seq = step.first; seq < step.end; seq++) {
    const event = timeline.checked.trace.events[seq];
    if (event) applyEvent(next, event, timeline.index, timeline.checked.unknown[seq] === true);
  }
  return freeze(next);
}
