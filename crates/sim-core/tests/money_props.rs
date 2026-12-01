//! Property sweeps for the money rules (P0-61; lesson B7; MF-33, MF-34, MF-48, MF-54).
//!
//! Every property runs on at least 1,000 generated cases (see `common::money_gen`), with
//! boundaries drawn often: zero, one, minus one, the `i128` limits and amounts above 2^53.
//! A failure prints the property, the case seed and the line that pins it as a regression.
//!
//! These tests check `Money` and never change it: a property that fails because of `Money`
//! is a defect filed against P0-12.
#![forbid(unsafe_code)]
#![allow(
    clippy::panic,
    reason = "test code: the sweep runner reports a failing case by panicking"
)]
#![allow(
    clippy::arithmetic_side_effects,
    reason = "test code: small index and counter arithmetic; an overflow is caught and reported with its seed"
)]
#![allow(
    clippy::cast_possible_wrap,
    clippy::cast_sign_loss,
    reason = "test code: the boundary table converts known in-range constants"
)]

mod common {
    pub mod money_gen;
}

use std::cmp::Ordering;

use common::money_gen::{CLASS_CODES, TWO_POW_53, currency, ensure, sweep};
use sim_core::money::allocate::allocate;
use sim_core::money::iso4217::TABLE;
use sim_core::money::rounding::div_round;
use sim_core::{Error, Money, Rate, RoundingMode};

// ---------------------------------------------------------------------------------------
// Oracles: written independently of the code under test, from the rules in the standards.
// ---------------------------------------------------------------------------------------

/// Which way the exact quotient `n / d` sits between its two integer neighbours.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Fraction {
    Exact,
    BelowHalf,
    Half,
    AboveHalf,
}

/// The truncated quotient, the sign of the exact quotient and where the fraction sits.
/// `None` for `d == 0` and for `i128::MIN / -1`.
fn split_quotient(n: i128, d: i128) -> Option<(i128, i128, Fraction)> {
    let truncated = n.checked_div(d)?;
    let rem = n.checked_rem(d)?.unsigned_abs();
    let den = d.unsigned_abs();
    let fraction = if rem == 0 {
        Fraction::Exact
    } else {
        // rem < den <= 2^127, so 2 × rem fits in u128.
        match (rem * 2).cmp(&den) {
            Ordering::Less => Fraction::BelowHalf,
            Ordering::Equal => Fraction::Half,
            Ordering::Greater => Fraction::AboveHalf,
        }
    };
    let sign = if (n < 0) == (d < 0) { 1 } else { -1 };
    Some((truncated, sign, fraction))
}

/// The rounded quotient per the rustdoc definition of each mode, or `None` if it does not fit.
fn expected_round(n: i128, d: i128, mode: RoundingMode) -> Option<i128> {
    let (toward, sign, fraction) = split_quotient(n, d)?;
    let away = toward.checked_add(sign);
    let pick_away = match mode {
        RoundingMode::TowardZero => false,
        RoundingMode::AwayFromZero => fraction != Fraction::Exact,
        RoundingMode::HalfUp => matches!(fraction, Fraction::Half | Fraction::AboveHalf),
        RoundingMode::HalfDown => fraction == Fraction::AboveHalf,
        RoundingMode::HalfEven => {
            fraction == Fraction::AboveHalf || (fraction == Fraction::Half && toward % 2 != 0)
        }
    };
    if pick_away { away } else { Some(toward) }
}

