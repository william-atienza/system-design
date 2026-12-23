// The scene reducer: scene state at any point is a pure function of the trace prefix and the
// step boundaries (K-2). Seek, replay, the Node prerender (P0-21) and the transcript (P0-28) all
// use these functions, so they cannot drift. `reduceEvent` and `beginStep` never mutate their
// input. Inside a step the scheduler and `applyStep` use `thaw`, `applyEvent` and `freeze`
// instead, so a step costs time linear in its events and a scene's size stays bounded by what
// it can show (ROWS_KEPT rows per store, live messages only), not by the trace's length.
import { ERROR_TEXT, pointerToken } from '../errors.ts';
import { parseMoney, type Money } from '../money.ts';
import { rowKey, wireMoney } from '../scheduler/trace-check.ts';
import type { EdgeStyle, TraceEvent, Value } from '../types/index.ts';
import type {
  CellValue,
  InvariantState,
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

/** Rows of a store, and legs of a ledger, a scene keeps; older ones are counted in `trimmed`. */
export const ROWS_KEPT = 32;

/** Lookups the reducer needs from the static scene and the checked trace. */
export interface SceneIndex {
  readonly edges: ReadonlyMap<
    string,
    { readonly from: string; readonly to: string; readonly style: EdgeStyle }
  >;
  /** The last seq that refers to each message; after it the message leaves the scene. */
  readonly lastSeq: ReadonlyMap<string, number>;
  /** For each row (`rowKey`), the seq of the first event that names it. */
  readonly rowFirst: ReadonlyMap<string, number>;
}

export function sceneIndex(
  spec: SceneSpec,
  lastSeq?: ReadonlyMap<string, number>,
  rowFirst?: ReadonlyMap<string, number>,
): SceneIndex {
  return {
    edges: new Map(spec.edges.map((e) => [e.id, e])),
    lastSeq: lastSeq ?? new Map(),
    rowFirst: rowFirst ?? new Map(),
  };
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
    trimmed: new Map(),
    invariants: new Map(),
    lit: new Set(),
    skipped: 0,
    messages: new Map(),
    open: new Map(),
  };
}

/** A scene being reduced: the same fields, owned and mutable. Never shared until frozen. */
export interface WorkState {
  applied: number;
  step: number;
  readonly nodes: Map<string, NodeState>;
  readonly edges: Map<string, EdgeState>;
  readonly packets: Map<string, PacketState>;
  readonly rows: Map<string, RowState[]>;
  readonly journal: Map<string, EntryLine[]>;
  readonly trimmed: Map<string, number>;
  readonly invariants: Map<string, InvariantState>;
  readonly lit: Set<string>;
  skipped: number;
  readonly messages: Map<string, MessageInfo>;
  readonly open: Map<string, number>;
}

/** A private, mutable copy of a scene. Its size is the scene's, which is bounded. */
export function thaw(state: SceneState): WorkState {
  return {
    ...state,
    nodes: new Map(state.nodes),
    edges: new Map(state.edges),
    packets: new Map(state.packets),
    rows: new Map([...state.rows].map(([id, list]) => [id, [...list]])),
    journal: new Map([...state.journal].map(([id, list]) => [id, [...list]])),
    trimmed: new Map(state.trimmed),
    invariants: new Map(state.invariants),
    lit: new Set(state.lit),
    messages: new Map(state.messages),
    open: new Map(state.open),
  };
}

/**
 * MOT-15: packets that rest at the midpoint of one rail at the end of a step each get a place of
 * their own, the first free one. A packet keeps its place until it leaves, so it never jumps.
 */
function spread(w: WorkState): void {
  const taken = new Set<string>();
  const key = (p: PacketState, slot: number) => `${p.edge} ${String(slot)}`;
  for (const p of w.packets.values()) if (p.slot) taken.add(key(p, p.slot));
  for (const [id, p] of w.packets) {
    if (p.slot) continue;
    let slot = 0;
    while (taken.has(key(p, slot))) slot += 1;
    taken.add(key(p, slot));
    const info = w.messages.get(p.msg);
    if (!slot || !info) continue;
    w.packets.set(id, { ...p, slot });
    w.messages.set(p.msg, { ...info, slot });
  }
}

/** End a step's work on a scene: the caller must not change `work` afterwards. */
export function freeze(work: WorkState): SceneState {
  spread(work);
  return { ...work };
}

/**
 * Start step `index`: clear what lasts one step only. Nothing is lit, dropped packets leave,
 * edge badges clear, row and journal gutter glyphs clear (NEP-15), and messages that no later
 * event refers to and that show no packet leave the scene.
 */
