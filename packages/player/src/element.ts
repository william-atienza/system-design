// The <sd-player> custom element: a thin shell around the Player core. It registers nothing on
// the host page: no listener on document or window, no storage, no global state. The class is
// created inside `defineSdPlayer`, so importing this module in Node (no HTMLElement) is safe.
import { createWaapiDriver } from './anim/waapi-driver.ts';
import { nullDriver } from './anim/null-driver.ts';
import { Player } from './player/player.ts';
import type { PlayerEventMap, PlayerEventType } from './player/events.ts';
import type { Renderer } from './render/renderer.ts';
import { createSvgRenderer, sceneScale, type SvgRenderer } from './render/svg/renderer.ts';
import type { MotionMode } from './scheduler/motion.ts';
import { PlayerSettings, SINGLE_KEY_ATTRIBUTE, singleKeyFromAttribute } from './settings.ts';
import { mountTransport, type Transport } from './transport/transport.ts';
import { mountCardPanel, type CardPanel } from './card/panel.ts';
import type { CardContent } from './card/types.ts';
import { mountTimeline, type Timeline } from './timeline/track.ts';
import type { Lesson, Trace } from './types/index.ts';

export const ELEMENT_NAME = 'sd-player';

/** The events the element dispatches, each as `sd-<type>` with the detail of PlayerEventMap. */
export const ELEMENT_EVENTS: readonly PlayerEventType[] = [
  'load',
  'step-start',
  'step-complete',
  'seek',
  'play',
  'pause',
  'finish',
  'speed',
  'error',
];

/** The public surface of <sd-player>, beside HTMLElement's own. */
export interface SdPlayerElement extends HTMLElement {
  readonly player: Player;
  load(input: { readonly lesson?: Lesson; readonly trace: Trace }): void;
  loadLesson(lesson: Lesson): void;
  loadTrace(trace: Trace): void;
  seek(position: number): void;
  play(): Promise<void>;
  step(): Promise<void>;
  pause(): void;
  speed: number;
  /** The single-key shortcuts setting (A11Y-21). The shell persists it; the player does not. */
  singleKeyShortcuts: boolean;
  /** The compiled prose of the lesson: card titles and bodies, and the checklist items. */
  loadContent(content: CardContent | undefined): void;
  setRenderer(renderer: Renderer): void;
}

/**
 * Motion for the element: reduced when the `motion="reduce"` attribute is set (the learner's
 * setting, from the shell) or the system asks for reduced motion.
 */