/// `value × factor ÷ divisor` as `apply_rate`, `mul_div` and `Rate::checked_mul` define it
/// (issue #54): the exact product of magnitudes in `u128`, rounded per mode, then signed, with
/// results limited to `-i128::MAX ..= i128::MAX` so every result has a mirror.
fn expected_mul_div(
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
    let den = divisor.unsigned_abs();
    let (toward, rem) = (product / den, product % den);
    // den <= 2^127 and rem < den, so 2 × rem fits in u128.
    let fraction = match (rem * 2).cmp(&den) {
        _ if rem == 0 => Fraction::Exact,
        Ordering::Less => Fraction::BelowHalf,
        Ordering::Equal => Fraction::Half,
        Ordering::Greater => Fraction::AboveHalf,
    };
    let pick_away = match mode {
        RoundingMode::TowardZero => false,
        RoundingMode::AwayFromZero => fraction != Fraction::Exact,
        RoundingMode::HalfUp => matches!(fraction, Fraction::Half | Fraction::AboveHalf),
        RoundingMode::HalfDown => fraction == Fraction::AboveHalf,
        RoundingMode::HalfEven => {
            fraction == Fraction::AboveHalf || (fraction == Fraction::Half && toward % 2 == 1)
        }
    };
    let magnitude = if pick_away {
        toward.checked_add(1).ok_or(Error::AmountOverflow)?
    } else {
        toward
    };
    let signed = i128::try_from(magnitude).map_err(|_| Error::AmountOverflow)?;
    if (value < 0) ^ (factor < 0) ^ (divisor < 0) {
        Ok(-signed)
    } else {
        Ok(signed)
    }
}

/// Largest-remainder allocation by ranking, not sorting: a part gets an extra unit when fewer
/// than `left` parts outrank it, where a larger remainder outranks a smaller one and, on
/// equal remainders, the lower index outranks the higher. `None` if a product overflows.
fn expected_allocation(total: i128, weights: &[u64]) -> Option<Vec<i128>> {
    let magnitude = total.unsigned_abs();
    let sum: u128 = weights.iter().map(|&w| u128::from(w)).sum();
    let mut floors = Vec::with_capacity(weights.len());
    let mut rems = Vec::with_capacity(weights.len());
    for &w in weights {
        let product = magnitude.checked_mul(u128::from(w))?;
        floors.push(product / sum);
        rems.push(product % sum);
    }
    let left = magnitude - floors.iter().sum::<u128>();
    let mut parts = Vec::with_capacity(weights.len());
    for (i, (&floor, &rem)) in floors.iter().zip(&rems).enumerate() {
        let outranked_by = rems
            .iter()
            .enumerate()
            .filter(|&(j, &r)| r > rem || (r == rem && j < i))
            .count();
        let extra = u128::from(u128::try_from(outranked_by).ok()? < left);
        let unsigned = floor + extra;
        parts.push(if total < 0 {
            0i128.checked_sub_unsigned(unsigned)?
        } else {
            i128::try_from(unsigned).ok()?
        });
    }
    Some(parts)
}

fn checked_total(parts: &[i128]) -> Option<i128> {
    parts.iter().try_fold(0i128, |acc, &p| acc.checked_add(p))
}

fn minors(parts: &[Money]) -> Vec<i128> {
    parts.iter().map(|m| m.minor()).collect()
}

// ---------------------------------------------------------------------------------------
// Wire form
// ---------------------------------------------------------------------------------------

/// Format then parse gives the same value; the wire shape and display keep minor units.
#[test]
fn wire_round_trip() {
    sweep("wire_round_trip", |g| {
        let minor = g.amount();
        let cur = g.currency();
        let money = Money::from_minor(minor, cur);
        let text = minor.to_string();
        let code = cur.code();
        let ctx = || format!("minor {text} {}", code.as_str());
        ensure(text.len() <= 40, || {
            format!("{}: wire string longer than 40", ctx())
        })?;
        ensure(Money::parse(&text, code.as_str()) == Ok(money), || {
            format!(
                "{}: parse gave {:?}",
                ctx(),
                Money::parse(&text, code.as_str())
            )
        })?;
        let wire = money.to_wire();
        ensure(wire.minor == minor && wire.currency == code, || {
            format!("{}: to_wire gave {wire:?}", ctx())
        })?;
        ensure(Money::from_wire(wire) == Ok(money), || {
            format!("{}: from_wire did not return the value", ctx())
        })?;
        let shown = money.to_string();
        ensure(shown == format!("{text} {}", code.as_str()), || {
            format!("{}: display {shown:?} is not minor units and code", ctx())
        })
    });
}

