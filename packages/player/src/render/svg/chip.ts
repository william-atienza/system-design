// The state chip (NEP-7 to NEP-9): one upper-case word in a 20 px box, with its role's glyph.
import { chipWord } from '../../scene/vocabulary.ts';
import type { Chip } from '../../scene/types.ts';
import {
  CHIP_GLYPH_GAP,
  CHIP_HANG_INSET,
  CHIP_HEIGHT,
  CHIP_PADDING_X,
  CHIP_WORD_MAX,
  DOUBLE_OUTLINE_GAP,
  GLYPH_SIZE,
  ICON_TILE_SIZE,
  MONO_CHAR_WIDTH,
} from './constants.ts';
import { classes, type DrawContext } from './context.ts';
import { keyHash } from '../../glyphs/key-tag.ts';
import { ROLE_GLYPH, charsIn, dataText, dataWidth, useGlyph } from './glyphs.ts';
import { cut, h, num, t, type VNode } from './vtree.ts';

/** NEP-8: the chip word, at most 14 characters. */
export function chipText(chip: Chip): string {
  return chipWord(chip.word).slice(0, CHIP_WORD_MAX);
}

export function chipWidth(chip: Chip): number {
  const glyph = chip.role ? GLYPH_SIZE + CHIP_GLYPH_GAP : 0;
  return CHIP_PADDING_X * 2 + glyph + chipText(chip).length * MONO_CHAR_WIDTH;
}

/**
 * A node's chip (PAL-15, NEP-7, NEP-7a): it hangs on the node's top edge, its right end
 * CHIP_HANG_INSET inside the node's right side. Every role but Committed
 * is an outlined box on the card with an ink word; Committed alone is a solid fill. The outline
 * style carries the role: solid, broken (Failed), dotted (Waiting) or double (Compensating).
 * The word is fitted to its box with `textLength`, so a fallback font or user text spacing
 * (WCAG 1.4.12) cannot push it out of the box. `nodeWidth` is the node's width
 * and `nodeHeight` the height of its name row, in px. The chip's reference (a key hash or a ref)
 * follows it at the right end of that row, under the name, cut to the room beside the icon tile
 * by code point (QA #86).
 */
export function drawChip(
  ctx: DrawContext,
  chip: Chip,
  nodeWidth: number,
  nodeHeight: number,
  id: string,
): VNode {
  const width = chipWidth(chip);
  const y = -CHIP_HEIGHT / 2;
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
      transform: `translate(${num(nodeWidth - CHIP_HANG_INSET - width)} ${num(y)})`,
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
    refText(
      extra,
      width,
      nodeHeight * REF_BASELINE - y,
      nodeWidth - CHIP_HANG_INSET - ICON_TILE_SIZE - 2 * REF_MARGIN,
    ),
  );
}

/** Space on each side of the icon tile, which the reference keeps clear of. */
const REF_MARGIN = 8;
/** The reference's baseline as a share of its row: clear of the name at every scene scale. */
const REF_BASELINE = 0.91;

/** The reference, ending at x. */
function refText(ref: string | null, x: number, y: number, room: number): VNode | null {
  const fits = charsIn(room);
  if (ref === null || fits < 2) return null;
  return dataText({ class: 'ls-chip__ref', x, y, 'text-anchor': 'end' }, cut(ref, fits));
}

export { dataWidth };
