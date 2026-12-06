// The sequence stamp (MON-9): a number in a pill with a 1 px outline, 16 px high with fully rounded
// ends. It is 16 px wide for one character and 8 px wider for each further one; above 99 it reads
// `99+`. One renderer serves the retry stamp on a packet and the reduced-motion order badge, so a
// one-character stamp is the 16 px circle it always was.
import { STAMP_SIZE } from '../render/svg/constants.ts';
import { codePoints, h, t, type VNode } from '../render/svg/vtree.ts';

/** The text of a stamp: the number, or `99+` above 99. */
export function stampLabel(n: number): string {
  return n > 99 ? '99+' : String(n);
}

/** The width of a stamp: 16 px for one character, 8 px more for each further one. */
export function stampWidth(n: number): number {
  return STAMP_SIZE + (codePoints(stampLabel(n)).length - 1) * (STAMP_SIZE / 2);
}

/** MON-9: a sequence stamp centred on (x, y). */
export function stamp(n: number, x: number, y: number, cls = ''): VNode {
  const w = stampWidth(n);
  return h(
    'g',
    { class: `ls-stamp${cls ? ` ${cls}` : ''}`, transform: `translate(${String(x)} ${String(y)})` },
    h('rect', {
      class: 'ls-stamp__ring',
      x: -w / 2,
      y: -STAMP_SIZE / 2,
      width: w,
      height: STAMP_SIZE,
      rx: STAMP_SIZE / 2,
    }),
    t('text', { class: 'ls-stamp__text', y: 4 }, stampLabel(n)),
  );
}
