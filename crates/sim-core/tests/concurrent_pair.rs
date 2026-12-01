//! The `concurrent-pair` fault, schedule control and the preset registry (P0-57).
//!
//! The model is a lost-update race: two withdrawals of 70 from a balance of 100, each in two
//! atomic steps (read the balance; then check and write). Serial schedules keep the money;
//! any schedule where both reads come before both writes loses an update, and the
//! conservation invariant shows the exact discrepancy.
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    clippy::unnecessary_literal_bound,
    clippy::items_after_statements,
    reason = "test code: a failure should stop the test; test models are local"
)]

use std::boxed::Box;
use std::collections::BTreeSet;
use std::string::String;
use std::vec;
use std::vec::Vec;

use sim_core::fault::{FaultError, FaultProblem, LaneSpec, MAX_LANE_STEPS, Param};
use sim_core::model::{self, Ctx, Finished, Model, ParamSpec, Params, Request, actor, edge};
use sim_core::trace::{Actor, Annotations, Edge, FaultEcho, Fields, Payload, StatePayload, Value};
use sim_core::{
    Currency, Error, FaultKind, FaultPlan, Invariant, Lane, Money, Next, Outcome, PairShape,
    Preset, Schedule, Slug, Text, Trace,
};

fn slug(s: &str) -> Slug {
    Slug::new(s).unwrap()
}
fn eur(minor: i128) -> Money {
    Money::from_minor(minor, Currency::from_code("EUR").unwrap())
}
fn ms(n: i128) -> Value {
    Value::Quantity(sim_core::trace::Quantity {
        qty: n,
        unit: slug("milliseconds"),
    })
}

const OPENING: i128 = 10_000;
const AMOUNT: i128 = 7_000;

#[derive(Debug, Default)]
struct Wallet {
    balance: i128,
    paid_out: i128,
    /// What each request read in its first step.
    read: [Option<i128>; 2],
}

/// Balance plus what was paid out equals the opening balance.
struct Conserved(Slug);

impl Invariant<Wallet> for Conserved {
    fn id(&self) -> &Slug {
        &self.0
    }
    fn check(&self, s: &Wallet) -> Result<Outcome, Error> {
        Outcome::new(eur(s.balance + s.paid_out), eur(OPENING))
    }
}

struct Race {
    steps: u8,
    supported: Vec<FaultKind>,
}

impl Race {
    fn new() -> Self {
        Self {
            steps: 2,
            supported: vec![FaultKind::ConcurrentPair],
        }
    }
}

fn lane_slot(lane: Lane) -> usize {
    match lane {
        Lane::A => 0,
        Lane::B => 1,
    }
}

impl Model for Race {
    type State = Wallet;
    type Msg = ();

    fn id(&self) -> &str {
        "wallet-race"
    }
    fn params(&self) -> &[ParamSpec] {
        &[]
    }
    fn markers(&self) -> &[&str] {
        &[]
    }
    fn supported_faults(&self) -> &[FaultKind] {
        &self.supported
    }
    fn actors(&self, _: &Params) -> Result<Vec<Actor>, Error> {
        Ok(vec![actor("client", "client")?, actor("wallet", "store")?])
    }
    fn edges(&self, _: &Params) -> Result<Vec<Edge>, Error> {
        Ok(vec![edge("c2w", "client", "wallet")?])
    }
    fn invariants(&self, _: &Params) -> Result<Vec<Box<dyn Invariant<Wallet>>>, Error> {
        Ok(vec![Box::new(Conserved(Slug::new("money-conserved")?))])
    }
    fn concurrent_pair(&self, _: &Params) -> Result<Option<PairShape>, Error> {
        let lane = |r: &str| -> Result<LaneSpec, Error> {
            Ok(LaneSpec {
                reference: Text::new(r)?,
                steps: self.steps,
            })
        };
        PairShape::new(lane("w-1")?, lane("w-2")?).map(Some)
    }
    fn init(&self, _: &Params, _: &mut Ctx<()>) -> Result<Wallet, Error> {
        Ok(Wallet {
            balance: OPENING,
            ..Wallet::default()
        })
    }
    fn handle(&self, s: &mut Wallet, next: Next<()>, ctx: &mut Ctx<()>) -> Result<(), Error> {
        let Next::Step(step) = next else {
            return Ok(());
        };
        let slot = lane_slot(step.lane);
        let (from, to) = if step.index == 0 {
            s.read[slot] = Some(s.balance);
            ("processing", "checked")
        } else if step.index + 1 < self.steps {
            ("checked", "checked")
        } else {
            let seen = s.read[slot].unwrap_or(0);
            if seen >= AMOUNT {
                s.balance = seen - AMOUNT;
                s.paid_out += AMOUNT;
                ("checked", "completed")
            } else {
                ("checked", "rejected")
            }
        };
        ctx.record(
            Some(step.actor.clone()),
            Annotations::NONE,
            Payload::State(StatePayload {
                from: slug(from),
                to: slug(to),
                caused_by_fault: false,
                reference: Some(step.reference.clone()),
                key: None,
            }),
        )?;
        Ok(())
    }
}

