//! Shared helpers: values, requests, the fault generator, sweeps over the seeds and checks.
#![allow(
    dead_code,
    reason = "a build with one module feature uses only some helpers"
)]

use std::collections::{BTreeMap, BTreeSet};

use sim_core::model::{AnyModel, ParamKind, Request, Run};
use sim_core::trace::{
    Actor, Edge, FaultEcho, Fields, InvariantStatus, Payload, Quantity, Value, WireMoney,
};
use sim_core::{Currency, Error, FaultKind, Money, Rng, Slug, Text};

pub const SEEDS: u64 = 1_000;

/// Parameters of one run, by name.
pub type Params = Vec<(&'static str, Value)>;

pub fn slug(s: &str) -> Slug {
    Slug::new(s).unwrap()
}

pub fn word(s: &str) -> Value {
    Value::Text(Text::new(s).unwrap())
}

pub fn qty(n: i128, unit: &str) -> Value {
    Value::Quantity(Quantity {
        qty: n,
        unit: slug(unit),
    })
}

pub fn ms(n: i128) -> Value {
    qty(n, "milliseconds")
}

pub fn wire(minor: i128, currency: &str) -> WireMoney {
    Money::from_minor(minor, Currency::from_code(currency).unwrap()).to_wire()
}

pub fn eur(minor: i128) -> Value {
    Value::Money(wire(minor, "EUR"))
}

/// A number from `low` to `high`, both included.
pub fn pick(rng: &mut Rng, low: u64, high: u64) -> i128 {
    i128::from(rng.between(low, high).unwrap())
}

pub fn one_of<'a, T>(rng: &mut Rng, items: &'a [T]) -> &'a T {
    let n = rng.below(u64::try_from(items.len()).unwrap()).unwrap();
    &items[usize::try_from(n).unwrap()]
}

/// The generator of case `seed`: the same seed gives the same parameters and faults.
pub fn rng(seed: u64) -> Rng {
    Rng::from_seed(0x5eed_0110 ^ seed)
}

pub fn fault(id: &str, kind: &str, target: &str, params: &[(&str, Value)]) -> FaultEcho {
    let mut fields = Fields::new();
    for (k, v) in params {
        fields.insert(slug(k), v.clone()).unwrap();
    }
    FaultEcho {
        id: slug(id),
        kind: slug(kind),
        target: slug(target),
        params: (!params.is_empty()).then_some(fields),
    }
}

pub fn request(seed: u64, params: &[(&str, Value)], faults: &[FaultEcho]) -> Request {
    let mut r = Request::new(slug("properties"), seed);
    for (k, v) in params {
        r.params.insert(slug(k), v.clone()).unwrap();
    }
    for f in faults {
        r.faults.push(f.clone()).unwrap();
    }
    r
}

/// Runs the request two times and requires byte-identical results.
pub fn run(model: &dyn AnyModel, seed: u64, params: &[(&str, Value)], faults: &[FaultEcho]) -> Run {
    let r = request(seed, params, faults);
    let go = || {
        model
            .run_request(&r)
            .unwrap_or_else(|e| panic!("seed {seed}: {e:?} {params:?} {faults:?}"))
    };
    let first = go();
    assert_eq!(
        format!("{first:?}").into_bytes(),
        format!("{:?}", go()).into_bytes(),
        "seed {seed}: the trace is not deterministic"
    );
    first
}

/// The invariants that were violated at any point of the run.
pub fn violated(run: &Run) -> BTreeSet<&str> {
    run.trace
        .events()
        .iter()
        .filter_map(|e| match &e.payload {
            Payload::Invariant(p) if p.status == InvariantStatus::Violated => Some(p.id.as_str()),
            _ => None,
        })
        .collect()
}

/// Every invariant in `ids` was checked and never violated.
pub fn assert_holds(run: &Run, ids: &[&str], what: &str) {
    let broken = violated(run);
    for id in ids {
        assert!(
            run.trace
                .events()
                .iter()
                .any(|e| matches!(&e.payload, Payload::Invariant(p) if p.id.as_str() == *id)),
            "{what}: {id} was never checked"
        );
        assert!(!broken.contains(id), "{what}: {id} is violated");
    }
}

