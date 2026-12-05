// The step panel (P0-26): the card, its state diff and the learning checklist, inside
// <sd-player>. It follows the player's events and reads the timeline; it stores nothing. A tick
// is announced to the page as an event (`sd-outcome`); persisting progress is the shell's job.
import type { Player } from '../player/player.ts';
import { tickedOutcomes } from './checklist.ts';
import { glyphNode } from './glyph.ts';
import { proseOf } from './missing.ts';
import { stateDiff } from './state-diff.ts';
import { renderStepCard } from './step-card.ts';
import { CARD_STYLES, DIFF_LINES_MAX, type CardContent, type Outcome } from './types.ts';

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

let counter = 0;

export function mountCardPanel(options: CardPanelOptions): CardPanel {
  const { document: doc, host, player } = options;
  const prefix = options.spritePrefix ?? 'ls-';
  let content = options.content;
  const id = `ls-card-${String((counter += 1))}`;

  const panel = doc.createElement('aside');
  panel.setAttribute('class', 'ls-card-panel');
  panel.setAttribute('aria-label', 'Step');
  panel.setAttribute('data-sheet', 'collapsed');

  const toggle = doc.createElement('button');
  toggle.setAttribute('type', 'button');
  toggle.setAttribute('class', 'ls-button ls-sheet-toggle');
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', id);
  toggle.textContent = 'Show step details';
  panel.appendChild(toggle);

  const body = doc.createElement('div');
  body.setAttribute('id', id);
  body.setAttribute('class', 'ls-card-sheet');
  panel.appendChild(body);

  const card = doc.createElement('article');
  card.setAttribute('class', 'ls-card');
  card.setAttribute('data-phase', 'a');
  body.appendChild(card);

  const diff = doc.createElement('section');
  diff.setAttribute('class', 'ls-diff');
  diff.setAttribute('aria-labelledby', `${id}-diff`);
  const diffTitle = doc.createElement('h4');
  diffTitle.setAttribute('id', `${id}-diff`);
  diffTitle.textContent = 'What changed';
  const diffList = doc.createElement('ul');
  const diffMore = doc.createElement('p');
  diffMore.setAttribute('class', 'ls-diff-more');
  diff.appendChild(diffTitle);
  diff.appendChild(diffList);
  diff.appendChild(diffMore);
  body.appendChild(diff);

  const check = doc.createElement('section');
  check.setAttribute('class', 'ls-checklist');
  check.setAttribute('aria-labelledby', `${id}-check`);
  const checkTitle = doc.createElement('h4');
  checkTitle.setAttribute('id', `${id}-check`);
  checkTitle.textContent = 'You will be able to';
  const checkList = doc.createElement('ul');
  check.appendChild(checkTitle);
  check.appendChild(checkList);
  body.appendChild(check);

  host.appendChild(panel);

  let shown = -1;
  let begun = false;
  let phase = false;
  let ticked: ReadonlySet<string> = new Set();
  const itemEls = new Map<string, Element>();

  const outcomes = (): readonly Outcome[] => content?.outcomes ?? [];

  let summary = '';
  const drawToggle = (): void => {
    toggle.textContent =
      panel.getAttribute('data-sheet') === 'open'
        ? 'Hide step details'
        : `Show step details: ${summary}`;
  };

  const drawCard = (): void => {
    const timeline = player.timeline;
    const step = timeline?.steps[shown];
    if (!timeline || !step || step.card === null) {
      card.textContent = '';
      card.setAttribute('hidden', '');
      summary = '';
      drawToggle();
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
    summary = `${CARD_STYLES[step.card].label}, ${prose.title}`;
    drawToggle();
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

  const buildChecklist = (): void => {
    checkList.textContent = '';
    itemEls.clear();
    const list = outcomes();
    if (list.length === 0) check.setAttribute('hidden', '');
    else check.removeAttribute('hidden');
    for (const o of list) {
      const li = doc.createElement('li');
      const box = doc.createElement('span');
      box.setAttribute('role', 'checkbox');
      box.setAttribute('aria-readonly', 'true');
      box.setAttribute('aria-checked', 'false');
      box.setAttribute('data-outcome', o.id);
      box.appendChild(glyphNode(doc, 'tick', prefix));
      const text = doc.createElement('span');
      text.textContent = o.text;
      box.appendChild(text);
      li.appendChild(box);
      checkList.appendChild(li);
      itemEls.set(o.id, box);
    }
    ticked = new Set();
  };

  const syncChecklist = (): void => {
    const next = tickedOutcomes(outcomes(), player.timeline, player.position, (i) =>
      player.timelineAt(i),
    );
    for (const o of outcomes()) {
      const was = ticked.has(o.id);
      const now = next.has(o.id);
      if (was === now) continue;
      const el = itemEls.get(o.id);
      el?.setAttribute('aria-checked', now ? 'true' : 'false');
      el?.setAttribute('data-state', now ? 'done' : 'todo');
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
    syncChecklist();
  };

  /** After a load or a seek: the step the scene shows, or the first step before any played. */
  const settle = (): void => {
    const p = player.position;
    show(Math.max(0, p - 1), p > 0);
  };

  const reset = (): void => {
    shown = -1;
    begun = false;
    buildChecklist();
    settle();
  };

  const onToggle = (): void => {
    const open = panel.getAttribute('data-sheet') !== 'open';
    panel.setAttribute('data-sheet', open ? 'open' : 'collapsed');
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    drawToggle();
  };
  toggle.addEventListener('click', onToggle);
  const within = (node: unknown, root: Element): boolean => {
    for (let n = node as Element | null; n; n = n.parentElement) if (n === root) return true;
    return false;
  };
  /** An open dialog (the key list, the transcript) owns Escape while the event is inside it. */
  const inOpenDialog = (node: unknown): boolean => {
    for (let n = node as (Element & { open?: boolean }) | null; n; n = n.parentElement) {
      if (n.tagName === 'DIALOG' && (n.open === true || n.getAttribute('open') !== null)) {
        return true;
      }
    }
    return false;
  };
  const isOpen = (): boolean => panel.getAttribute('data-sheet') === 'open';
  // Escape closes the open sheet from anywhere in the player, as the key list says, so a learner
  // on a transport button can clear the sheet off the page (2.4.11). Focus goes to the toggle
  // only if it was inside the sheet; anywhere else it stays where it is. It is heard on the
  // player element only; a dialog that is open keeps its own Escape (it stops the event first).
  const onEscape = (event: Event): void => {
    if ((event as KeyboardEvent).key !== 'Escape') return;
    if (!isOpen() || event.defaultPrevented || inOpenDialog(event.target)) return;
    const active = doc.activeElement;
    onToggle();
    if (within(active, body)) toggle.focus();
    event.preventDefault();
    event.stopPropagation();
  };
  host.addEventListener('keydown', onEscape);
  // Focus that leaves the panel for another control closes the open sheet, so the sheet (up to
  // 70vh) never covers the control that now has focus (2.4.11). A null relatedTarget is the
  // window losing focus, not a move inside the page: the sheet stays as it was.
  const onFocusOut = (event: Event): void => {
    const to = (event as FocusEvent).relatedTarget;
    if (!isOpen() || to === null || within(to, panel)) return;
    onToggle();
  };
  panel.addEventListener('focusout', onFocusOut);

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
  else buildChecklist();

  return {
    element: panel,
    setContent(next) {
      content = next;
      shown = -1;
      buildChecklist();
      if (player.timeline) settle();
    },
    sync: settle,
    destroy() {
      for (const u of unsubscribe) u();
      host.removeEventListener('keydown', onEscape);
      panel.removeEventListener('focusout', onFocusOut);
      panel.remove();
    },
  };
}
