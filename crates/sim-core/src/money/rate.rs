//! `Rate`: a fixed-scale decimal for interest, fee and FX rates. Never an amount.

use alloc::string::String;
use core::fmt::{self, Write as _};

use super::rounding::{RoundingMode, mul_div_round};
use crate::error::Error;
use crate::trace::WireRate;

/// Fractional digits a rate keeps: 18, the contract's limit.
pub const RATE_DECIMALS: u32 = 18;
/// One whole unit at rate scale: 10^18.
pub const RATE_SCALE: i128 = 1_000_000_000_000_000_000;

/// A rate or ratio with exactly 18 fractional digits, held as an integer count of 10^-18.
///
/// `0.0025` (25 basis points) is `Rate::from_units(2_500_000_000_000_000)`. A rate is its own
/// type, so it can never be added to money or stored as an amount (MF-51). There is no
/// implicit inverse: inverting a rounded rate and rounding again loses precision (MF-52).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Rate(i128);

impl Rate {
    /// Zero.
    pub const ZERO: Self = Self(0);
    /// One (100%).
    pub const ONE: Self = Self(RATE_SCALE);

    /// A rate from its integer count of 10^-18.
    #[must_use]
    pub const fn from_units(units: i128) -> Self {
        Self(units)
    }

    /// The integer count of 10^-18.
    #[must_use]
    pub const fn units(self) -> i128 {
        self.0
    }

    /// Parses the wire form, such as `"0.0025"` or `"-1.5"`.
    ///
    /// # Errors
    /// [`Error::InvalidRate`] for any other shape, or [`Error::AmountOverflow`] if the value
    /// does not fit at 18 decimals.
    pub fn parse(s: &str) -> Result<Self, Error> {
        let wire = WireRate::new(s)?;
        let text = wire.as_str();
        let (negative, unsigned) = match text.strip_prefix('-') {
            Some(rest) => (true, rest),
            None => (false, text),
        };
        let (whole, fraction) = unsigned.split_once('.').unwrap_or((unsigned, ""));
        let mut units: i128 = 0;
        let digits = whole.bytes().chain(
            fraction
                .bytes()
                .chain(core::iter::repeat(b'0'))
                .take(RATE_DECIMALS as usize),
        );
        // Accumulate toward the sign, so the most negative rate parses.
        for b in digits {
            let digit = i128::from(b.checked_sub(b'0').ok_or(Error::InvalidRate)?);
            let shifted = units.checked_mul(10).ok_or(Error::AmountOverflow)?;
            units = if negative {
                shifted.checked_sub(digit)
            } else {
                shifted.checked_add(digit)
            }
            .ok_or(Error::AmountOverflow)?;
        }
        Ok(Self(units))
    }

    /// The canonical wire form: no trailing zeros in the fraction, and no point for a whole
    /// number (`"0.0025"`, `"1"`, `"-1.5"`).
    ///
    /// # Errors
    /// [`Error::InvalidRate`] if the rate is too large for the contract's 40 characters
    /// (only magnitudes near the `i128` limit, above 10^20).
    pub fn to_wire(self) -> Result<WireRate, Error> {
        let mut out = String::new();
        // Writing to a String never fails.
        let _ = write!(out, "{self}");
        WireRate::new(&out)
    }

    /// `self + other`.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`].
    pub fn checked_add(self, other: Self) -> Result<Self, Error> {
        self.0
            .checked_add(other.0)
            .map(Self)
            .ok_or(Error::AmountOverflow)
    }

    /// `self - other`.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`].
    pub fn checked_sub(self, other: Self) -> Result<Self, Error> {
        self.0
            .checked_sub(other.0)
            .map(Self)
            .ok_or(Error::AmountOverflow)
    }

