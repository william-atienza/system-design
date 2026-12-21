// Run values (P0-82, #173): a lesson names the values its cards quote and the run decides, such
// as the random key of an idempotency lesson. The cards carry the literal of the default seed;
// on a re-run the player shows the run's value in its place. DOM-free: it runs in Node.
//
// The table is `run_values` of the compiled lesson: a name, the literal, and where the trace
// carries the value (the text field `field` of the payload of the first event with `marker` in
// the trace of `scenario`). `sdc check` proves the literal against the default golden and that no
// card spells it another way, so a card word either is the literal or is something else.
//
// A money run value (#267) has no literal: an app view shows it and no card cites it, so it is not
// in the table.
//
// Text only: a value goes in as a string, into a text node by the card's `textContent`. Nothing
// is parsed, and no template syntax exists in the prose.
import type { Block, Inline } from './generated/guide-v1.ts';
import type { RunValue } from './generated/lesson-v1.ts';
import type { CardContent, Outcome, StepProse } from './card/types.ts';
import type { Trace } from './types/index.ts';

/** The run's values: literal to the value of this run. Empty when nothing differs. */
export type RunValueTable = ReadonlyMap<string, string>;

/** No run values: the cards show their literals. */
export const NO_RUN_VALUES: RunValueTable = new Map();

/**
 * A card word is a maximal run of ASCII letters, digits, hyphens and underscores. The same rule
 * as `sdc check` (`lesson_schema::is_word_char`), so a literal is replaced only as a whole word:
 * `k-1578` in "such as k-1578." and not in `k-15789`.
 */
const WORD = /[A-Za-z0-9_-]+/g;
/** A value the cards can show is one word by the same rule: no space, control or bidi character. */
const ONE_WORD = /^[A-Za-z0-9_-]+$/;

/** The most characters a run's value may have; a longer text is not a value the cards can show. */
export const RUN_VALUE_MAX = 64;

/** The first event of `trace` with `marker`, or undefined. */
function marked(trace: Trace, marker: string): Trace['events'][number] | undefined {
  return trace.events.find((e) => 'marker' in e && e.marker === marker);
}

/**
 * The run's value of each declared run value, read from `traces` (any order, by `scenario`).
 * Only a value that differs from its literal is in the table, so at the default seed the table is
 * empty and nothing changes. A value the traces do not carry (no trace of the scenario, no event
 * with the marker, no text in the field, or text that is not one word) is left out: the card keeps its literal.
 */
export function runValueTable(
  declared: readonly RunValue[] | undefined,
  traces: readonly Trace[],
): RunValueTable {
  if (declared === undefined || declared.length === 0) return NO_RUN_VALUES;
  const table = new Map<string, string>();
  for (const v of declared) {
    if (!('literal' in v)) continue;
    const trace = traces.find((t) => t.scenario === v.scenario);
    const payload: unknown = trace === undefined ? undefined : marked(trace, v.marker)?.payload;
    // Own fields only: `constructor` and the like are inherited, not carried by the trace.
    const value =
      typeof payload === 'object' && payload !== null && Object.hasOwn(payload, v.field)
        ? (payload as Record<string, unknown>)[v.field]
        : undefined;
    if (
      typeof value === 'string' &&
      value.length > 0 &&
      value.length <= RUN_VALUE_MAX &&
      ONE_WORD.test(value) &&
      value !== v.literal
    ) {
      table.set(v.literal, value);
    }
  }
  return table.size === 0 ? NO_RUN_VALUES : table;
}

/** `text` with each word that is a declared literal replaced by the run's value. */
export function swapText(text: string, table: RunValueTable): string {
  return table.size === 0 ? text : text.replace(WORD, (word) => table.get(word) ?? word);
}

function inline(node: Inline, table: RunValueTable): Inline {
  switch (node.kind) {
    case 'text':
    case 'code':
      return { ...node, text: swapText(node.text, table) };
    default:
      return { ...node, children: node.children.map((c) => inline(c, table)) };
  }
}

function block(node: Block, table: RunValueTable): Block {
  switch (node.kind) {
    case 'paragraph':
    case 'heading':
      return { ...node, children: node.children.map((c) => inline(c, table)) };
    case 'list':
      return { ...node, items: node.items.map((item) => item.map((b) => block(b, table))) };
    case 'code-block':
      return { ...node, text: swapText(node.text, table) };
    case 'table':
      return {
        ...node,
        head: node.head.map((cell) => cell.map((c) => inline(c, table))),
        rows: node.rows.map((row) => row.map((cell) => cell.map((c) => inline(c, table)))),
      };
  }
}

/**
 * The card content with the run's values in place of the literals: step titles and bodies, and
 * outcome texts. With an empty table it returns `content` itself.
 */
export function swapRunValues(content: CardContent, table: RunValueTable): CardContent;
export function swapRunValues(
  content: CardContent | undefined,
  table: RunValueTable,
): CardContent | undefined;
export function swapRunValues(
  content: CardContent | undefined,
  table: RunValueTable,
): CardContent | undefined {
  if (content === undefined || table.size === 0) return content;
  const steps: Record<string, StepProse> = {};
  for (const [id, s] of Object.entries(content.steps)) {
    steps[id] = { ...s, title: swapText(s.title, table), body: s.body.map((b) => block(b, table)) };
  }
  const outcomes: Outcome[] | undefined = content.outcomes?.map((o) => ({
    ...o,
    text: swapText(o.text, table),
  }));
  return outcomes === undefined ? { steps } : { steps, outcomes };
}
