// Scenes the renderer tests draw: every frame and every step transition of a timeline.
import { buildTimeline, type Timeline } from '../../src/scheduler/timeline.ts';
import { beginStep } from '../../src/scene/reducer.ts';
import type { MotionMode } from '../../src/scheduler/motion.ts';
import type { Frame, StepTransition } from '../../src/render/renderer.ts';
import type { Lesson } from '../../src/types/index.ts';
import { example, lesson, traceExamples } from '../helpers.ts';

export interface Case {
  readonly name: string;
  readonly timeline: Timeline;
}

/** The toy lesson with its trace, the B1 lesson with its trace, and every example without a lesson. */
export function cases(motion: MotionMode = 'full'): Case[] {
  const withLesson: [string, string, Lesson][] = [
    ['toy', 'toy-request-response.json', lesson('toy-lesson.json')],
    ['b1', 'idempotent-retry.json', lesson('b1-lesson.json')],
  ];
  return [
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

export function transitionAt(timeline: Timeline, index: number): StepTransition {
  const step = timeline.steps[index];
  const from = timeline.frames[index];
  const after = timeline.frames[index + 1];
  if (!step || !from || !after) throw new Error(`no step ${String(index)}`);
  return { timeline, step, before: beginStep(from, index), after, motion: timeline.motion };
}
