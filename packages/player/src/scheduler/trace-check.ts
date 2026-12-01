// The checks the scheduler needs before it can trust a trace. This is not the full contract
// checker (tools/contracts/validate.mjs; the player's loader in P0-29 applies all of it): it is
// the subset whose failure would make the timeline or the scene wrong, each reported as a typed
// PlayerError instead of a crash. It also indexes each message's send and end.
import { PlayerError } from '../errors.ts';
import { parseMoney, type Money } from '../money.ts';
import { EVENT_KINDS, TRACE_SCHEMA_MAJOR, type Trace, type TraceEvent } from '../types/index.ts';

/** The newest minor version of trace contract 1 that this player knows. */
export const TRACE_SCHEMA_MINOR = 0;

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
}

function fail(code: ConstructorParameters<typeof PlayerError>[0], message: string, path: string) {
  return new PlayerError(code, message, path);
}

function money(value: unknown, path: string): Money {
  if (typeof value !== 'object' || value === null) {
    throw fail('invalid-money', 'an amount must be { minor, currency }', path);
  }
  const minor: unknown = Reflect.get(value, 'minor');
  const currency: unknown = Reflect.get(value, 'currency');
  if (typeof minor !== 'string' || typeof currency !== 'string') {
    throw fail('invalid-money', 'an amount must be { minor: string, currency: string }', path);
  }
  try {
    return parseMoney(minor, currency);
  } catch (e) {
    throw fail('invalid-money', e instanceof Error ? e.message : 'invalid amount', path);
  }
}

/** Parse an amount from the wire into the player's Money, or throw `invalid-money`. */
export function wireMoney(value: unknown, path: string): Money {
  return money(value, path);
}

/** Parse `major.minor`, refusing a major version this player does not know. */
export function parseVersion(version: unknown): { major: number; minorVersion: number } {
  const m =
    typeof version === 'string' ? /^(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})$/.exec(version) : null;
  if (!m) throw fail('invalid-version', 'schema_version must be "major.minor"', '/schema_version');
  const major = Number(m[1]);
  const minorVersion = Number(m[2]);
  if (major !== TRACE_SCHEMA_MAJOR) {
    throw fail(
      'unsupported-version',
      `trace major version ${String(major)} is not supported (this player reads ${String(TRACE_SCHEMA_MAJOR)}.x)`,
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
export function checkTrace(trace: Trace): CheckedTrace {
  if (typeof trace !== 'object' || (trace as unknown) === null) {
    throw fail('invalid-call', 'a trace must be an object', '');
  }
  const version = parseVersion(trace.schema_version);
  const tolerant = version.minorVersion > TRACE_SCHEMA_MINOR;
  const lists: readonly unknown[] = [trace.actors, trace.edges, trace.events];
  if (!lists.every((list) => Array.isArray(list))) {
    throw fail('invalid-call', 'a trace needs actors, edges and events arrays', '');
  }
  const actors = new Set(trace.actors.map((a) => a.id));
  const edges = new Map(trace.edges.map((e) => [e.id, e]));
  for (const [i, e] of trace.edges.entries()) {
    if (!actors.has(e.from) || !actors.has(e.to)) {
      throw fail(
        'unknown-reference',
        `edge ${e.id} joins an undeclared actor`,
        `/edges/${String(i)}`,
      );
    }
  }
  const unknown: boolean[] = [];
  const messages = new Map<string, MessageIndex>();
  const received = new Map<string, number>();
  const redeliveries = new Set<number>();
  let lastT = 0;
  for (const [i, raw] of trace.events.entries()) {
    const path = `/events/${String(i)}`;
    const event: TraceEvent = raw;
    if (event.seq !== i)
      throw fail('event-order', `seq ${String(event.seq)}, expected ${String(i)}`, `${path}/seq`);
    if (!Number.isSafeInteger(event.t) || event.t < lastT) {
      throw fail(
        'event-order',
        `t ${String(event.t)} goes backwards or is not an integer`,
        `${path}/t`,
      );
    }
    lastT = event.t;
    const kind: string = event.kind;
    if (!KNOWN_KINDS.has(kind)) {
      if (!tolerant) {
        throw fail(
          'unknown-event-kind',
          `unknown event kind ${JSON.stringify(kind.slice(0, 64))} in a ${trace.schema_version} trace`,
          `${path}/kind`,
        );
      }
      unknown.push(true);
      continue;
    }
    unknown.push(false);
    const actor: string | undefined = 'actor' in event ? event.actor : undefined;
    if (actor !== undefined && !actors.has(actor)) {
      throw fail('unknown-reference', `unknown actor ${actor}`, `${path}/actor`);
    }
    switch (event.kind) {
      case 'send': {
        const edge = edges.get(event.edge);
        if (!edge) throw fail('unknown-reference', `unknown edge ${event.edge}`, `${path}/edge`);
        if (edge.from !== event.actor) {
          throw fail('unknown-reference', `send on ${edge.id} must start at ${edge.from}`, path);
        }
        if (messages.has(event.payload.msg)) {
          throw fail('unknown-reference', `message ${event.payload.msg} is sent twice`, path);
        }
        if (event.payload.amount !== undefined)
          money(event.payload.amount, `${path}/payload/amount`);
        messages.set(event.payload.msg, {
          msg: event.payload.msg,
          edge: edge.id,
          sendSeq: event.seq,
          sendT: event.t,
          endSeq: null,
          endT: null,
          endKind: null,
          delayedBy: 0,
        });
        break;
      }
      case 'receive':
      case 'drop': {
        const sent = messages.get(event.payload.msg);
        if (!sent || sent.edge !== event.edge) {
          throw fail(
            'unknown-reference',
            `message ${event.payload.msg} was not sent on ${event.edge}`,
            path,
          );
        }
        if (event.kind === 'receive') {
          const edge = edges.get(event.edge);
          if (edge?.to !== event.actor) {
            throw fail(
              'unknown-reference',
              `receive on ${event.edge} must end at ${edge?.to ?? '?'}`,
              path,
            );
          }
          const count = received.get(sent.msg) ?? 0;
          received.set(sent.msg, count + 1);
          if (count > 0) {
            redeliveries.add(event.seq);
            break;
          }
        }
        if (sent.endSeq === null) {
          messages.set(sent.msg, {
            ...sent,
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
          throw fail('unknown-reference', `timeout for unsent message ${event.payload.msg}`, path);
        }
        break;
      case 'row-insert':
        for (const [field, value] of Object.entries(event.payload.row)) {
          if (typeof value === 'object' && value !== null && Object.hasOwn(value, 'minor')) {
            money(value, `${path}/payload/row/${field}`);
          }
        }
        break;
      case 'row-update':
        for (const [n, change] of event.payload.changes.entries()) {
          for (const side of ['from', 'to'] as const) {
            const value = change[side];
            if (typeof value === 'object' && value !== null && Object.hasOwn(value, 'minor')) {
              money(value, `${path}/payload/changes/${String(n)}/${side}`);
            }
          }
        }
        break;
      case 'post-entry':
        money(event.payload.amount, `${path}/payload/amount`);
        break;
      case 'invariant':
        money(event.payload.measured, `${path}/payload/measured`);
        money(event.payload.expected, `${path}/payload/expected`);
        money(event.payload.discrepancy, `${path}/payload/discrepancy`);
        break;
      case 'state':
      case 'marker':
        break;
    }
  }
  return { trace, version, unknown, messages, redeliveries };
}
