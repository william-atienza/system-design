// CANVAS TRIAL, not live (task P1-32, issue #250). The build with SDA_CANVAS_TRIAL=1 puts this file
// in place of render/svg/renderer.ts in the element, and in place of accents/motion.ts in the
// accents (packages/site/src/lib/canvas-trial.ts). `?renderer=canvas` in the address of a page
// draws its scene on a canvas. `?renderer=empty` draws no scene: it is the control of the
// measurement. With another address the SVG renderer draws, as in the usual build.
import '../../styles/canvas-trial.css';
import type { Accents } from '../../anim/accents.ts';
import { play as playSvg } from '../../accents/motion.ts';
import {
  createSvgRenderer as createSvg,
  sceneScale,
  type SvgRenderer,
  type SvgRendererOptions,
} from '../svg/renderer.ts';
import { playCanvas } from './accents.ts';
import { createCanvasRenderer } from './renderer.ts';

export { sceneScale };
export type { SvgRenderer };

const chosen = (): string | null => new URLSearchParams(location.search).get('renderer');

/** A scene with a box and nothing in it. */
function createEmpty(options: SvgRendererOptions): SvgRenderer {
  const root = document.createElement('div');
  root.className = 'ls-scene ls-scene--canvas';
  (options.host as unknown as HTMLElement).prepend(root);
  const none = (): void => undefined;
  return {
    root,
    drawn: { elements: new Map() },
    render: none,
    stage: () => [],
    setScale: none,
    setLabel: none,
    destroy: () => {
      root.remove();
    },
  };
}

export function createSvgRenderer(options: SvgRendererOptions): SvgRenderer {
  const name = chosen();
  if (name === 'canvas') return createCanvasRenderer(options);
  if (name === 'empty') return createEmpty(options);
  return createSvg(options);
}

export const play: NonNullable<Accents['play']> = (transition, batch, renderer) => {
  const name = chosen();
  if (name === 'canvas') playCanvas(transition, batch, renderer);
  else if (name !== 'empty') playSvg(transition, batch, renderer);
};
