// The scene camera of a page's players (P1-147; CAM-1 to CAM-15): the Follow button of the deck, the
// entries of "More", the pan buttons, and the stored Follow setting. The player stores nothing, so this script does.
// The home hero has a camera with no control (HOME-3). It runs after the accents, whose hook the
// camera joins (accents.ts).
import type { SdPlayerElement } from '@sda/player/element';
import { mountCamera } from '../../../player/src/camera/camera.ts';
import type { CameraKey, PanKey } from '../../../player/src/transport/keymap.ts';

/** CAM-6: only a stored `false` turns Follow off. */
export const FOLLOW_KEY = 'sda-follow';

function stored(): boolean {
  try {
    return localStorage.getItem(FOLLOW_KEY) !== 'false';
  } catch {
    // Storage can be blocked; the setting then lasts for this page only.
    return true;
  }
}

function start(root: HTMLElement): void {
  const host = root.querySelector<SdPlayerElement>('sd-player');
  const scene = root.querySelector<HTMLElement>('.ls-scene-scroll');
  if (!host || !scene) return;
  const buttons = [...root.querySelectorAll<HTMLElement>('[data-view]')];
  const hero = root.closest('[data-hero]');
  const toggle = buttons.find((b) => b.dataset['view'] === 'follow');
  /** The four pan buttons: "Move the view" of "More" shows and hides them (CAM-15). */
  const row = root.querySelector<HTMLElement>('[data-pan-row]');
  /** The names say the zoom, and what does nothing now says so (CAM-10, CAM-11). */
  const name = (): void => {
    for (const b of buttons) {
      const {
        view,
        name: words,
        still,
      } = b.dataset as { view: string; name: string; still: string };
      const stops = /^Arrow/.test(view)
        ? !camera.pans(view as PanKey)
        : view === 'in'
          ? camera.zoom() >= 1.5
          : view === 'out' && camera.zoom() <= 1;
      const reduced = b === toggle && host.player.motion === 'reduce';
      const label = b.querySelector('span') as HTMLElement;
      const text = reduced ? still : words.replace('{zoom}', String(camera.zoom()));
      if (label.textContent !== text) label.textContent = text;
      b.setAttribute('aria-disabled', String(!camera.on() || stops || reduced));
    }
    toggle?.setAttribute('aria-pressed', String(camera.follow()));
  };
  const camera = mountCamera(host, {
    viewport: hero ? root : scene,
    world: (root.dataset['camera'] as string).split(' ').map(Number) as [number, number],
    follow: !toggle || stored(),
    hero: !!hero,
    onChange: name,
  });
  if (toggle) host.controls?.querySelector('.ls-speed')?.after(toggle);
  if (row) host.controls?.after(row);
  for (const b of buttons) {
    b.hidden = false;
    b.addEventListener('click', () => {
      // CAM-10: with reduced motion the setting is kept.
      if (b.getAttribute('aria-disabled') === 'true') return;
      const view = b.dataset['view'];
      if (row && view === 'pan') {
        row.hidden = !row.hidden;
        b.setAttribute('aria-expanded', String(!row.hidden));
        if (!row.hidden) row.querySelector('button')?.focus();
        return;
      }
      if (b !== toggle) {
        camera.run(view as CameraKey);
        return;
      }
      const follow = String(camera.toggle());
      try {
        localStorage.setItem(FOLLOW_KEY, follow);
      } catch {
        // As above.
      }
    });
  }
  // The hero has no "Fit view": the view comes back when the focus leaves the scene.
  if (hero)
    root.addEventListener('focusout', (event) => {
      if (!root.contains(event.relatedTarget as Node | null)) camera.run('fit');
    });
  // The learner's motion setting can change while the page is open.
  new MutationObserver(camera.replan).observe(host, { attributeFilter: ['data-motion'] });
  name();
}

for (const root of document.querySelectorAll<HTMLElement>('[data-camera][data-state="ready"]'))
  start(root);
