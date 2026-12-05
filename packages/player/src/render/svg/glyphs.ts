// Sprite references and the money glyphs: amount tag, key tag, hold marker and sequence stamp
// (MON-1 to MON-13). Icons and state glyphs are `<use>` references to the one sprite that P0-07
// ships (PERF-4): `actor-<icon>` and `glyph-<name>`.
import { formatAmount, type Money } from '../../money.ts';
import type { Role } from '../../scene/types.ts';
import { ICONS as SCHEMA_ICONS } from '../../generated/lesson-v1.ts';
import type { Icon } from '../../types/index.ts';
import {
  DATA_CHAR_WIDTH,
  GLYPH_SIZE,
  KEY_HASH_LENGTH,
  KEY_SWATCH_SIZE,
  PACKET_HEIGHT,
  STAMP_SIZE,
  TAG_GAP,
} from './constants.ts';
import type { DrawContext } from './context.ts';
import { codePoints, h, t, type VNode } from './vtree.ts';

export type GlyphName =
  'tick' | 'cross' | 'hourglass' | 'back' | 'chevron' | 'key' | 'seal' | 'unknown';

/** PAL-15 state cues: the glyph of each role. */
export const ROLE_GLYPH: Readonly<Record<Role, GlyphName>> = {
  'in-flight': 'chevron',
  committed: 'tick',
  failed: 'cross',
  compensating: 'back',
  waiting: 'hourglass',
  unknown: 'unknown',
};

export function useGlyph(
  ctx: DrawContext,
  name: GlyphName,
  x: number,
  y: number,
  size: number,
  cls: string,
): VNode {
  return h('use', {
    class: cls,
    href: `#${ctx.prefix}glyph-${name}`,
    x,
    y,
    width: size,
    height: size,
    'aria-hidden': 'true',
  });
}

/** Every actor icon: the schema's Icon::ALL, generated from the lesson schema. */
export const ICONS: ReadonlySet<string> = new Set(SCHEMA_ICONS);

/** The icon to draw: `icon` when it is a known icon, the generic worker otherwise. */
export function iconOf(icon: string): Icon {
  return ICONS.has(icon) ? (icon as Icon) : 'worker';
}

export function useIcon(ctx: DrawContext, icon: string, x: number, y: number, size: number): VNode {
  return h('use', {
    class: 'ls-icon',
    href: `#${ctx.prefix}actor-${iconOf(icon)}`,
    x,
    y,
    width: size,
    height: size,
    'aria-hidden': 'true',
  });
}

/** Width of mono data text. */
export function dataWidth(text: string): number {
  return codePoints(text).length * DATA_CHAR_WIDTH;
}

/**
 * How many characters of `char` px fit in `width` px. Widths are sums of 7.2 px advances, so the
 * quotient can land a hair under a whole number (65.6 - 8 is 7.999... advances of 7.2): a small
 * tolerance keeps a column sized to its text from cutting that text (AppSec #86).
 */
export function charsIn(width: number, char = DATA_CHAR_WIDTH): number {
  return Math.floor(width / char + 1e-6);
}

/**
 * Mono data text with its advance fixed by `textLength` (WCAG 1.4.12): user letter or word
 * spacing then compresses the glyphs instead of pushing the text into the next column or tag.
 */
export function dataText(
  attrs: Readonly<Record<string, string | number | undefined>>,
  text: string,
): VNode {
  return t(
    'text',
    { ...attrs, textLength: dataWidth(text), lengthAdjust: 'spacingAndGlyphs' },
    text,
  );
}

/** The width of a key tag for `hash`: key mark, swatch, hash and padding. */
export function keyTagWidth(hash: string): number {
  return 6 + GLYPH_SIZE + TAG_GAP + KEY_SWATCH_SIZE + TAG_GAP + dataWidth(hash) + 6;
}

/** MON-1: an amount tag, a pill with the amount then the currency code. Left edge at x. */
export function amountTag(money: Money, x: number, y: number): { node: VNode; width: number } {
  const text = formatAmount(money);
  const width = 12 + dataWidth(text);
  const node = h(
    'g',
    { class: 'ls-tag ls-tag--amount', transform: `translate(${String(x)} ${String(y)})` },
    h('rect', { class: 'ls-tag__box', x: 0, y: -PACKET_HEIGHT / 2, width, height: PACKET_HEIGHT }),
    dataText({ class: 'ls-tag__text ls-amount', x: 6, y: 4 }, text),
  );
  return { node, width };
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

/** MON-12 and R11: a hold marker, `[120.00 EUR]`. */
export function holdMarker(money: Money, x: number, y: number): VNode {
  return dataText({ class: 'ls-hold ls-amount', x, y }, `[${formatAmount(money)}]`);
}

/** MON-9: a sequence stamp, a number in a 16 px circle; above 99 it reads `99+`. */
export function stamp(n: number, x: number, y: number, cls = ''): VNode {
  const label = n > 99 ? '99+' : String(n);
  return h(
    'g',
    { class: `ls-stamp${cls ? ` ${cls}` : ''}`, transform: `translate(${String(x)} ${String(y)})` },
    h('circle', { class: 'ls-stamp__ring', r: STAMP_SIZE / 2 }),
    t('text', { class: 'ls-stamp__text', y: 4 }, label),
  );
}
