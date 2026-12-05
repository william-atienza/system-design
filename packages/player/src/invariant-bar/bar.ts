// The invariant bar (P1-22): one to four invariants above the scene, each with a glyph, a word
// and the measured value; a violation reads as money, or as a quantity with its unit, and links to its flag on the timeline.
// It follows the player's events and reads the timeline; it stores nothing but the nodes it
// draws. It owns no live region: the assertive announcement is the accessibility layer's, once
// per violation (A11Y-17 to A11Y-19). No timer, no HTML sink, no inline style. It is a factory,
// so compare mode can mount one bar per design.
import type { Player } from '../player/player.ts';
import { barState, type BarItem, type BarStatus } from './state.ts';

export interface InvariantBarOptions {
  readonly document: Document;
  readonly host: HTMLElement;
  readonly player: Player;
  /** The accessible name of the bar. Two bars on a page need two names. */
  readonly label?: string;
  /** Focus the timeline flag of the violation that began at `seq`; false when it has none. */
  readonly focusFlag?: (seq: number) => boolean;
}

export interface InvariantBar {
  readonly element: HTMLElement;
  /** Move focus to the "Show on timeline" button of the invariant `id`, when it is violated. */
  focusViolation(id: string): boolean;
  sync(): void;
  destroy(): void;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * The state glyphs, drawn here from the sprite's own paths (24 px grid, stroke only): the bar
 * must not depend on the scene's sprite being on the page, since its words and glyphs are the
 * whole of its state cue. They are decoration; the word beside each says the same.
 */
const GLYPH_PATH: Readonly<Record<BarStatus, string>> = {
  holds: 'M5 12.5l4.5 4.5L19 7.5',
  violated: 'M6 6l12 12M18 6L6 18',
  unknown:
    'M7 3h10M7 21h10M8 3v3.5c0 2 4 3.5 4 5.5s-4 3.5-4 5.5V21M16 3v3.5c0 2-4 3.5-4 5.5s4 3.5 4 5.5V21',
};
const GLYPH_NAME: Readonly<Record<BarStatus, string>> = {
  holds: 'tick',
  violated: 'cross',
  unknown: 'hourglass',
};

function glyph(doc: Document, status: BarStatus): Element {
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', `ls-glyph ls-glyph-${GLYPH_NAME[status]}`);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = doc.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', GLYPH_PATH[status]);
  svg.appendChild(path);
  return svg;
}

const WORD: Readonly<Record<'unknown' | 'holds', string>> = {
  unknown: 'Not checked yet',
  holds: 'Holds',
};

/** Where each kept amount sits in the line, in order; an amount that is not found is skipped. */
function keepAt(line: string, keep: readonly string[]): { at: number; text: string }[] {
  const out: { at: number; text: string }[] = [];
  let from = 0;
  for (const text of keep) {
    const at = line.indexOf(text, from);
    if (at < 0) continue;
    out.push({ at, text });
    from = at + text.length;
  }
  return out;
}

let counter = 0;

