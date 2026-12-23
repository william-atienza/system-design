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
 * ISO 4217 minor-unit exponents: a mirror of the engine's pinned table,
 * `crates/sim-core/src/money/iso4217.rs`, in the same order. `test/iso4217.test.ts` fails when the
 * two differ, so the player formats every currency the engine can put in a trace. Codes with no
 * defined minor unit (the X metal and fund codes) are absent, as in the engine.
 */
export const CURRENCY_EXPONENT = {
  AED: 2,
  AFN: 2,
  ALL: 2,
  AMD: 2,
  AOA: 2,
  ARS: 2,
  AUD: 2,
  AWG: 2,
  AZN: 2,
  BAM: 2,
  BBD: 2,
  BDT: 2,
  BGN: 2,
  BHD: 3,
  BIF: 0,
  BMD: 2,
  BND: 2,
  BOB: 2,
  BOV: 2,
  BRL: 2,
  BSD: 2,
  BTN: 2,
  BWP: 2,
  BYN: 2,
  BZD: 2,
  CAD: 2,
  CDF: 2,
  CHE: 2,
  CHF: 2,
  CHW: 2,
  CLF: 4,
  CLP: 0,
  CNY: 2,
  COP: 2,
  COU: 2,
  CRC: 2,
  CUC: 2,
  CUP: 2,
  CVE: 2,
  CZK: 2,
  DJF: 0,
  DKK: 2,
  DOP: 2,
  DZD: 2,
  EGP: 2,
  ERN: 2,
  ETB: 2,
  EUR: 2,
  FJD: 2,
  FKP: 2,
  GBP: 2,
  GEL: 2,
  GHS: 2,
  GIP: 2,
  GMD: 2,
  GNF: 0,
  GTQ: 2,
  GYD: 2,
  HKD: 2,
  HNL: 2,
  HTG: 2,
  HUF: 2,
  IDR: 2,
  ILS: 2,
  INR: 2,
  IQD: 3,
  IRR: 2,
  ISK: 0,
  JMD: 2,
  JOD: 3,
  JPY: 0,
  KES: 2,
  KGS: 2,
  KHR: 2,
  KMF: 0,
  KPW: 2,
  KRW: 0,
  KWD: 3,
  KYD: 2,
  KZT: 2,
  LAK: 2,
  LBP: 2,
  LKR: 2,
  LRD: 2,
  LSL: 2,
  LYD: 3,
  MAD: 2,
  MDL: 2,
  MGA: 2,
  MKD: 2,
  MMK: 2,
  MNT: 2,
  MOP: 2,
  MRU: 2,
  MUR: 2,
  MVR: 2,
  MWK: 2,
  MXN: 2,
  MXV: 2,
  MYR: 2,
  MZN: 2,
  NAD: 2,
  NGN: 2,
  NIO: 2,
  NOK: 2,
  NPR: 2,
  NZD: 2,
  OMR: 3,
  PAB: 2,
  PEN: 2,
  PGK: 2,
  PHP: 2,
  PKR: 2,
  PLN: 2,
  PYG: 0,
  QAR: 2,
  RON: 2,
  RSD: 2,
  RUB: 2,
  RWF: 0,
  SAR: 2,
  SBD: 2,
  SCR: 2,
  SDG: 2,
  SEK: 2,
  SGD: 2,
  SHP: 2,
  SLE: 2,
  SOS: 2,
  SRD: 2,
  SSP: 2,
  STN: 2,
  SVC: 2,
  SYP: 2,
  SZL: 2,
  THB: 2,
  TJS: 2,
  TMT: 2,
  TND: 3,
  TOP: 2,
  TRY: 2,
  TTD: 2,
  TWD: 2,
  TZS: 2,
  UAH: 2,
  UGX: 0,
  USD: 2,
  USN: 2,
  UYI: 0,
  UYU: 2,
  UYW: 4,
  UZS: 2,
  VED: 2,
  VES: 2,
  VND: 0,
  VUV: 0,
  WST: 2,
  XAF: 0,
  XCD: 2,
  XCG: 2,
  XOF: 0,
  XPF: 0,
  YER: 2,
  ZAR: 2,
  ZMW: 2,
  ZWG: 2,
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
