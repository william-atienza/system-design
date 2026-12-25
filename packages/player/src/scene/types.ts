// The scene graph: a DOM-free data model of what the scene shows. A renderer (P0-24) draws it;
// the reducer (reducer.ts) computes it. Nothing here holds a pixel colour, a duration or a DOM
// node. Positions are the lesson's scene-grid coordinates (ID-2); geometry is the renderer's.
import type { Money } from '../money.ts';
import type { EdgeStyle, Icon, Zone } from '../types/index.ts';
import type { Role } from './vocabulary.ts';

export type { Role } from './vocabulary.ts';

/** A trust zone that holds at least one node (ID-9), in the fixed top-to-bottom order. */
export interface ZoneSpec {
  readonly id: Zone;
  /** The zone label of ID-9, for example `EXTERNAL PARTIES`. */
  readonly label: string;
}

/** What a node draws inside its box: nothing, a store table, or a T-account (MON-7). */
export type NodeKind = 'node' | 'store' | 'ledger';

export interface NodeSpec {
  readonly id: string;
  readonly name: string;
  /** CLD-5: the second line of the box in a cloud view: the General name, or "Your code". */
  readonly job?: string | undefined;
  /** CLD-25: the icon of the service in a cloud view, a symbol `logo-<name>` of the page. */
  readonly logo?: string | undefined;
  /** CLD-29: the icon of the nearest service, at the end of line 2 of a "Your code" box. */
  readonly nearest?: string | undefined;
  readonly icon: Icon;
  readonly zone: Zone;
  /** Centre on the scene grid (NEP-1). */
  readonly x: number;
  readonly y: number;
  readonly kind: NodeKind;
  /**
   * NEP-11: the greatest number of table rows (1 to 4) the node holds at any point of the run, and
   * one line for the header of each table after the first when the lesson names the columns.
   */
  readonly rows: number;
  /** K-7: the tables that the lesson names, each with its two columns after the key. */
  readonly columns?:
    readonly { readonly table: string; readonly fields: readonly string[] }[] | undefined;
}

export interface EdgeSpec {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly style: EdgeStyle;
  /**
   * NEP-18 step 2: -1 for the first of two edges that join the same pair of nodes (shifted
   * towards the top or left), 1 for the second, 0 when the pair has one edge.
   */
  readonly shift: -1 | 0 | 1;
}

export interface InvariantSpec {
  readonly id: string;
  readonly label: string;
}

/** The static part of a scene: fixed for the whole run, derived from the lesson and the trace. */
export interface SceneSpec {
  readonly zones: readonly ZoneSpec[];
  readonly nodes: readonly NodeSpec[];
  readonly edges: readonly EdgeSpec[];
  readonly invariants: readonly InvariantSpec[];
  /**
   * Idempotency keys in the order they first appear in the trace (MON-5 assigns swatch patterns
   * in this order).
   */
  readonly keys: readonly string[];
}

/** A field value in a store row, with money already parsed into the player's Money. */
export type CellValue =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'money'; readonly money: Money }
  | { readonly type: 'rate'; readonly rate: string }
  | { readonly type: 'quantity'; readonly qty: string; readonly unit: string }
  | { readonly type: 'boolean'; readonly value: boolean }
  | { readonly type: 'null' };

/** A state chip (NEP-7, NEP-8). */
export interface Chip {
  /** The state slug, for example `in-progress`. The renderer shows it with `chipWord`. */
  readonly word: string;
  /** K-10 role of the word, or null for an ink chip. */
  readonly role: Role | null;
  /** The key or ref of the state event, shown after the chip (kind-to-visual, `state`). */
  readonly key: string | null;
  readonly ref: string | null;
  /** true when a fault caused the transition. */
  readonly fault: boolean;
}

export interface NodeState {
  readonly chip: Chip | null;
}

/** A badge at the midpoint of an edge's route (PAL-16). */
export type EdgeBadge = 'cross' | 'hourglass';

export interface EdgeState {
  /** Set by a drop (cross) or by a timeout on the awaited message (hourglass), for one step. */
  readonly badge: EdgeBadge | null;
}

/** Packet kind by shape (NEP-26, K-14 to K-16). */
export type PacketShape = 'request' | 'response' | 'event';

/** Where a packet rests between steps (K-19, K-20). */
export type PacketPlace = 'from' | 'mid' | 'to';

/** How a packet is drawn: in its role, failed after a drop, or waiting while a delay holds it. */
export type PacketForm = 'flight' | 'failed' | 'waiting';

