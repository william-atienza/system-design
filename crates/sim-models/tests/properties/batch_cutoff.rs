//! Batch cut-off (P1-100 slice D6): with one stored date, each payment of a closed day is in its
//! file and the limit counts one business day, with each clock of the services and of the job.
//! A late service clock loses a payment in the naive design. A UTC date breaks the limit.

use sim_core::Rng;
use sim_models::batch_cutoff::BatchCutoff;

use crate::common::{
    Params, assert_breaks, assert_holds, assert_refuses_bad_params, eur, fault, ms, pick, qty,
    sweep, word,
};

const ONE_BUSINESS_DATE: &str = "one-business-date";
const CLOSED_DAY_IN_FILE: &str = "closed-day-in-file";
const LIMIT_ONE_DAY: &str = "limit-one-day";

fn some(rng: &mut Rng, date_from: &str) -> Params {
    vec![
        ("date-from", word(date_from)),
        ("start-day", qty(pick(rng, 3, 27), "day-of-june")),
        ("start-at", qty(pick(rng, 0, 1_439), "minutes")),
        ("cut-off", qty(pick(rng, 1, 1_439), "minutes")),
        ("zone-offset", qty(pick(rng, 0, 26) - 12, "hours")),
        ("opening", eur(pick(rng, 1, 200_000))),
        ("amount", eur(pick(rng, 1, 60_000))),
        ("limit", eur(pick(rng, 1, 100_000))),
        ("others-before", qty(pick(rng, 0, 2), "payments")),
        ("pay-at", ms(pick(rng, 1, 60_000))),
        ("second-pay-at", ms(pick(rng, 0, 60_000))),
        ("latency", ms(pick(rng, 1, 10_000))),
        ("work", ms(pick(rng, 1, 10_000))),
    ]
}

#[test]
fn a_stored_date_keeps_the_rules_with_each_clock() {
    sweep(
        &BatchCutoff,
        |rng| some(rng, "calendar"),
        |seed, run, faults| {
            let what = format!("seed {seed} {faults:?}");
            let ids = [ONE_BUSINESS_DATE, CLOSED_DAY_IN_FILE, LIMIT_ONE_DAY];
            assert_holds(run, &ids, &what);
        },
    );
}

/// Each clock is correct: the service and the job agree.
#[test]
fn a_clock_of_each_service_has_one_date_for_each_payment() {
    sweep(
        &BatchCutoff,
        |rng| some(rng, "own-clock"),
        |seed, run, faults| {
            assert_holds(
                run,
                &[ONE_BUSINESS_DATE],
                &format!("seed {seed} {faults:?}"),
            );
        },
    );
}

/// MF-28: the payment commits after the close, and the clock is still before the cut-off.
#[test]
fn a_late_clock_always_loses_the_payment() {
    for by in [-90, -300] {
        let late = fault("late-clock", "clock-skew", "payments-2", &[("by", ms(by))]);
        let params = |rng: &mut Rng| {
            vec![
                ("date-from", word("own-clock")),
                // The cut-off is at 300 ms, and a commit is 4 ms after the payment.
                ("pay-at", ms(pick(rng, 296, 385))),
            ]
        };
        assert_breaks(&BatchCutoff, params, &[late], CLOSED_DAY_IN_FILE);
    }
}

/// MF-29: one payment before 08:00 local time and one after it.
#[test]
fn a_utc_date_always_breaks_the_limit() {
    let params = |rng: &mut Rng| {
        vec![
            ("date-from", word("utc-clock")),
            ("start-at", qty(469, "minutes")),
            ("opening", eur(100_000)),
            ("amount", eur(pick(rng, 25_001, 50_000))),
            ("others-before", qty(0, "payments")),
            ("end-of-day", word("no")),
            ("pay-at", ms(pick(rng, 1, 655))),
            ("second-pay-at", ms(pick(rng, 656, 20_000))),
        ]
    };
    assert_breaks(&BatchCutoff, params, &[], LIMIT_ONE_DAY);
}

#[test]
fn each_parameter_refuses_a_bad_value() {
    assert_refuses_bad_params(&BatchCutoff);
}
