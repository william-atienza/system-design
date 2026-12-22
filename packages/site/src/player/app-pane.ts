// The customer-app pane (P1-144, PANE-10 to PANE-13, PANE-18; markup: components/AppPane.astro).
// Every view is already in the page. This shows the one of the current step on the player's
// `step-start`, `seek` and `design` events, and says it politely once per change.
//
// - In the card's frame: a step that changes in play waits for the next frame of the document
//   timeline, the frame source of the card (see nextFrame), and never runs in the commit frame
//   of the scene (#188). Any other event shows at once. A later event of the same frame wins, so a `design` ahead of its `step-start` shows once.
// - Not while the scrubber moves (A11Y-19): the view follows, the sentence waits for rest.
// - Compare mode shows no screen (PANE-18): its own sentence, said once.
// - The sentence is set with textContent and a view is chosen with one attribute. No HTML sink and
//   no style write. With script off the pane stays `hidden` and the step list holds the text forms.
import type { SdPlayerElement } from '@sda/player/element';

const pane = document.querySelector<HTMLElement>('[data-app-pane]');
const el = document.querySelector<SdPlayerElement>(
  '[data-player-mount][data-state="ready"] sd-player',
);
const live = pane?.querySelector('[data-app-live]');

if (pane && el && live) {
  const map = (pane.dataset['map'] ?? '').split(',');
  const view = (key: string): HTMLElement | null => pane.querySelector(`[data-v="${key}"]`);
  let on: HTMLElement | null = null;
  let said: HTMLElement | null = null;
  let at = 0;
  let scrub = false;
  let held = false;
  let frame: { cancel(): void } | null = null;

  const say = (): void => {
    if (!scrub && on && on !== said) {
      said = on;
      live.textContent = on.dataset['live'] ?? '';
    }
  };
  const show = (step: number): void => {
    at = Math.max(step, 0);
    const next = view(el.hasAttribute('data-compare') ? 'off' : (map[at] ?? '') || 'none');
    if (!next || next === on) return;
    // The view that goes fades out (`data-off`); one that went before it is done.
    pane.querySelector('[data-off]')?.removeAttribute('data-off');
    next.removeAttribute('data-off');
    on?.removeAttribute('data-on');
    on?.setAttribute('data-off', '');
    next.setAttribute('data-on', '');
    on = next;
    say();
  };
  // The next frame by the document timeline, as the card's region takes it (player/frames.ts
  // `documentFrames`): a target-less 1 ms animation finishes at the next animation update, so a
  // request made while `step-start` is dispatched lands in the card's frame. An animation-frame
  // callback would run in the same frame as the scene's commit, one before the card. The site
  // script does not import player code, so the few lines are repeated here.
  const nextFrame = (run: () => void): { cancel(): void } => {
    if (typeof Animation === 'function' && typeof KeyframeEffect === 'function') {
      const a = new Animation(
        new KeyframeEffect(null, [], { duration: 1, fill: 'none' }),
        document.timeline,
      );
      a.finished.then(run, () => undefined);
      a.play();
      return a;
    }
    const h = requestAnimationFrame(run);
    return {
      cancel: () => {
        cancelAnimationFrame(h);
      },
    };
  };
  const go = (step: number): void => {
    frame?.cancel();
    frame = null;
    if (el.player.status === 'playing')
      frame = nextFrame(() => {
        frame = null;
        show(step);
      });
    else show(step);
  };
  const on_ = (type: string, fn: (d: { index: number; position: number }) => void): void => {
    el.addEventListener(`sd-${type}`, (e) => {
      fn((e as CustomEvent<{ index: number; position: number }>).detail);
    });
  };
  on_('step-start', (d) => {
    go(d.index);
  });
  on_('seek', (d) => {
    go(d.position - 1);
  });
  on_('design', (d) => {
    go(d.position - 1);
  });
  el.addEventListener('sd-compare', () => {
    show(at);
  });

  // The scrubber: `input` runs ahead of its `seek`, and the keys that jump have no `input`.
  const rest = (): void => {
    scrub = false;
    say();
  };
  el.addEventListener(
    'input',
    () => {
      scrub = true;
    },
    true,
  );
  el.addEventListener(
    'keydown',
    (e) => {
      held = true;
      if (
        ['PageUp', 'PageDown', 'Home', 'End'].includes(e.key) &&
        (e.target as HTMLInputElement).type === 'range'
      )
        scrub = true;
    },
    true,
  );
  el.addEventListener('keyup', () => {
    held = false;
    rest();
  });
  el.addEventListener('change', () => {
    if (!held) rest();
  });
  el.addEventListener('pointerup', rest);
  el.addEventListener('pointercancel', rest);

  // The first view is shown, not said: the page has just loaded.
  scrub = true;
  show(el.player.position - 1);
  scrub = false;
  said = on;
  pane.hidden = false;
  for (const text of document.querySelectorAll<HTMLElement>('[data-app-text]')) text.hidden = true;
}
