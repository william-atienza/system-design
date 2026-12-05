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
  args?: { name?: string };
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
  frameWork1x?: { worst: number[]; p95: number[] };
  frameWork4x?: { worst: number[]; p95: number[] };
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
