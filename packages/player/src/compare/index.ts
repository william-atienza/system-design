// Compare mode (P1-24), exported from `@sda/player` (docs/player-architecture.md, "Compare mode").
export { mountCompare, type Compare } from './mode.ts';
export { compareDesigns, defaultPair, type CompareDesign } from './designs.ts';
export { hasEnded, stripRows, tally, type StripRow, type Tally } from './strip.ts';
export { linkClock } from './clock.ts';