/// Any JSON-number-like, float-like or non-canonical string is refused as `InvalidAmount`;
/// a canonical integer just outside `i128` is refused as `AmountOverflow`.
#[test]
fn wire_rejects_number_like_strings() {
    sweep("wire_rejects_number_like_strings", |g| {
        let minor = g.amount_within(100);
        let digits = minor.unsigned_abs().to_string();
        let sign = if minor < 0 { "-" } else { "" };
        let fraction = g.pick(&["0", "5", "00", "50", "123456789"]);
        let exponent = g.pick(&["e3", "E2", "e-3", "e+10", "E0"]);
        let space = g.pick(&[" ", "\t", "\n", "\u{a0}", "\u{2009}"]);
        let bad = match g.below(14) {
            0 => format!("{sign}{digits}.{fraction}"),
            1 => format!("{sign}{digits}{exponent}"),
            2 => format!("{sign}{digits}.{fraction}{exponent}"),
            3 => format!("{sign}0{digits}"),
            4 => format!("+{digits}"),
            5 => format!("{space}{sign}{digits}"),
            6 => format!("{sign}{digits}{space}"),
            7 => format!("{sign}.{digits}"),
            8 => format!("{sign}{digits}."),
            9 => format!("{sign}0x{digits}"),
            10 => format!("{sign}{}", digits.replacen(char::is_numeric, "_", 1)),
            11 => g
                .pick(&[
                    "-0",
                    "-0.0",
                    "0.0",
                    "NaN",
                    "Infinity",
                    "-Infinity",
                    "null",
                    "\"1\"",
                    "",
                    "-",
                    "1,000",
                ])
                .to_owned(),
            12 => format!("{sign}{digits}n"),
            _ => format!("{}{sign}{digits}", "0".repeat(41)),
        };
        let code = g.pick(&CLASS_CODES);
        let got = Money::parse(&bad, code);
        ensure(got == Err(Error::InvalidAmount), || {
            format!("{bad:?} {code}: expected InvalidAmount, got {got:?}")
        })?;
        // Canonical digits just beyond the range.
        let past = u128::from(g.u64());
        let over = (i128::MAX.unsigned_abs() + 1 + past).to_string();
        let under = format!("-{}", i128::MIN.unsigned_abs() + 1 + past);
        for text in [over, under] {
            let got = Money::parse(&text, code);
            ensure(got == Err(Error::AmountOverflow), || {
                format!("{text:?} {code}: expected AmountOverflow, got {got:?}")
            })?;
        }
        // Lower-case or unknown codes never parse.
        let lower = code.to_ascii_lowercase();
        ensure(Money::parse("1", &lower).is_err(), || {
            format!("lower-case code {lower:?} was accepted")
        })
    });
}

// ---------------------------------------------------------------------------------------
// Allocation
// ---------------------------------------------------------------------------------------

/// Parts sum exactly to the whole, there is one part per weight, every part carries the
/// total's sign, and a zero weight gets nothing.
#[test]
fn allocation_sums_to_the_total() {
    sweep("allocation_sums_to_the_total", |g| {
        let total = g.amount();
        let weights = g.weights();
        let cur = g.currency();
        let ctx = || format!("total {total}, weights {weights:?}");
        let overflows = weights
            .iter()
            .any(|&w| total.unsigned_abs().checked_mul(u128::from(w)).is_none());
        let got = Money::from_minor(total, cur).allocate(&weights);
        let parts = match got {
            Err(Error::AmountOverflow) if overflows => return Ok(()),
            Err(e) => return Err(format!("{}: unexpected error {e:?}", ctx())),
            Ok(_) if overflows => {
                return Err(format!("{}: expected AmountOverflow", ctx()));
            }
            Ok(parts) => parts,
        };
        ensure(parts.len() == weights.len(), || {
            format!("{}: {} parts", ctx(), parts.len())
        })?;
        ensure(parts.iter().all(|p| p.currency() == cur), || {
            format!("{}: a part changed currency", ctx())
        })?;
        let values = minors(&parts);
        ensure(checked_total(&values) == Some(total), || {
            format!("{}: parts {values:?} do not sum to the total", ctx())
        })?;
        for (i, (&part, &w)) in values.iter().zip(&weights).enumerate() {
            ensure(part == 0 || (part < 0) == (total < 0), || {
                format!("{}: part {i} = {part} has the wrong sign", ctx())
            })?;
            ensure(w != 0 || part == 0, || {
                format!("{}: zero-weight part {i} got {part}", ctx())
            })?;
        }
        Ok(())
    });
}

