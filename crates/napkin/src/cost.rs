//! Cost per transaction from fees the learner enters. The crate holds no price of its own.
//!
//! `cost = fixed monthly costs ÷ monthly transactions + per-transaction fees + percentage
//! fees × average amount`. Every amount is [`Money`] in one currency. Each division and each
//! percentage fee rounds once, up to the next minor unit, so a cost is never understated.

use alloc::format;
use alloc::string::String;
use alloc::vec::Vec;

use sim_core::{Currency, Money, Rate};

use crate::error::Error;
use crate::fixed::{UP, check_at_least};
use crate::working::{Kind, Sheet, Unit, Value, Working};

/// Label of the monthly volume input line.
pub const VOLUME: &str = "Transactions per month";
/// Label of the average amount input line.
pub const AVERAGE_AMOUNT: &str = "Average transaction amount";
/// Label of the fixed monthly total step.
pub const FIXED_TOTAL: &str = "Fixed costs per month";
/// Label of the fixed share step.
pub const FIXED_SHARE: &str = "Fixed cost per transaction (monthly ÷ volume)";
/// Label of the per-transaction total step.
pub const PER_TX_TOTAL: &str = "Per-transaction fees";
/// Label of the percentage total step.
pub const PERCENT_TOTAL: &str = "Percentage fees on the average amount";
/// Label of the per-transaction result line.
pub const PER_TX: &str = "Cost per transaction";
/// Label of the monthly result line.
pub const MONTHLY: &str = "Cost per month (per transaction × volume)";

/// A fee in money: a fixed monthly cost or a fee charged on every transaction.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Fee {
    /// What the fee is, such as "Card scheme fee".
    pub label: String,
    /// The amount; zero or more.
    pub amount: Money,
}

/// A fee charged as a fraction of the transaction amount.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PercentFee {
    /// What the fee is, such as "Interchange".
    pub label: String,
    /// The fraction, such as 0.003 for 0.3%; zero or more.
    pub rate: Rate,
}

/// Inputs to the cost per transaction sheet.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct CostPerTransaction {
    /// The currency every amount must be in.
    pub currency: Currency,
    /// Transactions per month; at least 1.
    pub monthly_transactions: u64,
    /// Fixed costs per month, such as licences and hosting.
    pub fixed_monthly: Vec<Fee>,
    /// Fees charged on every transaction.
    pub per_transaction: Vec<Fee>,
    /// Fees charged as a fraction of the amount.
    pub percentage: Vec<PercentFee>,
    /// The average transaction amount the percentage fees apply to.
    pub average_amount: Money,
}

fn check_amount(m: Money, currency: Currency, field: &'static str) -> Result<(), Error> {
    if m.currency() != currency {
        Err(Error::CurrencyMismatch)
    } else if m.is_negative() {
        Err(Error::InvalidInput(field))
    } else {
        Ok(())
    }
}

/// Echoes each fee as an input line and adds a total step line; returns the total.
fn sum_fees(
    w: &mut Working,
    fees: &[Fee],
    currency: Currency,
    field: &'static str,
) -> Result<Money, Error> {
    let (suffix, unit, total_label) = if field == "fixed_monthly" {
        ("per month", Unit::MoneyPerMonth, FIXED_TOTAL)
    } else {
        ("per transaction", Unit::MoneyPerTransaction, PER_TX_TOTAL)
    };
    let mut total = Money::zero(currency);
    for fee in fees {
        check_amount(fee.amount, currency, field)?;
        let label = format!("{} ({suffix})", fee.label);
        w.push(Kind::Input, label, Value::Money(fee.amount), unit, None);
        total = total.checked_add(fee.amount)?;
    }
    w.push(Kind::Step, total_label, Value::Money(total), unit, None);
    Ok(total)
}

/// The cost per transaction working.
///
/// # Errors
/// [`Error::CurrencyMismatch`] for an amount in another currency; [`Error::InvalidInput`] for
/// a negative amount or rate or a zero volume; [`Error::Overflow`].
pub fn cost_per_transaction(input: &CostPerTransaction) -> Result<Working, Error> {
    let currency = input.currency;
    if input.monthly_transactions == 0 {
        return Err(Error::InvalidInput("monthly_transactions"));
    }
    check_amount(input.average_amount, currency, "average_amount")?;
    let volume = i128::from(input.monthly_transactions);
    let mut w = Working::new(Sheet::CostPerTransaction);
    w.push(
        Kind::Input,
        VOLUME,
        Value::Integer(volume),
        Unit::TxPerMonth,
        None,
    );
    w.push(
        Kind::Input,
        AVERAGE_AMOUNT,
        Value::Money(input.average_amount),
        Unit::MoneyPerTransaction,
        None,
    );

    let fixed = sum_fees(&mut w, &input.fixed_monthly, currency, "fixed_monthly")?;
    let share = fixed.mul_div(1, volume, UP)?;
    w.push(
        Kind::Step,
        FIXED_SHARE,
        Value::Money(share),
        Unit::MoneyPerTransaction,
        Some(UP),
    );

    let per_tx = sum_fees(&mut w, &input.per_transaction, currency, "per_transaction")?;

    let mut percent = Money::zero(currency);
    for fee in &input.percentage {
        check_at_least(fee.rate, Rate::ZERO, "percentage")?;
        let label = format!("{} (fraction of the amount)", fee.label);
        w.push(
            Kind::Input,
            label,
            Value::Decimal(fee.rate),
            Unit::Ratio,
            None,
        );
        percent = percent.checked_add(input.average_amount.apply_rate(fee.rate, UP)?)?;
    }
    let rounded = (!input.percentage.is_empty()).then_some(UP);
    w.push(
        Kind::Step,
        PERCENT_TOTAL,
        Value::Money(percent),
        Unit::MoneyPerTransaction,
        rounded,
    );

    let total = share.checked_add(per_tx)?.checked_add(percent)?;
    w.push(
        Kind::Result,
        PER_TX,
        Value::Money(total),
        Unit::MoneyPerTransaction,
        None,
    );
    let monthly = total.checked_mul_int(volume)?;
    w.push(
        Kind::Result,
        MONTHLY,
        Value::Money(monthly),
        Unit::MoneyPerMonth,
        None,
    );
    Ok(w)
}
