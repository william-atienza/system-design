//! Inbox (P1-100 slice D4): with the inbox row in the transaction of the credit, each deposit has
//! one credit and one message at most, under every declared fault. With no inbox, or with two
//! transactions, this is not so.

use sim_core::Rng;
use sim_core::model;
use sim_models::inbox::Inbox;

use crate::common::{
    Params, SEEDS, assert_breaks, assert_holds, assert_refuses_bad_params, eur, fault, ms, one_of,
    pick, qty, request, rng, sweep, word,
};

const CREDITED_ONCE: &str = "credited-once";
const ACKED_IN_LEDGER: &str = "acked-in-ledger";
const ONE_MESSAGE: &str = "one-message";

fn any(rng: &mut Rng) -> Params {
    vec![
        ("amount", eur(pick(rng, 1, 100_000))),
        ("opening", eur(pick(rng, 0, 100_000))),
        ("latency", ms(pick(rng, 1, 100))),
        ("work", ms(pick(rng, 1, 100))),
        ("deliver-at", ms(pick(rng, 1, 300))),
        ("redeliver-after", ms(pick(rng, 1, 500))),
        ("read-at", ms(pick(rng, 1, 2_000))),
        ("first-read", word(one_of(rng, &["no", "yes"]))),
    ]
}

/// The rows stay, so a replay at each time is safe too.
#[test]
fn an_inbox_credits_one_time_under_every_declared_fault() {
    let params = |rng: &mut Rng| {
        let mut p = any(rng);
        p.push(("replay-at", ms(pick(rng, 0, 3_000))));
        p
    };
    sweep(&Inbox, params, |seed, run, faults| {
        let what = format!("seed {seed} {faults:?}");
        assert_holds(run, &[CREDITED_ONCE, ACKED_IN_LEDGER, ONE_MESSAGE], &what);
    });
}

/// Six lost messages at most: the broker delivers again until the deposit is in the ledger.
#[test]
fn a_lost_message_never_loses_the_deposit() {
    for seed in 0..SEEDS {
        let mut rng = rng(seed);
        let mut faults = Vec::new();
        for (id, edge) in [("a", "broker-to-wallet"), ("b", "wallet-to-broker")] {
            faults.push(fault(
                id,
                "drop",
                edge,
                &[
                    ("nth", qty(pick(&mut rng, 1, 3), "messages")),
                    ("count", qty(pick(&mut rng, 1, 3), "messages")),
                ],
            ));
        }
        // Each delivery has its ACK before the next one, or the ACK is lost.
        let p = [
            ("latency", ms(pick(&mut rng, 1, 100))),
            ("redeliver-after", ms(pick(&mut rng, 230, 900))),
        ];
        let f = model::run(&Inbox, &request(seed, &p, &faults)).unwrap();
        assert_eq!(f.state.credits(), 1, "seed {seed}");
        assert_eq!(f.state.messages(), 1, "seed {seed}");
        assert!(f.state.acked(), "seed {seed}");
    }
}

/// MF-03 and MF-05: the ACK is lost.
#[test]
fn with_no_inbox_a_lost_ack_credits_again() {
    let lost = fault("ack-lost", "drop", "wallet-to-broker", &[]);
    for id in [CREDITED_ONCE, ONE_MESSAGE] {
        assert_breaks(
            &Inbox,
            |rng| {
                let mut p = any(rng);
                p.push(("design", word("no-inbox")));
                p
            },
            std::slice::from_ref(&lost),
            id,
        );
    }
}

/// The stop is between the two transactions.
#[test]
fn with_two_transactions_a_stop_loses_the_deposit() {
    for (kind, nth) in [("crash-after-commit", 1), ("crash-before-commit", 2)] {
        let stop = fault(
            "stop",
            kind,
            "wallet",
            &[("nth", qty(nth, "commits")), ("restart-after", ms(100))],
        );
        assert_breaks(
            &Inbox,
            |rng| {
                vec![
                    ("design", word("inbox-two-tx")),
                    ("amount", eur(pick(rng, 1, 100_000))),
                    ("latency", ms(pick(rng, 1, 100))),
                    // Longer than the restart, so a later delivery finds the service.
                    ("redeliver-after", ms(pick(rng, 100, 500))),
                ]
            },
            &[stop],
            ACKED_IN_LEDGER,
        );
    }
}

/// BK-34: the replay comes after the removal of the row.
#[test]
fn a_replay_after_the_removal_credits_again() {
    assert_breaks(
        &Inbox,
        |rng| {
            let keep = pick(rng, 1, 500);
            vec![
                ("keep-for", ms(keep)),
                // The row is written at 140 ms.
                ("replay-at", ms(140 + keep + pick(rng, 0, 500))),
            ]
        },
        &[],
        CREDITED_ONCE,
    );
}

#[test]
fn out_of_range_parameters_are_refused() {
    assert_refuses_bad_params(&Inbox);
}
