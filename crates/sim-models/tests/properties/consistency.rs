//! Consistency (P1-36): in `own-writes` and `strong`, the customer sees each payment and pays one
//! time, under every declared fault. In `eventual`, a late replica gives an old balance and a
//! second payment, and the discrepancy is one rent. In each design, the replica gets the correct
//! balance at the end if no message is lost.

use sim_core::Rng;
use sim_core::model;
use sim_models::consistency::BalanceConsistency;

use crate::common::{
    Params, SEEDS, assert_breaks, assert_holds, assert_refuses_bad_params, eur, fault, ms, pick,
    request, rng, sweep, violated, word,
};

const RENT_PAID_ONCE: &str = "rent-paid-once";
const OWN_PAYMENT_SEEN: &str = "own-payment-seen";
const ANSWER_ON_TIME: &str = "answer-on-time";

fn timing(rng: &mut Rng, variant: &str) -> Params {
    vec![
        ("variant", word(variant)),
        ("opening", eur(pick(rng, 200_000, 300_000))),
        ("amount", eur(pick(rng, 1, 100_000))),
        ("latency", ms(pick(rng, 1, 50))),
        ("look-after", ms(pick(rng, 1, 300))),
        ("pay-again-after", ms(pick(rng, 1, 300))),
        ("retry-after", ms(pick(rng, 50, 500))),
        ("replica-limit", ms(pick(rng, 50, 500))),
    ]
}

#[test]
fn the_customer_sees_each_payment_and_pays_one_time_under_every_declared_fault() {
    for variant in ["own-writes", "strong"] {
        let params = |rng: &mut Rng| timing(rng, variant);
        sweep(&BalanceConsistency, params, |seed, run, faults| {
            let what = format!("{variant} seed {seed} {faults:?}");
            assert_holds(run, &[RENT_PAID_ONCE, OWN_PAYMENT_SEEN], &what);
        });
    }
}

#[test]
fn each_design_holds_with_no_fault() {
    for variant in ["eventual", "own-writes", "strong"] {
        for seed in 0..SEEDS {
            let params = timing(&mut rng(seed), variant);
            let done = model::run(&BalanceConsistency, &request(seed, &params, &[])).unwrap();
            let what = format!("{variant} seed {seed}");
            assert_holds(
                &done.run,
                &[RENT_PAID_ONCE, OWN_PAYMENT_SEEN, ANSWER_ON_TIME],
                &what,
            );
            assert_eq!(done.state.payments(), 1, "{what}");
        }
    }
}

/// The lag is longer than the time from the payment to the look.
#[test]
fn eventual_shows_an_old_balance_and_the_customer_pays_again() {
    for id in [OWN_PAYMENT_SEEN, RENT_PAID_ONCE] {
        assert_breaks(
            &BalanceConsistency,
            |rng| timing(rng, "eventual"),
            &[fault("f", "replica-lag", "replica", &[("by", ms(2_000))])],
            id,
        );
    }
}

/// Late is not wrong: the replica has the last version at the end. The two invariants break
/// together, and there are never more than two payments.
#[test]
fn a_late_replica_gets_the_last_version() {
    for seed in 0..SEEDS {
        let mut rng = rng(seed);
        let params = timing(&mut rng, "eventual");
        let lag = fault(
            "f",
            "replica-lag",
            "replica",
            &[("by", ms(pick(&mut rng, 1, 2_000)))],
        );
        let done = model::run(&BalanceConsistency, &request(seed, &params, &[lag])).unwrap();
        assert_eq!(done.state.shown(), done.state.version(), "seed {seed}");
        let paid_twice = violated(&done.run).contains(RENT_PAID_ONCE);
        assert_eq!(
            paid_twice,
            violated(&done.run).contains(OWN_PAYMENT_SEEN),
            "seed {seed}"
        );
        assert_eq!(done.state.payments(), if paid_twice { 2 } else { 1 });
    }
}

/// The price of `strong`: no balance while the primary does not answer.
#[test]
fn strong_gives_no_balance_when_the_primary_is_down() {
    // The payment is posted and answered at 80 ms, and the look starts at 180 ms.
    let down = [fault("f", "dependency-down", "primary", &[("at", ms(100))])];
    assert_breaks(
        &BalanceConsistency,
        |rng| {
            vec![
                ("variant", word("strong")),
                ("look-after", ms(pick(rng, 100, 1_000))),
            ]
        },
        &down,
        ANSWER_ON_TIME,
    );
}

#[test]
fn out_of_range_parameters_are_refused() {
    assert_refuses_bad_params(&BalanceConsistency);
}
