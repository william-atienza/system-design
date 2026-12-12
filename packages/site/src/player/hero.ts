// The home hero's autoplay (P1-140). The player starts paused (MOT-12); this page script plays
// the sample flow once, through the element's own API, and only when reduced motion is not
// requested. Under reduced motion it does nothing: the visitor presses Play, and the static
// sequence beside the player shows the same flow without motion. The transport bar's Play control
// turns into Pause while the flow runs, so the pause control is always visible (WCAG 2.2.2).
import type { SdPlayerElement } from '@sda/player/element';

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

/** The live regions of a player (A11Y-15): one polite, one assertive. */
function liveRegions(player: Pick<Element, 'querySelectorAll'>): Element[] {
  return [...player.querySelectorAll('[aria-live]')];
}

/**
 * Silences the player's live regions: autoplay is not a learner's action, so it must not read
 * nine steps aloud (and steps 5 to 9 are not part of the sample flow). The static steps and the
 * caption are the text equivalent. The regions speak again on the first learner action (Play,
 * Pause, Next, Back, Restart, the position slider or a shortcut key), which is heard before the
 * player acts on it. Returns the function that restores them.
 */
export function silenceLive(player: EventTarget & Pick<Element, 'querySelectorAll'>): () => void {
  const regions = liveRegions(player);
  const saved = regions.map((r) => r.getAttribute('aria-live') ?? 'polite');
  const set = (hidden: boolean): void => {
    regions.forEach((r, i) => {
      r.setAttribute('aria-live', hidden ? 'off' : (saved[i] ?? 'polite'));
      if (hidden) r.setAttribute('aria-hidden', 'true');
      else r.removeAttribute('aria-hidden');
    });
  };
  set(true);
  const ACTION_EVENTS = ['click', 'input', 'change', 'keydown'] as const;
  const restore = (event: Event): void => {
    if (event.type === 'keydown' && IGNORED_KEYS.includes((event as KeyboardEvent).key)) return;
    set(false);
    for (const type of ACTION_EVENTS) player.removeEventListener(type, restore, true);
  };
  for (const type of ACTION_EVENTS) player.addEventListener(type, restore, true);
  return () => {
    set(false);
  };
}

/** Keys that only move focus or modify another key: not an action on the player. */
const IGNORED_KEYS: readonly string[] = ['Tab', 'Shift', 'Control', 'Alt', 'Meta', 'Escape'];

/** Calls `run` once, when `target` is fully in view (its pause control must be reachable). */
export function whenInView(
  target: Element,
  run: () => void,
  observe?: typeof IntersectionObserver,
): void {
  const Observer =
    observe ?? (typeof IntersectionObserver === 'undefined' ? undefined : IntersectionObserver);
  if (Observer === undefined) {
    run();
    return;
  }
  const watcher = new Observer(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      watcher.disconnect();
      run();
    },
    { threshold: 1 },
  );
  watcher.observe(target);
}

/** Wires one hero: autoplay once its player is ready and its transport bar is in view. */
export function startHero(root: HTMLElement, query: Pick<MediaQueryList, 'matches'>): void {
  const mount = root.querySelector<HTMLElement>('[data-player-mount]');
  const player = mount?.querySelector<SdPlayerElement>('sd-player');
  if (!mount || !player) return;
  const run = (): void => {
    // Below 1024 px the scene is hidden and the static steps tell the flow: nothing to play.
    if (matchMedia(NARROW_QUERY).matches || wantsReducedMotion(query, player)) return;
    const transport = player.querySelector('.ls-transport');
    const play = (): void => {
      silenceLive(player);
      autoplay(player, query);
    };
    // The Pause control must be reachable while the flow runs (WCAG 2.2.2, 2.4.11): wait until
    // the transport bar is fully on screen. The scene is tall, so that is often after a scroll.
    if (transport) whenInView(transport, play);
    else play();
  };
  if (mount.dataset['state'] === 'ready') run();
  else mount.addEventListener(READY_EVENT, run, { once: true });
}

if (typeof document !== 'undefined') {
  const query = matchMedia(REDUCE_QUERY);
  for (const root of document.querySelectorAll<HTMLElement>('[data-hero]')) startHero(root, query);
}
