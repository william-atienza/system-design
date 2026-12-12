// The data a page hands to <sd-player> (P0-30 follow-up, "mount the player"): the compiled
// lesson and its traces, exactly as `sdc build` wrote them (P0-82). The build reads the files and
// LessonPlayer.astro writes them, minified, into data attributes of the mount, so the page plays
// with no further request: the browser script has no fetch() and no variable load target
// (`pnpm csp:check`), and the lesson plays offline whenever the page itself is cached.
// Nothing here runs in the browser.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { stepScenarios } from '../../../player/src/scheduler/scenarios.ts';
import { compareDesigns } from '../../../player/src/compare/designs.ts';
import type { Lesson } from '../../../player/src/generated/lesson-v1.ts';
import type { SiteLesson } from '../lib/lessons.ts';

/** The compiled lesson and its traces, each as compact JSON text. */
export interface MountData {
  readonly lesson: string;
  /** The default trace: the one `scenario` names. */
  readonly trace: string;
  /**
   * With `parts`: a JSON array of the other traces the lesson's parts play (#146), or undefined
   * when every step plays the default trace.
   */
  readonly scenarios: string | undefined;
  /** With `parts`: the lesson has two designs or more, so the page offers compare mode (P1-24). */
  readonly compare: boolean;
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
 * (checkLesson already refused any path but `traces/<slug>/<slug>.json`). With `parts`, it adds
 * the trace of every scenario a step plays (stepScenarios), so each part runs on its own design.
 * Throws when the lesson has no trace for a scenario, so a wrong scenario fails the build, never
 * the page.
 */
export function mountData(
  lesson: SiteLesson,
  scenario: string,
  lessonsDir: string,
  parts = false,
): MountData {
  const root = dirname(lessonsDir.replace(/[\\/]+$/, ''));
  const traceText = (id: string): string => {
    const path = lesson.traces[id];
    if (path === undefined) {
      throw new Error(`lesson ${lesson.id} has no trace for scenario ${JSON.stringify(id)}`);
    }
    const file = join(root, path);
    return compact(readFileSync(file, 'utf8'), file);
  };
  const lessonFile = join(lessonsDir, lesson.id, 'lesson.json');
  const lessonText = compact(readFileSync(lessonFile, 'utf8'), lessonFile);
  const parsed = JSON.parse(lessonText) as Lesson;
  // Compare mode (P1-24) pairs the naive, the fixed and each alternative design, so the page also
  // carries an alternative's run that no step plays.
  const designs = compareDesigns(parsed).map((d) => d.scenario);
  const others = parts
    ? [...new Set([...stepScenarios(parsed), ...designs])].filter(
        (id): id is string => id !== null && id !== scenario,
      )
    : [];
  return {
    lesson: lessonText,
    trace: traceText(scenario),
    scenarios: others.length === 0 ? undefined : `[${others.map(traceText).join(',')}]`,
    compare: parts && designs.length >= 2,
  };
}

/** The `lessons/` folder of this build (SDA_LESSONS_DIR, set by astro.config.mjs). */
export function lessonsDir(): string {
  const dir = process.env.SDA_LESSONS_DIR;
  if (dir === undefined || dir === '') throw new Error('SDA_LESSONS_DIR is not set');
  return dir;
}
