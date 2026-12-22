// The motion accents (P1-148): what fills the core's hook (anim/accents.ts). `sideEffects` in
// package.json does not list this file, so it fills nothing itself: the page's script does.
export { accents } from '../anim/accents.ts';
export { labels } from './labels.ts';
export { play } from './motion.ts';
