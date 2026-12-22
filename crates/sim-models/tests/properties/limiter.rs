//! The rate limiter (P1-08): each per-client design holds both quota rules; one shared limit
//! lets a burst reduce the other client's quota.

use sim_core::Rng;
use sim_models::limiter::RateLimiter;

use crate::common::{
    Params, assert_breaks, assert_holds, assert_refuses_bad_params, ms, one_of, pick, qty, sweep,
    word,
};

const WITHIN_QUOTA: &str = "within-quota";
const QUOTA_NOT_REDUCED: &str = "quota-not-reduced";

fn per_client(rng: &mut Rng) -> Params {
    let requests = |n| qty(n, "requests");
    vec![
        (
            "variant",
            word(one_of(
                rng,
                &["token-bucket", "sliding-window", "fixed-quota"],
            )),
        ),
        ("noisy", word(one_of(rng, &["third-party", "bank-app"]))),
        ("limit", requests(pick(rng, 1, 20))),
        ("window", ms(pick(rng, 10, 3_000))),
        ("burst", requests(pick(rng, 0, 20))),
        ("burst-at", ms(pick(rng, 0, 2_000))),
        ("follow-ups", requests(pick(rng, 0, 10))),
        ("follow-up-gap", ms(pick(rng, 1, 500))),
        ("normal", requests(pick(rng, 0, 10))),
        ("normal-at", ms(pick(rng, 0, 2_000))),
        ("normal-gap", ms(pick(rng, 1, 500))),
    ]
}

#[test]
fn per_client_designs_hold_under_every_declared_fault() {
    sweep(&RateLimiter, per_client, |seed, run, faults| {
        let what = format!("seed {seed} {faults:?}");
        assert_holds(run, &[WITHIN_QUOTA, QUOTA_NOT_REDUCED], &what);
    });
}

#[test]
fn one_shared_limit_lets_a_burst_reduce_the_other_quota() {
    // The default break scenario. A short latency change keeps the burst first.
    assert_breaks(
        &RateLimiter,
        |rng| {
            vec![
                ("variant", word("shared-limit")),
                ("latency", ms(pick(rng, 1, 100))),
            ]
        },
        &[],
        QUOTA_NOT_REDUCED,
    );
}

#[test]
fn out_of_range_parameters_are_refused() {
    assert_refuses_bad_params(&RateLimiter);
}
