// The SVG renderer for the browser: one virtual tree per frame, two outputs. In Node the tree is serialised to a
// string (the P0-21 prerender); in the browser it is patched into live SVG elements, and a
// step's motion is returned as MotionSpecs on those elements for the animation driver.
import type { Animatable, MotionAnimationOptions, MotionKeyframe } from '../../anim/driver.ts';
import type { Frame, MotionSpec, Renderer, StepTransition } from '../renderer.ts';
import { motionSpecs, stageTree } from './motion.ts';
import { build, patch, type PatchDocument } from './patch.ts';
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
}

export interface SvgRenderer extends Renderer {
  /** The root `<svg>`, or null before the first frame and after `destroy`. */
  readonly root: Element | null;
  /** Change the scene scale (ID-5) and redraw the last frame. */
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

/** The driver's view of an element: its keyframes hold only transform, opacity, offset and easing. */
function animatable(el: Element): Animatable {
  return {
    animate: (keyframes: MotionKeyframe[], timing: MotionAnimationOptions) =>
      el.animate(keyframes as Keyframe[], timing),
  };
}

export function createSvgRenderer(options: SvgRendererOptions): SvgRenderer {
  const { document: doc, host } = options;
  let scene: SceneOptions = {
    ...(options.prefix === undefined ? {} : { prefix: options.prefix }),
    ...(options.scale === undefined ? {} : { scale: options.scale }),
    ...(options.label === undefined ? {} : { label: options.label }),
    theme: options.theme,
  };
  let root: Element | null = null;
  let last: Frame | null = null;

  const draw = (tree: ReturnType<typeof sceneTree>): Map<string, Element> => {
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
    render(frame: Frame): void {
      last = frame;
      draw(sceneTree(frame, scene));
    },
    stage(transition: StepTransition): readonly MotionSpec[] {
      const { tree, segments } = stageTree(transition, scene);
      const targets = new Map<string, Animatable>();
      for (const [id, el] of draw(tree)) targets.set(id, animatable(el));
      return motionSpecs(transition, scene, segments, targets);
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
    },
  };
}