/// Every part is within one unit of its exact quota `|total| × wᵢ ÷ Σw`: it is the quota
/// rounded down or, only when the quota has a fraction, rounded up.
#[test]
fn allocation_stays_within_one_unit_of_each_quota() {
    sweep("allocation_stays_within_one_unit_of_each_quota", |g| {
        let total = g.amount();
        let weights = g.weights();
        let Ok(parts) = allocate(total, &weights) else {
            return Ok(()); // Overflow is covered by allocation_sums_to_the_total.
        };
        let sum: u128 = weights.iter().map(|&w| u128::from(w)).sum();
        let magnitude = total.unsigned_abs();
        for (i, (&part, &w)) in parts.iter().zip(&weights).enumerate() {
            let Some(product) = magnitude.checked_mul(u128::from(w)) else {
                return Err(format!(
                    "total {total}, weights {weights:?}: Ok despite overflow"
                ));
            };
            let (floor, rem) = (product / sum, product % sum);
            let got = part.unsigned_abs();
            let within = got == floor || (rem != 0 && got == floor + 1);
            ensure(within, || {
                format!(
                    "total {total}, weights {weights:?}: part {i} = {part}, quota {floor} + {rem}/{sum}"
                )
            })?;
        }
        Ok(())
    });
}

/// The leftover units go to the largest remainders, and equal remainders go to the lowest
/// index first (Hamilton's method with the standards' tie-break). Even splits give the
/// extra units to the earliest parts.
#[test]
fn allocation_matches_largest_remainder_with_lowest_index_ties() {
    sweep(
        "allocation_matches_largest_remainder_with_lowest_index_ties",
        |g| {
            // Small totals and repeated weights make ties common.
            let total = if g.chance(1, 2) {
                g.amount_within(16)
            } else {
                g.amount()
            };
            let weights = g.weights();
            let expected = expected_allocation(total, &weights);
            let got = allocate(total, &weights).ok();
            ensure(got == expected, || {
                format!("total {total}, weights {weights:?}: got {got:?}, expected {expected:?}")
            })?;
            let count = u32::try_from(g.below(16) + 1).unwrap_or(1);
            let even = minors(
                &Money::from_minor(total, g.currency())
                    .split_even(count)
                    .map_err(|e| format!("split_even({count}) of {total}: {e:?}"))?,
            );
            let non_increasing = even
                .windows(2)
                .all(|pair| matches!(pair, [a, b] if a.unsigned_abs() >= b.unsigned_abs()));
            ensure(non_increasing, || {
                format!("split_even({count}) of {total} gave {even:?}: extra units not first")
            })
        },
    );
}

/// Splitting a charge and splitting its refund give parts that net to zero, part by part.
#[test]
fn allocation_is_sign_symmetric() {
    sweep("allocation_is_sign_symmetric", |g| {
        let total = g.amount();
        let Some(refund) = total.checked_neg() else {
            return Ok(());
        };
        let weights = g.weights();
        let charge = allocate(total, &weights);
        let back = allocate(refund, &weights);
        match (charge, back) {
            (Ok(c), Ok(r)) => {
                let netted: Vec<Option<i128>> =
                    c.iter().zip(&r).map(|(a, b)| a.checked_add(*b)).collect();
                ensure(netted.iter().all(|n| *n == Some(0)), || {
                    format!("total {total}, weights {weights:?}: charge {c:?}, refund {r:?}")
                })
            }
            (Err(a), Err(b)) if a == b => Ok(()),
            (c, r) => Err(format!(
                "total {total}, weights {weights:?}: charge {c:?} but refund {r:?}"
            )),
        }
    });
}

// ---------------------------------------------------------------------------------------
// Rounding
// ---------------------------------------------------------------------------------------

