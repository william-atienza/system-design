// The data a page hands to <sd-player> (P0-30 follow-up, "mount the player"): the compiled
// lesson and its traces, as `sdc build` wrote them (P0-82), with one cut: the player gets no answer
// of a decide step (LSN-15). The build reads the files and
// LessonPlayer.astro writes them, minified, into data attributes of the mount, so the page plays
// with no further request: the browser script has no fetch() and no variable load target
// (`pnpm csp:check`), and the lesson plays offline whenever the page itself is cached.
// Nothing here runs in the browser.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { stepScenarios } from '../../../player/src/scheduler/scenarios.ts';
import { compareDesigns } from '../../../player/src/compare/designs.ts';
import type { LessonJson } from '../../../player/src/generated/lesson-v1.ts';
import { decideAsk } from '../lib/decide.ts';
import { isLocale, t } from '../i18n/index.ts';
import { lessonFile, type Block, type SiteLesson } from '../lib/lessons.ts';

/**
 * The prose the player gets (P1-27 slice 2): a decide step ends at its question. The card, the live
 * text and the transcript of the player read this prose, so none of them can show the answer. After
 * the question, one link goes to the answer in the script of the page, behind its disclosure
 * (reading-list.ts opens it). No other text changes.
 */
function playerProse(lesson: LessonJson): LessonJson['prose'] {
  const asks = new Set(lesson.steps.filter((s) => s.part === 'decide').map((s) => s.id));
  return Object.fromEntries(
    Object.entries(lesson.prose).map(([lang, steps]) => [
      lang,
      Object.fromEntries(
        Object.entries(steps).map(([id, body]) => {
          const ask = asks.has(id) ? decideAsk(body) : body;
          return [id, ask === body ? body : [...ask, where(lang, id)]];
        }),
      ),
    ]),
  );
}

/** The link after the question, in the locale of the prose. Decide.astro has its target. */
function where(lang: string, step: string): Block {
  if (!isLocale(lang)) throw new Error(`no strings for the prose of ${JSON.stringify(lang)}`);
  const children = [{ kind: 'text' as const, text: t(lang, 'decide.where') }];
  return { kind: 'paragraph', children: [{ kind: 'link', href: `#answer-${step}`, children }] };
}

/** The compiled lesson and its traces, each as compact JSON text. */
export interface MountData {
  /** The lesson, with each decide step cut at its question. */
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
  const file = join(lessonsDir, lesson.id, lessonFile(lesson.cloud?.id));
  const parsed = JSON.parse(compact(readFileSync(file, 'utf8'), file)) as LessonJson;
  // Compare mode (P1-24) pairs the naive, the fixed and each alternative design, so the page also
  // carries an alternative's run that no step plays.
  const designs = compareDesigns(parsed).map((d) => d.scenario);
  const others = parts
    ? [...new Set([...stepScenarios(parsed), ...designs])].filter(
        (id): id is string => id !== null && id !== scenario,
      )
    : [];
  return {
    // The table of the clouds is HTML of the page (ADR-017 rule 12). The player does not read it.
    lesson: JSON.stringify({ ...parsed, cloud: undefined, prose: playerProse(parsed) }),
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