fn pair_fault(params: &[(&str, Value)]) -> FaultEcho {
    let params = (!params.is_empty()).then(|| {
        let mut f = Fields::new();
        for (k, v) in params {
            f.insert(slug(k), v.clone()).unwrap();
        }
        f
    });
    FaultEcho {
        id: slug("race"),
        kind: slug("concurrent-pair"),
        target: slug("wallet"),
        params,
    }
}

fn plan(faults: Vec<FaultEcho>) -> FaultPlan {
    let mut p = FaultPlan::new();
    for f in faults {
        p.push(f).unwrap();
    }
    p
}

fn run_with(model: &Race, seed: u64, faults: FaultPlan) -> Result<Finished<Wallet>, Error> {
    let mut r = Request::new(slug("race"), seed);
    r.faults = faults;
    model::run(model, &r)
}

fn run_seed(seed: u64) -> Finished<Wallet> {
    run_with(&Race::new(), seed, plan(vec![pair_fault(&[])])).unwrap()
}

fn run_schedule(text: &str) -> Finished<Wallet> {
    let s = Value::Text(Text::new(text).unwrap());
    run_with(&Race::new(), 7, plan(vec![pair_fault(&[("schedule", s)])])).unwrap()
}

/// The order in which the lanes' steps were recorded, as schedule text.
fn stepped(trace: &Trace) -> String {
    trace
        .events()
        .iter()
        .filter_map(|e| match &e.payload {
            Payload::State(p) if !p.caused_by_fault => p.reference.as_ref(),
            _ => None,
        })
        .map(|r| if r.as_str() == "w-1" { 'a' } else { 'b' })
        .collect()
}

#[test]
fn same_seed_gives_the_same_schedule_and_trace() {
    for seed in 0..50 {
        let a = run_seed(seed);
        let b = run_seed(seed);
        assert_eq!(a.run, b.run, "seed {seed}");
        let s = a.run.faults.schedule.clone().unwrap();
        assert_eq!(stepped(&a.run.trace), s.to_text(), "seed {seed}");
        assert_eq!(a.run.faults.outcomes[0].effects, 1);
    }
}

#[test]
fn distinct_seeds_reach_every_schedule() {
    let seen: BTreeSet<String> = (0..200)
        .map(|seed| run_seed(seed).run.faults.schedule.unwrap().to_text())
        .collect();
    let all: BTreeSet<String> = ["aabb", "abab", "abba", "baab", "baba", "bbaa"]
        .into_iter()
        .map(String::from)
        .collect();
    assert_eq!(seen, all);
}

#[test]
fn an_explicit_schedule_is_honoured_and_decides_the_verdict() {
    for (text, lost) in [
        ("aabb", false),
        ("bbaa", false),
        ("abab", true),
        ("abba", true),
        ("baab", true),
        ("baba", true),
    ] {
        let f = run_schedule(text);
        assert_eq!(f.run.faults.schedule.as_ref().unwrap().to_text(), text);
        assert_eq!(stepped(&f.run.trace), text);
        let s = &f.state;
        if lost {
            // Both read 100, both paid 70: 70 created from nothing, to the minor unit.
            assert_eq!((s.balance, s.paid_out), (3_000, 14_000), "{text}");
            assert_eq!(s.balance + s.paid_out - OPENING, AMOUNT);
        } else {
            assert_eq!((s.balance, s.paid_out), (3_000, 7_000), "{text}");
        }
        let violated = f.run.trace.events().iter().any(|e| {
            matches!(&e.payload, Payload::Invariant(p)
                if p.status == sim_core::trace::InvariantStatus::Violated
                    && p.discrepancy == eur(AMOUNT).to_wire())
        });
        assert_eq!(violated, lost, "{text}");
    }
}

