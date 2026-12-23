// The rows of a text table: the card table, the keyboard shortcuts and the transcript use it.
import { make } from '../icon.ts';

/**
 * Append `rows` to `table`. The first row names the columns, and the first cell of each other row
 * names that row. `fill` puts the content of a cell in its element.
 */
export function appendRows<T>(
  doc: Document,
  table: Element,
  rows: readonly (readonly T[])[],
  fill: (el: Element, cell: T) => void,
): void {
  for (const [r, cells] of rows.entries()) {
    const row = cells.map((cell, c) => {
      const el = r && c ? make(doc, 'td') : make(doc, 'th', { scope: r ? 'row' : 'col' });
      fill(el, cell);
      return el;
    });
    table.appendChild(make(doc, 'tr', {}, row));
  }
}

/** The `fill` of a table whose cells are plain text. */
export const fillText = (el: Element, text: string): void => {
  el.textContent = text;
};
