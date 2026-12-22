//! Reconciliation (P1-09): the exact design classifies every line and leaves no money in
//! `rail-clearing` or `suspense` without an open break; the naive designs do not.

use std::collections::BTreeSet;

use sim_core::model::{self, Finished};
use sim_core::trace::{FaultEcho, InvariantStatus, Payload, Side, Value};
use sim_core::{Rng, Slug};
use sim_models::reconciliation::{
    BreakClass, CLEARING_ZERO, LINES_CLASSIFIED, Reconciliation, State,
};

use crate::common::{
    Params, SEEDS, assert_breaks, assert_holds, assert_refuses_bad_params, eur, fault, ms, one_of,
    pick, qty, request, rng, sweep, word,
};

const BOTH: [&str; 2] = [LINES_CLASSIFIED, CLEARING_ZERO];

fn exact(rng: &mut Rng) -> Params {
    vec![
        ("variant", word("exact")),
        ("settlement", word(one_of(rng, &["net", "gross"]))),
        ("payments", qty(pick(rng, 1, 4), "payments")),
        ("gap", ms(pick(rng, 1, 100))),
        ("fee", eur(pick(rng, 0, 300))),
        ("latency", ms(pick(rng, 1, 100))),
        ("cut-off", ms(pick(rng, 500, 1_500))),
    ]
}

fn done(seed: u64, params: &[(&str, Value)], faults: &[FaultEcho]) -> Finished<State> {
    model::run(&Reconciliation, &request(seed, params, faults))
        .unwrap_or_else(|e| panic!("seed {seed}: {e:?} {params:?} {faults:?}"))
}

/// Debits less credits of `account` for `reference`, read from the journal.
fn balance(state: &State, account: &str, reference: &str) -> i128 {
    state
        .ledger()
        .lines()
        .iter()
        .filter(|l| l.account.as_str() == account && l.transfer.as_str() == reference)
        .map(|l| match l.side {
            Side::Dr => l.amount.minor(),
            Side::Cr => -l.amount.minor(),
        })
        .sum()
}

/// A second reading of `clearing-zero` from the journal, with `suspense` on its own: a
/// reference with no open break has nothing left in either account.
fn assert_accounts_clear(f: &Finished<State>, what: &str) {
    let open: BTreeSet<&str> = f
        .state
        .breaks()
        .iter()
        .filter(|b| b.open)
        .map(|b| b.reference.as_str())
        .collect();
    for l in f.state.ledger().lines() {
        let r = l.transfer.as_str();
        if !open.contains(r) {
            for account in ["rail-clearing", "suspense"] {
                assert_eq!(balance(&f.state, account, r), 0, "{what}: {account} {r}");
            }
        }
    }
}

fn assert_keys_unique(f: &Finished<State>, what: &str) {
    let keys: BTreeSet<&str> = f.state.breaks().iter().map(|b| b.key.as_str()).collect();
    assert_eq!(
        keys.len(),
        f.state.breaks().len(),
        "{what}: a row key twice"
    );
    assert!(f.state.table().len() <= 4, "{what}");
}

#[test]
fn the_exact_design_holds_under_every_declared_fault() {
    sweep(&Reconciliation, exact, |seed, run, faults| {
        let what = format!("seed {seed} {faults:?}");
        assert_holds(run, &BOTH, &what);
        let f = done(seed, &exact(&mut rng(seed)), faults);
        assert_eq!(&f.run, run, "{what}");
        assert_accounts_clear(&f, &what);
        assert_keys_unique(&f, &what);
    });
}

#[test]
fn with_no_reconciliation_the_lines_are_never_classified() {
    assert_breaks(
        &Reconciliation,
        |rng| {
            let mut p = exact(rng);
            p[0] = ("variant", word("none"));
            p
        },
        &[],
        LINES_CLASSIFIED,
    );
}

fn amend(reference: &str, amount: i128) -> FaultEcho {
    fault(
        "amend",
        "inject-message",
        "payments-to-processor",
        &[
            ("op", word("amend")),
            ("ref", word(reference)),
            ("amount", eur(amount)),
        ],
    )
}

