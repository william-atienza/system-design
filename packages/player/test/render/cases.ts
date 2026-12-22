// Scenes the renderer tests draw: every frame and every step transition of a timeline.
import { buildTimeline, type Timeline } from '../../src/scheduler/timeline.ts';
import { beginStep } from '../../src/scene/reducer.ts';
import { SCENE_WIDTH, type MotionMode } from '../../src/scheduler/motion.ts';
import type { Frame, StepTransition } from '../../src/render/renderer.ts';
import type { Lesson, Trace } from '../../src/types/index.ts';
import { example, lesson, traceExamples } from '../helpers.ts';

export interface Case {
  readonly name: string;
  readonly timeline: Timeline;
}

const eur = (minor: string) => ({ minor, currency: 'EUR' });

/**
 * A synthetic faulted run for the golden frames: async, replication and lossy edges, a dropped
 * message and its cross badge, a timeout and its hourglass, a compensating release with its
 * back-arrow tag and a refunding chip, a struck row, a hold field and an injected ghost copy.
 */
export function faulted(): { trace: Trace; lesson: Lesson } {
  const base = example('idempotent-retry.json');
  const events = [
    { kind: 'marker', actor: 'client', marker: 'intro', payload: {} },
    {
      kind: 'send',
      actor: 'client',
      edge: 'client-to-api',
      marker: 'request',
      payload: { msg: 'm1', op: 'pay', key: 'w-1', amount: eur('5000') },
    },
    { kind: 'receive', actor: 'api', edge: 'client-to-api', payload: { msg: 'm1' } },
    {
      kind: 'row-insert',
      actor: 'wallets',
      payload: {
        table: 'wallets',
        key: 'w-1',
        row: { status: 'active', 'funds-hold': eur('5000'), balance: eur('20000') },
      },
    },
    { kind: 'state', actor: 'api', payload: { from: 'checking', to: 'processing' } },
    {
      kind: 'send',
      actor: 'api',
      edge: 'api-to-broker',
      marker: 'capture',
      payload: { msg: 'm2', op: 'capture' },
    },
    {
      kind: 'drop',
      edge: 'api-to-broker',
      marker: 'capture-lost',
      payload: { msg: 'm2', reason: 'fault' },
    },
    {
      kind: 'timeout',
      actor: 'api',
      marker: 'gives-up',
      payload: { msg: 'm2', after: 500 },
    },
    {
      kind: 'send',
      actor: 'api',
      edge: 'api-to-wallets',
      marker: 'release',
      payload: { msg: 'm3', op: 'release-hold', key: 'w-1' },
    },
    {
      kind: 'state',
      actor: 'api',
      payload: { from: 'timed-out', to: 'refunding', cause: 'fault' },
    },
    {
      kind: 'send',
      actor: 'wallets',
      edge: 'wallets-to-replica',
      marker: 'replicate',
      payload: { msg: 'm4', op: 'replicate' },
    },
    { kind: 'receive', actor: 'wallets', edge: 'api-to-wallets', payload: { msg: 'm3' } },
    {
      kind: 'row-update',
      actor: 'wallets',
      payload: {
        table: 'wallets',
        key: 'w-1',
        changes: [{ field: 'status', from: 'active', to: 'cancelled' }],
      },
    },
    {
      kind: 'send',
      actor: 'client',
      edge: 'client-to-api',
      payload: { msg: 'm5', op: 'pay', key: 'w-1', duplicate_of: 'm1', injected: true },
    },
  ];
  const times = [0, 0, 30, 31, 32, 33, 40, 540, 541, 542, 560, 561, 562, 562];
  const trace = {
    ...base,
    faults: [
      {
        id: 'drop-capture',
        kind: 'drop',
        target: 'api-to-broker',
        params: { nth: { qty: '1', unit: 'messages' } },
      },
    ],
    actors: [
      { id: 'client', kind: 'client' },
      { id: 'api', kind: 'service' },
      { id: 'broker', kind: 'queue' },
      { id: 'wallets', kind: 'store' },
      { id: 'replica', kind: 'store' },
    ],
    edges: [
      { id: 'client-to-api', from: 'client', to: 'api' },
      { id: 'api-to-broker', from: 'api', to: 'broker' },
      { id: 'api-to-wallets', from: 'api', to: 'wallets' },
      { id: 'wallets-to-replica', from: 'wallets', to: 'replica' },
    ],
    events: events.map((e, seq) => ({ seq, t: times[seq] ?? 0, ...e })),
  } as unknown as Trace;
  const b1 = lesson('b1-lesson.json');
  const markers = [
    'intro',
    'request',
    'capture',
    'capture-lost',
    'gives-up',
    'release',
    'replicate',
  ];
  const parts = ['stakes', 'naive', 'naive', 'break', 'break', 'fix', 'fix'];
  const cards = [
    'situation',
    'mechanism',
    'mechanism',
    'failure',
    'failure',
    'mechanism',
    'mechanism',
  ];
  const faultedLesson = {
    ...b1,
    scene: {
      actors: [
        { id: 'client', name: 'Mobile app', icon: 'mobile-app', zone: 'customer', x: 304, y: 96 },
        {
          id: 'api',
          name: 'Payments API',
          icon: 'payments-service',
          zone: 'services',
          x: 304,
          y: 336,
        },
        { id: 'broker', name: 'Broker', icon: 'message-broker', zone: 'services', x: 840, y: 336 },
        { id: 'wallets', name: 'Wallets', icon: 'database', zone: 'data', x: 304, y: 552 },
        { id: 'replica', name: 'Replica', icon: 'database', zone: 'data', x: 840, y: 552 },
      ],
      edges: [
        { id: 'client-to-api', from: 'client', to: 'api', style: 'sync' },
        { id: 'api-to-broker', from: 'api', to: 'broker', style: 'async' },
        { id: 'api-to-wallets', from: 'api', to: 'wallets', style: 'sync' },
        { id: 'wallets-to-replica', from: 'wallets', to: 'replica', style: 'replication' },
      ],
    },
    invariants: [],
    steps: markers.map((marker, i) => ({
      id: `s-${marker}`,
      part: parts[i],
      card: cards[i],
      marker,
    })),
  } as unknown as Lesson;
  return { trace, lesson: faultedLesson };
}

