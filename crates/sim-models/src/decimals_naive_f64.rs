//! The wrong arithmetic of lesson B7 (P1-73): a binary float at a boundary, a rounding rule that
//! treats negative amounts differently, and a 32-bit total. Only the `naive` variant of
//! [`crate::decimals`] uses this module.
//!
//! # No float is in the build
//!
//! The plan section "Decimal and rounding problems in ledgers" permits one sandboxed `f64`
//! module. This module is stricter: it holds no `f64`. [`Binary64`] does the IEEE 754 binary64
//! operations on integers. Thus native and WebAssembly runs cannot differ, no lint exception is
//! in the model, and `sim-core` never sees a float.
//!
//! The results are the true results of IEEE 754. The standard defines each operation as the exact
//! result, rounded one time to the nearest value, with ties to even. [`Binary64`] calculates the
//! exact result in integers, then rounds it one time with [`div_round`]. The test
//! `decimals::binary64_agrees_with_the_hardware` compares the 64 bits with the `f64` of the
//! processor, for 200,000 amounts in a row and 200,000 random ones. That test holds the only
//! float exception of the workspace.
//!
//! # Range
//!
//! A value starts as `minor / 10^exponent`, with `minor` from 1 to 2^53 - 1 and at most three
//! decimals. No value is zero, negative, subnormal, infinite or `NaN`.

use alloc::string::String;

use sim_core::Error;
use sim_core::money::RoundingMode;
use sim_core::money::rounding::div_round;

use crate::decimals::{decimal, shown};

/// Bits in the significand of a binary64 value.
const PRECISION: u32 = 53;
/// 2^53: a significand is below this value.
const LIMIT: i128 = 1 << PRECISION;
/// 10^17: `%.17g` prints 17 significant digits, which identify one binary64 value.
const SEVENTEEN_DIGITS: i128 = 100_000_000_000_000_000;

/// A positive IEEE 754 binary64 value: `significand × 2^exponent`, with a 53-bit significand.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Binary64 {
    significand: i128,
    exponent: i32,
}

impl Binary64 {
    /// What a parser makes of the decimal number `minor / 10^decimals`: the nearest binary64
    /// value.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`] outside the range of this module.
    pub fn parse(minor: i128, decimals: u8) -> Result<Self, Error> {
        if !(1..LIMIT).contains(&minor) || decimals > 3 {
            return Err(Error::AmountOverflow);
        }
        // 64 more bits than the result needs.
        let scaled = minor.checked_shl(64).ok_or(Error::AmountOverflow)?;
        Self::quotient(scaled, ten_to(u32::from(decimals))?, -64)
    }

    /// `scaled / divisor × 2^exponent`, rounded one time to 53 bits.
    fn quotient(scaled: i128, divisor: i128, exponent: i32) -> Result<Self, Error> {
        let quotient = scaled.checked_div(divisor).ok_or(Error::DivideByZero)?;
        let remainder = scaled.checked_rem(divisor).ok_or(Error::DivideByZero)?;
        // The last bit says "there is a remainder". With it, the rounding in `nearest` is the
        // rounding of the exact quotient.
        let bits = quotient
            .checked_mul(2)
            .and_then(|q| q.checked_add(i128::from(remainder != 0)))
            .ok_or(Error::AmountOverflow)?;
        Self::nearest(bits, exponent.checked_sub(1).ok_or(Error::AmountOverflow)?)
    }

    /// `self × factor`, rounded to the nearest binary64 value. `factor` is a small whole number,
    /// so it is exact in binary64.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`] if `factor` is not from 1 to 1,000.
    pub fn times(self, factor: i128) -> Result<Self, Error> {
        if !(1..=1_000).contains(&factor) {
            return Err(Error::AmountOverflow);
        }
        let product = self
            .significand
            .checked_mul(factor)
            .ok_or(Error::AmountOverflow)?;
        Self::nearest(product, self.exponent)
    }

    /// `value × 2^exponent`, rounded to 53 bits, ties to even.
    fn nearest(value: i128, exponent: i32) -> Result<Self, Error> {
        let bits = 128_u32
            .checked_sub(value.leading_zeros())
            .ok_or(Error::AmountOverflow)?;
        let extra = bits.checked_sub(PRECISION).ok_or(Error::AmountOverflow)?;
        let step = 1_i128.checked_shl(extra).ok_or(Error::AmountOverflow)?;
        let mut significand = div_round(value, step, RoundingMode::HalfEven)?;
        let mut exponent = exponent
            .checked_add_unsigned(extra)
            .ok_or(Error::AmountOverflow)?;
        if significand == LIMIT {
            significand = LIMIT >> 1;
            exponent = exponent.checked_add(1).ok_or(Error::AmountOverflow)?;
        }
        Ok(Self {
            significand,
            exponent,
        })
    }

    /// The whole part. The fraction is lost, as in a cast to an integer type.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`] if the value is 2^53 or more.
    pub fn truncate(self) -> Result<i128, Error> {
        div_round(
            self.significand,
            self.denominator()?,
            RoundingMode::TowardZero,
        )
    }

