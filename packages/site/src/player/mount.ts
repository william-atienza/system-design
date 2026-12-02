// The browser side of LessonPlayer.astro (P0-30 follow-up). For every `[data-player-mount]` on the
// page it reads the compiled lesson and the scenario's trace from the mount's data attributes,
// loads them into <sd-player> and gives the card its text with cardContent (P0-82).
//
// - No request: the data is in the page, so the first frame never waits on the network, and the
//   script has no fetch() or other load with a variable target (`pnpm csp:check`).
// - No HTML sink: JSON.parse only, and the player sets every string with textContent, so Trusted
//   Types (P0-51) need no new policy.
// - When the data cannot be loaded, the fallback stays and the error is logged; the static steps
//   below the player still tell the story.
import { cardContent, type CompiledLesson, type SdPlayerElement, type Trace } from '@sda/player';

/** The event a mount dispatches on its wrapper once the player shows the first frame. */
export const READY_EVENT = 'sda-player-ready';

/** Loads one mount's lesson and trace into its <sd-player>. */
export function mountPlayer(root: HTMLElement): SdPlayerElement {
  const player = root.querySelector<SdPlayerElement>('sd-player');
  const { lesson: lessonText, trace: traceText } = root.dataset;
  if (!player || lessonText === undefined || traceText === undefined) {
    throw new Error('incomplete player mount');
  }
  const lesson = JSON.parse(lessonText) as CompiledLesson;
  const trace = JSON.parse(traceText) as Trace;
  player.load({ lesson, trace });
  player.loadContent(cardContent(lesson, root.dataset.lang));
  root.querySelector('.player-fallback')?.remove();
  root.dataset.state = 'ready';
  root.dispatchEvent(new CustomEvent(READY_EVENT, { bubbles: true, detail: { player } }));
  return player;
}

for (const root of document.querySelectorAll<HTMLElement>('[data-player-mount]')) {
  try {
    mountPlayer(root);
  } catch (error: unknown) {
    root.dataset.state = 'failed';
    console.error('player:', error);
  }
}
