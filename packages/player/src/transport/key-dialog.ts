// The key-list dialog, opened by `?` or its button (A11Y-20, A11Y-29). A native <dialog>: modal,
// Escape closes it, Tab stays inside it and can always leave through Close, so it is no trap
// (A11Y-24). Closing returns focus to the control that opened it. Text goes in with
// `textContent` only.
import { appendRows, fillText } from '../a11y/table.ts';
import { make, makeButton } from '../icon.ts';
import { KEY_LIST } from './keymap.ts';

export interface Dialog {
  readonly element: HTMLElement;
  readonly isOpen: boolean;
  open(opener: HTMLElement | null): void;
  close(): void;
  toggle(opener: HTMLElement | null): void;
  destroy(): void;
}

interface DialogLike extends HTMLElement {
  showModal?: () => void;
  close?: () => void;
}

export interface DialogParts {
  readonly dialog: Dialog;
  readonly title: HTMLElement;
  readonly closeButton: HTMLElement;
}

/**
 * What the key list and the transcript share: a native modal <dialog> with a title and a Close
 * button (A11Y-24). Escape and Close close it, and focus goes back when it closes. A native close
 * (a backdrop click, a cancel) arrives as `close`: the state and the focus stay in step.
 */
export function createDialog(
  doc: Document,
  options: {
    /** The class, without `ls-`. */
    readonly name: string;
    readonly titleId: string;
    readonly title: string;
    /** `data-control` of the Close button. */
    readonly close: string;
    /** Runs before the dialog shows. */
    readonly prepare: () => void;
    /** Where focus goes when the dialog closes. */
    readonly back: (opener: HTMLElement | null) => HTMLElement | null;
  },
): DialogParts {
  const { titleId } = options;
  const element: DialogLike = make(doc, 'dialog', {
    class: `ls-${options.name}`,
    'aria-labelledby': titleId,
  });
  const closeButton = makeButton(doc, { 'data-control': options.close }, 'Close');
  let opener: HTMLElement | null = null;
  let isOpen = false;

  // Runs once for each close: `close` calls it, and so does the event of a native close.
  const ended = (): void => {
    if (!isOpen) return;
    isOpen = false;
    const from = opener;
    opener = null;
    options.back(from)?.focus();
  };
  const close = (): void => {
    if (!isOpen) return;
    if (typeof element.close === 'function') element.close();
    else element.removeAttribute('open');
    ended();
  };
  closeButton.addEventListener('click', close);
  element.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    close();
  });
  element.addEventListener('close', ended);

  return {
    title: make(doc, 'h2', { id: titleId }, options.title),
    closeButton,
    dialog: {
      element,
      get isOpen() {
        return isOpen;
      },
      open(from) {
        if (isOpen) return;
        options.prepare();
        opener = from;
        isOpen = true;
        if (typeof element.showModal === 'function') element.showModal();
        else element.setAttribute('open', '');
        closeButton.focus();
      },
      close,
      toggle(from) {
        if (isOpen) close();
        else this.open(from);
      },
      destroy() {
        isOpen = false;
        element.remove();
      },
    },
  };
}

export type KeyDialog = Dialog;

let counter = 0;

export function createKeyDialog(
  doc: Document,
  options: { readonly singleKeysOn: () => boolean; readonly prefix?: string },
): KeyDialog {
  counter += 1;
  const note = make(doc, 'p', 'ls-key-dialog-note');
  const { dialog, title, closeButton } = createDialog(doc, {
    name: 'key-dialog',
    titleId: `${options.prefix ?? 'ls-'}key-dialog-title-${String(counter)}`,
    title: 'Keyboard shortcuts',
    close: 'close',
    prepare() {
      note.textContent = options.singleKeysOn()
        ? 'Single-key shortcuts work while focus is inside the player.'
        : 'Single-key shortcuts are off. Controls work with Tab, Enter and Space.';
    },
    back: (opener) => opener,
  });
  const table = make(doc, 'table', {}, [make(doc, 'caption', {}, 'Keys and what they do')]);
  const keys = KEY_LIST.map((k) => [k.key, k.action, k.scope]);
  appendRows(doc, table, [['Key', 'Action', 'Where'], ...keys], fillText);
  for (const part of [title, note, table, closeButton]) dialog.element.appendChild(part);
  return dialog;
}