function motionOf(el: HTMLElement): MotionMode {
  if (el.getAttribute('motion') === 'reduce') return 'reduce';
  const query =
    typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  return query?.matches === true ? 'reduce' : 'full';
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

    constructor() {
      super();
      this.player = new Player({
        driver: hasWaapi() ? createWaapiDriver() : nullDriver,
        motion: motionOf(this),
      });
      for (const type of ELEMENT_EVENTS) {
        this.player.on(type, (detail: PlayerEventMap[typeof type]) => {
          this.dispatchEvent(
            new CustomEvent(`sd-${type}`, { detail, bubbles: true, composed: true }),
          );
        });
      }
    }

    #ownRenderer: SvgRenderer | null = null;
    #customRenderer = false;
    #resize: ResizeObserver | null = null;
    #transport: Transport | null = null;
    #card: CardPanel | null = null;
    #timeline: Timeline | null = null;
    #content: CardContent | undefined;

    connectedCallback(): void {
      this.settings.singleKeyShortcuts = singleKeyFromAttribute(
        this.getAttribute(SINGLE_KEY_ATTRIBUTE),
      );
      // The transport bar is part of the element; `controls="off"` leaves it out (a host that
      // draws its own controls). Keys are heard on this element only.
      if (!this.#transport && this.getAttribute('controls') !== 'off') {
        this.#transport = mountTransport({
          document: this.ownerDocument,
          host: this,
          player: this.player,
          settings: this.settings,
        });
      }
      // The element draws with the SVG renderer unless the host attached its own. Children may
      // only be added once connected, never in the constructor.
      this.#mountCard();
      this.#mountTimeline();
      if (this.#customRenderer) return;
      // A move in the DOM disconnects and reconnects the element: keep the renderer, observe again.
      if (this.#ownRenderer) {
        this.#observeSize();
        return;
      }
      // The scene scrolls sideways in its own wrapper, so the player element is not a scroll
      // container and the bottom sheet (position: sticky) sticks to the viewport (RSP-9).
      const scroll = this.ownerDocument.createElement('div');
      scroll.setAttribute('class', 'ls-scene-scroll');
      scroll.setAttribute('role', 'group');
      scroll.setAttribute('aria-label', 'Scene area');
      this.prepend(scroll);
      this.#ownRenderer = createSvgRenderer({
        document: this.ownerDocument,
        host: scroll,
        label: this.getAttribute('aria-label') ?? 'Scene',
      });
      this.player.setRenderer(this.#ownRenderer);
      this.#observeSize();
    }

    /** The step card, state diff and checklist; `card="off"` leaves them out. */
    #mountCard(): void {
      if (this.#card || this.getAttribute('card') === 'off') return;
      this.#card = mountCardPanel({
        document: this.ownerDocument,
        host: this,
        player: this.player,
        ...(this.#content === undefined ? {} : { content: this.#content }),
        onOutcome: (detail) => {
          this.dispatchEvent(
            new CustomEvent('sd-outcome', { detail, bubbles: true, composed: true }),
          );
        },
      });
    }

    /** The timeline track below the scene; `timeline="off"` leaves it out. */
    #mountTimeline(): void {
      if (this.#timeline || this.getAttribute('timeline') === 'off') return;
      this.#timeline = mountTimeline({
        document: this.ownerDocument,
        host: this,
        player: this.player,
        focusNode: (id) => {
          // The related node (TL-11). Nodes become real tab stops in P0-28; until then focus is
          // still moved to it, which a scene group can take with tabindex -1.
          const node = this.querySelector<SVGElement>(`[data-id="node:${id}"]`);
          if (!node) return;
          if (!node.hasAttribute('tabindex')) node.setAttribute('tabindex', '-1');
          node.focus();
        },
        onSelect: (detail) => {
          this.dispatchEvent(
            new CustomEvent('sd-select', { detail, bubbles: true, composed: true }),
          );
        },
      });
    }

    loadContent(content: CardContent | undefined): void {
      this.#content = content;
      this.#card?.setContent(content);
    }

    /**
     * TYP-4 and ID-5: the scene scale follows the element's width (clamped to 0.72 to 1), so
     * sprites and text are drawn at device size and never below 12 px. Only this element is
     * observed; nothing is bound on the host page.
     */
    #observeSize(): void {
      const host: { ResizeObserver?: typeof ResizeObserver } = globalThis;
      const Observer = host.ResizeObserver;
      if (Observer === undefined || this.#resize) return;
      this.#resize = new Observer((entries) => {
        const width = entries[0]?.contentRect.width ?? 0;
        if (width > 0) this.#ownRenderer?.setScale(sceneScale(width));
      });
      this.#resize.observe(this);
    }

    attributeChangedCallback(name: string): void {
      if (name === 'motion') this.player.setMotion(motionOf(this));
      if (name === SINGLE_KEY_ATTRIBUTE) {
        this.settings.singleKeyShortcuts = singleKeyFromAttribute(this.getAttribute(name));
      }
    }

    disconnectedCallback(): void {
      // Leaving the page stops everything: no animation keeps running for a detached player.
      this.player.pause();
      this.#resize?.disconnect();
      this.#resize = null;
    }

    load(input: { readonly lesson?: Lesson; readonly trace: Trace }): void {
      this.player.load(input);
    }
    loadLesson(lesson: Lesson): void {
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
  }

  reg.define(ELEMENT_NAME, SdPlayer);
  return true;
}
