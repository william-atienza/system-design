// Turn a step's intents into Web Animations keyframes on the staged scene. Only transform and
// opacity change (MOT-8). Each element gets at most one opacity and one transform animation,
// merged from its intents, so two fills never fight. Travel follows the route: the eased
// progress is sampled and laid along the polyline, so the packet turns at the bends and never
// rotates (NEP-27).
import type { Intent } from '../../scheduler/timeline.ts';
import { easings, type EasingToken } from '../../scheduler/motion.ts';
import type { PacketState, RowState, SceneState } from '../../scene/types.ts';
import type { MotionKeyframe } from '../../anim/driver.ts';
import type { MotionSpec, StepTransition } from '../renderer.ts';
import { clampScale, makeContext, type DrawContext } from './context.ts';
import { badgeId } from './edge.ts';
import { along, ease } from './edge-router.ts';
import { chipId, nodeChip } from './node.ts';
import { placeOf } from './packet.ts';
import { packetFromMessage, restingPackets } from './rest.ts';
import { groupColumns, rowId, storeRow, tableGroups, type TableGroup } from './store-table.ts';
import { sceneTree, type Extras, type SceneOptions } from './scene.ts';
import { num, type VNode } from './vtree.ts';

/** Samples per travel segment. */
const TRAVEL_SAMPLES = 12;

interface Fade {
  readonly kind: 'opacity';
  readonly intent: number;
  readonly start: number;
  readonly duration: number;
  readonly easing: EasingToken;
  readonly from: number;
  readonly to: number;
}

interface Move {
  readonly kind: 'transform';
  readonly intent: number;
  readonly start: number;
  readonly duration: number;
  readonly easing: EasingToken;
  readonly packet: PacketState;
  readonly from: PacketState['place'];
  readonly to: PacketState['place'];
}

type Segment = Fade | Move;

/** The last place a packet reaches in this step, for reduced motion (A11Y-1: shown at rest at its end). */
function finalPlace(
  intents: readonly Intent[],
  target: string,
  fallback: PacketState['place'],
): PacketState['place'] {
  let place = fallback;
  for (const i of intents) if (i.target === target && i.kind === 'travel' && i.to) place = i.to;
  return place;
}

/** The row a `row:` target updates: its store, its old state, its table as shown and its line. */
function updatedRow(
  ctx: DrawContext,
  target: string,
  before: SceneState,
  after: SceneState,
): { node: string; row: RowState; group: TableGroup; line: number } | null {
  const [node = '', table = '', ...rest] = target.slice('row:'.length).split('/');
  const key = rest.join('/');
  const is = (r: RowState) => r.table === table && r.key === key;
  const row = (before.rows.get(node) ?? []).find(is);
  if (row)
    for (const group of tableGroups(after.rows.get(node) ?? [], ctx.nodes.get(node)?.columns)) {
      const index = group.rows.findIndex(is);
      if (index >= 0) return { node, row, group, line: group.line + index };
    }
  return null;
}