    /// `self × other`, rounded back to 18 decimals with `mode` (for compounding rates).
    ///
    /// Sign-symmetric: the product is formed on unsigned magnitudes and signed after rounding
    /// ([`mul_div_round`]).
    ///
    /// # Errors
    /// [`Error::AmountOverflow`] if the product's magnitude exceeds `u128::MAX` or the rounded
    /// magnitude exceeds `i128::MAX`.
    pub fn checked_mul(self, other: Self, mode: RoundingMode) -> Result<Self, Error> {
        mul_div_round(self.0, other.0, RATE_SCALE, mode).map(Self)
    }
}

impl fmt::Display for Rate {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let negative = self.0 < 0;
        let abs = self.0.unsigned_abs();
        let scale = RATE_SCALE.unsigned_abs();
        let whole = abs.checked_div(scale).unwrap_or(0);
        let mut fraction = abs.checked_rem(scale).unwrap_or(0);
        if negative {
            f.write_str("-")?;
        }
        write!(f, "{whole}")?;
        if fraction == 0 {
            return Ok(());
        }
        let mut width = RATE_DECIMALS as usize;
        while fraction.checked_rem(10) == Some(0) {
            fraction = fraction.checked_div(10).unwrap_or(0);
            width = width.saturating_sub(1);
        }
        write!(f, ".{fraction:0width$}")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use alloc::string::ToString;

    #[test]
    fn parse_and_print() {
        let cases = [
            ("0", 0, "0"),
            ("0.0025", 2_500_000_000_000_000, "0.0025"),
            ("0.002500", 2_500_000_000_000_000, "0.0025"),
            ("1", RATE_SCALE, "1"),
            ("-1.5", -1_500_000_000_000_000_000, "-1.5"),
            ("0.000000000000000001", 1, "0.000000000000000001"),
            ("12.000000000000000000", 12 * RATE_SCALE, "12"),
        ];
        for (text, units, canonical) in cases {
            let r = Rate::parse(text).unwrap();
            assert_eq!(r.units(), units, "{text}");
            assert_eq!(r.to_string(), canonical, "{text}: display");
            assert_eq!(r.to_wire().unwrap().as_str(), canonical, "{text}: wire");
        }
    }

    #[test]
    fn parse_rejects() {
        for bad in [
            "",
            "01",
            "1.",
            ".5",
            "1e3",
            "+1",
            " 1",
            "0.0000000000000000001",
            "1,5",
        ] {
            assert_eq!(Rate::parse(bad), Err(Error::InvalidRate), "{bad:?}");
        }
        // 2^127 / 10^18 is about 1.7 × 10^20 whole units.
        assert_eq!(
            Rate::parse("999999999999999999999"),
            Err(Error::AmountOverflow)
        );
    }

    #[test]
    fn arithmetic() {
        let half = Rate::parse("0.5").unwrap();
        let third = Rate::parse("0.333333333333333333").unwrap();
        assert_eq!(half.checked_add(half), Ok(Rate::ONE));
        assert_eq!(Rate::ZERO.checked_sub(half).unwrap().to_string(), "-0.5");
        assert_eq!(
            half.checked_mul(third, RoundingMode::HalfEven)
                .unwrap()
                .to_string(),
            "0.166666666666666666"
        );
        assert_eq!(
            half.checked_mul(third, RoundingMode::AwayFromZero)
                .unwrap()
                .to_string(),
            "0.166666666666666667"
        );
        assert_eq!(
            Rate::from_units(i128::MIN).to_wire(),
            Err(Error::InvalidRate)
        );
        // Parsing accumulates toward the sign; the most negative 40-character rate parses.
        assert_eq!(
            Rate::parse("-170141183460469231731.68730371588410572").map(Rate::units),
            Ok(i128::MIN + 8)
        );
        let huge = Rate::from_units(i128::MAX);
        assert_eq!(
            huge.checked_add(Rate::from_units(1)),
            Err(Error::AmountOverflow)
        );
        assert_eq!(
            huge.checked_mul(huge, RoundingMode::HalfUp),
            Err(Error::AmountOverflow)
        );
    }
}
