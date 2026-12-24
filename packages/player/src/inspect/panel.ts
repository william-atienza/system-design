// The payload inspector (P1-280; INS-3 to INS-30; design: docs/design/payload-inspector.md). The
// page loads this file when the reader opens the panel for the first time (ADR-014), and puts the
// element in its place. The panel follows the player's steps and shows one message at a time.
//
// - The element and each listener live from mountInspector() to destroy(). A closed panel has
//   neither (INS-4). No timer. A change in play waits for the card's frame (#188).
// - Text only: every name and value goes in with textContent, through icon.ts (INS-20).
// - The controls are made once and then changed, so a redraw never takes the focus away.
import { iconNode, make, makeButton } from '../icon.ts';
import type { SdPlayerElement } from '../element.ts';
import { sideName, stepScenarios } from '../scheduler/scenarios.ts';
import { words as inWords } from '../scene/vocabulary.ts';
import { FIELDS, stepMessages, type FaultTag, type FieldId, type FieldView } from './view.ts';

/** The texts of the panel, from the page's string table. `{name}` is a value the panel puts in. */
export type InspectorWords = Readonly<
  Record<
    | 'title'
    | 'close'
    | 'pin'
    | 'pinned'
    | 'route'
    | 'request'
    | 'reply'
    | 'sent'
    | 'side'
    | 'prev'
    | 'next'
    | 'count'
    | 'empty'
    | 'caption'
    | 'field'
    | 'value'
    | 'absent'
    | 'type'
    | 'shown'
    | 'wire'
    | 'name'
    | 'status'
    | FieldId
    | `tag.${FaultTag}`
    | `note.${FaultTag}`
    | `type.${FieldView['type']}`,
    string
  >
>;

export interface Inspector {
  readonly element: HTMLElement;
  /** Takes the focus when the panel opens (INS-28). */
  readonly title: HTMLElement;
  /** Shows the message of the `send` event `seq` of the page's own run (INS-31), and ends a pin. */
  show(seq: number): void;
  destroy(): void;
}

/** The id of the panel, for `aria-controls` of the button that opens it. */
export const INSPECTOR_ID = 'ls-inspect';

const PATH = {
  close: 'M5 5l14 14M19 5L5 19',
  pin: 'M12 15v7M8 3h8l-1 6 3 5H6l3-5z',
  arrow: 'M3 12h17M14 6l6 6-6 6',
  prev: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
} as const;

const fill = (text: string, values: Readonly<Record<string, string | number>>): string =>
  text.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name]));

