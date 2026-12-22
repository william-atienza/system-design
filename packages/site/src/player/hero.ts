// The motion of the home page (P1-139; HOME-4 to HOME-6, HOME-9, HOME-12). One script for:
// - the hero loop: the player plays the B1 run in four steps, one per chunk, with a hold between
//   them, and starts again. It runs only while the hero is in view, the tab is visible and the
//   visitor has not pressed Pause;
// - the Pause button, which also stops every lesson preview (WCAG 2.2.2). In reduced motion
//   nothing starts by itself and the button is "Next still";
// - the run state of the previews: a preview runs while a fifth of its card is in view;
// - the reveal of a section when it first enters the view.
// Every wait is an animation of the player's driver, so a pause holds it in place and nothing runs
// while the loop is stopped: no timer and no animation frame (MOT-7a).
import { driverFor, type SdPlayerElement } from '@sda/player/element';
import { MOTION, type AnimationBatch, type AnimationDriver, type Player } from '@sda/player/core';

/** The event LessonPlayer's mount dispatches once the first frame shows (player/mount.ts). */
export const READY_EVENT = 'sda-player-ready';
export const REDUCE_QUERY = '(prefers-reduced-motion: reduce)';

/** HOME-4: every duration takes 1.5 times its token value. */
export const HERO_RATE = 2 / 3;
/** The hold after a chunk, and after the last one, in ms at rate 1. */
export const HERO_HOLD = MOTION.scene;
export const HERO_END_HOLD = 4 * MOTION.scene;
/** The share of a card that must be in view for its preview to run (HOME-9). */
export const PREVIEW_IN_VIEW = 0.2;

/** A driver at the hero's own rate: the player keeps its closed set of speeds (MOT-11). */
export function slowed(driver: AnimationDriver, by = HERO_RATE): AnimationDriver {
  return {
    play: (specs, duration, rate) => driver.play(specs, duration, rate * by),
    hold: (ms, rate) => driver.hold(ms, rate * by),
  };
}

type LoopPlayer = Pick<Player, 'on' | 'pause' | 'position' | 'seek' | 'step' | 'stepCount'>;

/** The loop: step, hold, step, and again from the first frame. `run` and `stop` may repeat. */
export class HeroLoop {
  readonly #player: LoopPlayer;
  readonly #driver: Pick<AnimationDriver, 'hold'>;
  #hold: AnimationBatch | null = null;
  #running = false;

  constructor(
    player: LoopPlayer,
    driver: Pick<AnimationDriver, 'hold'>,
    chunk: (i: number) => void,
  ) {
    this.#player = player;
    this.#driver = driver;
    player.on('step-start', ({ index }) => {
      chunk(index);
    });
    player.on('step-complete', ({ index }) => {
      this.#wait(index + 1 >= player.stepCount ? HERO_END_HOLD : HERO_HOLD);
    });
  }

  get running(): boolean {
    return this.#running;
  }

