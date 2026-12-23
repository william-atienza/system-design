// The deck (P0-25; LSN-4 to LSN-6): the route, then restart, back, play or pause, next, speed,
// transcript and "More". Every control is a native <button> or <input type="range"> with a name,
// a 44 px target (transport.css) and a focus ring. An icon-only button shows its name as a tooltip
// on hover and on keyboard focus (A11Y-14). Keys are heard on the player element only, never on
// `document` or `window` (A11Y-22). Scrubbing calls the player's seek; nothing here starts a
// timer, so a paused player stays perfectly still.
import type { Player } from '../player/player.ts';
import { SPEEDS } from '../scheduler/motion.ts';
import type { PlayerSettings } from '../settings.ts';
import { iconNode } from '../icon.ts';
import { createKeyDialog, type KeyDialog } from './key-dialog.ts';
import { createMenu, type MoreMenu } from './menu.ts';
import { createRoute } from './route.ts';
import {
  actionForKey,
  controlOwnsKey,
  isTextTarget,
  type CameraKey,
  type KeyAction,
  type TargetLike,
} from './keymap.ts';

export interface TransportOptions {
  readonly document: Document;
  /** The bar is added to it. */
  readonly host: HTMLElement;
  /** The player element: its keys are heard on it. The default is `host`. */
  readonly keys?: HTMLElement;
  readonly player: Player;
  readonly settings: PlayerSettings;
  /** `T` and the Transcript button. Supplied by the accessibility layer (P0-28). */
  readonly onTranscript?: () => void;
  /** `F`, while the player has focus: the page's fault deck opens or closes (P1-23). */
  readonly onFaults?: () => boolean;
  /** `C`, while the player has focus: the page's compare mode turns on or off (P1-24). */
  readonly onCompare?: () => boolean;
  /** `0`, `+` and `-`, while the player has focus: the page's scene camera (P1-147). */
  readonly onCamera?: (key: CameraKey) => boolean;
  /** The Full screen button. Escape leaves fullscreen natively, so there is no trap (A11Y-24). */
  readonly onFullscreen?: () => void;
  /** The title of step `index`, for the slider's value text (LSN-5). */
  readonly title?: (index: number) => string | undefined;
  /** The id prefix of the player (the renderer's default is `ls-`). */
  readonly prefix?: string;
}

export interface Transport {
  readonly element: HTMLElement;
  readonly keyDialog: KeyDialog;
  readonly menu: MoreMenu;
  /** The deck's row of controls: a page adds its own before the "More" button. */
  readonly controls: HTMLElement;
  /** Run a key-map action, as its key or its control would. Returns whether it did anything. */
  run(action: KeyAction, from?: HTMLElement | null): boolean;
  /** Follow the width of the route while the deck is in the document (Route). */
  watch(on: boolean): void;
  sync(): void;
  destroy(): void;
}

/** Icon paths on a 24 px grid. */
const PATH = {
  restart: 'M4 12a8 8 0 1 0 2.5-5.8M4 4v5h5',
  back: 'M15 5l-7 7 7 7',
  play: 'M7 5l12 7-12 7z',
  pause: 'M8 5v14M16 5v14',
  next: 'M9 5l7 7-7 7',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
} as const;

function button(doc: Document, label: string, name: string, icon?: keyof typeof PATH): HTMLElement {
  const b = doc.createElement('button');
  b.setAttribute('type', 'button');
  b.setAttribute('class', 'ls-button');
  b.setAttribute('data-control', name);
  const text = doc.createElement('span');
  text.setAttribute('class', 'ls-label');
  text.textContent = label;
  if (icon !== undefined) {
    b.setAttribute('data-icon', '');
    b.appendChild(iconNode(doc, icon, PATH[icon]));
  }
  b.appendChild(text);
  return b;
}

