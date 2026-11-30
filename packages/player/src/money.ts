// Money in the player (docs/standards.md, Money; P0-50).
// An amount is a whole number of minor units (cents, centavos) held as a decimal string,
// branded so a plain string or a number cannot be passed where money is expected.
// The engine does the money maths in Rust; the player only parses, compares and formats.

declare const minorUnitsBrand: unique symbol;

/** A whole number of minor units as a canonical decimal string, for example "-1050". */
export type MinorUnits = string & { readonly [minorUnitsBrand]: true };

const CANONICAL = /^-?(0|[1-9][0-9]*)$/;

/** Parse a canonical integer string into MinorUnits. Rejects decimals, exponents, "-0" and padding. */
export function parseMinorUnits(text: string): MinorUnits {
  if (!CANONICAL.test(text) || text === '-0') {
    throw new RangeError(`not a canonical minor-unit amount: ${JSON.stringify(text)}`);
  }
  return text as MinorUnits;
}

/** Compare two amounts exactly (BigInt, no floating point). Returns -1, 0 or 1. */
export function compareMinorUnits(a: MinorUnits, b: MinorUnits): -1 | 0 | 1 {
  const x = BigInt(a);
  const y = BigInt(b);
  if (x < y) return -1;
  if (x > y) return 1;
  return 0;
}

/**
 * Format an amount for display with a fixed number of minor-unit digits (2 for PHP or USD),
 * without floating point. Grouping and currency symbols belong to the caller's locale code.
 */
export function formatMinorUnits(value: MinorUnits, digits: number): string {
  if (!Number.isInteger(digits) || digits < 0 || digits > 4) {
    throw new RangeError(`unsupported minor-unit digits: ${String(digits)}`);
  }
  const negative = value.startsWith('-');
  const magnitude = negative ? value.slice(1) : value;
  if (digits === 0) return value;
  const padded = magnitude.padStart(digits + 1, '0');
  const cut = padded.length - digits;
  return `${negative ? '-' : ''}${padded.slice(0, cut)}.${padded.slice(cut)}`;
}
