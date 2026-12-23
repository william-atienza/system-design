//! The circuit breaker and bulkhead (P1-07): the fix keeps wallet payments in time and never
//! posts a rejected payment; the shared pool makes wallet payments late.

use sim_core::model;
use sim_core::trace::{FaultEcho, Payload, Value};
use sim_core::{Rng, Trace};
use sim_models::breaker::{CircuitBreaker, REJECTED_NOT_POSTED, WALLET_IN_DEADLINE};

use crate::common::{
    Params, SEEDS, assert_breaks, assert_holds, assert_refuses_bad_params, fault, ms, pick, qty,
    request, rng, run, sweep, violated, word,
};

fn fixed(rng: &mut Rng) -> Params {
    vec![
        ("variant", word("breaker-bulkhead")),
        ("failures", qty(pick(rng, 1, 5), "failures")),
        ("open-for", ms(pick(rng, 1, 600))),
        ("probes", qty(pick(rng, 1, 5), "payments")),
        ("core-payments", qty(pick(rng, 1, 20), "payments")),
        ("core-slots", qty(pick(rng, 1, 8), "slots")),
    ]
}

/// A fault that the lesson gives to the bulkhead: it hits core banking or the breaker only.
fn contained(f: &FaultEcho) -> bool {
    match f.kind.as_str() {
        "dependency-slow" | "dependency-down" => f.target.as_str() == "core-banking",
        "policy-bypass" => true,
        _ => false,
    }
}

#[test]
fn the_fix_holds_under_every_declared_fault() {
    let mut strict = 0;
    sweep(&CircuitBreaker, fixed, |seed, run, faults| {
        let what = format!("seed {seed} {faults:?}");
        assert_holds(run, &[REJECTED_NOT_POSTED], &what);
        // A delayed wallet message or a slow wallet makes a wallet payment late, correctly.
        if faults.iter().all(contained) {
            strict += 1;
            assert_holds(run, &[WALLET_IN_DEADLINE], &what);
        }
    });
    assert!(strict > 100, "{strict}");
}

/// The lesson's fault, with a start and length that vary by seed.
fn slow_core(rng: &mut Rng) -> FaultEcho {
    fault(
        "slow",
        "dependency-slow",
        "core-banking",
        &[
            ("at", ms(pick(rng, 0, 100))),
            ("for", ms(pick(rng, 500, 900))),
            ("by", ms(2_000)),
        ],
    )
}

#[test]
fn the_bulkhead_contains_a_slow_core() {
    for seed in 0..SEEDS {
        let f = slow_core(&mut rng(seed));
        let r = run(
            &CircuitBreaker,
            seed,
            &[("variant", word("breaker-bulkhead"))],
            &[f],
        );
        assert_holds(
            &r,
            &[WALLET_IN_DEADLINE, REJECTED_NOT_POSTED],
            &format!("seed {seed}"),
        );
    }
}

#[test]
fn a_shared_pool_makes_wallet_payments_late() {
    for seed in 0..SEEDS {
        let f = [slow_core(&mut rng(seed))];
        let r = run(
            &CircuitBreaker,
            seed,
            &[("variant", word("shared-pool"))],
            &f,
        );
        assert!(
            violated(&r).contains(WALLET_IN_DEADLINE),
            "seed {seed} {f:?}"
        );
    }
    assert_breaks(
        &CircuitBreaker,
        |_| vec![("variant", word("shared-pool"))],
        &[fault(
            "down",
            "dependency-down",
            "core-banking",
            &[("at", ms(100)), ("for", ms(500))],
        )],
        WALLET_IN_DEADLINE,
    );
}

/// The state words of `actor`, with their times.
fn states<'a>(t: &'a Trace, actor: &str) -> Vec<(u64, &'a str)> {
    t.events()
        .iter()
        .filter_map(|e| match &e.payload {
            Payload::State(s) if e.actor.as_ref().is_some_and(|a| a.as_str() == actor) => {
                Some((e.t.as_millis(), s.to.as_str()))
            }
            _ => None,
        })
        .collect()
}

