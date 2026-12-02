// The contract's rule for text (issue #89, ASP-58, docs/trace-contract.md "Forbidden characters"):
// no string in a trace may contain a control character (Cc), a format character (Cf) other than
// U+200C and U+200D, U+2028, U+2029 or a noncharacter. They hide or reorder text for a reviewer, and
// the renderer replaces them anyway (U+FFFD). The same list is in tools/contracts/validate.mjs,
// sim-core and lesson-schema; a test compares this copy with the Unicode properties.

const FORBIDDEN: readonly (readonly [number, number])[] = [
  [0x0, 0x1f],
  [0x7f, 0x9f],
  [0xad, 0xad],
  [0x600, 0x605],
  [0x61c, 0x61c],
  [0x6dd, 0x6dd],
  [0x70f, 0x70f],
  [0x890, 0x891],
  [0x8e2, 0x8e2],
  [0x180e, 0x180e],
  [0x200b, 0x200b],
  [0x200e, 0x200f],
  [0x2028, 0x202e],
  [0x2060, 0x2064],
  [0x2066, 0x206f],
  [0xfdd0, 0xfdef],
  [0xfeff, 0xfeff],
  [0xfff9, 0xfffb],
  [0x110bd, 0x110bd],
  [0x110cd, 0x110cd],
  [0x13430, 0x1343f],
  [0x1bca0, 0x1bca3],
  [0x1d173, 0x1d17a],
  [0xe0001, 0xe0001],
  [0xe0020, 0xe007f],
];

/** Whether the code point may not appear in contract text. */
export function isForbiddenCodePoint(cp: number): boolean {
  if ((cp & 0xfffe) === 0xfffe) return true;
  return FORBIDDEN.some(([lo, hi]) => cp >= lo && cp <= hi);
}

/**
 * The first forbidden code point of `value` as upper-case hex (`202E`), or undefined. A lone
 * surrogate is reported too (it cannot be written as UTF-8).
 */
export function forbiddenCharIn(value: string): string | undefined {
  for (let i = 0; i < value.length; i++) {
    let cp = value.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff) {
      const next = value.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        cp = 0x10000 + ((cp - 0xd800) << 10) + (next - 0xdc00);
        i++;
      }
    }
    if ((cp >= 0xd800 && cp <= 0xdfff) || isForbiddenCodePoint(cp)) {
      return cp.toString(16).toUpperCase().padStart(4, '0');
    }
  }
  return undefined;
}
