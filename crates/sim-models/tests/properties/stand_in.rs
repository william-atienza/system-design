//! Stand-in processing (P1-101 slice E5): with a limit check, the exposure stays in the limit and
//! each approval is posted one time, under every declared fault. With a policy that fails open,
//! the limit is broken. After the replay, no live payment meets a stale balance.

use sim_core::Rng;
use sim_core::model;
use sim_core::trace::FaultEcho;
use sim_models::stand_in::{
    APPROVALS_POSTED_ONCE, EXPOSURE_WITHIN_LIMIT, MARKERS, REFUSED_MOVES_NOTHING, StandIn,
};

use crate::common::{
    Params, SEEDS, assert_breaks, assert_holds, assert_refuses_bad_params, eur, fault, ms, one_of,
    pick, request, rng, sweep, word,
};

const DESIGNS: [&str; 3] = [
    "no-stand-in",
    "stand-in-live-first",
    "stand-in-replay-first",
];

/// A stand-in service, with random amounts, limits and times.
fn with_limits(rng: &mut Rng) -> Params {
    let mut p = amounts(rng);
    p.push(("design", word(one_of(rng, &DESIGNS[1..]))));
    p
}

fn amounts(rng: &mut Rng) -> Params {
    vec![
        ("opening", eur(pick(rng, 0, 40_000))),
        ("payment-1", eur(pick(rng, 0, 20_000))),
        ("payment-2", eur(pick(rng, 0, 20_000))),
        ("payment-3", eur(pick(rng, 0, 20_000))),
        ("payment-4", eur(pick(rng, 0, 20_000))),
        ("live", eur(pick(rng, 0, 20_000))),
        ("account-limit", eur(pick(rng, 0, 40_000))),
        ("total-limit", eur(pick(rng, 0, 120_000))),
        ("others-used", eur(pick(rng, 0, 90_000))),
        ("first-at", ms(pick(rng, 1, 300))),
        ("gap", ms(pick(rng, 1, 400))),
        ("live-at", ms(pick(rng, 1, 3_000))),
        ("call-timeout", ms(pick(rng, 1, 300))),
        ("open-for", ms(pick(rng, 1, 800))),
        ("replay-after", ms(pick(rng, 1, 400))),
        ("latency", ms(pick(rng, 1, 60))),
    ]
}

fn is_bypass(f: &FaultEcho) -> bool {
    f.kind.as_str() == "policy-bypass"
}

/// The run cannot end if an actor other than core loses its messages.
fn hits_core_only(f: &FaultEcho) -> bool {
    f.kind.as_str() != "dependency-down" || f.target.as_str() == "core-banking"
}

fn recorded(run: &sim_core::model::Run, marker: &str) -> bool {
    assert!(MARKERS.contains(&marker));
    run.trace.events().iter().any(|e| {
        let m = e.annotations.marker.as_ref();
        m.is_some_and(|m| m.as_str() == marker)
    })
}

#[test]
fn the_limit_holds_under_every_declared_fault() {
    let mut strict = 0;
    sweep(&StandIn, with_limits, |seed, run, faults| {
        let what = format!("seed {seed} {faults:?}");
        assert_holds(run, &[APPROVALS_POSTED_ONCE, REFUSED_MOVES_NOTHING], &what);
        // A bypass switches the limit check off. That is the naive direction.
        if !faults.iter().any(is_bypass) {
            strict += 1;
            assert_holds(run, &[EXPOSURE_WITHIN_LIMIT], &what);
        }
        if faults.iter().all(hits_core_only) {
            assert!(recorded(run, "done"), "{what}: the run did not end");
        }
    });
    assert!(strict > 500, "{strict}");
}

#[test]
fn refuse_all_never_has_an_exposure() {
    let params = |rng: &mut Rng| {
        let mut p = amounts(rng);
        p.push(("design", word("no-stand-in")));
        p
    };
    sweep(&StandIn, params, |seed, run, faults| {
        let what = format!("seed {seed} {faults:?}");
        assert_holds(run, &[APPROVALS_POSTED_ONCE, REFUSED_MOVES_NOTHING], &what);
        if !faults.iter().any(is_bypass) {
            assert!(!recorded(run, "stale-approval"), "{what}");
            assert!(!recorded(run, "overdrawn"), "{what}");
        }
    });
}

/// Two outages of core, with starts and lengths that vary by seed.
fn outages(rng: &mut Rng) -> [FaultEcho; 2] {
    let mut from = pick(rng, 0, 600);
    ["first", "second"].map(|id| {
        let length = pick(rng, 1, 1_500);
        let window = [("at", ms(from)), ("for", ms(length))];
        from += length + pick(rng, 1, 1_500);
        fault(id, "dependency-down", "core-banking", &window)
    })
}

/// The account loses its limit at most, also in two outages. If the replay is first, core never
/// approves on a balance that does not have each approval.
#[test]
fn the_outages_cost_the_limit_at_most() {
    let mut stale = 0;
    for seed in 0..SEEDS {
        let mut rng = rng(seed);
        let mut params = amounts(&mut rng);
        params.retain(|(name, _)| *name != "account-limit");
        let limit = pick(&mut rng, 0, 40_000);
        params.push(("account-limit", eur(limit)));
        let faults = outages(&mut rng);
        for design in &DESIGNS[1..] {
            let mut params = params.clone();
            params.push(("design", word(design)));
            let f = model::run(&StandIn, &request(seed, &params, &faults)).unwrap();
            let what = format!("seed {seed} {design} {faults:?}");
            let balance = f.state.balance().unwrap().minor();
            assert!(balance >= -limit, "{what}: {balance}");
            assert_eq!(f.state.unposted().unwrap().minor(), 0, "{what}");
            let is_stale = recorded(&f.run, "stale-approval");
            if *design == "stand-in-live-first" {
                stale += u32::from(is_stale);
            } else {
                assert!(!is_stale, "{what}");
            }
        }
    }
    assert!(stale > 20, "{stale}");
}

/// The two bypasses: approve all, and a stand-in service with no limit check.
#[test]
fn a_policy_that_fails_open_breaks_the_limit() {
    let down = fault(
        "core-down",
        "dependency-down",
        "core-banking",
        &[("at", ms(50)), ("for", ms(1_500))],
    );
    for (design, target) in [("no-stand-in", "payments"), (DESIGNS[2], "stand-in")] {
        let open = fault("fail-open", "policy-bypass", target, &[]);
        assert_breaks(
            &StandIn,
            |rng| {
                vec![
                    ("design", word(design)),
                    ("opening", eur(pick(rng, 0, 40_000))),
                    // Less than the sum of the four payments, 310.00 EUR.
                    ("account-limit", eur(pick(rng, 0, 30_999))),
                    ("latency", ms(pick(rng, 1, 40))),
                ]
            },
            &[down.clone(), open],
            EXPOSURE_WITHIN_LIMIT,
        );
    }
}

#[test]
fn out_of_range_parameters_are_refused() {
    assert_refuses_bad_params(&StandIn);
}