export function mountInspector(
  host: SdPlayerElement,
  words: InspectorWords,
  onClose: () => void,
): Inspector {
  const doc = host.ownerDocument;
  const p = host.player;
  const off = new AbortController();
  const hear = (target: EventTarget, type: string, run: (e: Event) => void): void => {
    target.addEventListener(type, run, { signal: off.signal });
  };
  const icon = (name: keyof typeof PATH): Element => iconNode(doc, name, PATH[name], 16);
  const hidden = (text: string): HTMLElement => make(doc, 'span', 'ls-sr-only', text);

  /** The step and the message that the panel shows, from 0. */
  let step = -1;
  let at = 0;
  let count = 0;
  let pinned = false;
  /** Compare mode: the design that the reader chose. Before that, the one that the step plays. */
  let chosen: number | null = null;

  const title = make(
    doc,
    'h2',
    { class: 'inspect-title', id: 'ls-inspect-title', tabindex: '-1' },
    words.title,
  );
  const pin = makeButton(doc, {}, [icon('pin'), doc.createTextNode(words.pin)]);
  const close = makeButton(
    doc,
    {},
    [icon('close'), hidden(words.close)],
    'ls-button inspect-close',
  );
  const route = make(doc, 'p', 'inspect-route');
  const meta = make(doc, 'p', 'inspect-meta');
  const notes = make(doc, 'div', 'inspect-note');
  const designs = [0, 1].map((k) => {
    const button = makeButton(doc, {}, '');
    hear(button, 'click', () => {
      chosen = k;
      draw();
      say();
    });
    return button;
  });
  const side = make(
    doc,
    'div',
    { class: 'inspect-side', role: 'group', 'aria-label': words.side },
    designs,
  );
  const prev = makeButton(doc, {}, [icon('prev'), hidden(words.prev)]);
  const next = makeButton(doc, {}, [icon('next'), hidden(words.next)]);
  const counter = make(doc, 'span', 'inspect-count');
  const kept = make(doc, 'p', 'inspect-note');
  const empty = make(doc, 'p', 'inspect-note', words.empty);
  const status = make(doc, 'p', { class: 'ls-sr-only', role: 'status' });

  const rows = FIELDS.map((id) => {
    let open = false;
    let field: FieldView | undefined;
    const detailId = `ls-inspect-${id}`;
    const button = makeButton(doc, { 'aria-controls': detailId }, words[id], 'inspect-row');
    const plain = make(doc, 'span', 'inspect-absent', words[id]);
    const value = make(doc, 'span');
    const list = make(doc, 'dl');
    const row = make(doc, 'tr', {}, [
      make(doc, 'th', { scope: 'row' }, [button, plain]),
      make(doc, 'td', {}, [value]),
    ]);
    const detail = make(doc, 'tr', { class: 'inspect-detail', id: detailId }, [
      make(doc, 'td', { colspan: '2' }, [list]),
    ]);
    const show = (now: FieldView | undefined): void => {
      field = now;
      // A field that goes away gives its focus to the name of the panel, so the keys still work.
      if (!now && doc.activeElement === button) title.focus();
      button.hidden = !now;
      plain.hidden = !!now;
      button.setAttribute('aria-expanded', String(open));
      value.className = now ? 'inspect-value' : 'inspect-absent';
      value.textContent = now?.text ?? words.absent;
      detail.hidden = !open || !now;
      const lines: [string, string | undefined][] = now
        ? [
            [words.type, words[`type.${now.type}`]],
            [words.shown, now.wire && now.text],
            [words.wire, now.wire],
            [words.name, id],
          ]
        : [];
      list.replaceChildren(
        ...lines.flatMap(([name, text]) =>
          text ? [make(doc, 'dt', {}, name), make(doc, 'dd', {}, text)] : [],
        ),
      );
    };
    // The target is the whole row (INS-19). A pointer that marks text to copy opens nothing.
    hear(row, 'click', (e) => {
      if (!field || ((e as MouseEvent).detail && doc.getSelection()?.type === 'Range')) return;
      open = !open;
      show(field);
    });
    return { id, row, detail, show };
  });
  const heads = [words.field, words.value].map((text) => make(doc, 'th', { scope: 'col' }, text));
  const table = make(doc, 'table', {}, [
    make(doc, 'caption', 'ls-sr-only', words.caption),
    make(doc, 'thead', 'ls-sr-only', [make(doc, 'tr', {}, heads)]),
    make(
      doc,
      'tbody',
      {},
      rows.flatMap((r) => [r.row, r.detail]),
    ),
  ]);

  const element = make(
    doc,
    'section',
    { class: 'inspect', id: INSPECTOR_ID, 'aria-labelledby': title.id },
    [
      make(doc, 'div', 'inspect-inner', [
        make(doc, 'div', 'inspect-head', [title, pin, close]),
        route,
        meta,
        notes,
        empty,
        make(doc, 'div', 'inspect-tools', [
          side,
          make(doc, 'div', 'inspect-step', [prev, counter, next]),
        ]),
        kept,
        table,
        status,
      ]),
    ],
  );

  /** INS-30: only a control of the panel speaks, and a new step speaks for itself (A11Y-16). */
  let spoken = '';
  const say = (text = spoken): void => {
    status.textContent = text;
  };

  const draw = (): void => {
    const now = Math.max(0, p.shownStep);
    if (!pinned && now !== step) {
      step = now;
      at = 0;
      say('');
    }
    const lesson = p.lesson;
    // Compare mode (INS-8): two buttons from 768 px, the open tab below.
    const mode = host.getAttribute('data-compare');
    const lines = [p, mode && host.compare?.side].flatMap((q) => (q && q.timelineAt(step)) || []);
    const own = stepScenarios(lesson)[step];
    const marked = lesson?.steps[step]?.inspect;
    const lists = lines.map((l) => (marked ? stepMessages(l, step) : []));
    // Before the reader chooses: the design that the step plays, or the other one when only that
    // one has a message.
    const mine = Math.max(
      0,
      lines.findIndex((l) => l.checked.trace.scenario === own),
    );
    const first = !lists[mine]?.length && lists[1 - mine]?.length ? 1 - mine : mine;
    const k =
      lines.length < 2
        ? 0
        : mode === 'tabs'
          ? Number(!host.querySelector<HTMLElement>('[data-side="b"]')?.hidden)
          : (chosen ?? first);
    const name = (i: number): string => {
      const line = lines[i];
      return line ? sideName(lesson, line.checked.trace.scenario) : '';
    };
    side.hidden = lines.length < 2 || mode === 'tabs';
    for (const [i, button] of designs.entries()) {
      button.textContent = name(i);
      button.setAttribute('aria-pressed', String(i === k));
    }

    const list = lists[k] ?? [];
    count = list.length;
    at = Math.max(0, Math.min(at, count - 1));
    const m = list[at];
    for (const part of [route, meta, notes, table, counter]) part.hidden = !m;
    empty.hidden = !!m;
    kept.textContent = pinned ? fill(words.pinned, { step: step + 1 }) : '';
    const set = (button: Element, on: boolean): void => {
      button.setAttribute('aria-disabled', String(!on));
    };
    pin.setAttribute('aria-pressed', String(pinned));
    set(pin, pinned || !!m);
    set(prev, !pinned && at + step > 0);
    set(next, !pinned && (at + 1 < count || step + 1 < p.stepCount));
    if (!m) {
      spoken = '';
      return;
    }

    const names = { from: m.from, to: m.to };
    const seen = (text: string): HTMLElement => make(doc, 'span', { 'aria-hidden': 'true' }, text);
    route.replaceChildren(
      hidden(fill(words.route, names)),
      seen(m.from),
      icon('arrow'),
      seen(m.to),
    );
    const facts = [
      mode === 'tabs' && name(k),
      m.kind && words[m.kind],
      fill(words.sent, { time: m.at }),
    ];
    meta.replaceChildren(
      make(doc, 'span', {}, facts.filter(Boolean).join(' \u00b7 ')),
      ...m.tags.map((tag) => make(doc, 'span', 'inspect-tag', words[`tag.${tag}`])),
    );
    notes.replaceChildren(...m.tags.map((tag) => make(doc, 'p', {}, words[`note.${tag}`])));
    counter.textContent = fill(words.count, { n: at + 1, total: count });
    for (const row of rows) row.show(m.fields[row.id]);
    const op = inWords(m.fields.op?.text ?? '');
    spoken = fill(words.status, {
      n: at + 1,
      total: count,
      op: op.charAt(0).toUpperCase() + op.slice(1),
      ...names,
    });
  };

  /** INS-15: through the messages of the step, then to the step beside it. */
  const go = (by: 1 | -1) => (): void => {
    const to = at + by;
    if (to >= 0 && to < count) {
      at = to;
      draw();
      say();
    } else if (by < 0) {
      p.seek(step);
      at = Infinity;
      draw();
    } else {
      if (p.position <= step) p.seek(step + 1);
      p.step().catch(() => undefined);
    }
  };
  for (const [button, run] of [
    [prev, go(-1)],
    [next, go(1)],
    [
      pin,
      () => {
        pinned = !pinned;
        draw();
        say(kept.textContent);
      },
    ],
    [close, onClose],
  ] as const) {
    hear(button, 'click', () => {
      if (button.getAttribute('aria-disabled') !== 'true') run();
    });
  }

  // INS-26, INS-27: Escape closes, and each other key goes to the player as if the focus were
  // there. A button keeps Space and Enter.
  hear(host, 'keydown', (e) => {
    if ((e as KeyboardEvent).key === 'Escape' && !e.defaultPrevented) onClose();
  });
  for (const type of ['keydown', 'keyup'])
    hear(element, type, (event) => {
      const e = event as KeyboardEvent;
      if (/^( |Enter)$/.test(e.key) && (e.target as Element).tagName === 'BUTTON') return;
      const copy = new KeyboardEvent(type, e);
      host.dispatchEvent(copy);
      if (copy.defaultPrevented) e.preventDefault();
    });

  const inFrame = host.cardFrame();
  const follow = (): void => {
    inFrame(() => {
      if (!off.signal.aborted) draw();
    });
  };
  for (const type of ['step-start', 'seek', 'load']) hear(host, `sd-${type}`, follow);
  // The layout of compare mode, and its open tab, change with no event of their own.
  const layout = new MutationObserver(draw);
  layout.observe(host, { attributeFilter: ['data-compare'] });
  hear(host, 'click', () => {
    if (host.getAttribute('data-compare') === 'tabs') draw();
  });

  // INS-34: the style sheet cannot see the player's motion setting from here.
  element.setAttribute('data-motion', host.getAttribute('data-motion') ?? 'full');
  draw();
  return {
    element,
    title,
    show(seq) {
      pinned = false;
      // The transcript lists the run of the page's own player, which is the first design.
      chosen = 0;
      if (host.getAttribute('data-compare') === 'tabs')
        host.querySelector<HTMLElement>('.ls-cmp-tab')?.click();
      draw();
      const line = p.timelineAt(step);
      at = line ? stepMessages(line, step).findIndex((m) => m.seq === seq) : 0;
      draw();
    },
    destroy() {
      off.abort();
      layout.disconnect();
      element.remove();
    },
  };
}
