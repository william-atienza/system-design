// One step card (CARD-1 to CARD-4): the accent rule, the type label with its glyph, the title
// and the body. The label is text, so the accent is never the only signal. The card's box is
// rebuilt in place; a change crossfades by CSS (CARD-5).
import { make } from '../icon.ts';
import { glyphNode } from './glyph.ts';
import { renderBlocks } from './prose.ts';
import { CARD_STYLES, type CardType, type StepProse } from './types.ts';

export interface CardView {
  readonly type: CardType;
  readonly prose: StepProse;
  /** The step's position, 1-based, and the step count, for the accessible heading. */
  readonly number: number;
  readonly count: number;
}

/** Fill `root` (an <article>) with the card. */
export function renderStepCard(
  doc: Document,
  root: Element,
  view: CardView,
  spritePrefix: string,
): void {
  const style = CARD_STYLES[view.type];
  root.textContent = '';
  root.setAttribute('data-card', view.type);
  root.setAttribute('data-rule', style.rule);

  // STG-1 to STG-6, STG-13: the step label, only in a lesson with stages. Its accessible text is
  // visually hidden text and the styled text beside it is aria-hidden (COM-13).
  // CARD-2: one label row, the step label at its start and the type label at its end.
  const stage = view.prose.stage;
  const text = (style.glyph === null ? [] : [glyphNode(doc, style.glyph, spritePrefix)]).concat(
    make(doc, 'span', {}, style.label),
  );
  const body = make(doc, 'div', 'ls-card-body');
  renderBlocks(doc, body, view.prose.body, 0, view.prose.title);
  for (const part of [
    make(doc, 'div', 'ls-card-row', [
      stage === undefined
        ? null
        : make(doc, 'p', 'ls-card-step', [
            make(
              doc,
              'span',
              'ls-sr-only',
              `Step ${String(view.number)} of ${String(view.count)}${stage === null ? '' : `, stage: ${stage}`}`,
            ),
            make(doc, 'span', { 'aria-hidden': 'true' }, [
              make(
                doc,
                'span',
                'ls-card-count',
                `Step ${String(view.number)} / ${String(view.count)}`,
              ),
              ...(stage === null
                ? []
                : [doc.createTextNode(' \u00b7 '), make(doc, 'span', 'ls-card-stage', stage)]),
            ]),
          ]),
      make(doc, 'p', 'ls-card-label', text),
    ]),
    make(doc, 'h3', 'ls-card-title', view.prose.title),
    body,
  ])
    root.appendChild(part);
}
