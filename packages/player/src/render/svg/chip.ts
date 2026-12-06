// The state chip (NEP-7 to NEP-9): one upper-case word in a 20 px box, with its role's glyph.
import { chipWord } from '../../scene/vocabulary.ts';
import type { Chip } from '../../scene/types.ts';
import {
  CHIP_GLYPH_GAP,
  CHIP_HEIGHT,
  CHIP_PADDING_X,
  CHIP_WORD_MAX,
  DOUBLE_OUTLINE_GAP,
  GLYPH_SIZE,
  MONO_CHAR_WIDTH,
} from './constants.ts';
import { classes, type DrawContext } from './context.ts';
import { keyHash } from '../../glyphs/key-tag.ts';
import { ROLE_GLYPH, charsIn, dataText, dataWidth, useGlyph } from './glyphs.ts';
import { cut, h, t, type VNode } from './vtree.ts';

/** NEP-8: the chip word, at most 14 characters. */
export function chipText(chip: Chip): string {
  return chipWord(chip.word).slice(0, CHIP_WORD_MAX);
}

export function chipWidth(chip: Chip): number {
  const glyph = chip.role ? GLYPH_SIZE + CHIP_GLYPH_GAP : 0;
  return CHIP_PADDING_X * 2 + glyph + chipText(chip).length * MONO_CHAR_WIDTH;
}

/**
 * A chip at (x, y), top-left, inside a node's content (PAL-15, NEP-7). Every role but Committed
 * is an outlined box on the card with an ink word; Committed alone is a solid fill. The outline
 * style carries the role: solid, broken (Failed), dotted (Waiting) or double (Compensating).
 * The word is fitted to its box with `textLength`, so a fallback font or user text spacing
 * (WCAG 1.4.12) cannot push it out of the box. `room` is the px from x to the node's right edge:
 * the reference beside the chip (a key hash or a ref) is cut to fit it, by code point (QA #86).
 */
export function drawChip(
  ctx: DrawContext,
  chip: Chip,
  x: number,
  y: number,
  id: string,
  room: number,
): VNode {
  const width = chipWidth(chip);
  const glyph = chip.role ? ROLE_GLYPH[chip.role] : null;
  const wordX = CHIP_PADDING_X + (glyph ? GLYPH_SIZE + CHIP_GLYPH_GAP : 0);
  const word = chipText(chip);
  const extra = chip.key !== null ? keyHash(chip.key) : chip.ref;
  const gap = DOUBLE_OUTLINE_GAP;
  return h(
    'g',
    {
      class: classes('ls-chip', `ls-role--${chip.role ?? 'none'}`, chip.fault && 'ls-chip--fault'),
      'data-id': id,
      transform: `translate(${String(x)} ${String(y)})`,
    },
    h('rect', { class: 'ls-chip__box', width, height: CHIP_HEIGHT }),
    chip.role === 'compensating'
      ? h('rect', {
          class: 'ls-chip__inner',
          x: gap,
          y: gap,
          width: width - 2 * gap,
          height: CHIP_HEIGHT - 2 * gap,
        })
      : null,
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
    t(
      'text',
      {
        class: 'ls-chip__word',
        x: wordX,
        y: 14,
        textLength: word.length * MONO_CHAR_WIDTH,
        lengthAdjust: 'spacingAndGlyphs',
      },
      word,
    ),
    refText(extra, width + 6, room - width - 6 - REF_MARGIN),
  );
}

/** Space kept between the reference and the node's right edge. */
const REF_MARGIN = 8;

function refText(ref: string | null, x: number, room: number): VNode | null {
  const fits = charsIn(room);
  if (ref === null || fits < 2) return null;
  return dataText({ class: 'ls-chip__ref', x, y: 14 }, cut(ref, fits));
}

export { dataWidth };
