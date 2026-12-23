//! Transfer saga (P1-06, slice 1): no design creates or loses money; the orchestrated saga
//! holds its invariants, and each saga ends completed, compensated or in `needs-repair`; the
//! naive design leaves a partial transfer.

use std::collections::{BTreeMap, BTreeSet};

use sim_core::trace::{FaultEcho, Payload, Side, Value};
use sim_core::{Money, Rng};
use sim_models::saga::TransferSaga;

use crate::common::{
    Params, assert_breaks, assert_holds, assert_refuses_bad_params, eur, fault, ms, one_of, pick,
    qty, slug, sweep, word,
};

const TRANSFER_WHOLE: &str = "transfer-whole";
const DEBITS_EQUAL_CREDITS: &str = "debits-equal-credits";
const CLEARING_ZERO: &str = "clearing-returns-to-zero";

fn params(variant: &'static str) -> impl Fn(&mut Rng) -> Params {
    move |rng| {
        vec![
            ("variant", word(variant)),
            ("receiver-account", word(one_of(rng, &["open", "closed"]))),
            ("transfers", qty(pick(rng, 1, 4), "transfers")),
            ("gap", ms(pick(rng, 1, 600))),
            ("amount", eur(pick(rng, 1, 100_000))),
            ("latency", ms(pick(rng, 1, 100))),
            ("retry-after", ms(pick(rng, 20, 500))),
            // Below two times the latency, compensation races each forward step.
            ("step-deadline", ms(pick(rng, 20, 1_500))),
        ]
    }
}

/// The journal of a run, from its trace: for each transfer, what each account got (credits
/// minus debits) and the amount of one step. Each entry must balance.
fn journal(run: &sim_core::model::Run) -> BTreeMap<String, (BTreeMap<String, i128>, i128)> {
    let mut transfers: BTreeMap<String, (BTreeMap<String, i128>, i128)> = BTreeMap::new();
    let mut entries: BTreeMap<String, i128> = BTreeMap::new();
    for e in run.trace.events() {
        if let Payload::PostEntry(p) = &e.payload {
            let minor = Money::from_wire(p.amount).unwrap().minor();
            let signed = if p.side == Side::Cr { minor } else { -minor };
            *entries.entry(p.entry.as_str().to_owned()).or_default() += signed;
            let t = transfers.entry(p.transfer.as_str().to_owned()).or_default();
            *t.0.entry(p.account.as_str().to_owned()).or_default() += signed;
            t.1 = minor;
        }
    }
    assert!(entries.values().all(|&sum| sum == 0), "{entries:?}");
    transfers
}

/// No transfer creates or loses money, and none moves it two times. The money is with the
/// sender, in `clearing` or with the receiver, and always the full amount.
fn assert_money_is_kept(run: &sim_core::model::Run, what: &str) {
    for (transfer, (accounts, amount)) in journal(run) {
        let of = |a: &str| accounts.get(a).copied().unwrap_or(0);
        let at = [of("wallet-a"), of("clearing"), of("wallet-b")];
        assert_eq!(at.iter().sum::<i128>(), 0, "{transfer} {what}");
        assert!(
            [[0, 0, 0], [-amount, amount, 0], [-amount, 0, amount]].contains(&at),
            "{transfer} {at:?} {what}"
        );
    }
}

/// The last `status` of each saga.
fn sagas(run: &sim_core::model::Run) -> BTreeMap<String, String> {
    let status = slug("status");
    let text = |v: &Value| match v {
        Value::Text(t) => t.as_str().to_owned(),
        other => panic!("{other:?}"),
    };
    let mut last = BTreeMap::new();
    for e in run.trace.events() {
        match &e.payload {
            Payload::RowInsert(p) if p.table.as_str() == "sagas" => {
                last.insert(p.key.as_str().to_owned(), text(p.row.get(&status).unwrap()));
            }
            Payload::RowUpdate(p) if p.table.as_str() == "sagas" => {
                last.insert(p.key.as_str().to_owned(), text(&p.changes[0].to));
            }
            _ => {}
        }
    }
    last
}

#[test]
fn every_saga_ends_and_no_money_is_created_or_lost() {
    let mut ends: BTreeSet<String> = BTreeSet::new();
    let model = TransferSaga;
    sweep(&model, params("orchestrated"), |seed, run, faults| {
        let what = format!("seed {seed} {faults:?}");
        assert_holds(
            run,
            &[TRANSFER_WHOLE, DEBITS_EQUAL_CREDITS, CLEARING_ZERO],
            &what,
        );
        assert_money_is_kept(run, &what);
        let journal = journal(run);
        let sagas = sagas(run);
        // No service moves money with no saga.
        assert!(journal.keys().all(|t| sagas.contains_key(t)), "{what}");
        for (transfer, end) in sagas {
            let at = |a: &str| {
                journal
                    .get(&transfer)
                    .and_then(|j| j.0.get(a))
                    .copied()
                    .unwrap_or(0)
            };
            match end.as_str() {
                "completed" => assert!(at("wallet-b") > 0, "{transfer} {what}"),
                "compensated" => {
                    assert_eq!(
                        (at("wallet-a"), at("wallet-b")),
                        (0, 0),
                        "{transfer} {what}"
                    );
                }
                // Only a service that never returns needs a person.
                "needs-repair" => assert!(
                    faults.iter().any(stays_down),
                    "{transfer} needs repair: {what}"
                ),
                other => panic!("{transfer} stops in {other}: {what}"),
            }
            ends.insert(end);
        }
    });
    assert_eq!(ends.len(), 3, "{ends:?}");
}

fn stays_down(f: &FaultEcho) -> bool {
    f.kind.as_str().starts_with("crash")
        && f.params
            .as_ref()
            .is_none_or(|p| p.get(&slug("restart-after")).is_none())
}

/// The naive design loses track of money, but it does not create or destroy it: the missing
/// amount is in `clearing`.
#[test]
fn the_naive_design_leaves_the_missing_money_in_clearing() {
    sweep(&TransferSaga, params("no-saga"), |seed, run, faults| {
        let what = format!("seed {seed} {faults:?}");
        assert_holds(run, &[DEBITS_EQUAL_CREDITS], &what);
        assert_money_is_kept(run, &what);
    });
}

#[test]
fn the_naive_design_leaves_a_partial_transfer() {
    let crash = [("nth", qty(2, "commits"))];
    for (faults, account) in [
        (
            vec![fault("f", "crash-after-commit", "transfers", &crash)],
            "open",
        ),
        (
            vec![fault("f", "drop", "transfers-to-receiver", &[])],
            "open",
        ),
        (vec![], "closed"),
    ] {
        for id in [TRANSFER_WHOLE, CLEARING_ZERO] {
            assert_breaks(
                &TransferSaga,
                |rng| {
                    vec![
                        ("variant", word("no-saga")),
                        ("receiver-account", word(account)),
                        ("amount", eur(pick(rng, 1, 100_000))),
                        ("latency", ms(pick(rng, 1, 100))),
                    ]
                },
                &faults,
                id,
            );
        }
    }
}

#[test]
fn out_of_range_parameters_are_refused() {
    assert_refuses_bad_params(&TransferSaga);
}
