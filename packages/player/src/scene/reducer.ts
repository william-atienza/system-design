// The scene reducer: scene state at any point is a pure function of the trace prefix and the
// step boundaries (K-2). Seek, replay, the Node prerender (P0-21) and the transcript (P0-28) all
// use these functions, so they cannot drift. The functions never mutate their input.
import { parseMoney, type Money } from '../money.ts';
import { wireMoney } from '../scheduler/trace-check.ts';
import type { EdgeStyle, TraceEvent, Value } from '../types/index.ts';
import type {
  CellValue,
  EdgeState,
  EntryLine,
  MessageInfo,
  NodeState,
  PacketShape,
  PacketState,
  RowState,
  SceneSpec,
  SceneState,
} from './types.ts';
import { isCompensatingOp, isVoidWord, packetLabel, roleOfWord } from './vocabulary.ts';

/** Lookups the reducer needs from the static scene. */
export interface SceneIndex {
  readonly edges: ReadonlyMap<
    string,
    { readonly from: string; readonly to: string; readonly style: EdgeStyle }
  >;
}

export function sceneIndex(spec: SceneSpec): SceneIndex {
  return { edges: new Map(spec.edges.map((e) => [e.id, e])) };
}

/** The scene before any event: all nodes, edges and zones, with no state (PERF-6). */
export function initialScene(spec: SceneSpec): SceneState {
  const nodes = new Map<string, NodeState>(spec.nodes.map((n) => [n.id, { chip: null }]));
  const edges = new Map<string, EdgeState>(spec.edges.map((e) => [e.id, { badge: null }]));
  const rows = new Map<string, readonly RowState[]>();
  const journal = new Map<string, readonly EntryLine[]>();
  for (const n of spec.nodes) {
    if (n.kind === 'store') rows.set(n.id, []);
    if (n.kind === 'ledger') journal.set(n.id, []);
  }
  return {
    applied: 0,
    step: -1,
    nodes,
    edges,
    packets: new Map(),
    rows,
    journal,
    invariants: new Map(),
    lit: new Set(),
    skipped: [],
    messages: new Map(),
    open: new Map(),
  };
}

function withEntry<K, V>(map: ReadonlyMap<K, V>, key: K, value: V): Map<K, V> {
  const next = new Map(map);
  next.set(key, value);
  return next;
}

function without<K, V>(map: ReadonlyMap<K, V>, key: K): Map<K, V> {
  const next = new Map(map);
  next.delete(key);
  return next;
}

function lightUp(lit: ReadonlySet<string>, ...ids: string[]): ReadonlySet<string> {
  if (ids.every((id) => lit.has(id))) return lit;
  return new Set([...lit, ...ids]);
}

/**
 * Start step `index`: clear what lasts one step only. Nothing is lit, dropped packets leave,
 * edge badges clear, and row and journal gutter glyphs clear (NEP-15).
 */
export function beginStep(state: SceneState, index: number): SceneState {
  const packets = new Map([...state.packets].filter(([, p]) => p.form !== 'failed'));
  const edges = new Map(
    [...state.edges].map(([id, e]) => [id, e.badge === null ? e : { badge: null }]),
  );
  const rows = new Map(
    [...state.rows].map(([id, list]) => [
      id,
      list.map((r) => (r.glyph === null ? r : { ...r, glyph: null })),
    ]),
  );
  const journal = new Map(
    [...state.journal].map(([id, list]) => [
      id,
      list.map((l) => (l.fresh ? { ...l, fresh: false } : l)),
    ]),
  );
  return { ...state, step: index, lit: new Set(), packets, edges, rows, journal };
}

/** A field value from the wire, with money parsed (an object with `minor` is money). */
export function cellValue(value: Value, path: string): CellValue {
  if (value === null) return { type: 'null' };
  if (typeof value === 'string') return { type: 'text', text: value };
  if (typeof value === 'boolean') return { type: 'boolean', value };
  if (Object.hasOwn(value, 'minor')) return { type: 'money', money: wireMoney(value, path) };
  if (Object.hasOwn(value, 'rate')) return { type: 'rate', rate: (value as { rate: string }).rate };
  const q = value as { qty: string; unit: string };
  return { type: 'quantity', qty: q.qty, unit: q.unit };
}

function sameMoney(a: Money, b: Money): boolean {
  return a.currency === b.currency && a.minor === b.minor;
}

