// A 16 px glyph from the one sprite (PERF-4): an inline <svg> with a <use> reference. It is
// decoration: the sentence or label beside it says the same in words (PAL-2).
import type { GlyphName } from './types.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';

export function glyphNode(doc: Document, name: GlyphName, prefix: string): Element {
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', `ls-glyph ls-glyph-${name}`);
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const use = doc.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `#${prefix}glyph-${name}`);
  svg.appendChild(use);
  return svg;
}