/// `div_round` matches each mode's definition, never moves more than one unit from the
/// truncated quotient, and is symmetric: negating either operand negates the result.
#[test]
fn div_round_matches_each_mode_and_is_symmetric() {
    sweep("div_round_matches_each_mode_and_is_symmetric", |g| {
        let n = g.amount();
        let d = match g.amount() {
            0 => 1,
            d => d,
        };
        let mode = g.mode();
        let ctx = || format!("{n} / {d} {mode:?}");
        let got = div_round(n, d, mode);
        match expected_round(n, d, mode) {
            Some(want) => ensure(got == Ok(want), || {
                format!("{}: got {got:?}, want {want}", ctx())
            })?,
            None => ensure(got == Err(Error::AmountOverflow), || {
                format!("{}: got {got:?}, want AmountOverflow", ctx())
            })?,
        }
        let Ok(value) = got else { return Ok(()) };
        if let Some(neg_n) = n.checked_neg() {
            let mirrored = div_round(neg_n, d, mode);
            ensure(
                mirrored.ok().and_then(i128::checked_neg) == Some(value),
                || format!("{}: -n gave {mirrored:?}, n gave {value}", ctx()),
            )?;
        }
        if let Some(neg_d) = d.checked_neg() {
            let mirrored = div_round(n, neg_d, mode);
            ensure(
                mirrored.ok().and_then(i128::checked_neg) == Some(value),
                || format!("{}: -d gave {mirrored:?}, d gave {value}", ctx()),
            )?;
        }
        Ok(())
    });
}

/// Exact halves of a minor unit, per exponent class and on both signs, round as each mode
/// says; `apply_rate` at 0.5 and `mul_div` by 1/2 agree.
#[test]
fn exact_halves_round_per_mode_in_every_exponent_class() {
    sweep("exact_halves_round_per_mode_in_every_exponent_class", |g| {
        let cur = currency(g.pick(&CLASS_CODES));
        let k = g.amount_within(120);
        let odd = k * 2 + if k < 0 { -1 } else { 1 };
        let half = Rate::parse("0.5").map_err(|e| format!("rate 0.5: {e:?}"))?;
        let toward = odd / 2;
        let away = toward + odd.signum();
        let even = if toward % 2 == 0 { toward } else { away };
        for (mode, want) in [
            (RoundingMode::TowardZero, toward),
            (RoundingMode::AwayFromZero, away),
            (RoundingMode::HalfUp, away),
            (RoundingMode::HalfDown, toward),
            (RoundingMode::HalfEven, even),
        ] {
            let m = Money::from_minor(odd, cur);
            let by_div = m.mul_div(1, 2, mode).map(Money::minor);
            ensure(by_div == Ok(want), || {
                format!(
                    "{odd} {} / 2 {mode:?}: got {by_div:?}, want {want}",
                    cur.code().as_str()
                )
            })?;
            let by_rate = m.apply_rate(half, mode).map(Money::minor);
            ensure(
                by_rate == Ok(want) || by_rate == Err(Error::AmountOverflow),
                || {
                    format!(
                        "{odd} {} × 0.5 {mode:?}: got {by_rate:?}, want {want}",
                        cur.code().as_str()
                    )
                },
            )?;
        }
        Ok(())
    });
}

