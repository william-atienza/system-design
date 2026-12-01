// Money in the player (docs/standards.md, Money; ADR-003 `{ minor, currency }`; P0-50).
// An amount is a whole number of minor units held as a canonical decimal string, branded so
// a plain string or a number cannot be passed where money is expected, and always paired with
// its ISO 4217 currency. The engine does the money maths in Rust; the player only parses,
// compares and formats.

declare const minorUnitsBrand: unique symbol;

/** A whole number of minor units as a canonical decimal string, for example "-1050". */
export type MinorUnits = string & { readonly [minorUnitsBrand]: true };

/**
 * ISO 4217 minor-unit exponents for the currencies the lessons use. Pinned here; a new currency
 * is added with its exponent from the ISO 4217 list. Codes with no defined minor unit are not allowed.
 */
export const CURRENCY_EXPONENT = {
  PHP: 2,
  USD: 2,
  EUR: 2,
  GBP: 2,
  SGD: 2,
  JPY: 0,
  KRW: 0,
  KWD: 3,
  BHD: 3,
  CLF: 4,
} as const satisfies Record<string, 0 | 2 | 3 | 4>;

export type CurrencyCode = keyof typeof CURRENCY_EXPONENT;

/** An amount and its currency, as on the wire: `{ "minor": "12000", "currency": "EUR" }`. */
export interface Money {
  readonly minor: MinorUnits;
  readonly currency: CurrencyCode;
}

const CANONICAL = /^-?(0|[1-9][0-9]*)$/;
/** Longest accepted string; P0-12 fixes the integer range. Caps work done on untrusted input. */
const MAX_LENGTH = 40;

/** Parse a canonical integer string into MinorUnits. Rejects decimals, exponents, "-0" and padding. */
export function parseMinorUnits(text: string): MinorUnits {
  if (text.length > MAX_LENGTH || !CANONICAL.test(text) || text === '-0') {
    throw new RangeError(
      `not a canonical minor-unit amount: ${JSON.stringify(text.slice(0, MAX_LENGTH))}`,
    );
  }
  // eslint-disable-next-line no-restricted-syntax -- the one validated constructor of MinorUnits
  return text as MinorUnits;
}

function isCurrencyCode(code: string): code is CurrencyCode {
  return Object.hasOwn(CURRENCY_EXPONENT, code);
}

/** Parse a wire value `{ minor, currency }`. Unknown currencies are rejected. */
export function parseMoney(minor: string, currency: string): Money {
  if (!isCurrencyCode(currency)) {
    throw new RangeError(`unsupported currency: ${JSON.stringify(currency.slice(0, 8))}`);
  }
  return { minor: parseMinorUnits(minor), currency };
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
 * Format money for display with its currency's exponent, without floating point, for example
 * PHP "1050" -> "10.50", JPY "1050" -> "1050", KWD "1050" -> "1.050". Grouping and symbols
 * belong to the caller's locale code.
 */
export function formatMoney(money: Money): string {
  const digits = CURRENCY_EXPONENT[money.currency];
  const value: string = money.minor;
  if (digits === 0) return value;
  const negative = value.startsWith('-');
  const magnitude = negative ? value.slice(1) : value;
  const padded = magnitude.padStart(digits + 1, '0');
  const cut = padded.length - digits;
  return `${negative ? '-' : ''}${padded.slice(0, cut)}.${padded.slice(cut)}`;
}

/** U+202F narrow no-break space: the digit-group separator of TYP-12. */
const GROUP = ' ';
/** U+2212 minus sign (PAL-4). */
const MINUS = '−';

/**
 * An amount for display in a scene (TYP-10 to TYP-13): digits grouped in threes with a narrow
 * no-break space, a full stop as decimal mark, U+2212 for minus, then one space and the ISO 4217
 * code. EUR "1200000" gives "12 000.00 EUR" (the gaps are U+202F). No floating point is used.
 */
export function formatAmount(money: Money): string {
  const plain = formatMoney(money);
  const negative = plain.startsWith('-');
  const unsigned = negative ? plain.slice(1) : plain;
  const [whole = '', fraction] = unsigned.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, GROUP);
  const number = fraction === undefined ? grouped : `${grouped}.${fraction}`;
  return `${negative ? MINUS : ''}${number} ${money.currency}`;
}

/** formatAmount with an explicit sign, "+" for a positive amount (INV-5 discrepancies). */
export function formatSignedAmount(money: Money): string {
  const text = formatAmount(money);
  return compareMinorUnits(money.minor, parseMinorUnits('0')) > 0 ? `+${text}` : text;
}
