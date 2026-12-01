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

/// `value × factor ÷ divisor`, rounded once with `mode`. This is the rounding point behind
/// [`Money::apply_rate`](super::Money::apply_rate), [`Money::mul_div`](super::Money::mul_div)
/// and [`Rate::checked_mul`](super::Rate::checked_mul).
///
/// The product is formed on `u128` magnitudes (up to 2^128 − 1, twice the `i128` range), the
/// magnitude is rounded, and only then is the sign applied. So the result is exactly
/// sign-symmetric, errors too: negating `value`, `factor` or `divisor` negates the
/// result or gives the same error (MF-54, issue #54). For that reason the result range is
/// `-i128::MAX ..= i128::MAX`: a result of `i128::MIN` would have no refund, so it is
/// refused as overflow like its positive mirror.
///
/// # Errors
/// [`Error::DivideByZero`] if `divisor` is 0, or [`Error::AmountOverflow`] if the product's
/// magnitude exceeds `u128::MAX` or the rounded magnitude exceeds `i128::MAX`.
pub fn mul_div_round(
    value: i128,
    factor: i128,
    divisor: i128,
    mode: RoundingMode,
) -> Result<i128, Error> {
    if divisor == 0 {
        return Err(Error::DivideByZero);
    }
    let product = value
        .unsigned_abs()
        .checked_mul(factor.unsigned_abs())
        .ok_or(Error::AmountOverflow)?;
    let magnitude = round_magnitude(product, divisor.unsigned_abs(), mode)?;
    let positive = i128::try_from(magnitude).map_err(|_| Error::AmountOverflow)?;
    let negative = (value < 0) ^ (factor < 0) ^ (divisor < 0);
    if negative {
        positive.checked_neg().ok_or(Error::AmountOverflow)
    } else {
        Ok(positive)
    }
}

/// `numerator / denominator` on magnitudes, rounded with `mode`; `denominator` is not 0.
fn round_magnitude(numerator: u128, denominator: u128, mode: RoundingMode) -> Result<u128, Error> {
    let quotient = numerator
        .checked_div(denominator)
        .ok_or(Error::DivideByZero)?;
    let rem = numerator
        .checked_rem(denominator)
        .ok_or(Error::DivideByZero)?;
    if rem == 0 {
        return Ok(quotient);
    }
    // The fraction is rem / denominator; compare rem with what is left to the next unit.
    let other = denominator.checked_sub(rem).ok_or(Error::AmountOverflow)?;
    let away = match mode {
        RoundingMode::TowardZero => false,
        RoundingMode::AwayFromZero => true,
        RoundingMode::HalfUp => rem >= other,
        RoundingMode::HalfDown => rem > other,
        RoundingMode::HalfEven => rem > other || (rem == other && quotient % 2 != 0),
    };
    if away {
        quotient.checked_add(1).ok_or(Error::AmountOverflow)
    } else {
        Ok(quotient)
    }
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

    /// Issue #54: every sign combination gives the mirrored result or the same error,
    /// including products whose signed value would be exactly `i128::MIN`.
    #[test]
    fn mul_div_round_is_sign_symmetric_at_the_edges() {
        let p126 = 1i128 << 126;
        let cases: &[(i128, i128, i128)] = &[
            (1, i128::MIN, 1_000_000_000_000_000_000),
            (-p126, 2, 1_000_000_000_000_000_000),
            (1i128 << 64, -(1i128 << 63), 1_000_000_000_000_000_000),
            (-(1i128 << 100), 1i128 << 27, 1_000_000_000_000_000_000),
            (-p126, 2, 3),
            (-(1i128 << 120), 128, 1000),
            (i128::MAX, i128::MAX, i128::MAX),
            (i128::MIN, 1, i128::MIN),
            (7, 5, i128::MIN),
            (-25, 1, 10),
        ];
        for &(v, f, d) in cases {
            for mode in RoundingMode::ALL {
                let base = mul_div_round(v, f, d, mode);
                for (sv, sf, sd) in [(-1, 1, 1), (1, -1, 1), (1, 1, -1)] {
                    let (Some(v2), Some(f2), Some(d2)) =
                        (v.checked_mul(sv), f.checked_mul(sf), d.checked_mul(sd))
                    else {
                        continue;
                    };
                    let mirrored = mul_div_round(v2, f2, d2, mode);
                    let want = base.and_then(|r| r.checked_neg().ok_or(Error::AmountOverflow));
                    assert_eq!(
                        mirrored, want,
                        "{v} × {f} / {d} {mode:?} signs {sv},{sf},{sd}"
                    );
                }
            }
        }
    }

    #[test]
    fn mul_div_round_values() {
        let scale = 1_000_000_000_000_000_000;
        // The #54 charges: the product is i128::MIN, its refund 2^127; both now succeed.
        assert_eq!(
            mul_div_round(1, i128::MIN, scale, TowardZero),
            Ok(-170_141_183_460_469_231_731)
        );
        assert_eq!(
            mul_div_round(-1, i128::MIN, scale, TowardZero),
            Ok(170_141_183_460_469_231_731)
        );
        assert_eq!(
            mul_div_round(-(1i128 << 126), 2, 3, HalfEven),
            Ok(-56_713_727_820_156_410_577_229_101_238_628_035_243)
        );
        // u128 headroom: the product i128::MAX × 2 no longer overflows on the way.
        assert_eq!(mul_div_round(i128::MAX, 2, 4, HalfUp), Ok(1i128 << 126));
        assert_eq!(mul_div_round(i128::MAX, -2, 4, HalfUp), Ok(-(1i128 << 126)));
        // A rounded magnitude of 2^127 overflows on both signs, so a refund always exists.
        assert_eq!(
            mul_div_round(-(1i128 << 126), 2, 1, TowardZero),
            Err(Error::AmountOverflow)
        );
        assert_eq!(
            mul_div_round(1i128 << 126, 2, 1, TowardZero),
            Err(Error::AmountOverflow)
        );
        assert_eq!(
            mul_div_round(i128::MIN, i128::MIN, 1, HalfUp),
            Err(Error::AmountOverflow)
        );
        assert_eq!(mul_div_round(1, 1, 0, HalfUp), Err(Error::DivideByZero));
        // Every mode on exact halves and both signs, through the magnitude path.
        for &(n, d, expected) in CASES {
            for (mode, want) in RoundingMode::ALL.into_iter().zip(expected) {
                assert_eq!(mul_div_round(n, 1, d, mode), Ok(want), "{n}/{d} {mode:?}");
                assert_eq!(div_round(n, d, mode), Ok(want), "{n}/{d} {mode:?}");
            }
        }
        // Denominators above 2^126 round correctly at the half.
        assert_eq!(mul_div_round(1i128 << 125, 1, i128::MIN, HalfEven), Ok(0));
        assert_eq!(mul_div_round(1i128 << 125, 3, i128::MIN, HalfEven), Ok(-1));
        assert_eq!(mul_div_round(1i128 << 126, 1, i128::MIN, HalfEven), Ok(0));
        assert_eq!(mul_div_round(1i128 << 126, 1, i128::MIN, HalfUp), Ok(-1));
    }
}