/// A charge and its full refund net to zero under every rounding mode, for any rate and for
/// any ratio, and fail together when one overflows (MF-54). No multiplier is skipped: since
/// issue #54 the products are formed on magnitudes, so the rule holds at `i128::MIN` too.
#[test]
fn charge_plus_full_refund_nets_to_zero() {
    sweep("charge_plus_full_refund_nets_to_zero", |g| {
        let minor = if g.chance(1, 2) {
            g.amount_within(64)
        } else {
            g.amount()
        };
        let Some(back) = minor.checked_neg() else {
            return Ok(());
        };
        let cur = g.currency();
        let rate = g.rate();
        let numerator = g.amount_within(40);
        let denominator = match g.amount_within(40) {
            0 => 1,
            d => d,
        };
        for mode in RoundingMode::ALL {
            let charge = Money::from_minor(minor, cur);
            let refund = Money::from_minor(back, cur);
            let pairs = [
                (
                    "apply_rate",
                    charge.apply_rate(rate, mode),
                    refund.apply_rate(rate, mode),
                ),
                (
                    "mul_div",
                    charge.mul_div(numerator, denominator, mode),
                    refund.mul_div(numerator, denominator, mode),
                ),
            ];
            for (op, c, r) in pairs {
                let ctx = || {
                    format!(
                        "{op} {mode:?}: amount {minor} {}, rate units {}, ratio {numerator}/{denominator}",
                        cur.code().as_str(),
                        rate.units()
                    )
                };
                match (c, r) {
                    (Ok(c), Ok(r)) => ensure(c.checked_add(r).is_ok_and(Money::is_zero), || {
                        format!(
                            "{}: charge {} + refund {} is not zero",
                            ctx(),
                            c.minor(),
                            r.minor()
                        )
                    })?,
                    (Err(a), Err(b)) => ensure(a == b && a == Error::AmountOverflow, || {
                        format!("{}: errors {a:?} and {b:?}", ctx())
                    })?,
                    (c, r) => return Err(format!("{}: charge {c:?} but refund {r:?}", ctx())),
                }
            }
        }
        Ok(())
    });
}

/// Regression for defect #54 (P0-12): when `minor × multiplier` is exactly `i128::MIN`, the
/// charge succeeded and its full refund overflowed, though both exact results fit. The
/// trigger is any such product, not only a rate of `i128::MIN` units.
#[test]
fn defect_apply_rate_refund_at_rate_min() {
    let eur = currency("EUR");
    let rate_pairs = [
        (1, i128::MIN),
        (-(1i128 << 126), 2),
        (1i128 << 64, -(1i128 << 63)),
        (-(1i128 << 100), 1i128 << 27),
    ];
    let ratio_pairs = [
        (1, i128::MIN, 3),
        (-(1i128 << 126), 2, 3),
        (-(1i128 << 120), 128, 1000),
    ];
    for mode in RoundingMode::ALL {
        for (minor, units) in rate_pairs {
            let rate = Rate::from_units(units);
            let charge = Money::from_minor(minor, eur).apply_rate(rate, mode);
            let refund = Money::from_minor(-minor, eur).apply_rate(rate, mode);
            let netted = charge.and_then(|c| refund.and_then(|r| c.checked_add(r)));
            assert_eq!(
                netted.map(Money::minor),
                Ok(0),
                "apply_rate {minor} × units {units} {mode:?}"
            );
        }
        for (minor, num, den) in ratio_pairs {
            let charge = Money::from_minor(minor, eur).mul_div(num, den, mode);
            let refund = Money::from_minor(-minor, eur).mul_div(num, den, mode);
            let netted = charge.and_then(|c| refund.and_then(|r| c.checked_add(r)));
            assert_eq!(
                netted.map(Money::minor),
                Ok(0),
                "mul_div {minor} × {num} / {den} {mode:?}"
            );
        }
    }
}

// ---------------------------------------------------------------------------------------
// Currencies and exponents
// ---------------------------------------------------------------------------------------

