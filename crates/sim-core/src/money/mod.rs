//! Exact, currency-aware money: [`Money`], [`Currency`], [`Rate`] and [`RoundingMode`].
//!
//! The rules (lesson B7, `docs/standards.md` "Money"):
//!
//! - **Integer width.** `Money` counts minor units in an `i128`. That holds any real amount
//!   in any currency (about 1.7 × 10^38 minor units) and sums of many of them. The products
//!   in [`Money::apply_rate`] and [`Money::mul_div`] are formed on `u128` magnitudes, so they
//!   reach twice that before overflowing, and are signed only after rounding. The contract's 40-character limit is the
//!   length of `i128::MIN`; the engine's money range is `i128`, so a 40-character string
//!   beyond it is refused as [`Error::AmountOverflow`] (ADR-002 amendment, P0-12). An `i64`
//!   would overflow at 9.2 × 10^18 minor units,
//!   which a hyperinflation currency or an aggregate in a 3-decimal currency can reach.
//! - **No floats** anywhere, tests too.
//! - **Checked arithmetic.** Every operation returns `Result`. Overflow, currency mismatch
//!   and division by zero are [`Error`] variants. There are no operator traits, because
//!   `+` cannot return an error.
//! - **Separate types.** Amounts are [`Money`], rates are [`Rate`] (18 fixed decimals),
//!   quantities are plain integers. None converts into another without a named function.
//! - **Named rounding.** Every function that can produce a fraction of a minor unit takes a
//!   [`RoundingMode`]; there is no default. The rounding point is that function: the result
//!   is rounded once, there, and never again.
//! - **Allocation** splits by largest remainder with ties to the lowest index; parts always
//!   sum to the whole ([`Money::allocate`]).
//! - **Wire form** is the contract's `{minor, currency}` ([`Money::parse`], [`Money::to_wire`]).
//!
//! Money errors share the crate's one [`Error`] enum, so a caller matches one type.

pub mod allocate;
pub mod currency;
pub mod iso4217;
pub mod rate;
pub mod rounding;

use alloc::vec::Vec;
use core::cmp::Ordering;
use core::fmt;

pub use currency::Currency;
pub use rate::{RATE_SCALE, Rate};
pub use rounding::RoundingMode;

use crate::error::Error;
use crate::trace::WireMoney;

/// Longest minor-unit string on the wire, counting the sign.
const MINOR_STRING_MAX: usize = 40;

/// An amount: an integer count of minor units in one currency.
///
/// `Money` is ordered only within a currency ([`Money::checked_cmp`]); it does not implement
/// `Ord`, because comparing EUR with JPY has no meaning.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct Money {
    minor: i128,
    currency: Currency,
}

impl Money {
    /// `minor` minor units of `currency`.
    #[must_use]
    pub const fn from_minor(minor: i128, currency: Currency) -> Self {
        Self { minor, currency }
    }

    /// Zero in `currency`.
    #[must_use]
    pub const fn zero(currency: Currency) -> Self {
        Self::from_minor(0, currency)
    }

    /// The count of minor units.
    #[must_use]
    pub const fn minor(self) -> i128 {
        self.minor
    }

    /// The currency.
    #[must_use]
    pub const fn currency(self) -> Currency {
        self.currency
    }

    /// `true` for zero.
    #[must_use]
    pub const fn is_zero(self) -> bool {
        self.minor == 0
    }

    /// `true` below zero.
    #[must_use]
    pub const fn is_negative(self) -> bool {
        self.minor < 0
    }

    fn same_currency(self, other: Self) -> Result<(), Error> {
        if self.currency == other.currency {
            Ok(())
        } else {
            Err(Error::CurrencyMismatch)
        }
    }

    /// `self + other`.
    ///
    /// # Errors
    /// [`Error::CurrencyMismatch`] or [`Error::AmountOverflow`].
    pub fn checked_add(self, other: Self) -> Result<Self, Error> {
        self.same_currency(other)?;
        let minor = self
            .minor
            .checked_add(other.minor)
            .ok_or(Error::AmountOverflow)?;
        Ok(Self::from_minor(minor, self.currency))
    }

