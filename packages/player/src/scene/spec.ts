// The static scene: zones, nodes, edges and invariants, fixed for a whole run. It is derived
// from the lesson's [scene] when there is a lesson, and from the trace alone otherwise.
import { words } from './vocabulary.ts';
import { ERROR_TEXT, PlayerError, idText } from '../errors.ts';
import { EDGES_MAX, NODES_MAX, SCENE_WIDTH } from '../scheduler/motion.ts';
import type { CheckedTrace } from '../scheduler/trace-check.ts';
import type { CompiledActor, EdgeStyle, Icon, Lesson, Zone } from '../types/index.ts';
import type { EdgeSpec, InvariantSpec, NodeKind, NodeSpec, SceneSpec, ZoneSpec } from './types.ts';

/** ID-9: zones top to bottom, with their labels. */
export const ZONES: readonly ZoneSpec[] = [
  { id: 'customer', label: 'CUSTOMER' },
  { id: 'edge', label: 'EDGE' },
  { id: 'services', label: 'SERVICES' },
  { id: 'data', label: 'DATA' },
  { id: 'external', label: 'EXTERNAL PARTIES' },
];

/** NEP-10: a store table shows at most four body rows. */
export const STORE_ROWS_MAX = 4;

/** Defaults for a trace played without a lesson: the trace's actor kind picks icon and zone. */
const KIND_DEFAULTS: Readonly<Record<string, { icon: Icon; zone: Zone }>> = {
  client: { icon: 'mobile-app', zone: 'customer' },
  service: { icon: 'payments-service', zone: 'services' },
  store: { icon: 'database', zone: 'data' },
  queue: { icon: 'message-broker', zone: 'data' },
  ledger: { icon: 'ledger', zone: 'data' },
  rail: { icon: 'rail-switch', zone: 'external' },
  external: { icon: 'core-banking', zone: 'external' },
};
const FALLBACK: { icon: Icon; zone: Zone } = { icon: 'worker', zone: 'services' };

function kindDefaults(kind: string): { icon: Icon; zone: Zone } {
  return Object.hasOwn(KIND_DEFAULTS, kind) ? (KIND_DEFAULTS[kind] ?? FALLBACK) : FALLBACK;
}

/** Snap down to the 8 px grid (ID-2). */
function grid(v: number): number {
  return Math.floor(v / 8) * 8;
}

interface Usage {
  readonly store: Set<string>;
  readonly ledger: Set<string>;
  readonly rows: Map<string, number>;
  /** How many tables the rows of a store come from. */
  readonly tables: Map<string, number>;
  readonly keys: string[];
  readonly invariants: string[];
}

function usage(checked: CheckedTrace): Usage {
  const store = new Set<string>();
  const ledger = new Set<string>();
  const rowKeys = new Map<string, Set<string>>();
  const legs = new Map<string, number>();
  const keys: string[] = [];
  const invariants: string[] = [];
  const seenKeys = new Set<string>();
  for (const [i, event] of checked.trace.events.entries()) {
    if (checked.unknown[i] === true) continue;
    switch (event.kind) {
      case 'row-insert':
      case 'row-update': {
        store.add(event.actor);
        const set = rowKeys.get(event.actor) ?? new Set<string>();
        set.add(`${event.payload.table}\u0000${event.payload.key}`);
        rowKeys.set(event.actor, set);
        break;
      }
      case 'post-entry':
        ledger.add(event.actor);
        legs.set(event.actor, (legs.get(event.actor) ?? 0) + 1);
        break;
      case 'send':
        if (event.payload.key !== undefined && !seenKeys.has(event.payload.key)) {
          seenKeys.add(event.payload.key);
          keys.push(event.payload.key);
        }
        break;
      case 'invariant':
        if (!invariants.includes(event.payload.id)) invariants.push(event.payload.id);
        break;
      default:
        break;
    }
  }
  const rows = new Map<string, number>();
  const tables = new Map<string, number>();
  for (const [actor, set] of rowKeys) {
    rows.set(actor, set.size);
    tables.set(actor, new Set([...set].map((k) => k.split('\u0000')[0])).size);
  }
  for (const [actor, n] of legs) rows.set(actor, Math.max(rows.get(actor) ?? 0, n));
  return { store, ledger, rows, tables, keys, invariants };
}