/// The naive direction: `id` is violated in the break scenario at every seed. `params` can
/// vary the run by seed.
pub fn assert_breaks(
    model: &dyn AnyModel,
    params: impl Fn(&mut Rng) -> Params,
    faults: &[FaultEcho],
    id: &str,
) {
    for seed in 0..SEEDS {
        let p = params(&mut rng(seed));
        let r = run(model, seed, &p, faults);
        assert!(
            violated(&r).contains(id),
            "seed {seed}: {id} holds in the naive design: {p:?}"
        );
    }
}

/// One random fault of `kind`. Targets are the actors and edges that the model declares.
fn random_fault(
    rng: &mut Rng,
    id: &str,
    kind: FaultKind,
    actors: &[Actor],
    edges: &[Edge],
    ops: &[String],
) -> FaultEcho {
    use FaultKind as K;
    let edge = one_of(rng, edges).id.as_str().to_owned();
    let actor = one_of(rng, actors).id.as_str().to_owned();
    let messages = |n| qty(n, "messages");
    let (target, params): (String, Vec<(&str, Value)>) = match kind {
        K::Drop => (
            edge,
            vec![
                ("nth", messages(pick(rng, 1, 3))),
                ("count", messages(pick(rng, 1, 3))),
            ],
        ),
        K::Delay => (
            edge,
            vec![
                ("nth", messages(pick(rng, 1, 3))),
                ("by", ms(pick(rng, 1, 3_000))),
            ],
        ),
        K::Duplicate => (
            edge,
            vec![
                ("nth", messages(pick(rng, 1, 3))),
                ("after", ms(pick(rng, 1, 500))),
            ],
        ),
        K::CrashBeforeCommit | K::CrashAfterCommit => {
            let mut p = vec![("nth", qty(pick(rng, 1, 3), "commits"))];
            if rng.below(2).unwrap() == 0 {
                p.push(("restart-after", ms(pick(rng, 1, 2_000))));
            }
            (actor, p)
        }
        K::DependencySlow | K::ReplicaLag => (
            actor,
            vec![
                ("at", ms(pick(rng, 0, 600))),
                ("for", ms(pick(rng, 1, 2_000))),
                ("by", ms(pick(rng, 1, 3_000))),
            ],
        ),
        K::ClockSkew => {
            let by = pick(rng, 1, 3_000);
            (
                actor,
                vec![
                    ("at", ms(pick(rng, 0, 600))),
                    ("for", ms(pick(rng, 1, 2_000))),
                    ("by", ms(if rng.below(2).unwrap() == 0 { by } else { -by })),
                ],
            )
        }
        K::DependencyDown => (
            actor,
            vec![
                ("at", ms(pick(rng, 0, 600))),
                ("for", ms(pick(rng, 1, 2_000))),
            ],
        ),
        K::Partition => (
            if rng.below(2).unwrap() == 0 {
                edge
            } else {
                actor
            },
            vec![
                ("at", ms(pick(rng, 0, 600))),
                ("for", ms(pick(rng, 1, 2_000))),
            ],
        ),
        K::PolicyBypass => (actor, vec![("at", ms(pick(rng, 0, 800)))]),
        K::ConcurrentPair => (actor, vec![("at", ms(pick(rng, 0, 100)))]),
        K::InjectMessage => {
            // `amend` changes an item, so it is not a send of a fault-free run.
            let mut ops = ops.to_vec();
            ops.push("amend".to_owned());
            let reference = format!("in-{}", one_of(rng, &["1", "2", "3", "9", "1-2", "1-fee"]));
            (
                edge,
                vec![
                    ("op", word(one_of(rng, &ops))),
                    ("ref", word(&reference)),
                    ("amount", eur(pick(rng, 1, 20_000))),
                    ("at", ms(pick(rng, 0, 1_500))),
                ],
            )
        }
        other => panic!("teach the generator the fault kind {other:?}"),
    };
    fault(id, kind.as_str(), &target, &params)
}

