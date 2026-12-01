//! Availability of a request path: serial stages, each a group of redundant replicas.
//!
//! A stage of `n` independent replicas, each available `a`, is available `1 − (1 − a)^n`.
//! Serial stages multiply. Two serial components at 99.9% give exactly 99.8001%.
//!
//! The arithmetic keeps 18 decimals. Where it must round, it rounds unavailability up and
//! availability down, so the result is never overstated. Independence is an assumption the
//! guide states: correlated failures (one zone, one deploy) make real redundancy worse.

use alloc::format;
use alloc::string::String;
use alloc::vec::Vec;

use sim_core::Rate;

use crate::error::Error;
use crate::fixed::{DOWN, UP, check_fraction, int_times_rate, mul_rates, rate_times_int};
use crate::working::{Kind, Sheet, Unit, Value, Working};

/// Seconds in a 365-day year, the period downtime is quoted over.
pub const SECONDS_PER_YEAR: i128 = 31_536_000;

/// Most replicas in one stage. Beyond this the 18-decimal product stops changing.
pub const MAX_REPLICAS: u32 = 64;

/// Label of the serial product step.
pub const SERIAL: &str = "Path availability (product of the stages)";
/// Label of the availability result line.
pub const PERCENT: &str = "Availability";
/// Label of the downtime result line.
pub const DOWNTIME: &str = "Expected downtime per 365-day year";

/// One serial stage: a group of identical replicas, any one of which can serve.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Stage {
    /// What the stage is, such as "Payments API".
    pub label: String,
    /// One replica's availability, as a fraction from 0 to 1.
    pub availability: Rate,
    /// Independent replicas; 1 to [`MAX_REPLICAS`].
    pub replicas: u32,
}

/// Inputs to the availability sheet.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Availability {
    /// The stages in path order; at least one.
    pub stages: Vec<Stage>,
}

/// The availability working.
///
/// # Errors
/// [`Error::InvalidInput`] for no stages, an availability outside 0 to 1, or a replica count
/// outside 1 to [`MAX_REPLICAS`]; [`Error::Overflow`].
pub fn availability(input: &Availability) -> Result<Working, Error> {
    if input.stages.is_empty() {
        return Err(Error::InvalidInput("stages"));
    }
    let mut w = Working::new(Sheet::Availability);
    let mut path = Rate::ONE;
    for (index, stage) in input.stages.iter().enumerate() {
        check_fraction(stage.availability, "availability")?;
        if stage.replicas == 0 || stage.replicas > MAX_REPLICAS {
            return Err(Error::InvalidInput("replicas"));
        }
        let label = &stage.label;
        w.push(
            Kind::Input,
            format!("{label}: one replica"),
            Value::Decimal(stage.availability),
            Unit::Ratio,
            None,
        );
        w.push(
            Kind::Input,
            format!("{label}: replicas"),
            Value::Integer(i128::from(stage.replicas)),
            Unit::Replicas,
            None,
        );
        let down = Rate::ONE.checked_sub(stage.availability)?;
        let mut all_down = down;
        for _ in 1..stage.replicas {
            all_down = mul_rates(all_down, down, UP)?;
        }
        let up = Rate::ONE.checked_sub(all_down)?;
        let rounded = (stage.replicas > 1).then_some(UP);
        w.push(
            Kind::Step,
            format!("{label}: stage availability (1 − (1 − a)^n)"),
            Value::Decimal(up),
            Unit::Ratio,
            rounded,
        );
        path = if index == 0 {
            up
        } else {
            mul_rates(path, up, DOWN)?
        };
    }
    let rounded = (input.stages.len() > 1).then_some(DOWN);
    w.push(
        Kind::Step,
        SERIAL,
        Value::Decimal(path),
        Unit::Ratio,
        rounded,
    );
    let percent = rate_times_int(path, 100)?;
    w.push(
        Kind::Result,
        PERCENT,
        Value::Decimal(percent),
        Unit::Percent,
        None,
    );
    let unavailable = Rate::ONE.checked_sub(path)?;
    let downtime = int_times_rate(SECONDS_PER_YEAR, unavailable, UP)?;
    w.push(
        Kind::Result,
        DOWNTIME,
        Value::Integer(downtime),
        Unit::SecondsPerYear,
        Some(UP),
    );
    Ok(w)
}
