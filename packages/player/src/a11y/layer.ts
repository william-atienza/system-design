// The accessibility layer (P0-28): the live regions and the transcript, wired to one player.
// Names and focusable nodes are drawn by the renderer; the reduced-motion driver is chosen by the
// element. Nothing here binds to `document` or `window`.
import type { CardContent } from '../card/types.ts';
import type { Player } from '../player/player.ts';
import { mountLive, type LiveRegions } from './live.ts';
import { createTranscript, type Transcript } from './transcript.ts';

export interface A11yOptions {
  readonly document: Document;
  readonly host: HTMLElement;
  readonly player: Player;
  readonly content: () => CardContent | undefined;
  readonly onSelect?: (seq: number, index: number) => void;
  readonly prefix?: string;
  readonly fallback?: () => HTMLElement | null;
}

export interface A11yLayer {
  readonly live: LiveRegions;
  readonly transcript: Transcript;
  destroy(): void;
}

export function mountA11y(options: A11yOptions): A11yLayer {
  const live = mountLive(options);
  const transcript = createTranscript({
    document: options.document,
    host: options.host,
    player: options.player,
    content: options.content,
    shown: () => Math.max(0, options.player.position - 1),
    ...(options.onSelect ? { onSelect: options.onSelect } : {}),
    ...(options.prefix === undefined ? {} : { prefix: options.prefix }),
    ...(options.fallback ? { fallback: options.fallback } : {}),
  });
  return {
    live,
    transcript,
    destroy() {
      live.destroy();
      transcript.destroy();
    },
  };
}
