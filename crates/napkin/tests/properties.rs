//! Property sweeps for the napkin formulas (P1-80): monotonicity, unit consistency and
//! overflow. Each property runs 1,000 deterministic cases on `sim_core::Rng`; a failure names
//! the property and the case seed that replays it.
#![forbid(unsafe_code)]
#![allow(
    clippy::panic,
    reason = "test code: the sweep reports a failing case by panicking"
)]
#![allow(
    clippy::arithmetic_side_effects,
    reason = "test code: bounded generator arithmetic; an overflow is caught and reported"
)]

use std::panic::{AssertUnwindSafe, catch_unwind};

use napkin::availability::{self, Availability, Stage};
use napkin::cost::{self, CostPerTransaction, Fee, PercentFee};
use napkin::latency::{self, Hop, LatencyBudget};
use napkin::runtime::{self, RuntimeEfficiency};
use napkin::storage::{self, StorageGrowth};
use napkin::tps::{self, PeakTps};
use napkin::{Error, Kind, Range, Unit, Value, Working};
use sim_core::money::iso4217::TABLE;
use sim_core::{Currency, Money, Rate, Rng};

const CASES: u64 = 1_000;

struct Gen(Rng);

impl Gen {
    fn below(&mut self, n: u64) -> u64 {
        self.0.below(n).unwrap_or(0)
    }
    fn chance(&mut self, n: u64, d: u64) -> bool {
        self.0.chance(n, d).unwrap_or(false)
    }
    /// A count: small, mid-sized or a boundary, so overflow paths are reached too.
    fn count(&mut self) -> u64 {
        match self.below(5) {
            0 => self.below(10),
            1 => self.below(1_000_000),
            2 => self.below(1 << 40),
            3 => match self.below(4) {
                0 => 1,
                1 => u64::MAX,
                2 => u64::MAX / 2,
                _ => 1 << 53,
            },
            _ => self.0.next_u64() >> self.below(64),
        }
    }
    fn small(&mut self, n: u64) -> u64 {
        self.below(n)
    }
    /// A rate of at least 1 with up to 18 decimals.
    fn factor(&mut self) -> Rate {
        let whole = i128::from(self.below(20));
        let frac = i128::from(self.0.next_u64() % 1_000_000_000_000_000_000);
        Rate::from_units(1_000_000_000_000_000_000 * (1 + whole) + frac)
    }
    /// A fraction from 0 to 1, often a run of nines.
    fn fraction(&mut self) -> Rate {
        if self.chance(1, 2) {
            let nines = self.below(7);
            let mut text = String::from("0.");
            for _ in 0..=nines {
                text.push('9');
            }
            Rate::parse(&text).unwrap_or(Rate::ONE)
        } else {
            Rate::from_units(i128::from(self.0.next_u64() % 1_000_000_000_000_000_001))
        }
    }
    fn currency(&mut self) -> Currency {
        let index = usize::try_from(self.below(TABLE.len() as u64)).unwrap_or(0);
        let code = TABLE.get(index).map_or("EUR", |e| e.0);
        Currency::from_code(code).unwrap_or_else(|e| panic!("{code}: {e:?}"))
    }
    fn range(&mut self, max: u64) -> Range {
        let (a, b) = (self.below(max), self.below(max));
        Range::new(i128::from(a.min(b)), i128::from(a.max(b)), "gen")
            .unwrap_or_else(|e| panic!("{e:?}"))
    }
}

fn seed(property: &str, case: u64) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for b in property.bytes() {
        h = (h ^ u64::from(b)).wrapping_mul(0x0000_0100_0000_01b3);
    }
    h ^ case.wrapping_mul(0x9e37_79b9_7f4a_7c15)
}

fn sweep(property: &str, mut check: impl FnMut(&mut Gen) -> Result<(), String>) {
    for case in 0..CASES {
        let s = seed(property, case);
        let mut g = Gen(Rng::from_seed(s));
        let outcome = catch_unwind(AssertUnwindSafe(|| check(&mut g)));
        let message = match outcome {
            Ok(Ok(())) => continue,
            Ok(Err(m)) => m,
            Err(_) => "panicked".to_owned(),
        };
        panic!("property `{property}` failed at case {case} (seed {s:#018x}): {message}");
    }
}

