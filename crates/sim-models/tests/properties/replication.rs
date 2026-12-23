//! Replication (P1-36): `sync` loses no payment with an answer under any declared fault; `async`
//! loses one at the crash of the primary, and the discrepancy is the exact amount.

use sim_core::model;
use sim_core::trace::{Amount, Payload, Value};
use sim_core::{Money, Rng};
use sim_models::replication::{LedgerReplication, Node};

use crate::common::{
    Params, SEEDS, assert_breaks, assert_holds, assert_refuses_bad_params, eur, fault, ms, pick,
    qty, request, rng, sweep, word,
};

const PAID_PAYMENT_KEPT: &str = "paid-payment-kept";
const ANSWER_ON_TIME: &str = "answer-on-time";

fn timing(rng: &mut Rng, variant: &str) -> Params {
    vec![
        ("variant", word(variant)),
        ("payments", qty(pick(rng, 1, 4), "payments")),
        ("gap", ms(pick(rng, 1, 600))),
        ("amount", eur(pick(rng, 1, 100_000))),
        ("latency", ms(pick(rng, 1, 100))),
        ("copy-lag", ms(pick(rng, 1, 300))),
        ("retry-after", ms(pick(rng, 50, 500))),
        ("failover-after", ms(pick(rng, 1, 500))),
    ]
}

#[test]
fn sync_loses_no_answered_payment_under_every_declared_fault() {
    let params = |rng: &mut Rng| timing(rng, "sync");
    sweep(&LedgerReplication, params, |seed, run, faults| {
        let what = format!("seed {seed} {faults:?}");
        assert_holds(run, &[PAID_PAYMENT_KEPT], &what);
    });
}

/// With no fault, the two designs keep each payment and answer on time.
#[test]
fn each_design_holds_with_no_fault() {
    for variant in ["async", "sync"] {
        for seed in 0..SEEDS {
            // The copies of `sync` go one at a time, so a slow network needs a longer limit.
            let mut params = timing(&mut rng(seed), variant);
            params.push(("answer-limit", ms(5_000)));
            let done = model::run(&LedgerReplication, &request(seed, &params, &[])).unwrap();
            let what = format!("seed {seed} {variant}");
            assert_holds(&done.run, &[PAID_PAYMENT_KEPT, ANSWER_ON_TIME], &what);
            assert_eq!(done.state.app_state(), "done", "{what}");
            // The replica has the same rows with the same numbers.
            for payment in 1..=4 {
                assert_eq!(
                    done.state.number(Node::Primary, payment),
                    done.state.number(Node::Replica, payment),
                    "{what}"
                );
            }
        }
    }
}

/// The app has the answer for `pay-1`, and its copy did not go out before the crash.
#[test]
fn async_loses_the_answered_payment_at_the_crash() {
    let crash = fault(
        "f",
        "crash-after-commit",
        "primary",
        &[("nth", qty(2, "commits"))],
    );
    assert_breaks(
        &LedgerReplication,
        |rng| {
            let latency = pick(rng, 1, 50);
            vec![
                ("variant", word("async")),
                ("amount", eur(pick(rng, 1, 100_000))),
                ("latency", ms(latency)),
                // The second row comes before the first copy.
                ("gap", ms(pick(rng, 1, 100))),
                ("copy-lag", ms(pick(rng, 101, 300))),
            ]
        },
        &[crash],
        PAID_PAYMENT_KEPT,
    );
}

/// The lost money is the amount of the lost payments, and each lost payment had an answer.
#[test]
fn the_loss_is_exact() {
    let crash = fault(
        "f",
        "crash-after-commit",
        "primary",
        &[("nth", qty(2, "commits"))],
    );
    let mut losses = 0;
    for seed in 0..SEEDS {
        let params = timing(&mut rng(seed), "async");
        let done = model::run(
            &LedgerReplication,
            &request(seed, &params, std::slice::from_ref(&crash)),
        )
        .unwrap();
        let count = i128::try_from(done.state.lost().count()).unwrap();
        let amount = params
            .iter()
            .find_map(|(name, value)| match value {
                Value::Money(m) if *name == "amount" => Some(Money::from_wire(*m).unwrap().minor()),
                _ => None,
            })
            .unwrap();
        let last = done
            .run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Invariant(p) if p.id.as_str() == PAID_PAYMENT_KEPT => {
                    match p.discrepancy {
                        Amount::Money(m) => Some(Money::from_wire(m).unwrap().minor()),
                        Amount::Quantity(_) => None,
                    }
                }
                _ => None,
            })
            .next_back();
        assert_eq!(last, Some(-count * amount), "seed {seed}");
        for payment in done.state.lost() {
            losses += 1;
            assert!(done.state.is_answered(payment), "seed {seed}");
            assert!(
                done.state.number(Node::Primary, payment).is_some(),
                "seed {seed}: the old primary has the row"
            );
        }
    }
    assert!(losses > 0);
}

#[test]
fn a_replica_that_is_down_stops_each_answer_of_sync() {
    assert_breaks(
        &LedgerReplication,
        |rng| timing(rng, "sync"),
        &[fault("f", "dependency-down", "replica", &[])],
        ANSWER_ON_TIME,
    );
}

#[test]
fn out_of_range_parameters_are_refused() {
    assert_refuses_bad_params(&LedgerReplication);
}
