// The payload inspector (P1-280, P1-284; INS-3 to INS-30; design: docs/design/payload-inspector.md). The
// page loads this file when the reader opens the panel for the first time (ADR-014), and puts the
// element in its place. The panel follows the player's steps and shows one message at a time.
//
// - The element and each listener live from mountInspector() to destroy(). A closed panel has
//   neither (INS-4). No timer. A change in play waits for the card's frame (#188).
// - Text only: every name and value goes in with textContent, through icon.ts (INS-20).
// - The controls and the rows are made once and then changed, so a redraw never takes the focus
//   away.
// - A message with `content` (trace contract 1.3) shows its line, headers and body with their
//   marks. A message without it shows the five fields of its `send` event.
// - The note of a field is in the lesson, in the language of the page (P1-286).
import { iconNode, make, makeButton } from '../icon.ts';
import type { SdPlayerElement } from '../element.ts';
import type { LessonJson } from '../generated/lesson-v1.ts';
import { sideName, stepScenarios } from '../scheduler/scenarios.ts';
import { words as inWords } from '../scene/vocabulary.ts';
import {
  baseOf,
  contentView,
  exchangeOf,
  PARTS,
  type Base,
  type FieldRow,
  type Mark,
} from './content.ts';
import {
  FIELDS,
  stepMessages,
  type FaultTag,
  type FieldId,
  type FieldView,
  type MessageView,
} from './view.ts';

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
    | 'exchange'
    | 'noReply'
    | 'lostAt'
    | 'elsewhere'
    | 'tries'
    | 'changes'
    | 'compare'
    | 'first'
    | 'before'
    | 'setBy'
    | 'setAt'
    | FieldId
    | `base.${Base}`
    | `sum.${Base}`
    | `mark.${Mark}`
    | `part.${'request' | 'status' | 'place' | 'headers' | 'body'}`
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

/** The sign of each mark (INS-21). Its word is beside it. */
const SIGN: Readonly<Record<Mark, string>> = { added: '+', changed: '~', removed: '\u2212' };

/** The title of the first part of the table. A message on a queue or in a file has its place. */
const LINE: Readonly<Record<string, 'request' | 'status'>> = {
  'http-request': 'request',
  'http-response': 'status',
};

/** One row of the table: a field of the message, or a field that is not in it. */
interface Row {
  readonly nodes: readonly Element[];
  show(
    label: string,
    field: FieldView | undefined,
    more: Partial<FieldRow>,
    lines: readonly (readonly [string, string | undefined])[],
    note?: string,
  ): void;
}

