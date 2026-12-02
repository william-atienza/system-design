// The key-list dialog, opened by `?` or its button (A11Y-20, A11Y-29). A native <dialog>: modal,
// Escape closes it, Tab stays inside it and can always leave through Close, so it is no trap
// (A11Y-24). Closing returns focus to the control that opened it. Text goes in with
// `textContent` only.
import { KEY_LIST } from './keymap.ts';

export interface KeyDialog {
  readonly element: HTMLElement;
  readonly isOpen: boolean;
  open(opener: HTMLElement | null): void;
  close(): void;
  toggle(opener: HTMLElement | null): void;
}

interface DialogLike extends HTMLElement {
  showModal?: () => void;
  close?: () => void;
}

let counter = 0;

export function createKeyDialog(
  doc: Document,
  options: { readonly singleKeysOn: () => boolean; readonly prefix?: string },
): KeyDialog {
  counter += 1;
  const titleId = `${options.prefix ?? 'ls-'}key-dialog-title-${String(counter)}`;
  const dialog = doc.createElement('dialog') as DialogLike;
  dialog.setAttribute('class', 'ls-key-dialog');
  dialog.setAttribute('aria-labelledby', titleId);

  const title = doc.createElement('h2');
  title.setAttribute('id', titleId);
  title.textContent = 'Keyboard shortcuts';
  dialog.appendChild(title);

  const note = doc.createElement('p');
  note.setAttribute('class', 'ls-key-dialog-note');
  dialog.appendChild(note);

  const table = doc.createElement('table');
  const caption = doc.createElement('caption');
  caption.textContent = 'Keys and what they do';
  table.appendChild(caption);
  const head = doc.createElement('tr');
  for (const label of ['Key', 'Action', 'Where']) {
    const th = doc.createElement('th');
    th.setAttribute('scope', 'col');
    th.textContent = label;
    head.appendChild(th);
  }
  table.appendChild(head);
  for (const row of KEY_LIST) {
    const tr = doc.createElement('tr');
    const key = doc.createElement('th');
    key.setAttribute('scope', 'row');
    key.textContent = row.key;
    tr.appendChild(key);
    for (const text of [row.action, row.scope]) {
      const td = doc.createElement('td');
      td.textContent = text;
      tr.appendChild(td);
    }
    table.appendChild(tr);
  }
  dialog.appendChild(table);

  const closeButton = doc.createElement('button');
  closeButton.setAttribute('type', 'button');
  closeButton.setAttribute('class', 'ls-button');
  closeButton.setAttribute('data-control', 'close');
  closeButton.textContent = 'Close';
  dialog.appendChild(closeButton);

  let opener: HTMLElement | null = null;
  let open = false;

  const close = (): void => {
    if (!open) return;
    open = false;
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
    const back = opener;
    opener = null;
    back?.focus();
  };

  closeButton.addEventListener('click', close);
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    close();
  });
  // A native Escape or backdrop close arrives as `close`; keep the state and focus in step.
  dialog.addEventListener('close', () => {
    if (!open) return;
    open = false;
    const back = opener;
    opener = null;
    back?.focus();
  });

  return {
    element: dialog,
    get isOpen() {
      return open;
    },
    open(from) {
      if (open) return;
      note.textContent = options.singleKeysOn()
        ? 'Single-key shortcuts work while focus is inside the player.'
        : 'Single-key shortcuts are off. Controls work with Tab, Enter and Space.';
      opener = from;
      open = true;
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
      closeButton.focus();
    },
    close,
    toggle(from) {
      if (open) close();
      else this.open(from);
    },
  };
}
