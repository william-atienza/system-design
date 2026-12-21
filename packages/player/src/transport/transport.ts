// The transport bar (P0-25): restart, back, play or pause, next, scrubber, speed, key list.
// Every control is a native <button> or <input type="range"> with a visible label, a 44 px
// target (transport.css) and a focus ring. Keys are heard on the player element only, never on
// `document` or `window` (A11Y-22). Scrubbing calls the player's seek; nothing here starts a
// timer, so a paused player stays perfectly still.
import type { Player } from '../player/player.ts';
import { SPEEDS } from '../scheduler/motion.ts';
import type { PlayerSettings } from '../settings.ts';
import { createKeyDialog, type KeyDialog } from './key-dialog.ts';
import {
  actionForKey,
  controlOwnsKey,
  isTextTarget,
  type KeyAction,
  type TargetLike,
} from './keymap.ts';

export interface TransportOptions {
  readonly document: Document;
  /** The player element: the bar is added to it and its keys are heard on it. */
  readonly host: HTMLElement;
  readonly player: Player;
  readonly settings: PlayerSettings;
  /** `T` and the Transcript button. Supplied by the accessibility layer (P0-28). */
  readonly onTranscript?: () => void;
  /** `F`, while the player has focus: the page's fault deck opens or closes (P1-23). */
  readonly onFaults?: () => boolean;
  /** `C`, while the player has focus: the page's compare mode turns on or off (P1-24). */
  readonly onCompare?: () => boolean;
  /** The Full screen button. Escape leaves fullscreen natively, so there is no trap (A11Y-24). */
  readonly onFullscreen?: () => void;
  /** The id prefix of the player (the renderer's default is `ls-`). */
  readonly prefix?: string;
}

export interface Transport {
  readonly element: HTMLElement;
  readonly keyDialog: KeyDialog;
  /** Run a key-map action, as its key or its control would. Returns whether it did anything. */
  run(action: KeyAction, from?: HTMLElement | null): boolean;
  sync(): void;
  destroy(): void;
}

function button(doc: Document, label: string, name: string): HTMLElement {
  const b = doc.createElement('button');
  b.setAttribute('type', 'button');
  b.setAttribute('class', 'ls-button');
  b.setAttribute('data-control', name);
  b.textContent = label;
  return b;
}

const speedLabel = (s: number): string => `${String(s)}x`;

