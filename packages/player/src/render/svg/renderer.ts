// The SVG renderer: one virtual tree per frame, two outputs. In Node the tree is serialised to a
// string (the P0-21 prerender); in the browser it is patched into live SVG elements, and a
// step's motion is returned as MotionSpecs on those elements for the animation driver.
import type { Animatable, MotionKeyframe } from '../../anim/driver.ts';
import type { Frame, MotionSpec, Renderer, StepTransition } from '../renderer.ts';
import { motionSpecs, stageTree } from './motion.ts';
import { build, patch, type PatchDocument } from './patch.ts';
import { sceneTree, type SceneOptions } from './scene.ts';
import { serialize } from './serialize.ts';

/** Where the renderer puts its root `<svg>`: a custom element, or any DOM parent. */
export interface SvgHost {
  appendChild(node: Element): unknown;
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
}

/** The markup of one still frame, for Node (P0-21). Equal to what the DOM renderer draws. */
export function renderFrameSvg(frame: Frame, options: SceneOptions = {}): string {
  return serialize(sceneTree(frame, options));
}

/** The driver's view of an element: its keyframes hold only transform, opacity, offset and easing. */
function animatable(el: Element): Animatable {
  return {
    animate: (keyframes: MotionKeyframe[], timing: KeyframeAnimationOptions) =>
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
      host.appendChild(root);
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
      scene = { ...scene, scale };
      if (last) draw(sceneTree(last, scene));
    },
    destroy(): void {
      root?.remove();
      root = null;
      last = null;
    },
  };
}
