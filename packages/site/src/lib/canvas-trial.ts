// CANVAS TRIAL, not live (task P1-32). With SDA_CANVAS_TRIAL=1, the page scripts get the renderer
// of the trial (packages/player/src/render/canvas/trial.ts). Without it there is no plugin, so the
// usual build has no part of the trial.
import { fileURLToPath } from 'node:url';

const TRIAL = fileURLToPath(new URL('../../../player/src/render/canvas/trial.ts', import.meta.url));

export function canvasTrial(): {
  name: string;
  enforce: 'pre';
  resolveId: (source: string, importer?: string) => string | undefined;
} {
  return {
    name: 'sda-canvas-trial',
    enforce: 'pre',
    resolveId: (source, importer = '') =>
      (source.endsWith('/render/svg/renderer.ts') && importer.endsWith('/player/src/element.ts')) ||
      (source === './motion.ts' && importer.endsWith('/player/src/accents/index.ts'))
        ? TRIAL
        : undefined,
  };
}
