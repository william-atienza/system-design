// The scene camera (P1-147; CAM-1 to CAM-15): one transform on the scene's `<svg>` box inside its
// viewport, played by the Web Animations API. It is view state only: nothing of it goes to the
// trace, the URL or the lesson. plan.ts says where to look; this file moves the scene there.
//
// - A step's moves are one animation, from the card's frame on, never the commit frame. It joins the
//   step's batch, so it pauses, changes speed and ends with the step.
// - A view at rest is held by the ended animation (`fill`): no timer, no frame, no style is set.
// - No layout is read in a step. A ResizeObserver gives the two sizes.
import type { AnimationBatch } from '../anim/driver.ts';
import { accents } from '../anim/accents.ts';
import { documentClock } from '../anim/waapi-driver.ts';
import type { SdPlayerElement } from '../element.ts';
import type { Player } from '../player/player.ts';
import type { SvgRenderer } from '../render/svg/renderer.ts';
import { EASING, MOTION, SCENE_WIDTH } from '../scheduler/motion.ts';
import type { CameraKey, PanKey } from '../transport/keymap.ts';
import {
  CAMERA_MANUAL_LEVELS,
  CAMERA_PAN_KEYS,
  COMPARE_WAIT,
  CROP_PADDING,
  DRAG_SLOP,
} from './constants.ts';
import {
  axes,
  cropped,
  home,
  lookAt,
  nodesArea,
  pan,
  planner,
  shows,
  zoomOf,
  type Area,
  type Frame,
  type Move,
  type Span,
} from './plan.ts';

export interface CameraOptions {
  /** The box that clips the scene. It has `data-camera`. */
  readonly viewport: HTMLElement;
  /** The scene it may show, in scene px (CAM-4). */
  readonly world: readonly [width: number, height: number];
  /** The Follow setting that the page stored. */
  readonly follow: () => boolean;
  /** The home hero's own rules (plan.ts, Frame). */
  readonly hero: boolean;
  /** The zoom, the Follow setting or whether the camera acts has changed. */
  readonly onChange: () => void;
}

export interface Camera {
  /** Camera zoom, 1 to 1.5 (CAM-2). */
  readonly zoom: () => number;
  readonly follow: () => boolean;
  /** Turn Follow on or off. It gives the new setting. */
  readonly toggle: () => boolean;
  /** Whether a pan key would change the view. */
  readonly pans: (key: PanKey) => boolean;
  /** Fit view, one learner level in or out, or a pan. True when the view changed. */
  readonly run: (key: CameraKey) => boolean;
  /** The motion setting has changed: the steps have other times (CAM-10). */
  readonly replan: () => void;
}