fn ensure(ok: bool, message: impl FnOnce() -> String) -> Result<(), String> {
    if ok { Ok(()) } else { Err(message()) }
}

/// Only overflow may stop a well-formed input.
fn ok_or_overflow(result: Result<Working, Error>, ctx: &str) -> Result<Option<Working>, String> {
    match result {
        Ok(w) => Ok(Some(w)),
        Err(Error::Overflow) => Ok(None),
        Err(e) => Err(format!("{ctx}: unexpected {e:?}")),
    }
}

fn int(w: &Working, label: &str) -> Result<i128, String> {
    match w.line(label).map(|l| &l.value) {
        Some(Value::Integer(n)) => Ok(*n),
        other => Err(format!("{label}: expected an integer, got {other:?}")),
    }
}

fn dec(w: &Working, label: &str) -> Result<Rate, String> {
    match w.line(label).map(|l| &l.value) {
        Some(Value::Decimal(r)) => Ok(*r),
        other => Err(format!("{label}: expected a decimal, got {other:?}")),
    }
}

fn money(w: &Working, label: &str) -> Result<Money, String> {
    match w.line(label).map(|l| &l.value) {
        Some(Value::Money(m)) => Ok(*m),
        other => Err(format!("{label}: expected money, got {other:?}")),
    }
}

/// Unit consistency: every value has the shape its unit implies, money lines are all in
/// `currency`, there is at least one result, and results come after every other line.
fn consistent(w: &Working, currency: Option<Currency>) -> Result<(), String> {
    for line in &w.lines {
        let shape_ok = match (&line.value, line.unit) {
            (Value::Money(m), Unit::MoneyPerMonth | Unit::MoneyPerTransaction) => {
                currency.is_none_or(|c| m.currency() == c)
            }
            (Value::Decimal(_), Unit::Factor | Unit::Ratio | Unit::Percent | Unit::TxPerSecond)
            | (Value::Range(_), _) => true,
            (Value::Decimal(_) | Value::Money(_), _) => false,
            (Value::Integer(_), u) => !matches!(
                u,
                Unit::Factor
                    | Unit::Ratio
                    | Unit::Percent
                    | Unit::MoneyPerMonth
                    | Unit::MoneyPerTransaction
            ),
        };
        ensure(shape_ok, || {
            format!("{:?}: {:?} in {:?}", line.label, line.value, line.unit)
        })?;
        if let Value::Range(r) = line.value {
            ensure(r.low() <= r.high(), || {
                format!("{:?}: range {r:?}", line.label)
            })?;
        }
    }
    let first_result = w.lines.iter().position(|l| l.kind == Kind::Result);
    let last_other = w.lines.iter().rposition(|l| l.kind != Kind::Result);
    ensure(first_result.is_some() && first_result > last_other, || {
        format!("{:?}: results are not last", w.sheet)
    })
}

#[test]
fn peak_tps_is_monotone_and_consistent() {
    let mut exercised = 0u64;
    sweep("peak_tps", |g| {
        let base = PeakTps {
            daily_transactions: g.count(),
            peak_hour_factor: g.factor(),
            payday_factor: g.factor(),
            cutoff_factor: g.factor(),
        };
        let mut more = base;
        match g.below(4) {
            0 => more.daily_transactions = base.daily_transactions.saturating_add(g.count()),
            1 => {
                more.peak_hour_factor =
                    Rate::from_units(base.peak_hour_factor.units() + i128::from(g.small(1 << 60)));
            }
            2 => {
                more.payday_factor =
                    Rate::from_units(base.payday_factor.units() + i128::from(g.small(1 << 60)));
            }
            _ => {
                more.cutoff_factor =
                    Rate::from_units(base.cutoff_factor.units() + i128::from(g.small(1 << 60)));
            }
        }
        let ctx = format!("{base:?} → {more:?}");
        let (Some(a), Some(b)) = (
            ok_or_overflow(tps::peak_tps(&base), &ctx)?,
            ok_or_overflow(tps::peak_tps(&more), &ctx)?,
        ) else {
            return Ok(());
        };
        exercised += 1;
        consistent(&a, None)?;
        ensure(int(&a, tps::PROVISION)? <= int(&b, tps::PROVISION)?, || {
            format!("{ctx}: provision fell")
        })?;
        ensure(dec(&a, tps::PEAK)? <= dec(&b, tps::PEAK)?, || {
            format!("{ctx}: peak fell")
        })?;
        let peak = dec(&a, tps::PEAK)?.units();
        let provision = int(&a, tps::PROVISION)?;
        ensure(provision * 1_000_000_000_000_000_000 >= peak, || {
            format!("{ctx}: provision below peak")
        })
    });
    assert!(
        exercised >= CASES / 2,
        "peak_tps: only {exercised} of {CASES} cases ran without overflow"
    );
}

