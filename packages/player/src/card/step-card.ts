// One step card (CARD-1 to CARD-4): the accent rule, the type label with its glyph, the title
// and the body. The label is text, so the accent is never the only signal. The card's box is
// rebuilt in place; a change crossfades by CSS (CARD-5).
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

  const label = doc.createElement('p');
  label.setAttribute('class', 'ls-card-label');
  if (style.glyph !== null) label.appendChild(glyphNode(doc, style.glyph, spritePrefix));
  const text = doc.createElement('span');
  text.textContent = style.label;
  label.appendChild(text);
  root.appendChild(label);

  const title = doc.createElement('h3');
  title.setAttribute('class', 'ls-card-title');
  title.textContent = view.prose.title;
  root.appendChild(title);

  const body = doc.createElement('div');
  body.setAttribute('class', 'ls-card-body');
  renderBlocks(doc, body, view.prose.body);
  root.appendChild(body);
}
