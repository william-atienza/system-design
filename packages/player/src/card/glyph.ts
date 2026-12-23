// A 16 px glyph from the one sprite (PERF-4): an inline <svg> with a <use> reference. It is
// decoration: the sentence or label beside it says the same in words (PAL-2).
import { makeSvg } from '../icon.ts';
import type { GlyphName } from './types.ts';

export function glyphNode(doc: Document, name: GlyphName, prefix: string): Element {
  return makeSvg(
    doc,
    'svg',
    {
      class: `ls-glyph ls-glyph-${name}`,
      width: '16',
      height: '16',
      'aria-hidden': 'true',
      focusable: 'false',
    },
    [makeSvg(doc, 'use', { href: `#${prefix}glyph-${name}` })],
  );
}
