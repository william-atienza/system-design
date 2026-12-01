// The markup of one still frame, for Node (P0-21). DOM-free: it is part of `@sda/player/core`.
import type { Frame } from '../renderer.ts';
import { sceneTree, type SceneOptions } from './scene.ts';
import { serialize } from './serialize.ts';

/** The markup of one still frame. Equal to what the DOM renderer draws (test/render/dom.test.ts). */
export function renderFrameSvg(frame: Frame, options: SceneOptions = {}): string {
  return serialize(sceneTree(frame, options));
}
