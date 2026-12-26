// The transcript (A11Y-7 to A11Y-10): the whole run as an ordered list of steps. Each step has its
// card text and a table of its events: number, simulated time, actor, event, detail and invariant
// status. It is built from the same timeline and trace as the scene, so it holds every event,
// state change, amount and violation the animation shows, with full values (K-24). It leaves out
// the checks of an invariant that is not on the bar. It opens with
// `T` or its button, marks the current step, and returns focus to its opener on close.
import { words } from '../scene/vocabulary.ts';
import { renderBlocks } from '../card/prose.ts';
import { proseOf } from '../card/missing.ts';
import type { CardContent } from '../card/types.ts';
import { make, makeButton } from '../icon.ts';
import type { Player } from '../player/player.ts';
import { formatMs } from '../format-ms.ts';
import { designName } from '../scheduler/scenarios.ts';
import type { Timeline } from '../scheduler/timeline.ts';
import { createDialog, type Dialog } from '../transport/key-dialog.ts';
import { sentenceFor, stepSentence } from './sentences.ts';
import { appendRows, fillText } from './table.ts';

export type Transcript = Dialog;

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
  /**
   * The payload inspector of the page, when it has one: a message row of a marked step gets an
   * "Inspect" button, which goes to the step and opens the panel on that message (INS-31).
   */
  readonly inspector?: () => ((seq: number) => unknown) | null;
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

export function createTranscript(options: TranscriptOptions): Transcript {
  const { document: doc, host, player } = options;
  counter += 1;
  const { dialog, title, closeButton } = createDialog(doc, {
    name: 'transcript',
    titleId: `${options.prefix ?? 'ls-'}transcript-title-${String(counter)}`,
    title: 'Transcript',
    close: 'close-transcript',
    prepare: () => {
      build();
    },
    // An opener that left the player (a card button redrawn, a panel hidden) cannot take focus.
    back: (opener) =>
      opener !== null && host.contains(opener) ? opener : (options.fallback?.() ?? null),
  });
  const root = dialog.element;
  host.appendChild(root);

  const build = (): void => {
    root.textContent = '';
    const timeline = player.timeline;
    root.appendChild(make(doc, 'div', 'ls-transcript-head', [title, closeButton]));
    if (!timeline) {
      root.appendChild(make(doc, 'p', {}, 'No run is loaded.'));
      return;
    }
    // Each step lists the events of its own scenario's timeline (#146). Step markers only open
    // steps and have no row: the note says so, and counts what is listed, once the list is built.
    let listed = 0;
    let markers = 0;
    const note = root.appendChild(make(doc, 'p'));

    const content = options.content();
    const shown = options.shown();
    const list = make(doc, 'ol', 'ls-transcript-steps');
    let design: string | null = null;
    for (const at of timeline.steps) {
      const own: Timeline = player.timelineAt(at.index) ?? timeline;
      const step = own.steps[at.index] ?? at;
      const events = own.checked.trace.events;
      const li = make(doc, 'li', { 'data-step': String(step.index) });
      if (step.index === shown) li.setAttribute('aria-current', 'step');
      const prose = proseOf(own, step, content);
      // The design a step plays on is said where it changes, as the live region says it.
      const scenario = own.checked.trace.scenario;
      const change =
        design === null || scenario === design
          ? ''
          : `Now showing ${designName(player.lesson, scenario)}. `;
      li.appendChild(make(doc, 'h3', {}, change + stepSentence(own, step, content)));
      design = scenario;
      if (prose && prose.body.length > 0) {
        const body = make(doc, 'div', 'ls-transcript-card');
        renderBlocks(doc, body, prose.body, 0, prose.title);
        // The links to an answer have one name: the title of the step tells one from the next.
        body.querySelector('[href^="#"]')?.setAttribute('aria-description', prose.title);
        li.appendChild(body);
      }
      const rows: Element[] = [];
      for (let seq = step.first; seq < step.end; seq++) {
        const e = events[seq];
        if (!e) continue;
        if (e.kind === 'marker') markers += 1;
        const s = sentenceFor(own, e);
        if (s === null) continue;
        listed += 1;
        const text = (value: string): HTMLElement => make(doc, 'td', {}, value);
        const show = makeButton(
          doc,
          { 'data-show': String(seq), 'aria-label': `Show event ${String(seq + 1)} in the scene` },
          'Show',
        );
        show.addEventListener('click', () => {
          dialog.close();
          options.onSelect?.(seq, step.index);
        });
        const inspect =
          e.kind === 'send' && player.lesson?.steps[step.index]?.inspect && options.inspector?.();
        const actions = [show];
        if (inspect) {
          const label = `Inspect event ${String(seq + 1)}`;
          const open = makeButton(doc, { 'aria-label': label }, 'Inspect');
          open.addEventListener('click', () => {
            dialog.close();
            player.seek(step.index + 1);
            inspect(seq);
          });
          actions.push(open);
        }
        rows.push(
          make(doc, 'tr', { 'data-seq': String(seq) }, [
            make(doc, 'th', { scope: 'row' }, String(seq + 1)),
            text(formatMs(e.t)),
            text(s.actor),
            text(words(s.kind)),
            make(
              doc,
              'td',
              {},
              s.parts.map((part) =>
                typeof part === 'string'
                  ? doc.createTextNode(part)
                  : make(doc, 'abbr', { title: part.title }, part.abbr),
              ),
            ),
            text(s.invariant),
            make(doc, 'td', {}, actions),
          ]),
        );
      }
      if (rows.length === 0) li.appendChild(make(doc, 'p', {}, 'No events in this step.'));
      else {
        const table = make(doc, 'table', {}, [
          make(doc, 'caption', {}, `Events of step ${String(step.index + 1)}`),
        ]);
        const labels = ['No.', 'Time', 'Actor', 'Event', 'Detail', 'Invariant', 'Scene'];
        appendRows(doc, table, [labels], fillText);
        for (const r of rows) table.appendChild(r);
        li.appendChild(table);
      }
      list.appendChild(li);
    }
    root.appendChild(list);
    const count = (n: number, word: string): string => `${String(n)} ${word}${n === 1 ? '' : 's'}`;
    note.textContent = `${count(timeline.steps.length, 'step')}. The list shows ${count(listed, 'event')}, with full values.${
      markers === 0
        ? ''
        : ` It does not show the ${count(markers, 'marker')} that ${markers === 1 ? 'starts' : 'start'} a step.`
    }`;
  };

  return dialog;
}
