// Compare mode (P1-24) of a lesson with two designs or more (P0-84, split out of mount.ts; the page
// emits this script only for `data-compare`, data.ts): the page's toggle button in the deck and key C, which
// works while the player has focus. It runs after mount.ts, for each mount that says `ready`.
import { mountCompare } from '@sda/player/compare';
import type { SdPlayerElement } from '@sda/player/element';

/**
 * Puts the toggle in the deck, before "More", and a second one in the "More" menu for the widths
 * where the deck has no room (LSN-6). Each says whether compare mode is on (`aria-pressed`).
 */
export function wireCompare(root: HTMLElement, element: SdPlayerElement): void {
  const compare = mountCompare(element);
  const button = root.querySelector<HTMLButtonElement>('[data-compare-toggle]');
  if (!button) return;
  const entry = button.cloneNode(true) as HTMLButtonElement;
  button.dataset['wide'] = '';
  entry.dataset['narrow'] = '';
  element.controls?.querySelector('[data-control="more"]')?.before(button);
  element.menu?.prepend(entry);
  for (const b of [button, entry]) {
    b.hidden = false;
    b.addEventListener('click', () => {
      compare.toggle();
    });
  }
  element.addEventListener('sd-compare', () => {
    for (const b of [button, entry]) b.setAttribute('aria-pressed', String(compare.on));
  });
}

for (const root of document.querySelectorAll<HTMLElement>('[data-player-mount]')) {
  const player = root.querySelector<SdPlayerElement>('sd-player');
  if (root.dataset.state === 'ready' && root.dataset.compare !== undefined && player) {
    wireCompare(root, player);
  }
}
