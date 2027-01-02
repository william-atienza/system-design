// The SVG renderer for the browser: one virtual tree per frame, two outputs. In Node the tree is serialised to a
// string (the P0-21 prerender); in the browser it is patched into live SVG elements, and a
// step's motion is returned as MotionSpecs on those elements for the animation driver.
import type {
  Animatable,
  AnimationHandle,
  MotionAnimationOptions,
  MotionKeyframe,
} from '../../anim/driver.ts';
import type { Frame, MotionSpec, PreparedStage, Renderer, StepTransition } from '../renderer.ts';
import { motionKeyframes, stageTree, type MotionKeyframes } from './motion.ts';
import type { VNode } from './vtree.ts';
import { build, buildAhead, dress, patch, type PatchDocument } from './patch.ts';
import { sceneTree, type SceneOptions } from './scene.ts';
import { renderFrameSvg } from './frame-svg.ts';
import { SCENE_SCALE_MAX, SCENE_SCALE_MIN } from './constants.ts';
import { SCENE_WIDTH } from '../../scheduler/motion.ts';

/** Where the renderer puts its root `<svg>`: a custom element, or any DOM parent. */
export interface SvgHost {
  appendChild(node: Element): unknown;
  /** When the host has it, the scene goes first, so it is first in the focus order (A11Y-11). */
  prepend?(node: Element): void;
}

export interface SvgRendererOptions extends SceneOptions {
  readonly document: PatchDocument;
  readonly host: SvgHost;
  /**
   * Builds a step's animation effects ahead of the step (#234). Defaults to the document's Web
   * Animations API where there is one (documentEffects); null, or a host without it, starts
   * every animation with `el.animate` at the commit.
   */
  readonly effects?: EffectBuilder | null;
}

/**
 * The start of a step's animations, split in two (#234). `build` makes an animation's effect with
 * no target, during the hold before the step; `play` gives it its element and plays it, in the
 * commit frame. Together they do what `el.animate(keyframes, options)` does, with the same
 * keyframes and options, so the frames drawn are the same; the commit only skips the work of
 * reading the keyframes. An effect is played only when the driver passes the keyframes
 * object it was built from (SvgPrepared.target).
 */
export interface EffectBuilder {
  build(keyframes: readonly MotionKeyframe[], options: MotionAnimationOptions): unknown;
  play(effect: unknown, el: Element): AnimationHandle;
}

/** The Web Animations API's effects: `new KeyframeEffect(null, ...)`, then `new Animation`. */
export function documentEffects(doc: PatchDocument): EffectBuilder | null {
  const timeline = (doc as Partial<Document>).timeline;
  if (
    typeof KeyframeEffect !== 'function' ||
    typeof Animation !== 'function' ||
    timeline === undefined
  ) {
    return null;
  }
  return {
    build: (keyframes, options) => new KeyframeEffect(null, keyframes as Keyframe[], options),
    play: (effect, el) => {
      const keyframeEffect = effect as KeyframeEffect;
      keyframeEffect.target = el;
      const animation = new Animation(keyframeEffect, timeline);
      animation.play();
      return animation;
    },
  };
}

export interface SvgRenderer extends Renderer {
  /** The root `<svg>`, or null before the first frame and after `destroy`. */
  readonly root: Element | null;
  /** What is drawn now: its scale (ID-5) if one was set, its elements by `data-id`. */
  readonly drawn: {
    readonly scale?: number;
    readonly elements: ReadonlyMap<string, Element>;
  };
  /**
   * Change the scene scale (ID-5) and redraw the last frame. In a step the scene stays as it is,
   * and the next frame has the new scale: a still frame there would bring back what has left.
   */
  setScale(scale: number): void;
  /** Change the scene's accessible name (A11Y-11: `Scene: <title>`) and redraw. */
  setLabel(label: string): void;
}

export { renderFrameSvg };

/** ID-5: the scene scale for a rendered width in px, clamped to 0.72 to 1. */
export function sceneScale(width: number): number {
  return Math.min(
    SCENE_SCALE_MAX,
    Math.max(SCENE_SCALE_MIN, Math.round((width / SCENE_WIDTH) * 1000) / 1000),
  );
}

/** The options the driver passes to `animate` for an animation of `timing` (waapi-driver.ts). */
function animationOptions(timing: MotionKeyframes['timing']): MotionAnimationOptions {
  return { ...timing, fill: 'both' };
}

/**
 * The pure half of a step's staging, in units: the stage tree, then the keyframes by element id,
 * then, with an effect builder, each animation's effect with no target (#234). It is made for one
 * set of scene options and is used only with those. The commit needs the first two (complete);
 * the effects are only made ahead, a unit of their own, and a commit without them uses
 * `el.animate`. The last unit builds the elements that the step adds to the scene; a commit
 * without it builds them itself.
 */
class SvgPrepared implements PreparedStage {
  readonly transition: StepTransition;
  readonly options: SceneOptions;
  readonly #builder: EffectBuilder | null;
  /** The work that is left, in order. */
  readonly #units: (() => void)[];
  tree: VNode | null = null;
  animations: readonly MotionKeyframes[] | null = null;
  /**
   * One effect per animation, by index, built from that animation's keyframes and options. An
   * effect is played at most once: its slot is cleared when it is played.
   */
  #effects: unknown[] = [];

