// The transcript (A11Y-7 to A11Y-10): the whole run as an ordered list of steps. Each step has its
// card text and a table of its events: number, simulated time, actor, event, detail and invariant
// status. It is built from the same timeline and trace as the scene, so it holds every event,
// state change, amount and violation the animation shows, with full values (K-24). It opens with
// `T` or its button, marks the current step, and returns focus to its opener on close.
import { renderBlocks } from '../card/prose.ts';
import { CARD_STYLES, type CardContent } from '../card/types.ts';
import type { Player } from '../player/player.ts';
import { formatMs } from '../timeline/layout.ts';
import { designName } from '../scheduler/scenarios.ts';
import type { Timeline } from '../scheduler/timeline.ts';
import { sentenceFor } from './sentences.ts';

export interface Transcript {
  readonly element: HTMLElement;
  readonly isOpen: boolean;
  open(opener: HTMLElement | null): void;
  close(): void;
  toggle(opener: HTMLElement | null): void;
  destroy(): void;
}

export interface TranscriptOptions {
  readonly document: Document;
  readonly host: HTMLElement;
  readonly player: Player;
  readonly content: () => CardContent | undefined;
  /** The step the scene shows, to mark it. */
  readonly shown: () => number;
  /**
   * A row's "Show in scene" action: seek there and focus the related node (TL-11). `index` is the
   * row's step: its events are those of the step's own scenario (#146).
   */
  readonly onSelect?: (seq: number, index: number) => void;
  /** The id prefix of the player (the renderer's default is `ls-`). */
  readonly prefix?: string;
  /**
   * Where focus goes on close when the control that opened the transcript is no longer in the
   * player (2.4.3): the Transcript button, else the scene.
   */
  readonly fallback?: () => HTMLElement | null;
}

/** Ids stay unique when two players share a page. */
let counter = 0;

interface DialogLike extends HTMLElement {
  showModal?: () => void;
  close?: () => void;
}

/** `FAILURE` as `Failure`, `TRADE-OFF` as `Trade-off`. */
function cardWord(label: string): string {
  return `${label.charAt(0)}${label.slice(1).toLowerCase()}`;
}

