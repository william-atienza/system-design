// The checks the scheduler needs before it can trust a trace. This is not the full contract
// checker (tools/contracts/validate.mjs; the player's loader in P0-29 applies all of it): it is
// the subset whose failure would make the timeline or the scene wrong, each reported as a typed
// PlayerError instead of a crash. It also indexes each message's send and end.
import { forbiddenCharIn } from './text-rule.ts';
import { ERROR_TEXT, PlayerError, idText, pointerToken } from '../errors.ts';
import { parseMoney, type Money } from '../money.ts';
import {
  ACTORS_MAX,
  EDGES_TRACE_MAX,
  EVENTS_MAX,
  INVARIANTS_MAX,
  LIVE_MESSAGES_MAX,
  ROW_FIELDS_MAX,
} from './budgets.ts';
import { EVENT_KINDS, TRACE_SCHEMA_MAJOR, type Trace, type TraceEvent } from '../types/index.ts';

/** The newest minor version of trace contract 1 that this player knows. */
export const TRACE_SCHEMA_MINOR = 2;
/** The minor version that added quantity amounts to invariant events (ADR-002, #156). */
export const QUANTITY_AMOUNTS_MINOR = 1;
/** The minor version that added the "at-most" bound to invariant events (ADR-002, #156). */
export const AT_MOST_BOUND_MINOR = 2;

const KNOWN_KINDS: ReadonlySet<string> = new Set(EVENT_KINDS);

/** Facts about one message, indexed once per trace load. */
export interface MessageIndex {
  readonly msg: string;
  readonly edge: string;
  readonly sendSeq: number;
  readonly sendT: number;
  /** The first receive or drop of the message, or null when the run ends with it in flight. */
  readonly endSeq: number | null;
  readonly endT: number | null;
  readonly endKind: 'receive' | 'drop' | null;
  /** delayed_by on the first receive, or 0. */
  readonly delayedBy: number;
  /** The last event that refers to the message: its send, a receive, a drop or a timeout. */
  readonly lastSeq: number;
}

export interface CheckedTrace {
  readonly trace: Trace;
  /** schema_version, split. */
  readonly version: { readonly major: number; readonly minorVersion: number };
  /** Per event: true when its kind is unknown and the event is skipped (K-4). */
  readonly unknown: readonly boolean[];
  readonly messages: ReadonlyMap<string, MessageIndex>;
  /** Seqs of receives that redeliver a message already received on its edge. */
  readonly redeliveries: ReadonlySet<number>;
  /** For each row (`rowKey`), the seq of the first insert or update that names it. */
  readonly rowFirst: ReadonlyMap<string, number>;
  /** MON-16: the seqs of the legs of each entry that reverses an earlier one. */
  readonly reversals: ReadonlySet<number>;
}

/**
 * MON-16: an entry is a reversal when one earlier entry of the same ledger has the same legs, with
 * the same transfers, accounts and amounts, each on the opposite side. It is decided for the whole
 * entry, because one leg alone can also match: a transfer through clearing debits what it credited.
 */
function reversalSeqs(events: readonly TraceEvent[]): ReadonlySet<number> {
  const entries = new Map<string, Extract<TraceEvent, { kind: 'post-entry' }>[]>();
  for (const e of events) {
    if (e.kind !== 'post-entry') continue;
    const id = JSON.stringify([e.actor, e.payload.entry]);
    const legs = entries.get(id);
    if (legs) legs.push(e);
    else entries.set(id, [e]);
  }
  const earlier = new Set<string>();
  const seqs = new Set<number>();
  for (const legs of entries.values()) {
    const as = (debit: string) =>
      legs
        .map(({ actor, payload: p }) =>
          JSON.stringify([
            actor,
            p.transfer,
            p.account,
            p.side === debit,
            p.amount.minor,
            p.amount.currency,
          ]),
        )
        .sort()
        .join();
    if (earlier.has(as('Cr'))) for (const l of legs) seqs.add(l.seq);
    earlier.add(as('Dr'));
  }
  return seqs;
}