/** The staged scene of a transition: what the step shows at its start, twins included. */
export function stageTree(
  tr: StepTransition,
  options: SceneOptions,
): { tree: VNode; segments: Map<string, Segment[]> } {
  const { before, after, step } = tr;
  const reduce = tr.motion === 'reduce';
  const scale = clampScale(options.scale);
  const ctx: DrawContext = makeContext(
    tr.timeline.spec,
    after,
    tr.motion,
    step,
    options.prefix ?? 'ls-',
    scale,
  );
  const packets = new Map<string, PacketState>();
  for (const p of before.packets.values()) {
    const target = `packet:${p.id}`;
    packets.set(p.id, reduce ? { ...p, place: finalPlace(step.intents, target, p.place) } : p);
  }
  // Reduced motion (#157 item 5): the packets the still keeps at rest stay visible to the end of
  // the stage; a packet the still does not keep (NEP-32) is not drawn at all.
  const resting = new Set(restingPackets(after, step, tr.motion).map((p) => p.id));
  const kept = (id: string) => resting.has(id) || after.packets.has(id);
  const extraPackets: { packet: PacketState; id: string }[] = [];
  const chips = new Map<string, VNode>();
  const rows: { node: string; row: VNode }[] = [];
  const segments = new Map<string, Segment[]>();
  const add = (id: string, seg: Segment) => {
    segments.set(id, [...(segments.get(id) ?? []), seg]);
  };
  const fade = (id: string, intent: number, i: Intent, from: number, to: number) => {
    add(id, {
      kind: 'opacity',
      intent,
      start: i.start,
      duration: i.duration,
      easing: i.easing,
      from,
      to,
    });
  };
  // A rail shows one badge, the one of the step's end: it appears with the last event that gives it.
  const badge = (edge: string, intent: number, i: Intent) => {
    const id = badgeId(edge);
    segments.delete(id);
    fade(id, intent, i, 0, 1);
  };
  const events = tr.timeline.checked.trace.events;
  // The old rows this stage crossfades out, by store: the columns are sized over them too.
  const twinRows = new Map<string, RowState[]>();
  for (const i of step.intents) {
    if (i.seq < 0 || i.kind !== 'row-update') continue;
    const old = updatedRow(ctx, i.target, before, after);
    if (old) twinRows.set(old.node, [...(twinRows.get(old.node) ?? []), old.row]);
  }
  step.intents.forEach((i, n) => {
    if (i.seq < 0) return;
    switch (i.kind) {
      case 'appear':
      case 'travel':
      case 'wait':
      case 'absorb':
      case 'fail': {
        const id = i.target.slice('packet:'.length);
        if (!packets.has(id)) {
          if (reduce && !kept(id)) return;
          const p = packetFromMessage(after, i.target);
          if (!p) return;
          packets.set(id, reduce ? { ...p, place: finalPlace(step.intents, i.target, 'from') } : p);
        }
        const packet = packets.get(id);
        if (!packet) return;
        if (i.kind === 'appear') fade(i.target, n, i, 0, 1);
        else if (i.kind === 'absorb') {
          if (!(reduce && resting.has(id))) fade(i.target, n, i, 1, 0);
        } else if (i.kind === 'travel' && !reduce && i.from && i.to) {
          add(i.target, {
            kind: 'transform',
            intent: n,
            start: i.start,
            duration: i.duration,
            easing: i.easing,
            packet,
            from: i.from,
            to: i.to,
          });
        } else if (i.kind === 'fail') {
          const twin = `failed:${i.target}`;
          extraPackets.push({ packet: { ...packet, place: 'mid', form: 'failed' }, id: twin });
          fade(i.target, n, i, 1, 0);
          fade(twin, n, i, 0, 1);
          badge(packet.edge, n, i);
        }
        return;
      }
      case 'chip':
      case 'timeout': {
        const node = i.target.slice('node:'.length);
        const old = before.nodes.get(node)?.chip ?? null;
        if (old) {
          const spec = ctx.nodes.get(node);
          if (spec) chips.set(node, nodeChip(ctx, spec, old, `old:${chipId(node)}`));
          fade(`old:${chipId(node)}`, n, i, 1, 0);
        }
        fade(chipId(node), n, i, 0, 1);
        const event = events[i.seq];
        if (i.kind === 'timeout' && event?.kind === 'timeout') {
          const edge = after.messages.get(event.payload.msg)?.edge;
          if (edge !== undefined) badge(edge, n, i);
        }
        return;
      }
      case 'row-insert':
      case 'post-entry':
        fade(i.target, n, i, 0, 1);
        return;
      case 'row-update': {
        const found = updatedRow(ctx, i.target, before, after);
        if (found) {
          const { node, row: old, group, line } = found;
          const beforeCtx = makeContext(
            tr.timeline.spec,
            { ...before, lit: after.lit },
            tr.motion,
            step,
            options.prefix ?? 'ls-',
            scale,
          );
          rows.push({
            node,
            row: storeRow(
              beforeCtx,
              node,
              old,
              groupColumns(beforeCtx, group, twinRows.get(node)),
              line,
              'old:',
            ),
          });
          fade(`old:${rowId(node, old)}`, n, i, 1, 0);
        }
        fade(i.target, n, i, 0, 1);
        return;
      }
      default:
        return;
    }
  });
  const staged: SceneState = { ...after, packets };
  const extras: Extras = { packets: extraPackets, chips, rows, twinRows };
  const tree = sceneTree(
    { spec: tr.timeline.spec, state: staged, motion: tr.motion, step },
    options,
    extras,
  );
  return { tree, segments };
}