export function beginStepWork(w: WorkState, index: number): void {
  w.step = index;
  w.lit.clear();
  for (const [id, p] of w.packets) if (p.form === 'failed') w.packets.delete(id);
  for (const [id, e] of w.edges) if (e.badge !== null) w.edges.set(id, { badge: null });
  for (const list of w.rows.values()) {
    list.forEach((r, n) => {
      if (r.glyph !== null) list[n] = { ...r, glyph: null };
    });
  }
  for (const list of w.journal.values()) {
    list.forEach((l, n) => {
      if (l.fresh) list[n] = { ...l, fresh: false };
    });
  }
  for (const [msg, info] of w.messages) {
    if (info.last < w.applied && !w.packets.has(msg)) w.messages.delete(msg);
  }
}

export function beginStep(state: SceneState, index: number): SceneState {
  const w = thaw(state);
  beginStepWork(w, index);
  return freeze(w);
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

function shapeOf(
  state: SceneState | WorkState,
  style: EdgeStyle,
  from: string,
  to: string,
): PacketShape {
  if (style !== 'sync') return 'event';
  return (state.open.get(pair(from, to)) ?? 0) > 0 ? 'response' : 'request';
}

/** The packet of a message, at the midpoint of its rail. */
export function packetOf(info: MessageInfo, id: string): PacketState {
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

/** Append to a store's rows or a ledger's legs, keeping the last ROWS_KEPT. */
function pushKept<T>(w: WorkState, list: T[], node: string, item: T): void {
  list.push(item);
  if (list.length > ROWS_KEPT) {
    list.shift();
    w.trimmed.set(node, (w.trimmed.get(node) ?? 0) + 1);
  }
}

function listOf<T>(map: Map<string, T[]>, key: string): T[] {
  const list = map.get(key);
  if (list) return list;
  const fresh: T[] = [];
  map.set(key, fresh);
  return fresh;
}

/**
 * Apply one event to a working scene, in place. `index` holds the scene's edges and each
 * message's last seq; `unknown` is true for an event of a kind this player does not know, which
 * changes nothing but the skipped count (K-4).
 */
export function applyEvent(
  w: WorkState,
  event: TraceEvent,
  index: SceneIndex,
  unknown = false,
): void {
  w.applied = event.seq + 1;
  const path = ERROR_TEXT ? `/events/${String(event.seq)}` : '';
  if (unknown) {
    w.skipped += 1;
    return;
  }
  const light = (...ids: string[]) => {
    for (const id of ids) w.lit.add(id);
  };
  switch (event.kind) {
    case 'send': {
      const edge = index.edges.get(event.edge);
      const from = edge?.from ?? event.actor;
      const to = edge?.to ?? '';
      const { style = 'sync' } = edge ?? {};
      const shape = shapeOf(w, style, from, to);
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
        sent: event.t,
        last: index.lastSeq.get(p.msg) ?? Number.MAX_SAFE_INTEGER,
      };
      if (shape === 'response') w.open.set(pair(from, to), (w.open.get(pair(from, to)) ?? 1) - 1);
      w.messages.set(p.msg, info);
      w.packets.set(p.msg, packetOf(info, p.msg));
      light(`node:${from}`, `edge:${event.edge}`, `packet:${p.msg}`);
      return;
    }
    case 'receive': {
      const info = w.messages.get(event.payload.msg);
      if (!info) return;
      const edge = index.edges.get(event.edge);
      const received = info.received + 1;
      const id = info.received === 0 ? info.msg : `${info.msg}#${String(received)}`;
      // K-17: every delivery of a request, redeliveries included, opens a request; that of a
      // response opens none.
      if (info.shape === 'request' && edge) {
        const back = pair(edge.to, edge.from);
        w.open.set(back, (w.open.get(back) ?? 0) + 1);
      }
      w.messages.set(info.msg, {
        ...info,
        received,
        took: info.took ?? event.t - info.sent,
      });
      w.packets.delete(info.msg);
      light(`node:${event.actor}`, `edge:${event.edge}`, `packet:${id}`);
      return;
    }
    case 'drop': {
      const packet = w.packets.get(event.payload.msg);
      if (packet) w.packets.set(packet.id, { ...packet, place: 'mid', form: 'failed' });
      w.edges.set(event.edge, { badge: 'cross' });
      light(`edge:${event.edge}`, `packet:${event.payload.msg}`);
      return;
    }
    case 'timeout': {
      const info = w.messages.get(event.payload.msg);
      const chip = {
        word: 'timeout',
        role: 'waiting' as const,
        key: null,
        ref: null,
        fault: false,
      };
      w.nodes.set(event.actor, { chip });
      light(`node:${event.actor}`);
      if (info && w.edges.has(info.edge)) {
        w.edges.set(info.edge, { badge: 'hourglass' });
        light(`edge:${info.edge}`);
      }
      return;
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
      w.nodes.set(event.actor, { chip });
      light(`node:${event.actor}`);
      return;
    }
    case 'row-insert': {
      const p = event.payload;
      const fields = Object.entries(p.row).map(
        ([field, value]) =>
          [
            field,
            cellValue(value, ERROR_TEXT ? `${path}/payload/row/${pointerToken(field)}` : ''),
          ] as const,
      );
      const row: RowState = { table: p.table, key: p.key, fields, struck: false, glyph: 'tick' };
      pushKept(w, listOf(w.rows, event.actor), event.actor, row);
      light(`node:${event.actor}`);
      return;
    }
    case 'row-update': {
      const p = event.payload;
      const list = listOf(w.rows, event.actor);
      let at = -1;
      list.forEach((r, n) => {
        if (r.table === p.table && r.key === p.key) at = n;
      });
      // A row trimmed from the scene, or never inserted, comes back with the changed fields.
      const old: RowState = list[at] ?? {
        table: p.table,
        key: p.key,
        fields: [],
        struck: false,
        glyph: null,
      };
      // A Map keeps the fields' order and finds each one in constant time.
      const byName = new Map<string, CellValue>(old.fields);
      let struck = old.struck;
      for (const [n, change] of p.changes.entries()) {
        byName.set(
          change.field,
          cellValue(change.to, ERROR_TEXT ? `${path}/payload/changes/${String(n)}/to` : ''),
        );
        if (typeof change.to === 'string' && isVoidWord(change.to)) struck = true;
      }
      const fields = [...byName];
      const row: RowState = { ...old, fields, struck, glyph: struck ? 'cross' : 'tick' };
      if (at >= 0) list[at] = row;
      else {
        // A row named before this event but not in the list was trimmed: it comes back, so it
        // no longer counts as trimmed (the push below may trim another).
        const first = index.rowFirst.get(rowKey(event.actor, p.table, p.key)) ?? event.seq;
        const trimmed = w.trimmed.get(event.actor) ?? 0;
        if (first < event.seq && trimmed > 0) w.trimmed.set(event.actor, trimmed - 1);
        pushKept(w, list, event.actor, row);
      }
      light(`node:${event.actor}`);
      return;
    }
    case 'post-entry': {
      const p = event.payload;
      const amount = wireMoney(p.amount, ERROR_TEXT ? `${path}/payload/amount` : '');
      const legs = listOf(w.journal, event.actor);
      // MON-16: a leg reverses an earlier leg of another entry with the same transfer, account
      // and amount on the opposite side (among the legs the scene keeps).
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
      pushKept(w, legs, event.actor, line);
      light(`node:${event.actor}`);
      return;
    }
    case 'invariant': {
      const p = event.payload;
      // A quantity amount (trace 1.1, #156) gets no bar cell: the invariant bar draws only money
      // until #156 slice 2, and no lesson wires a quantity invariant before then.
      if (!('minor' in p.measured)) return;
      const prev = w.invariants.get(p.id);
      const violatedAtStep = prev?.violatedAtStep ?? (p.status === 'violated' ? w.step : null);
      w.invariants.set(p.id, {
        status: p.status,
        measured: wireMoney(p.measured, ERROR_TEXT ? `${path}/payload/measured` : ''),
        expected: wireMoney(p.expected, ERROR_TEXT ? `${path}/payload/expected` : ''),
        discrepancy: wireMoney(p.discrepancy, ERROR_TEXT ? `${path}/payload/discrepancy` : ''),
        violatedAtStep,
      });
      return;
    }
    case 'marker':
      return;
  }
}

/** Apply one event and return the new scene. Pure: `state` is not changed. */
export function reduceEvent(
  state: SceneState,
  event: TraceEvent,
  index: SceneIndex,
  unknown = false,
): SceneState {
  const w = thaw(state);
  applyEvent(w, event, index, unknown);
  return { ...w };
}

/** K-5: true when an invariant event repeats the cell's current status and measured value. */
export function invariantUnchanged(state: SceneState, event: TraceEvent): boolean {
  if (event.kind !== 'invariant') return false;
  const prev = state.invariants.get(event.payload.id);
  if (!prev || !('minor' in event.payload.measured)) return false;
  const measured = wireMoney(
    event.payload.measured,
    `/events/${String(event.seq)}/payload/measured`,
  );
  return prev.status === event.payload.status && sameMoney(prev.measured, measured);
}
