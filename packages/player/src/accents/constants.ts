// Player constants of the motion accents (docs/design-language/tokens.md, "Player constants"), then
// three of the script's own. The build puts each value where it is used.
/** NEP-14: a row enters from this far below its place, in px. */
export const ROW_ENTER_RISE = 6;
/** NEP-22a: the gap a flow dash leaves in the lit line, its period, and the least segment. */
export const FLOW_DASH_GAP = 5;
export const FLOW_DASH_PERIOD = 16;
export const FLOW_SEGMENT_MIN = 24;
/** MOT-16: the width of a ring when it starts and when it ends, in px. */
export const RING_SIZE_FROM = 16;
export const RING_SIZE_TO = 42;
/** NEP-34: the shortest rail with a badge, and from its line to the badge's near side. */
export const LATENCY_BADGE_RAIL_MIN = 96;
export const LATENCY_BADGE_OFFSET = 14;
/** From a badge's side to its text, in px. At 6 the crop of the home hero cuts a badge on a phone. */
export const PAD = 5;
/**
 * When the rest starts, in ms: past the frames in which the card, the timeline and the invariant bar
 * draw (STEP_FRAMES in player/frames.ts), and before the first packet moves.
 */
export const QUIET = 45;
/** Samples of a travel, as the packet's own keyframes have (render/svg/motion.ts). */
export const SAMPLES = 12;