#[test]
fn storage_growth_is_monotone_and_consistent() {
    let mut exercised = 0u64;
    sweep("storage_growth", |g| {
        let base = StorageGrowth {
            records_per_day: g.count(),
            bytes_per_record: g.count(),
            retention_days: u32::try_from(g.small(4_000)).unwrap_or(0),
            overhead: Rate::from_units(i128::from(g.small(1 << 61))),
            copies: u32::try_from(g.small(5) + 1).unwrap_or(1),
        };
        let mut more = base;
        match g.below(5) {
            0 => more.records_per_day = base.records_per_day.saturating_add(g.count()),
            1 => more.bytes_per_record = base.bytes_per_record.saturating_add(g.count()),
            2 => more.retention_days = base.retention_days.saturating_add(1),
            3 => more.overhead = Rate::from_units(base.overhead.units() + 1),
            _ => more.copies = base.copies + 1,
        }
        let ctx = format!("{base:?} → {more:?}");
        let (Some(a), Some(b)) = (
            ok_or_overflow(storage::storage_growth(&base), &ctx)?,
            ok_or_overflow(storage::storage_growth(&more), &ctx)?,
        ) else {
            return Ok(());
        };
        exercised += 1;
        consistent(&a, None)?;
        ensure(
            int(&a, storage::STORED)? <= int(&b, storage::STORED)?,
            || format!("{ctx}: stored fell"),
        )?;
        let copies = i128::from(base.copies);
        ensure(
            int(&a, storage::STORED)? == int(&a, storage::WITH_OVERHEAD)? * copies,
            || format!("{ctx}: stored is not with-overhead × copies"),
        )?;
        ensure(
            int(&a, storage::WITH_OVERHEAD)? >= int(&a, storage::RAW_RETAINED)?,
            || format!("{ctx}: overhead shrank the data"),
        )
    });
    assert!(
        exercised >= CASES / 2,
        "storage_growth: only {exercised} of {CASES} cases ran without overflow"
    );
}

#[test]
fn latency_headroom_falls_as_hops_grow() {
    let mut exercised = 0u64;
    sweep("latency_budget", |g| {
        let hops: Vec<Hop> = (0..g.below(8))
            .map(|i| Hop {
                label: format!("hop {i}"),
                ms: g.count(),
                calls: u32::try_from(g.small(4)).unwrap_or(0),
            })
            .collect();
        let base = LatencyBudget {
            budget_ms: g.count().max(1),
            hops,
        };
        let mut more = base.clone();
        if let Some(hop) = more.hops.first_mut() {
            if g.chance(1, 2) {
                hop.ms = hop.ms.saturating_add(g.count());
            } else {
                hop.calls = hop.calls.saturating_add(1);
            }
        } else {
            more.hops.push(Hop {
                label: "added".into(),
                ms: g.count(),
                calls: 1,
            });
        }
        let ctx = format!("{base:?} → {more:?}");
        let (Some(a), Some(b)) = (
            ok_or_overflow(latency::latency_budget(&base), &ctx)?,
            ok_or_overflow(latency::latency_budget(&more), &ctx)?,
        ) else {
            return Ok(());
        };
        exercised += 1;
        consistent(&a, None)?;
        ensure(
            int(&a, latency::HEADROOM)? >= int(&b, latency::HEADROOM)?,
            || format!("{ctx}: headroom rose"),
        )?;
        ensure(dec(&a, latency::SHARE)? <= dec(&b, latency::SHARE)?, || {
            format!("{ctx}: share fell")
        })?;
        ensure(
            int(&a, latency::HEADROOM)? + int(&a, latency::SPENT)? == i128::from(base.budget_ms),
            || format!("{ctx}: headroom + spent is not the budget"),
        )
    });
    assert!(
        exercised >= CASES / 2,
        "latency_budget: only {exercised} of {CASES} cases ran without overflow"
    );
}

