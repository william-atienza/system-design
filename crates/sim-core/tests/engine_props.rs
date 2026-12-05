//! Engine property tests (P0-17): same seed, same trace; every trace is valid and ordered;
//! engine primitives never create or destroy money. The sweeps run a small fan-out model over
//! 1,000 seeds with random parameters and random fault plans, including the empty plan and a
//! 32-fault plan, and re-check each trace against the contract's rules with an oracle written
//! here, independent of the recorder.
//!
//! A failure prints the case seed. Cases are drawn from the engine's own generator, so one
//! 64-bit seed replays a case on every platform. These tests check the engine and never
//! change it.
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::panic,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    clippy::cast_possible_truncation,
    reason = "test code: a failure should stop the test"
)]

mod common {
    pub mod plan_gen;
}

use std::collections::{BTreeMap, BTreeSet};
use std::vec;
use std::vec::Vec;

use common::plan_gen::{gen_plan, prune, qty, size_for_case, slug};
use sim_core::invariant::{DebitsEqualCredits, Ledger};
use sim_core::model::{
    self, Ctx, Journal, Leg, Message, Model, ParamKind, ParamSpec, Params, Request, actor, edge,
};
use sim_core::trace::{Actor, Annotations, Edge, InvariantStatus, Payload, Side, Value};
use sim_core::{
    ActorId, Currency, EdgeId, Error, FaultKind, FaultPlan, Invariant, Money, Next, Rng, Text,
    Trace,
};

const CASES: u64 = 1_000;

// ---------------------------------------------------------------- the model under test

/// `count` payments travel from `source` to `sink`; each delivery posts one entry that debits
/// the customer and credits two or three accounts, the amount split by random weights.
struct FanOut;

struct State {
    journal: Journal,
    currency: Currency,
}

impl Ledger for State {
    fn postings(&self) -> &[sim_core::invariant::Posting] {
        self.journal.postings()
    }
}

const SPECS: &[ParamSpec] = &[
    ParamSpec {
        name: "count",
        kind: ParamKind::Quantity {
            unit: "messages",
            min: 1,
            max: 8,
            default: 3,
        },
    },
    ParamSpec {
        name: "latency",
        kind: ParamKind::Quantity {
            unit: "milliseconds",
            min: 1,
            max: 50,
            default: 10,
        },
    },
    ParamSpec {
        name: "currency",
        kind: ParamKind::Choice {
            options: &["eur", "jpy", "kwd"],
            default: "eur",
        },
    },
];

/// The message faults the fan-out model supports. `concurrent-pair`, `late-return` and
/// `file-replay` (P0-57, P0-60) are left out on purpose: they need models with two requests,
/// a reply path or a file feed, and are covered in `concurrent_pair.rs` and the fault tests.
const KINDS: &[&str] = &["drop", "delay", "duplicate", "reorder"];

impl Model for FanOut {
    type State = State;
    type Msg = Money;

    fn id(&self) -> &'static str {
        "fan-out"
    }
    fn params(&self) -> &[ParamSpec] {
        SPECS
    }
    fn markers(&self) -> &[&str] {
        &[]
    }
    fn supported_faults(&self) -> &[FaultKind] {
        &[
            FaultKind::Drop,
            FaultKind::Delay,
            FaultKind::Duplicate,
            FaultKind::Reorder,
        ]
    }
    fn actors(&self, _: &Params) -> Result<Vec<Actor>, Error> {
        Ok(vec![actor("source", "client")?, actor("sink", "ledger")?])
    }
    fn edges(&self, _: &Params) -> Result<Vec<Edge>, Error> {
        Ok(vec![edge("ping", "source", "sink")?])
    }
    fn invariants(&self, params: &Params) -> Result<Vec<Box<dyn Invariant<State>>>, Error> {
        let currency = Currency::from_code(&params.choice("currency")?.to_uppercase())?;
        Ok(vec![Box::new(DebitsEqualCredits::new(currency)?)])
    }
    fn init(&self, params: &Params, ctx: &mut Ctx<Money>) -> Result<State, Error> {
        let currency = Currency::from_code(&params.choice("currency")?.to_uppercase())?;
        let latency = params.duration("latency")?;
        for _ in 0..params.quantity("count")? {
            let minor = i128::from(ctx.rng().between(1, 1_000_000_000)?);
            let money = Money::from_minor(minor, currency);
            ctx.send(
                Message::new(EdgeId::new("ping")?, slug("ping"), money)
                    .latency(latency)
                    .amount(money),
            )?;
        }
        Ok(State {
            journal: Journal::new(ActorId::new("sink")?),
            currency,
        })
    }
    fn handle(
        &self,
        state: &mut State,
        next: Next<Money>,
        ctx: &mut Ctx<Money>,
    ) -> Result<(), Error> {
        let Next::Delivered(d) = next else {
            return Ok(());
        };
        let shares = ctx.rng().between(2, 3)?;
        let weights: Vec<u64> = (0..shares)
            .map(|_| ctx.rng().between(1, 5))
            .collect::<Result<_, _>>()?;
        let mut legs = vec![Leg::debit("customer", d.data)?];
        for (name, part) in ["merchant", "fee", "tax"]
            .iter()
            .zip(d.data.allocate(&weights)?)
        {
            legs.push(Leg::credit(name, part)?);
        }
        debug_assert_eq!(d.data.currency(), state.currency);
        state.journal.post(ctx, "tr-1", &legs, Annotations::NONE)?;
        Ok(())
    }
}

