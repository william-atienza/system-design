// Types of lib.mjs for the browser test of the script rows (packages/site/e2e/a11y).
export type SizedFile = { readonly file: string; readonly bytes: number };
export type PageMeasure = {
  readonly page: string;
  /** Row 1: the scripts the page loads at the start. */
  readonly js: readonly SizedFile[];
  /** In row 2 only: the scripts the page loads when the reader opens a feature. */
  readonly featureJs: readonly SizedFile[];
};
export function loadParser(root: string): Promise<unknown>;
export function pagesOf(dist: string): string[];
export function measurePage(
  parser: unknown,
  dist: string,
  base: string,
  page: string,
): PageMeasure | null;
