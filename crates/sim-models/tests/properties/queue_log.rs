//! Queue and log (P1-100 slice D2): a log with the account as its key keeps the order of each
//! account under every declared fault. A queue, and a log with another key, lose it.

use sim_core::Rng;
use sim_models::queue_log::QueueLog;

use crate::common::{
    Params, assert_breaks, assert_holds, assert_refuses_bad_params, eur, fault, ms, one_of, pick,
    qty, sweep, word,
};

const ACCOUNT_ORDER: &str = "account-order";
const MONEY_COUNTED: &str = "event-money-counted";

fn timing(rng: &mut Rng) -> Params {
    vec![
        ("payments", qty(pick(rng, 1, 3), "payments")),
        ("gap", ms(pick(rng, 1, 600))),
        ("amount", eur(pick(rng, 1, 100_000))),
        ("latency", ms(pick(rng, 1, 100))),
        ("work", ms(pick(rng, 1, 200))),
        ("redeliver-after", ms(pick(rng, 50, 800))),
    ]
}

#[test]
fn a_log_keeps_the_order_of_each_account_under_every_declared_fault() {
    let params = |rng: &mut Rng| {
        let mut p = timing(rng);
        p.push(("early-reversal", word(one_of(rng, &["ignore", "retry"]))));
        p
    };
    sweep(&QueueLog, params, |seed, run, faults| {
        let what = format!("seed {seed} {faults:?}");
        assert_holds(run, &[ACCOUNT_ORDER, MONEY_COUNTED], &what);
    });
}

/// With a dead-letter store and no ignored event, each design counts all the money.
#[test]
fn a_dead_letter_store_keeps_the_money_under_every_declared_fault() {
    let params = |rng: &mut Rng| {
        let mut p = timing(rng);
        p.push(("design", word(one_of(rng, &["queue", "log"]))));
        p.push(("key", word(one_of(rng, &["account", "event"]))));
        p.push(("poison", word(one_of(rng, &["none", "first"]))));
        p.push(("early-reversal", word("retry")));
        p.push(("max-deliveries", qty(pick(rng, 1, 5), "deliveries")));
        p
    };
    sweep(&QueueLog, params, |seed, run, faults| {
        let what = format!("seed {seed} {faults:?}");
        assert_holds(run, &[ACCOUNT_ORDER, MONEY_COUNTED], &what);
    });
}

#[test]
fn a_queue_and_a_log_with_another_key_lose_the_order() {
    for design in [("design", "queue"), ("key", "event")] {
        for invariant in [ACCOUNT_ORDER, MONEY_COUNTED] {
            assert_breaks(
                &QueueLog,
                |rng| {
                    vec![
                        (design.0, word(design.1)),
                        ("latency", ms(pick(rng, 1, 40))),
                    ]
                },
                &[fault(
                    "late",
                    "delay",
                    "broker-to-worker-1",
                    &[("by", ms(300))],
                )],
                invariant,
            );
        }
    }
}

#[test]
fn a_discarded_message_is_missing() {
    for design in ["queue", "log"] {
        assert_breaks(
            &QueueLog,
            |rng| {
                let mut p = timing(rng);
                p.push(("design", word(design)));
                p.push(("reversal", word("no")));
                p.push(("poison", word("first")));
                p.push(("at-limit", word("discard")));
                p
            },
            &[],
            MONEY_COUNTED,
        );
    }
}

#[test]
fn out_of_range_parameters_are_refused() {
    assert_refuses_bad_params(&QueueLog);
}