export interface PacketState {
  /** The scene id of the packet: the message id, or `<msg>#<n>` for the n-th redelivery. */
  readonly id: string;
  readonly msg: string;
  readonly edge: string;
  readonly op: string;
  /** NEP-24 label. */
  readonly label: string;
  readonly shape: PacketShape;
  /** In-flight or compensating (K-11, K-12). */
  readonly role: Role;
  /** NEP-28: a duplicate is a ghost for its whole life. */
  readonly ghost: boolean;
  readonly place: PacketPlace;
  /** MOT-15: how many places behind the midpoint it rests; none is the midpoint itself. */
  readonly slot?: number;
  readonly form: PacketForm;
  readonly amount: Money | null;
  readonly key: string | null;
  readonly attempt: number | null;
  readonly injected: boolean;
}

/** A gutter glyph on a store row that the current step changed (NEP-15). */
export type RowGlyph = 'tick' | 'cross' | 'back';

export interface RowState {
  readonly table: string;
  readonly key: string;
  /** Fields in the order the trace gives them; an update keeps the order. */
  readonly fields: readonly (readonly [string, CellValue])[];
  /** K-8: a voided row is struck through and stays. */
  readonly struck: boolean;
  readonly glyph: RowGlyph | null;
}

/** One leg of a journal entry in a T-account (K-9, MON-7 to MON-16). */
export interface EntryLine {
  readonly seq: number;
  readonly entry: string;
  readonly transfer: string;
  readonly account: string;
  readonly side: 'Dr' | 'Cr';
  readonly amount: Money;
  /** MON-16: a leg of an entry that reverses an earlier one. */
  readonly reversal: boolean;
  /** true when the current step posted it (it shows its gutter glyph). */
  readonly fresh: boolean;
}

/** INV-4: before the first event an invariant is unknown. */
export interface InvariantState {
  readonly status: 'holds' | 'violated';
  readonly measured: Money;
  readonly expected: Money;
  readonly discrepancy: Money;
  /** Index of the first step at which it was violated, for INV-6, or null. */
  readonly violatedAtStep: number | null;
}

/** Info the reducer keeps about each message it has seen sent. */
export interface MessageInfo {
  readonly msg: string;
  readonly edge: string;
  readonly op: string;
  readonly shape: PacketShape;
  readonly role: Role;
  readonly ghost: boolean;
  readonly amount: Money | null;
  readonly key: string | null;
  readonly attempt: number | null;
  readonly injected: boolean;
  /** How many times it has been received on its edge. */
  readonly received: number;
  /** The simulated time of its send, and how long it took to its first receive (NEP-34). */
  readonly sent: number;
  readonly took?: number;
  /** Its packet's `slot`. */
  readonly slot?: number;
  /** The last seq that refers to it. After that step, with no packet left, it leaves the scene. */
  readonly last: number;
}

/**
 * The dynamic part of a scene. It is a pure function of the trace prefix and the step
 * boundaries (K-2): `reduceEvent` and `beginStep` in reducer.ts are the only writers.
 */
export interface SceneState {
  /** The number of events applied: the seq of the next event. */
  readonly applied: number;
  /** The index of the step these events belong to, or -1 before the first step. */
  readonly step: number;
  readonly nodes: ReadonlyMap<string, NodeState>;
  readonly edges: ReadonlyMap<string, EdgeState>;
  /** Visible packets, in the order they appeared. */
  readonly packets: ReadonlyMap<string, PacketState>;
  /** Store rows per store node, in insert order. */
  readonly rows: ReadonlyMap<string, readonly RowState[]>;
  /** Journal legs per ledger node, in posting order. */
  readonly journal: ReadonlyMap<string, readonly EntryLine[]>;
  /**
   * Rows (a store) or legs (a ledger) trimmed from the front of the lists above: a scene keeps
   * the last ROWS_KEPT of each and counts the rest, so its size does not grow with the trace.
   */
  readonly trimmed: ReadonlyMap<string, number>;
  readonly invariants: ReadonlyMap<string, InvariantState>;
  /**
   * PAL-11: scene ids that the current step lit: `node:<id>`, `edge:<id>` and
   * `packet:<id>`. Empty means nothing is dimmed.
   */
  readonly lit: ReadonlySet<string>;
  /** How many events so far were skipped because their kind is unknown (K-4). */
  readonly skipped: number;
  readonly messages: ReadonlyMap<string, MessageInfo>;
  /**
   * K-15 bookkeeping per ordered pair `X>Y` of actors: messages X received from Y on sync edges,
   * minus responses X has sent to Y.
   */
  readonly open: ReadonlyMap<string, number>;
}
