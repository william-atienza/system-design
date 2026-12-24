// Player constants of the scene camera (docs/design-language/tokens.md, "Player constants").
/** CAM-2: the levels the camera chooses, from the highest, and the levels the learner steps through. */
export const CAMERA_AUTO_LEVELS = [1.3, 1.15, 1] as const;
export const CAMERA_MANUAL_LEVELS = [1, 1.25, 1.5] as const;
/** CAM-15: the pan keys, in the order of the axes: the first two go back, the last two go on. */
export const CAMERA_PAN_KEYS = ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'] as const;
/** CAM-15: how far a pointer goes, in px, before it drags the scene. A shorter one is a click. */
export const DRAG_SLOP = 5;
/** CAM-5: the space around the lit elements, in px, when the viewport shows the whole scene. */
export const CAMERA_LIT_PADDING = 56;
/** RSP-5: the space around what a window must show, in scene px. */
export const CROP_PADDING = 16;
/** CAM-12: the space above a node that the window of compare mode keeps for its chip, in scene px. */
export const CHIP_SPACE = 24;
/** HOME-3: the empty space at each side of the hero's scene, in scene px. */
export const HERO_SPACE = 240;
/** From the last tag of a slip past its order marker, in scene px at scale 0.72. */
export const HERO_MARKER = 21;
/** From the start of a hero row past the time badge below its left node, in the same px. */
export const HERO_BADGE = 66;
/**
 * In compare mode the camera's move starts in the fourth frame after a step change, in ms: the card,
 * the bars and the commit of side B are in the three frames before it (STEP_FRAMES, LAG).
 */
export const COMPARE_WAIT = 51;