#[test]
fn availability_rises_with_replicas_and_falls_with_stages() {
    sweep("availability", |g| {
        let stages: Vec<Stage> = (0..=g.below(5))
            .map(|i| Stage {
                label: format!("stage {i}"),
                availability: g.fraction(),
                replicas: u32::try_from(g.small(4) + 1).unwrap_or(1),
            })
            .collect();
        let base = Availability { stages };
        let ctx = format!("{base:?}");
        let a = availability::availability(&base).map_err(|e| format!("{ctx}: {e:?}"))?;
        consistent(&a, None)?;
        let path = dec(&a, availability::SERIAL)?;
        ensure(path >= Rate::ZERO && path <= Rate::ONE, || {
            format!("{ctx}: path {path:?}")
        })?;
        // The path is never more available than its weakest single replica's stage.
        for line in a
            .lines
            .iter()
            .filter(|l| l.kind == Kind::Step && l.label != availability::SERIAL)
        {
            let Value::Decimal(stage) = line.value else {
                return Err(format!("{ctx}: stage line {line:?}"));
            };
            ensure(path <= stage, || {
                format!("{ctx}: path above {:?}", line.label)
            })?;
        }
        let mut redundant = base.clone();
        if let Some(s) = redundant.stages.first_mut() {
            s.replicas += 1;
        }
        let b = availability::availability(&redundant).map_err(|e| format!("{ctx}: {e:?}"))?;
        ensure(path <= dec(&b, availability::SERIAL)?, || {
            format!("{ctx}: a replica lowered it")
        })?;
        let mut longer = base.clone();
        longer.stages.push(Stage {
            label: "extra".into(),
            availability: g.fraction(),
            replicas: 1,
        });
        let c = availability::availability(&longer).map_err(|e| format!("{ctx}: {e:?}"))?;
        ensure(dec(&c, availability::SERIAL)? <= path, || {
            format!("{ctx}: a stage raised it")
        })?;
        ensure(
            int(&c, availability::DOWNTIME)? >= int(&a, availability::DOWNTIME)?,
            || format!("{ctx}: a stage cut downtime"),
        )
    });
}

#[test]
fn cost_rises_with_fees_and_stays_in_one_currency() {
    let mut exercised = 0u64;
    sweep("cost_per_transaction", |g| {
        let currency = g.currency();
        let m = |n: u64| Money::from_minor(i128::from(n), currency);
        let fees = |g: &mut Gen, n| -> Vec<Fee> {
            (0..g.below(n))
                .map(|i| Fee {
                    label: format!("fee {i}"),
                    amount: m(g.count()),
                })
                .collect()
        };
        let base = CostPerTransaction {
            currency,
            monthly_transactions: g.count().max(1),
            fixed_monthly: fees(g, 4),
            per_transaction: fees(g, 4),
            percentage: (0..g.below(3))
                .map(|i| PercentFee {
                    label: format!("pct {i}"),
                    rate: Rate::from_units(i128::from(g.small(1 << 58))),
                })
                .collect(),
            average_amount: m(g.count()),
        };
        let mut more = base.clone();
        let extra = m(g.count());
        match g.below(3) {
            0 => more.fixed_monthly.push(Fee {
                label: "more".into(),
                amount: extra,
            }),
            1 => more.per_transaction.push(Fee {
                label: "more".into(),
                amount: extra,
            }),
            _ => {
                more.average_amount = base
                    .average_amount
                    .checked_add(extra)
                    .unwrap_or(base.average_amount);
            }
        }
        let ctx = format!("{base:?} → {more:?}");
        let (Some(a), Some(b)) = (
            ok_or_overflow(cost::cost_per_transaction(&base), &ctx)?,
            ok_or_overflow(cost::cost_per_transaction(&more), &ctx)?,
        ) else {
            return Ok(());
        };
        exercised += 1;
        consistent(&a, Some(currency))?;
        let (pa, pb) = (money(&a, cost::PER_TX)?, money(&b, cost::PER_TX)?);
        ensure(pa.minor() <= pb.minor(), || format!("{ctx}: cost fell"))?;
        let monthly = money(&a, cost::MONTHLY)?;
        ensure(
            pa.checked_mul_int(i128::from(base.monthly_transactions)) == Ok(monthly),
            || format!("{ctx}: monthly is not per-transaction × volume"),
        )?;
        // More volume never raises the fixed share.
        let mut busier = base.clone();
        busier.monthly_transactions = base.monthly_transactions.saturating_add(g.count());
        if let Some(c) = ok_or_overflow(cost::cost_per_transaction(&busier), &ctx)? {
            ensure(
                money(&c, cost::FIXED_SHARE)?.minor() <= money(&a, cost::FIXED_SHARE)?.minor(),
                || format!("{ctx}: more volume raised the fixed share"),
            )?;
        }
        Ok(())
    });
    assert!(
        exercised >= CASES / 2,
        "cost_per_transaction: only {exercised} of {CASES} cases ran without overflow"
    );
}

