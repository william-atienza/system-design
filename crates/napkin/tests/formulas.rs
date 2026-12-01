//! Worked examples for each formula set, checked by hand (P1-80).
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    reason = "test code: a failure should stop the test"
)]

use napkin::availability::{self, Availability, Stage};
use napkin::cost::{self, CostPerTransaction, Fee, PercentFee};
use napkin::latency::{self, Hop, LatencyBudget};
use napkin::runtime::{self, RuntimeEfficiency};
use napkin::storage::{self, StorageGrowth};
use napkin::tps::{self, PeakTps};
use napkin::{Error, Kind, Range, Sheet, Unit, Value, Working};
use sim_core::{Currency, Money, Rate, RoundingMode};

fn rate(s: &str) -> Rate {
    Rate::parse(s).unwrap()
}

fn value<'a>(w: &'a Working, label: &str) -> &'a Value {
    &w.line(label)
        .unwrap_or_else(|| unreachable!("no line {label:?}"))
        .value
}

fn stage(label: &str, a: &str, replicas: u32) -> Stage {
    Stage {
        label: label.into(),
        availability: rate(a),
        replicas,
    }
}

#[test]
fn two_serial_three_nines_give_99_8001_percent_exactly() {
    let w = availability::availability(&Availability {
        stages: vec![stage("API", "0.999", 1), stage("Ledger", "0.999", 1)],
    })
    .unwrap();
    assert_eq!(w.sheet, Sheet::Availability);
    assert_eq!(
        *value(&w, availability::SERIAL),
        Value::Decimal(rate("0.998001"))
    );
    let percent = w.line(availability::PERCENT).unwrap();
    assert_eq!(percent.value, Value::Decimal(rate("99.8001")));
    assert_eq!(percent.unit, Unit::Percent);
    assert_eq!(percent.kind, Kind::Result);
    // 0.001999 × 31,536,000 s = 63,040.464 s, rounded up.
    assert_eq!(*value(&w, availability::DOWNTIME), Value::Integer(63_041));
}

#[test]
fn redundancy_raises_a_stage() {
    // Two replicas at 99%: 1 − 0.01² = 0.9999.
    let w = availability::availability(&Availability {
        stages: vec![stage("Database", "0.99", 2)],
    })
    .unwrap();
    assert_eq!(
        *value(&w, availability::PERCENT),
        Value::Decimal(rate("99.99"))
    );
    let bad = |s: Stage| availability::availability(&Availability { stages: vec![s] });
    assert_eq!(
        bad(stage("x", "1.1", 1)),
        Err(Error::InvalidInput("availability"))
    );
    assert_eq!(
        bad(stage("x", "0.9", 0)),
        Err(Error::InvalidInput("replicas"))
    );
    assert_eq!(
        bad(stage("x", "0.9", 65)),
        Err(Error::InvalidInput("replicas"))
    );
    assert_eq!(
        availability::availability(&Availability { stages: vec![] }),
        Err(Error::InvalidInput("stages"))
    );
}

#[test]
fn peak_tps_applies_payday_and_cutoff() {
    // 8,640,000 a day is 100 TPS on average; × 2.5 × 3 × 1.2 = 900 TPS.
    let w = tps::peak_tps(&PeakTps {
        daily_transactions: 8_640_000,
        peak_hour_factor: rate("2.5"),
        payday_factor: rate("3"),
        cutoff_factor: rate("1.2"),
    })
    .unwrap();
    assert_eq!(*value(&w, tps::AVERAGE), Value::Decimal(rate("100")));
    assert_eq!(*value(&w, tps::PEAK), Value::Decimal(rate("900")));
    assert_eq!(*value(&w, tps::PROVISION), Value::Integer(900));
    // 1,000,000 a day is 11.574... TPS; × 3 = 34.72... → provision 35.
    let w = tps::peak_tps(&PeakTps {
        daily_transactions: 1_000_000,
        peak_hour_factor: rate("3"),
        payday_factor: Rate::ONE,
        cutoff_factor: Rate::ONE,
    })
    .unwrap();
    assert_eq!(*value(&w, tps::PROVISION), Value::Integer(35));
    assert_eq!(
        w.line(tps::PROVISION).unwrap().rounding,
        Some(RoundingMode::AwayFromZero)
    );
    let below_one = PeakTps {
        daily_transactions: 1,
        peak_hour_factor: rate("0.5"),
        payday_factor: Rate::ONE,
        cutoff_factor: Rate::ONE,
    };
    assert_eq!(
        tps::peak_tps(&below_one),
        Err(Error::InvalidInput("peak_hour_factor"))
    );
}