/** The identity of a store row: actor, table and key, as a JSON array, so no two rows share it. */
export function rowKey(actor: string, table: string, key: string): string {
  return JSON.stringify([actor, table, key]);
}

/** The contract's slug: lower-case letters, digits and single hyphens, at most 64 long. */
const SLUG = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
export const SLUG_MAX = 64;
/**
 * The contract's text: at most 256 code points, as the schema's maxLength (Ajv) and the
 * engine's Text::new count them, not UTF-16 code units.
 */
export const TEXT_MAX = 256;
/** A row-update changes 1 to 32 fields (trace-v1.schema.json). */
export const CHANGES_MAX = 32;

function slug(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.length > SLUG_MAX || !SLUG.test(value)) {
    throw fail('invalid-trace', ERROR_TEXT ? `${idText(value)} is not a slug` : '', path);
  }
  return value;
}

/**
 * Whether `value` has more than `max` code points; stops counting past the limit. A surrogate
 * pair is one code point and a lone surrogate is one, as a for-of loop counts them.
 */
export function longerThan(value: string, max: number): boolean {
  if (value.length <= max) return false;
  let n = 0;
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const d = value.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) i++;
    }
    if (++n > max) return true;
  }
  return false;
}

function text(value: unknown, path: string): string {
  if (typeof value !== 'string' || longerThan(value, TEXT_MAX)) {
    throw fail(
      'invalid-trace',
      ERROR_TEXT ? `text must be a string of at most ${String(TEXT_MAX)} code points` : '',
      path,
    );
  }
  const hidden = forbiddenCharIn(value);
  if (hidden !== undefined) {
    throw fail(
      'invalid-trace',
      ERROR_TEXT ? `text contains a forbidden character (U+${hidden})` : '',
      path,
    );
  }
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(code: ConstructorParameters<typeof PlayerError>[0], message: string, path: string) {
  return new PlayerError(code, message, path);
}

/** Parse an amount from the wire into the player's Money, or throw `invalid-money`. */
export function wireMoney(value: unknown, path: string): Money {
  if (typeof value !== 'object' || value === null) {
    throw fail('invalid-money', ERROR_TEXT ? 'an amount must be { minor, currency }' : '', path);
  }
  const minor: unknown = Reflect.get(value, 'minor');
  const currency: unknown = Reflect.get(value, 'currency');
  if (typeof minor !== 'string' || typeof currency !== 'string') {
    throw fail(
      'invalid-money',
      ERROR_TEXT ? 'an amount must be { minor: string, currency: string }' : '',
      path,
    );
  }
  try {
    return parseMoney(minor, currency);
  } catch (e) {
    throw fail('invalid-money', e instanceof Error ? e.message : 'invalid amount', path);
  }
}

/** The contract's intString: a canonical signed integer, at most 40 characters. */
const INT_STRING = /^(0|-?[1-9][0-9]*)$/;
const INT_STRING_MAX = 40;

/**
 * The three amounts of an invariant event: all money, or (trace 1.1, #156) all quantities in one
 * unit, `{ qty, unit }`. A quantity in a trace older than 1.1 is refused, as the checker does.
 * Since 1.2 a quantity may carry `bound: "at-most"`. The arithmetic and the status are checked
 * again here (#187), on the integer strings, never as `number`: the discrepancy is `measured -
 * expected`, or under "at-most" the overrun `max(0, measured - expected)`, and the status is
 * `holds` exactly when it is zero.
 */
function invariantAmounts(payload: object, path: string, minorVersion: number): void {
  const keys = ['measured', 'expected', 'discrepancy'] as const;
  const units = new Set<string>();
  const values: bigint[] = [];
  let kinds = 0;
  for (const key of keys) {
    const value: unknown = Reflect.get(payload, key);
    const at = ERROR_TEXT ? `${path}/payload/${key}` : '';
    if (isRecord(value) && !Object.hasOwn(value, 'minor')) {
      const { qty, unit } = value;
      if (typeof qty !== 'string' || qty.length > INT_STRING_MAX || !INT_STRING.test(qty)) {
        throw fail(
          'invalid-trace',
          ERROR_TEXT ? 'a quantity must be { qty: integer string, unit }' : '',
          at,
        );
      }
      units.add(slug(unit, ERROR_TEXT ? `${at}/unit` : ''));
      values.push(BigInt(qty));
      kinds |= 2;
    } else {
      wireMoney(value, at);
      // wireMoney() has checked that minor is a canonical integer string.
      values.push(BigInt(String(Reflect.get(value as object, 'minor'))));
      kinds |= 1;
    }
  }
  if (kinds === 3) {
    throw fail(
      'invalid-trace',
      ERROR_TEXT ? 'invariant amounts must be all money or all quantities' : '',
      path,
    );
  }
  if (units.size > 1) {
    throw fail('invalid-trace', ERROR_TEXT ? 'invariant quantities must share one unit' : '', path);
  }
  if (kinds === 2 && minorVersion < QUANTITY_AMOUNTS_MINOR) {
    throw fail(
      'invalid-trace',
      ERROR_TEXT
        ? `quantity amounts need trace version 1.${String(QUANTITY_AMOUNTS_MINOR)} or later`
        : '',
      path,
    );
  }
  const bound: unknown = Reflect.get(payload, 'bound');
  if (bound !== undefined) {
    if (bound !== 'exact' && bound !== 'at-most') {
      throw fail(
        'invalid-trace',
        ERROR_TEXT ? 'bound must be "exact" or "at-most"' : '',
        ERROR_TEXT ? `${path}/payload/bound` : '',
      );
    }
    if (minorVersion < AT_MOST_BOUND_MINOR) {
      throw fail(
        'invalid-trace',
        ERROR_TEXT ? `bound needs trace version 1.${String(AT_MOST_BOUND_MINOR)} or later` : '',
        ERROR_TEXT ? `${path}/payload/bound` : '',
      );
    }
    if (bound === 'at-most' && kinds !== 2) {
      throw fail(
        'invalid-trace',
        ERROR_TEXT ? 'bound "at-most" applies to quantity amounts only' : '',
        ERROR_TEXT ? `${path}/payload/bound` : '',
      );
    }
  }
  const [measured = 0n, expected = 0n, discrepancy = 0n] = values;
  const diff = measured - expected;
  const want = bound === 'at-most' ? (diff > 0n ? diff : 0n) : diff;
  if (discrepancy !== want) {
    throw fail(
      'invalid-trace',
      ERROR_TEXT
        ? bound === 'at-most'
          ? 'under bound "at-most", discrepancy must be the overrun of measured over expected'
          : 'discrepancy must equal measured minus expected'
        : '',
      ERROR_TEXT ? `${path}/payload/discrepancy` : '',
    );
  }
  const status: unknown = Reflect.get(payload, 'status');
  if (status !== 'holds' && status !== 'violated') {
    throw fail(
      'invalid-trace',
      ERROR_TEXT ? 'status must be "holds" or "violated"' : '',
      ERROR_TEXT ? `${path}/payload/status` : '',
    );
  }
  if ((status === 'holds') !== (discrepancy === 0n)) {
    throw fail(
      'invalid-trace',
      ERROR_TEXT ? `status ${status} disagrees with discrepancy ${discrepancy.toString()}` : '',
      ERROR_TEXT ? `${path}/payload/status` : '',
    );
  }
}

/**
 * LIVE_MESSAGES_MAX: count the messages live at each seq. A message is live from its send to the
 * last event that refers to it, and to the end of the run while its packet rests in flight.
 */
function checkLiveMessages(messages: ReadonlyMap<string, MessageIndex>, events: number): void {
  const delta = new Array<number>(events + 1).fill(0);
  for (const m of messages.values()) {
    const until = m.endKind === null ? events : m.lastSeq + 1;
    delta[m.sendSeq] = (delta[m.sendSeq] ?? 0) + 1;
    delta[until] = (delta[until] ?? 0) - 1;
  }
  let live = 0;
  for (const [seq, d] of delta.entries()) {
    live += d;
    if (live > LIVE_MESSAGES_MAX) {
      throw fail(
        'scale-limit',
        ERROR_TEXT ? `at most ${String(LIVE_MESSAGES_MAX)} messages may be live at once` : '',
        ERROR_TEXT ? `/events/${String(seq)}` : '',
      );
    }
  }
}

/** Parse `major.minor`, refusing a major version this player does not know. */
export function parseVersion(version: unknown): { major: number; minorVersion: number } {
  const m =
    typeof version === 'string' ? /^(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})$/.exec(version) : null;
  if (!m)
    throw fail(
      'invalid-version',
      ERROR_TEXT ? 'schema_version must be "major.minor"' : '',
      '/schema_version',
    );
  const major = Number(m[1]);
  const minorVersion = Number(m[2]);
  if (major !== TRACE_SCHEMA_MAJOR) {
    throw fail(
      'unsupported-version',
      ERROR_TEXT
        ? `trace major version ${String(major)} is not supported (this player reads ${String(TRACE_SCHEMA_MAJOR)}.x)`
        : '',
      '/schema_version',
    );
  }
  return { major, minorVersion };
}

