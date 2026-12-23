// Money in the player (docs/standards.md, Money; ADR-003 `{ minor, currency }`; P0-50).
// An amount is a whole number of minor units held as a canonical decimal string, branded so
// a plain string or a number cannot be passed where money is expected, and always paired with
// its ISO 4217 currency. The engine does the money maths in Rust; the player only parses,
// compares and formats.

import { ERROR_TEXT } from './errors.ts';

declare const minorUnitsBrand: unique symbol;

/** A whole number of minor units as a canonical decimal string, for example "-1050". */
export type MinorUnits = string & { readonly [minorUnitsBrand]: true };

/**
 * The table below as one text, a group for each first letter: the two other letters of each code,
 * then its exponent unless that is 2. `BAMBDHD3` is BAM 2, BBD 2, BHD 3. The names and numbers of
 * an object cost 120 B more on every page (P0-95).
 */
const TABLE =
  'AEDFNLLMDOARSUDWGZN BAMBDDTGNHD3IF0MDNDOBOVRLSDTNWPYNZD ' +
  'CADDFHEHFHWLF4LP0NYOPOURCUCUPVEZK DJF0KKOPZD EGPRNTBUR FJDKP GBPELHSIPMDNF0TQYD ' +
  'HKDNLTGUF IDRLSNRQD3RRSK0 JMDOD3PY0 KESGSHRMF0PWRW0WD3YDZT LAKBPKRRDSLYD3 ' +
  'MADDLGAKDMKNTOPRUURVRWKXNXVYRZN NADGNIOOKPRZD OMR3 PABENGKHPKRLNYG0 QAR RONSDUBWF0 ' +
  'SARBDCRDGEKGDHPLEOSRDSPTNVCYPZL THBJSMTND3OPRYTDWDZS UAHGX0SDSNYI0YUYW4ZS VEDESND0UV0 ' +
  'WST XAF0CDCGOF0PF0 YER ZARMWWG';

/**
 * ISO 4217 minor-unit exponents: a mirror of the engine's pinned table,
 * `crates/sim-core/src/money/iso4217.rs`, in the same order. `test/iso4217.test.ts` fails when the
 * two differ, so the player formats every currency the engine can put in a trace. Codes with no
 * defined minor unit (the X metal and fund codes) are absent, as in the engine.
 */
export const CURRENCY_EXPONENT: Readonly<Record<string, number>> = Object.fromEntries(
  TABLE.split(' ').flatMap((group) =>
    [...group.slice(1).matchAll(/([A-Z]{2})(\d?)/g)].map(([, code = '', exponent]) => [
      group.charAt(0) + code,
      Number(exponent || 2),
    ]),
  ),
);

declare const currencyBrand: unique symbol;

/** An ISO 4217 code of the table. Only `parseMoney` makes one from a text. */
export type CurrencyCode = string & { readonly [currencyBrand]: true };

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
      ERROR_TEXT
        ? `not a canonical minor-unit amount: ${JSON.stringify(text.slice(0, MAX_LENGTH))}`
        : '',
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
    throw new RangeError(
      ERROR_TEXT ? `unsupported currency: ${JSON.stringify(currency.slice(0, 8))}` : '',
    );
  }
  return { minor: parseMinorUnits(minor), currency };
}

/** The exact sum of two amounts of one currency (BigInt, no floating point). */
export function addMinorUnits(a: MinorUnits, b: MinorUnits): MinorUnits {
  return parseMinorUnits((BigInt(a) + BigInt(b)).toString());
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
  const digits = CURRENCY_EXPONENT[money.currency] ?? 0;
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
  const [whole = '', fraction] = formatMoney(money).split('.');
  return `${formatCount(whole)}${fraction === undefined ? '' : `.${fraction}`} ${money.currency}`;
}

/** An invariant amount as the trace carries it: money, or (trace 1.1, #156) a quantity. */
export type WireAmount =
  | { readonly minor: string; readonly currency: string }
  | { readonly qty: string; readonly unit: string };

/**
 * An invariant amount as text: money as formatAmount writes it, a quantity as its count grouped
 * the same way, then its unit in words: "1 500 milliseconds" (trace 1.1, #156). Text only: the
 * invariant bar and the state diff use `formatCount` and their own unit words (#156 slice 2).
 */
export function formatWireAmount(amount: WireAmount): string {
  if ('minor' in amount) return formatAmount(parseMoney(amount.minor, amount.currency));
  return `${formatCount(amount.qty)} ${unitWords(amount)}`;
}

/** K-27: a unit in words, without its plural `s` at a count of 1. The trace names it in the plural. */
export function unitWords({ qty, unit }: { readonly qty: string; readonly unit: string }): string {
  const words = unit.replaceAll('-', ' ');
  return /^-?1$/.test(qty) ? words.replace(/([^s])s(?= per |$)/, '$1') : words;
}

/** A quantity's count from its integer string, digits grouped in threes, a true minus. */
export function formatCount(qty: string): string {
  const negative = qty.startsWith('-');
  const grouped = (negative ? qty.slice(1) : qty).replace(/\B(?=(\d{3})+(?!\d))/g, GROUP);
  return `${negative ? MINUS : ''}${grouped}`;
}

/** formatAmount with an explicit sign, "+" for a positive amount (INV-5 discrepancies). */
export function formatSignedAmount(money: Money): string {
  const text = formatAmount(money);
  return compareMinorUnits(money.minor, parseMinorUnits('0')) > 0 ? `+${text}` : text;
}
