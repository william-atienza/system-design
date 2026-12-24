// The contract's rule for text (issue #89, ASP-58, docs/trace-contract.md "Forbidden characters"):
// no string in a trace may contain a control character (Cc), a format character (Cf) other than
// U+200C and U+200D, U+2028, U+2029 or a noncharacter. They hide or reorder text for a reviewer, and
// the renderer replaces them anyway (U+FFFD). The same list is in tools/contracts/validate.mjs,
// sim-core and lesson-schema; a test compares this copy with the Unicode properties.

/**
 * One forbidden character. The classes Cc, Cs (a lone surrogate), Zl (U+2028), Zp (U+2029) and the
 * noncharacters are fixed for all Unicode versions, so they go by name. Cf grows with Unicode, and a
 * browser has its own version, so its characters go by number.
 */
const FORBIDDEN =
  /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Noncharacter_Code_Point}\xad\u0600-\u0605\u061c\u06dd\u070f\u0890\u0891\u08e2\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff\ufff9-\ufffb\u{110bd}\u{110cd}\u{13430}-\u{1343f}\u{1bca0}-\u{1bca3}\u{1d173}-\u{1d17a}\u{e0001}\u{e0020}-\u{e007f}]/u;

/** Whether the code point may not appear in contract text. */
export function isForbiddenCodePoint(cp: number): boolean {
  return FORBIDDEN.test(String.fromCodePoint(cp));
}

/**
 * The first forbidden code point of `value` as upper-case hex (`202E`), or undefined. A lone
 * surrogate is reported too (it cannot be written as UTF-8).
 */
export function forbiddenCharIn(value: string): string | undefined {
  return FORBIDDEN.exec(value)?.[0].codePointAt(0)?.toString(16).toUpperCase().padStart(4, '0');
}
