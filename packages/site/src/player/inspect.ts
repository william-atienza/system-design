// The hook of the payload inspector (P1-280; INS-1, INS-2, INS-26, INS-36; markup: Inspect.astro).
// The page emits this script only when a step of the lesson has `inspect = true`. It puts the
// "Inspect message" button in the step card, shows it on the marked steps, and gives the `I` key to
// it. The panel is a script of its own, which loads when the reader opens the panel for the first
// time (ADR-014). This is the one file of the site with an `import()` (test/split.test.ts).
//
// The code is short on purpose, because it is in the first load (INS-36). What can wait is in
// inspect-panel.ts: that file takes over the button and the key after the first press.
import type { SdPlayerElement } from '@sda/player/element';

const box = document.querySelector<HTMLElement>('[data-inspect]');
const el = document.querySelector<SdPlayerElement>('[data-state="ready"] sd-player');
if (box && el) {
  const button = box.firstElementChild as HTMLElement;
  const inFrame = el.cardFrame();
  const show = (): void => {
    const i = Math.max(0, el.player.shownStep);
    // In compare mode the run of a design can end before this step: then no message, no button.
    const marked =
      el.player.lesson?.steps[i]?.inspect &&
      [el.player, el.compare?.side].some((p) => {
        const line = p?.timelineAt(i);
        const step = line?.steps[i];
        return line?.checked.trace.events
          .slice(step?.first, step?.end)
          .some((e) => e.kind === 'send');
      });
    // A button that goes away gives its focus to the deck, so the keys still work.
    if (!marked && button.matches(':focus'))
      el.querySelector<HTMLElement>('[data-control="play"]')?.focus();
    box.hidden = !marked;
  };
  el.querySelector('.ls-card-panel')?.append(box);
  for (const type of ['step-start', 'seek', 'load'])
    el.addEventListener(`sd-${type}`, () => {
      inFrame(show);
    });
  // The transcript gives the message to show, after it went to the step (INS-31).
  button.onclick = el.onInspectKey = (at) => {
    if (!box.hidden)
      import('./inspect-panel.ts').then(
        (m) => {
          m.inspector(el, box, button, at);
        },
        () => {
          (box.lastElementChild as HTMLElement).textContent = box.dataset['failed'] ?? '';
        },
      );
    return true;
  };
  show();
}
