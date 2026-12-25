// The hook of compare mode (P1-24, P0-84; the page emits this script only for `data-compare`,
// data.ts): the toggle button in the deck, its twin in "More", and key C, which works while the
// player has focus. It runs after mount.ts, for each mount that says `ready`.
//
// The mode itself is a script of its own, which loads at the first press (ADR-014). The hook is
// short on purpose, because it is in the first load.
import type { SdPlayerElement } from '@sda/player/element';

/**
 * Puts the toggle in the deck, before "More", and a second one in the "More" menu for the widths
 * where the deck has no room (LSN-6). Each says whether compare mode is on (`aria-pressed`).
 */
export function wireCompare(root: HTMLElement, el: SdPlayerElement): void {
  const button = root.querySelector<HTMLButtonElement>('[data-compare-toggle]');
  if (!button) return;
  const entry = button.cloneNode(true) as HTMLButtonElement;
  const failed = button.dataset['failed'] ?? '';
  const notice = root.querySelector('[data-player-notice]');
  let loading = false;

  // The first press loads the mode and turns it on. A second press during the load is the same
  // press. After a load that failed, the next press tries again. mountCompare() takes over key C.
  const press = (el.onCompareKey = (): boolean => {
    if (el.compare) return el.compare.toggle();
    if (loading) return true;
    loading = true;
    // The same words again are said again.
    if (notice?.textContent === failed) notice.textContent = '';
    import('../../../player/src/compare/mode.ts').then(
      (m) => {
        m.mountCompare(el, root.querySelector<HTMLElement>('[data-compare-status]')).toggle();
      },
      () => {
        loading = false;
        if (!notice) return;
        notice.textContent = failed;
        // The notice is below the player, and below the card on a phone.
        notice.scrollIntoView({ block: 'nearest' });
      },
    );
    return true;
  });

  button.dataset['wide'] = '';
  entry.dataset['narrow'] = '';
  el.controls?.querySelector('[data-control="more"]')?.before(button);
  el.menu?.prepend(entry);
  for (const b of [button, entry]) {
    b.hidden = false;
    b.addEventListener('click', press);
    el.addEventListener('sd-compare', () => {
      b.setAttribute('aria-pressed', String(el.compare?.on));
    });
  }
}

for (const root of document.querySelectorAll<HTMLElement>('[data-state="ready"][data-compare]')) {
  const player = root.querySelector<SdPlayerElement>('sd-player');
  if (player) wireCompare(root, player);
}
