// The printed decision card (P1-254, LSN-16): which steps of a lesson go on its one page. The card is
// the lesson page itself on paper: styles/print.css hides each step that is not on this list. The
// list comes from the parts of the lesson, so a new lesson needs no line here.
import type { SiteLesson } from './lessons.ts';
import { splitList, tradeOff } from './parts.ts';

/**
 * The ids of the steps on the card: the problem (part "stakes"), the design, the trade-off table, the
 * cases a design is not for and the decide questions. The design is the part "fix". A lesson with no
 * fix, such as A1, has its design in the part "naive". `indicative` is the label of the table note.
 */
export function printedSteps(
  lesson: Pick<SiteLesson, 'steps' | 'prose'>,
  indicative: string,
): ReadonlySet<string> {
  const design = lesson.steps.some((s) => s.part === 'fix') ? 'fix' : 'naive';
  const ids = lesson.steps
    .filter(({ id, part }) => {
      const body = lesson.prose.steps[id]?.body ?? [];
      if (part === 'trade-offs') return tradeOff(body, indicative) !== undefined;
      if (part === 'when-not') return splitList(body) !== undefined;
      return part === 'stakes' || part === design || part === 'decide';
    })
    .map((s) => s.id);
  return new Set(ids);
}