  run(): void {
    if (this.#running) return;
    this.#running = true;
    if (this.#hold) this.#hold.resume();
    else this.#next();
  }

  /** Stops in place: the packet stays where it is, and `run` goes on from there. */
  stop(): void {
    if (!this.#running) return;
    this.#running = false;
    this.#hold?.pause();
    this.#player.pause();
  }

  /** Stops and forgets the hold: the player goes to another position or another motion. */
  reset(): void {
    this.stop();
    this.#hold?.cancel();
    this.#hold = null;
  }

  #next(): void {
    if (this.#player.position >= this.#player.stepCount) this.#player.seek(0);
    this.#player.step().catch((error: unknown) => {
      console.error('hero:', error);
    });
  }

  #wait(ms: number): void {
    const hold = this.#driver.hold(ms, 1);
    this.#hold = hold;
    if (!this.#running) hold.pause();
    void hold.finished.then((outcome) => {
      if (outcome !== 'finished' || this.#hold !== hold) return;
      this.#hold = null;
      if (this.#running) this.#next();
    });
  }
}

/**
 * A11Y-26: below 1232 px the viewport crops the scene and a node outside it can take the focus.
 * The viewport then scrolls to that node, and back to the crop when the focus leaves the scene.
 */
export function followFocus(view: HTMLElement): void {
  view.addEventListener('focusin', (e) => {
    (e.target as Element).scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
  view.addEventListener('focusout', (e) => {
    if (!view.contains(e.relatedTarget as Node | null)) view.scrollTo(0, 0);
  });
}

/** Wires the hero: the player, the caption, the button, the focus and the previews. */
export function startHero(root: HTMLElement, query: MediaQueryList): void {
  const element = root.querySelector<SdPlayerElement>('sd-player');
  const button = root.querySelector<HTMLButtonElement>('[data-hero-toggle]');
  const captions = [...root.querySelectorAll<HTMLElement>('[data-chunk]')];
  const bar = root.querySelector<HTMLElement>('[data-hero-bar]');
  if (!element || !button || !bar) return;
  const { player } = element;
  const label = button.querySelector('[data-label]') ?? button;
  const words = button.dataset;
  let paused = false;
  let inView = false;

  const show = (chunk: number): void => {
    captions.forEach((c, i) => {
      c.hidden = i !== chunk;
    });
  };
  // The holds are not the learner's motion setting: they run only while motion is allowed.
  const loop = new HeroLoop(player, slowed(driverFor('full')), show);

  const sync = (): void => {
    const reduced = query.matches;
    const go = !reduced && !paused && inView && !document.hidden;
    label.textContent = (reduced ? words['next'] : paused ? words['play'] : words['pause']) ?? '';
    root.dataset['motion'] = go ? 'run' : reduced ? 'still' : 'stop';
    // One Pause for the whole page: the previews listen to the same state (HOME-5).
    document.documentElement.toggleAttribute('data-paused', paused && !reduced);
    if (go) loop.run();
    else loop.stop();
  };
  const still = (position: number): void => {
    player.seek(position);
    show(position - 1);
  };
  const applyMotion = (): void => {
    loop.reset();
    const mode = query.matches ? 'reduce' : 'full';
    player.setMotion(mode, slowed(driverFor(mode)));
    // A learner's press on "Next still" is an action, so the new caption is read out. The loop is
    // not, so its captions stay silent.
    bar.setAttribute('aria-live', mode === 'reduce' ? 'polite' : 'off');
    if (mode === 'reduce') still(player.stepCount);
    else {
      player.seek(0);
      show(0);
    }
    sync();
  };

  button.addEventListener('click', () => {
    if (query.matches) still((player.position % player.stepCount) + 1);
    else {
      paused = !paused;
      sync();
    }
  });
  // The element's own listener on the same query runs first and sets its driver; this one is later
  // in the page, so the hero's rate is what stays.
  query.addEventListener('change', applyMotion);
  document.addEventListener('visibilitychange', sync);
  new IntersectionObserver((entries) => {
    inView = entries.some((e) => e.isIntersecting);
    sync();
  }).observe(root);
  applyMotion();
  button.hidden = false;
  const view = root.querySelector<HTMLElement>('[data-player-mount]');
  if (view) followFocus(view);
  // HOME-5: a preview starts by itself only on a page with a Pause that works.
  watchPreviews(document.querySelectorAll('[data-preview]'));
}

/** HOME-9: `data-run` on a preview while enough of its card is in view. */
export function watchPreviews(cards: Iterable<Element>): void {
  const watcher = new IntersectionObserver(
    (entries) => {
      for (const e of entries) e.target.toggleAttribute('data-run', e.isIntersecting);
    },
    { threshold: PREVIEW_IN_VIEW },
  );
  for (const card of cards) watcher.observe(card);
}

/**
 * HOME-12: a part that is below the view at load waits for its first time in view, then rises.
 * A part that is in view stays as it is, so nothing blinks. Without this script all are shown.
 */
export function watchReveals(parts: Iterable<HTMLElement>, query: MediaQueryList): void {
  if (query.matches) return;
  const watcher = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const part = e.target as HTMLElement;
      if (e.isIntersecting) {
        if (part.dataset['reveal'] === 'wait') part.dataset['reveal'] = 'in';
        watcher.unobserve(part);
      } else if (e.boundingClientRect.top > 0) part.dataset['reveal'] = 'wait';
    }
  });
  for (const part of parts) watcher.observe(part);
}

if (typeof document !== 'undefined') {
  const query = matchMedia(REDUCE_QUERY);
  watchReveals(document.querySelectorAll<HTMLElement>('[data-reveal]'), query);
  for (const root of document.querySelectorAll<HTMLElement>('[data-hero]')) {
    const mount = root.querySelector<HTMLElement>('[data-player-mount]');
    const start = (): void => {
      startHero(root, query);
    };
    if (mount?.dataset['state'] === 'ready') start();
    else mount?.addEventListener(READY_EVENT, start, { once: true });
  }
}
