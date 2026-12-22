//! Dual write and outbox (P1-05): the outbox keeps the ledger and the events in agreement;
//! each dual write order breaks it in one direction.

use sim_core::Rng;
use sim_core::model;
use sim_core::trace::Payload;
use sim_models::outbox::TransactionalOutbox;

use crate::common::{
    Params, SEEDS, assert_breaks, assert_holds, assert_refuses_bad_params, eur, fault, ms, pick,
    qty, request, rng, sweep, word,
};

const POSTING_HAS_EVENT: &str = "posting-has-event";
const EVENT_HAS_POSTING: &str = "event-has-posting";

fn outbox(rng: &mut Rng) -> Params {
    vec![
        ("variant", word("outbox")),
        ("payments", qty(pick(rng, 1, 4), "payments")),
        ("gap", ms(pick(rng, 1, 600))),
        ("amount", eur(pick(rng, 1, 100_000))),
        ("latency", ms(pick(rng, 1, 100))),
        ("relay-lag", ms(pick(rng, 1, 200))),
        ("retry-after", ms(pick(rng, 50, 500))),
    ]
}

#[test]
fn the_outbox_holds_under_every_declared_fault() {
    sweep(&TransactionalOutbox, outbox, |seed, run, faults| {
        let what = format!("seed {seed} {faults:?}");
        assert_holds(run, &[POSTING_HAS_EVENT, EVENT_HAS_POSTING], &what);
    });
}

#[test]
fn each_dual_write_order_breaks_in_its_direction() {
    for (order, kind, target, broken) in [
        (
            "ledger-first",
            "crash-after-commit",
            "payments",
            POSTING_HAS_EVENT,
        ),
        (
            "ledger-first",
            "drop",
            "payments-to-broker",
            POSTING_HAS_EVENT,
        ),
        (
            "event-first",
            "crash-before-commit",
            "payments",
            EVENT_HAS_POSTING,
        ),
    ] {
        assert_breaks(
            &TransactionalOutbox,
            |rng| {
                vec![
                    ("variant", word("dual-write")),
                    ("order", word(order)),
                    ("latency", ms(pick(rng, 1, 100))),
                ]
            },
            &[fault("f", kind, target, &[])],
            broken,
        );
    }
}

/// The first `row` arrives after the outbox sent it again and the checkpoint passed it. The
/// relay must not publish it again.
#[test]
fn a_late_row_for_a_finished_row_is_not_published_again() {
    for seed in 0..SEEDS {
        let by = pick(&mut rng(seed), 500, 5_000);
        let late = fault("late", "delay", "outbox-to-relay", &[("by", ms(by))]);
        let done = model::run(
            &TransactionalOutbox,
            &request(seed, &[("payments", qty(1, "payments"))], &[late]),
        )
        .unwrap();
        let events = done.run.trace.events();
        let count = |edge: &str| {
            events
                .iter()
                .filter(|e| {
                    matches!(e.payload, Payload::Send(_))
                        && e.edge.as_ref().is_some_and(|x| x.as_str() == edge)
                })
                .count()
        };
        // The late copy did arrive, after at least one more `row`.
        assert!(count("outbox-to-relay") > 1, "seed {seed}");
        assert!(
            events
                .iter()
                .any(|e| e.t.as_millis() > u64::try_from(by).unwrap()
                    && e.edge
                        .as_ref()
                        .is_some_and(|x| x.as_str() == "outbox-to-relay")),
            "seed {seed}"
        );
        assert_eq!(count("relay-to-broker"), 1, "seed {seed} by {by}");
        assert_eq!(done.state.messages_sent(1), 1, "seed {seed}");
    }
}

#[test]
fn out_of_range_parameters_are_refused() {
    assert_refuses_bad_params(&TransactionalOutbox);
}
