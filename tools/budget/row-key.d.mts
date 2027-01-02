// Types of row-key.mjs for the frame spec (packages/site/e2e/perf).
/** The plan of a run (frame-plan.mjs): the key of each row, and the rows that do not play. */
export interface FramePlan {
  readonly rows: Readonly<Record<string, { readonly key: string; readonly files: string[] }>>;
  readonly same: Readonly<Record<string, { readonly sha: string; readonly run: number }>>;
}
export function rowsToPlay(names: readonly string[], plan: FramePlan | undefined): string[];