    /// `self - other`.
    ///
    /// # Errors
    /// [`Error::CurrencyMismatch`] or [`Error::AmountOverflow`].
    pub fn checked_sub(self, other: Self) -> Result<Self, Error> {
        self.same_currency(other)?;
        let minor = self
            .minor
            .checked_sub(other.minor)
            .ok_or(Error::AmountOverflow)?;
        Ok(Self::from_minor(minor, self.currency))
    }

    /// `-self`.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`] for the most negative amount.
    pub fn checked_neg(self) -> Result<Self, Error> {
        let minor = self.minor.checked_neg().ok_or(Error::AmountOverflow)?;
        Ok(Self::from_minor(minor, self.currency))
    }

    /// `|self|`.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`] for the most negative amount.
    pub fn checked_abs(self) -> Result<Self, Error> {
        let minor = self.minor.checked_abs().ok_or(Error::AmountOverflow)?;
        Ok(Self::from_minor(minor, self.currency))
    }

    /// `self × count`, for a whole number of items. Exact; no rounding.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`].
    pub fn checked_mul_int(self, count: i128) -> Result<Self, Error> {
        let minor = self.minor.checked_mul(count).ok_or(Error::AmountOverflow)?;
        Ok(Self::from_minor(minor, self.currency))
    }

    /// Compares two amounts in the same currency.
    ///
    /// # Errors
    /// [`Error::CurrencyMismatch`].
    pub fn checked_cmp(self, other: Self) -> Result<Ordering, Error> {
        self.same_currency(other)?;
        Ok(self.minor.cmp(&other.minor))
    }

    /// Sums amounts that all share `currency`. An empty list is zero.
    ///
    /// # Errors
    /// [`Error::CurrencyMismatch`] or [`Error::AmountOverflow`].
    pub fn checked_sum<I: IntoIterator<Item = Self>>(
        currency: Currency,
        amounts: I,
    ) -> Result<Self, Error> {
        amounts
            .into_iter()
            .try_fold(Self::zero(currency), Self::checked_add)
    }

    /// `self × rate`, rounded once to a whole minor unit with `mode`. This is the rounding
    /// point for fees, interest and other rate calculations.
    ///
    /// For example 1.00 EUR × 0.003 is 0.3 cent: half-up and half-even give 0.00 (MF-53),
    /// away-from-zero gives 0.01.
    ///
    /// The product is formed on unsigned 128-bit magnitudes and signed after rounding
    /// ([`rounding::mul_div_round`]), so a charge and its full refund always give opposite
    /// results or the same error (MF-54).
    ///
    /// # Errors
    /// [`Error::AmountOverflow`] if `|minor| × |rate units|` exceeds `u128::MAX`, or the
    /// rounded result's magnitude exceeds `i128::MAX`.
    pub fn apply_rate(self, rate: Rate, mode: RoundingMode) -> Result<Self, Error> {
        let minor = rounding::mul_div_round(self.minor, rate.units(), RATE_SCALE, mode)?;
        Ok(Self::from_minor(minor, self.currency))
    }

    /// `self × numerator ÷ denominator`, rounded once with `mode`. For ratios that are not
    /// rates, such as pro-rating by days (`30 ÷ 365`).
    ///
    /// Sign-symmetric like [`Money::apply_rate`]: the product is formed on unsigned
    /// magnitudes and signed after rounding.
    ///
    /// # Errors
    /// [`Error::DivideByZero`], or [`Error::AmountOverflow`] if `|minor| × |numerator|`
    /// exceeds `u128::MAX` or the rounded result's magnitude exceeds `i128::MAX`.
    pub fn mul_div(
        self,
        numerator: i128,
        denominator: i128,
        mode: RoundingMode,
    ) -> Result<Self, Error> {
        let minor = rounding::mul_div_round(self.minor, numerator, denominator, mode)?;
        Ok(Self::from_minor(minor, self.currency))
    }

