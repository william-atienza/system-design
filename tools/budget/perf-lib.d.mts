// Types of perf-lib.mjs for the Playwright specs under packages/site/e2e/perf.
export const FRAME_US: number;
export function median(values: readonly number[]): number;
export function percentile(values: readonly number[], p: number): number;
export function spread(values: readonly number[]): number;
export interface TraceEvent {
  ph?: string;
  name?: string;
  pid?: number;
  tid?: number;
  ts?: number;
  dur?: number;
  /** Thread CPU time of a complete event, in microseconds. */
  tdur?: number;
  args?: {
    name?: string;
    client?: string;
    data?: Record<string, unknown>;
    src_file?: string;
    src_func?: string;
  };
}
/** The items that shard `i/n` measures, balanced by `weigh`; every item with no shard. */
export function shardOf<T>(
  items: readonly T[],
  spec: string | undefined,
  weigh?: (item: T) => number,
): T[];
/** tools/budget/frame-times.json. */
export interface FrameTimes {
  rows: Record<string, number>;
}
export function playSeconds(times: FrameTimes, name: string): number;
/** The most time off the CPU that one frame's work can hold, in ms. */
export const OFF_CPU_MAX_MS: number;
export function frameWork(events: readonly TraceEvent[]): {
  frames: number[];
  worst: number;
  p95: number;
  /** The wall-clock sums of the same frames: printed, never gated. */
  wall: number[];
  wallWorst: number;
  /** Wall-clock time minus CPU time of the frame of `wallWorst`. */
  offCpu: number;
  /** Frames off the CPU for more than OFF_CPU_MAX_MS. */
  lost: number;
};
/** How many of `frames` are over `limit` ms. */
export function framesOver(frames: readonly number[], limit: number): number;
/** The frame index, in frameWork's `frames`, of each user-timing mark named `prefix`... */
export function markedFrames(events: readonly TraceEvent[], prefix: string): Map<string, number>;
export function sharedCommits(
  events: readonly TraceEvent[],
  a: string,
  b: string,
): { steps: number; shared: number[] };
export function gcFrames(events: readonly TraceEvent[]): Map<number, number>;
export function afterStepChange(
  marks: ReadonlyMap<string, number>,
  k: number,
  prefix: string,
): { step: string; frames: number } | null;
export interface IdleSeen {
  timeouts: number;
  intervals: number;
  frames: number;
  fired: number;
  framesFired: number;
  liveIntervals: number;
  running: number;
}
export function idleProblems(seen: IdleSeen): string[];
export interface Budgets {
  perf: Record<string, { limit: number }>;
  scene: Record<string, { limit: number }>;
  method: { runs: number; gatePlays1x: number; replays: number; spread: number };
}
/** One frame row's runs. `wall` is the wall-clock worst frame of each run: printed, never gated. */
export interface FrameRuns {
  worst: number[];
  p95: number[];
  wall?: number[];
  /** Frames of each run over 8 ms and over 16 ms, on a full play at 1x: printed, never gated. */
  over8?: number[];
  over16?: number[];
}
export interface Results {
  /** Per lesson id. */
  frameWork1x?: Record<string, FrameRuns>;
  frameWork4x?: Record<string, FrameRuns>;
  heap?: { runs: number[] };
  /** Compare mode (P1-24): B1, naive against fixed. */
  heapCompare?: { runs: number[] };
  simRun?: { runs: Record<string, number[]> };
  idle?: { runs: Record<string, string[][]> };
  /** Compare mode (P1-24): per row label, the steps committed in one frame, one count per run. */
  compareCommit?: Record<string, number[]>;
}
export interface Row {
  name: string;
  value: number;
  limit: number;
  unit: string;
  ok: boolean;
  spread: number;
  stable: boolean;
  detail: string;
  /** The verdict that gates: the ratchet's on a ratchet row, true if report only, else ok and stable. */
  pass: boolean;
  ratchet?: Ratchet;
  /** A full play with no baseline: printed, never gated. */
  reportOnly?: boolean;
  counts?: string;
}
export interface Ratchet {
  baseline: number;
  ceiling: number;
  change: number;
  ok: boolean;
  owner: string;
}
/** tools/budget/frame-baseline.json. */
export interface FrameBaseline {
  tolerance: number;
  rows: Record<string, Record<string, { baseline: number; owner: string }>>;
}
/** The end of the name of a row that plays a lesson to its end. */
export const FULL_PLAY: '-full';
/** The folders of `dir` whose lesson is not a draft, in order. */
export function publishedLessons(dir: string): string[];
/** How many plays the row `lesson` of `key` (`frameWork1x` or `frameWork4x`) has. */
export function playsOf(
  key: string,
  lesson: string,
  method: Budgets['method'],
  baseline: FrameBaseline,
): number;
export function reportOnly(lesson: string, base: { baseline: number } | undefined): boolean;
export function judge(results: Results, budgets: Budgets, baseline?: FrameBaseline): Row[];
export function ratchet(
  value: number,
  baseline: number,
  tolerance: number,
  owner?: string,
): Ratchet;
/** Each baseline of `head` above `main`'s, each row new to the ratchet, a wider tolerance. */
export function baselineRises(
  main: FrameBaseline,
  head: FrameBaseline,
  measured?: readonly string[],
): string[];
export function formatRow(row: Row): string;
export const PROFILE_FRAMES: number;
export const PROFILE_CATEGORIES: string[];
export const PROFILE_REGION_CATEGORIES: string[];
export const REGIONS: [string, string][];
export function kindOf(name: string): 'script' | 'style' | 'layout' | 'paint' | 'other';
export function regionOfClient(text: string): string | undefined;
export function regionInPage(this: Node, regions: [string, string][]): string;
export function regionOfDetached(value: string): string | undefined;
export function profileNodeIds(events: readonly TraceEvent[]): number[];
export interface ProfiledFrame {
  index: number;
  startMs: number;
  total: number;
  script: number;
  style: number;
  layout: number;
  paint: number;
  other: number;
  forced: { style: number; layout: number };
  regions: {
    style: Record<string, number>;
    layout: Record<string, number>;
    paint: Record<string, number>;
  };
  reasons: Record<string, number>;
  counts: {
    restyled: Record<string, number>;
    layoutInvalidated: Record<string, number>;
    displayItems: Record<string, number>;
  };
}
export function frameProfile(
  events: readonly TraceEvent[],
  regionOf: (nodeId: number | undefined) => string | undefined,
  limit: number,
): { worst: ProfiledFrame; over: number; frames: ProfiledFrame[] };
export function formatProfileFrame(frame: ProfiledFrame, mode?: 'kinds' | 'regions'): string;