/** The toy lesson with its trace, the B1 lesson with its trace, and every example without a lesson. */
export function cases(motion: MotionMode = 'full'): Case[] {
  const withLesson: [string, string, Lesson][] = [
    ['toy', 'toy-request-response.json', lesson('toy-lesson.json')],
    ['b1', 'idempotent-retry.json', lesson('b1-lesson.json')],
  ];
  const f = faulted();
  return [
    { name: 'faulted', timeline: buildTimeline({ ...f, motion }) },
    ...withLesson.map(([name, trace, l]) => ({
      name,
      timeline: buildTimeline({ trace: example(trace), lesson: l, motion }),
    })),
    ...traceExamples().map((file) => ({
      name: file.replace(/\.json$/, ''),
      timeline: buildTimeline({ trace: example(file), motion }),
    })),
  ];
}

export function frameAt(timeline: Timeline, position: number): Frame {
  const state = timeline.frames[position];
  if (!state) throw new Error(`no frame ${String(position)}`);
  return {
    spec: timeline.spec,
    state,
    motion: timeline.motion,
    step: position === 0 ? null : (timeline.steps[position - 1] ?? null),
  };
}

/** The frame with every node at its mirror place, so that each message to the right goes left. */
export function mirrored(frame: Frame): Frame {
  const nodes = frame.spec.nodes.map((n) => ({ ...n, x: SCENE_WIDTH - n.x }));
  return { ...frame, spec: { ...frame.spec, nodes } };
}

export function transitionAt(timeline: Timeline, index: number): StepTransition {
  const step = timeline.steps[index];
  const from = timeline.frames[index];
  const after = timeline.frames[index + 1];
  if (!step || !from || !after) throw new Error(`no step ${String(index)}`);
  return { timeline, step, before: beginStep(from, index), after, motion: timeline.motion };
}