export function createTranscript(options: TranscriptOptions): Transcript {
  const { document: doc, host, player } = options;
  counter += 1;
  const titleId = `${options.prefix ?? 'ls-'}transcript-title-${String(counter)}`;
  const dialog: DialogLike = doc.createElement('dialog');
  dialog.setAttribute('class', 'ls-transcript');
  dialog.setAttribute('aria-labelledby', titleId);
  host.appendChild(dialog);

  let opener: HTMLElement | null = null;
  let open = false;

  const build = (): void => {
    dialog.textContent = '';
    const timeline = player.timeline;
    const head = doc.createElement('div');
    head.setAttribute('class', 'ls-transcript-head');
    const title = doc.createElement('h2');
    title.setAttribute('id', titleId);
    title.textContent = 'Transcript';
    head.appendChild(title);
    const closeButton = doc.createElement('button');
    closeButton.setAttribute('type', 'button');
    closeButton.setAttribute('class', 'ls-button');
    closeButton.setAttribute('data-control', 'close-transcript');
    closeButton.textContent = 'Close';
    closeButton.addEventListener('click', close);
    head.appendChild(closeButton);
    dialog.appendChild(head);
    if (!timeline) {
      const none = doc.createElement('p');
      none.textContent = 'No run is loaded.';
      dialog.appendChild(none);
      return;
    }
    // Each step lists the events of its own scenario's timeline (#146). Step markers only open
    // steps and have no row: say so, and count what is listed.
    const stepTimeline = (i: number): Timeline => player.timelineAt(i) ?? timeline;
    let listed = 0;
    let markers = 0;
    for (const step of timeline.steps) {
      const events = stepTimeline(step.index).checked.trace.events;
      for (let seq = step.first; seq < step.end; seq++) {
        if (events[seq]?.kind === 'marker') markers += 1;
        else listed += 1;
      }
    }
    const note = doc.createElement('p');
    note.textContent = `${String(timeline.steps.length)} ${timeline.steps.length === 1 ? 'step' : 'steps'}. ${String(listed)} events are listed, with their full values${
      markers === 0
        ? '.'
        : `; ${String(markers)} step ${markers === 1 ? 'marker is' : 'markers are'} not listed, as ${markers === 1 ? 'it only opens' : 'they only open'} a step.`
    }`;
    dialog.appendChild(note);

    const content = options.content();
    const shown = options.shown();
    const list = doc.createElement('ol');
    list.setAttribute('class', 'ls-transcript-steps');
    let design: string | null = null;
    for (const at of timeline.steps) {
      const own = stepTimeline(at.index);
      const step = own.steps[at.index] ?? at;
      const events = own.checked.trace.events;
      const li = doc.createElement('li');
      li.setAttribute('data-step', String(step.index));
      if (step.index === shown) li.setAttribute('aria-current', 'step');
      const prose = step.id === null ? undefined : content?.steps[step.id];
      const heading = doc.createElement('h3');
      heading.textContent = [
        `Step ${String(step.index + 1)} of ${String(timeline.steps.length)}.`,
        step.card === null ? '' : ` ${cardWord(CARD_STYLES[step.card].label)}.`,
        prose ? ` ${prose.title}` : '',
      ].join('');
      li.appendChild(heading);
      // The design a step plays on is said where it changes, as the live region says it.
      const scenario = own.checked.trace.scenario;
      if (design !== null && scenario !== design) {
        const change = doc.createElement('p');
        change.textContent = `Now showing ${designName(player.lesson, scenario)}.`;
        li.appendChild(change);
      }
      design = scenario;
      if (prose && prose.body.length > 0) {
        const body = doc.createElement('div');
        body.setAttribute('class', 'ls-transcript-card');
        renderBlocks(doc, body, prose.body);
        li.appendChild(body);
      }
      const rows: Element[] = [];
      for (let seq = step.first; seq < step.end; seq++) {
        const e = events[seq];
        if (!e) continue;
        const s = sentenceFor(own, e);
        if (s === null) continue;
        const tr = doc.createElement('tr');
        tr.setAttribute('data-seq', String(seq));
        const cell = (tag: 'th' | 'td', text: string): Element => {
          const c = doc.createElement(tag);
          if (tag === 'th') c.setAttribute('scope', 'row');
          c.textContent = text;
          tr.appendChild(c);
          return c;
        };
        cell('th', String(seq + 1));
        cell('td', formatMs(e.t));
        cell('td', s.actor);
        cell('td', s.kind.replaceAll('-', ' '));
        const detail = doc.createElement('td');
        for (const part of s.parts) {
          if (typeof part === 'string') detail.appendChild(doc.createTextNode(part));
          else {
            const abbr = doc.createElement('abbr');
            abbr.setAttribute('title', part.title);
            abbr.textContent = part.abbr;
            detail.appendChild(abbr);
          }
        }
        tr.appendChild(detail);
        cell('td', s.invariant);
        const act = doc.createElement('td');
        const show = doc.createElement('button');
        show.setAttribute('type', 'button');
        show.setAttribute('class', 'ls-button');
        show.setAttribute('data-show', String(seq));
        show.setAttribute('aria-label', `Show event ${String(seq + 1)} in the scene`);
        show.textContent = 'Show';
        show.addEventListener('click', () => {
          close();
          options.onSelect?.(seq, step.index);
        });
        act.appendChild(show);
        tr.appendChild(act);
        rows.push(tr);
      }
      if (rows.length === 0) {
        const none = doc.createElement('p');
        none.textContent = 'No events in this step.';
        li.appendChild(none);
      } else {
        const table = doc.createElement('table');
        const caption = doc.createElement('caption');
        caption.textContent = `Events of step ${String(step.index + 1)}`;
        table.appendChild(caption);
        const headRow = doc.createElement('tr');
        for (const label of ['No.', 'Time', 'Actor', 'Event', 'Detail', 'Invariant', 'Scene']) {
          const th = doc.createElement('th');
          th.setAttribute('scope', 'col');
          th.textContent = label;
          headRow.appendChild(th);
        }
        table.appendChild(headRow);
        for (const r of rows) table.appendChild(r);
        li.appendChild(table);
      }
      list.appendChild(li);
    }
    dialog.appendChild(list);
  };

  const finish = (): void => {
    const back = opener;
    opener = null;
    // An opener that left the player (a card button redrawn, a panel hidden) cannot take focus.
    const target = back !== null && host.contains(back) ? back : (options.fallback?.() ?? null);
    target?.focus();
  };

  const close = (): void => {
    if (!open) return;
    open = false;
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
    finish();
  };

  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    close();
  });
  // A native close (backdrop, cancel) arrives as `close`: keep the state and the focus in step.
  dialog.addEventListener('close', () => {
    if (!open) return;
    open = false;
    finish();
  });

  return {
    element: dialog,
    get isOpen() {
      return open;
    },
    open(from) {
      if (open) return;
      build();
      opener = from;
      open = true;
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
      const first = dialog.querySelector<HTMLElement>('[data-control="close-transcript"]');
      first?.focus();
    },
    close,
    toggle(from) {
      if (open) close();
      else this.open(from);
    },
    destroy() {
      open = false;
      dialog.remove();
    },
  };
}