/// The fix direction. For each seed: parameters from `params`, then one fault (even seeds) or
/// up to two (odd seeds) of the kinds that the model declares. `check` sees each run and its
/// faults. At the end, every declared kind must have had an effect in at least one run.
pub fn sweep(
    model: &dyn AnyModel,
    params: impl Fn(&mut Rng) -> Params,
    mut check: impl FnMut(u64, &Run, &[FaultEcho]),
) {
    let kinds = model.info().supported_faults;
    assert_ne!(kinds, []);
    let count = u64::try_from(kinds.len()).unwrap();
    let mut effects: BTreeMap<FaultKind, u32> = BTreeMap::new();
    for seed in 0..SEEDS {
        let mut rng = rng(seed);
        let p = params(&mut rng);
        let clean = model.run_request(&request(seed, &p, &[])).unwrap();
        let ops: Vec<String> = clean
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Send(s) => Some(s.op.as_str().to_owned()),
                _ => None,
            })
            .collect::<BTreeSet<_>>()
            .into_iter()
            .collect();
        let (actors, edges) = (clean.trace.actors(), clean.trace.edges());
        // Each kind is the first fault of every `count`th pair of seeds, so both parities
        // reach every kind.
        let first = kinds[usize::try_from(seed / 2 % count).unwrap()];
        let mut faults = vec![random_fault(&mut rng, "f1", first, actors, edges, &ops)];
        let mut chosen = vec![first];
        if seed % 2 == 1 {
            let second = *one_of(&mut rng, kinds);
            faults.push(random_fault(&mut rng, "f2", second, actors, edges, &ops));
            chosen.push(second);
            // The engine refuses some pairs, such as two windows that overlap on one target.
            if let Err(Error::Fault(_)) = model.run_request(&request(seed, &p, &faults)) {
                faults.pop();
                chosen.pop();
            }
        }
        let r = run(model, seed, &p, &faults);
        for (kind, outcome) in chosen.iter().zip(&r.faults.outcomes) {
            *effects.entry(*kind).or_default() += outcome.effects;
        }
        check(seed, &r, &faults);
    }
    for kind in kinds {
        assert!(
            effects.get(kind).copied().unwrap_or(0) > 0,
            "{}: {kind:?} never had an effect",
            model.info().id
        );
    }
}

/// Every parameter that the model declares refuses a value outside its declaration.
pub fn assert_refuses_bad_params(model: &dyn AnyModel) {
    let refuses = |name: &str, value: Value| {
        let got = model.run_request(&request(0, &[(name, value.clone())], &[]));
        assert!(
            matches!(got, Err(Error::Param(_))),
            "{}: {name} = {value:?} gives {got:?}",
            model.info().id
        );
    };
    refuses("no-such-parameter", word("x"));
    for spec in model.info().params {
        match spec.kind {
            ParamKind::Choice { .. } => {
                refuses(spec.name, word("no-such-option"));
                refuses(spec.name, ms(1));
            }
            ParamKind::Quantity { unit, min, max, .. } => {
                refuses(spec.name, qty(min - 1, unit));
                refuses(spec.name, qty(max + 1, unit));
                refuses(spec.name, qty(min, "no-such-unit"));
                refuses(spec.name, word("1"));
            }
            ParamKind::Money {
                currencies,
                min,
                max,
                ..
            } => {
                refuses(spec.name, Value::Money(wire(min - 1, currencies[0])));
                refuses(spec.name, Value::Money(wire(max + 1, currencies[0])));
                assert!(!currencies.contains(&"USD"));
                refuses(spec.name, Value::Money(wire(max.min(100), "USD")));
            }
            ParamKind::Flag { .. } | ParamKind::Rate { .. } => {
                refuses(spec.name, word("x"));
            }
        }
    }
}