/** K-15: the open-request count key for actor `x` answering actor `y`. */
function pair(x: string, y: string): string {
  return `${x}\u0000${y}`;
}

function shapeOf(state: SceneState, style: EdgeStyle, from: string, to: string): PacketShape {
  if (style !== 'sync') return 'event';
  return (state.open.get(pair(from, to)) ?? 0) > 0 ? 'response' : 'request';
}

function packetOf(info: MessageInfo, id: string): PacketState {
  return {
    id,
    msg: info.msg,
    edge: info.edge,
    op: info.op,
    label: packetLabel(info.op),
    shape: info.shape,
    role: info.role,
    ghost: info.ghost,
    place: 'mid',
    form: 'flight',
    amount: info.amount,
    key: info.key,
    attempt: info.attempt,
    injected: info.injected,
  };
}

/**
 * Apply one event. `index` is the scene's edge lookup; `unknown` is true for an event of a kind
 * this player does not know, which changes nothing but the skipped list (K-4).
 */
export function reduceEvent(
  state: SceneState,
  event: TraceEvent,
  index: SceneIndex,
  unknown = false,
): SceneState {
  const applied = event.seq + 1;
  const path = `/events/${String(event.seq)}`;
  if (unknown) return { ...state, applied, skipped: [...state.skipped, event.seq] };
  switch (event.kind) {
    case 'send': {
      const edge = index.edges.get(event.edge);
      const from = edge?.from ?? event.actor;
      const to = edge?.to ?? '';
      const { style = 'sync' } = edge ?? {};
      const shape = shapeOf(state, style, from, to);
      const p = event.payload;
      const info: MessageInfo = {
        msg: p.msg,
        edge: event.edge,
        op: p.op,
        shape,
        role: isCompensatingOp(p.op) ? 'compensating' : 'in-flight',
        ghost: p.duplicate_of !== undefined,
        amount: p.amount ? parseMoney(p.amount.minor, p.amount.currency) : null,
        key: p.key ?? null,
        attempt: p.attempt ?? null,
        injected: p.injected === true,
        received: 0,
      };
      const open =
        shape === 'response'
          ? withEntry(state.open, pair(from, to), (state.open.get(pair(from, to)) ?? 1) - 1)
          : state.open;
      return {
        ...state,
        applied,
        messages: withEntry(state.messages, p.msg, info),
        packets: withEntry(state.packets, p.msg, packetOf(info, p.msg)),
        open,
        lit: lightUp(state.lit, `node:${from}`, `edge:${event.edge}`, `packet:${p.msg}`),
      };
    }
    case 'receive': {
      const info = state.messages.get(event.payload.msg);
      if (!info) return { ...state, applied };
      const edge = index.edges.get(event.edge);
      const received = info.received + 1;
      const id = info.received === 0 ? info.msg : `${info.msg}#${String(received)}`;
      // K-17: every delivery on a sync edge, redeliveries included, opens a request.
      const { style = 'sync' } = edge ?? {};
      const back = edge ? pair(edge.to, edge.from) : null;
      const open =
        style === 'sync' && back !== null
          ? withEntry(state.open, back, (state.open.get(back) ?? 0) + 1)
          : state.open;
      return {
        ...state,
        applied,
        messages: withEntry(state.messages, info.msg, { ...info, received }),
        packets: without(state.packets, info.msg),
        open,
        lit: lightUp(state.lit, `node:${event.actor}`, `edge:${event.edge}`, `packet:${id}`),
      };
    }
    case 'drop': {
      const packet = state.packets.get(event.payload.msg);
      const packets = packet
        ? withEntry(state.packets, packet.id, {
            ...packet,
            place: 'mid' as const,
            form: 'failed' as const,
          })
        : state.packets;
      return {
        ...state,
        applied,
        packets,
        edges: withEntry(state.edges, event.edge, { badge: 'cross' }),
        lit: lightUp(state.lit, `edge:${event.edge}`, `packet:${event.payload.msg}`),
      };
    }
    case 'timeout': {
      const info = state.messages.get(event.payload.msg);
      const chip = {
        word: 'timeout',
        role: 'waiting' as const,
        key: null,
        ref: null,
        fault: false,
      };
      let next: SceneState = {
        ...state,
        applied,
        nodes: withEntry(state.nodes, event.actor, { chip }),
      };
      const ids = [`node:${event.actor}`];
      if (info && state.edges.has(info.edge)) {
        next = { ...next, edges: withEntry(next.edges, info.edge, { badge: 'hourglass' }) };
        ids.push(`edge:${info.edge}`);
      }
      return { ...next, lit: lightUp(state.lit, ...ids) };
    }
    case 'state': {
      const p = event.payload;
      const chip = {
        word: p.to,
        role: roleOfWord(p.to),
        key: p.key ?? null,
        ref: p.ref ?? null,
        fault: p.cause === 'fault',
      };
      return {
        ...state,
        applied,
        nodes: withEntry(state.nodes, event.actor, { chip }),
        lit: lightUp(state.lit, `node:${event.actor}`),
      };
    }
    case 'row-insert': {
      const p = event.payload;
      const fields = Object.entries(p.row).map(
        ([field, value]) => [field, cellValue(value, `${path}/payload/row/${field}`)] as const,
      );
      const row: RowState = { table: p.table, key: p.key, fields, struck: false, glyph: 'tick' };
      return {
        ...state,
        applied,
        rows: withEntry(state.rows, event.actor, [...(state.rows.get(event.actor) ?? []), row]),
        lit: lightUp(state.lit, `node:${event.actor}`),
      };
    }
    case 'row-update': {
      const p = event.payload;
      const list = state.rows.get(event.actor) ?? [];
      let at = -1;
      list.forEach((r, n) => {
        if (r.table === p.table && r.key === p.key) at = n;
      });
      const old: RowState = list[at] ?? {
        table: p.table,
        key: p.key,
        fields: [],
        struck: false,
        glyph: null,
      };
      const fields = [...old.fields];
      let struck = old.struck;
      for (const [n, change] of p.changes.entries()) {
        const value = cellValue(change.to, `${path}/payload/changes/${String(n)}/to`);
        const i = fields.findIndex(([f]) => f === change.field);
        if (i >= 0) fields[i] = [change.field, value];
        else fields.push([change.field, value]);
        if (typeof change.to === 'string' && isVoidWord(change.to)) struck = true;
      }
      const row: RowState = { ...old, fields, struck, glyph: struck ? 'cross' : 'tick' };
      const next = at >= 0 ? list.map((r, n) => (n === at ? row : r)) : [...list, row];
      return {
        ...state,
        applied,
        rows: withEntry(state.rows, event.actor, next),
        lit: lightUp(state.lit, `node:${event.actor}`),
      };
    }
    case 'post-entry': {
      const p = event.payload;
      const amount = wireMoney(p.amount, `${path}/payload/amount`);
      const legs = state.journal.get(event.actor) ?? [];
      // MON-16: a leg reverses an earlier leg of another entry with the same transfer, account
      // and amount on the opposite side.
      const reversal = legs.some(
        (l) =>
          l.entry !== p.entry &&
          l.transfer === p.transfer &&
          l.account === p.account &&
          l.side !== p.side &&
          sameMoney(l.amount, amount),
      );
      const line: EntryLine = {
        seq: event.seq,
        entry: p.entry,
        transfer: p.transfer,
        account: p.account,
        side: p.side,
        amount,
        reversal,
        fresh: true,
      };
      return {
        ...state,
        applied,
        journal: withEntry(state.journal, event.actor, [...legs, line]),
        lit: lightUp(state.lit, `node:${event.actor}`),
      };
    }
    case 'invariant': {
      const p = event.payload;
      const prev = state.invariants.get(p.id);
      const violatedAtStep = prev?.violatedAtStep ?? (p.status === 'violated' ? state.step : null);
      return {
        ...state,
        applied,
        invariants: withEntry(state.invariants, p.id, {
          status: p.status,
          measured: wireMoney(p.measured, `${path}/payload/measured`),
          expected: wireMoney(p.expected, `${path}/payload/expected`),
          discrepancy: wireMoney(p.discrepancy, `${path}/payload/discrepancy`),
          violatedAtStep,
        }),
      };
    }
    case 'marker':
      return { ...state, applied };
  }
}

/** K-5: true when an invariant event repeats the cell's current status and measured value. */
export function invariantUnchanged(state: SceneState, event: TraceEvent): boolean {
  if (event.kind !== 'invariant') return false;
  const prev = state.invariants.get(event.payload.id);
  if (!prev) return false;
  const measured = wireMoney(
    event.payload.measured,
    `/events/${String(event.seq)}/payload/measured`,
  );
  return prev.status === event.payload.status && sameMoney(prev.measured, measured);
}