export function mountTransport(options: TransportOptions): Transport {
  const { document: doc, host, player, settings } = options;
  const heard = options.keys ?? host;
  const bar = doc.createElement('div');
  bar.setAttribute('class', 'ls-transport');
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Playback controls');

  const restart = button(doc, 'Restart', 'restart', 'restart');
  const back = button(doc, 'Back', 'back', 'back');
  const play = button(doc, 'Play', 'play', 'play');
  const next = button(doc, 'Next', 'next', 'next');
  const more = button(doc, 'More', 'more', 'more');
  // The visible control of the R key. It shows only in a lesson with stages (P1-142).
  const replay = button(doc, 'Replay step', 'replay');

  const speedGroup = doc.createElement('div');
  speedGroup.setAttribute('class', 'ls-speed');
  speedGroup.setAttribute('role', 'group');
  speedGroup.setAttribute('aria-label', 'Speed');
  const speedButtons = SPEEDS.map((s) => {
    const b = button(doc, `${String(s)}\u00d7`, `speed-${String(s)}`);
    speedGroup.appendChild(b);
    return { speed: s, element: b };
  });

  const keys = button(doc, 'Keyboard shortcuts', 'keys');
  keys.setAttribute('aria-haspopup', 'dialog');
  const transcript = options.onTranscript ? button(doc, 'Transcript', 'transcript') : null;
  // Below 640 px the deck has no room for it, so "More" shows this one instead (LSN-6).
  const transcriptEntry = options.onTranscript
    ? button(doc, 'Transcript', 'transcript-entry')
    : null;
  transcript?.setAttribute('data-wide', '');
  transcriptEntry?.setAttribute('data-narrow', '');
  const fullscreen = options.onFullscreen ? button(doc, 'Full screen', 'fullscreen') : null;

  const menu = createMenu(doc, more);
  const present = (list: readonly (HTMLElement | null)[]): HTMLElement[] =>
    list.filter((el): el is HTMLElement => el !== null);
  for (const el of present([replay, transcriptEntry, fullscreen, keys])) menu.panel.appendChild(el);

  const loaded = (): boolean => player.stepCount > 0;
  const guard = (fn: () => Promise<void> | void): void => {
    try {
      const r = fn();
      if (r) r.catch(() => undefined);
    } catch {
      // A control only offers calls the player accepts; a refused call changes nothing.
    }
  };
  const seek = (position: number): void => {
    guard(() => {
      player.seek(position);
    });
  };
  const route = createRoute(doc, player, (i) => options.title?.(i), seek);
  const scrub = route.slider;

  const controls = doc.createElement('div');
  controls.setAttribute('class', 'ls-controls');
  for (const el of present([restart, back, play, next, speedGroup, transcript, more, menu.panel]))
    controls.appendChild(el);
  bar.appendChild(route.element);
  bar.appendChild(controls);

  const keyDialog = createKeyDialog(doc, {
    singleKeysOn: () => settings.singleKeyShortcuts,
    ...(options.prefix === undefined ? {} : { prefix: options.prefix }),
  });
  bar.appendChild(keyDialog.element);
  host.appendChild(bar);

  const aria = (el: HTMLElement, disabled: boolean): void => {
    el.setAttribute('aria-disabled', disabled ? 'true' : 'false');
  };

  let playing: boolean | null = null;
  const sync = (): void => {
    const count = player.stepCount;
    const position = player.position;
    const status = player.status;
    const [icon, label] = [...play.children];
    if (label) {
      label.textContent =
        status === 'playing' ? 'Pause' : status === 'finished' ? 'Replay' : 'Play';
    }
    if (playing !== (status === 'playing')) {
      playing = status === 'playing';
      icon?.children[0]?.setAttribute('d', playing ? PATH.pause : PATH.play);
    }
    aria(restart, !loaded() || position === 0);
    aria(back, !loaded() || position === 0);
    aria(next, !loaded() || position >= count);
    // R does nothing before the first step, so neither does the button (nor does it look to).
    aria(replay, !loaded() || (player.shownStep < 0 && status !== 'playing'));
    if (player.lesson?.steps.some((s) => s.stage !== undefined)) replay.removeAttribute('hidden');
    else replay.setAttribute('hidden', '');
    aria(play, !loaded());
    aria(scrub, !loaded());
    route.sync();
    for (const b of speedButtons) {
      b.element.setAttribute('aria-pressed', b.speed === player.speed ? 'true' : 'false');
    }
  };

  const run = (action: KeyAction, from?: HTMLElement | null): boolean => {
    switch (action.type) {
      case 'reserved':
        return (
          (action.name === 'faults'
            ? options.onFaults?.()
            : action.name === 'compare'
              ? options.onCompare?.()
              : action.name === 'search'
                ? false
                : options.onCamera?.(action.name)) ?? false
        );
      case 'keys':
        keyDialog.toggle(from ?? more);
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
        seek(position - 1);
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
        seek(0);
        return true;
      case 'last':
        seek(count);
        return true;
      case 'jump':
        // 1 to 9 show the scene after that many steps, clamped to the step count.
        seek(Math.min(action.step, count));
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
    // cannot take focus, so then it is the "More" button.
    const from = target !== null && (target as unknown) !== heard ? (target as HTMLElement) : more;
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
  for (const el of present([transcript, transcriptEntry])) {
    clicks.push([el, () => run({ type: 'transcript' })]);
  }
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
    if (Number.isInteger(value)) seek(value);
  };
  scrub.addEventListener('input', onScrub);
  // A native range moves Page Up and Page Down by max(step, range / 10), which skips steps in a
  // long lesson: the scrubber moves by one step instead (key map, Scrubber focused).
  scrub.addEventListener('keydown', (event) => {
    const key = event.key;
    if ((key !== 'PageUp' && key !== 'PageDown') || !loaded()) return;
    event.preventDefault();
    seek(Math.min(player.stepCount, Math.max(0, player.position + (key === 'PageUp' ? 1 : -1))));
  });

  // A11Y-14: Escape puts a tooltip away until the pointer or focus moves to another control.
  bar.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') bar.setAttribute('data-tips', 'off');
  });
  for (const type of ['focusin', 'pointerover']) {
    bar.addEventListener(type, () => {
      bar.removeAttribute('data-tips');
    });
  }

  heard.addEventListener('keydown', onKey);
  const unsubscribe = [
    player.on('load', () => {
      route.build();
      sync();
    }),
    ...(['seek', 'play', 'pause', 'finish', 'speed', 'step-start', 'step-complete'] as const).map(
      (t) => player.on(t, sync),
    ),
    settings.subscribe(sync),
  ];
  route.build();
  sync();

  return {
    element: bar,
    keyDialog,
    menu,
    controls,
    run,
    watch: route.watch,
    sync() {
      // The step titles may have changed with the card's content.
      route.build();
      sync();
    },
    destroy() {
      route.watch(false);
      heard.removeEventListener('keydown', onKey);
      for (const u of unsubscribe) u();
      bar.remove();
    },
  };
}
