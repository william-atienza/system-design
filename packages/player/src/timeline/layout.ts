// The timeline model (TL-1 to TL-13): lanes, marks, brackets, axis ticks, step spans and the
// metric counters, computed once per trace. The trace is precomputed, so nothing here depends
// on the playhead: scrubbing only moves the band and the playhead over this layout.
//
// Marks are capped (MARKS_MAX) so the track holds a bounded number of elements, whatever the
// length of the trace (PERF-1). Violation flags come first (a run's failures are never hidden);
// the rest is picked round-robin across the steps, so that every step keeps a mark before any
// step keeps a second one. The marks that do not fit are counted (`truncated`) and left to the
// transcript, which the track says in words.
//
// The element bound (TIMELINE_ELEMENTS_MAX) holds because a scene has at most NODES_MAX nodes
// (NEP-31): lanes are 3 elements each, a bar 4, a diamond 3, a flag 5.
import {
  addMinorUnits,
  formatAmount,
  formatWireAmount,
  parseMoney,
  type MinorUnits,
  type Money,
} from '../money.ts';
import { quantityReading, boundOf } from '../invariant-bar/quantity.ts';
import { afterComma } from '../card/state-diff.ts';
import { isCompensatingOp } from '../scene/vocabulary.ts';
import type { Timeline } from '../scheduler/timeline.ts';
import type { TraceEvent } from '../types/index.ts';

/** The track's default width (an SVG viewBox); the controller passes the measured width instead,
 * so one user unit is one pixel and nothing is scaled below its size (1.4.11, 2.5.8). */
export const TRACK_WIDTH = 1200;
/** The narrowest track laid out; a narrower container scrolls it sideways. */
export const TRACK_MIN_WIDTH = 480;
/** The lane names' column; the longest name of the lessons fits at 14 px. */
export const GUTTER = 200;
/** The most nodes a scene has (NEP-31), so the most lanes. */
export const NODES_MAX = 9;
/** Room kept at the right end of the axis for the last mark and its glyph. */
export const AXIS_PAD = 24;
export const LANE_HEIGHT = 24;
/** Tick labels on the first row, the `concurrent` labels on the second. */
export const AXIS_HEIGHT = 44;
export const BAR_HEIGHT = 12;
export const BAR_MIN_WIDTH = 8;
export const MARK_SIZE = 24;
/** Marks drawn at most; the element budget of the track (PERF-1) rests on it. */
export const MARKS_MAX = 24;
/** The smallest pointer target of a mark, per axis (WCAG 2.5.8). */
export const HIT_MIN = 24;
export const BRACKETS_MAX = 4;
export const TICKS_MAX = 5;
/** The width of a tick label's character (12 px monospace) and the gap kept between labels. */
export const TICK_CHAR = 7.2;
export const TICK_GAP = 8;
const tickLabel = (t: number): string => `${String(t)} ms`;
/** The element budget of the whole track at its worst case, asserted by the tests. */
export const TIMELINE_ELEMENTS_MAX = 180;

export type Outcome = 'in-flight' | 'committed' | 'failed' | 'waiting' | 'ghost' | 'compensating';
export type MarkKind = 'bar' | 'diamond' | 'flag';

export interface Mark {
  /** `bar:<msg>`, `bar:<msg>#<seq>` for a redelivery, `diamond:<seq>` or `flag:<seq>`. */
  readonly id: string;
  readonly kind: MarkKind;
  /** The event that selects: the send of a bar, the event of a diamond or flag. */
  readonly seq: number;
  readonly step: number;
  readonly lane: number;
  /** The scene node to focus on selection (TL-11), or null for a flag. */
  readonly node: string | null;
  /** Simulated ms. A bar ends at `t1`; a bar still in flight at the run's end has t1 = null. */
  readonly t0: number;
  readonly t1: number | null;
  readonly x: number;
  readonly width: number;
  readonly y: number;
  readonly outcome: Outcome | null;
  /** The pointer target: at least HIT_MIN square, never over another mark's on the lane. */
  readonly hit: { readonly x: number; readonly y: number; readonly width: number };
  /** The step in which a bar ends (its receive, drop or timeout), or null while it is open. */
  readonly endStep: number | null;
  /** Accessible name: states the event (TL-11). */
  readonly name: string;
}