export function mountInvariantBar(options: InvariantBarOptions): InvariantBar {
  const { document: doc, host, player } = options;
  const id = `ls-inv-${String((counter += 1))}`;

  const root = doc.createElement('section');
  root.setAttribute('class', 'ls-inv-bar');
  root.setAttribute('aria-label', options.label ?? 'Invariants');
  root.setAttribute('data-state', 'unknown');
  root.setAttribute('hidden', '');
  const list = doc.createElement('ul');
  list.setAttribute('class', 'ls-inv-list');
  root.appendChild(list);
  const more = doc.createElement('p');
  more.setAttribute('class', 'ls-inv-more');
  root.appendChild(more);
  host.prepend(root);

  /** The "Show on timeline" button of each violated item, by invariant id. */
  const buttons = new Map<string, HTMLElement>();
  let drawn = '';

  const row = (item: BarItem): HTMLElement => {
    const li = doc.createElement('li');
    li.setAttribute('class', 'ls-inv');
    li.setAttribute('data-status', item.status);
    li.setAttribute('data-id', item.id);
    li.appendChild(glyph(doc, item.status));
    // The sentence leads. Colour and glyph repeat the word, never replace it (PAL-2).
    const text = doc.createElement('span');
    text.setAttribute('class', 'ls-inv-text');
    if (item.detail === null) text.textContent = item.label;
    else {
      // INV-5: the label and the word "violated" lead, the money follows on a second line.
      const head = doc.createElement('span');
      head.setAttribute('class', 'ls-inv-head');
      head.textContent = `${item.label}: violated. `;
      const detail = doc.createElement('span');
      detail.setAttribute('class', 'ls-inv-detail');
      // Each amount stays whole when the line wraps; the text itself is unchanged.
      let from = 0;
      const pieces =
        item.keep === null
          ? [...item.detail.matchAll(/[^ (]+ [A-Z]{3}/g)].map((m) => ({
              at: m.index,
              text: m[0],
            }))
          : keepAt(item.detail, item.keep);
      for (const m of pieces) {
        if (m.at > from) detail.appendChild(doc.createTextNode(item.detail.slice(from, m.at)));
        const amount = doc.createElement('span');
        amount.setAttribute('class', 'ls-inv-amount');
        amount.textContent = m.text;
        detail.appendChild(amount);
        from = m.at + m.text.length;
      }
      if (from < item.detail.length)
        detail.appendChild(doc.createTextNode(item.detail.slice(from)));
      text.appendChild(head);
      text.appendChild(detail);
    }
    li.appendChild(text);
    // A violation says its word in the sentence; the other states say theirs beside the label.
    if (item.status !== 'violated') {
      const word = doc.createElement('span');
      word.setAttribute('class', 'ls-inv-word');
      word.textContent = WORD[item.status];
      li.appendChild(word);
    }
    if (item.status === 'holds' && item.measured !== null) {
      const value = doc.createElement('span');
      value.setAttribute('class', 'ls-inv-value');
      value.textContent = item.measured;
      li.appendChild(value);
    }
    if (item.status === 'violated' && item.seq !== null && options.focusFlag) {
      const button = doc.createElement('button');
      button.setAttribute('type', 'button');
      button.setAttribute('class', 'ls-button ls-inv-show');
      button.setAttribute('data-seq', String(item.seq));
      button.setAttribute('data-id', item.id);
      button.setAttribute('aria-describedby', `${id}-${item.id}`);
      button.textContent = 'Show on timeline';
      const seq = item.seq;
      button.addEventListener('click', () => {
        options.focusFlag?.(seq);
      });
      text.setAttribute('id', `${id}-${item.id}`);
      li.appendChild(button);
      buttons.set(item.id, button);
    }
    return li;
  };

  const draw = (): void => {
    const timeline = player.timeline;
    const state = timeline ? barState(timeline, player.position) : null;
    if (!state || state.items.length === 0) {
      root.setAttribute('hidden', '');
      list.textContent = '';
      buttons.clear();
      drawn = '';
      return;
    }
    // Redraw only when something changed: an unchanged step must not move focus off a button.
    const key = JSON.stringify([state.items, state.more]);
    if (key === drawn) return;
    drawn = key;
    const focused = doc.activeElement;
    const had = [...buttons.values()].some((b) => b === focused);
    const hadId = had ? (focused as HTMLElement).getAttribute('data-id') : null;
    list.textContent = '';
    buttons.clear();
    for (const item of state.items) list.appendChild(row(item));
    more.textContent =
      state.more === 0
        ? ''
        : `${String(state.more)} more ${state.more === 1 ? 'invariant is' : 'invariants are'} not on the bar`;
    const any = state.items.some((i) => i.status === 'violated');
    root.setAttribute(
      'data-state',
      any ? 'violated' : state.items.every((i) => i.status === 'holds') ? 'holds' : 'unknown',
    );
    root.removeAttribute('hidden');
    // A redraw replaces the buttons: focus goes to the same violation's button, else to the bar.
    if (had) {
      const again = hadId === null ? undefined : buttons.get(hadId);
      if (again) again.focus();
      else {
        root.setAttribute('tabindex', '-1');
        root.focus();
      }
    }
  };

  const unsubscribe = [
    player.on('load', draw),
    player.on('seek', draw),
    player.on('step-complete', draw),
  ];
  draw();

  return {
    element: root,
    focusViolation(id) {
      draw();
      const button = buttons.get(id);
      if (!button) return false;
      button.focus();
      return true;
    },
    sync: draw,
    destroy() {
      for (const u of unsubscribe) u();
      root.remove();
    },
  };
}
