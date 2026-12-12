// The shell-side adapter from a compiled lesson to the card content (P0-82, ruling on #103,
// conditions 3 and 11). `sdc build` writes `lesson.json` with the step bodies under
// `prose.<lang>.<step id>` (typed blocks), and for a lesson of schema 1.1 the card titles under
// `titles.<lang>.<step id>` and the checklist texts under `outcome_texts.<lang>.<outcome id>`,
// both plain strings. Nothing here parses Markdown, and the card sets every string with
// `textContent`.
import type { LessonJson } from '../generated/lesson-v1.ts';
import type { CardContent, Outcome, StepProse } from './types.ts';

/** The language of the compiled text the card shows when the caller names none. */
export const DEFAULT_CARD_LANGUAGE = 'en';

/** A stage's label: the site's text for its slug, else the slug as words. */
const label = (slug: string, texts: Readonly<Record<string, string>>): string =>
  texts[slug] ?? slug.replaceAll('-', ' ');

/**
 * The card content of a compiled lesson in `lang`. A step with no title shows "Step n", as the
 * panel does with no content; an outcome with no text in `lang` is left out, and with no
 * outcomes the checklist stays hidden. A 1.0 lesson gives bodies and "Step n" titles only.
 */
export function cardContent(
  lesson: LessonJson,
  lang = DEFAULT_CARD_LANGUAGE,
  stages: Readonly<Record<string, string>> = {},
): CardContent {
  const staged = lesson.steps.some((s) => s.stage !== undefined);
  const prose = lesson.prose[lang] ?? {};
  const titles = lesson.titles?.[lang] ?? {};
  const texts = lesson.outcome_texts?.[lang] ?? {};
  const steps: Record<string, StepProse> = {};
  lesson.steps.forEach((step, index) => {
    steps[step.id] = {
      title: titles[step.id] ?? `Step ${String(index + 1)}`,
      body: prose[step.id] ?? [],
      ...(staged && { stage: step.stage === undefined ? null : label(step.stage, stages) }),
    };
  });
  const outcomes: Outcome[] = [];
  for (const o of lesson.outcomes ?? []) {
    const text = texts[o.id];
    if (text !== undefined) outcomes.push({ id: o.id, text, step: o.step });
  }
  return { steps, outcomes };
}
