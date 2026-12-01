//! Latency budget: does the sum of the hops on a request path fit the end-to-end target?
//!
//! `spent = Σ (hop latency × calls)`, `headroom = budget − spent` (negative when the path is
//! over budget), and the share of the budget spent rounded up. Use one percentile throughout:
//! adding p99s overstates a path's p99, which is the safe side for a budget.

use alloc::format;
use alloc::string::String;
use alloc::vec::Vec;

use crate::error::Error;
use crate::fixed::{UP, add, mul, ratio};
use crate::working::{Kind, Sheet, Unit, Value, Working};

/// Label of the budget input line.
pub const BUDGET: &str = "End-to-end budget";
/// Label of the total spent step.
pub const SPENT: &str = "Spent on the path (Σ hop × calls)";
/// Label of the budget share step.
pub const SHARE: &str = "Share of the budget spent";
/// Label of the result line.
pub const HEADROOM: &str = "Headroom (budget − spent; negative is over budget)";

/// One hop on the request path.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Hop {
    /// What the hop is, such as "Fraud check".
    pub label: String,
    /// Latency of one call, in milliseconds, at the chosen percentile.
    pub ms: u64,
    /// Sequential calls on the path; 0 leaves the hop out.
    pub calls: u32,
}

/// Inputs to the latency budget sheet.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct LatencyBudget {
    /// The end-to-end target in milliseconds; at least 1.
    pub budget_ms: u64,
    /// The hops, in path order.
    pub hops: Vec<Hop>,
}

/// The latency budget working.
///
/// # Errors
/// [`Error::InvalidInput`] for a zero budget; [`Error::Overflow`].
pub fn latency_budget(input: &LatencyBudget) -> Result<Working, Error> {
    if input.budget_ms == 0 {
        return Err(Error::InvalidInput("budget_ms"));
    }
    let budget = i128::from(input.budget_ms);
    let mut w = Working::new(Sheet::LatencyBudget);
    w.push(
        Kind::Input,
        BUDGET,
        Value::Integer(budget),
        Unit::Milliseconds,
        None,
    );
    let mut spent: i128 = 0;
    for hop in &input.hops {
        let cost = mul(i128::from(hop.ms), i128::from(hop.calls))?;
        let label = format!("{} ({} ms × {} calls)", hop.label, hop.ms, hop.calls);
        w.push(
            Kind::Input,
            label,
            Value::Integer(cost),
            Unit::Milliseconds,
            None,
        );
        spent = add(spent, cost)?;
    }
    w.push(
        Kind::Step,
        SPENT,
        Value::Integer(spent),
        Unit::Milliseconds,
        None,
    );
    let share = ratio(spent, budget, UP)?;
    w.push(
        Kind::Step,
        SHARE,
        Value::Decimal(share),
        Unit::Ratio,
        Some(UP),
    );
    let headroom = budget.checked_sub(spent).ok_or(Error::Overflow)?;
    w.push(
        Kind::Result,
        HEADROOM,
        Value::Integer(headroom),
        Unit::Milliseconds,
        None,
    );
    Ok(w)
}
