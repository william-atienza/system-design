// The customer-app pane (P1-144, PANE-10 to PANE-13, PANE-18; markup: components/AppPane.astro).
// Every view is already in the page. This shows the one of the current step on the player's
// `step-start`, `seek` and `design` events, and says it politely once per change. In play, a view that
// comes from an event of the step waits for that event (PANE-11): the page names the time
// (lib/app-times.ts). Until then the phone shows what it had before, in the same run.
//
// - In the card's frame: a step that changes in play waits for the next frame of the document
//   timeline, the frame source of the card (`cardFrame` of the element), and never runs in the commit frame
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
  const list = (key: string): string[] => (pane.dataset[key] ?? '').split(',');
  const map = list('map');
  const waits = list('wait');
  const view = (key: string): HTMLElement | null => pane.querySelector(`[data-v="${key}"]`);
  let on: HTMLElement | null = null;
  let said: HTMLElement | null = null;
  let at = 0;
  let scrub = false;
  let held = false;

  const say = (): void => {
    if (!scrub && on && on !== said) {
      said = on;
      live.textContent = on.dataset['live'] ?? '';
    }
  };
  /** Show the view of `step`, or `key`: what the phone has until the event of the step. */
  const show = (step: number, key?: string): void => {
    at = Math.max(step, 0);
    const next = view(el.hasAttribute('data-compare') ? 'off' : (key ?? map[at] ?? 'none'));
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
  const inFrame = el.cardFrame();
  for (const type of ['step-start', 'step-complete', 'seek', 'design'])
    el.addEventListener(`sd-${type}`, (e) => {
      // Only a step that starts or ends has an index. After the others, the player is at the position.
      const { index = el.player.position - 1 } = (e as CustomEvent<{ index?: number }>).detail;
      // In reduced motion the view of the step's end shows at once.
      const [key, time] =
        (type === 'step-start' && el.player.motion === 'full' && waits[index]?.split(':')) || [];
      inFrame(() => {
        show(index, time && key);
        if (time)
          el.player.at(+time, () => {
            show(index);
          });
      });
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
