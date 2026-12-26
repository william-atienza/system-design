// CANVAS TRIAL, not live (task P1-32, issue #250). The scene on one 2D canvas, behind the same
// `Renderer` interface as the SVG renderer. It uses the same virtual tree and the same keyframes,
// so the places and the times are the same. In place of the SVG elements there are a canvas and,
// for a screen reader, one empty element with a name for each node and row.
import type { Animatable, MotionKeyframe } from '../../anim/driver.ts';
import { EASING, SCENE_WIDTH, type EasingToken } from '../../scheduler/motion.ts';
import type { MotionSpec, PreparedStage, StepTransition, Frame } from '../renderer.ts';
import { ease } from '../svg/edge-router.ts';
import { motionKeyframes, stageTree, type MotionKeyframes } from '../svg/motion.ts';
import type { SvgRenderer, SvgRendererOptions } from '../svg/renderer.ts';
import { sceneTree, type SceneOptions } from '../svg/scene.ts';
import { attr, type VNode } from '../svg/vtree.ts';
import { Compiler, Painter, join, place, readTheme, type Bounds, type Item } from './display.ts';
import { Loop, Track } from './track.ts';

/** A ring of the accents: its place, its scale and its opacity. */
export interface Ring {
  readonly x: number;
  readonly y: number;
  readonly stroke: string;
  k: number;
  alpha: number;
}

/** What the canvas accents use. */
export interface CanvasScene {
  readonly loop: Loop;
  readonly items: ReadonlyMap<string, Item>;
  readonly rings: Set<Ring>;
  readonly compiler: Compiler;
  readonly sprite: number;
  /** An item has changed: draw its place again. */
  readonly touch: (item: Item) => void;
  readonly touchBox: (box: Bounds) => void;
}

export interface CanvasRenderer extends SvgRenderer {
  readonly canvas: CanvasScene;
}

/** Numbers of one keyframe: its offset, its opacity or its place and scale, and its curve. */
interface Stop {
  readonly offset: number;
  readonly opacity: number;
  readonly to: readonly [number, number, number] | null;
  readonly curve: EasingToken;
}

const CURVES = new Map(Object.entries(EASING).map(([k, v]) => [v, k as EasingToken]));

const NUMBERS = /-?[\d.]+(?:e-?\d+)?/g;

function stopsOf(keyframes: readonly MotionKeyframe[]): Stop[] {
  return keyframes.map((k, i) => {
    const v = k.transform?.match(NUMBERS)?.map(Number);
    return {
      offset: k.offset ?? (keyframes.length === 1 ? 1 : i / (keyframes.length - 1)),
      opacity: k.opacity ?? 1,
      // `translate(x, y) scale(k)` of a packet, `matrix(k,0,0,k,x,y)` of the camera.
      to: !v
        ? null
        : k.transform?.startsWith('matrix')
          ? [v[4] ?? 0, v[5] ?? 0, v[0] ?? 1]
          : [v[0] ?? 0, v[1] ?? 0, v[2] ?? 1],
      curve: CURVES.get(k.easing ?? '') ?? 'fade',
    };
  });
}

/** The stop before `u`, and how far `u` is from it to the next, 0 to 1. */
function find(stops: readonly Stop[], u: number): readonly [number, number] {
  let i = 0;
  while (i < stops.length - 2 && (stops[i + 1] as Stop).offset <= u) i++;
  const a = stops[i] as Stop;
  const b = stops[i + 1];
  if (!b) return [i, 0];
  const x = b.offset === a.offset ? 1 : (u - a.offset) / (b.offset - a.offset);
  return [i, ease(a.curve, Math.min(1, Math.max(0, x)))];
}

const mix = (a: number, b: number, x: number): number => a + (b - a) * x;

/** The units of a step's work before its commit: the tree, the keyframes, then the drawings. */
class Prepared implements PreparedStage {
  readonly transition: StepTransition;
  readonly options: SceneOptions;
  readonly #compile: (tree: VNode) => void;
  tree: VNode | null = null;
  animations: MotionKeyframes[] | null = null;
  #segments: ReturnType<typeof stageTree>['segments'] | null = null;
  done = false;

