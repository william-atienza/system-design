// A small drawn icon for the player's own controls and the invariant bar: one path on a 24 px
// grid, stroke only, in the current colour. It is decoration, so it is hidden from assistive
// technology; the words beside it carry the meaning (PAL-2). It does not use the scene's sprite,
// so a control never depends on it.
const SVG_NS = 'http://www.w3.org/2000/svg';

export function iconNode(doc: Document, name: string, path: string, size = 18): Element {
  const svg = doc.createElementNS(SVG_NS, 'svg');
  const set = (el: Element, attrs: Record<string, string>): void => {
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  };
  set(svg, {
    class: `ls-icon ls-glyph-${name}`,
    viewBox: '0 0 24 24',
    width: String(size),
    height: String(size),
    'aria-hidden': 'true',
    focusable: 'false',
  });
  const line = doc.createElementNS(SVG_NS, 'path');
  line.setAttribute('d', path);
  svg.appendChild(line);
  return svg;
}
