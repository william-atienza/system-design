// Shared test helpers: contract examples, lesson fixtures, a fake Web Animations clock and a
// renderer that turns every intent into one opacity animation on a fake element.
import { readFileSync, readdirSync } from 'node:fs';
import type { AnimationHandle, Animatable, MotionKeyframe } from '../src/anim/driver.ts';
import type { MotionSpec, Renderer, StepTransition, Frame } from '../src/render/renderer.ts';
import type { Lesson, Trace, TraceEvent } from '../src/types/index.ts';

const examples = new URL('../../../docs/contracts/examples/', import.meta.url);
const fixtures = new URL('./fixtures/', import.meta.url);

export function example(name: string): Trace {
  return JSON.parse(readFileSync(new URL(name, examples), 'utf8')) as Trace;
}

/** Every valid trace example (requests and errors are other documents). */
export function traceExamples(): string[] {
  return readdirSync(examples)
    .filter((f) => f.endsWith('.json') && !/^(request|error)-/.test(f))
    .sort();
}

export function lesson(name: string): Lesson {
  return JSON.parse(readFileSync(new URL(name, fixtures), 'utf8')) as Lesson;
}

/** A deep copy, so a test can mutate a trace without touching the shared fixture. */
/**
 * `duplicate-without-key.json` with a second invariant violated at once: `debits-equal-credits`
 * at seq 8 (360.00 EUR measured), after `charged-once` at seq 7.
 */
export function twoViolations(): Trace {
  const base = clone(example('duplicate-without-key.json'));
  const last = base.events.at(-1);
  const inv = base.events.find((e) => e.kind === 'invariant');
  if (last === undefined || inv?.kind !== 'invariant') throw new Error('fixture changed');
  // The wire event as JSON, so the branded wire types need no cast one field at a time.
  const second = JSON.parse(
    JSON.stringify(inv)
      .replace('"seq":7', '"seq":8')
      .replace('"charged-once"', '"debits-equal-credits"')
      .replace('"minor":"24000"', '"minor":"36000"')
      // The trace check re-checks the arithmetic (#187): 360.00 - 120.00 = 240.00 EUR.
      .replace('"discrepancy":{"minor":"12000"', '"discrepancy":{"minor":"24000"'),
  ) as TraceEvent;
  return { ...base, events: [...base.events.slice(0, -1), second, { ...last, seq: 9 }] };
}

export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Let pending promise callbacks run, without any timer. */
export async function flush(rounds = 50): Promise<void> {
  for (let i = 0; i < rounds; i++) await Promise.resolve();
}

type PlayState = 'running' | 'paused' | 'finished' | 'idle';

/** A fake Animation on a manual clock. */
export class FakeAnimation implements AnimationHandle {
  readonly finished: Promise<unknown>;
  playbackRate = 1;
  playState: PlayState = 'running';
  currentTime = 0;
  startTime: unknown = null;
  readonly end: number;
  readonly keyframes: readonly MotionKeyframe[];
  #resolve: () => void = () => undefined;
  #reject: (e: Error) => void = () => undefined;

  constructor(end: number, keyframes: readonly MotionKeyframe[] = []) {
    this.end = end;
    this.keyframes = keyframes;
    this.finished = new Promise<void>((resolve, reject) => {
      this.#resolve = resolve;
      this.#reject = reject;
    });
    // A real Animation's finished promise is handled when cancelled; mirror that.
    this.finished.catch(() => undefined);
    if (end <= 0) this.#finish();
  }
  #finish(): void {
    this.playState = 'finished';
    this.currentTime = this.end;
    this.#resolve();
  }
  tick(ms: number): void {
    if (this.playState !== 'running') return;
    this.currentTime += ms * this.playbackRate;
    if (this.currentTime >= this.end) this.#finish();
  }
  play(): void {
    if (this.playState === 'paused') this.playState = 'running';
  }
  pause(): void {
    if (this.playState === 'running') this.playState = 'paused';
  }
  cancel(): void {
    if (this.playState === 'finished' || this.playState === 'idle') {
      this.playState = 'idle';
      return;
    }
    this.playState = 'idle';
    this.#reject(new Error('AbortError'));
  }
}

/** The fake document timeline: every animation it made, advanced by hand. */
export class FakeTimeline {
  readonly animations: FakeAnimation[] = [];
  make(end: number, keyframes: readonly MotionKeyframe[] = []): FakeAnimation {
    const a = new FakeAnimation(end, keyframes);
    this.animations.push(a);
    return a;
  }
  clock = (duration: number): AnimationHandle => this.make(duration);
  element(): Animatable {
    return {
      animate: (keyframes, options) => {
        const delay = typeof options.delay === 'number' ? options.delay : 0;
        const duration = typeof options.duration === 'number' ? options.duration : 0;
        return this.make(delay + duration, keyframes);
      },
    };
  }
  advance(ms: number): void {
    for (const a of this.animations) a.tick(ms);
  }
  count(state: PlayState): number {
    return this.animations.filter((a) => a.playState === state).length;
  }
}

/** A renderer that records frames and animates one fake element per intent. */
export class RecordingRenderer implements Renderer {
  readonly frames: Frame[] = [];
  readonly staged: StepTransition[] = [];
  readonly timeline: FakeTimeline | undefined;
  constructor(timeline?: FakeTimeline) {
    this.timeline = timeline;
  }
  render(frame: Frame): void {
    this.frames.push(frame);
  }
  stage(transition: StepTransition): readonly MotionSpec[] {
    this.staged.push(transition);
    const tl = this.timeline;
    if (!tl) return [];
    return transition.step.intents
      .map((intent, n) => ({ intent, n }))
      .filter(({ intent }) => intent.seq >= 0)
      .map(({ intent, n }) => ({
        intent: n,
        target: tl.element(),
        keyframes: [{ opacity: 0 }, { opacity: 1 }],
        timing: { delay: intent.start, duration: intent.duration, easing: 'linear' },
      }));
  }
  destroy(): void {
    /* nothing held */
  }
}