function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x));
}

/** One element's animation for one intent, before it is bound to its element (P0-41 slice 4). */
export interface MotionKeyframes {
  /** The id of the element the animation runs on. */
  readonly id: string;
  readonly intent: number;
  readonly keyframes: MotionKeyframe[];
  readonly timing: MotionSpec['timing'];
}

/**
 * One animation per element and property, from its segments, keyed by element id: the pure half
 * of `motionSpecs`. It reads no element, so it runs ahead of the step, before the stage is drawn.
 */
export function motionKeyframes(
  tr: StepTransition,
  options: SceneOptions,
  segments: ReadonlyMap<string, Segment[]>,
): MotionKeyframes[] {
  const scale = clampScale(options.scale);
  const ctx = makeContext(
    tr.timeline.spec,
    tr.after,
    tr.motion,
    tr.step,
    options.prefix ?? 'ls-',
    scale,
  );
  const k = Math.round((1 / scale) * 1000) / 1000;
  // Reduced motion uses the reduced curves (tokens.md, Motion): its fades are linear.
  const curve = easings(tr.motion);
  const out: MotionKeyframes[] = [];
  for (const [id, segs] of segments) {
    for (const kind of ['opacity', 'transform'] as const) {
      const list = segs.filter((s) => s.kind === kind).sort((a, b) => a.start - b.start);
      const first = list[0];
      if (!first) continue;
      const t0 = first.start;
      const t1 = Math.max(...list.map((s) => s.start + s.duration));
      const span = t1 - t0;
      const at = (time: number) => (span === 0 ? 0 : clamp01((time - t0) / span));
      const frames: MotionKeyframe[] = [];
      let last = 0;
      const push = (frame: MotionKeyframe & { offset: number }) => {
        const offset = Math.max(last, frame.offset);
        last = offset;
        frames.push({ ...frame, offset });
      };
      for (const s of list) {
        if (s.kind === 'opacity') {
          push({ offset: at(s.start), opacity: s.from, easing: curve[s.easing] });
          push({ offset: at(s.start + s.duration), opacity: s.to });
        } else {
          const r = ctx.routes.get(s.packet.edge);
          if (!r) continue;
          const d0 = placeOf(ctx, r, s.packet, s.from);
          const d1 = placeOf(ctx, r, s.packet, s.to);
          const show = (u: number, d: number): void => {
            const { p } = along(r.points, d);
            const scalePart = k === 1 ? '' : ` scale(${String(k)})`;
            push({
              offset: at(s.start + s.duration * u),
              transform: `translate(${num(p.x)}px, ${num(p.y)}px)${scalePart}`,
            });
          };
          // NEP-18 rule 3a: a packet turns at the bend of its route, so one more frame is there.
          let before = d0;
          for (let n = 0; n <= TRAVEL_SAMPLES; n++) {
            const u = n / TRAVEL_SAMPLES;
            const d = d0 + (d1 - d0) * ease(s.easing, u);
            if (before < r.bend && r.bend < d)
              show(u - (d - r.bend) / (d - before) / TRAVEL_SAMPLES, r.bend);
            show(u, d);
            before = d;
          }
        }
      }
      if (frames.length === 0) continue;
      out.push({
        id,
        intent: first.intent,
        keyframes: frames,
        timing: { delay: t0, duration: span, easing: 'linear' },
      });
    }
  }
  return out;
}

/** Bind animations to their elements; an animation whose element is not drawn is dropped. */
export function bindMotion(
  animations: readonly MotionKeyframes[],
  elements: ReadonlyMap<string, MotionSpec['target']>,
): MotionSpec[] {
  const specs: MotionSpec[] = [];
  for (const a of animations) {
    const target = elements.get(a.id);
    if (!target) continue;
    specs.push({ intent: a.intent, target, keyframes: a.keyframes, timing: a.timing });
  }
  return specs;
}

/** One MotionSpec per element and property, from its segments. */
export function motionSpecs(
  tr: StepTransition,
  options: SceneOptions,
  segments: ReadonlyMap<string, Segment[]>,
  elements: ReadonlyMap<string, MotionSpec['target']>,
): MotionSpec[] {
  return bindMotion(motionKeyframes(tr, options, segments), elements);
}

export type { Segment };
