// The state chip (NEP-7 to NEP-9): one upper-case word in a 20 px box, with its role's glyph.
import { chipWord } from '../../scene/vocabulary.ts';
import type { Chip } from '../../scene/types.ts';
import {
  CHIP_GLYPH_GAP,
  CHIP_HEIGHT,
  CHIP_PADDING_X,
  CHIP_WORD_MAX,
  GLYPH_SIZE,
  MONO_CHAR_WIDTH,
} from './constants.ts';
import { classes, type DrawContext } from './context.ts';
import { ROLE_GLYPH, dataWidth, keyHash, useGlyph } from './glyphs.ts';
import { h, t, type VNode } from './vtree.ts';

/** NEP-8: the chip word, at most 14 characters. */
export function chipText(chip: Chip): string {
  return chipWord(chip.word).slice(0, CHIP_WORD_MAX);
}

export function chipWidth(chip: Chip): number {
  const glyph = chip.role ? GLYPH_SIZE + CHIP_GLYPH_GAP : 0;
  return CHIP_PADDING_X * 2 + glyph + chipText(chip).length * MONO_CHAR_WIDTH;
}

/** A chip at (x, y), top-left, inside a node's content. `id` names it for the animation driver. */
export function drawChip(ctx: DrawContext, chip: Chip, x: number, y: number, id: string): VNode {
  const width = chipWidth(chip);
  const glyph = chip.role ? ROLE_GLYPH[chip.role] : null;
  const wordX = CHIP_PADDING_X + (glyph ? GLYPH_SIZE + CHIP_GLYPH_GAP : 0);
  const extra = chip.key !== null ? keyHash(chip.key) : chip.ref;
  return h(
    'g',
    {
      class: classes('ls-chip', `ls-role--${chip.role ?? 'none'}`, chip.fault && 'ls-chip--fault'),
      'data-id': id,
      transform: `translate(${String(x)} ${String(y)})`,
    },
    h('rect', { class: 'ls-chip__box', width, height: CHIP_HEIGHT }),
    glyph
      ? useGlyph(
          ctx,
          glyph,
          CHIP_PADDING_X,
          (CHIP_HEIGHT - GLYPH_SIZE) / 2,
          GLYPH_SIZE,
          'ls-chip__glyph',
        )
      : null,
    t('text', { class: 'ls-chip__word', x: wordX, y: 14 }, chipText(chip)),
    extra !== null ? t('text', { class: 'ls-chip__ref', x: width + 6, y: 14 }, extra) : null,
  );
}

export { dataWidth };