/// Every table entry loads with `minor_per_major = 10^exponent`; JPY, EUR, PHP and KWD sit
/// in classes 0, 2, 2 and 3. Whole major amounts convert to minor units exactly, round-trip
/// through the wire, and convert back with no rounding in any mode.
#[test]
fn exponents_scale_major_to_minor_exactly() {
    for &(code, exponent) in TABLE {
        let cur = currency(code);
        assert_eq!(cur.exponent(), exponent, "{code}: exponent");
        assert_eq!(
            cur.minor_per_major(),
            10i128.pow(u32::from(exponent)),
            "{code}: minor per major"
        );
    }
    for (code, exponent) in [("JPY", 0), ("EUR", 2), ("PHP", 2), ("KWD", 3)] {
        assert_eq!(
            currency(code).exponent(),
            exponent,
            "{code}: exponent class"
        );
    }
    sweep("exponents_scale_major_to_minor_exactly", |g| {
        let cur = g.currency();
        let code = cur.code();
        let per = cur.minor_per_major();
        let major = g.amount_within(100);
        let Some(minor) = major.checked_mul(per) else {
            return Ok(());
        };
        let ctx = || {
            format!(
                "{major} major {} (exponent {})",
                code.as_str(),
                cur.exponent()
            )
        };
        let parsed = Money::parse(&minor.to_string(), code.as_str());
        ensure(parsed == Ok(Money::from_minor(minor, cur)), || {
            format!("{}: parse of {minor} gave {parsed:?}", ctx())
        })?;
        for mode in RoundingMode::ALL {
            let back = Money::from_minor(minor, cur)
                .mul_div(1, per, mode)
                .map(Money::minor);
            ensure(back == Ok(major), || {
                format!("{}: back to major {mode:?} gave {back:?}", ctx())
            })?;
        }
        // Half a major unit, in classes with a minor unit, rounds to whole majors per mode.
        if per > 1 {
            let k = g.amount_within(60);
            let halfway = (k * 2 + 1) * (per / 2);
            for mode in RoundingMode::ALL {
                let got = Money::from_minor(halfway, cur)
                    .mul_div(1, per, mode)
                    .map(Money::minor);
                let want = expected_round(halfway, per, mode);
                ensure(got.ok() == want, || {
                    format!(
                        "{}: {halfway} minor to major {mode:?} gave {got:?}, want {want:?}",
                        ctx()
                    )
                })?;
            }
        }
        Ok(())
    });
}

// ---------------------------------------------------------------------------------------
// Errors and edges
// ---------------------------------------------------------------------------------------

/// One checked operation: its name, what `Money` returned and what the integer result predicts.
type Checked<'a> = (&'a str, Result<Money, Error>, Result<i128, Error>);

/// Checked arithmetic never panics at the `i128` edges and returns exactly the typed error the
/// integer result predicts: overflow or currency mismatch.
#[test]
fn checked_arithmetic_returns_the_predicted_error_at_the_edges() {
    sweep(
        "checked_arithmetic_returns_the_predicted_error_at_the_edges",
        |g| {
            let (lhs, rhs) = (g.amount(), g.amount());
            let cur_l = g.currency();
            let cur_r = if g.chance(3, 4) { cur_l } else { g.currency() };
            let same = cur_l == cur_r;
            let (left, right) = (Money::from_minor(lhs, cur_l), Money::from_minor(rhs, cur_r));
            let ctx = |op: &str| {
                format!(
                    "{op}: {lhs} {} and {rhs} {}",
                    cur_l.code().as_str(),
                    cur_r.code().as_str()
                )
            };
            let predict = |value: Option<i128>| -> Result<i128, Error> {
                if same {
                    value.ok_or(Error::AmountOverflow)
                } else {
                    Err(Error::CurrencyMismatch)
                }
            };
            let overflow = |value: Option<i128>| value.ok_or(Error::AmountOverflow);
            let ops: [Checked<'_>; 6] = [
                (
                    "add",
                    left.checked_add(right),
                    predict(lhs.checked_add(rhs)),
                ),
                (
                    "sub",
                    left.checked_sub(right),
                    predict(lhs.checked_sub(rhs)),
                ),
                (
                    "sum",
                    Money::checked_sum(cur_l, [left, right]),
                    predict(lhs.checked_add(rhs)),
                ),
                ("neg", left.checked_neg(), overflow(lhs.checked_neg())),
                ("abs", left.checked_abs(), overflow(lhs.checked_abs())),
                (
                    "mul_int",
                    left.checked_mul_int(rhs),
                    overflow(lhs.checked_mul(rhs)),
                ),
            ];
            for (op, got, want) in ops {
                ensure(got.map(Money::minor) == want, || {
                    format!("{}: got {got:?}, want {want:?}", ctx(op))
                })?;
            }
            let cmp = left.checked_cmp(right);
            let want = if same {
                Ok(lhs.cmp(&rhs))
            } else {
                Err(Error::CurrencyMismatch)
            };
            ensure(cmp == want, || format!("{}: got {cmp:?}", ctx("cmp")))
        },
    );
}