    /// Splits the amount by `weights` with the largest-remainder method; the parts always sum
    /// to `self`. See [`allocate::allocate`].
    ///
    /// # Errors
    /// [`Error::DivideByZero`] if the weights sum to zero, or [`Error::AmountOverflow`].
    pub fn allocate(self, weights: &[u64]) -> Result<Vec<Self>, Error> {
        Ok(allocate::allocate(self.minor, weights)?
            .into_iter()
            .map(|m| Self::from_minor(m, self.currency))
            .collect())
    }

    /// Splits the amount into `parts` near-equal parts; earlier parts get the extra units.
    ///
    /// # Errors
    /// [`Error::DivideByZero`] if `parts` is 0.
    pub fn split_even(self, parts: u32) -> Result<Vec<Self>, Error> {
        let count = usize::try_from(parts).map_err(|_| Error::AmountOverflow)?;
        let weights: Vec<u64> = core::iter::repeat_n(1, count).collect();
        self.allocate(&weights)
    }

    /// Parses the wire form: a minor-unit string and a currency code.
    ///
    /// The string must be `^(0|-?[1-9][0-9]*)$` and at most 40 characters: no decimal point,
    /// exponent, plus sign, whitespace, leading zero or negative zero.
    ///
    /// # Errors
    /// [`Error::InvalidAmount`], [`Error::AmountOverflow`] or [`Error::UnknownCurrency`].
    pub fn parse(minor: &str, currency: &str) -> Result<Self, Error> {
        let currency = Currency::from_code(currency)?;
        Ok(Self::from_minor(parse_minor(minor)?, currency))
    }

    /// Reads contract money, checking the currency against the pinned table.
    ///
    /// # Errors
    /// [`Error::UnknownCurrency`].
    pub fn from_wire(wire: WireMoney) -> Result<Self, Error> {
        let currency = Currency::from_code(wire.currency.as_str())?;
        Ok(Self::from_minor(wire.minor, currency))
    }

    /// The contract shape for traces.
    #[must_use]
    pub const fn to_wire(self) -> WireMoney {
        WireMoney::new(self.minor, self.currency.code())
    }
}

impl From<Money> for WireMoney {
    fn from(m: Money) -> Self {
        m.to_wire()
    }
}

/// Writes `12000 EUR`: minor units and code, never a formatted major amount. Display
/// formatting for people happens only at the edge, in the player (MF-55).
impl fmt::Display for Money {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{} {}", self.minor, self.currency)
    }
}