#[test]
fn a_bypassed_breaker_never_passes_the_pool_limits() {
    let mut bypasses = 0;
    for seed in 0..SEEDS {
        let mut rng = rng(seed);
        let core = pick(&mut rng, 1, 8);
        let wallet = pick(&mut rng, 1, 8);
        let params = vec![
            ("core-slots", qty(core, "slots")),
            ("wallet-slots", qty(wallet, "slots")),
            ("core-payments", qty(pick(&mut rng, 10, 20), "payments")),
            ("core-gap", ms(pick(&mut rng, 1, 100))),
            ("wallet-payments", qty(pick(&mut rng, 1, 10), "payments")),
            ("wallet-gap", ms(pick(&mut rng, 1, 100))),
        ];
        let faults = [
            slow_core(&mut rng),
            fault("bypass", "policy-bypass", "payments", &[]),
        ];
        let r = run(&CircuitBreaker, seed, &params, &faults);
        assert_holds(&r, &[REJECTED_NOT_POSTED], &format!("seed {seed}"));
        bypasses += r.faults.outcomes[1].effects;
        for (pool, slots) in [("core-pool", core), ("wallet-pool", wallet)] {
            let taken: Vec<i128> = states(&r.trace, pool)
                .iter()
                .map(|(_, w)| w.strip_prefix("in-use-").unwrap().parse().unwrap())
                .collect();
            assert!(
                taken.iter().all(|n| (0..=slots).contains(n)),
                "seed {seed} {pool} {slots}: {taken:?}"
            );
            assert_eq!(taken.last().copied().unwrap_or(0), 0, "seed {seed} {pool}");
        }
    }
    assert!(bypasses > 0);
}

/// Delays the `nth` answer of core banking, and `count - 1` after it, past `call-timeout`.
fn late_answers(id: &str, nth: i128, count: i128) -> FaultEcho {
    fault(
        id,
        "delay",
        "core-to-payments",
        &[
            ("nth", qty(nth, "messages")),
            ("count", qty(count, "messages")),
            ("by", ms(2_000)),
        ],
    )
}

fn breaker_states(params: &[(&str, Value)], faults: &[FaultEcho]) -> Vec<(u64, String)> {
    let r = model::run(&CircuitBreaker, &request(0, params, faults)).unwrap();
    states(&r.run.trace, "breaker")
        .into_iter()
        .map(|(t, w)| (t, w.to_owned()))
        .collect()
}

fn words(expected: &[(u64, &str)]) -> Vec<(u64, String)> {
    expected
        .iter()
        .map(|(t, w)| (*t, (*w).to_owned()))
        .collect()
}

/// Two probes: the first is answered and the second times out. In the next half-open state the
/// breaker needs two new good answers, so the old good answer must not count.
#[test]
fn a_state_change_clears_the_count_of_good_probes() {
    let got = breaker_states(
        &[
            ("probes", qty(2, "payments")),
            ("core-payments", qty(20, "payments")),
        ],
        &[late_answers("first", 1, 2), late_answers("probe", 5, 1)],
    );
    assert_eq!(
        got,
        words(&[
            (0, "closed"),
            (430, "open"),
            (630, "half-open"),
            (1_130, "open"),
            (1_330, "half-open"),
            (1_550, "closed"),
        ])
    );
}

/// Two timeouts open the breaker. After it closes, one timeout must not open it again. The
/// late call is the last one, so no later good answer resets the count first.
#[test]
fn a_state_change_clears_the_count_of_failures() {
    let got = breaker_states(
        &[("core-payments", qty(9, "payments"))],
        &[late_answers("first", 1, 2), late_answers("after", 5, 1)],
    );
    assert_eq!(
        got,
        words(&[
            (0, "closed"),
            (430, "open"),
            (630, "half-open"),
            (750, "closed")
        ])
    );
}

#[test]
fn out_of_range_parameters_are_refused() {
    assert_refuses_bad_params(&CircuitBreaker);
}
