//! Caching (P1-38): in `ledger-check`, under every declared fault, the wallet never goes below
//! zero and no decision uses a cached balance. In `cache-check`, the rent and then a payment
//! leave the wallet below zero. A herd with one expiry time passes the bound on the reads. With a
//! gateway, the ledger posts a payment 1 time or fewer, if it has a unique reference.

use sim_core::Rng;
use sim_models::caching::BalanceCaching;

use crate::common::{Params, assert_breaks, assert_refuses_bad_params, eur, ms, pick, sweep, word};

const NO_CACHED_DECISION: &str = "no-cached-decision";
const BALANCE_NOT_NEGATIVE: &str = "balance-not-negative";
const LEDGER_READS_BOUNDED: &str = "ledger-reads-bounded";
const POSTED_ONCE: &str = "posted-once";

fn timing(rng: &mut Rng, variant: &str, herd: &str) -> Params {
    vec![
        ("variant", word(variant)),
        ("herd", word(herd)),
        ("opening", eur(pick(rng, 46_000, 90_000))),
        ("amount", eur(pick(rng, 1, 40_000))),
        ("latency", ms(pick(rng, 1, 30))),
        ("ledger-work", ms(pick(rng, 1, 60))),
        ("ttl", ms(pick(rng, 100, 2_000))),
    ]
}

#[test]
fn the_fix_never_overdraws_and_never_decides_from_the_cache() {
    for herd in ["none", "same-expiry", "spread-expiry"] {
        let params = |rng: &mut Rng| timing(rng, "ledger-check", herd);
        sweep(&BalanceCaching, params, |seed, run, faults| {
            let what = format!("{herd} seed {seed} {faults:?}");
            crate::common::assert_holds(run, &[NO_CACHED_DECISION, BALANCE_NOT_NEGATIVE], &what);
        });
    }
}

/// The rent leaves less than the payment, and the cache keeps the old balance.
#[test]
fn a_cached_balance_overdraws_the_wallet() {
    let params = |rng: &mut Rng| {
        vec![
            ("variant", word("cache-check")),
            ("opening", eur(pick(rng, 46_000, 56_000))),
        ]
    };
    for id in [BALANCE_NOT_NEGATIVE, NO_CACHED_DECISION] {
        assert_breaks(&BalanceCaching, params, &[], id);
    }
}

#[test]
fn a_herd_with_one_expiry_time_passes_the_bound() {
    let params = |rng: &mut Rng| {
        vec![
            ("herd", word("same-expiry")),
            ("latency", ms(pick(rng, 1, 30))),
        ]
    };
    assert_breaks(&BalanceCaching, params, &[], LEDGER_READS_BOUNDED);
}

#[test]
fn a_unique_reference_posts_once_and_a_key_cache_alone_does_not() {
    let params = |design: &'static str| {
        move |rng: &mut Rng| {
            let mut all = timing(rng, "ledger-check", "none");
            all.push(("gateway", word(design)));
            all
        }
    };
    sweep(&BalanceCaching, params("key-cache"), |seed, run, faults| {
        let what = format!("gateway seed {seed} {faults:?}");
        crate::common::assert_holds(run, &[POSTED_ONCE, BALANCE_NOT_NEGATIVE], &what);
    });
    let enough = |_: &mut Rng| vec![("gateway", word("key-cache-only"))];
    assert_breaks(&BalanceCaching, enough, &[], POSTED_ONCE);
}

#[test]
fn each_parameter_refuses_a_bad_value() {
    assert_refuses_bad_params(&BalanceCaching);
}