export interface Bracket {
  readonly id: string;
  readonly x: number;
  /** Where the `concurrent` label starts: inside the axis band, clear of the right edge. */
  readonly labelX: number;
  readonly y0: number;
  readonly y1: number;
}

export interface Tick {
  readonly t: number;
  readonly x: number;
  /** The last label ends at its tick, so it stays inside the track. */
  readonly anchor: 'start' | 'end';
}

export interface StepSpan {
  readonly index: number;
  readonly t0: number;
  readonly t1: number;
  readonly x0: number;
  readonly x1: number;
}

export interface Counters {
  readonly elapsed: number;
  /** Sends whose attempt is 2 or more: the resends of a request (TL-13). */
  readonly resends: number;
  readonly messages: number;
  /** Per currency, in the order each first moved money. Never mixed. */
  readonly moved: readonly Money[];
}

export interface TimelineModel {
  readonly lanes: readonly {
    readonly node: string;
    readonly name: string;
    readonly icon: string;
  }[];
  readonly tMax: number;
  readonly width: number;
  readonly height: number;
  readonly marks: readonly Mark[];
  readonly brackets: readonly Bracket[];
  readonly ticks: readonly Tick[];
  readonly steps: readonly StepSpan[];
  /** Counters after `p` steps, for p = 0 to the step count. */
  readonly counters: readonly Counters[];
  /** Marks that did not fit under MARKS_MAX: told in the track, listed in the transcript. */
  readonly truncated: number;
}

const words = (slug: string): string => slug.replaceAll('-', ' ');

/** Group digits in threes with U+202F, as amounts are (TYP-12). */
export function formatMs(ms: number): string {
  return `${String(Math.trunc(ms)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} ms`;
}

const OUTCOME_WORDS: Readonly<Record<Outcome, string>> = {
  'in-flight': 'in flight',
  committed: 'committed',
  failed: 'failed, dropped',
  waiting: 'waiting, timed out',
  ghost: 'ghost, duplicate delivery',
  compensating: 'compensating',
};

function hasMoney(fields: readonly unknown[]): boolean {
  return fields.some((v) => typeof v === 'object' && v !== null && Object.hasOwn(v, 'minor'));
}

interface Pending {
  readonly mark: Omit<Mark, 'x' | 'width' | 'y' | 'hit'>;
}

/** Pick at most `max` of the bars and diamonds, round-robin across the steps. */
function spread(items: readonly Pending[], max: number): Pending[] {
  if (max <= 0) return [];
  const byStep = new Map<number, Pending[]>();
  // Bars come before diamonds within a step, as they carry the message.
  const ordered = [
    ...items.filter((p) => p.mark.kind === 'bar'),
    ...items.filter((p) => p.mark.kind !== 'bar'),
  ];
  for (const p of ordered) byStep.set(p.mark.step, [...(byStep.get(p.mark.step) ?? []), p]);
  const steps = [...byStep.keys()].sort((a, b) => a - b);
  const picked: Pending[] = [];
  for (let round = 0; picked.length < max; round++) {
    let any = false;
    for (const step of steps) {
      const p = byStep.get(step)?.[round];
      if (p === undefined) continue;
      any = true;
      picked.push(p);
      if (picked.length >= max) break;
    }
    if (!any) break;
  }
  return picked;
}

