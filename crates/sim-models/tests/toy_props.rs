//! Property tests for the toy request-and-response model (P0-17): over 1,000 seeds and random
//! fault plans, runs are deterministic, the trace is ordered, the fixed variant always keeps
//! its invariant and its books balance, and the naive variant violates the invariant under
//! the documented faults. The fault generator is a small copy of the engine test's
//! (`crates/sim-core/tests/common/plan_gen.rs`): test modules are per crate.
#![cfg(feature = "toy")]
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::panic,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    reason = "test code: a failure should stop the test"
)]

use std::collections::BTreeMap;

use sim_core::model::{self, Request, Run};
use sim_core::trace::{FaultEcho, Fields, InvariantStatus, Payload, Quantity, Side, Value};
use sim_core::{Error, FaultPlan, Rng, Slug, Text};
use sim_models::toy::request_response::{RequestResponse, VARIANT};

const SEEDS: u64 = 1_000;
const EDGES: [&str; 2] = ["client-to-service", "service-to-client"];
/// The toy model supports exactly these faults. The newer kinds (`concurrent-pair`,
/// `late-return`, `file-replay`) are not in its list, so a plan with one would be refused.
const KINDS: [&str; 3] = ["drop", "delay", "duplicate"];

fn slug(s: &str) -> Slug {
    Slug::new(s).unwrap()
}

fn ms(n: u64) -> Value {
    Value::Quantity(Quantity {
        qty: i128::from(n),
        unit: slug("milliseconds"),
    })
}

fn fault(rng: &mut Rng, id: usize, nth: u64) -> FaultEcho {
    let kind = KINDS[usize::try_from(rng.below(3).unwrap()).unwrap()];
    let edge = EDGES[usize::try_from(rng.below(2).unwrap()).unwrap()];
    let mut f = Fields::new();
    f.insert(
        slug("nth"),
        Value::Quantity(Quantity {
            qty: i128::from(nth),
            unit: slug("messages"),
        }),
    )
    .unwrap();
    match kind {
        "delay" => f
            .insert(slug("by"), ms(rng.between(1, 500).unwrap()))
            .unwrap(),
        "duplicate" => f
            .insert(slug("after"), ms(rng.between(1, 200).unwrap()))
            .unwrap(),
        _ => {}
    }
    FaultEcho {
        id: slug(&format!("f{id}")),
        kind: slug(kind),
        target: slug(edge),
        params: Some(f),
    }
}

fn request(variant: &str, seed: u64, plan: &FaultPlan) -> Request {
    let mut r = Request::new(slug("props"), seed);
    r.params
        .insert(slug(VARIANT), Value::Text(Text::new(variant).unwrap()))
        .unwrap();
    r.faults = plan.clone();
    r
}

/// A random plan of up to 6 faults (case 0: none, case 1: 6), pruned until the engine accepts it.
fn plan_for(n: u64) -> FaultPlan {
    let mut rng = Rng::from_seed(0x70b5_0000 ^ n);
    let size = match n {
        0 => 0,
        1 => 6,
        _ => usize::try_from(rng.between(0, 6).unwrap()).unwrap(),
    };
    let mut faults: Vec<FaultEcho> = (0..size)
        .map(|i| fault(&mut rng, i + 1, u64::try_from(i / 2 + 1).unwrap()))
        .collect();
    loop {
        let mut plan = FaultPlan::new();
        for f in &faults {
            plan.push(f.clone()).unwrap();
        }
        match model::run(&RequestResponse, &request("fixed", 1, &plan)) {
            Ok(_) => return plan,
            Err(Error::Fault(f)) => {
                faults.remove(usize::from(f.index));
            }
            Err(e) => panic!("case {n}: {e:?}"),
        }
    }
}

fn run(variant: &str, n: u64, plan: &FaultPlan) -> Run {
    let seed = Rng::from_seed(n).next_u64();
    model::run(&RequestResponse, &request(variant, seed, plan))
        .unwrap_or_else(|e| panic!("case {n}: {e:?}"))
        .run
}

#[test]
fn same_seed_same_trace_in_both_variants() {
    for n in 0..SEEDS {
        let plan = plan_for(n);
        for variant in ["naive", "fixed"] {
            let a = run(variant, n, &plan);
            let b = run(variant, n, &plan);
            assert_eq!(a, b, "case {n} {variant}");
            assert_eq!(format!("{:?}", a.trace), format!("{:?}", b.trace));
        }
    }
}

#[test]
fn time_never_decreases_and_sequence_strictly_increases() {
    for n in 0..SEEDS {
        let t = run("fixed", n, &plan_for(n)).trace;
        let mut last = 0;
        for (i, e) in t.events().iter().enumerate() {
            assert_eq!(u64::from(e.seq), u64::try_from(i).unwrap(), "case {n}");
            assert!(e.t.as_millis() >= last, "case {n}");
            last = e.t.as_millis();
        }
    }
}

#[test]
fn the_fixed_variant_holds_its_invariant_and_balances_under_any_plan() {
    for n in 0..SEEDS {
        let plan = plan_for(n);
        let t = run("fixed", n, &plan).trace;
        let mut sums: BTreeMap<&str, (i128, i128)> = BTreeMap::new();
        for e in t.events() {
            match &e.payload {
                Payload::Invariant(p) => {
                    assert_eq!(p.status, InvariantStatus::Holds, "case {n}: {plan:?}");
                }
                Payload::PostEntry(p) => {
                    let s = sums.entry(p.amount.currency.as_str()).or_default();
                    match p.side {
                        Side::Dr => s.0 += p.amount.minor,
                        Side::Cr => s.1 += p.amount.minor,
                    }
                }
                _ => {}
            }
        }
        for (cur, (dr, cr)) in sums {
            assert_eq!(dr, cr, "case {n}: {cur}");
        }
    }
}

#[test]
fn the_naive_variant_violates_under_a_duplicated_request_for_every_seed() {
    let mut one = FaultPlan::new();
    let mut f = Fields::new();
    f.insert(slug("after"), ms(10)).unwrap();
    one.push(FaultEcho {
        id: slug("redeliver"),
        kind: slug("duplicate"),
        target: slug("client-to-service"),
        params: Some(f),
    })
    .unwrap();
    for n in 0..SEEDS {
        let naive = run("naive", n, &one);
        let last = naive
            .trace
            .events()
            .iter()
            .rev()
            .find_map(|e| match &e.payload {
                Payload::Invariant(p) => Some(p),
                _ => None,
            })
            .unwrap();
        assert_eq!(last.status, InvariantStatus::Violated, "case {n}");
        let fixed = run("fixed", n, &one);
        assert!(fixed.trace.events().iter().all(|e| !matches!(
            &e.payload,
            Payload::Invariant(p) if p.status == InvariantStatus::Violated
        )));
    }
}

#[test]
fn the_naive_variant_violates_under_a_lost_reply_and_a_retry() {
    let mut one = FaultPlan::new();
    one.push(FaultEcho {
        id: slug("lose-reply"),
        kind: slug("drop"),
        target: slug("service-to-client"),
        params: None,
    })
    .unwrap();
    for n in 0..SEEDS {
        let t = run("naive", n, &one).trace;
        assert!(
            t.events().iter().any(|e| matches!(
                &e.payload,
                Payload::Invariant(p) if p.status == InvariantStatus::Violated
            )),
            "case {n}"
        );
    }
}
