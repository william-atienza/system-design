//! Transfer saga (P1-06): no design creates or loses money. The two sagas hold their
//! invariants. Each saga completes, compensates or waits for a person in `needs-repair`. A
//! stopped choreography has no service that knows where the money is. The naive design leaves
//! a partial transfer.

use std::collections::{BTreeMap, BTreeSet};

use sim_core::model::{AnyModel, ModelInfo, Request, Run};
use sim_core::trace::{FaultEcho, Payload, Side, Value};
use sim_core::{Error, FaultKind, Money, Rng};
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
fn journal(run: &Run) -> BTreeMap<String, (BTreeMap<String, i128>, i128)> {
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
fn assert_money_is_kept(run: &Run, what: &str) {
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

/// The last `status` of each row in `table`.
fn statuses(run: &Run, table: &str) -> BTreeMap<String, String> {
    let status = slug("status");
    let text = |v: &Value| match v {
        Value::Text(t) => t.as_str().to_owned(),
        other => panic!("{other:?}"),
    };
    let mut last = BTreeMap::new();
    for e in run.trace.events() {
        match &e.payload {
            Payload::RowInsert(p) if p.table.as_str() == table => {
                last.insert(p.key.as_str().to_owned(), text(p.row.get(&status).unwrap()));
            }
            Payload::RowUpdate(p) if p.table.as_str() == table => {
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
        let sagas = statuses(run, "sagas");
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
                // The generator loses at most six messages, and that is too few to stop a
                // saga. Only a service that stays down does it here. A longer series of lost
                // messages also does it: see `many_lost_messages_leave_a_saga_for_a_person`.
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

/// The transfer saga with one fault kind, so that a sweep gives that kind all its seeds.
struct Only([FaultKind; 1]);

impl AnyModel for Only {
    fn info(&self) -> ModelInfo<'_> {
        ModelInfo {
            supported_faults: &self.0,
            ..AnyModel::info(&TransferSaga)
        }
    }

    fn run_request(&self, request: &Request) -> Result<Run, Error> {
        AnyModel::run_request(&TransferSaga, request)
    }
}

/// Where the money of `transfer` is: `sender`, `clearing` or `receiver`.
fn place(run: &Run, transfer: &str) -> &'static str {
    let journal = journal(run);
    let at = |a: &str| {
        journal
            .get(transfer)
            .and_then(|j| j.0.get(a))
            .is_some_and(|&minor| minor > 0)
    };
    match (at("clearing"), at("wallet-b")) {
        (true, _) => "clearing",
        (_, true) => "receiver",
        _ => "sender",
    }
}

/// The checks of one choreographed run. `stops` collects, for each status of a transfer that
/// stopped, where its money is.
fn check_choreographed(
    seed: u64,
    run: &Run,
    faults: &[FaultEcho],
    stops: &mut BTreeMap<String, BTreeSet<&'static str>>,
) {
    let what = format!("seed {seed} {faults:?}");
    assert_holds(
        run,
        &[TRANSFER_WHOLE, DEBITS_EQUAL_CREDITS, CLEARING_ZERO],
        &what,
    );
    assert_money_is_kept(run, &what);
    let requests = statuses(run, "requests");
    // A repeated event posts nothing: a transfer has at most a debit, and a credit or a refund.
    let mut lines: BTreeMap<&str, u32> = BTreeMap::new();
    for e in run.trace.events() {
        match &e.payload {
            Payload::PostEntry(p) => {
                assert!(requests.contains_key(p.transfer.as_str()), "{what}");
                *lines.entry(p.transfer.as_str()).or_default() += 1;
            }
            // The alarm never names a step.
            Payload::State(p) if p.to.as_str() == "stuck" => {
                assert_eq!(p.from.as_str(), "requested", "{what}");
            }
            _ => {}
        }
    }
    assert!(
        lines.values().all(|&n| n == 2 || n == 4),
        "{lines:?} {what}"
    );
    assert!(statuses(run, "sagas").is_empty(), "{what}");
    let sender = statuses(run, "debits");
    for (transfer, status) in requests {
        let place = place(run, &transfer);
        // Money in `clearing` always has a sender that waits for the result.
        if place == "clearing" {
            let row = sender[&transfer].as_str();
            assert!(["posted", "timed-out"].contains(&row), "{transfer} {what}");
        }
        match status.as_str() {
            "completed" => assert_eq!(place, "receiver", "{transfer} {what}"),
            "compensated" => assert_eq!(place, "sender", "{transfer} {what}"),
            "requested" | "needs-repair" => {
                assert!(faults.iter().any(stays_down), "{transfer} stops: {what}");
                stops.entry(status).or_default().insert(place);
            }
            other => panic!("{transfer} is in {other}: {what}"),
        }
    }
}

/// 1,000 seeds with all fault kinds. One status goes with money in two or more places, so the
/// `requests` row of a stopped transfer does not say where the money is.
#[test]
fn a_choreographed_saga_ends_or_waits_for_a_person() {
    let mut stops = BTreeMap::new();
    sweep(
        &TransferSaga,
        params("choreographed"),
        |seed, run, faults| {
            check_choreographed(seed, run, faults, &mut stops);
        },
    );
    assert!(stops["needs-repair"].len() > 1, "{stops:?}");
}

/// 1,000 seeds with `kind` only. One test for each kind, so that they run side by side.
fn sweep_choreographed(kind: FaultKind) {
    let mut stops = BTreeMap::new();
    sweep(
        &Only([kind]),
        params("choreographed"),
        |seed, run, faults| {
            check_choreographed(seed, run, faults, &mut stops);
        },
    );
    let crash = matches!(
        kind,
        FaultKind::CrashBeforeCommit | FaultKind::CrashAfterCommit
    );
    assert_eq!(!stops.is_empty(), crash, "{kind:?} {stops:?}");
}

#[test]
fn choreographed_with_crashes_before_a_commit() {
    sweep_choreographed(FaultKind::CrashBeforeCommit);
}

#[test]
fn choreographed_with_crashes_after_a_commit() {
    sweep_choreographed(FaultKind::CrashAfterCommit);
}

#[test]
fn choreographed_with_lost_messages() {
    sweep_choreographed(FaultKind::Drop);
}

#[test]
fn choreographed_with_duplicate_messages() {
    sweep_choreographed(FaultKind::Duplicate);
}

#[test]
fn choreographed_with_late_messages() {
    sweep_choreographed(FaultKind::Delay);
}

/// The sweeps above cover each kind that the model declares.
#[test]
fn choreographed_has_a_sweep_for_each_kind() {
    assert_eq!(
        AnyModel::info(&TransferSaga).supported_faults,
        [
            FaultKind::CrashBeforeCommit,
            FaultKind::CrashAfterCommit,
            FaultKind::Drop,
            FaultKind::Duplicate,
            FaultKind::Delay,
        ]
    );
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
