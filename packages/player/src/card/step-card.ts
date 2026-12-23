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

  // STG-1 to STG-6, STG-13: the step label, only in a lesson with stages. Its accessible text is
  // visually hidden text and the styled text beside it is aria-hidden (COM-13).
  // CARD-2: one label row, the step label at its start and the type label at its end.
  const row = doc.createElement('div');
  row.setAttribute('class', 'ls-card-row');
  root.appendChild(row);
  const stage = view.prose.stage;
  if (stage !== undefined) {
    const line = doc.createElement('p');
    line.setAttribute('class', 'ls-card-step');
    const said = doc.createElement('span');
    said.setAttribute('class', 'ls-sr-only');
    said.textContent = `Step ${String(view.number)} of ${String(view.count)}${stage === null ? '' : `, stage: ${stage}`}`;
    const seen = doc.createElement('span');
    seen.setAttribute('aria-hidden', 'true');
    const n = doc.createElement('span');
    n.setAttribute('class', 'ls-card-count');
    n.textContent = `Step ${String(view.number)} / ${String(view.count)}`;
    seen.appendChild(n);
    if (stage !== null) {
      seen.appendChild(doc.createTextNode(' \u00b7 '));
      const s = doc.createElement('span');
      s.setAttribute('class', 'ls-card-stage');
      s.textContent = stage;
      seen.appendChild(s);
    }
    line.appendChild(said);
    line.appendChild(seen);
    row.appendChild(line);
  }

  const label = doc.createElement('p');
  label.setAttribute('class', 'ls-card-label');
  if (style.glyph !== null) label.appendChild(glyphNode(doc, style.glyph, spritePrefix));
  const text = doc.createElement('span');
  text.textContent = style.label;
  label.appendChild(text);
  row.appendChild(label);

  const title = doc.createElement('h3');
  title.setAttribute('class', 'ls-card-title');
  title.textContent = view.prose.title;
  root.appendChild(title);

  const body = doc.createElement('div');
  body.setAttribute('class', 'ls-card-body');
  renderBlocks(doc, body, view.prose.body, 0, view.prose.title);
  root.appendChild(body);
}
