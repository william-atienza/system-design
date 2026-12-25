//! Holds (P1-39 slice B5): with a hold, a match by reference and an expiry time, two channels do
//! not spend the same money, and each hold closes, under every declared fault. With no hold, or
//! with a match by amount, this is not so.

use sim_core::Rng;
use sim_core::trace::{Amount, InvariantStatus, Payload};
use sim_models::holds::AccountHolds;

use crate::common::{
    Params, assert_breaks, assert_holds, assert_refuses_bad_params, eur, fault, ms, one_of, pick,
    qty, sweep, word,
};

const AVAILABLE: &str = "available-not-negative";
const HOLDS: &str = "holds-closed";
const LEDGER: &str = "ledger-matches-postings";

fn amounts(rng: &mut Rng) -> Params {
    let authorised = pick(rng, 100, 50_000);
    vec![
        ("opening", eur(pick(rng, 0, 100_000))),
        ("authorised", eur(authorised)),
        // The model has a capture that is not above its authorisation.
        ("captured", eur(authorised - pick(rng, 0, 99))),
        ("transfer", eur(pick(rng, 0, 100_000))),
        ("transfer-after", ms(pick(rng, 1, 2_000))),
        ("capture-after", ms(pick(rng, 1, 800))),
        ("latency", ms(pick(rng, 1, 100))),
        ("ending", word(one_of(rng, &["capture", "reversal"]))),
    ]
}

/// `true` if the last event of the invariant `id` says that it holds.
fn holds_at_the_end(run: &sim_core::model::Run, id: &str) -> bool {
    run.trace
        .events()
        .iter()
        .filter_map(|e| match &e.payload {
            Payload::Invariant(p) if p.id.as_str() == id => Some(p.status),
            _ => None,
        })
        .next_back()
        == Some(InvariantStatus::Holds)
}

/// The faults of the generator delay a message by 6,000 ms at most (two faults). A hold of
/// 60,000 ms is open longer than that, so no capture comes after the expiry.
#[test]
fn a_hold_keeps_available_above_zero_under_every_declared_fault() {
    let params = |rng: &mut Rng| {
        let mut p = amounts(rng);
        p.push(("hold-for", ms(60_000)));
        p
    };
    sweep(&AccountHolds, params, |seed, run, faults| {
        let what = format!("seed {seed} {faults:?}");
        assert_holds(run, &[AVAILABLE, LEDGER], &what);
        assert!(holds_at_the_end(run, HOLDS), "{what}");
    });
}

/// With each expiry time, also a short one, the ledger is right and no hold stays open.
#[test]
fn each_hold_closes_and_the_ledger_is_right_with_each_expiry_time() {
    let params = |rng: &mut Rng| {
        let mut p = amounts(rng);
        p.push(("hold-for", ms(pick(rng, 1, 4_000))));
        p
    };
    sweep(&AccountHolds, params, |seed, run, faults| {
        let what = format!("seed {seed} {faults:?}");
        assert_holds(run, &[LEDGER], &what);
        assert!(holds_at_the_end(run, HOLDS), "{what}");
        let held = run
            .trace
            .events()
            .iter()
            .rev()
            .find_map(|e| match &e.payload {
                Payload::Invariant(p) if p.id.as_str() == HOLDS => Some(p.measured.clone()),
                _ => None,
            });
        assert!(
            matches!(held, Some(Amount::Money(m)) if m.minor == 0),
            "{what}: money is still held"
        );
    });
}

/// MF-12: the transfer comes between the authorisation and its capture.
#[test]
fn with_no_hold_two_channels_spend_the_same_money() {
    let late = fault(
        "late-capture",
        "delay",
        "processor-to-ledger",
        &[("by", ms(2_000))],
    );
    assert_breaks(
        &AccountHolds,
        |rng| {
            let opening = pick(rng, 12_000, 50_000);
            // The transfer leaves less than the capture of 118.40 EUR.
            let transfer = opening - pick(rng, 0, 11_839);
            vec![
                ("design", word("no-hold")),
                ("opening", eur(opening)),
                ("transfer", eur(transfer)),
                ("latency", ms(pick(rng, 1, 60))),
            ]
        },
        &[late],
        AVAILABLE,
    );
}

/// MF-24: a different amount, or an end that is lost.
#[test]
fn a_match_by_amount_leaves_a_hold() {
    assert_breaks(
        &AccountHolds,
        |rng| {
            vec![
                ("design", word("hold-amount")),
                ("captured", eur(12_000 - pick(rng, 1, 11_999))),
                ("latency", ms(pick(rng, 1, 100))),
            ]
        },
        &[],
        HOLDS,
    );
    let lost = fault(
        "lost-end",
        "drop",
        "merchant-to-processor",
        &[("nth", qty(2, "messages"))],
    );
    assert_breaks(
        &AccountHolds,
        |rng| {
            vec![
                ("design", word("hold-amount")),
                ("ending", word(one_of(rng, &["capture", "reversal"]))),
                ("hold-for", ms(pick(rng, 1, 4_000))),
            ]
        },
        &[lost],
        HOLDS,
    );
}

#[test]
fn out_of_range_parameters_are_refused() {
    assert_refuses_bad_params(&AccountHolds);
}