export function mountTransport(options: TransportOptions): Transport {
  const { document: doc, host, player, settings } = options;
  const bar = doc.createElement('div');
  bar.setAttribute('class', 'ls-transport');
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Playback controls');

  const restart = button(doc, 'Restart', 'restart');
  const back = button(doc, 'Back', 'back');
  const play = button(doc, 'Play', 'play');
  const next = button(doc, 'Next', 'next');
  // The visible control of the R key. It shows only in a lesson with stages, so a lesson without
  // them keeps its transport as it is (P1-142).
  const replay = button(doc, 'Replay step', 'replay');

  const scrub = doc.createElement('input');
  scrub.setAttribute('type', 'range');
  scrub.setAttribute('class', 'ls-scrubber');
  scrub.setAttribute('data-control', 'scrubber');
  scrub.setAttribute('aria-label', 'Position');
  scrub.setAttribute('min', '0');
  scrub.setAttribute('step', '1');

  const speedGroup = doc.createElement('div');
  speedGroup.setAttribute('class', 'ls-speed');
  speedGroup.setAttribute('role', 'group');
  speedGroup.setAttribute('aria-label', 'Speed');
  const speedButtons = SPEEDS.map((s) => {
    const b = button(doc, speedLabel(s), `speed-${String(s)}`);
    speedGroup.appendChild(b);
    return { speed: s, element: b };
  });

  const keys = button(doc, '?', 'keys');
  keys.setAttribute('aria-label', '? Keyboard shortcuts');
  keys.setAttribute('aria-haspopup', 'dialog');

  const transcript = options.onTranscript ? button(doc, 'Transcript', 'transcript') : null;
  const fullscreen = options.onFullscreen ? button(doc, 'Full screen', 'fullscreen') : null;

  for (const el of [restart, back, play, next, replay, scrub, speedGroup]) bar.appendChild(el);
  if (transcript) bar.appendChild(transcript);
  if (fullscreen) bar.appendChild(fullscreen);
  bar.appendChild(keys);

  const keyDialog = createKeyDialog(doc, {
    singleKeysOn: () => settings.singleKeyShortcuts,
    ...(options.prefix === undefined ? {} : { prefix: options.prefix }),
  });
  bar.appendChild(keyDialog.element);
  host.appendChild(bar);

  const loaded = (): boolean => player.stepCount > 0;
  const aria = (el: HTMLElement, disabled: boolean): void => {
    el.setAttribute('aria-disabled', disabled ? 'true' : 'false');
  };

  const sync = (): void => {
    const count = player.stepCount;
    const position = player.position;
    const status = player.status;
    play.textContent = status === 'playing' ? 'Pause' : status === 'finished' ? 'Replay' : 'Play';
    aria(restart, !loaded() || position === 0);
    aria(back, !loaded() || position === 0);
    aria(next, !loaded() || position >= count);
    // R does nothing before the first step, so neither does the button (nor does it look to).
    aria(replay, !loaded() || (player.shownStep < 0 && status !== 'playing'));
    if (player.lesson?.steps.some((s) => s.stage !== undefined)) replay.removeAttribute('hidden');
    else replay.setAttribute('hidden', '');
    aria(play, !loaded());
    scrub.setAttribute('max', String(count));
    scrub.value = String(position);
    scrub.setAttribute('aria-valuetext', `Step ${String(position)} of ${String(count)}`);
    aria(scrub, !loaded());
    for (const b of speedButtons) {
      b.element.setAttribute('aria-pressed', b.speed === player.speed ? 'true' : 'false');
    }
  };

  const guard = (fn: () => Promise<void> | void): void => {
    try {
      const r = fn();
      if (r) r.catch(() => undefined);
    } catch {
      // A control only offers calls the player accepts; a refused call changes nothing.
    }
  };

  const run = (action: KeyAction, from?: HTMLElement | null): boolean => {
    switch (action.type) {
      case 'reserved':
        return (
          (action.name === 'faults'
            ? options.onFaults
            : action.name === 'compare'
              ? options.onCompare
              : undefined)?.() ?? false
        );
      case 'keys':
        keyDialog.toggle(from ?? keys);
        return true;
      case 'transcript':
        if (!options.onTranscript) return false;
        options.onTranscript();
        return true;
      default:
        break;
    }
    if (!loaded()) return false;
    const count = player.stepCount;
    const position = player.position;
    switch (action.type) {
      case 'next':
        if (position >= count) return false;
        guard(() => player.step());
        return true;
      case 'previous':
        if (position <= 0) return false;
        guard(() => {
          player.seek(position - 1);
        });
        return true;
      case 'toggle':
        if (player.status === 'playing')
          guard(() => {
            player.pause();
          });
        else {
          guard(() => {
            if (player.status === 'finished') player.seek(0);
            return player.play();
          });
        }
        return true;
      case 'replay': {
        // The step the card shows: the one in progress, else the last completed. Before the first
        // step there is no current step, so R does nothing (it is not Next).
        const shown = player.shownStep;
        if (shown < 0) return false;
        guard(() => {
          player.seek(shown);
          return player.step();
        });
        return true;
      }
      case 'restart':
        guard(() => {
          player.seek(0);
        });
        return true;
      case 'last':
        guard(() => {
          player.seek(count);
        });
        return true;
      case 'jump':
        // 1 to 9 show the scene after that many steps, clamped to the step count.
        guard(() => {
          player.seek(Math.min(action.step, count));
        });
        return true;
      default:
        return false;
    }
  };

  const onKey = (event: Event): void => {
    const e = event as KeyboardEvent;
    const action = actionForKey(e);
    if (action === null) return;
    const target = e.target as TargetLike | null;
    // Escape and the dialog's own keys are the dialog's. Everything else is a single-key shortcut.
    if (!settings.singleKeyShortcuts || keyDialog.isOpen) return;
    // A held key must not toggle, restart or open again and again.
    if (
      e.repeat &&
      (action.type === 'toggle' ||
        action.type === 'restart' ||
        action.type === 'replay' ||
        action.type === 'transcript')
    ) {
      if (e.key === ' ') e.preventDefault();
      return;
    }
    if (isTextTarget(target) || controlOwnsKey(target, e.key)) return;
    // The dialog returns focus to the control that had it (A11Y-24); the player element itself
    // cannot take focus, so then it is the key-list button.
    const from = target !== null && (target as unknown) !== host ? (target as HTMLElement) : keys;
    if (run(action, from)) e.preventDefault();
  };

  const clicks: [HTMLElement, () => void][] = [
    [restart, () => run({ type: 'restart' })],
    [back, () => run({ type: 'previous' })],
    [next, () => run({ type: 'next' })],
    [play, () => run({ type: 'toggle' })],
    [replay, () => run({ type: 'replay' })],
    [keys, () => run({ type: 'keys' })],
    ...speedButtons.map((b): [HTMLElement, () => void] => [
      b.element,
      () => {
        guard(() => {
          player.setSpeed(b.speed);
        });
      },
    ]),
  ];
  if (transcript) clicks.push([transcript, () => run({ type: 'transcript' })]);
  if (fullscreen) {
    clicks.push([
      fullscreen,
      () => {
        options.onFullscreen?.();
      },
    ]);
  }
  const disabled = (el: HTMLElement): boolean => el.getAttribute('aria-disabled') === 'true';
  for (const [el, fn] of clicks) {
    el.addEventListener('click', () => {
      if (disabled(el)) return;
      fn();
    });
  }
  const onScrub = (): void => {
    if (!loaded()) return;
    const value = Number(scrub.value);
    if (Number.isInteger(value))
      guard(() => {
        player.seek(value);
      });
  };
  scrub.addEventListener('input', onScrub);
  // A native range moves Page Up and Page Down by max(step, range / 10), which skips steps in a
  // long lesson: the scrubber moves by one step instead (key map, Scrubber focused).
  scrub.addEventListener('keydown', (event) => {
    const key = event.key;
    if ((key !== 'PageUp' && key !== 'PageDown') || !loaded()) return;
    event.preventDefault();
    const next = Math.min(
      player.stepCount,
      Math.max(0, player.position + (key === 'PageUp' ? 1 : -1)),
    );
    guard(() => {
      player.seek(next);
    });
  });

  host.addEventListener('keydown', onKey);
  const unsubscribe = [
    ...(['load', 'seek', 'play', 'pause', 'finish', 'speed', 'step-complete'] as const).map((t) =>
      player.on(t, sync),
    ),
    settings.subscribe(sync),
  ];
  sync();

  return {
    element: bar,
    keyDialog,
    run,
    sync,
    destroy() {
      host.removeEventListener('keydown', onKey);
      for (const u of unsubscribe) u();
      bar.remove();
    },
  };
}
