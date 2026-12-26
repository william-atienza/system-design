// Player constants of the Ledger Sheet specification (docs/design-language/tokens.md, "Player
// constants"; ID-3). Sizes in scene px for frames, in px for sprites.
export const NODE_WIDTH = 272;
export const NODE_HEIGHT = 64;
export const STORE_WIDTH = 352;
/** NEP-11: a store node is 96 + 24 × n high. */
export const STORE_BASE_HEIGHT = 96;
export const STORE_ROW_HEIGHT = 24;
export const STORE_GUTTER_WIDTH = 16;
export const STORE_COLUMNS_MAX = 3;
export const ZONE_RULE_OFFSET = 32;
/** ID-12: a zone label ends this far inside the scene's right edge, this far below its rule. */
export const ZONE_LABEL_INSET = 12;
export const ZONE_LABEL_DROP = 18;
export const EDGE_PORT_SHIFT = 8;
export const EDGE_BEND_OFFSET = 16;
/** NEP-18 rule 3a: the least length of a bent pair beside its upper node: a slip rests on it. */
export const EDGE_BEND_ROOM = 96;
/** NEP-18 rule 3b: a side entry is this far below the top of its store, and as far beside it. */
export const EDGE_ENTRY = 24;
/** NEP-18 rule 1: |dy| of at least this uses the top and bottom sides. */
export const EDGE_VERTICAL_MIN = 48;
export const EDGE_RADIUS = 8;
export const ARROWHEAD_LENGTH = 8;
export const ARROWHEAD_WIDTH = 9;
export const CHEVRON_SIZE = 6;
export const CHEVRON_PITCH = 16;
export const CHEVRON_COUNT = 3;
export const EDGE_BADGE_SIZE = 16;
export const PACKET_HEIGHT = 22;
export const PACKET_WIDTH_BASE = 28;
export const PACKET_WIDTH_PER_CHAR = 8;
/** NEP-23: a label with more characters than this has narrower letters. */
export const PACKET_LABEL_WIDE = 4;
/** NEP-23: a label with more characters than this has no chevron before it. */
export const PACKET_LABEL_CHEVRON = 5;
/** NEP-23: the width of a long slip for each character of its label, and of one narrower letter. */
export const PACKET_WIDTH_PER_CHAR_LONG = 7;
export const LONG_LABEL_CHAR_WIDTH = 6.72;
/** A11Y-33: how far past its route's end a packet may rest when no place on a short route is free. */
export const REST_PAST = 4;
export const PACKET_NOTCH = 4;
export const PACKET_POINT = 4;
/** MON-1: the height of an amount tag and of a key tag. */
export const TAG_HEIGHT = 20;
export const TAG_GAP = 4;
export const KEY_SWATCH_SIZE = 12;
export const KEY_HASH_LENGTH = 4;
export const KEY_PATTERNS_MAX = 4;
export const ORDER_BADGE_OFFSET = 8;
export const STAMP_SIZE = 16;
export const CHIP_HEIGHT = 20;
export const CHIP_PADDING_X = 6;
export const CHIP_GLYPH_GAP = 4;
export const CHIP_WORD_MAX = 14;
/** NEP-7a: from the right end of a node's chip to the node's right side. */
export const CHIP_HANG_INSET = 10;
/** NEP-7a: the baseline of a chip's reference, as a share of the height of the node's name row. */
export const REF_BASELINE = 0.91;
export const GLYPH_SIZE = 12;
/** NEP-2, NEP-10: the icon tile of a node and of a store, and the icon inside it. */
export const ICON_TILE_SIZE = 30;
export const ICON_TILE_SIZE_STORE = 24;
export const TILE_ICON_SIZE = 18;
/** NEP-2: the icon tile's left edge, and the space from the tile to the name. */
export const TILE_X = 8;
export const NAME_GAP = 10;
/** ID-24: how far a node's plate lies below the node. */
export const NODE_PLATE_OFFSET = 4;
/** PAL-15: a double outline is two 1 px lines this far apart. */
export const DOUBLE_OUTLINE_GAP = 2;
/** Width of one character in the 12 px mono roles, with caps tracking (0.6 em + 0.04 em). */
export const MONO_CHAR_WIDTH = 7.68;
/** Width of one character of 12 px mono data text, without tracking (0.6 em). */
export const DATA_CHAR_WIDTH = 7.2;
export const SCENE_SCALE_MIN = 0.72;
export const SCENE_SCALE_MAX = 1;
