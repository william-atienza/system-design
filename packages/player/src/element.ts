// The <sd-player> custom element: a thin shell around the Player core. It registers nothing on
// the host page: no listener on document or window, no storage, no global state. The class is
// created inside `defineSdPlayer`, so importing this module in Node (no HTMLElement) is safe.
import { make } from './icon.ts';
import { createWaapiDriver } from './anim/waapi-driver.ts';
import { nullDriver } from './anim/null-driver.ts';
import { Player } from './player/player.ts';
import { FrameQueue, STEP_FRAMES, documentFrames, inFrame } from './player/frames.ts';
import type { PlayerEventMap, PlayerEventType } from './player/events.ts';
import type { Renderer } from './render/renderer.ts';
import { createSvgRenderer, sceneScale, type SvgRenderer } from './render/svg/renderer.ts';
import type { MotionMode } from './scheduler/motion.ts';
import { PlayerSettings, SINGLE_KEY_ATTRIBUTE, singleKeyFromAttribute } from './settings.ts';
import { mountTransport, type Transport } from './transport/transport.ts';
import type { CameraKey } from './transport/keymap.ts';
import { mountCardPanel, type CardPanel } from './card/panel.ts';
import type { CardContent } from './card/types.ts';
import { swapRunValues } from './run-values.ts';
import type { Timeline } from './timeline/track.ts';
import { gaugeWords, mountInvariantBar, type InvariantBar } from './invariant-bar/bar.ts';
import { mountA11y, type A11yLayer } from './a11y/layer.ts';
import { createReducedDriver } from './a11y/reduced-driver.ts';
import type { AnimationDriver } from './anim/driver.ts';
import type { Lesson, Trace } from './types/index.ts';
import type { Compare } from './compare/mode.ts';

export const ELEMENT_NAME = 'sd-player';

/** The events the element dispatches, each as `sd-<type>` with the detail of PlayerEventMap. */
export const ELEMENT_EVENTS: readonly PlayerEventType[] = [
  'load',
  'step-start',
  'step-complete',
  'seek',
  'design',
  'play',
  'pause',
  'finish',
  'speed',
  'error',
];

/** The public surface of <sd-player>, beside HTMLElement's own. */
export interface SdPlayerElement extends HTMLElement {
  readonly player: Player;
  /** `scenarios`: more traces that the lesson's parts name (#146, Player.load). */
  load(input: {
    readonly lesson?: Lesson;
    readonly trace: Trace;
    readonly scenarios?: readonly Trace[];
  }): void;
  loadLesson(lesson: Lesson): void;
  loadTrace(trace: Trace): void;
  seek(position: number): void;
  play(): Promise<void>;
  step(): Promise<void>;
  pause(): void;
  speed: number;
  /** The single-key shortcuts setting (A11Y-21). The shell persists it; the player does not. */
  singleKeyShortcuts: boolean;
  /** What the key `F` does, set by the page (P1-23): true when it opened or closed the deck. */
  onFaultsKey: (() => boolean) | null;
  /** What the key `C` does, set by compare mode (P1-24): true when it turned it on or off. */
  onCompareKey: (() => boolean) | null;
  /**
   * What the key `I` does, set by the payload inspector (P1-280): true when it acted. The
   * transcript gives the seq of the message to show (INS-31).
   */
  onInspectKey: ((at?: unknown) => boolean) | null;
  /** What `0`, `+`, `-` and Shift with an arrow do, set by the scene camera (P1-147): true when the view changed. */
  onCameraKey: ((key: CameraKey) => boolean) | null;
  /** Compare mode, once the page mounted it (`mountCompare`, P1-24). */
  compare: Compare | null;
  /** The timeline, once a page mounted it (`attachTimeline`, TL-15). No lesson page does. */
  timeline: Timeline | null;
  /** The stage card (LSN-3): the invariant bar, the scene and the deck. */
  readonly stage: HTMLElement | null;
  /** The panel of the "More" menu: a page adds its own entries to it (LSN-6). */
  readonly menu: HTMLElement | null;
  /** The deck's row of controls, whose last button is "More". */
  readonly controls: HTMLElement | null;
  /** The compiled prose of the lesson: card titles and bodies, and the checklist items. */
  loadContent(content: CardContent | undefined): void;
  setRenderer(renderer: Renderer): void;
  /**
   * How a page's own region draws a step (P0-95): each call of the result runs `draw` in the card's
   * frame while the player plays, and at once otherwise or with `now`. The latest call wins.
   */
  cardFrame(): (draw: () => void, now?: boolean) => void;
}