// ---------------------------------------------------------------- one case

/// What one case draws: the run's parameters and a valid fault plan.
struct Case {
    request: Request,
}

fn case(n: u64) -> Case {
    let mut rng = Rng::from_seed(0x5eed_0000 ^ n);
    let mut request = Request::new(slug("props"), rng.next_u64());
    request
        .params
        .insert(slug("count"), qty(rng.between(1, 8).unwrap(), "messages"))
        .unwrap();
    request
        .params
        .insert(
            slug("latency"),
            qty(rng.between(1, 50).unwrap(), "milliseconds"),
        )
        .unwrap();
    let currency = ["eur", "jpy", "kwd"][usize::try_from(rng.below(3).unwrap()).unwrap()];
    request
        .params
        .insert(slug("currency"), Value::Text(Text::new(currency).unwrap()))
        .unwrap();
    let size = size_for_case(&mut rng, n);
    let drawn = gen_plan(&mut rng, &["ping"], KINDS, size);
    let (plan, ()) = prune(drawn, |p| {
        let mut r = request.clone();
        r.faults = p.clone();
        model::run(&FanOut, &r).map(|_| ())
    })
    .unwrap_or_else(|e| panic!("case {n}: run failed: {e:?}"));
    request.faults = plan;
    Case { request }
}

fn trace_of(n: u64, c: &Case) -> Trace {
    model::run(&FanOut, &c.request)
        .unwrap_or_else(|e| panic!("case {n}: run failed: {e:?}"))
        .run
        .trace
}

// ---------------------------------------------------------------- properties

#[test]
fn same_seed_same_trace() {
    for n in 0..CASES {
        let c = case(n);
        let a = model::run(&FanOut, &c.request).unwrap().run;
        let b = model::run(&FanOut, &c.request).unwrap().run;
        assert_eq!(a, b, "case {n}");
        // Byte-identical, not just equal: the debug text covers every field in order.
        assert_eq!(
            format!("{:?}", a.trace),
            format!("{:?}", b.trace),
            "case {n}"
        );
    }
}

#[test]
fn different_seeds_stay_valid_and_do_differ() {
    let mut distinct = BTreeSet::new();
    for n in 0..CASES {
        let mut c = case(n);
        c.request.faults = FaultPlan::new();
        let t = trace_of(n, &c);
        check_contract(n, &t);
        distinct.insert(format!("{:?}", t.events()));
    }
    // The amounts and splits come from the seed, so traces differ between seeds.
    assert!(
        distinct.len() > 900,
        "only {} distinct traces",
        distinct.len()
    );
}

#[test]
fn time_never_decreases_and_sequence_strictly_increases() {
    for n in 0..CASES {
        let t = trace_of(n, &case(n));
        let mut last = 0;
        for (i, e) in t.events().iter().enumerate() {
            assert_eq!(u64::from(e.seq), i as u64, "case {n}: seq at {i}");
            assert!(e.t.as_millis() >= last, "case {n}: time went back at {i}");
            last = e.t.as_millis();
        }
    }
}

#[test]
fn every_trace_follows_the_contract_under_any_plan() {
    for n in 0..CASES {
        let c = case(n);
        let t = trace_of(n, &c);
        check_contract(n, &t);
        // The header echoes the plan unchanged.
        assert_eq!(t.faults(), c.request.faults.faults(), "case {n}");
    }
}

#[test]
fn the_empty_and_the_largest_plans_are_among_the_cases() {
    assert_eq!(case(0).request.faults.faults().len(), 0);
    // Case 1 asks for 32 faults; pruning may only remove faults that can never take effect.
    assert!(case(1).request.faults.faults().len() > 8);
}

