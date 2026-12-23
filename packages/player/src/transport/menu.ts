// The "More" menu of the deck (LSN-6): a button that shows and hides a panel of controls. The
// panel is a labelled group of ordinary controls, not an ARIA menu, because it can also hold a
// field. It opens upwards, inside the stage card. Escape, a click outside it and focus that leaves
// it close it; Escape gives focus back to the button. A control in the panel closes the panel
// first, so a dialog it opens gives focus back to the button. One with `data-stay` leaves it open:
// the learner can press it again. Page scripts and later tasks add
// their own entries to `panel`.
export interface MoreMenu {
  readonly panel: HTMLElement;
  readonly isOpen: boolean;
  close(refocus: boolean): void;
}

let counter = 0;

export function createMenu(doc: Document, button: HTMLElement): MoreMenu {
  const panel = doc.createElement('div');
  const id = `ls-more-${String((counter += 1))}`;
  panel.setAttribute('id', id);
  panel.setAttribute('class', 'ls-menu');
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', 'More controls');
  panel.setAttribute('tabindex', '-1');
  panel.setAttribute('hidden', '');
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', id);
  let open = false;

  const set = (value: boolean): void => {
    open = value;
    button.setAttribute('aria-expanded', String(value));
    if (value) panel.removeAttribute('hidden');
    else panel.setAttribute('hidden', '');
  };
  const close = (refocus: boolean): void => {
    if (!open) return;
    if (refocus) button.focus();
    set(false);
  };
  button.addEventListener('click', () => {
    if (open) {
      close(true);
      return;
    }
    set(true);
    panel.focus();
  });
  const escape = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || !open) return;
    event.preventDefault();
    event.stopPropagation();
    close(true);
  };
  panel.addEventListener('keydown', escape);
  button.addEventListener('keydown', escape);
  const leave = (event: FocusEvent): void => {
    const to = event.relatedTarget as Element | null;
    if (to !== null && to !== button && !panel.contains(to)) close(false);
  };
  panel.addEventListener('focusout', leave);
  button.addEventListener('focusout', leave);
  // Before the control's own listener: the panel is closed when the control acts.
  panel.addEventListener(
    'click',
    (event) => {
      let control: Element | null = null;
      for (let n = event.target as Element | null; n && n !== panel; n = n.parentElement) {
        const tag = n.tagName.toLowerCase();
        if (tag === 'form') return;
        if (tag === 'button') control = n;
      }
      if (!control || control.hasAttribute('data-stay')) return;
      if (control.getAttribute('aria-disabled') !== 'true') close(true);
    },
    true,
  );
  return {
    panel,
    get isOpen() {
      return open;
    },
    close,
  };
}