const REDUCE_QUERY = '(prefers-reduced-motion: reduce)';

/**
 * Motion for the element (A11Y-1): the learner's setting wins, from the shell as
 * `motion="reduce"` or `motion="full"`; with none, the system's `prefers-reduced-motion`.
 */
export function motionOf(el: HTMLElement): MotionMode {
  const set = el.getAttribute('motion');
  if (set === 'reduce' || set === 'full') return set;
  const query = typeof matchMedia === 'function' ? matchMedia(REDUCE_QUERY) : null;
  return query?.matches === true ? 'reduce' : 'full';
}

/** Reduced motion swaps the driver for the reduced one; it does not shorten the same animations. */
export function driverFor(motion: MotionMode): AnimationDriver {
  const base = hasWaapi() ? createWaapiDriver() : nullDriver;
  return motion === 'reduce' ? createReducedDriver(base) : base;
}

function hasWaapi(): boolean {
  return (
    typeof Animation === 'function' &&
    typeof KeyframeEffect === 'function' &&
    typeof document !== 'undefined'
  );
}

/** Register <sd-player> if this host has custom elements and it is not registered yet. */
export function defineSdPlayer(registry?: CustomElementRegistry): boolean {
  const host: { customElements?: CustomElementRegistry; HTMLElement?: unknown } = globalThis;
  const reg = registry ?? host.customElements;
  if (reg === undefined || host.HTMLElement === undefined) return false;
  if (reg.get(ELEMENT_NAME)) return true;

  class SdPlayer extends HTMLElement implements SdPlayerElement {
    static readonly observedAttributes = ['motion', SINGLE_KEY_ATTRIBUTE];
    readonly player: Player;
    readonly settings = new PlayerSettings();
    onFaultsKey: (() => boolean) | null = null;
    onCompareKey: (() => boolean) | null = null;
    onInspectKey: ((at?: unknown) => boolean) | null = null;
    onCameraKey: ((key: CameraKey) => boolean) | null = null;
    compare: Compare | null = null;
    timeline: Timeline | null = null;
    stage: HTMLElement | null = null;

    constructor() {
      super();
      const motion = motionOf(this);
      this.player = new Player({ driver: driverFor(motion), motion });
      // #188: any event other than a step's in play runs what the regions still have waiting
      // first, so a player that stops leaves no frame pending. Registered before every other
      // listener, so it runs first.
      for (const type of ELEMENT_EVENTS) {
        if (type === 'step-start' || type === 'step-complete' || type === 'design') continue;
        this.player.on(type, () => {
          this.#frames.flush();
        });
      }
      this.player.on('load', () => {
        this.#showRunValues();
      });
      for (const type of ELEMENT_EVENTS) {
        this.player.on(type, (detail: PlayerEventMap[typeof type]) => {
          this.dispatchEvent(
            new CustomEvent(`sd-${type}`, { detail, bubbles: true, composed: true }),
          );
        });
      }
    }

    /** The step change split over frames (#188): the card, the transport and the bar draw late. */
    readonly #frames = new FrameQueue();
    #ownRenderer: SvgRenderer | null = null;
    #customRenderer = false;
    #scroll: HTMLElement | null = null;
    #resize: ResizeObserver | null = null;
    #transport: Transport | null = null;
    #card: CardPanel | null = null;
    /** The card content as the lesson was compiled: with the literal of each run value. */
    #authored: CardContent | undefined;
    /** What the card, transcript and live text show: the authored content with this run's values. */
    #content: CardContent | undefined;
    #a11y: A11yLayer | null = null;
    #bar: InvariantBar | null = null;
    #query: MediaQueryList | null = null;
    #title: string | undefined;
    readonly #onQuery = (): void => {
      this.#applyMotion();
    };

    /** `a11y="off"` leaves the transcript out, and with it everything that opens it. */
    #hasTranscript(): boolean {
      return this.getAttribute('a11y') !== 'off';
    }

    #openTranscript = (): void => {
      this.#a11y?.transcript.toggle(this.#opener());
    };

    connectedCallback(): void {
      this.settings.singleKeyShortcuts = singleKeyFromAttribute(
        this.getAttribute(SINGLE_KEY_ATTRIBUTE),
      );
      this.#watchMotion();
      this.#reflectMotion();
      // The element draws with the SVG renderer unless the host attached its own. Children may
      // only be added once connected, never in the constructor. The focus order is the DOM order
      // (A11Y-11): in the stage card the bar, the scene and the deck, then the step card, then the
      // dialogs. Keys are heard on this element only.
      if (!this.stage) {
        this.stage = make(this.ownerDocument, 'div', 'ls-stage');
        this.prepend(this.stage);
      }
      const stage = this.stage;
      this.#mountBar(stage);
      if (!this.#transport && this.getAttribute('controls') !== 'off') {
        this.#transport = mountTransport({
          document: this.ownerDocument,
          host: stage,
          player: inFrame(this.player, this.#frames, STEP_FRAMES.timeline),
          settings: this.settings,
          keys: this,
          title: (index) => this.#titleOf(index),
          onFaults: () => this.onFaultsKey?.() ?? false,
          onCompare: () => this.onCompareKey?.() ?? false,
          onInspect: () => this.onInspectKey?.() ?? false,
          onCamera: (key) => this.onCameraKey?.(key) ?? false,
          ...(this.#hasTranscript() ? { onTranscript: this.#openTranscript } : {}),
          ...(typeof this.requestFullscreen === 'function'
            ? {
                onFullscreen: () => {
                  this.#toggleFullscreen();
                },
              }
            : {}),
        });
      }
      // Also after a move in the DOM, which disconnects the element.
      this.#transport?.watch(true);
      this.#mountCard();
      this.#mountA11y();
      if (this.#customRenderer) return;
      // A move in the DOM disconnects and reconnects the element: keep the renderer, observe again.
      if (this.#ownRenderer) {
        this.#observeSize();
        return;
      }
      // The scene scrolls sideways in its own wrapper, between the bar and the deck.
      const scroll = make(this.ownerDocument, 'div', {
        class: 'ls-scene-scroll',
        role: 'group',
        'aria-label': 'Scene area',
      });
      stage.insertBefore(scroll, this.#transport?.element ?? null);
      this.#scroll = scroll;
      this.#ownRenderer = createSvgRenderer({
        document: this.ownerDocument,
        host: scroll,
        label: this.#sceneLabel(),
      });
      this.player.setRenderer(this.#ownRenderer);
      this.#observeSize();
    }

    get menu(): HTMLElement | null {
      return this.#transport?.menu.panel ?? null;
    }
    get controls(): HTMLElement | null {
      return this.#transport?.controls ?? null;
    }

    /** The card title of step `index`, for the slider's value text (LSN-5). */
    #titleOf(index: number): string | undefined {
      const id = this.player.lesson?.steps[index]?.id;
      return id === undefined ? undefined : this.#content?.steps[id]?.title;
    }

    /** A11Y-11: the scene is a labelled group, `Scene: <lesson title>`. */
    #sceneLabel(): string {
      const named = this.getAttribute('aria-label');
      if (named !== null && named !== '') return named;
      return this.#title === undefined ? 'Scene' : `Scene: ${this.#title}`;
    }

    /**
     * The motion in force, as `data-motion`, for the style sheets: the `motion` attribute wins
     * over the system setting, and a media query cannot see the attribute (A11Y-1).
     */
    #reflectMotion(): void {
      this.setAttribute('data-motion', motionOf(this));
    }

    #applyMotion(): void {
      this.#reflectMotion();
      const motion = motionOf(this);
      this.player.setMotion(motion, driverFor(motion));
      // Compare mode's side B follows the same setting (P1-24).
      this.compare?.side?.setMotion(motion, driverFor(motion));
    }

    /** Follow the system setting while it changes; the listener is on the query, not the page. */
    #watchMotion(): void {
      if (this.#query || typeof matchMedia !== 'function') return;
      this.#query = matchMedia(REDUCE_QUERY);
      this.#query.addEventListener('change', this.#onQuery);
    }

    /** The control that opened a panel: the focused one inside the player, else its button. */
    #opener(): HTMLElement | null {
      const active = this.ownerDocument.activeElement;
      if (active instanceof HTMLElement && this.contains(active)) return active;
      return this.querySelector<HTMLElement>('[data-control="transcript"]');
    }

    #toggleFullscreen(): void {
      const doc = this.ownerDocument;
      if (doc.fullscreenElement === this) void doc.exitFullscreen();
      else void this.requestFullscreen();
    }

    /** The live regions and the transcript (P0-28). */
    #mountA11y(): void {
      if (this.#a11y || this.getAttribute('a11y') === 'off') return;
      this.#a11y = mountA11y({
        document: this.ownerDocument,
        host: this,
        player: this.player,
        content: () => this.#content,
        fallback: () =>
          this.querySelector<HTMLElement>('[data-control="transcript"]') ?? this.#firstNode(),
        onSelect: (seq, index) => {
          this.#showEvent(seq, index);
        },
        inspector: () => this.onInspectKey,
      });
    }

    #firstNode(): HTMLElement | null {
      return this.querySelector<HTMLElement>('[data-id^="node:"]');
    }

    /** Focus a scene node: the scene draws every node as a focusable group. */
    #focusNode(id: string): boolean {
      const node = this.querySelector<SVGElement>(`[data-id="node:${id}"]`);
      if (!node) return false;
      if (!node.hasAttribute('tabindex')) node.setAttribute('tabindex', '-1');
      node.focus();
      return true;
    }

    /**
     * A transcript row's Show: the same as selecting its mark on the timeline, or a seek when the
     * timeline is off, then focus on the node of the event, else on the first node (2.4.3). A row
     * of step `index` names an event of that step's scenario: go to that scenario first (#146).
     */
    #showEvent(seq: number, index: number): void {
      if (this.player.timelineAt(index) !== this.player.timeline) this.player.seek(index + 1);
      if (this.timeline) this.timeline.selectEvent(seq);
      else {
        const step = this.player.timeline?.stepOfSeq[seq];
        if (step !== undefined) this.player.seek(Math.min(this.player.stepCount, step + 1));
      }
      const e = this.player.timeline?.checked.trace.events[seq];
      const actor = e !== undefined && 'actor' in e && typeof e.actor === 'string' ? e.actor : null;
      if (actor !== null && this.#focusNode(actor)) return;
      this.#firstNode()?.focus();
    }

    /** The invariant bar above the scene (P1-22); `invariants="off"` leaves it out. */
    #mountBar(stage: HTMLElement): void {
      if (this.#bar || this.getAttribute('invariants') === 'off') return;
      this.#bar = mountInvariantBar({
        document: this.ownerDocument,
        host: stage,
        player: inFrame(this.player, this.#frames, STEP_FRAMES.bar),
        words: gaugeWords(this),
      });
    }

    /** The step card and its state diff; `card="off"` leaves them out. */
    #mountCard(): void {
      if (this.#card || this.getAttribute('card') === 'off') return;
      this.#card = mountCardPanel({
        document: this.ownerDocument,
        host: this,
        player: inFrame(this.player, this.#frames, STEP_FRAMES.card),
        ...(this.#content === undefined ? {} : { content: this.#content }),
        ...(this.#hasTranscript() ? { onTranscript: this.#openTranscript } : {}),
        onOutcome: (detail) => {
          this.dispatchEvent(
            new CustomEvent('sd-outcome', { detail, bubbles: true, composed: true }),
          );
        },
      });
    }

    loadContent(content: CardContent | undefined): void {
      this.#authored = content;
      this.#showRunValues();
    }

    /**
     * The card content with the loaded run's values (#173): after every load the literals of the
     * lesson's run values give way to what the traces carry, in the card, the transcript and the
     * live text alike. The state diff and the scene read the trace, so they already show it.
     */
    #showRunValues(): void {
      this.#content = swapRunValues(this.#authored, this.player.runValues);
      this.#card?.setContent(this.#content);
      this.#transport?.sync();
    }

    /**
     * TYP-4 and ID-5: the scene scale follows the width of the scene viewport (clamped to 0.72 to
     * 1), so sprites and text are drawn at device size and never below 12 px. Only the viewport is
     * observed; nothing is bound on the host page.
     */
    #observeSize(): void {
      const host: { ResizeObserver?: typeof ResizeObserver } = globalThis;
      const Observer = host.ResizeObserver;
      if (Observer === undefined || this.#resize || !this.#scroll) return;
      this.#resize = new Observer((entries) => {
        const width = entries[0]?.contentRect.width ?? 0;
        if (width > 0) this.#ownRenderer?.setScale(sceneScale(width));
      });
      this.#resize.observe(this.#scroll);
    }

    attributeChangedCallback(name: string): void {
      if (name === 'motion') this.#applyMotion();
      if (name === SINGLE_KEY_ATTRIBUTE) {
        this.settings.singleKeyShortcuts = singleKeyFromAttribute(this.getAttribute(name));
      }
    }

    disconnectedCallback(): void {
      // Leaving the page stops everything: no animation keeps running for a detached player.
      this.player.pause();
      this.#resize?.disconnect();
      this.#resize = null;
      this.#transport?.watch(false);
      this.#query?.removeEventListener('change', this.#onQuery);
      this.#query = null;
    }

    #setTitle(lesson: Lesson | undefined): void {
      this.#title = lesson?.title;
      this.#ownRenderer?.setLabel(this.#sceneLabel());
    }
    load(input: {
      readonly lesson?: Lesson;
      readonly trace: Trace;
      readonly scenarios?: readonly Trace[];
    }): void {
      this.#setTitle(input.lesson);
      this.player.load(input);
    }
    loadLesson(lesson: Lesson): void {
      this.#setTitle(lesson);
      this.player.loadLesson(lesson);
    }
    loadTrace(trace: Trace): void {
      this.player.loadTrace(trace);
    }
    seek(position: number): void {
      this.player.seek(position);
    }
    play(): Promise<void> {
      return this.player.play();
    }
    step(): Promise<void> {
      return this.player.step();
    }
    pause(): void {
      this.player.pause();
    }
    get speed(): number {
      return this.player.speed;
    }
    set speed(value: number) {
      this.player.setSpeed(value);
    }
    get singleKeyShortcuts(): boolean {
      return this.settings.singleKeyShortcuts;
    }
    set singleKeyShortcuts(value: boolean) {
      this.settings.singleKeyShortcuts = value;
    }
    setRenderer(renderer: Renderer): void {
      this.#customRenderer = true;
      this.#ownRenderer?.destroy();
      this.#ownRenderer = null;
      this.#resize?.disconnect();
      this.#resize = null;
      this.player.setRenderer(renderer);
    }
    cardFrame(): (draw: () => void, now?: boolean) => void {
      const frames = documentFrames();
      let waiting = 0;
      return (draw, now) => {
        frames?.cancel(waiting);
        if (frames && !now && this.player.status === 'playing') waiting = frames.request(draw);
        else draw();
      };
    }
  }

  reg.define(ELEMENT_NAME, SdPlayer);
  return true;
}