#[test]
fn a_tolerance_leaves_a_small_difference_in_clearing() {
    for seed in 0..SEEDS {
        // 1 to 100 minor units under the amount: inside the default tolerance.
        let short = pick(&mut rng(seed), 1, 100);
        let f = done(
            seed,
            &[("variant", word("tolerance"))],
            &[amend("in-2", 12_000 - short)],
        );
        assert!(
            crate::common::violated(&f.run).contains(CLEARING_ZERO),
            "seed {seed} {short}"
        );
    }
}

/// The last measured value of `id` is zero and the invariant holds.
fn assert_ends_at_zero(f: &Finished<State>, id: &str, what: &str) {
    let last = f
        .run
        .trace
        .events()
        .iter()
        .rev()
        .find_map(|e| match &e.payload {
            Payload::Invariant(p) if p.id.as_str() == id => Some(p),
            _ => None,
        })
        .unwrap();
    assert_eq!(last.status, InvariantStatus::Holds, "{what}");
    assert_eq!(last.measured.value(), 0, "{what}");
}

#[test]
fn clearing_is_zero_after_a_break_clears() {
    for seed in 0..SEEDS {
        let mut rng = rng(seed);
        let nth = qty(pick(&mut rng, 1, 3), "messages");
        // A late statement item (day 2), or a booking that arrives after its line.
        let (edge, by) = if seed % 2 == 0 {
            ("payments-to-processor", pick(&mut rng, 1_100, 1_600))
        } else {
            ("payments-to-ledger", pick(&mut rng, 1_100, 3_000))
        };
        let late = fault("late", "delay", edge, &[("nth", nth), ("by", ms(by))]);
        let what = format!("seed {seed} {late:?}");
        let f = done(seed, &[], &[late]);
        assert!(!f.state.breaks().is_empty(), "{what}");
        assert!(f.state.breaks().iter().all(|b| !b.open), "{what}");
        assert!(
            f.run
                .trace
                .events()
                .iter()
                .any(|e| e.annotations.marker.as_ref().map(Slug::as_str) == Some("cleared")),
            "{what}"
        );
        assert_ends_at_zero(&f, CLEARING_ZERO, &what);
        assert_accounts_clear(&f, &what);
    }
}

#[test]
fn a_late_and_amended_item_is_one_amount_mismatch() {
    for seed in 0..SEEDS {
        let mut rng = rng(seed);
        let short = pick(&mut rng, 1, 11_999);
        let late = fault(
            "late",
            "delay",
            "payments-to-processor",
            &[
                ("nth", qty(2, "messages")),
                ("by", ms(pick(&mut rng, 1_100, 1_600))),
            ],
        );
        let f = done(seed, &[], &[late, amend("in-2", 12_000 - short)]);
        let what = format!("seed {seed} {short}");
        let breaks: Vec<_> = f
            .state
            .breaks()
            .iter()
            .map(|b| (b.reference.as_str(), b.class, b.discrepancy.minor(), b.open))
            .collect();
        assert_eq!(
            breaks,
            [("in-2", BreakClass::AmountMismatch, short, true)],
            "{what}"
        );
        assert_holds(&f.run, &BOTH, &what);
        assert_accounts_clear(&f, &what);
    }
}

/// An injected reference spells the key of the second break of `in-1`, before or after it.
#[test]
fn an_injected_reference_that_takes_a_row_key_does_not_end_the_run() {
    for seed in 0..SEEDS {
        let mut rng = rng(seed);
        let taker = fault(
            "taker",
            "inject-message",
            "payments-to-processor",
            &[
                ("op", word("collect")),
                ("ref", word("in-1-2")),
                ("amount", eur(pick(&mut rng, 1, 20_000))),
                ("at", ms(pick(&mut rng, 0, 1_500))),
            ],
        );
        // Two breaks of `in-1`: a wrong amount and a second charge.
        let faults = [
            taker,
            amend("in-1", 11_000),
            fault("again", "duplicate", "payments-to-processor", &[]),
        ];
        let f = done(seed, &[], &faults);
        let what = format!("seed {seed}");
        assert_eq!(f.state.breaks().len(), 3, "{what}");
        assert_keys_unique(&f, &what);
        assert_eq!(f.state.table().len(), 3, "{what}");
        assert_holds(&f.run, &BOTH, &what);
    }
}

#[test]
fn out_of_range_parameters_are_refused() {
    assert_refuses_bad_params(&Reconciliation);
}
