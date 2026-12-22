//! The payment path (P1-01): `unknown-aware` charges once; `blind` charges twice.

use sim_core::Rng;
use sim_models::payment_path::{
    APP_TIMEOUT, BACKOFF, CORE_TIMEOUT, JITTER, PaymentPath, RETRIES, RETRY_POLICY,
};

use crate::common::{
    Params, assert_breaks, assert_holds, assert_refuses_bad_params, fault, ms, pick, qty, sweep,
    word,
};

const CHARGED_ONCE: &str = "charged-once";

/// `app-retries` stays 0: with no idempotency key, a resent `pay` is a new payment (B1).
fn params(policy: &str, rng: &mut Rng) -> Params {
    vec![
        (RETRY_POLICY, word(policy)),
        (CORE_TIMEOUT, ms(pick(rng, 50, 500))),
        (BACKOFF, ms(pick(rng, 0, 200))),
        (RETRIES, qty(pick(rng, 0, 5), "attempts")),
        (APP_TIMEOUT, ms(pick(rng, 100, 3_000))),
        (JITTER, ms(pick(rng, 0, 50))),
    ]
}

#[test]
fn unknown_aware_charges_once_under_every_declared_fault() {
    sweep(
        &PaymentPath,
        |rng| params("unknown-aware", rng),
        |seed, run, faults| assert_holds(run, &[CHARGED_ONCE], &format!("seed {seed} {faults:?}")),
    );
}

#[test]
fn blind_charges_twice_when_the_debit_answer_is_lost() {
    assert_breaks(
        &PaymentPath,
        |rng| {
            vec![
                (RETRY_POLICY, word("blind")),
                (JITTER, ms(pick(rng, 0, 50))),
            ]
        },
        &[fault("lost", "drop", "core-to-payments", &[])],
        CHARGED_ONCE,
    );
}

#[test]
fn out_of_range_parameters_are_refused() {
    assert_refuses_bad_params(&PaymentPath);
}
