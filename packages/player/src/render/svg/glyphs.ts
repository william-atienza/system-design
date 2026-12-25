// Sprite references and the shared glyph helpers: icons, state glyphs, mono data text and the
// amount tag (MON-1). The key tag, hold marker and stamps live in `glyphs/`. Icons and state glyphs are `<use>` references to the one sprite that P0-07
// ships (PERF-4): `actor-<icon>` and `glyph-<name>`.
import { formatAmount, type Money } from '../../money.ts';
import type { Role } from '../../scene/types.ts';
import { ICONS as SCHEMA_ICONS } from '../../generated/lesson-v1.ts';
import type { Icon } from '../../types/index.ts';
import { DATA_CHAR_WIDTH, TAG_HEIGHT, TILE_X } from './constants.ts';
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
  transform?: string,
): VNode {
  return h('use', {
    class: cls,
    href: `#${ctx.prefix}glyph-${name}`,
    x,
    y,
    width: size,
    height: size,
    transform,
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

/** CLD-25: the icon of a provider, a symbol of the page. It fills its tile and is not changed. */
export function useLogo(ctx: DrawContext, logo: string, y: number, size: number): VNode {
  return h('use', {
    href: `#${ctx.prefix}logo-${logo}`,
    x: TILE_X,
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
  charWidth = DATA_CHAR_WIDTH,
): VNode {
  return t(
    'text',
    { ...attrs, textLength: codePoints(text).length * charWidth, lengthAdjust: 'spacingAndGlyphs' },
    text,
  );
}

/** MON-1: an amount tag, a box with the amount then the currency code. Left edge at x. */
export function amountTag(money: Money, x: number, y: number): { node: VNode; width: number } {
  const text = formatAmount(money);
  const width = 12 + dataWidth(text);
  const node = h(
    'g',
    { class: 'ls-tag ls-tag--amount', transform: `translate(${String(x)} ${String(y)})` },
    h('rect', { class: 'ls-tag__box', x: 0, y: -TAG_HEIGHT / 2, width, height: TAG_HEIGHT }),
    dataText({ class: 'ls-tag__text ls-amount', x: 6, y: 4 }, text),
  );
  return { node, width };
}
