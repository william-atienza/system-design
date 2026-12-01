//! Fault-plan generators for the engine property tests (P0-17).
//!
//! Plans are built from the P0-13 types ([`FaultEcho`], [`FaultPlan`]) with the engine's own
//! seeded [`Rng`], so a case is reproducible from one 64-bit seed. Message faults get
//! distinct `nth` values, so most plans are valid as drawn; [`prune`] removes the rest, one
//! fault at a time, until the plan is accepted. The empty plan and the largest plan (32
//! faults, the contract's maximum) are always among the cases.
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::arithmetic_side_effects,
    dead_code,
    reason = "test code: a failure should stop the test; each test file uses part of this module"
)]

use sim_core::trace::{FaultEcho, Fields, Quantity, Value};
use sim_core::{Error, FaultPlan, Rng, Slug};

pub fn slug(s: &str) -> Slug {
    Slug::new(s).unwrap()
}

pub fn qty(n: u64, unit: &str) -> Value {
    Value::Quantity(Quantity {
        qty: i128::from(n),
        unit: slug(unit),
    })
}

fn echo(id: usize, kind: &str, target: &str, params: &[(&str, Value)]) -> FaultEcho {
    let mut fields = Fields::new();
    for (k, v) in params {
        fields.insert(slug(k), v.clone()).unwrap();
    }
    FaultEcho {
        id: slug(&format!("f{id}")),
        kind: slug(kind),
        target: slug(target),
        params: (!fields.is_empty()).then_some(fields),
    }
}

/// One message fault of a kind in `drop`, `delay`, `duplicate` or `reorder` on `edge`, aimed
/// at the `nth` matching message.
pub fn message_fault(rng: &mut Rng, id: usize, kind: &str, edge: &str, nth: u64) -> FaultEcho {
    let n = qty(nth, "messages");
    match kind {
        "delay" => echo(
            id,
            kind,
            edge,
            &[
                ("nth", n),
                ("by", qty(rng.between(1, 500).unwrap(), "milliseconds")),
            ],
        ),
        "duplicate" => echo(
            id,
            kind,
            edge,
            &[
                ("nth", n),
                ("after", qty(rng.between(1, 200).unwrap(), "milliseconds")),
            ],
        ),
        "reorder" => echo(
            id,
            kind,
            edge,
            &[
                ("nth", n),
                ("hold", qty(rng.between(1, 300).unwrap(), "milliseconds")),
            ],
        ),
        _ => echo(id, kind, edge, &[("nth", n)]),
    }
}

/// A plan of `size` faults, each of a random kind from `kinds` on a random edge from `edges`,
/// with `nth` counting up from 1 so no two faults aim at the same message.
pub fn gen_plan(rng: &mut Rng, edges: &[&str], kinds: &[&str], size: usize) -> FaultPlan {
    let mut plan = FaultPlan::new();
    for i in 0..size {
        let kind = kinds[usize::try_from(rng.below(kinds.len() as u64).unwrap()).unwrap()];
        let edge = edges[usize::try_from(rng.below(edges.len() as u64).unwrap()).unwrap()];
        let nth = (i / edges.len() + 1) as u64;
        plan.push(message_fault(rng, i + 1, kind, edge, nth))
            .unwrap();
    }
    plan
}

/// How many faults case `n` draws: empty first, the maximum (32) second, then 0 to 32 mixed.
pub fn size_for_case(rng: &mut Rng, n: u64) -> usize {
    match n {
        0 => 0,
        1 => 32,
        _ => usize::try_from(rng.between(0, 32).unwrap()).unwrap(),
    }
}

/// Removes the fault the engine names until `accept` stops returning [`Error::Fault`].
/// Any other error is returned for the caller to treat as a failure.
pub fn prune<T>(
    mut plan: FaultPlan,
    mut accept: impl FnMut(&FaultPlan) -> Result<T, Error>,
) -> Result<(FaultPlan, T), Error> {
    loop {
        match accept(&plan) {
            Ok(v) => return Ok((plan, v)),
            Err(Error::Fault(f)) => {
                let keep: Vec<FaultEcho> = plan
                    .faults()
                    .iter()
                    .enumerate()
                    .filter(|(i, _)| *i != usize::from(f.index))
                    .map(|(_, e)| e.clone())
                    .collect();
                plan = FaultPlan::new();
                for e in keep {
                    plan.push(e).unwrap();
                }
            }
            Err(e) => return Err(e),
        }
    }
}
