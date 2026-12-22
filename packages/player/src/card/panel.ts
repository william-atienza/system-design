// The step panel (P0-26): the card and its state diff, inside <sd-player>. It follows the player's
// events and reads the timeline; it stores nothing. The learning checklist is at the end of the
// script (CARD-7, LSN-10), which is the page's: a tick reaches it as an event (`sd-outcome`).
import type { Player } from '../player/player.ts';
import { tickedOutcomes } from './checklist.ts';
import { glyphNode } from './glyph.ts';
import { proseOf } from './missing.ts';
import { stateDiff } from './state-diff.ts';
import { renderStepCard } from './step-card.ts';
import { DIFF_LINES_MAX, type CardContent, type Outcome } from './types.ts';

export interface OutcomeDetail {
  readonly id: string;
  readonly step: string;
  readonly done: boolean;
}

export interface CardPanelOptions {
  readonly document: Document;
  readonly host: HTMLElement;
  readonly player: Player;
  readonly content?: CardContent;
  /** The id prefix of the scene's sprite (the renderer's default is `ls-`). */
  readonly spritePrefix?: string;
  /** The "+n more" link of the state diff opens the transcript (P0-28). */
  readonly onTranscript?: () => void;
  readonly onOutcome?: (detail: OutcomeDetail) => void;
}

export interface CardPanel {
  readonly element: HTMLElement;
  setContent(content: CardContent | undefined): void;
  sync(): void;
  destroy(): void;
}

export function mountCardPanel(options: CardPanelOptions): CardPanel {
  const { document: doc, host, player } = options;
  const prefix = options.spritePrefix ?? 'ls-';
  let content = options.content;

  const panel = doc.createElement('aside');
  panel.setAttribute('class', 'ls-card-panel');
  panel.setAttribute('aria-label', 'Step');

  const card = doc.createElement('article');
  card.setAttribute('class', 'ls-card');
  card.setAttribute('data-phase', 'a');
  panel.appendChild(card);

  // CARD-6: what the step changed, closed until the learner opens it, so the card stays short.
  const diff = doc.createElement('details');
  diff.setAttribute('class', 'ls-diff');
  const diffTitle = doc.createElement('summary');
  diffTitle.textContent = 'What changed';
  const diffList = doc.createElement('ul');
  const diffMore = doc.createElement('p');
  diffMore.setAttribute('class', 'ls-diff-more');
  diff.appendChild(diffTitle);
  diff.appendChild(diffList);
  diff.appendChild(diffMore);
  panel.appendChild(diff);
  host.appendChild(panel);

  let shown = -1;
  let begun = false;
  let phase = false;
  let ticked: ReadonlySet<string> = new Set();

  const outcomes = (): readonly Outcome[] => content?.outcomes ?? [];

  const drawCard = (): void => {
    const timeline = player.timeline;
    const step = timeline?.steps[shown];
    if (!timeline || !step || step.card === null) {
      card.textContent = '';
      card.setAttribute('hidden', '');
      return;
    }
    card.removeAttribute('hidden');
    const prose = proseOf(timeline, step, content) ?? {
      title: `Step ${String(shown + 1)}`,
      body: [],
    };
    renderStepCard(
      doc,
      card,
      { type: step.card, prose, number: shown + 1, count: timeline.steps.length },
      prefix,
    );
    phase = !phase;
    card.setAttribute('data-phase', phase ? 'b' : 'a');
  };

  const drawDiff = (): void => {
    diffList.textContent = '';
    diffMore.textContent = '';
    const timeline = player.timeline;
    const lines = timeline && begun ? stateDiff(timeline, shown) : [];
    for (const l of lines.slice(0, DIFF_LINES_MAX)) {
      const li = doc.createElement('li');
      li.setAttribute('data-kind', l.kind);
      li.appendChild(glyphNode(doc, l.glyph, prefix));
      const text = doc.createElement('span');
      text.textContent = l.text;
      li.appendChild(text);
      diffList.appendChild(li);
    }
    if (lines.length === 0) {
      const li = doc.createElement('li');
      li.setAttribute('class', 'ls-diff-empty');
      li.textContent = begun ? 'Nothing changed in this step.' : 'Nothing has changed yet.';
      diffList.appendChild(li);
    }
    const rest = lines.length - DIFF_LINES_MAX;
    if (rest > 0) {
      const text = `${String(rest)} more ${rest === 1 ? 'change' : 'changes'}`;
      if (options.onTranscript) {
        const link = doc.createElement('button');
        link.setAttribute('type', 'button');
        link.setAttribute('class', 'ls-link');
        link.textContent = `${text} in the transcript`;
        link.addEventListener('click', () => {
          options.onTranscript?.();
        });
        diffMore.appendChild(link);
      } else {
        diffMore.textContent = `${text} not shown`;
      }
    }
  };

  const syncOutcomes = (): void => {
    const next = tickedOutcomes(outcomes(), player.timeline, player.position, (i) =>
      player.timelineAt(i),
    );
    for (const o of outcomes()) {
      const was = ticked.has(o.id);
      const now = next.has(o.id);
      if (was === now) continue;
      options.onOutcome?.({ id: o.id, step: o.step, done: now });
    }
    ticked = next;
  };

  const show = (index: number, started: boolean): void => {
    const changed = index !== shown || started !== begun;
    const cardChanged = index !== shown;
    shown = index;
    begun = started;
    if (cardChanged) drawCard();
    if (changed) drawDiff();
    syncOutcomes();
  };

  /** After a load or a seek: the step the scene shows, or the first step before any played. */
  const settle = (): void => {
    const p = player.position;
    show(Math.max(0, p - 1), p > 0);
  };

  const reset = (): void => {
    shown = -1;
    begun = false;
    settle();
  };

  const unsubscribe = [
    player.on('load', reset),
    player.on('seek', settle),
    player.on('step-start', ({ index }) => {
      show(index, true);
    }),
    player.on('step-complete', ({ index }) => {
      show(index, true);
    }),
  ];
  if (player.timeline) reset();

  return {
    element: panel,
    setContent(next) {
      content = next;
      shown = -1;
      if (player.timeline) settle();
    },
    sync: settle,
    destroy() {
      for (const u of unsubscribe) u();
      panel.remove();
    },
  };
}
