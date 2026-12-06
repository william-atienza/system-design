// The key tag (MON-4, MON-5): key mark, pattern swatch and short hash, in a pill.
import {
  GLYPH_SIZE,
  KEY_HASH_LENGTH,
  KEY_SWATCH_SIZE,
  PACKET_HEIGHT,
  TAG_GAP,
} from '../render/svg/constants.ts';
import type { DrawContext } from '../render/svg/context.ts';
import { dataText, dataWidth, useGlyph } from '../render/svg/glyphs.ts';
import { codePoints, h, type VNode } from '../render/svg/vtree.ts';

/** The width of a key tag for `hash`: key mark, swatch, hash and padding. */
export function keyTagWidth(hash: string): number {
  return 6 + GLYPH_SIZE + TAG_GAP + KEY_SWATCH_SIZE + TAG_GAP + dataWidth(hash) + 6;
}

/** The short hash of a key (R12): `k:` and its last four characters. */
export function keyHash(key: string): string {
  return `k:${codePoints(key).slice(-KEY_HASH_LENGTH).join('')}`;
}

/** MON-4: key mark, pattern swatch, short hash. Left edge at x. `dim` uses the dim twin (MON-5). */
export function keyTag(
  ctx: DrawContext,
  key: string,
  x: number,
  y: number,
  dim: boolean,
): { node: VNode; width: number } {
  const hash = keyHash(key);
  const n = ctx.keys.get(key);
  const swatchX = 6 + GLYPH_SIZE + TAG_GAP;
  const textX = swatchX + KEY_SWATCH_SIZE + TAG_GAP;
  const width = keyTagWidth(hash);
  const node = h(
    'g',
    { class: 'ls-tag ls-tag--key', transform: `translate(${String(x)} ${String(y)})` },
    h('rect', { class: 'ls-tag__box', x: 0, y: -PACKET_HEIGHT / 2, width, height: PACKET_HEIGHT }),
    useGlyph(ctx, 'key', 6, -GLYPH_SIZE / 2, GLYPH_SIZE, 'ls-glyph'),
    n === undefined
      ? null
      : h('rect', {
          class: 'ls-tag__swatch',
          x: swatchX,
          y: -KEY_SWATCH_SIZE / 2,
          width: KEY_SWATCH_SIZE,
          height: KEY_SWATCH_SIZE,
          fill: `url(#${ctx.prefix}key-${String(n)}${dim ? '-dim' : ''})`,
        }),
    dataText({ class: 'ls-tag__text', x: textX, y: 4 }, hash),
  );
  return { node, width };
}