  /** `elements` builds the elements of a tree that are not drawn yet. */
  constructor(
    transition: StepTransition,
    options: SceneOptions,
    builder: EffectBuilder | null,
    elements?: (tree: VNode) => void,
  ) {
    this.transition = transition;
    this.options = options;
    this.#builder = builder;
    let segments: ReturnType<typeof stageTree>['segments'];
    this.#units = [
      () => {
        ({ tree: this.tree, segments } = stageTree(transition, options));
      },
      () => {
        this.animations = motionKeyframes(transition, options, segments);
      },
    ];
    if (builder)
      this.#units.push(() => {
        this.#effects = (this.animations ?? []).map((a) =>
          builder.build(a.keyframes, animationOptions(a.timing)),
        );
      });
    if (elements)
      this.#units.push(() => {
        elements(this.tree as VNode);
      });
  }

  get done(): boolean {
    return !this.#units[0];
  }

  advance(): boolean {
    const unit = this.#units.shift();
    unit?.();
    return !!unit;
  }

  /** Run what the commit needs and is not done yet: the stage tree and the keyframes. */
  complete(): { tree: VNode; animations: readonly MotionKeyframes[] } {
    while (this.animations === null && this.advance());
    return { tree: this.tree as VNode, animations: this.animations ?? [] };
  }

  /**
   * The driver's view of the element of animation `i`. It plays the prepared effect, once, when the
   * driver passes the keyframes object that the effect was built from; otherwise `el.animate` with
   * what the driver asks for. A driver that changes a spec makes new keyframes. The reduced-motion
   * driver changes every spec (opacity only, at most 120 ms, linear; a11y/reduced-driver.ts), so in
   * reduced motion the effect is never played.
   *
   * An animation with `attrs` has no keyframes: its end is the event of a node's new state, and the
   * node then takes its outline and its name (NEP-3).
   *
   * What fades out leaves the scene when its fade ends (P1-148, PERF-1): an old row, an old chip, a
   * packet that has arrived. None comes back in its step, because a message is sent once and each
   * copy has its own id. Fades that end together leave in one frame, which the browser makes for
   * their end. The next step can draw the same element again before the event of the end comes: the
   * driver has cancelled the animation by then, so the element stays.
   */
  target(i: number, el: Element): Animatable {
    return {
      animate: (keyframes, options) => {
        const effect = this.#effects[i];
        const built = this.animations?.[i] as MotionKeyframes;
        let animation: AnimationHandle;
        if (effect && keyframes === built.keyframes) {
          this.#effects[i] = undefined;
          animation = (this.#builder as EffectBuilder).play(effect, el);
        } else animation = el.animate(keyframes as Keyframe[], options);
        const end = built.attrs
          ? dress.bind(null, el, built.attrs)
          : keyframes.at(-1)?.opacity === 0 && el.remove.bind(el);
        if (end)
          animation.onfinish = () => {
            if (animation.playState === 'finished') end();
          };
        return animation;
      },
    };
  }
}

export function createSvgRenderer(options: SvgRendererOptions): SvgRenderer {
  const { document: doc, host, effects = documentEffects(doc), ...start } = options;
  let scene: SceneOptions = start;
  let root: Element | null = null;
  /** The still frame drawn now; null in a step. */
  let last: Frame | null = null;
  /** The elements drawn now, by `data-id`. */
  let drawn: ReadonlyMap<string, Element> = new Map();

  const draw = (tree: VNode): ReadonlyMap<string, Element> => (drawn = write(tree));
  const write = (tree: VNode): Map<string, Element> => {
    if (root === null) {
      const built = build(doc, tree);
      root = built.root;
      if (host.prepend) host.prepend(root);
      else host.appendChild(root);
      return built.ids;
    }
    return patch(doc, root, tree);
  };

  return {
    get root(): Element | null {
      return root;
    },
    get drawn() {
      return { ...scene, elements: drawn };
    },
    render(frame: Frame): void {
      last = frame;
      draw(sceneTree(frame, scene));
    },
    prepare(transition: StepTransition): PreparedStage {
      return new SvgPrepared(transition, scene, effects, (tree) => {
        if (root !== null) buildAhead(doc, tree, drawn);
      });
    },
    stage(transition: StepTransition, prepared?: PreparedStage): readonly MotionSpec[] {
      // A preparation made elsewhere or for other options (a scale or label change) is not used.
      // On demand, effects are not built: that is the work `el.animate` does anyway.
      const work =
        prepared instanceof SvgPrepared &&
        prepared.transition === transition &&
        prepared.options === scene
          ? prepared
          : new SvgPrepared(transition, scene, null);
      const { tree, animations } = work.complete();
      draw(tree);
      last = null;
      const specs: MotionSpec[] = [];
      animations.forEach((a, i) => {
        const el = drawn.get(a.id);
        // An animation whose element is not drawn is dropped (bindMotion).
        if (el === undefined) return;
        // What a node has at the start of the step shows in the commit.
        if (a.attrs && !a.timing.delay) dress(el, a.attrs);
        else
          specs.push({
            intent: a.intent,
            target: work.target(i, el),
            keyframes: a.keyframes,
            timing: a.timing,
          });
      });
      return specs;
    },
    setScale(scale: number): void {
      if (scale === scene.scale) return;
      scene = { ...scene, scale };
      if (last) draw(sceneTree(last, scene));
    },
    setLabel(label: string): void {
      if (label === scene.label) return;
      scene = { ...scene, label };
      if (last) draw(sceneTree(last, scene));
    },
    destroy(): void {
      root?.remove();
      root = null;
      last = null;
      drawn = new Map();
    },
  };
}