export function computeTimeline(timeline: Timeline, width: number = TRACK_WIDTH): TimelineModel {
  const events: readonly TraceEvent[] = timeline.checked.trace.events;
  const lanes = timeline.spec.nodes.map((n) => ({ node: n.id, name: n.name, icon: n.icon }));
  const laneOf = new Map(lanes.map((l, i) => [l.node, i] as const));
  const nameOf = (id: string): string => lanes[laneOf.get(id) ?? -1]?.name ?? words(id);
  const edgeOf = new Map(timeline.spec.edges.map((e) => [e.id, e] as const));
  const invariantLabel = new Map(timeline.spec.invariants.map((i) => [i.id, i.label] as const));
  const tAt = (seq: number): number => events[seq]?.t ?? 0;
  const stepOf = (seq: number): number => timeline.stepOfSeq[seq] ?? 0;
  const tMax = Math.max(1, events.at(-1)?.t ?? 1);

  // ---- message bars: one per message, one more per redelivery (a ghost) ----
  const timeouts = new Map<string, number>();
  for (const e of events) {
    if (e.kind === 'timeout' && !timeouts.has(e.payload.msg)) timeouts.set(e.payload.msg, e.seq);
  }
  const bars: Pending[] = [];
  for (const info of timeline.checked.messages.values()) {
    const send = events[info.sendSeq];
    if (send?.kind !== 'send') continue;
    const lane = laneOf.get(send.actor);
    if (lane === undefined) continue;
    const timeoutSeq = timeouts.get(info.msg);
    let t1: number | null = info.endT;
    let endSeq: number | null = info.endSeq;
    let outcome: Outcome = 'in-flight';
    if (info.endKind === 'receive') {
      outcome = isCompensatingOp(send.payload.op) ? 'compensating' : 'committed';
    } else if (info.endKind === 'drop') {
      outcome = 'failed';
    } else if (timeoutSeq !== undefined) {
      outcome = 'waiting';
      t1 = tAt(timeoutSeq);
      endSeq = timeoutSeq;
    }
    bars.push({
      mark: describeBar(
        `bar:${info.msg}`,
        send.seq,
        info.sendT,
        t1,
        endSeq,
        outcome,
        lane,
        send.actor,
      ),
    });
  }
  for (const seq of timeline.checked.redeliveries) {
    const receive = events[seq];
    if (receive?.kind !== 'receive') continue;
    const info = timeline.checked.messages.get(receive.payload.msg);
    if (!info) continue;
    const send = events[info.sendSeq];
    if (send?.kind !== 'send') continue;
    const lane = laneOf.get(send.actor);
    if (lane === undefined) continue;
    bars.push({
      mark: describeBar(
        `bar:${info.msg}#${String(seq)}`,
        send.seq,
        info.sendT,
        receive.t,
        seq,
        'ghost',
        lane,
        send.actor,
      ),
    });
  }
  bars.sort((a, b) => a.mark.seq - b.mark.seq || a.mark.t0 - b.mark.t0);

  function describeBar(
    id: string,
    seq: number,
    t0: number,
    t1: number | null,
    endSeq: number | null,
    outcome: Outcome,
    lane: number,
    actor: string,
  ): Pending['mark'] {
    const send = events[seq];
    const op = send?.kind === 'send' ? send.payload.op : '';
    const to = send?.kind === 'send' ? edgeOf.get(send.edge)?.to : undefined;
    const span = t1 === null ? 'in flight' : formatMs(t1 - t0);
    return {
      id,
      kind: 'bar',
      seq,
      step: stepOf(seq),
      lane,
      node: actor,
      t0,
      t1,
      outcome,
      endStep: endSeq === null ? null : stepOf(endSeq),
      name: `${words(op).toUpperCase()}, ${nameOf(actor)}${to === undefined ? '' : ` to ${nameOf(to)}`}, ${span}, ${OUTCOME_WORDS[outcome]}`,
    };
  }

  // ---- diamonds (money) and flags (violations) ----
  const diamonds: Pending[] = [];
  const flags: Pending[] = [];
  const counters: Counters[] = [];
  for (const e of events) {
    if (timeline.checked.unknown[e.seq] === true) continue;
    if (e.kind === 'invariant' && e.payload.status === 'violated') {
      // An at-most violation reads as the bar does: "past the 500 ms limit (501 ms measured)".
      const reading = quantityReading(e.payload);
      const measured =
        reading !== null && boundOf(e.payload) === 'at-most'
          ? afterComma(reading.value)
          : `measured ${formatWireAmount(e.payload.measured)}`;
      flags.push({
        mark: {
          id: `flag:${String(e.seq)}`,
          kind: 'flag',
          seq: e.seq,
          step: stepOf(e.seq),
          lane: 0,
          node: null,
          t0: e.t,
          t1: e.t,
          outcome: 'failed',
          endStep: stepOf(e.seq),
          name: `Violated: ${invariantLabel.get(e.payload.id) ?? words(e.payload.id)}, ${measured}, ${formatMs(e.t)}`,
        },
      });
      continue;
    }
    const lane = 'actor' in e && typeof e.actor === 'string' ? laneOf.get(e.actor) : undefined;
    if (lane === undefined || !('actor' in e)) continue;
    let what: string | null = null;
    if (e.kind === 'post-entry') {
      const amount = formatAmount(parseMoney(e.payload.amount.minor, e.payload.amount.currency));
      what = `${nameOf(e.actor)} posts ${e.payload.side} ${amount}`;
    } else if (e.kind === 'row-insert' && hasMoney(Object.values(e.payload.row))) {
      what = `${nameOf(e.actor)} inserts ${e.payload.key} in ${words(e.payload.table)}`;
    } else if (
      e.kind === 'row-update' &&
      hasMoney(e.payload.changes.flatMap((c) => [c.from, c.to]))
    ) {
      what = `${nameOf(e.actor)} updates ${e.payload.key} in ${words(e.payload.table)}`;
    }
    if (what === null) continue;
    diamonds.push({
      mark: {
        id: `diamond:${String(e.seq)}`,
        kind: 'diamond',
        seq: e.seq,
        step: stepOf(e.seq),
        lane,
        node: e.actor,
        t0: e.t,
        t1: e.t,
        outcome: null,
        endStep: stepOf(e.seq),
        name: `${what}, ${formatMs(e.t)}`,
      },
    });
  }

  // ---- the cap, then geometry ----
  const keptFlags = flags.slice(0, MARKS_MAX);
  const picked = [...keptFlags, ...spread([...bars, ...diamonds], MARKS_MAX - keptFlags.length)];
  const truncated = flags.length + bars.length + diamonds.length - picked.length;
  picked.sort((a, b) => a.mark.seq - b.mark.seq || a.mark.t0 - b.mark.t0);

  const axisWidth = Math.max(1, width - GUTTER - AXIS_PAD);
  const x = (t: number): number => GUTTER + Math.round((t / tMax) * axisWidth * 10) / 10;
  const height = AXIS_HEIGHT + lanes.length * LANE_HEIGHT;
  const taken = new Set<string>();
  const placed: Omit<Mark, 'hit'>[] = picked.map(({ mark }) => {
    const laneY = AXIS_HEIGHT + mark.lane * LANE_HEIGHT;
    if (mark.kind === 'bar') {
      const x0 = x(mark.t0);
      const x1 = mark.t1 === null ? x(tMax) : x(mark.t1);
      return {
        ...mark,
        x: x0,
        width: Math.max(BAR_MIN_WIDTH, x1 - x0),
        y: laneY + (LANE_HEIGHT - BAR_HEIGHT) / 2,
      };
    }
    // Diamonds and flags never share a spot: a mark at a taken (lane, x) moves right by its size.
    let mx = x(mark.t0);
    const key = (v: number): string => `${mark.kind}:${String(mark.lane)}:${String(v)}`;
    while (taken.has(key(mx))) mx += MARK_SIZE / 2;
    taken.add(key(mx));
    return {
      ...mark,
      x: mx,
      width: 0,
      y: mark.kind === 'flag' ? AXIS_HEIGHT : laneY + LANE_HEIGHT / 2,
    };
  });

  // ---- pointer targets: at least HIT_MIN wide, a lane high, none over another on its lane ----
  const hits = new Map<string, Mark['hit']>();
  const byLane = new Map<number, Omit<Mark, 'hit'>[]>();
  for (const m of placed) byLane.set(m.lane, [...(byLane.get(m.lane) ?? []), m]);
  for (const [lane, laneMarks] of byLane) {
    const natural = (m: Omit<Mark, 'hit'>): { x0: number; w: number } =>
      m.kind === 'bar'
        ? { x0: m.x - Math.max(0, (HIT_MIN - m.width) / 2), w: Math.max(HIT_MIN, m.width) }
        : { x0: (m.kind === 'flag' ? m.x + 6 : m.x) - HIT_MIN / 2, w: HIT_MIN };
    const sorted = [...laneMarks].sort((a, b) => natural(a).x0 - natural(b).x0 || a.seq - b.seq);
    let right = 0;
    sorted.forEach((m, i) => {
      const n = natural(m);
      const x0 = Math.max(n.x0, right);
      const next = sorted[i + 1];
      // A long bar gives way to the mark after it, down to the minimum.
      const w =
        next !== undefined && n.w > HIT_MIN
          ? Math.max(HIT_MIN, Math.min(n.w, natural(next).x0 - x0))
          : n.w;
      hits.set(m.id, {
        x: Math.round(x0 * 10) / 10,
        y: AXIS_HEIGHT + lane * LANE_HEIGHT,
        width: w,
      });
      right = x0 + w;
    });
  }
  const marks: Mark[] = placed.map((m) => ({
    ...m,
    hit: hits.get(m.id) ?? { x: m.x, y: m.y, width: HIT_MIN },
  }));

  // ---- concurrent brackets (TL-7): one per group that has marks on two lanes or more ----
  const groups = new Map<string, number[]>();
  for (const m of marks) {
    const e = events[m.seq];
    const g = e?.concurrent;
    if (g !== undefined) groups.set(g, [...(groups.get(g) ?? []), marks.indexOf(m)]);
  }
  const brackets: Bracket[] = [];
  for (const [group, at] of groups) {
    if (at.length < 2 || brackets.length >= BRACKETS_MAX) continue;
    const members = at.map((i) => marks[i]).filter((m): m is Mark => m !== undefined);
    brackets.push({
      id: `bracket:${group}`,
      x: Math.min(...members.map((m) => m.x)) - 8,
      labelX: Math.max(GUTTER, Math.min(Math.min(...members.map((m) => m.x)) - 8, width - 76)),
      y0: Math.min(...members.map((m) => m.y)) - BAR_HEIGHT / 2,
      y1: Math.max(...members.map((m) => m.y)) + BAR_HEIGHT / 2,
    });
  }

  // ---- ticks and step spans ----
  const count = Math.min(TICKS_MAX, Math.max(2, Math.floor(tMax)));
  const ticks: Tick[] = [];
  for (let i = 0; i < count; i++) {
    const t = Math.round((tMax * i) / (count - 1));
    if (ticks.at(-1)?.t === t) continue;
    ticks.push({ t, x: x(t), anchor: 'start' });
  }
  const lastTick = ticks.pop();
  if (lastTick) ticks.push({ ...lastTick, anchor: 'end' });
  // A label that would meet its neighbour is dropped (RSP-10); the first and the last stay.
  const kept: Tick[] = [];
  const reach = (k: Tick): { from: number; to: number } => {
    const w = tickLabel(k.t).length * TICK_CHAR;
    return k.anchor === 'end'
      ? { from: k.x - 3 - w, to: k.x - 3 }
      : { from: k.x + 3, to: k.x + 3 + w };
  };
  const endTick = ticks.at(-1);
  ticks.forEach((k, i) => {
    if (i === ticks.length - 1) {
      kept.push(k);
      return;
    }
    const prev = kept.at(-1);
    const meetsPrev = prev !== undefined && reach(prev).to + TICK_GAP > reach(k).from;
    const meetsEnd = endTick !== undefined && reach(k).to + TICK_GAP > reach(endTick).from;
    if (!meetsPrev && !meetsEnd) kept.push(k);
  });
  ticks.length = 0;
  ticks.push(...kept);
  const steps: StepSpan[] = timeline.steps.map((s, i) => {
    const t0 = s.first < events.length ? tAt(s.first) : tMax;
    const t1 = s.end > s.first ? Math.max(t0, tAt(s.end - 1)) : t0;
    const x0 = x(t0);
    return { index: i, t0, t1, x0, x1: Math.max(x0 + BAR_MIN_WIDTH / 2, x(t1)) };
  });

  // ---- counters per position ----
  let resends = 0;
  let messages = 0;
  let elapsed = 0;
  const moved = new Map<string, MinorUnits>();
  const snapshot = (): Counters => ({
    elapsed,
    resends,
    messages,
    moved: [...moved].map(([currency, minor]) => parseMoney(minor, currency)),
  });
  counters.push(snapshot());
  for (const s of timeline.steps) {
    for (let seq = s.first; seq < s.end; seq++) {
      const e = events[seq];
      if (!e || timeline.checked.unknown[seq] === true) continue;
      elapsed = Math.max(elapsed, e.t);
      if (e.kind === 'send') {
        messages += 1;
        // TL-13: a resend only (attempt 2 or more); a first send is not a retry.
        if (e.payload.attempt !== undefined && e.payload.attempt > 1) resends += 1;
      } else if (e.kind === 'post-entry' && e.payload.side === 'Dr') {
        const m = parseMoney(e.payload.amount.minor, e.payload.amount.currency);
        const sum = moved.get(m.currency);
        moved.set(m.currency, sum === undefined ? m.minor : addMinorUnits(sum, m.minor));
      }
    }
    counters.push(snapshot());
  }

  return {
    lanes,
    tMax,
    width,
    height,
    marks,
    brackets,
    ticks,
    steps,
    counters,
    truncated,
  };
}
