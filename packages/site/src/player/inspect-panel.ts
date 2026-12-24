// The payload inspector on the lesson page (P1-280; INS-4, INS-6, INS-7, INS-9, INS-28). The hook
// (inspect.ts) loads this file, with the panel, when the reader opens the panel for the first time.
// This puts the panel in its place, scrolls it into view and moves the focus. styles/inspect.css
// draws it: a pane in the rail from 1000 px, a sheet at the bottom of the window below.
import type { SdPlayerElement } from '@sda/player/element';
import {
  mountInspector,
  type Inspector,
  type InspectorWords,
} from '../../../player/src/inspect/panel.ts';

/** Two presses while this file loads are one. */
let taken = false;

/**
 * Opens the panel, and takes the button and the `I` key over from the hook: after this they open a
 * closed panel and close an open one. `at` is the seq of a message when the transcript opens the
 * panel (INS-31). It is an event or nothing after a press of the button or the key.
 */
export function inspector(
  el: SdPlayerElement,
  box: HTMLElement,
  button: HTMLElement,
  at?: unknown,
): void {
  if (taken) return;
  taken = true;
  let panel: Inspector | undefined;
  const page = document.documentElement;
  const bench = el.closest('.bench') ?? document.body;
  const mark = (open: boolean): void => {
    button.setAttribute('aria-expanded', String(open));
    for (const node of [bench, page]) node.toggleAttribute('data-inspecting', open);
  };
  const close = (): void => {
    panel?.destroy();
    panel = undefined;
    mark(false);
    // INS-28: the button, or the deck's Play or Pause when the step has no button.
    (box.hidden ? el.querySelector<HTMLElement>('[data-control="play"]') : button)?.focus();
  };
  const open = (): void => {
    const words = JSON.parse(box.dataset['words'] ?? '{}') as InspectorWords;
    panel = mountInspector(el, words, close);
    const { element, title } = panel;
    // INS-9: after the question, before the customer-app pane.
    bench.insertBefore(element, bench.querySelector(':scope > [data-app-pane]'));
    mark(true);
    if (getComputedStyle(element).position === 'fixed') {
      // INS-7: the scene viewport ends at the top edge of the sheet. `offsetHeight` does not see
      // the slide of the sheet. One scene of compare mode can be behind its tab.
      const scenes = [...el.querySelectorAll<HTMLElement>('.ls-scene-scroll')];
      const scene = scenes.find((s) => s.offsetHeight > 0) ?? el;
      scrollBy(0, scene.getBoundingClientRect().bottom - innerHeight + element.offsetHeight);
    } else element.scrollIntoView({ block: 'nearest' });
    title.focus({ preventScroll: true });
  };
  const toggle = (at?: unknown): boolean => {
    if (typeof at === 'number') {
      if (!panel) open();
      panel?.show(at);
      panel?.title.focus({ preventScroll: true });
    } else if (panel) close();
    else if (!box.hidden) {
      // Full screen shows the player only, so the panel leaves it.
      if (document.fullscreenElement) void document.exitFullscreen().then(open);
      else open();
    }
    return true;
  };
  button.onclick = el.onInspectKey = toggle;
  toggle(at);
}