#[test]
fn the_launch_is_two_bracketed_fault_states_at_the_start_time() {
    let f = run_with(&Race::new(), 3, plan(vec![pair_fault(&[("at", ms(250))])])).unwrap();
    let launch: Vec<_> = f
        .run
        .trace
        .events()
        .iter()
        .filter(|e| matches!(&e.payload, Payload::State(p) if p.caused_by_fault))
        .collect();
    assert_eq!(launch.len(), 2);
    for (e, r) in launch.iter().zip(["w-1", "w-2"]) {
        assert_eq!(e.t.as_millis(), 250);
        assert_eq!(e.annotations.concurrent, Some(slug("race")));
        assert_eq!(e.actor.as_ref().unwrap().as_str(), "wallet");
        let Payload::State(p) = &e.payload else {
            unreachable!()
        };
        assert_eq!((p.from.as_str(), p.to.as_str()), ("queued", "processing"));
        assert_eq!(p.reference.as_ref().unwrap().as_str(), r);
    }
    // Every step runs at the launch time, and the model's own events carry no group, so
    // the player plays them in order.
    for e in f.run.trace.events() {
        if let Payload::State(p) = &e.payload
            && !p.caused_by_fault
        {
            assert_eq!(e.t.as_millis(), 250);
            assert_eq!(e.annotations.concurrent, None);
        }
    }
}

#[test]
fn without_the_fault_nothing_runs_and_the_schedule_is_empty() {
    let f = run_with(&Race::new(), 1, FaultPlan::new()).unwrap();
    assert_eq!(f.run.faults.schedule, None);
    assert_eq!(stepped(&f.run.trace), "");
    assert_eq!(f.state.paid_out, 0);
}

fn problem(index: u8, problem: FaultProblem) -> Error {
    Error::Fault(FaultError { index, problem })
}

#[test]
fn bad_pair_plans_are_refused() {
    let text = |s: &str| Value::Text(Text::new(s).unwrap());
    let race = Race::new();
    let cases: Vec<(FaultPlan, Error)> = vec![
        (
            plan(vec![pair_fault(&[("schedule", text("abc"))])]),
            problem(0, FaultProblem::OutOfRange(Param::Schedule)),
        ),
        (
            plan(vec![pair_fault(&[("schedule", text("aab"))])]),
            problem(0, FaultProblem::OutOfRange(Param::Schedule)),
        ),
        (
            plan(vec![pair_fault(&[("by", ms(5))])]),
            problem(0, FaultProblem::UnknownParam),
        ),
        (
            plan(vec![pair_fault(&[]), {
                let mut f = pair_fault(&[]);
                f.id = slug("race-2");
                f
            }]),
            problem(1, FaultProblem::Conflict { with: 0 }),
        ),
        (
            plan(vec![{
                let mut f = pair_fault(&[]);
                f.target = slug("c2w");
                f
            }]),
            problem(0, FaultProblem::WrongTarget(FaultKind::ConcurrentPair)),
        ),
    ];
    for (p, want) in cases {
        assert_eq!(run_with(&race, 0, p).unwrap_err(), want);
    }
    // A model that declares no pair cannot run the fault.
    struct NoPair(Race);
    impl Model for NoPair {
        type State = Wallet;
        type Msg = ();
        fn id(&self) -> &str {
            self.0.id()
        }
        fn params(&self) -> &[ParamSpec] {
            &[]
        }
        fn markers(&self) -> &[&str] {
            &[]
        }
        fn supported_faults(&self) -> &[FaultKind] {
            self.0.supported_faults()
        }
        fn actors(&self, p: &Params) -> Result<Vec<Actor>, Error> {
            self.0.actors(p)
        }
        fn edges(&self, p: &Params) -> Result<Vec<Edge>, Error> {
            self.0.edges(p)
        }
        fn invariants(&self, p: &Params) -> Result<Vec<Box<dyn Invariant<Wallet>>>, Error> {
            self.0.invariants(p)
        }
        fn init(&self, p: &Params, c: &mut Ctx<()>) -> Result<Wallet, Error> {
            self.0.init(p, c)
        }
        fn handle(&self, s: &mut Wallet, n: Next<()>, c: &mut Ctx<()>) -> Result<(), Error> {
            self.0.handle(s, n, c)
        }
    }
    let mut r = Request::new(slug("race"), 0);
    r.faults = plan(vec![pair_fault(&[])]);
    assert_eq!(
        model::run(&NoPair(Race::new()), &r).unwrap_err(),
        problem(0, FaultProblem::NoPair)
    );
    // An unsupported pair is refused like any other fault.
    let mut quiet = Race::new();
    quiet.supported.clear();
    assert_eq!(
        run_with(&quiet, 0, plan(vec![pair_fault(&[])])).unwrap_err(),
        problem(0, FaultProblem::Unsupported(FaultKind::ConcurrentPair))
    );
}