#[test]
fn debits_equal_credits_per_currency_under_any_plan() {
    for n in 0..CASES {
        let t = trace_of(n, &case(n));
        let mut sums: BTreeMap<&str, (i128, i128)> = BTreeMap::new();
        for e in t.events() {
            if let Payload::PostEntry(p) = &e.payload {
                let s = sums.entry(p.amount.currency.as_str()).or_default();
                match p.side {
                    Side::Dr => s.0 = s.0.checked_add(p.amount.minor).unwrap(),
                    Side::Cr => s.1 = s.1.checked_add(p.amount.minor).unwrap(),
                }
            }
        }
        for (cur, (dr, cr)) in sums {
            assert_eq!(dr, cr, "case {n}: {cur} debits and credits differ");
        }
        // The model's invariant says the same, at every check.
        for e in t.events() {
            if let Payload::Invariant(p) = &e.payload {
                assert_eq!(p.status, InvariantStatus::Holds, "case {n}");
            }
        }
    }
}

#[test]
fn allocation_and_even_split_conserve_the_total() {
    let mut rng = Rng::from_seed(0xa110c);
    let cur = Currency::from_code("EUR").unwrap();
    for n in 0..CASES {
        let total = Money::from_minor(i128::from(rng.between(0, u64::MAX / 2).unwrap()), cur);
        let k = rng.between(1, 12).unwrap();
        let weights: Vec<u64> = (0..k).map(|_| rng.between(0, 1000).unwrap()).collect();
        if weights.iter().sum::<u64>() > 0 {
            let parts = total.allocate(&weights).unwrap();
            assert_eq!(parts.len(), weights.len(), "case {n}");
            assert_eq!(Money::checked_sum(cur, parts).unwrap(), total, "case {n}");
        }
        let parts = total.split_even(u32::try_from(k).unwrap()).unwrap();
        assert_eq!(Money::checked_sum(cur, parts).unwrap(), total, "case {n}");
    }
}

// ---------------------------------------------------------------- the oracle

/// Re-checks a trace against the contract's rules, written here from the contract text and
/// independent of the recorder.
fn check_contract(n: u64, t: &Trace) {
    let actors: BTreeSet<&str> = t.actors().iter().map(|a| a.id.as_str()).collect();
    let edges: BTreeMap<&str, (&str, &str)> = t
        .edges()
        .iter()
        .map(|e| (e.id.as_str(), (e.from.as_str(), e.to.as_str())))
        .collect();
    let mut sent: BTreeMap<&str, &str> = BTreeMap::new();
    let mut received: BTreeSet<(&str, &str)> = BTreeSet::new();
    let mut entries: BTreeMap<&str, (i128, i128)> = BTreeMap::new();
    let mut markers = BTreeSet::new();
    for e in t.events() {
        if let Some(a) = &e.actor {
            assert!(actors.contains(a.as_str()), "case {n}: undeclared actor");
        }
        if let Some(m) = &e.annotations.marker {
            assert!(markers.insert(m.as_str()), "case {n}: marker used twice");
        }
        let edge_of = |e: &sim_core::trace::Event| e.edge.as_ref().map(|x| x.as_str().to_owned());
        match &e.payload {
            Payload::Send(p) => {
                let id = edge_of(e).unwrap();
                let (from, _) = edges[id.as_str()];
                assert_eq!(e.actor.as_ref().unwrap().as_str(), from, "case {n}");
                assert!(
                    sent.insert(p.msg.as_str(), edges.get_key_value(id.as_str()).unwrap().0)
                        .is_none(),
                    "case {n}: message sent twice"
                );
            }
            Payload::Receive(p) => {
                let id = edge_of(e).unwrap();
                let (_, to) = edges[id.as_str()];
                assert_eq!(e.actor.as_ref().unwrap().as_str(), to, "case {n}");
                assert_eq!(
                    sent.get(p.msg.as_str()).copied(),
                    Some(id.as_str()),
                    "case {n}"
                );
                let first =
                    received.insert((p.msg.as_str(), edges.get_key_value(id.as_str()).unwrap().0));
                assert!(
                    first || p.duplicate,
                    "case {n}: second receive without duplicate"
                );
            }
            Payload::Drop(p) => assert!(sent.contains_key(p.msg.as_str()), "case {n}"),
            Payload::Timeout(p) => assert!(sent.contains_key(p.msg.as_str()), "case {n}"),
            Payload::PostEntry(p) => {
                let s = entries.entry(p.entry.as_str()).or_default();
                match p.side {
                    Side::Dr => s.0 += p.amount.minor,
                    Side::Cr => s.1 += p.amount.minor,
                }
            }
            Payload::Invariant(p) => {
                let zero = p.discrepancy.value() == 0;
                assert_eq!(p.status == InvariantStatus::Holds, zero, "case {n}");
                assert_eq!(
                    p.discrepancy.value(),
                    p.measured.value() - p.expected.value(),
                    "case {n}"
                );
            }
            _ => {}
        }
    }
    for (entry, (dr, cr)) in entries {
        assert_eq!(dr, cr, "case {n}: entry {entry} is unbalanced");
    }
}