/** Put the nodes in the element, and touch nothing when they are there already. */
const place = (el: Element, nodes: readonly Element[]): void => {
  if (nodes.length !== el.children.length || nodes.some((n, i) => n !== el.children[i]))
    el.replaceChildren(...nodes);
};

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
  /** The other message of the exchange, when it is not in this step: 0 its request, 1 its reply. */
  let other: number | undefined;
  /** What a press of a tab shows: the seqs of the request and the reply, and those of the step. */
  let pair: readonly (number | undefined)[] = [];
  let seqs: readonly number[] = [];
  let only = false;
  let base: Base = 'hop';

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
  /** Buttons side by side, of which one is pressed. */
  const choice = (
    label: string,
    names: readonly string[],
    run: (k: number) => void,
  ): readonly [HTMLElement, (pressed: number) => void, readonly HTMLElement[]] => {
    const buttons = names.map((name, k) => {
      const button = makeButton(doc, {}, name);
      hear(button, 'click', () => {
        run(k);
        draw();
        say();
      });
      return button;
    });
    const press = (pressed: number): void => {
      for (const [k, b] of buttons.entries()) b.setAttribute('aria-pressed', String(k === pressed));
    };
    const attributes = { class: 'inspect-side', role: 'group', 'aria-label': label };
    return [make(doc, 'div', attributes, buttons), press, buttons];
  };
  const [side, pressDesign, designs] = choice(words.side, ['', ''], (k) => {
    chosen = k;
    other = undefined;
  });
  const [tabs, pressTab] = choice(words.exchange, [words.request, words.reply], (k) => {
    const here = seqs.indexOf(pair[k] ?? -1);
    other = here < 0 ? k : undefined;
    if (here >= 0) at = here;
  });
  const changes = makeButton(doc, {}, words.changes);
  const [bases, pressBase] = choice(
    words.compare,
    [words['base.hop'], words['base.attempt']],
    (k) => {
      base = k ? 'attempt' : 'hop';
    },
  );
  const against = make(doc, 'div', 'inspect-base', [make(doc, 'span', {}, words.compare), bases]);
  const sum = make(doc, 'p', 'inspect-sum');
  const prev = makeButton(doc, {}, [icon('prev'), hidden(words.prev)]);
  const next = makeButton(doc, {}, [icon('next'), hidden(words.next)]);
  const counter = make(doc, 'span', 'inspect-count');
  const kept = make(doc, 'p', 'inspect-note');
  const empty = make(doc, 'p', 'inspect-note');
  const status = make(doc, 'p', { class: 'ls-sr-only', role: 'status' });

  const rows = new Map<string, Row>();
  /** The row of a field. It is made once, so the focus and an open detail stay (INS-27). */
  const rowOf = (key: string): Row => {
    const made = rows.get(key);
    if (made) return made;
    let open = false;
    let there = false;
    const detailId = `ls-inspect-${key}`;
    const chip = make(doc, 'span', 'inspect-mark');
    const name = make(doc, 'span');
    const button = makeButton(
      doc,
      { 'aria-controls': detailId },
      [make(doc, 'span', {}, [chip, name])],
      'inspect-row',
    );
    const plain = make(doc, 'span', 'inspect-absent');
    const value = make(doc, 'span');
    const before = make(doc, 'span', 'inspect-old');
    const why = make(doc, 'p');
    const list = make(doc, 'dl');
    const row = make(doc, 'tr', {}, [
      make(doc, 'th', { scope: 'row' }, [button, plain]),
      make(doc, 'td', {}, [value, before]),
    ]);
    const detail = make(doc, 'tr', { class: 'inspect-detail', id: detailId }, [
      make(doc, 'td', { colspan: '2' }, [why, list]),
    ]);
    const unfold = (): void => {
      button.setAttribute('aria-expanded', String(open));
      detail.hidden = !open || !there;
    };
    // The target is the whole row (INS-19). A pointer that marks text to copy opens nothing.
    hear(row, 'click', (e) => {
      if (!there || ((e as MouseEvent).detail && doc.getSelection()?.type === 'Range')) return;
      open = !open;
      unfold();
    });
    const next: Row = {
      nodes: [row, detail],
      show(label, field, { mark, before: old }, lines, note = '') {
        there = !!field;
        button.hidden = !there;
        plain.hidden = there;
        name.textContent = plain.textContent = label;
        row.setAttribute('data-mark', mark ?? '');
        chip.hidden = !mark;
        // INS-24: the mark is the first word of the row, and of its button.
        chip.replaceChildren(
          ...(mark
            ? [
                make(doc, 'span', { class: 'inspect-sign', 'aria-hidden': 'true' }, SIGN[mark]),
                doc.createTextNode(words[`mark.${mark}`]),
                hidden(', '),
              ]
            : []),
        );
        value.className = field ? 'inspect-value' : 'inspect-absent';
        value.textContent = field?.text ?? words.absent;
        before.hidden = old === undefined;
        before.textContent = fill(words.before, { value: old ?? '' });
        why.textContent = note;
        why.hidden = !note;
        list.replaceChildren(
          ...lines.flatMap(([term, text]) =>
            text ? [make(doc, 'dt', {}, term), make(doc, 'dd', {}, text)] : [],
          ),
        );
        unfold();
      },
    };
    rows.set(key, next);
    return next;
  };
  const typeLines = (field: FieldView): [string, string | undefined][] => [
    [words.type, words[`type.${field.type}`]],
    [words.shown, field.wire && field.text],
    [words.wire, field.wire],
  ];
  /** The parts of the table: the five fields of a message without content, or its three parts. */
  const parts = (['', ...PARTS] as const).map((part) => {
    const head = make(doc, 'th', { scope: 'rowgroup', colspan: '2' });
    const top = part ? [make(doc, 'tr', 'inspect-part', [head])] : [];
    return { part, head, top, body: make(doc, 'tbody') };
  });
  const heads = [words.field, words.value].map((text) => make(doc, 'th', { scope: 'col' }, text));
  const table = make(doc, 'table', {}, [
    make(doc, 'caption', 'ls-sr-only', words.caption),
    make(doc, 'thead', 'ls-sr-only', [make(doc, 'tr', {}, heads)]),
    ...parts.map(({ body }) => body),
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
        make(doc, 'div', 'inspect-view', [tabs, changes]),
        against,
        sum,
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
    const held = doc.activeElement as HTMLElement | null;
    const inside = element.contains(held);
    redraw();
    // A control that goes away gives its focus to the name of the panel, so the keys still work.
    if (!inside || !held) return;
    if (!element.contains(held) || held.closest('[hidden]')) title.focus({ preventScroll: true });
    else if (doc.activeElement !== held) held.focus({ preventScroll: true });
  };

  const redraw = (): void => {
    const now = Math.max(0, p.shownStep);
    if (!pinned && now !== step) {
      step = now;
      at = 0;
      other = undefined;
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
    for (const [i, button] of designs.entries()) button.textContent = name(i);
    pressDesign(k);

    const line = lines[k];
    const list = lists[k] ?? [];
    seqs = list.map((x) => x.seq);
    count = list.length;
    at = Math.max(0, Math.min(at, count - 1));
    const here = list[at];
    const exchange = here && line && exchangeOf(line, here.seq);
    pair = exchange ? [exchange.request, exchange.reply] : [];
    if (!exchange) other = undefined;
    // The other message of the exchange can be in another step, or in no step of this run.
    const far = other === undefined ? undefined : pair[other];
    const m: MessageView | undefined =
      other === undefined
        ? here
        : line && stepMessages(line, line.stepOfSeq[far ?? -1] ?? -1).find((x) => x.seq === far);
    const hop = m && line && baseOf(line, m.seq, 'hop');
    const attempt = m && line && baseOf(line, m.seq, 'attempt');
    const by: Base = attempt === undefined ? 'hop' : base;
    const from = by === 'hop' ? hop : attempt;
    const content = m && line && contentView(line, m.seq, from);
    for (const part of [route, meta, notes, table, counter]) part.hidden = !m;
    empty.hidden = !!m;
    empty.textContent = here ? words.noReply : words.empty;
    tabs.hidden = !exchange;
    pressTab(other ?? Number(here?.seq === pair[1]));
    changes.hidden = sum.hidden = !content;
    against.hidden = attempt === undefined;
    pressBase(Number(by === 'attempt'));
    kept.textContent = pinned ? fill(words.pinned, { step: step + 1 }) : '';
    const set = (button: Element, on: boolean): void => {
      button.setAttribute('aria-disabled', String(!on));
    };
    pin.setAttribute('aria-pressed', String(pinned));
    set(pin, pinned || !!here);
    set(changes, from !== undefined);
    changes.setAttribute('aria-pressed', String(only));
    set(prev, !pinned && at + step > 0);
    set(next, !pinned && (at + 1 < count || step + 1 < p.stepCount));
    if (!m) {
      spoken = here ? words.noReply : '';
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
      // The attempt is not a field on the wire, so a message with content has it here.
      content && m.fields.attempt && fill(words.tries, { n: m.fields.attempt.text }),
      fill(words.sent, { time: m.at }),
    ];
    meta.replaceChildren(
      make(doc, 'span', {}, facts.filter(Boolean).join(' \u00b7 ')),
      ...m.tags.map((tag) => make(doc, 'span', 'inspect-tag', words[`tag.${tag}`])),
    );
    notes.replaceChildren(
      ...m.tags.map((tag) =>
        make(
          doc,
          'p',
          {},
          words[`note.${tag}`] +
            (tag === 'lost' ? ` ${fill(words.lostAt, { time: m.lostAt })}` : ''),
        ),
      ),
    );
    counter.textContent =
      other === undefined
        ? fill(words.count, { n: at + 1, total: count })
        : fill(words.elsewhere, { step: (line?.stepOfSeq[m.seq] ?? 0) + 1 });

    const changed = content?.rows.filter((f) => f.mark) ?? [];
    const shown = only && from !== undefined ? changed : content?.rows;
    const lineName = LINE[content?.format ?? ''] ?? 'place';
    const texts =
      (lesson as Pick<LessonJson, 'field_notes'> | undefined)?.field_notes?.[
        doc.documentElement.lang
      ] ?? {};
    for (const { part, head, top, body } of parts) {
      const nodes: Element[] = [];
      if (!part && !content)
        for (const id of FIELDS) {
          const row = rowOf(id);
          const field = m.fields[id];
          row.show(words[id], field, {}, field ? [...typeLines(field), [words.name, id]] : []);
          nodes.push(...row.nodes);
        }
      for (const f of shown ?? []) {
        if (f.part !== part) continue;
        const row = rowOf(f.key);
        row.show(
          f.name,
          f.field,
          f,
          [
            ...typeLines(f.field),
            [words.setBy, fill(words.setAt, { actor: f.actor, step: f.step + 1 })],
          ],
          // `constructor` is a legal name, so only the lesson's own keys count.
          Object.hasOwn(texts, f.name) ? texts[f.name] : undefined,
        );
        nodes.push(...row.nodes);
      }
      if (part) head.textContent = words[`part.${part === 'line' ? lineName : part}`];
      body.hidden = !nodes.length;
      place(body, nodes.length ? [...top, ...nodes] : []);
    }
    const total = (mark: Mark): number => changed.filter((f) => f.mark === mark).length;
    sum.textContent =
      from === undefined
        ? fill(words.first, { from: m.from })
        : fill(words[`sum.${by}`], {
            a: total('added'),
            c: total('changed'),
            r: total('removed'),
            // A total stays on the line of its word.
          }).replaceAll(': ', ':\u00a0');
    const op = inWords(m.fields.op?.text ?? '');
    spoken = fill(words.status, {
      n: at + 1,
      total: count,
      op: op.charAt(0).toUpperCase() + op.slice(1),
      ...names,
    });
    if (other !== undefined)
      spoken = `${m.kind ? `${words[m.kind]}. ` : ''}${fill(words.route, names)}.`;
    if (content) spoken += ` ${sum.textContent}`;
  };

  /** INS-15: through the messages of the step, then to the step beside it. */
  const go = (by: 1 | -1) => (): void => {
    const to = at + by;
    other = undefined;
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
    [
      changes,
      () => {
        only = !only;
        draw();
        say();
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
      other = undefined;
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
