//! Fixed-point helpers over `Rate` (18 decimals) and `i128`, all checked and all rounding once
//! with a named mode.

use sim_core::money::RATE_SCALE;
use sim_core::money::rounding::div_round;
use sim_core::{Rate, RoundingMode};

use crate::error::Error;

/// Round up (away from zero) for sizing: a capacity, a byte count or a cost is never
/// understated. Every value these formulas round is non-negative, so this is a ceiling.
pub const UP: RoundingMode = RoundingMode::AwayFromZero;

/// Round down (toward zero) for availability: an availability is never overstated.
pub const DOWN: RoundingMode = RoundingMode::TowardZero;

/// `n ÷ d` as an 18-decimal value, rounded once with `mode`.
pub fn ratio(n: i128, d: i128, mode: RoundingMode) -> Result<Rate, Error> {
    let scaled = n.checked_mul(RATE_SCALE).ok_or(Error::Overflow)?;
    Ok(Rate::from_units(div_round(scaled, d, mode)?))
}

/// `a × b` for non-negative values, rounded once to 18 decimals with `mode`.
///
/// `Rate::checked_mul` multiplies the raw units first, so it overflows once the product of
/// the two values passes about 170. Peak TPS needs larger values, so this splits each
/// operand into whole and fractional parts. Only the fraction × fraction term has digits
/// beyond 18 decimals, so rounding that term alone rounds the exact product once.
pub fn mul_rates(a: Rate, b: Rate, mode: RoundingMode) -> Result<Rate, Error> {
    let (a, b) = (a.units(), b.units());
    if a < 0 || b < 0 {
        return Err(Error::InvalidInput("negative factor"));
    }
    let split = |v: i128| -> Result<(i128, i128), Error> {
        Ok((
            v.checked_div(RATE_SCALE).ok_or(Error::Overflow)?,
            v.checked_rem(RATE_SCALE).ok_or(Error::Overflow)?,
        ))
    };
    let ((aw, af), (bw, bf)) = (split(a)?, split(b)?);
    let whole = mul(mul(aw, bw)?, RATE_SCALE)?;
    let cross = add(mul(aw, bf)?, mul(af, bw)?)?;
    let tail = div_round(mul(af, bf)?, RATE_SCALE, mode)?;
    Ok(Rate::from_units(add(add(whole, cross)?, tail)?))
}

/// `n × r` for non-negative values, rounded once to a whole number with `mode`.
///
/// Split like [`mul_rates`], so it overflows only when the result does not fit.
pub fn int_times_rate(n: i128, r: Rate, mode: RoundingMode) -> Result<i128, Error> {
    let r = r.units();
    if n < 0 || r < 0 {
        return Err(Error::InvalidInput("negative factor"));
    }
    let (nw, nf) = (n / RATE_SCALE, n % RATE_SCALE);
    let (rw, rf) = (r / RATE_SCALE, r % RATE_SCALE);
    // n × r ÷ S = nw·rw·S + nw·rf + nf·rw + nf·rf ÷ S; only the last term has a fraction.
    let whole = add(mul(mul(nw, rw)?, RATE_SCALE)?, mul(nw, rf)?)?;
    let tail = div_round(mul(nf, rf)?, RATE_SCALE, mode)?;
    add(add(whole, mul(nf, rw)?)?, tail)
}

/// `r × n`, exact.
pub fn rate_times_int(r: Rate, n: i128) -> Result<Rate, Error> {
    Ok(Rate::from_units(
        r.units().checked_mul(n).ok_or(Error::Overflow)?,
    ))
}

/// `r` rounded to a whole number with `mode`.
pub fn whole(r: Rate, mode: RoundingMode) -> Result<i128, Error> {
    Ok(div_round(r.units(), RATE_SCALE, mode)?)
}

/// `a × b`, exact for integers.
pub fn mul(a: i128, b: i128) -> Result<i128, Error> {
    a.checked_mul(b).ok_or(Error::Overflow)
}

/// `a + b`, exact for integers.
pub fn add(a: i128, b: i128) -> Result<i128, Error> {
    a.checked_add(b).ok_or(Error::Overflow)
}

/// Fails with `InvalidInput(field)` unless `0 ≤ r ≤ 1`.
pub fn check_fraction(r: Rate, field: &'static str) -> Result<(), Error> {
    if r < Rate::ZERO || r > Rate::ONE {
        Err(Error::InvalidInput(field))
    } else {
        Ok(())
    }
}

/// Fails with `InvalidInput(field)` unless `r ≥ min`.
pub fn check_at_least(r: Rate, min: Rate, field: &'static str) -> Result<(), Error> {
    if r < min {
        Err(Error::InvalidInput(field))
    } else {
        Ok(())
    }
}
