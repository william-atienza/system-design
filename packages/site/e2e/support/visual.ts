// The list of screenshot baselines (P0-43 slice 2, docs/visual-testing.md). It comes from the
// lesson files, so a lesson that is published gets its images with no list to update.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readLessonToml } from './lesson-toml.ts';

const LESSONS = new URL('../../../../lessons/', import.meta.url);

/** The folder of the committed images. */
export const BASELINES = fileURLToPath(new URL('../__screenshots__/', import.meta.url));

/** The reference widths of RSP-10. */
export const WIDTHS = [1280, 768, 375] as const;
export type Theme = 'sheet' | 'vault';

/** The toy lesson and the home page have both themes. Each other lesson has Sheet only. */
const TOY = 'toy-request-response';
/** The player, the card and the customer's app: all that a step changes, but the message list. */
const BENCH = '.bench';
/** Compare mode has an image of the template lesson at the two widths with a different layout. */
const COMPARE = { id: 'b1', widths: [1280, 375] } as const;

export interface Shot {
  /** The part of the file name after the page and the width. */
  readonly name: string;
  /** The number of steps that are complete in the image. */
  readonly position: number;
  /** The part of the page in the image, as a CSS selector. `page` is the full page. */
  readonly area: string;
  /** Whether the image shows compare mode. The mode stays on, so this shot comes last. */
  readonly compare?: boolean;
  /** The widths of the image, when it does not have all of them. */
  readonly widths?: readonly number[];
}
export interface VisualLesson {
  readonly id: string;
  /** The short id for the file names, for example `b1`. */
  readonly short: string;
  readonly themes: readonly Theme[];
  readonly shots: readonly Shot[];
}

interface Step {
  readonly card?: string;
  readonly scenario?: string;
  readonly part?: string;
}

/**
 * The failure step is the last step with a `failure` card, when the damage is on the screen. A
 * lesson with no such card (A1) uses its last step in the part `alternatives`.
 */
export function failureStep(steps: readonly Step[]): number {
  const card = steps.findLastIndex((s) => s.card === 'failure');
  return card >= 0 ? card : steps.findLastIndex((s) => s.part === 'alternatives');
}

/** Each lesson that the site builds: its status is not `draft`. */
export function visualLessons(): VisualLesson[] {
  const lessons = readdirSync(LESSONS, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => ({
      id: d.name,
      toml: readLessonToml(
        readFileSync(new URL(`${d.name}/lesson.toml`, LESSONS), 'utf8'),
      ) as unknown as { id: string; status: string; steps: Step[] },
    }))
    .filter(({ toml }) => toml.status !== 'draft')
    .sort((a, b) => a.id.localeCompare(b.id));
  return lessons.map(({ id, toml }) => {
    const failure = failureStep(toml.steps);
    if (failure < 0) throw new Error(`${id}: no failure step for the screenshot`);
    return {
      id,
      short: toml.id,
      themes: id === TOY ? (['sheet', 'vault'] as const) : (['sheet'] as const),
      shots: [
        // The toy lesson shows the full page one time: the head, the step list and the lesson route.
        { name: 'first', position: 1, area: id === TOY ? 'page' : BENCH },
        { name: 'failure', position: failure + 1, area: BENCH },
        { name: 'last', position: toml.steps.length, area: BENCH },
        ...(toml.id === COMPARE.id
          ? [
              {
                name: 'compare',
                position: failure + 1,
                area: BENCH,
                compare: true,
                widths: COMPARE.widths,
              },
            ]
          : []),
      ],
    };
  });
}

export const HOME_THEMES: readonly Theme[] = ['sheet', 'vault'];

/** The shots of a lesson at one width. */
export const shotsAt = (lesson: VisualLesson, width: number): readonly Shot[] =>
  lesson.shots.filter((s) => s.widths?.includes(width) ?? true);

export const homeFile = (width: number, theme: Theme): string =>
  `home-${String(width)}-${theme}.png`;
export const lessonFile = (short: string, width: number, theme: Theme, shot: string): string =>
  `${short}-${String(width)}-${theme}-${shot}.png`;

/** The file name of each baseline, sorted. The folder must hold these files and no other file. */
export function baselineFiles(): string[] {
  return WIDTHS.flatMap((width) => [
    ...HOME_THEMES.map((theme) => homeFile(width, theme)),
    ...visualLessons().flatMap((l) =>
      l.themes.flatMap((theme) =>
        shotsAt(l, width).map((s) => lessonFile(l.short, width, theme, s.name)),
      ),
    ),
  ]).sort();
}