fn shape(a: u8, b: u8) -> PairShape {
    PairShape::new(
        LaneSpec {
            reference: Text::new("a").unwrap(),
            steps: a,
        },
        LaneSpec {
            reference: Text::new("b").unwrap(),
            steps: b,
        },
    )
    .unwrap()
}

fn choose(n: u64, k: u64) -> u64 {
    (1..=k).fold(1, |c, i| c * (n + 1 - i) / i)
}

#[test]
fn schedules_are_numbered_in_lexicographic_order() {
    for a in 1..=MAX_LANE_STEPS {
        for b in 1..=MAX_LANE_STEPS {
            let sh = shape(a, b);
            let count = sh.schedules();
            assert_eq!(
                u64::from(count),
                choose(u64::from(a + b), u64::from(a)),
                "{a}x{b}"
            );
            let all: Vec<Schedule> = (0..count).map(|i| Schedule::nth(&sh, i).unwrap()).collect();
            for (i, s) in all.iter().enumerate() {
                assert!(s.fits(&sh));
                assert_eq!(usize::from(s.index()), i);
                assert_eq!(Schedule::parse(&s.to_text()).unwrap(), *s);
            }
            assert!(all.windows(2).all(|w| w[0].to_text() < w[1].to_text()));
            assert_eq!(Schedule::nth(&sh, count), Err(Error::InvalidSchedule));
        }
    }
    assert_eq!(shape(6, 6).schedules(), 924);
}

#[test]
fn shapes_and_schedule_text_are_bounded() {
    let lane = |steps| LaneSpec {
        reference: Text::new("x").unwrap(),
        steps,
    };
    let other = |steps| LaneSpec {
        reference: Text::new("y").unwrap(),
        steps,
    };
    assert_eq!(PairShape::new(lane(0), other(1)), Err(Error::InvalidPair));
    assert_eq!(PairShape::new(lane(1), other(7)), Err(Error::InvalidPair));
    assert_eq!(PairShape::new(lane(1), lane(1)), Err(Error::InvalidPair));
    for bad in ["", "abx", "A", "aaaaaaabbbbbb"] {
        assert_eq!(Schedule::parse(bad), Err(Error::InvalidSchedule), "{bad:?}");
    }
    let sh = shape(2, 2);
    for seed in [0, 1, u64::MAX] {
        assert_eq!(
            Schedule::from_seed(&sh, seed),
            Schedule::from_seed(&sh, seed)
        );
    }
}

#[test]
fn the_preset_registry_has_stable_ids() {
    let names: Vec<&str> = Preset::ALL.iter().map(|p| p.as_str()).collect();
    assert_eq!(names, vec!["concurrent-pair"]);
    for p in Preset::ALL {
        assert_eq!(Preset::from_name(p.as_str()), Some(p));
    }
    // Reserved for P0-60, not registered yet.
    assert_eq!(Preset::from_name("late-return"), None);
    assert_eq!(Preset::from_name("file-replay"), None);

    let plan = Preset::ConcurrentPair.expand(slug("wallet")).unwrap();
    assert_eq!(plan.faults().len(), 1);
    assert_eq!(plan.faults()[0].kind.as_str(), "concurrent-pair");
    assert_eq!(plan.faults()[0].id.as_str(), "concurrent-pair");
    let by_preset = run_with(&Race::new(), 11, plan).unwrap();
    let by_hand = run_with(&Race::new(), 11, {
        let mut f = pair_fault(&[]);
        f.id = slug("concurrent-pair");
        self::plan(vec![f])
    })
    .unwrap();
    assert_eq!(by_preset.run, by_hand.run);
}

#[test]
fn longer_requests_step_in_order_within_each_lane() {
    let race = Race {
        steps: 3,
        supported: vec![FaultKind::ConcurrentPair],
    };
    for seed in 0..20 {
        let f = run_with(&race, seed, plan(vec![pair_fault(&[])])).unwrap();
        let s = f.run.faults.schedule.unwrap();
        assert_eq!(s.lanes().len(), 6);
        assert_eq!(stepped(&f.run.trace), s.to_text());
    }
}