/// Rate, ratio, allocation and rate arithmetic never panic at the `i128` edges, and each
/// returns the result or typed error (overflow or division by zero) the integers predict.
#[test]
fn rounding_and_allocation_never_panic_at_the_edges() {
    sweep("rounding_and_allocation_never_panic_at_the_edges", |g| {
        let (amount, factor) = (g.amount(), g.amount());
        let cur = g.currency();
        let money = Money::from_minor(amount, cur);
        let ctx = |op: &str| format!("{op}: {amount} {}", cur.code().as_str());
        let mode = g.mode();
        let rate = g.rate();
        let applied = money.apply_rate(rate, mode).map(Money::minor);
        let want = expected_mul_div(amount, rate.units(), 1_000_000_000_000_000_000, mode);
        ensure(applied == want, || {
            format!(
                "{}: × rate units {} {mode:?} gave {applied:?}, want {want:?}",
                ctx("apply_rate"),
                rate.units()
            )
        })?;

        let den = if g.chance(1, 5) { 0 } else { g.amount() };
        let ratio = money.mul_div(factor, den, mode).map(Money::minor);
        let want = expected_mul_div(amount, factor, den, mode);
        ensure(ratio == want, || {
            format!(
                "{}: × {factor} / {den} {mode:?} gave {ratio:?}, want {want:?}",
                ctx("mul_div")
            )
        })?;

        let weights: Vec<u64> = if g.chance(1, 5) {
            vec![0; usize::try_from(g.below(3)).unwrap_or(0)]
        } else {
            g.weights()
        };
        match money.allocate(&weights) {
            Ok(_) | Err(Error::AmountOverflow) => {}
            Err(Error::DivideByZero) => ensure(weights.iter().all(|&w| w == 0), || {
                format!("{}: DivideByZero for weights {weights:?}", ctx("allocate"))
            })?,
            Err(e) => return Err(format!("{}: {weights:?} gave {e:?}", ctx("allocate"))),
        }
        let parts = u32::try_from(g.below(9)).unwrap_or(0);
        let split = money.split_even(parts);
        let split_ok = if parts == 0 {
            split == Err(Error::DivideByZero)
        } else {
            split.is_ok()
        };
        ensure(split_ok, || {
            format!("{}: split_even({parts}) gave {split:?}", ctx("split_even"))
        })?;

        let (first, second) = (g.rate(), g.rate());
        let added = first.checked_add(second).map(Rate::units);
        let want = first
            .units()
            .checked_add(second.units())
            .ok_or(Error::AmountOverflow);
        ensure(added == want, || {
            format!(
                "rate add {} + {} gave {added:?}",
                first.units(),
                second.units()
            )
        })?;
        let product = first.checked_mul(second, mode).map(Rate::units);
        let want = expected_mul_div(
            first.units(),
            second.units(),
            1_000_000_000_000_000_000,
            mode,
        );
        ensure(product == want, || {
            format!(
                "rate mul {} × {} {mode:?} gave {product:?}, want {want:?}",
                first.units(),
                second.units()
            )
        })
    });
}

/// Amounts above 2^53 keep every unit through the wire and through addition: no step goes
/// through a float (MF-33).
#[test]
fn amounts_above_two_pow_53_keep_every_unit() {
    sweep("amounts_above_two_pow_53_keep_every_unit", |g| {
        let offset = i128::from(g.u64() >> 1);
        let minor = if g.chance(1, 2) {
            TWO_POW_53 + offset
        } else {
            -(TWO_POW_53 + offset)
        };
        let cur = g.currency();
        let code = cur.code();
        let parsed = Money::parse(&minor.to_string(), code.as_str());
        ensure(parsed.map(Money::minor) == Ok(minor), || {
            format!("{minor}: parse gave {parsed:?}")
        })?;
        let next = Money::from_minor(minor, cur).checked_add(Money::from_minor(1, cur));
        ensure(next.map(Money::minor) == Ok(minor + 1), || {
            format!("{minor} + 1 gave {next:?}")
        })
    });
}
