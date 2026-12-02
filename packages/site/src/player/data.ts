// The data a page hands to <sd-player> (P0-30 follow-up, "mount the player"): the compiled
// lesson and one scenario's trace, exactly as `sdc build` wrote them (P0-82). The build reads both
// files and LessonPlayer.astro writes them, minified, into data attributes of the mount, so the
// page plays with no further request: the browser script has no fetch() and no variable load
// target (`pnpm csp:check`), and the lesson plays offline whenever the page itself is cached.
// Nothing here runs in the browser.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { SiteLesson } from '../lib/lessons.ts';

/** The compiled lesson and one trace, each as compact JSON text. */
export interface MountData {
  readonly lesson: string;
  readonly trace: string;
}

/** JSON text without the formatter's whitespace. Throws on text that is not JSON. */
function compact(text: string, file: string): string {
  try {
    return JSON.stringify(JSON.parse(text));
  } catch {
    throw new Error(`${file}: not valid JSON`);
  }
}

/**
 * The mount data of `lesson` playing `scenario`. `lessonsDir` is the `lessons/` folder of the
 * `sdc build` output; trace paths in `lesson.traces` are relative to the folder that holds it
 * (checkLesson already refused any path but `traces/<slug>/<slug>.json`). Throws when the lesson
 * has no trace for the scenario, so a wrong scenario fails the build, never the page.
 */
export function mountData(lesson: SiteLesson, scenario: string, lessonsDir: string): MountData {
  const path = lesson.traces[scenario];
  if (path === undefined) {
    throw new Error(`lesson ${lesson.id} has no trace for scenario ${JSON.stringify(scenario)}`);
  }
  const lessonFile = join(lessonsDir, lesson.id, 'lesson.json');
  const traceFile = join(dirname(lessonsDir.replace(/[\\/]+$/, '')), path);
  return {
    lesson: compact(readFileSync(lessonFile, 'utf8'), lessonFile),
    trace: compact(readFileSync(traceFile, 'utf8'), traceFile),
  };
}

/** The `lessons/` folder of this build (SDA_LESSONS_DIR, set by astro.config.mjs). */
export function lessonsDir(): string {
  const dir = process.env.SDA_LESSONS_DIR;
  if (dir === undefined || dir === '') throw new Error('SDA_LESSONS_DIR is not set');
  return dir;
}