/**
 * Check a parsed trace and index its messages. A trace of a newer minor version may carry event
 * kinds this player does not know: they are skipped (trace-contract.md, "Versioning and
 * migration"; K-4). At a minor version this player knows, an unknown kind is `unknown-event-kind`.
 */
export function checkTrace(trace: Trace, progress?: { seq: number }): CheckedTrace {
  if (typeof trace !== 'object' || (trace as unknown) === null) {
    throw fail('invalid-call', ERROR_TEXT ? 'a trace must be an object' : '', '');
  }
  const version = parseVersion(trace.schema_version);
  const tolerant = version.minorVersion > TRACE_SCHEMA_MINOR;
  const lists: readonly unknown[] = [trace.actors, trace.edges, trace.events];
  if (!lists.every((list) => Array.isArray(list))) {
    throw fail(
      'invalid-call',
      ERROR_TEXT ? 'a trace needs actors, edges and events arrays' : '',
      '',
    );
  }
  if (trace.actors.length > ACTORS_MAX) {
    throw fail(
      'scale-limit',
      ERROR_TEXT ? `a trace has at most ${String(ACTORS_MAX)} actors` : '',
      '/actors',
    );
  }
  if (trace.edges.length > EDGES_TRACE_MAX) {
    throw fail(
      'scale-limit',
      ERROR_TEXT ? `a trace has at most ${String(EDGES_TRACE_MAX)} edges` : '',
      '/edges',
    );
  }
  if (trace.events.length > EVENTS_MAX) {
    throw fail(
      'scale-limit',
      ERROR_TEXT ? `a trace has at most ${String(EVENTS_MAX)} events` : '',
      '/events',
    );
  }
  for (const [i, a] of trace.actors.entries()) {
    if (!isRecord(a))
      throw fail(
        'invalid-trace',
        ERROR_TEXT ? 'an actor must be an object' : '',
        ERROR_TEXT ? `/actors/${String(i)}` : '',
      );
    slug(a.id, ERROR_TEXT ? `/actors/${String(i)}/id` : '');
  }
  for (const [i, e] of trace.edges.entries()) {
    if (!isRecord(e))
      throw fail(
        'invalid-trace',
        ERROR_TEXT ? 'an edge must be an object' : '',
        ERROR_TEXT ? `/edges/${String(i)}` : '',
      );
    for (const f of ['id', 'from', 'to'] as const)
      slug(e[f], ERROR_TEXT ? `/edges/${String(i)}/${f}` : '');
  }
  const actors = new Set(trace.actors.map((a) => a.id));
  const edges = new Map(trace.edges.map((e) => [e.id, e]));
  for (const [i, e] of trace.edges.entries()) {
    if (!actors.has(e.from) || !actors.has(e.to)) {
      throw fail(
        'unknown-reference',
        ERROR_TEXT ? `edge ${idText(e.id)} joins an undeclared actor` : '',
        ERROR_TEXT ? `/edges/${String(i)}` : '',
      );
    }
  }
  const unknown: boolean[] = [];
  const messages = new Map<string, MessageIndex>();
  const received = new Map<string, number>();
  const redeliveries = new Set<number>();
  let lastT = 0;
  const invariants = new Set<string>();
  // ROW_FIELDS_MAX: the distinct fields of each row, by actor, table and key.
  const rowFields = new Map<string, Set<string>>();
  const rowFirst = new Map<string, number>();
  const rowOf = (actor: string, table: string, key: string) => {
    const id = rowKey(actor, table, key);
    if (!rowFirst.has(id)) rowFirst.set(id, currentSeq);
    return id;
  };
  const touch = (msg: string, seq: number) => {
    const m = messages.get(msg);
    if (m && seq > m.lastSeq) messages.set(msg, { ...m, lastSeq: seq });
  };
  let currentSeq = 0;
  for (const [i, raw] of trace.events.entries()) {
    currentSeq = i;
    if (progress) progress.seq = i;
    const path = ERROR_TEXT ? `/events/${String(i)}` : '';
    const shape: unknown = raw;
    if (!isRecord(shape)) {
      throw fail('invalid-trace', ERROR_TEXT ? 'an event must be an object' : '', path);
    }
    if (typeof Reflect.get(shape, 'kind') !== 'string') {
      throw fail(
        'invalid-trace',
        ERROR_TEXT ? 'an event kind must be a string' : '',
        ERROR_TEXT ? `${path}/kind` : '',
      );
    }
    const event: TraceEvent = raw;
    if (event.seq !== i)
      throw fail(
        'event-order',
        ERROR_TEXT ? `seq ${String(event.seq)}, expected ${String(i)}` : '',
        ERROR_TEXT ? `${path}/seq` : '',
      );
    if (!Number.isSafeInteger(event.t) || event.t < lastT) {
      throw fail(
        'event-order',
        ERROR_TEXT ? `t ${String(event.t)} goes backwards or is not an integer` : '',
        ERROR_TEXT ? `${path}/t` : '',
      );
    }
    lastT = event.t;
    const kind: string = event.kind;
    if (!KNOWN_KINDS.has(kind)) {
      if (!tolerant) {
        throw fail(
          'unknown-event-kind',
          ERROR_TEXT ? `unknown event kind ${idText(kind)} in a ${trace.schema_version} trace` : '',
          ERROR_TEXT ? `${path}/kind` : '',
        );
      }
      unknown.push(true);
      continue;
    }
    unknown.push(false);
    const payload: unknown = Reflect.get(event, 'payload');
    if (!isRecord(payload)) {
      throw fail(
        'invalid-trace',
        ERROR_TEXT ? 'an event payload must be an object' : '',
        ERROR_TEXT ? `${path}/payload` : '',
      );
    }
    const actor: string | undefined = 'actor' in event ? event.actor : undefined;
    if (actor !== undefined) slug(actor, ERROR_TEXT ? `${path}/actor` : '');
    // Only the kinds whose 1.0 schema has these fields: a later minor may add them elsewhere (K-4).
    if (event.kind === 'send' || event.kind === 'receive' || event.kind === 'drop') {
      slug(event.edge, ERROR_TEXT ? `${path}/edge` : '');
    }
    if (
      event.kind === 'send' ||
      event.kind === 'receive' ||
      event.kind === 'drop' ||
      event.kind === 'timeout'
    ) {
      slug(event.payload.msg, ERROR_TEXT ? `${path}/payload/msg` : '');
    }
    if (actor !== undefined && !actors.has(actor)) {
      throw fail(
        'unknown-reference',
        ERROR_TEXT ? `unknown actor ${idText(actor)}` : '',
        ERROR_TEXT ? `${path}/actor` : '',
      );
    }
    switch (event.kind) {
      case 'send': {
        const edge = edges.get(event.edge);
        if (!edge)
          throw fail(
            'unknown-reference',
            ERROR_TEXT ? `unknown edge ${idText(event.edge)}` : '',
            ERROR_TEXT ? `${path}/edge` : '',
          );
        if (edge.from !== event.actor) {
          throw fail(
            'unknown-reference',
            ERROR_TEXT ? `send on ${idText(edge.id)} must start at ${idText(edge.from)}` : '',
            path,
          );
        }
        if (messages.has(event.payload.msg)) {
          throw fail(
            'unknown-reference',
            ERROR_TEXT ? `message ${idText(event.payload.msg)} is sent twice` : '',
            path,
          );
        }
        if (event.payload.amount !== undefined)
          wireMoney(event.payload.amount, ERROR_TEXT ? `${path}/payload/amount` : '');
        messages.set(event.payload.msg, {
          msg: event.payload.msg,
          edge: edge.id,
          sendSeq: event.seq,
          sendT: event.t,
          endSeq: null,
          endT: null,
          endKind: null,
          delayedBy: 0,
          lastSeq: event.seq,
        });
        break;
      }
      case 'receive':
      case 'drop': {
        const sent = messages.get(event.payload.msg);
        if (!sent || sent.edge !== event.edge) {
          throw fail(
            'unknown-reference',
            ERROR_TEXT
              ? `message ${idText(event.payload.msg)} was not sent on ${idText(event.edge)}`
              : '',
            path,
          );
        }
        if (event.kind === 'receive') {
          const edge = edges.get(event.edge);
          if (edge?.to !== event.actor) {
            throw fail(
              'unknown-reference',
              ERROR_TEXT
                ? `receive on ${idText(event.edge)} must end at ${idText(edge?.to ?? '?')}`
                : '',
              path,
            );
          }
          const count = received.get(sent.msg) ?? 0;
          received.set(sent.msg, count + 1);
          touch(sent.msg, event.seq);
          if (count > 0) {
            redeliveries.add(event.seq);
            break;
          }
        }
        touch(sent.msg, event.seq);
        const current = messages.get(sent.msg) ?? sent;
        if (current.endSeq === null) {
          messages.set(sent.msg, {
            ...current,
            endSeq: event.seq,
            endT: event.t,
            endKind: event.kind,
            delayedBy: event.kind === 'receive' ? (event.payload.delayed_by ?? 0) : 0,
          });
        }
        break;
      }
      case 'timeout':
        if (!messages.has(event.payload.msg)) {
          throw fail(
            'unknown-reference',
            ERROR_TEXT ? `timeout for unsent message ${idText(event.payload.msg)}` : '',
            path,
          );
        }
        touch(event.payload.msg, event.seq);
        break;
      case 'row-insert': {
        slug(event.payload.table, ERROR_TEXT ? `${path}/payload/table` : '');
        text(event.payload.key, ERROR_TEXT ? `${path}/payload/key` : '');
        const row: unknown = event.payload.row;
        if (!isRecord(row))
          throw fail(
            'invalid-trace',
            ERROR_TEXT ? 'a row must be an object' : '',
            ERROR_TEXT ? `${path}/payload/row` : '',
          );
        const fields = Object.keys(row);
        if (fields.length > ROW_FIELDS_MAX) {
          throw fail(
            'scale-limit',
            ERROR_TEXT ? `a row has at most ${String(ROW_FIELDS_MAX)} fields` : '',
            ERROR_TEXT ? `${path}/payload/row` : '',
          );
        }
        for (const field of fields)
          slug(field, ERROR_TEXT ? `${path}/payload/row/${pointerToken(field)}` : '');
        rowFields.set(rowOf(event.actor, event.payload.table, event.payload.key), new Set(fields));
        for (const [field, value] of Object.entries(row)) {
          if (typeof value === 'object' && value !== null && Object.hasOwn(value, 'minor')) {
            wireMoney(value, ERROR_TEXT ? `${path}/payload/row/${pointerToken(field)}` : '');
          }
        }
        break;
      }
      case 'row-update': {
        slug(event.payload.table, ERROR_TEXT ? `${path}/payload/table` : '');
        text(event.payload.key, ERROR_TEXT ? `${path}/payload/key` : '');
        const changes: unknown = event.payload.changes;
        if (!Array.isArray(changes) || changes.length === 0) {
          throw fail(
            'invalid-trace',
            ERROR_TEXT ? 'a row-update needs 1 or more changes' : '',
            ERROR_TEXT ? `${path}/payload/changes` : '',
          );
        }
        if (changes.length > CHANGES_MAX) {
          throw fail(
            'scale-limit',
            ERROR_TEXT ? `a row-update changes at most ${String(CHANGES_MAX)} fields` : '',
            ERROR_TEXT ? `${path}/payload/changes` : '',
          );
        }
        const id = rowOf(event.actor, event.payload.table, event.payload.key);
        const fields = rowFields.get(id) ?? new Set<string>();
        rowFields.set(id, fields);
        for (const [n, change] of event.payload.changes.entries()) {
          if (!isRecord(change)) {
            throw fail(
              'invalid-trace',
              ERROR_TEXT ? 'a change must be an object' : '',
              ERROR_TEXT ? `${path}/payload/changes/${String(n)}` : '',
            );
          }
          slug(change.field, ERROR_TEXT ? `${path}/payload/changes/${String(n)}/field` : '');
          fields.add(change.field);
          if (fields.size > ROW_FIELDS_MAX) {
            throw fail(
              'scale-limit',
              ERROR_TEXT ? `a row has at most ${String(ROW_FIELDS_MAX)} distinct fields` : '',
              ERROR_TEXT ? `${path}/payload/changes/${String(n)}/field` : '',
            );
          }
          for (const side of ['from', 'to'] as const) {
            const value = change[side];
            if (typeof value === 'object' && value !== null && Object.hasOwn(value, 'minor')) {
              wireMoney(value, ERROR_TEXT ? `${path}/payload/changes/${String(n)}/${side}` : '');
            }
          }
        }
        break;
      }
      case 'post-entry':
        slug(event.payload.account, ERROR_TEXT ? `${path}/payload/account` : '');
        wireMoney(event.payload.amount, ERROR_TEXT ? `${path}/payload/amount` : '');
        break;
      case 'invariant':
        invariants.add(event.payload.id);
        if (invariants.size > INVARIANTS_MAX) {
          throw fail(
            'scale-limit',
            ERROR_TEXT ? `a trace has at most ${String(INVARIANTS_MAX)} invariants` : '',
            ERROR_TEXT ? `${path}/payload/id` : '',
          );
        }
        invariantAmounts(event.payload, path, version.minorVersion);
        break;
      case 'state':
        slug(event.payload.to, ERROR_TEXT ? `${path}/payload/to` : '');
        break;
      case 'marker':
        break;
    }
  }
  checkLiveMessages(messages, trace.events.length);
  return {
    trace,
    version,
    unknown,
    messages,
    redeliveries,
    rowFirst,
    reversals: reversalSeqs(trace.events),
  };
}
