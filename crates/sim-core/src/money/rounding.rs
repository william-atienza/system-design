//! Rounding modes and the one rounding division every money calculation goes through.
//!
//! Every mode is symmetric: it rounds the absolute value and then applies the sign, so a
//! charge and its full refund always net to zero (MF-54). There is no floor or ceiling mode,
//! and no default: every call names its mode (MF-48).

use crate::error::Error;

/// How to round a result that falls between two minor units.
///
/// Deliberately exhaustive (not `#[non_exhaustive]`): a new mode changes what lessons teach
/// and needs the Fintech SME, so it should break every `match` that has to decide about it.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum RoundingMode {
    /// Drop the fraction (truncate): 2.7 → 2, -2.7 → -2.
    TowardZero,
    /// Any fraction rounds away from zero: 2.1 → 3, -2.1 → -3.
    AwayFromZero,
    /// Nearest; an exact half rounds away from zero: 2.5 → 3, -2.5 → -3.
    HalfUp,
    /// Nearest; an exact half rounds toward zero: 2.5 → 2, -2.5 → -2.
    HalfDown,
    /// Nearest; an exact half rounds to the even neighbour (banker's rounding):
    /// 2.5 → 2, 3.5 → 4, -2.5 → -2.
    HalfEven,
}

impl RoundingMode {
    /// All modes, in declaration order.
    pub const ALL: [Self; 5] = [
        Self::TowardZero,
        Self::AwayFromZero,
        Self::HalfUp,
        Self::HalfDown,
        Self::HalfEven,
    ];

    /// A stable slug for the mode, for traces and lesson files.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::TowardZero => "toward-zero",
            Self::AwayFromZero => "away-from-zero",
            Self::HalfUp => "half-up",
            Self::HalfDown => "half-down",
            Self::HalfEven => "half-even",
        }
    }
}

/// `numerator / denominator`, rounded with `mode`. This is the rounding point.
///
/// # Errors
/// [`Error::DivideByZero`] if `denominator` is 0, or [`Error::AmountOverflow`] if the result
/// does not fit (only `i128::MIN / -1` and its rounding neighbours).
pub fn div_round(numerator: i128, denominator: i128, mode: RoundingMode) -> Result<i128, Error> {
    if denominator == 0 {
        return Err(Error::DivideByZero);
    }
    let quotient = numerator
        .checked_div(denominator)
        .ok_or(Error::AmountOverflow)?;
    let remainder = numerator
        .checked_rem(denominator)
        .ok_or(Error::AmountOverflow)?;
    if remainder == 0 {
        return Ok(quotient);
    }
    // The exact result is quotient + remainder/denominator, with |remainder| < |denominator|.
    let negative = (numerator < 0) != (denominator < 0);
    let rem = remainder.unsigned_abs();
    let den = denominator.unsigned_abs();
    // rem < den <= 2^127, so twice rem fits in u128.
    let twice = rem.checked_mul(2).ok_or(Error::AmountOverflow)?;
    let away = match mode {
        RoundingMode::TowardZero => false,
        RoundingMode::AwayFromZero => true,
        RoundingMode::HalfUp => twice >= den,
        RoundingMode::HalfDown => twice > den,
        RoundingMode::HalfEven => twice > den || (twice == den && quotient % 2 != 0),
    };
    if !away {
        return Ok(quotient);
    }
    let step = if negative { -1 } else { 1 };
    quotient.checked_add(step).ok_or(Error::AmountOverflow)
}

#[cfg(test)]
mod tests {
    use super::*;
    use RoundingMode::{AwayFromZero, HalfDown, HalfEven, HalfUp, TowardZero};

    /// (numerator, denominator) → expected per mode in `ALL` order.
    const CASES: &[(i128, i128, [i128; 5])] = &[
        // Exact halves.
        (25, 10, [2, 3, 3, 2, 2]),
        (35, 10, [3, 4, 4, 3, 4]),
        (-25, 10, [-2, -3, -3, -2, -2]),
        (-35, 10, [-3, -4, -4, -3, -4]),
        (5, 10, [0, 1, 1, 0, 0]),
        (-5, 10, [0, -1, -1, 0, 0]),
        // Below and above half.
        (21, 10, [2, 3, 2, 2, 2]),
        (27, 10, [2, 3, 3, 3, 3]),
        (-21, 10, [-2, -3, -2, -2, -2]),
        (-27, 10, [-2, -3, -3, -3, -3]),
        // Exact results never move.
        (30, 10, [3, 3, 3, 3, 3]),
        (-30, 10, [-3, -3, -3, -3, -3]),
        (0, 7, [0, 0, 0, 0, 0]),
        // Negative denominator is the same as a negative numerator.
        (25, -10, [-2, -3, -3, -2, -2]),
        // Odd denominators: 1/3 and 2/3.
        (1, 3, [0, 1, 0, 0, 0]),
        (2, 3, [0, 1, 1, 1, 1]),
    ];

    #[test]
    fn every_mode_on_halves_and_negatives() {
        for &(n, d, expected) in CASES {
            for (mode, want) in RoundingMode::ALL.into_iter().zip(expected) {
                assert_eq!(div_round(n, d, mode), Ok(want), "{n}/{d} {mode:?}");
            }
        }
    }

    #[test]
    fn symmetric_for_every_mode() {
        for mode in RoundingMode::ALL {
            for n in -200..=200 {
                for d in [3, 4, 7, 10, 100] {
                    assert_eq!(
                        div_round(-n, d, mode).unwrap(),
                        -div_round(n, d, mode).unwrap(),
                        "{n}/{d} {mode:?}"
                    );
                }
            }
        }
    }

    #[test]
    fn errors() {
        assert_eq!(div_round(1, 0, HalfUp), Err(Error::DivideByZero));
        assert_eq!(
            div_round(i128::MIN, -1, TowardZero),
            Err(Error::AmountOverflow)
        );
        assert_eq!(div_round(i128::MAX, 1, AwayFromZero), Ok(i128::MAX));
        assert_eq!(div_round(i128::MIN, 2, HalfDown), Ok(i128::MIN / 2));
        assert_eq!(div_round(i128::MAX, 2, HalfEven), Ok(i128::MAX / 2 + 1));
    }
}
