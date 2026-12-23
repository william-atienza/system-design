// Reduced-motion stills (A11Y-1, A11Y-5, NEP-32; #157 items 5 and 3). In reduced motion nothing
// travels, so a packet that the full motion carries to its `to` end and absorbs would leave the
// still with no trace of its tags. Instead each message of the step rests where its motion ends:
// at its `to` end with its amount and key tags and its retry stamp, or where the state keeps it
// (a dropped packet at the midpoint). At most four packets are visible at once (NEP-32): packets
// the state still shows count first, then the last messages of the step keep their rest, except
// that a resend (attempt 2 or more) or a ghost copy keeps its rest first, because only its packet
// carries that stamp or outline.
import { PACKETS_VISIBLE_MAX } from '../../scheduler/motion.ts';
import type { TimelineStep } from '../../scheduler/timeline.ts';
import type { PacketState, SceneState } from '../../scene/types.ts';

/** A packet of `state.messages` for a scene target `packet:<msg>` or `packet:<msg>#<n>`. */
export function packetFromMessage(state: SceneState, target: string): PacketState | null {
  const id = target.slice('packet:'.length);
  const [msg = '', copy] = id.split('#');
  const info = state.messages.get(msg);
  if (!info) return null;
  return {
    id,
    msg,
    edge: info.edge,
    op: info.op,
    label:
      info.op.length <= 4 && !info.op.includes('-')
        ? info.op.toUpperCase()
        : (state.packets.get(msg)?.label ?? labelOf(info.op)),
    shape: info.shape,
    role: info.role,
    ghost: info.ghost || copy !== undefined,
    place: 'from',
    ...(info.slot && { slot: info.slot }),
    form: 'flight',
    amount: info.amount,
    key: info.key,
    attempt: info.attempt,
    injected: info.injected,
  };
}

function labelOf(op: string): string {
  const initials = op
    .split('-')
    .filter((p) => p.length > 0)
    .map((p) => p.charAt(0))
    .slice(0, 4)
    .join('');
  return (initials.length > 1 ? initials : op.replace(/-/g, '').slice(0, 3)).toUpperCase();
}

/** A packet that carries a cue no other element shows: a retry stamp or a ghost outline. */
function carriesCue(p: PacketState): boolean {
  return p.ghost || (p.attempt !== null && p.attempt > 1);
}

/**
 * The packets a reduced-motion still adds at rest, in the step's message order: the step's
 * messages that the state no longer shows, at their `to` end. `state` is the scene at the end of
 * the step. Empty in full motion, and for a frame with no step.
 */
export function restingPackets(
  state: SceneState,
  step: TimelineStep | null,
  motion: 'full' | 'reduce',
): PacketState[] {
  if (motion !== 'reduce' || !step) return [];
  const targets: string[] = [];
  for (const i of step.intents) {
    const packet = i.kind === 'appear' || i.kind === 'travel';
    if (i.seq >= 0 && packet && !targets.includes(i.target)) targets.push(i.target);
  }
  const shown = new Set(state.packets.keys());
  // Packets the state still shows (a dropped one at its midpoint, from this step or an earlier
  // one) are drawn whatever this rule picks, so they take their places first: a still never
  // draws more than four packets, even when a dropped packet is not among the step's latest.
  const room = Math.max(0, PACKETS_VISIBLE_MAX - shown.size);
  const candidates = targets
    .filter((t) => !shown.has(t.slice('packet:'.length)))
    .map((t) => packetFromMessage(state, t))
    .filter((p): p is PacketState => p !== null);
  // Cue carriers first, then the latest messages, up to the room left.
  const chosen = new Set<PacketState>();
  for (const p of candidates) if (chosen.size < room && carriesCue(p)) chosen.add(p);
  for (let n = candidates.length - 1; n >= 0 && chosen.size < room; n--) {
    const p = candidates[n];
    if (p) chosen.add(p);
  }
  return candidates.filter((p) => chosen.has(p)).map((p) => ({ ...p, place: 'to' }));
}
