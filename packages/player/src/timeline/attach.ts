// The timeline as a part of its own (TL-15): a page that shows it mounts it from its own script,
// so the player core does not carry it. No lesson page does yet; the "More" menu entry comes with
// the task that builds it.
import type { SdPlayerElement } from '../element.ts';
import { FrameQueue, STEP_FRAMES, inFrame } from '../player/frames.ts';
import { mountTimeline, type Timeline } from './track.ts';

/** Mounts the timeline at the end of `host` (or in `place`), once. */
export function attachTimeline(host: SdPlayerElement, place: HTMLElement = host): Timeline {
  if (host.timeline) return host.timeline;
  const transcript = host.querySelector<HTMLElement>('[data-control="transcript"]');
  const timeline = mountTimeline({
    document: host.ownerDocument,
    host: place,
    player: inFrame(host.player, new FrameQueue(), STEP_FRAMES.timeline),
    focusNode: (id) => {
      host.querySelector<SVGElement>(`[data-id="node:${id}"]`)?.focus();
    },
    ...(transcript
      ? {
          onTranscript: () => {
            transcript.click();
          },
        }
      : {}),
    onSelect: (detail) => {
      host.dispatchEvent(new CustomEvent('sd-select', { detail, bubbles: true, composed: true }));
    },
  });
  host.timeline = timeline;
  return timeline;
}
