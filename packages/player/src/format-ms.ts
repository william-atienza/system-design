/** Simulated time in words: digits grouped in threes with U+202F, as amounts are (TYP-12). */
export function formatMs(ms: number): string {
  return `${String(Math.trunc(ms)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f')} ms`;
}