export function mountCamera(host: SdPlayerElement, options: CameraOptions): Camera {
  const { player } = host;
  const { viewport, onChange } = options;
  const svg = viewport.querySelector('.ls-scene') as SVGSVGElement;
  let follow = options.follow();
  let frame: Frame = {
    size: [SCENE_WIDTH, 1],
    world: options.world,
    scale: 1,
    hero: options.hero,
  };
  let plans = planner(player, frame);
  let now = home(frame);
  viewport.setAttribute('data-camera', '');
  /** CAM-12: compare mode has a second scene and a second run. The two have one view. */
  const scenes = (): SVGSVGElement[] => [...host.querySelectorAll<SVGSVGElement>('.ls-scene')];
  const side = (): Player | null | undefined => host.compare?.side;
  /** A scene that shows. */
  const seen = (): SVGSVGElement => scenes().find((scene) => scene.clientWidth) ?? svg;
  const reduced = (): boolean => player.motion === 'reduce';
  const zoom = (): number => Math.round(zoomOf(frame, now) * 100) / 100;

  const css = (view: Area): string => {
    const z = zoomOf(frame, view);
    // Whole px at rest: text stays sharp (CAM-7).
    const [x, y] = view.map(([from]) => Math.round(-from * z * frame.scale));
    return `matrix(${[z, 0, 0, z, x, y].join()})`;
  };
  /** The node with the focus and its chip, in scene px: of the keyboard only, or of a tap too. */
  const focus = (by = '-visible'): Area | undefined => {
    const at = host.querySelector(`.ls-node:focus${by}`);
    const run = at?.closest('.ls-scene') === svg ? player : side();
    const node = run?.timeline?.spec.nodes.find(
      (n) => `node:${n.id}` === at?.getAttribute('data-id'),
    );
    return node ? nodesArea([node], CROP_PADDING) : undefined;
  };
  /**
   * A11Y-26: `view`, moved by the least that keeps the node with the focus whole (CAM-9). A view
   * that the camera chooses becomes the whole scene where that has room, from 864 px on.
   */
  const keep = (view: Area, chosen = false): Area => {
    const area = focus();
    if (!area || shows(frame, view, area)) return view;
    return chosen && !cropped(frame) ? home(frame) : lookAt(frame, zoomOf(frame, view), view, area);
  };
  const aim = (view: Area): Area => keep(view, true);
  /** A drag in the viewport `box`: where the pointer was at `from`, the view it started on. No view yet: a press. */
  let drag: {
    readonly x: number;
    readonly y: number;
    readonly box: Element;
    readonly from?: Area;
  } | null = null;
  /** The wait before the move of the step, then that move. It can have ended. */
  let moving: Animation | undefined;
  /** A new height that waits for the end of `moving`. */
  let late = false;
  /** Aim the moves of the step again, while it lasts. */
  let aimAgain: (() => void) | null = null;
  /** Hold `view`, after `frames` when there are some: one animation for each scene. */
  const show = (view: Area, frames: Keyframe[] = [], duration = 0): Animation[] => {
    now = keep(view);
    aimAgain = null;
    // The style sheet shows by it that a pointer can drag the scene, which the hero does not have.
    const pans = !frame.hero && (cropped(frame) || zoom() > 1);
    const animations = scenes().map((scene) => {
      const animation = scene.animate([...frames, { transform: css(now) }], {
        duration,
        fill: 'forwards',
      });
      if (!duration) animation.finish();
      scene.parentElement?.toggleAttribute('data-pan', pans);
      return animation;
    });
    onChange();
    return animations;
  };
  /** A change the learner makes: a move, or a cut in reduced motion (CAM-10). */
  const move = (view: Area): true => {
    const from = { transform: getComputedStyle(seen()).transform, easing: EASING.travel };
    show(view, [from], reduced() ? 0 : MOTION.settle);
    return true;
  };

  /**
   * CAM-15: show `view`, that the learner went to by a pan. It turns Follow off, but not in reduced
   * motion, where Follow does nothing. Below 864 px the next step shows its own window (CAM-6).
   */
  const panTo = (view: Area, to: (view: Area) => unknown): boolean => {
    if (css(keep(view)) === css(now)) return false;
    follow &&= reduced();
    to(view);
    return true;
  };
  /** A quarter of the window, the way of the key. */
  const quarter = (key: PanKey): Area => {
    const n = CAMERA_PAN_KEYS.indexOf(key);
    const way = n < 2 ? -0.25 : 0.25;
    return pan(
      frame,
      now,
      axes((k) => (n % 2 === k ? way * (now[k][1] - now[k][0]) : 0)),
    );
  };

  /** Where a step ends: the one on show, if no other is named. */
  const target = (index = player.shownStep): Area => aim(plans(index).to);
  /** CAM-6, CAM-10: whether the camera may move by itself. A window always shows its step. */
  const free = (): boolean => cropped(frame) || (follow && !reduced());
  const cut = (): void => {
    show(free() ? target() : now);
  };
  const replan = (): void => {
    // Below 768 px compare mode shows one scene: the camera goes with the run of that scene.
    const [a, b] = scenes().map((scene) => scene.clientWidth);
    plans = a ? planner(player, frame, b ? side() : null) : planner(side() as Player, frame);
    cut();
  };

  const play = (index: number, batch: AnimationBatch): void => {
    if (!free()) return;
    const step = plans(index);
    // Without Follow a window goes straight to where the step ends.
    const moves: Move[] = follow
      ? [...step.moves]
      : [{ start: 0, end: MOTION.settle, view: step.to }];
    // From a view the learner set, first back to where the step before ended.
    const end = Math.min(MOTION.settle, moves[0]?.start ?? MOTION.settle);
    if (end > 0) moves.unshift({ start: 0, end, view: target(index - 1) });
    const last = moves.at(-1) as Move;
    const start = now;
    const at = (ms: number, view: Area): Keyframe => ({
      offset: ms / last.end,
      transform: css(view),
      easing: EASING.travel,
    });
    const frames = (): Keyframe[] => {
      let view = aim(start);
      return [
        at(0, view),
        ...moves.flatMap((m) => [at(m.start, view), at(m.end, (view = aim(m.view)))]),
      ];
    };
    if (frames().every((k) => k['transform'] === css(now))) return;
    // The end of the step, or a seek, ends the move: it does not take the view back.
    const animations = show(aim(last.view), frames(), last.end);
    for (const animation of animations) {
      animation.cancel = () => {
        animation.finish();
      };
      animation.onfinish = settle;
      moving = animation;
      batch.add?.(animation);
    }
    aimAgain = () => {
      if (animations[0]?.playState === 'finished') return;
      for (const animation of animations)
        (animation.effect as KeyframeEffect).setKeyframes(frames());
      now = aim(last.view);
      onChange();
    };
  };

  const inner = accents.play;
  accents.play = (transition, batch, renderer) => {
    inner?.(transition, batch, renderer);
    if ((renderer as SvgRenderer).root !== svg) return;
    // It ends in the next frame, which is the card's. In compare mode the card's frame is full.
    const clock = documentClock(side() ? COMPARE_WAIT : 1) as unknown as Animation;
    moving = clock;
    clock.oncancel = settle;
    clock.onfinish = () => {
      // The scene stays under the finger.
      if (!drag?.from)
        if (reduced()) cut();
        else play(transition.step.index, batch);
      settle();
    };
    batch.add?.(clock);
  };
  player.on('load', replan);
  player.on('seek', cut);
  host.addEventListener('sd-compare', () => {
    drag = null;
    // CAM-12: a pair of designs starts on the whole scene, where a side has room for it. Follow
    // comes back with the lesson.
    follow = !side() && options.follow();
    now = home(frame);
    for (const scene of scenes()) sizes.observe(scene.parentElement as Element);
    replan();
  });

  const measure = (): void => {
    // Read after the layout of the frame, so it forces none. The style sheets keep the scene at
    // 864 px or more (ID-7), and its own width gives the scene scale.
    const box = seen();
    const view = box === svg ? viewport : (box.parentElement as Element);
    const scale = box.clientWidth / SCENE_WIDTH;
    // In compare mode a step can give a bar one more line, which makes the scenes lower. The move of
    // the step goes on to its end, and the frame that draws the bar has no work for the camera.
    late = scale === frame.scale && !!side() && moving?.playState === 'running';
    if (late || !scale) return;
    const z = zoom();
    frame = {
      ...frame,
      scale,
      size: [view.clientWidth / scale, view.clientHeight / scale],
    };
    now = z > 1 ? lookAt(frame, z, now) : home(frame);
    replan();
  };
  const settle = (): void => {
    if (late) measure();
  };
  const sizes = new ResizeObserver(measure);
  sizes.observe(viewport);
  sizes.observe(svg);

  // CAM-9: the smallest pan that shows the whole node. In a step, all its moves keep the node.
  host.addEventListener('focusin', () => {
    const area = focus('');
    aimAgain?.();
    if (area && !shows(frame, now, area)) move(lookAt(frame, zoom(), now, area));
  });

  // CAM-15: a drag. A touch that starts up or down is the page's scroll: `touch-action` gives it to
  // the browser, and this gives it up too.
  host.addEventListener('pointerdown', (e) => {
    const box = (e.target as Element).closest('[data-pan]');
    if (e.isPrimary) drag = !e.button && box ? { x: e.clientX, y: e.clientY, box } : null;
  });
  host.addEventListener('pointermove', (e) => {
    // The button can go up outside the viewport.
    if (!e.buttons) drag = null;
    if (!drag || !e.isPrimary) return;
    const x = drag.x - e.clientX;
    const y = drag.y - e.clientY;
    const { from, box } = drag;
    if (from) {
      const px = frame.scale * zoomOf(frame, from);
      panTo(pan(frame, from, [x / px, y / px]), show);
    } else if (Math.hypot(x, y) >= DRAG_SLOP) {
      if (e.pointerType !== 'mouse' && Math.abs(y) > Math.abs(x)) {
        drag = null;
        return;
      }
      box.setPointerCapture(e.pointerId);
      // From what shows now: a move can be on its way.
      const m = new DOMMatrix(getComputedStyle(box.firstElementChild as Element).transform);
      const area: Area = axes((k): Span => {
        const start = -(k ? m.f : m.e) / m.a / frame.scale;
        return [start, start + frame.size[k] / m.a];
      });
      drag = { x: e.clientX, y: e.clientY, box, from: lookAt(frame, zoomOf(frame, now), area) };
    }
  });
  for (const type of ['pointerup', 'pointercancel'])
    host.addEventListener(type, () => {
      drag = null;
    });

  const run = (key: CameraKey): boolean => {
    if (key === 'fit') return move(cropped(frame) ? target() : home(frame));
    if (key !== 'in' && key !== 'out') return panTo(quarter(key), move);
    const z = zoom();
    const next =
      key === 'in'
        ? CAMERA_MANUAL_LEVELS.find((l) => l > z)
        : CAMERA_MANUAL_LEVELS.findLast((l) => l < z);
    if (!next) return false;
    // CAM-15: a zoom keeps the middle of what shows. That is the middle of the actors when the
    // whole scene shows, so the learner never zooms in on an empty part.
    return move(
      lookAt(
        frame,
        next,
        z > 1 || cropped(frame) ? now : nodesArea(player.timeline?.spec.nodes ?? []),
      ),
    );
  };
  host.onCameraKey = run;
  return {
    replan,
    zoom,
    pans: (key) => css(keep(quarter(key))) !== css(now),
    run,
    follow: () => follow,
    toggle: () => {
      follow = !follow;
      if (free()) move(target());
      onChange();
      return follow;
    },
  };
}