#[test]
fn runtime_ranges_widen_with_their_inputs() {
    sweep("runtime_efficiency", |g| {
        let base = RuntimeEfficiency {
            requests_per_second: g.range(100_000),
            cpu_ms_per_request: g.range(1_000),
            memory_mib_at_rest: g.range(10_000),
            instances: g.range(500),
            cold_start_ms: g.range(60_000),
        };
        let wider = RuntimeEfficiency {
            requests_per_second: Range::new(0, base.requests_per_second.high() + 1, "rps")
                .map_err(|e| format!("{e:?}"))?,
            ..base
        };
        let ctx = format!("{base:?}");
        let a = runtime::runtime_efficiency(&base).map_err(|e| format!("{ctx}: {e:?}"))?;
        let b = runtime::runtime_efficiency(&wider).map_err(|e| format!("{ctx}: {e:?}"))?;
        consistent(&a, None)?;
        let cores = |w: &Working| match w.line(runtime::CORES).map(|l| l.value.clone()) {
            Some(Value::Range(r)) => Ok(r),
            other => Err(format!("{ctx}: cores {other:?}")),
        };
        let (ra, rb) = (cores(&a)?, cores(&b)?);
        ensure(rb.low() <= ra.low() && ra.high() <= rb.high(), || {
            format!("{ctx}: cores {ra:?} not inside {rb:?}")
        })
    });
}

#[test]
fn overflow_is_a_typed_error_never_a_panic() {
    let huge = StorageGrowth {
        records_per_day: u64::MAX,
        bytes_per_record: u64::MAX,
        retention_days: u32::MAX,
        overhead: Rate::ONE,
        copies: u32::MAX,
    };
    assert_eq!(storage::storage_growth(&huge), Err(Error::Overflow));
    let factor = Rate::from_units(i128::MAX);
    let tps_input = PeakTps {
        daily_transactions: u64::MAX,
        peak_hour_factor: factor,
        payday_factor: factor,
        cutoff_factor: factor,
    };
    assert_eq!(tps::peak_tps(&tps_input), Err(Error::Overflow));
    let eur = Currency::from_code("EUR").unwrap_or_else(|e| panic!("{e:?}"));
    let big = Money::from_minor(i128::MAX, eur);
    let cost_input = CostPerTransaction {
        currency: eur,
        monthly_transactions: u64::MAX,
        fixed_monthly: vec![],
        per_transaction: vec![
            Fee {
                label: "a".into(),
                amount: big,
            },
            Fee {
                label: "b".into(),
                amount: big,
            },
        ],
        percentage: vec![],
        average_amount: big,
    };
    assert_eq!(
        cost::cost_per_transaction(&cost_input),
        Err(Error::Overflow)
    );
}
