// The rows of a text table: the card table, the keyboard shortcuts and the transcript use it.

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
    const tr = doc.createElement('tr');
    for (const [c, cell] of cells.entries()) {
      const el = doc.createElement(r && c ? 'td' : 'th');
      if (!r || !c) el.setAttribute('scope', r ? 'row' : 'col');
      fill(el, cell);
      tr.appendChild(el);
    }
    table.appendChild(tr);
  }
}

/** The `fill` of a table whose cells are plain text. */
export const fillText = (el: Element, text: string): void => {
  el.textContent = text;
};
