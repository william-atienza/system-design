import { formatCount } from './money.ts';

/** Simulated time in words: digits grouped in threes with U+202F, as amounts are (TYP-12). */
export function formatMs(ms: number): string {
  return `${formatCount(String(Math.trunc(ms)))} ms`;
}