function nodeKind(id: string, traceKind: string | undefined, use: Usage): NodeKind {
  if (use.ledger.has(id) || traceKind === 'ledger') return 'ledger';
  if (use.store.has(id) || traceKind === 'store') return 'store';
  return 'node';
}

function rowsOf(kind: NodeKind, id: string, use: Usage): number {
  if (kind === 'node') return 0;
  return Math.min(STORE_ROWS_MAX, Math.max(1, use.rows.get(id) ?? 0));
}

/** NEP-18 step 2: the first of two edges between one pair shifts -1, the second +1. */
function shifts(
  edges: readonly { id: string; from: string; to: string }[],
): Map<string, -1 | 0 | 1> {
  const pairs = new Map<string, string[]>();
  for (const e of edges) {
    const pair = [e.from, e.to].sort().join('\u0000');
    pairs.set(pair, [...(pairs.get(pair) ?? []), e.id]);
  }
  const out = new Map<string, -1 | 0 | 1>();
  for (const ids of pairs.values()) {
    ids.forEach((id, n) => out.set(id, ids.length < 2 ? 0 : n === 0 ? -1 : 1));
  }
  return out;
}

/** `base` is the JSON Pointer of the lists counted: '' for the trace, '/scene' for the lesson. */
function checkScale(nodes: number, edges: number, base: '' | '/scene'): void {
  if (nodes > NODES_MAX) {
    throw new PlayerError(
      'scale-limit',
      ERROR_TEXT ? `a scene has at most ${String(NODES_MAX)} nodes, not ${String(nodes)}` : '',
      ERROR_TEXT ? `${base}/actors` : '',
    );
  }
  if (edges > EDGES_MAX) {
    throw new PlayerError(
      'scale-limit',
      ERROR_TEXT ? `a scene has at most ${String(EDGES_MAX)} edges, not ${String(edges)}` : '',
      ERROR_TEXT ? `${base}/edges` : '',
    );
  }
}

function zonesOf(nodes: readonly NodeSpec[]): ZoneSpec[] {
  return ZONES.filter((z) => nodes.some((n) => n.zone === z.id));
}