    /// The value with 17 significant digits and no zeros at the end, as `%.17g` prints it. For
    /// example `1998.9999999999998`.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`] if the value is 2^53 or more, or below 0.1.
    pub fn to_decimal(self) -> Result<String, Error> {
        let denominator = self.denominator()?;
        for places in (0..=17).rev() {
            let digits = self
                .significand
                .checked_mul(ten_to(places)?)
                .ok_or(Error::AmountOverflow)
                .and_then(|n| div_round(n, denominator, RoundingMode::HalfEven))?;
            if places == 17 && digits < SEVENTEEN_DIGITS / 10 {
                break;
            }
            if digits < SEVENTEEN_DIGITS {
                return decimal(digits, places);
            }
        }
        Err(Error::AmountOverflow)
    }

    /// The 64 bits of the value in the IEEE 754 interchange format.
    ///
    /// # Errors
    /// None in the range of this module.
    pub fn to_bits(self) -> Result<u64, Error> {
        // The exponent field has a bias of 1,023, and the significand counts 2^-52.
        let field = self
            .exponent
            .checked_add(1_075)
            .and_then(|e| u64::try_from(e).ok())
            .and_then(|e| e.checked_shl(52));
        let fraction = self
            .significand
            .checked_sub(LIMIT >> 1)
            .and_then(|f| u64::try_from(f).ok());
        match (field, fraction) {
            (Some(e), Some(f)) => Ok(e | f),
            _ => Err(Error::AmountOverflow),
        }
    }

    /// `2^-exponent`: the value is `significand / denominator`.
    fn denominator(self) -> Result<i128, Error> {
        let shift = self
            .exponent
            .checked_neg()
            .and_then(|e| u32::try_from(e).ok())
            .filter(|e| *e < 127)
            .ok_or(Error::AmountOverflow)?;
        1_i128.checked_shl(shift).ok_or(Error::AmountOverflow)
    }
}

fn ten_to(power: u32) -> Result<i128, Error> {
    10_i128.checked_pow(power).ok_or(Error::AmountOverflow)
}

/// `minor` minor units as a program sees them after it reads the amount as a binary float,
/// multiplies it by 100 and drops the fraction. The factor 100 is wrong for a currency that does
/// not have two decimals (MF-34). Returns the product in the main unit
/// of the currency, with the first four decimals of its minor units, and the result.
///
/// # Errors
/// [`Error::AmountOverflow`] outside the range of [`Binary64`].
pub fn through_a_float(minor: i128, decimals: u8) -> Result<(String, i128), Error> {
    let product = Binary64::parse(minor, decimals)?.times(100)?;
    // The text is cut after four decimals: a rounding would hide the error of the float.
    let text = shown(
        (product.significand, product.denominator()?),
        decimals,
        RoundingMode::TowardZero,
    )?;
    Ok((text, product.truncate()?))
}

/// `numerator / denominator`, rounded to the nearest whole number. An exact half goes up, toward
/// positive infinity, as in `Math.round` of JavaScript. So 2.5 gives 3, and -2.5 gives -2 (MF-54).
/// `denominator` is positive.
///
/// # Errors
/// [`Error::AmountOverflow`] or [`Error::DivideByZero`].
pub fn round_half_ceiling(numerator: i128, denominator: i128) -> Result<i128, Error> {
    let twice = |n: i128| n.checked_mul(2).ok_or(Error::AmountOverflow);
    twice(numerator)?
        .checked_add(denominator)
        .ok_or(Error::AmountOverflow)?
        .checked_div_euclid(twice(denominator)?)
        .ok_or(Error::DivideByZero)
}

/// `total` as a signed 32-bit field holds it: it wraps above 2,147,483,647 (MF-35).
///
/// # Errors
/// [`Error::AmountOverflow`] at the limits of `i128`.
pub fn in_32_bits(total: i128) -> Result<i128, Error> {
    const HALF: i128 = 1 << 31;
    total
        .checked_add(HALF)
        .and_then(|t| t.checked_rem_euclid(1 << 32))
        .and_then(|t| t.checked_sub(HALF))
        .ok_or(Error::AmountOverflow)
}

#[cfg(test)]
mod tests {
    use super::{Binary64, LIMIT};

    fn value(significand: i128, exponent: i32) -> Binary64 {
        Binary64 {
            significand,
            exponent,
        }
    }

    /// No amount with at most three decimals comes this near to a half, so the comparisons with
    /// the hardware do not need the bit for the remainder.
    #[test]
    fn a_remainder_after_a_half_rounds_up() {
        // 2^53 + 1 is a half between two values: the tie goes to the even one.
        let half = LIMIT + 1;
        let even = LIMIT >> 1;
        assert_eq!(Binary64::quotient(half * 3, 3, 0), Ok(value(even, 1)));
        // One third more is above the half.
        assert_eq!(
            Binary64::quotient(half * 3 + 1, 3, 0),
            Ok(value(even + 1, 1))
        );
    }

    /// 2^54 - 1 rounds up to 2^54, which has one bit too many for the significand.
    #[test]
    fn a_carry_keeps_53_bits() {
        assert_eq!(
            Binary64::nearest(2 * LIMIT - 1, 0),
            Ok(value(LIMIT >> 1, 2))
        );
    }
}