  constructor(transition: StepTransition, options: SceneOptions, compile: (tree: VNode) => void) {
    this.transition = transition;
    this.options = options;
    this.#compile = compile;
  }

  advance(): boolean {
    if (this.tree === null) {
      const staged = stageTree(this.transition, this.options);
      this.tree = staged.tree;
      this.#segments = staged.segments;
    } else if (this.#segments !== null) {
      this.animations = motionKeyframes(this.transition, this.options, this.#segments);
      this.#segments = null;
    } else if (!this.done) {
      this.#compile(this.tree);
      this.done = true;
    } else return false;
    return true;
  }
}

export function createCanvasRenderer(options: SvgRendererOptions): CanvasRenderer {
  const doc = document;
  let scene: SceneOptions = {
    ...(options.scale === undefined ? {} : { scale: options.scale }),
    ...(options.label === undefined ? {} : { label: options.label }),
    theme: options.theme,
  };
  const root = doc.createElement('div');
  root.className = 'ls-scene ls-scene--canvas';
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', options.label ?? 'Scene');
  const canvas = doc.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  const names = doc.createElement('div');
  names.className = 'ls-sr-only';
  root.append(canvas, names);
  const parent = options.host as unknown as HTMLElement;
  parent.prepend(root);

  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const compiler = new Compiler(doc, ctx, readTheme(root));
  const painter = new Painter(ctx);
  let last: Frame | null = null;
  let tree: VNode | null = null;
  let top: Item | null = null;
  let items = new Map<string, Item>();
  const rings = new Set<Ring>();
  let sprite = 1;

  // The camera: a place in CSS px and a zoom.
  let view: [number, number, number] = [0, 0, 1];
  let camera: Track | null = null;
  let ratio = 1;

  /** The part of the scene to draw again, or null for all of it. */
  let damage: Bounds | null = [Infinity, Infinity, -Infinity, -Infinity];
  const touchBox = (box: Bounds): void => {
    if (damage) join(damage, box);
    loop.invalidate();
  };
  const touchAll = (): void => {
    damage = null;
    loop.invalidate();
  };
  const touch = (item: Item): void => {
    const { move, at, world } = item;
    if (!move || !at) {
      const y = move?.[1] ?? 0;
      touchBox([world[0], world[1], world[2], world[3] + y]);
      return;
    }
    // From the place of the attribute to the place of the motion. An item that moves is a packet,
    // a child of the scene, or a row, whose motion is a small shift.
    const [kx, ky, x, y] = at;
    const k = move[2] / kx;
    touchBox([
      (world[0] - x) * k + move[0],
      (world[1] - y) * (move[2] / ky) + move[1],
      (world[2] - x) * k + move[0],
      (world[3] - y) * (move[2] / ky) + move[1],
    ]);
  };

  const paint = (): void => {
    if (!top || canvas.width === 0) return;
    const css = painter.scale;
    const k = ratio * css * view[2];
    const x = ratio * view[0];
    const y = ratio * view[1];
    let left = 0;
    let upper = 0;
    let right = canvas.width;
    let lower = canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    let clip: Bounds | null = null;
    if (damage) {
      // Whole device px, so that the edge of the part leaves no line.
      left = Math.max(left, Math.floor(damage[0] * k + x) - 1);
      upper = Math.max(upper, Math.floor(damage[1] * k + y) - 1);
      right = Math.min(right, Math.ceil(damage[2] * k + x) + 1);
      lower = Math.min(lower, Math.ceil(damage[3] * k + y) + 1);
      damage = [Infinity, Infinity, -Infinity, -Infinity];
      if (right <= left || lower <= upper) return;
      clip = [(left - x) / k, (upper - y) / k, (right - x) / k, (lower - y) / k];
    } else damage = [Infinity, Infinity, -Infinity, -Infinity];
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, upper, right - left, lower - upper);
    ctx.clip();
    ctx.clearRect(left, upper, right - left, lower - upper);
    ctx.setTransform(k, 0, 0, k, x, y);
    painter.draw(top, clip, 1);
    ctx.lineCap = 'butt';
    ctx.lineWidth = 1.5 / css;
    for (const ring of rings) {
      if (ring.alpha === 0) continue;
      ctx.globalAlpha = ring.alpha;
      ctx.strokeStyle = ring.stroke;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, 21 * ring.k, 0, 2 * Math.PI);
      ctx.stroke();
    }
    ctx.restore();
  };
  const loop = new Loop(paint);

  /** Find the items with an id, and where each is in the scene. */
  const index = (item: Item, k: readonly [number, number, number, number]): void => {
    if (item.id !== undefined) {
      items.set(item.id, item);
      item.world = place(item.box, k);
      item.alpha = 1;
      item.move = null;
      item.fills = null;
      item.hidden = false;
    }
    const at = item.at;
    const inner: readonly [number, number, number, number] = at
      ? [k[0] * at[0], k[1] * at[1], k[2] + k[0] * at[2], k[3] + k[1] * at[3]]
      : k;
    for (const child of item.children) if (child.kind === 'group' || child.id) index(child, inner);
  };

  // The text for a screen reader: one element for each named group of the tree, in its order.
  const named = new Map<string, { el: HTMLElement; node: VNode; label: string }>();
  let nodesDrawn: readonly VNode[] = [];
  const say = (list: readonly VNode[], into: HTMLElement, seen: Set<string>): void => {
    let place = into.firstElementChild;
    for (const node of list) {
      const id = attr(node, 'data-id');
      const label = attr(node, 'aria-label');
      if (id === undefined || label === undefined || id.startsWith('old:')) continue;
      seen.add(id);
      let entry = named.get(id);
      if (!entry) {
        const el = doc.createElement('div');
        el.setAttribute('role', 'group');
        if (id.startsWith('node:')) {
          el.className = 'ls-node';
          el.setAttribute('tabindex', '0');
          el.setAttribute('data-id', id);
        }
        named.set(id, (entry = { el, node: { ...node, children: [] }, label: '' }));
      }
      const { el } = entry;
      if (entry.label !== label) {
        entry.label = label;
        el.setAttribute('aria-label', label);
      }
      if (el !== place) into.insertBefore(el, place);
      else place = place.nextElementSibling;
      if (id.startsWith('node:')) {
        // The rows are in the content group, the last child of a node.
        const content = node.children.at(-1)?.children ?? [];
        if (entry.node === node) for (const c of content) seen.add(attr(c, 'data-id') ?? '');
        else say(content, el, seen);
      }
      entry.node = node;
    }
  };
  const describe = (now: VNode): void => {
    const nodes =
      now.children.find((c) => attr(c, 'class') === 'ls-layer ls-layer--nodes')?.children ?? [];
    if (nodes.length === nodesDrawn.length && nodes.every((n, i) => n === nodesDrawn[i])) return;
    nodesDrawn = nodes;
    const seen = new Set<string>();
    say(nodes, names, seen);
    for (const [id, { el }] of named)
      if (!seen.has(id)) {
        el.remove();
        named.delete(id);
      }
  };

  const show = (now: VNode): void => {
    tree = now;
    top = compiler.scene(now);
    items = new Map();
    index(top, [1, 1, 0, 0]);
    describe(now);
    touchAll();
  };
  const redraw = (): void => {
    if (last) show(sceneTree(last, scene));
    else if (tree) touchAll();
  };

  /** The driver's view of an item. */
  const target = (item: Item): Animatable => ({
    animate(keyframes, { delay, duration }) {
      const stops = stopsOf(keyframes);
      const moves = (stops[0] as Stop).to !== null;
      const apply = (time: number): void => {
        const [i, x] = find(stops, duration === 0 ? 1 : time / duration);
        const a = stops[i] as Stop;
        const b = stops[i + 1] ?? a;
        if (moves) {
          const [p, q] = [a.to, b.to];
          if (!p || !q) return;
          touch(item);
          item.move = [mix(p[0], q[0], x), mix(p[1], q[1], x), mix(p[2], q[2], x)];
          touch(item);
        } else {
          const alpha = mix(a.opacity, b.opacity, x);
          if (alpha === item.alpha) return;
          item.alpha = alpha;
          touch(item);
        }
      };
      // `fill: both`: the first keyframe shows during the delay.
      apply(0);
      return new Track(loop, { delay, duration }, apply, () => {
        if (moves) item.move = null;
        else item.alpha = 1;
      });
    },
  });

  // The camera moves the scene box. Here the box stays and the canvas draws the view.
  root.animate = (frames: Keyframe[], timing: KeyframeAnimationOptions) => {
    const duration = Number(timing.duration ?? 0);
    const start = view;
    const read = (list: Keyframe[]): Stop[] =>
      stopsOf(
        list.map((f) => ({
          ...(f as MotionKeyframe),
          // A move of the learner starts where the scene is. The box has no transform to read.
          transform:
            f['transform'] === 'none'
              ? `matrix(${[start[2], 0, 0, start[2], start[0], start[1]].join()})`
              : (f['transform'] as string),
        })),
      );
    let stops = read(frames);
    const track: Track = new Track(loop, { duration }, (time) => {
      if (camera !== track) return;
      const [i, x] = find(stops, duration === 0 ? 1 : time / duration);
      const a = (stops[i] as Stop).to;
      const b = ((stops[i + 1] ?? stops[i]) as Stop).to;
      if (!a || !b) return;
      const next: [number, number, number] = [
        mix(a[0], b[0], x),
        mix(a[1], b[1], x),
        mix(a[2], b[2], x),
      ];
      if (next.every((n, k) => n === view[k])) return;
      view = next;
      touchAll();
    });
    camera = track;
    track.effect = {
      setKeyframes: (list: Keyframe[]) => {
        stops = read(list);
      },
    };
    return track as unknown as Animation;
  };

  /** Give the canvas one px for each px of the screen. */
  const fit = (): void => {
    const width = parent.clientWidth;
    const height = parent.clientHeight;
    ratio = devicePixelRatio;
    painter.scale = root.clientWidth / SCENE_WIDTH || 1;
    const w = Math.round(width * ratio);
    const h = Math.round(height * ratio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    // A new size clears a canvas: draw before the browser shows it.
    damage = null;
    paint();
  };
  const sizes = new ResizeObserver(fit);
  sizes.observe(parent);
  sizes.observe(root);
  const restyle = (): void => {
    compiler.reset(readTheme(root));
    painter.dashColour = compiler.colour('canvas');
    if (tree) show(tree);
  };
  const themes = new MutationObserver(restyle);
  themes.observe(doc.documentElement, { attributeFilter: ['data-theme'] });
  doc.fonts.addEventListener('loadingdone', restyle);
  painter.dashColour = compiler.colour('canvas');

  return {
    canvas: {
      loop,
      get items() {
        return items;
      },
      rings,
      compiler,
      get sprite() {
        return sprite;
      },
      touch,
      touchBox,
    },
    get root() {
      return root;
    },
    get drawn() {
      return { ...scene, elements: new Map() };
    },
    render(frame) {
      last = frame;
      compiler.chevrons = frame.motion === 'reduce';
      show(sceneTree(frame, scene));
    },
    prepare: (transition) =>
      new Prepared(transition, scene, (now) => {
        compiler.scene(now);
      }),
    stage(transition, prepared): readonly MotionSpec[] {
      const work =
        prepared instanceof Prepared &&
        prepared.transition === transition &&
        prepared.options === scene
          ? prepared
          : new Prepared(transition, scene, () => undefined);
      while (work.animations === null && work.advance());
      show(work.tree as VNode);
      last = null;
      const specs: MotionSpec[] = [];
      for (const a of work.animations ?? []) {
        const item = items.get(a.id);
        if (item)
          specs.push({
            intent: a.intent,
            target: target(item),
            keyframes: a.keyframes,
            timing: a.timing,
          });
      }
      return specs;
    },
    setScale(scale) {
      if (scale === scene.scale) return;
      scene = { ...scene, scale };
      sprite = painter.sprite = 1 / scale;
      redraw();
    },
    setLabel(label) {
      if (label === scene.label) return;
      scene = { ...scene, label };
      root.setAttribute('aria-label', label);
      redraw();
    },
    destroy() {
      loop.stop();
      sizes.disconnect();
      themes.disconnect();
      doc.fonts.removeEventListener('loadingdone', restyle);
      root.remove();
    },
  };
}