/** Build the static scene from a lesson's [scene], checking the trace against it. */
function fromLesson(lesson: Lesson, checked: CheckedTrace, use: Usage): SceneSpec {
  const traceKinds = new Map(checked.trace.actors.map((a) => [a.id, a.kind]));
  const lessonActors = new Set(lesson.scene.actors.map((a) => a.id));
  for (const a of checked.trace.actors) {
    if (!lessonActors.has(a.id)) {
      throw new PlayerError(
        'scene-mismatch',
        ERROR_TEXT ? `trace actor ${idText(a.id)} is not in the lesson's scene` : '',
        '/actors',
      );
    }
  }
  const lessonEdges = lesson.scene.edges ?? [];
  const byId = new Map(lessonEdges.map((e) => [e.id, e]));
  for (const e of checked.trace.edges) {
    const l = byId.get(e.id);
    if (l?.from !== e.from || l.to !== e.to) {
      throw new PlayerError(
        'scene-mismatch',
        ERROR_TEXT ? `trace edge ${idText(e.id)} is not an edge of the lesson's scene` : '',
        '/edges',
      );
    }
  }
  checkScale(lesson.scene.actors.length, lessonEdges.length, '/scene');
  for (const [i, a] of lesson.scene.actors.entries()) {
    const name: unknown = a.name;
    if (typeof name !== 'string') {
      throw new PlayerError(
        'invalid-lesson',
        ERROR_TEXT ? `actor ${idText(a.id)} needs a name` : '',
        ERROR_TEXT ? `/scene/actors/${String(i)}/name` : '',
      );
    }
  }
  // CMP-4: an actor that this run does not have is not drawn, and its rails have no route.
  const drawn: readonly CompiledActor[] = lesson.scene.actors.filter((a) => traceKinds.has(a.id));
  const nodes: NodeSpec[] = drawn.map((a) => {
    const kind = nodeKind(a.id, traceKinds.get(a.id), use);
    // NEP-11: with named columns, each table after the first has a header line of its own.
    const heads = a.columns ? Math.max(1, use.tables.get(a.id) ?? 0) - 1 : 0;
    return {
      id: a.id,
      name: a.name,
      job: a.job,
      logo: a.logo,
      nearest: a.nearest,
      icon: a.icon,
      zone: a.zone,
      x: a.x,
      y: a.y,
      kind,
      rows: rowsOf(kind, a.id, use) + heads,
      columns: a.columns,
    };
  });
  // CMP-4: a rail that this run does not have is not drawn. In C4, a run with the gateway has no
  // rail from the app to the service.
  const traceEdges = new Set(checked.trace.edges.map((e) => e.id));
  const own = lessonEdges.filter((e) => traceEdges.has(e.id));
  const shift = shifts(own);
  const edges: EdgeSpec[] = own.map(({ id, from, to, style }) => ({
    id,
    from,
    to,
    style,
    shift: shift.get(id) ?? 0,
  }));
  const invariants: InvariantSpec[] = lesson.invariants.map((i) => ({ id: i.id, label: i.label }));
  // A lesson that declares its invariants owns the bar: a trace-only invariant (B1's
  // `paid-means-charged`) has no cell on purpose, since its row would read "Holds" beside a
  // charge it contradicts. A lesson that declares none shows what the trace carries.
  if (invariants.length === 0) {
    for (const id of use.invariants) invariants.push({ id, label: words(id) });
  }
  return { zones: zonesOf(nodes), nodes, edges, invariants, keys: use.keys };
}

/**
 * Build a plain scene from the trace alone (no lesson): each actor goes to its kind's default
 * zone, and nodes of one zone are spread evenly on one row. Edges are synchronous.
 */
function fromTrace(checked: CheckedTrace, use: Usage): SceneSpec {
  const { actors, edges: traceEdges } = checked.trace;
  checkScale(actors.length, traceEdges.length, '');
  const placed = actors.map((a) => ({ actor: a, ...kindDefaults(a.kind) }));
  const used = ZONES.filter((z) => placed.some((p) => p.zone === z.id));
  const rowHeight = grid(640 / Math.max(1, used.length));
  const nodes: NodeSpec[] = placed.map((p) => {
    const zoneIndex = used.findIndex((z) => z.id === p.zone);
    const peers = placed.filter((q) => q.zone === p.zone);
    const n = peers.indexOf(p);
    const kind = nodeKind(p.actor.id, p.actor.kind, use);
    return {
      id: p.actor.id,
      name: words(p.actor.id),
      icon: p.icon,
      zone: p.zone,
      x: grid(((n + 1) * SCENE_WIDTH) / (peers.length + 1)),
      y: grid(rowHeight * zoneIndex + rowHeight / 2) + 8,
      kind,
      rows: rowsOf(kind, p.actor.id, use),
    };
  });
  const shift = shifts(traceEdges);
  const style: EdgeStyle = 'sync';
  const edges: EdgeSpec[] = traceEdges.map((e) => ({
    id: e.id,
    from: e.from,
    to: e.to,
    style,
    shift: shift.get(e.id) ?? 0,
  }));
  const invariants = use.invariants.map((id) => ({ id, label: words(id) }));
  return { zones: zonesOf(nodes), nodes, edges, invariants, keys: use.keys };
}

/** The static scene for a trace, with or without its lesson. */
export function buildSceneSpec(checked: CheckedTrace, lesson?: Lesson): SceneSpec {
  const use = usage(checked);
  return lesson ? fromLesson(lesson, checked, use) : fromTrace(checked, use);
}
