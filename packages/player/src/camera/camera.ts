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
import type { SvgRenderer } from '../render/svg/renderer.ts';
import { EASING, MOTION, SCENE_WIDTH } from '../scheduler/motion.ts';
import type { CameraKey } from '../transport/keymap.ts';
import { CAMERA_MANUAL_LEVELS, CROP_PADDING } from './constants.ts';
import {
  cropped,
  home,
  lookAt,
  nodesArea,
  plan,
  shows,
  zoomOf,
  type Area,
  type Frame,
  type Move,
  type StepPlan,
} from './plan.ts';

export interface CameraOptions {
  /** The box that clips the scene. It has `data-camera` while the camera is on. */
  readonly viewport: HTMLElement;
  /** The scene it may show, in scene px (CAM-4). */
  readonly world: readonly [width: number, height: number];
  readonly follow: boolean;
  /** The home hero's own rules (plan.ts, Frame). */
  readonly hero: boolean;
  /** The zoom, the Follow setting or whether the camera acts has changed. */
  readonly onChange: () => void;
}

export interface Camera {
  /** Camera zoom, 1 to 1.5 (CAM-2). */
  readonly zoom: number;
  /** False in compare mode (CAM-12). */
  readonly on: boolean;
  follow: boolean;
  /** Fit view, or one learner level in or out. True when the view changed. */
  run(key: CameraKey): boolean;
}

export function mountCamera(host: SdPlayerElement, options: CameraOptions): Camera {
  const { player } = host;
  const { viewport, onChange } = options;
  const svg = viewport.querySelector('.ls-scene') as SVGSVGElement;
  let { follow } = options;
  let frame: Frame = {
    size: [SCENE_WIDTH, 1],
    world: options.world,
    scale: 1,
    hero: options.hero,
  };
  let plans: StepPlan[] = [];
  let now = home(frame);
  /** Compare mode shows both runs whole, with no camera (CAM-12). */
  const acts = (): boolean =>
    viewport.toggleAttribute('data-camera', !host.hasAttribute('data-compare'));
  let on = acts();
  const reduced = (): boolean => player.motion === 'reduce';
  const zoom = (): number => Math.round(zoomOf(frame, now) * 100) / 100;

  const css = (view: Area): string => {
    const z = zoomOf(frame, view);
    // Whole px at rest: text stays sharp (CAM-7).
    const [x, y] = view.map(([from]) => Math.round(-from * z * frame.scale));
    return `matrix(${[z, 0, 0, z, x, y].join()})`;
  };
  /** Hold `view`, after `frames` when there are some. */
  const show = (view: Area, frames: Keyframe[] = [], duration = 0): Animation => {
    now = view;
    const animation = svg.animate([...frames, { transform: css(view) }], {
      duration,
      fill: 'forwards',
    });
    if (!duration) animation.finish();
    onChange();
    return animation;
  };
  /** A change the learner makes: a move, or a cut in reduced motion (CAM-10). */
  const move = (view: Area): true => {
    const from = { transform: getComputedStyle(svg).transform, easing: EASING.travel };
    show(view, [from], reduced() ? 0 : MOTION.settle);
    return true;
  };

  /** Where a step ends: the one on show, if no other is named. */
  const target = (index = player.shownStep): Area => plans[index]?.to ?? home(frame);
  /** CAM-6, CAM-10: whether the camera may move by itself. A window always shows its step. */
  const free = (): boolean => cropped(frame) || (follow && !reduced());
  const cut = (): void => {
    if (on) show(free() ? target() : now);
  };
  const replan = (): void => {
    plans = plan(player, frame);
    cut();
  };

  const play = (index: number, batch: AnimationBatch): void => {
    const step = plans[index];
    if (!step || !on || !free()) return;
    if (reduced()) {
      show(step.to);
      return;
    }
    // Without Follow a window goes straight to where the step ends.
    const moves: Move[] = follow
      ? [...step.moves]
      : [{ start: 0, end: MOTION.settle, view: step.to }];
    // From a view the learner set, first back to where the step before ended.
    const end = Math.min(MOTION.settle, moves[0]?.start ?? MOTION.settle);
    if (end > 0) moves.unshift({ start: 0, end, view: target(index - 1) });
    if (moves.every((m) => css(m.view) === css(now))) return;
    const last = moves.at(-1) as Move;
    const frames: Keyframe[] = [];
    let from = css(now);
    for (const m of moves) {
      const to = css(m.view);
      frames.push(
        { offset: m.start / last.end, transform: from, easing: EASING.travel },
        { offset: m.end / last.end, transform: to },
      );
      from = to;
    }
    // The end of the step, or a seek, ends the move: it does not take the view back.
    const animation = show(last.view, frames, last.end);
    animation.cancel = () => {
      animation.finish();
    };
    batch.add?.(animation);
  };

  const inner = accents.play;
  accents.play = (transition, batch, renderer) => {
    inner?.(transition, batch, renderer);
    if ((renderer as SvgRenderer).root !== svg) return;
    // It ends in the next frame, which is the card's.
    const clock = documentClock(1) as unknown as Animation;
    clock.onfinish = () => {
      play(transition.step.index, batch);
    };
    batch.add?.(clock);
  };
  player.on('load', replan);
  player.on('seek', cut);
  host.addEventListener('sd-compare', () => {
    on = acts();
    if (on) replan();
    else show(home(frame));
  });

  const sizes = new ResizeObserver(() => {
    // Read after the layout of the frame, so it forces none. The style sheets keep the scene at
    // 864 px or more (ID-7), and its own width gives the scene scale.
    const scale = svg.clientWidth / SCENE_WIDTH;
    const z = zoom();
    frame = {
      ...frame,
      scale,
      size: [viewport.clientWidth / scale, viewport.clientHeight / scale],
    };
    now = z > 1 ? lookAt(frame, z, now) : home(frame);
    replan();
  });
  sizes.observe(viewport);
  sizes.observe(svg);

  // CAM-9: the smallest pan that shows the whole node.
  viewport.addEventListener('focusin', (event) => {
    const id = (event.target as Element).getAttribute('data-id');
    const nodes = player.timeline?.spec.nodes.filter((n) => `node:${n.id}` === id) ?? [];
    const area = nodesArea(nodes, CROP_PADDING / 2);
    if (nodes[0] && on && !shows(frame, now, area)) move(lookAt(frame, zoom(), now, area));
  });

  const camera: Camera = {
    get zoom() {
      return zoom();
    },
    get on() {
      return on;
    },
    get follow() {
      return follow;
    },
    set follow(value) {
      follow = value;
      if (on && free()) move(target());
      onChange();
    },
    run(key) {
      if (!on) return false;
      if (key === 'fit') return move(cropped(frame) ? target() : home(frame));
      const z = zoom();
      const next =
        key === 'in'
          ? CAMERA_MANUAL_LEVELS.find((l) => l > z)
          : CAMERA_MANUAL_LEVELS.findLast((l) => l < z);
      if (!next) return false;
      // CAM-15: a zoom keeps the middle of what shows. That is the middle of the actors when the
      // whole scene shows, so the learner never zooms in on an empty part.
      const nodes = player.timeline?.spec.nodes ?? [];
      return move(lookAt(frame, next, z > 1 || cropped(frame) ? now : nodesArea(nodes)));
    },
  };
  host.onCameraKey = (key) => camera.run(key);
  return camera;
}
