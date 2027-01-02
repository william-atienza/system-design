//! Backpressure and load shedding (P1-101 slice E3): under every declared fault, a refused
//! request has no posting. With a limit, the line does not grow past it. With no limit, a slow
//! ledger makes an answer late.

use sim_core::Rng;
use sim_models::backpressure::{ANSWER_IN_TIME, Backpressure, LINE_BOUNDED, REFUSED_MOVES_NOTHING};

use crate::common::{
    Params, assert_breaks, assert_holds, assert_refuses_bad_params, eur, fault, ms, one_of, pick,
    qty, sweep, word,
};

/// A design with a limit, with random loads, limits and times.
fn with_limit(rng: &mut Rng) -> Params {
    let payments = pick(rng, 0, 9);
    let reads = pick(rng, 0, 1);
    vec![
        (
            "design",
            word(one_of(
                rng,
                &["shed", "shed-payments-first", "backpressure"],
            )),
        ),
        ("payments", qty(payments, "payments")),
        ("reads", qty(reads, "reads")),
        ("jobs", qty(pick(rng, 0, 9), "postings")),
        ("ours", qty(pick(rng, 1, 9), "payments")),
        ("line-limit", qty(pick(rng, 1, 8), "requests")),
        ("opening", eur(pick(rng, 0, 100_000))),
        ("amount", eur(pick(rng, 1, 20_000))),
        ("gap", ms(pick(rng, 1, 100))),
        ("answer-limit", ms(pick(rng, 1, 600))),
        ("latency", ms(pick(rng, 1, 60))),
    ]
}

#[test]
fn the_line_and_the_money_rules_hold_under_every_declared_fault() {
    sweep(&Backpressure, with_limit, |seed, run, faults| {
        let what = format!("seed {seed} {faults:?}");
        assert_holds(run, &[REFUSED_MOVES_NOTHING, LINE_BOUNDED], &what);
    });
}

#[test]
fn with_no_limit_a_slow_ledger_makes_answers_late() {
    let slow = fault(
        "ledger-slow",
        "dependency-slow",
        "ledger",
        &[("at", ms(0)), ("for", ms(2_000)), ("by", ms(60))],
    );
    let params = |rng: &mut Rng| {
        vec![
            ("design", word("no-limit")),
            ("payments", qty(pick(rng, 4, 9), "payments")),
            ("gap", ms(pick(rng, 1, 12))),
        ]
    };
    assert_breaks(&Backpressure, params, &[slow], ANSWER_IN_TIME);
}

#[test]
fn bad_parameters_are_refused() {
    assert_refuses_bad_params(&Backpressure);
}
