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
  args?: { name?: string; client?: string; data?: Record<string, unknown> };
}
export function frameWork(events: readonly TraceEvent[]): {
  frames: number[];
  worst: number;
  p95: number;
};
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
  method: { runs: number; replays: number; spread: number };
}
export interface Results {
  /** Per lesson id. */
  frameWork1x?: Record<string, { worst: number[]; p95: number[] }>;
  frameWork4x?: Record<string, { worst: number[]; p95: number[] }>;
  heap?: { runs: number[] };
  simRun?: { runs: Record<string, number[]> };
  idle?: { runs: Record<string, string[][]> };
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
}
export function judge(results: Results, budgets: Budgets): Row[];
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
