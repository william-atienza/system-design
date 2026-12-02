// The home hero's autoplay (P1-140). The player starts paused (MOT-12); this page script plays
// the sample flow once, through the element's own API, and only when reduced motion is not
// requested. Under reduced motion it does nothing: the visitor presses Play, and the static
// sequence beside the player shows the same flow without motion. The transport bar's Play control
// turns into Pause while the flow runs, so the pause control is always visible (WCAG 2.2.2).
import type { SdPlayerElement } from '@sda/player';

/** The event LessonPlayer's mount dispatches once the first frame shows (player/mount.ts). */
export const READY_EVENT = 'sda-player-ready';

/** The media query that asks for reduced motion. */
export const REDUCE_QUERY = '(prefers-reduced-motion: reduce)';

/** The widths at which the page hides the scene (site.css, 1024 px). */
export const NARROW_QUERY = '(max-width: 1023px)';

/** Whether this visitor asks for reduced motion, by the system setting or by the element. */
export function wantsReducedMotion(
  query: Pick<MediaQueryList, 'matches'>,
  player: Pick<Element, 'getAttribute'>,
): boolean {
  return query.matches || player.getAttribute('data-motion') === 'reduce';
}

/** Plays the flow once if motion is allowed. Returns whether it started. */
export function autoplay(
  player: Pick<SdPlayerElement, 'play'> & Pick<Element, 'getAttribute'>,
  query: Pick<MediaQueryList, 'matches'>,
): boolean {
  if (wantsReducedMotion(query, player)) return false;
  player.play().catch((error: unknown) => {
    console.error('hero:', error);
  });
  return true;
}

/** Wires one hero: autoplay when its player is ready, now or later. */
export function startHero(root: HTMLElement, query: Pick<MediaQueryList, 'matches'>): void {
  const mount = root.querySelector<HTMLElement>('[data-player-mount]');
  const player = mount?.querySelector<SdPlayerElement>('sd-player');
  if (!mount || !player) return;
  const run = (): void => {
    // Below 1024 px the scene is hidden and the static steps tell the flow: nothing to play.
    if (matchMedia(NARROW_QUERY).matches) return;
    autoplay(player, query);
  };
  if (mount.dataset['state'] === 'ready') run();
  else mount.addEventListener(READY_EVENT, run, { once: true });
}

if (typeof document !== 'undefined') {
  const query = matchMedia(REDUCE_QUERY);
  for (const root of document.querySelectorAll<HTMLElement>('[data-hero]')) startHero(root, query);
}