#[test]
fn storage_growth_with_overhead_and_copies() {
    // 1,000,000 records × 500 B = 500 MB a day; × 365 days = 182.5 GB; × 1.3 = 237.25 GB;
    // × 3 copies = 711.75 GB.
    let w = storage::storage_growth(&StorageGrowth {
        records_per_day: 1_000_000,
        bytes_per_record: 500,
        retention_days: 365,
        overhead: rate("0.3"),
        copies: 3,
    })
    .unwrap();
    assert_eq!(
        *value(&w, storage::RAW_PER_DAY),
        Value::Integer(500_000_000)
    );
    assert_eq!(
        *value(&w, storage::STORED_PER_DAY),
        Value::Integer(1_950_000_000)
    );
    assert_eq!(
        *value(&w, storage::RAW_RETAINED),
        Value::Integer(182_500_000_000)
    );
    assert_eq!(
        *value(&w, storage::WITH_OVERHEAD),
        Value::Integer(237_250_000_000)
    );
    assert_eq!(*value(&w, storage::STORED), Value::Integer(711_750_000_000));
    let zero_copies = StorageGrowth {
        records_per_day: 1,
        bytes_per_record: 1,
        retention_days: 1,
        overhead: Rate::ZERO,
        copies: 0,
    };
    assert_eq!(
        storage::storage_growth(&zero_copies),
        Err(Error::InvalidInput("copies"))
    );
}

#[test]
fn latency_budget_headroom_can_go_negative() {
    let hop = |label: &str, ms, calls| Hop {
        label: label.into(),
        ms,
        calls,
    };
    let w = latency::latency_budget(&LatencyBudget {
        budget_ms: 300,
        hops: vec![
            hop("Gateway", 20, 1),
            hop("Fraud check", 80, 1),
            hop("Ledger write", 40, 2),
        ],
    })
    .unwrap();
    assert_eq!(*value(&w, latency::SPENT), Value::Integer(180));
    assert_eq!(*value(&w, latency::SHARE), Value::Decimal(rate("0.6")));
    assert_eq!(*value(&w, latency::HEADROOM), Value::Integer(120));
    assert_eq!(
        *value(&w, "Ledger write (40 ms × 2 calls)"),
        Value::Integer(80)
    );
    let over = latency::latency_budget(&LatencyBudget {
        budget_ms: 100,
        hops: vec![hop("Core banking call", 150, 1)],
    })
    .unwrap();
    assert_eq!(*value(&over, latency::HEADROOM), Value::Integer(-50));
    let zero = LatencyBudget {
        budget_ms: 0,
        hops: vec![],
    };
    assert_eq!(
        latency::latency_budget(&zero),
        Err(Error::InvalidInput("budget_ms"))
    );
}

#[test]
fn cost_per_transaction_from_entered_fees() {
    let eur = Currency::from_code("EUR").unwrap();
    let m = |minor| Money::from_minor(minor, eur);
    // Fixed 10,000.00 a month over 300,000 transactions = 3.33... cents → 4 cents (rounded up).
    // Per transaction 0.05. Percentage 0.2% of 50.00 = 10 cents. Total 0.19 EUR.
    let input = CostPerTransaction {
        currency: eur,
        monthly_transactions: 300_000,
        fixed_monthly: vec![Fee {
            label: "Hosting".into(),
            amount: m(1_000_000),
        }],
        per_transaction: vec![Fee {
            label: "Scheme fee".into(),
            amount: m(5),
        }],
        percentage: vec![PercentFee {
            label: "Interchange".into(),
            rate: rate("0.002"),
        }],
        average_amount: m(5_000),
    };
    let w = cost::cost_per_transaction(&input).unwrap();
    assert_eq!(*value(&w, cost::FIXED_SHARE), Value::Money(m(4)));
    assert_eq!(*value(&w, cost::PER_TX_TOTAL), Value::Money(m(5)));
    assert_eq!(*value(&w, cost::PERCENT_TOTAL), Value::Money(m(10)));
    assert_eq!(*value(&w, cost::PER_TX), Value::Money(m(19)));
    assert_eq!(*value(&w, cost::MONTHLY), Value::Money(m(5_700_000)));

    let jpy = Currency::from_code("JPY").unwrap();
    let mut mixed = input.clone();
    mixed.per_transaction[0].amount = Money::from_minor(5, jpy);
    assert_eq!(
        cost::cost_per_transaction(&mixed),
        Err(Error::CurrencyMismatch)
    );
    let mut none = input;
    none.monthly_transactions = 0;
    assert_eq!(
        cost::cost_per_transaction(&none),
        Err(Error::InvalidInput("monthly_transactions"))
    );
}

#[test]
fn runtime_efficiency_returns_ranges() {
    let r = |lo, hi| Range::new(lo, hi, "test").unwrap();
    let w = runtime::runtime_efficiency(&RuntimeEfficiency {
        requests_per_second: r(500, 800),
        cpu_ms_per_request: r(2, 5),
        memory_mib_at_rest: r(60, 250),
        instances: r(3, 6),
        cold_start_ms: r(50, 4_000),
    })
    .unwrap();
    assert_eq!(*value(&w, runtime::CORES), Value::Range(r(1, 4)));
    assert_eq!(
        *value(&w, runtime::MEMORY_TOTAL),
        Value::Range(r(180, 1_500))
    );
    assert_eq!(
        *value(&w, runtime::COLD_START_RESULT),
        Value::Range(r(50, 4_000))
    );
    assert_eq!(w.results().count(), 3);
    assert_eq!(Range::new(5, 4, "rps"), Err(Error::InvalidRange("rps")));
}