fn parse_minor(s: &str) -> Result<i128, Error> {
    if s.is_empty() || s.len() > MINOR_STRING_MAX {
        return Err(Error::InvalidAmount);
    }
    let (negative, digits) = match s.strip_prefix('-') {
        Some(rest) => (true, rest),
        None => (false, s),
    };
    let well_formed = digits == "0" && !negative
        || matches!(digits.as_bytes().first(), Some(b'1'..=b'9'))
            && digits.bytes().all(|b| b.is_ascii_digit());
    if !well_formed {
        return Err(Error::InvalidAmount);
    }
    // Accumulate toward the sign so i128::MIN parses without overflowing on its magnitude.
    digits.bytes().try_fold(0i128, |acc, b| {
        let digit = i128::from(b.checked_sub(b'0').ok_or(Error::InvalidAmount)?);
        let shifted = acc.checked_mul(10).ok_or(Error::AmountOverflow)?;
        if negative {
            shifted.checked_sub(digit)
        } else {
            shifted.checked_add(digit)
        }
        .ok_or(Error::AmountOverflow)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use RoundingMode::{AwayFromZero, HalfDown, HalfEven, HalfUp, TowardZero};
    use alloc::string::ToString;
    use alloc::vec;

    fn cur(code: &str) -> Currency {
        Currency::from_code(code).unwrap()
    }
    fn eur(minor: i128) -> Money {
        Money::from_minor(minor, cur("EUR"))
    }

    #[test]
    fn checked_arithmetic() {
        assert_eq!(eur(100).checked_add(eur(25)), Ok(eur(125)));
        assert_eq!(eur(100).checked_sub(eur(125)), Ok(eur(-25)));
        let jpy = Money::from_minor(100, cur("JPY"));
        assert_eq!(eur(1).checked_add(jpy), Err(Error::CurrencyMismatch));
        assert_eq!(eur(1).checked_cmp(jpy), Err(Error::CurrencyMismatch));
        assert_eq!(
            eur(i128::MAX).checked_add(eur(1)),
            Err(Error::AmountOverflow)
        );
        assert_eq!(
            eur(i128::MIN).checked_sub(eur(1)),
            Err(Error::AmountOverflow)
        );
        assert_eq!(eur(i128::MIN).checked_neg(), Err(Error::AmountOverflow));
        assert_eq!(eur(i128::MIN).checked_abs(), Err(Error::AmountOverflow));
        assert_eq!(
            eur(i128::MAX).checked_mul_int(2),
            Err(Error::AmountOverflow)
        );
        assert_eq!(eur(-7).checked_abs(), Ok(eur(7)));
        assert_eq!(eur(3).checked_cmp(eur(5)), Ok(Ordering::Less));
        assert_eq!(
            Money::checked_sum(cur("EUR"), [eur(1), eur(2), eur(3)]),
            Ok(eur(6))
        );
        assert_eq!(
            Money::checked_sum(cur("EUR"), [eur(1), jpy]),
            Err(Error::CurrencyMismatch)
        );
    }

    #[test]
    fn rates_round_once_with_the_named_mode() {
        let fee = Rate::parse("0.003").unwrap();
        // 1.00 EUR × 0.3% = 0.3 cent (MF-53).
        let got: Vec<i128> = [TowardZero, AwayFromZero, HalfUp, HalfDown, HalfEven]
            .into_iter()
            .map(|m| eur(100).apply_rate(fee, m).unwrap().minor())
            .collect();
        assert_eq!(got, vec![0, 1, 0, 0, 0]);
        // Exact halves of a cent: 0.05 × 0.5 = 2.5 cents, 0.07 × 0.5 = 3.5 cents.
        let half = Rate::parse("0.5").unwrap();
        assert_eq!(eur(5).apply_rate(half, HalfUp), Ok(eur(3)));
        assert_eq!(eur(5).apply_rate(half, HalfEven), Ok(eur(2)));
        assert_eq!(eur(7).apply_rate(half, HalfEven), Ok(eur(4)));
        // A charge and its refund net to zero in every mode (MF-54).
        for mode in RoundingMode::ALL {
            for minor in -1_000..=1_000 {
                let charge = eur(minor).apply_rate(fee, mode).unwrap();
                let refund = eur(-minor).apply_rate(fee, mode).unwrap();
                assert!(
                    charge.checked_add(refund).unwrap().is_zero(),
                    "{minor} × 0.003 {mode:?}: charge {charge} and refund {refund} do not net to zero"
                );
            }
        }
        assert_eq!(
            eur(i128::MAX).apply_rate(Rate::ONE, HalfUp),
            Err(Error::AmountOverflow)
        );
    }

    /// Issue #54: a charge whose product `minor × multiplier` is exactly `i128::MIN`
    /// succeeded while its full refund overflowed. Both now succeed and net to zero.
    #[test]
    fn refund_nets_to_zero_when_the_product_is_i128_min() {
        let rate_cases = [
            (1, i128::MIN),
            (-(1i128 << 126), 2),
            (1i128 << 64, -(1i128 << 63)),
            (-(1i128 << 100), 1i128 << 27),
        ];
        let ratio_cases = [
            (1, i128::MIN, 3),
            (-(1i128 << 126), 2, 3),
            (-(1i128 << 120), 128, 1000),
        ];
        for mode in RoundingMode::ALL {
            for (minor, units) in rate_cases {
                let rate = Rate::from_units(units);
                let charge = eur(minor).apply_rate(rate, mode).unwrap();
                let refund = eur(-minor).apply_rate(rate, mode).unwrap();
                assert!(
                    charge.checked_add(refund).unwrap().is_zero(),
                    "{minor} × units {units} {mode:?}"
                );
            }
            for (minor, num, den) in ratio_cases {
                let charge = eur(minor).mul_div(num, den, mode).unwrap();
                let refund = eur(-minor).mul_div(num, den, mode).unwrap();
                assert!(
                    charge.checked_add(refund).unwrap().is_zero(),
                    "{minor} × {num} / {den} {mode:?}"
                );
            }
            // Rate compounding follows the same rule.
            let a = Rate::from_units(-(1i128 << 126));
            let b = Rate::from_units(2);
            let up = a.checked_mul(b, mode).unwrap();
            let down = Rate::from_units(1i128 << 126).checked_mul(b, mode).unwrap();
            assert_eq!(up.checked_add(down), Ok(Rate::ZERO), "rate {mode:?}");
        }
        // A result of i128::MIN has no refund, so it is refused like its mirror.
        let two = Rate::parse("2").unwrap();
        assert_eq!(
            eur(-(1i128 << 126)).apply_rate(two, HalfUp),
            Err(Error::AmountOverflow)
        );
        assert_eq!(
            eur(1i128 << 126).apply_rate(two, HalfUp),
            Err(Error::AmountOverflow)
        );
        assert_eq!(
            eur(i128::MIN).mul_div(1, 1, HalfUp),
            Err(Error::AmountOverflow)
        );
    }

    #[test]
    fn mul_div_pro_rates() {
        // 1,000.00 for 30 of 365 days = 82.1917... → 82.19.
        assert_eq!(eur(100_000).mul_div(30, 365, HalfEven), Ok(eur(8_219)));
        assert_eq!(eur(1).mul_div(1, 0, HalfUp), Err(Error::DivideByZero));
    }

    #[test]
    fn exponent_classes_on_the_wire() {
        for (minor, code, exponent) in [
            ("1200", "JPY", 0),
            ("12000", "EUR", 2),
            ("12000", "PHP", 2),
            ("12000", "KWD", 3),
        ] {
            let m = Money::parse(minor, code).unwrap();
            assert_eq!(m.currency().exponent(), exponent);
            assert_eq!(m.to_string(), alloc::format!("{minor} {code}"));
            assert_eq!(Money::from_wire(m.to_wire()), Ok(m));
        }
    }

    #[test]
    fn parse_rejections() {
        for bad in [
            "", "-0", "00", "012", "1.5", "1e3", "+1", " 1", "1 ", "-", "--1", "1_000", "١",
        ] {
            assert_eq!(
                Money::parse(bad, "EUR"),
                Err(Error::InvalidAmount),
                "{bad:?}"
            );
        }
        let too_long = "1".repeat(41);
        assert_eq!(Money::parse(&too_long, "EUR"), Err(Error::InvalidAmount));
        assert_eq!(
            Money::parse("170141183460469231731687303715884105728", "EUR"),
            Err(Error::AmountOverflow)
        );
        assert_eq!(
            Money::parse("-170141183460469231731687303715884105728", "EUR"),
            Ok(eur(i128::MIN))
        );
        assert_eq!(Money::parse("0", "EUR"), Ok(eur(0)));
        assert_eq!(Money::parse("1", "XAU"), Err(Error::UnknownCurrency));
    }

    #[test]
    fn allocation_and_even_split() {
        assert_eq!(
            eur(10_000).allocate(&[1, 1, 1]),
            Ok(vec![eur(3_334), eur(3_333), eur(3_333)])
        );
        assert_eq!(eur(-5).split_even(2), Ok(vec![eur(-3), eur(-2)]));
        assert_eq!(eur(5).split_even(0), Err(Error::DivideByZero));
    }
}
