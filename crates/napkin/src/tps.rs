//! Peak transactions per second, with the payday and cut-off peaks banks plan for.
//!
//! `peak = daily ÷ 86,400 × peak-hour factor × payday factor × cut-off factor`, and the
//! provisioned figure is the peak rounded up to a whole TPS. Each factor is at least 1: a
//! factor below 1 would not be a peak. Every rounded line rounds up, so the estimate is never
//! understated.

use sim_core::Rate;

use crate::error::Error;
use crate::fixed::{UP, check_at_least, mul_rates, ratio, whole};
use crate::working::{Kind, Sheet, Unit, Value, Working};

/// Seconds in a day.
pub const SECONDS_PER_DAY: i128 = 86_400;

/// Label of the daily volume input line.
pub const DAILY: &str = "Transactions per day";
/// Label of the peak-hour factor input line.
pub const PEAK_HOUR_FACTOR: &str = "Peak-hour factor (busiest hour ÷ average hour)";
/// Label of the payday factor input line.
pub const PAYDAY_FACTOR: &str = "Payday factor (payday peak ÷ ordinary peak)";
/// Label of the cut-off factor input line.
pub const CUTOFF_FACTOR: &str = "Cut-off factor (rush before a clearing cut-off)";
/// Label of the average TPS step.
pub const AVERAGE: &str = "Average TPS (daily ÷ 86,400 s)";
/// Label of the busy-hour TPS step.
pub const BUSY_HOUR: &str = "Busy-hour TPS (average × peak-hour factor)";
/// Label of the payday TPS step.
pub const PAYDAY: &str = "Payday busy-hour TPS (× payday factor)";
/// Label of the peak TPS step.
pub const PEAK: &str = "Peak TPS (× cut-off factor)";
/// Label of the result line.
pub const PROVISION: &str = "Provision for (peak, rounded up to a whole TPS)";

/// Inputs to the peak TPS sheet.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PeakTps {
    /// Transactions on an ordinary day.
    pub daily_transactions: u64,
    /// Busiest hour's rate over the day's average rate; at least 1.
    pub peak_hour_factor: Rate,
    /// Payday's busiest hour over an ordinary day's; at least 1.
    pub payday_factor: Rate,
    /// Extra rush just before a clearing or settlement cut-off; at least 1.
    pub cutoff_factor: Rate,
}

/// The peak TPS working.
///
/// # Errors
/// [`Error::InvalidInput`] for a factor below 1; [`Error::Overflow`].
pub fn peak_tps(input: &PeakTps) -> Result<Working, Error> {
    check_at_least(input.peak_hour_factor, Rate::ONE, "peak_hour_factor")?;
    check_at_least(input.payday_factor, Rate::ONE, "payday_factor")?;
    check_at_least(input.cutoff_factor, Rate::ONE, "cutoff_factor")?;
    let daily = i128::from(input.daily_transactions);
    let mut w = Working::new(Sheet::PeakTps);
    w.push(
        Kind::Input,
        DAILY,
        Value::Integer(daily),
        Unit::TxPerDay,
        None,
    );
    for (label, factor) in [
        (PEAK_HOUR_FACTOR, input.peak_hour_factor),
        (PAYDAY_FACTOR, input.payday_factor),
        (CUTOFF_FACTOR, input.cutoff_factor),
    ] {
        w.push(
            Kind::Input,
            label,
            Value::Decimal(factor),
            Unit::Factor,
            None,
        );
    }
    let average = ratio(daily, SECONDS_PER_DAY, UP)?;
    w.push(
        Kind::Step,
        AVERAGE,
        Value::Decimal(average),
        Unit::TxPerSecond,
        Some(UP),
    );
    let busy = mul_rates(average, input.peak_hour_factor, UP)?;
    w.push(
        Kind::Step,
        BUSY_HOUR,
        Value::Decimal(busy),
        Unit::TxPerSecond,
        Some(UP),
    );
    let payday = mul_rates(busy, input.payday_factor, UP)?;
    w.push(
        Kind::Step,
        PAYDAY,
        Value::Decimal(payday),
        Unit::TxPerSecond,
        Some(UP),
    );
    let peak = mul_rates(payday, input.cutoff_factor, UP)?;
    w.push(
        Kind::Step,
        PEAK,
        Value::Decimal(peak),
        Unit::TxPerSecond,
        Some(UP),
    );
    let provision = whole(peak, UP)?;
    w.push(
        Kind::Result,
        PROVISION,
        Value::Integer(provision),
        Unit::TxPerSecond,
        Some(UP),
    );
    Ok(w)
}
