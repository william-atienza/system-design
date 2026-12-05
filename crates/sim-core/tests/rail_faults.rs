//! `late-return` and `file-replay` against a stub rail adapter (P0-60).
//!
//! The stub has a bank that submits two items to a rail (file `F-1` with a control total of
//! 250.00 EUR, file `F-2` with 100.00 EUR), and a rail that credits what arrives and sends a
//! `return-item` when the fault plan returns one. Its invariant compares what the rail has
//! credited with what the bank's books say settled, to the minor unit.
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    clippy::unnecessary_literal_bound,
    reason = "test code: a failure should stop the test; the stub model is local"
)]

use std::boxed::Box;
use std::collections::{BTreeMap, BTreeSet};
use std::string::String;
use std::vec;
use std::vec::Vec;

use sim_core::fault::rail_hooks::{dispatch, submit};
use sim_core::fault::{FaultError, FaultProblem, Param};
use sim_core::model::{
    self, Ctx, Finished, Message, Model, ParamSpec, Params, Request, actor, edge,
};
use sim_core::trace::{
    Actor, CurrencyCode, Edge, Event, FaultEcho, Fields, InvariantStatus, Payload, Quantity, Value,
    WireMoney, WireRate,
};
use sim_core::{
    CrashPoint, Currency, Delivery, Duration, EdgeId, Error, FaultKind, FaultPlan, Invariant,
    Money, Next, Outcome, Preset, RailHooks, RailItem, RailReturn, RailStatus, Slug, Text, Trace,
};

fn slug(s: &str) -> Slug {
    Slug::new(s).unwrap()
}
fn eur(minor: i128) -> Money {
    Money::from_minor(minor, Currency::from_code("EUR").unwrap())
}
fn ms(n: i128) -> Value {
    Value::Quantity(Quantity {
        qty: n,
        unit: slug("milliseconds"),
    })
}
fn msgs(n: i128) -> Value {
    Value::Quantity(Quantity {
        qty: n,
        unit: slug("messages"),
    })
}
fn money(minor: i128, ccy: &str) -> Value {
    Value::Money(WireMoney::new(minor, CurrencyCode::new(ccy).unwrap()))
}

const LATENCY: u64 = 10;

#[derive(Clone, Debug, PartialEq, Eq)]
enum Msg {
    /// A file, with its identifier and control total, as its header carries them.
    Item(String, i128),
    Hello,
    Returned(Money),
}

#[derive(Debug, Default)]
struct Books {
    /// What the rail credited, net of returns.
    rail: i128,
    /// What the bank's books say settled, net of returns it has processed.
    bank: i128,
    /// Files the rail has taken in, by identifier and control total.
    seen: BTreeSet<(String, i128)>,
    status: BTreeMap<String, RailStatus>,
    replays: u32,
}

struct Matches(Slug);

impl Invariant<Books> for Matches {
    fn id(&self) -> &Slug {
        &self.0
    }
    fn check(&self, b: &Books) -> Result<Outcome, Error> {
        Outcome::new(eur(b.rail), eur(b.bank))
    }
}

/// The stub adapter. `dedupe` is the fix for a replayed file.
struct Stub {
    dedupe: bool,
    hello: bool,
}

fn e(id: &str) -> EdgeId {
    EdgeId::new(id).unwrap()
}

impl RailHooks for Stub {
    type State = Books;
    type Msg = Msg;

    fn submit(&self, b: &mut Books, item: &RailItem) -> Result<Message<Msg>, Error> {
        b.bank += item.amount.minor();
        b.status
            .insert(String::from(item.reference.as_str()), RailStatus::Pending);
        let data = Msg::Item(String::from(item.reference.as_str()), item.amount.minor());
        Ok(Message::new(e("b2r"), Slug::new("submit-file")?, data)
            .latency(Duration::from_millis(LATENCY)?))
    }

    fn on_return(
        &self,
        b: &mut Books,
        ret: RailReturn<Msg>,
        ctx: &mut Ctx<Msg>,
    ) -> Result<(), Error> {
        b.rail -= ret.amount.minor();
        b.status
            .insert(String::from(ret.reference.as_str()), RailStatus::Returned);
        ctx.send(
            Message::new(
                e("r2b"),
                Slug::new("return-item")?,
                Msg::Returned(ret.amount),
            )
            .reference(ret.reference)
            .amount(ret.amount)
            .latency(Duration::from_millis(LATENCY)?),
        )?;
        Ok(())
    }

    fn on_replay(
        &self,
        b: &mut Books,
        copy: Delivery<Msg>,
        ctx: &mut Ctx<Msg>,
    ) -> Result<(), Error> {
        let _ = ctx;
        b.replays += 1;
        if let Msg::Item(reference, minor) = copy.data {
            take_in(self.dedupe, b, reference, minor);
        }
        Ok(())
    }

    fn status(&self, b: &Books, reference: &Text) -> RailStatus {
        b.status
            .get(reference.as_str())
            .copied()
            .unwrap_or(RailStatus::Unknown)
    }
}

/// The rail takes in a file. With `dedupe`, a file whose identifier and control total it
/// has seen is ignored.
fn take_in(dedupe: bool, b: &mut Books, reference: String, minor: i128) {
    if !b.seen.insert((reference.clone(), minor)) && dedupe {
        return;
    }
    b.rail += minor;
    b.status.insert(reference, RailStatus::Settled);
}

impl Model for Stub {
    type State = Books;
    type Msg = Msg;

    fn id(&self) -> &str {
        "rail-stub"
    }
    fn params(&self) -> &[ParamSpec] {
        &[]
    }
    fn markers(&self) -> &[&str] {
        &[]
    }
    fn supported_faults(&self) -> &[FaultKind] {
        &[
            FaultKind::LateReturn,
            FaultKind::FileReplay,
            FaultKind::Drop,
            FaultKind::DependencyDown,
            FaultKind::CrashBeforeCommit,
        ]
    }
    fn actors(&self, _: &Params) -> Result<Vec<Actor>, Error> {
        Ok(vec![actor("bank", "service")?, actor("rail", "external")?])
    }
    fn edges(&self, _: &Params) -> Result<Vec<Edge>, Error> {
        Ok(vec![
            edge("b2r", "bank", "rail")?,
            edge("r2b", "rail", "bank")?,
        ])
    }
    fn invariants(&self, _: &Params) -> Result<Vec<Box<dyn Invariant<Books>>>, Error> {
        Ok(vec![Box::new(Matches(Slug::new("rail-matches-books")?))])
    }
    fn init(&self, _: &Params, ctx: &mut Ctx<Msg>) -> Result<Books, Error> {
        let mut b = Books::default();
        for (r, minor) in [("F-1", 25_000), ("F-2", 10_000)] {
            let item = RailItem {
                reference: Text::new(r)?,
                amount: eur(minor),
            };
            submit(self, &mut b, &item, ctx)?;
        }
        if self.hello {
            ctx.send(Message::new(e("b2r"), Slug::new("hello")?, Msg::Hello))?;
        }
        Ok(b)
    }
    fn handle(&self, b: &mut Books, next: Next<Msg>, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let Some(next) = dispatch(self, b, next, ctx)? else {
            return Ok(());
        };
        if let Next::Delivered(d) = next {
            match d.data {
                Msg::Item(reference, minor) => {
                    // The rail's commit point, so crash faults can strike its intake.
                    if !ctx.crash_point(&d.to, CrashPoint::BeforeCommit)? {
                        take_in(self.dedupe, b, reference, minor);
                    }
                }
                Msg::Returned(amount) => b.bank -= amount.minor(),
                Msg::Hello => {}
            }
        }
        Ok(())
    }
}

fn fault(id: &str, kind: &str, target: &str, params: &[(&str, Value)]) -> FaultEcho {
    let params = (!params.is_empty()).then(|| {
        let mut f = Fields::new();
        for (k, v) in params {
            f.insert(slug(k), v.clone()).unwrap();
        }
        f
    });
    FaultEcho {
        id: slug(id),
        kind: slug(kind),
        target: slug(target),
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

fn run_stub(stub: &Stub, seed: u64, faults: FaultPlan) -> Result<Finished<Books>, Error> {
    let mut r = Request::new(slug("rail"), seed);
    r.faults = faults;
    model::run(stub, &r)
}

fn naive() -> Stub {
    Stub {
        dedupe: false,
        hello: false,
    }
}
fn fixed() -> Stub {
    Stub {
        dedupe: true,
        hello: false,
    }
}

fn find(t: &Trace, f: impl Fn(&Event) -> bool) -> Vec<&Event> {
    t.events().iter().filter(|e| f(e)).collect()
}

fn final_discrepancy(t: &Trace) -> i128 {
    t.events()
        .iter()
        .rev()
        .find_map(|e| match &e.payload {
            Payload::Invariant(p) => Some(p.discrepancy.value()),
            _ => None,
        })
        .unwrap()
}

#[test]
fn a_late_return_moves_a_settled_item_to_returned_after_the_delay() {
    let f = run_stub(
        &naive(),
        1,
        plan(vec![fault(
            "late",
            "late-return",
            "b2r",
            &[("after", ms(5000))],
        )]),
    )
    .unwrap();
    let t = &f.run.trace;
    let fault_states = find(
        t,
        |e| matches!(&e.payload, Payload::State(p) if p.caused_by_fault),
    );
    assert_eq!(fault_states.len(), 1);
    let ev = fault_states[0];
    assert_eq!(ev.t.as_millis(), LATENCY + 5000);
    assert_eq!(ev.actor.as_ref().unwrap().as_str(), "rail");
    let Payload::State(p) = &ev.payload else {
        unreachable!()
    };
    assert_eq!((p.from.as_str(), p.to.as_str()), ("settled", "returned"));
    assert_eq!(p.reference.as_ref().unwrap().as_str(), "F-1");
    // The adapter's return: compensating op, the whole item.
    let ret = find(
        t,
        |e| matches!(&e.payload, Payload::Send(s) if s.op.as_str() == "return-item"),
    );
    assert_eq!(ret.len(), 1);
    let Payload::Send(s) = &ret[0].payload else {
        unreachable!()
    };
    assert_eq!(s.amount, Some(eur(25_000).to_wire()));
    assert_eq!(s.reference.as_ref().unwrap().as_str(), "F-1");
    // The books looked final, broke while the return travelled, then matched again.
    let violated = find(t, |e| {
        matches!(&e.payload, Payload::Invariant(p)
            if p.status == InvariantStatus::Violated && p.discrepancy.value() == -25_000)
    });
    assert_eq!(violated.len(), 1);
    assert_eq!(violated[0].t.as_millis(), LATENCY + 5000);
    assert_eq!(final_discrepancy(t), 0);
    // Status inquiry before and after.
    let stub = naive();
    assert_eq!(
        stub.status(&f.state, &Text::new("F-1").unwrap()),
        RailStatus::Returned
    );
    assert_eq!(
        stub.status(&f.state, &Text::new("F-2").unwrap()),
        RailStatus::Settled
    );
    assert_eq!(
        stub.status(&f.state, &Text::new("F-9").unwrap()),
        RailStatus::Unknown
    );
    assert_eq!(f.run.faults.outcomes[0].effects, 1);
}

#[test]
fn a_partial_late_return_returns_exactly_the_amount() {
    let f = run_stub(
        &naive(),
        1,
        plan(vec![fault(
            "late",
            "late-return",
            "b2r",
            &[
                ("after", ms(100)),
                ("nth", msgs(2)),
                ("amount", money(4_999, "EUR")),
            ],
        )]),
    )
    .unwrap();
    let ret = find(
        &f.run.trace,
        |e| matches!(&e.payload, Payload::Send(s) if s.op.as_str() == "return-item"),
    );
    let Payload::Send(s) = &ret[0].payload else {
        unreachable!()
    };
    assert_eq!(s.amount, Some(eur(4_999).to_wire()));
    assert_eq!(s.reference.as_ref().unwrap().as_str(), "F-2");
    assert_eq!(f.state.rail, 25_000 + 10_000 - 4_999);
    assert_eq!(final_discrepancy(&f.run.trace), 0);
}

fn problem(index: u8, problem: FaultProblem) -> Error {
    Error::Fault(FaultError { index, problem })
}

#[test]
fn a_return_that_does_not_fit_the_item_ends_the_run() {
    for amount in [money(25_001, "EUR"), money(100, "USD")] {
        let err = run_stub(
            &naive(),
            1,
            plan(vec![fault(
                "late",
                "late-return",
                "b2r",
                &[("after", ms(100)), ("amount", amount)],
            )]),
        )
        .unwrap_err();
        assert_eq!(err, problem(0, FaultProblem::OutOfRange(Param::Amount)));
    }
}

#[test]
fn a_lost_item_is_never_returned_and_the_fault_is_reported() {
    let certain = Value::Rate(WireRate::new("1").unwrap());
    let f = run_stub(
        &naive(),
        1,
        plan(vec![
            fault("lose", "drop", "b2r", &[("chance", certain)]),
            fault("late", "late-return", "b2r", &[("after", ms(100))]),
        ]),
    )
    .unwrap();
    let r = &f.run.faults;
    assert_eq!(
        r.unmatched().map(|o| o.id.as_str()).collect::<Vec<_>>(),
        vec!["late"]
    );
    assert_eq!(
        find(
            &f.run.trace,
            |e| matches!(&e.payload, Payload::State(p) if p.caused_by_fault)
        )
        .len(),
        0
    );
}

#[test]
fn a_replayed_file_is_the_same_file_and_only_dedupe_keeps_the_books() {
    let replay = || {
        plan(vec![fault(
            "again",
            "file-replay",
            "b2r",
            &[("after", ms(1000))],
        )])
    };
    let f = run_stub(&naive(), 1, replay()).unwrap();
    let t = &f.run.trace;
    let copies = find(t, |e| matches!(&e.payload, Payload::Send(s) if s.injected));
    assert_eq!(copies.len(), 1);
    let Payload::Send(copy) = &copies[0].payload else {
        unreachable!()
    };
    assert_eq!(copy.duplicate_of.as_ref().unwrap().as_str(), "m1");
    assert_eq!(copy.op.as_str(), "submit-file");
    assert_eq!(copy.reference.as_ref().unwrap().as_str(), "F-1");
    assert_eq!(copy.amount, Some(eur(25_000).to_wire()));
    assert_eq!(copies[0].t.as_millis(), LATENCY + 1000);
    let rx = find(
        t,
        |e| matches!(&e.payload, Payload::Receive(r) if r.msg == copy.msg),
    );
    assert!(matches!(&rx[0].payload, Payload::Receive(r) if r.duplicate));
    assert_eq!(f.state.replays, 1);
    // Naive intake credits the file twice: exactly one control total too much.
    assert_eq!(final_discrepancy(t), 25_000);
    assert_eq!(f.run.faults.outcomes[0].effects, 1);

    let g = run_stub(&fixed(), 1, replay()).unwrap();
    assert_eq!(g.state.replays, 1);
    assert_eq!(final_discrepancy(&g.run.trace), 0);
}

#[test]
fn rail_faults_need_a_rail_item() {
    let stub = Stub {
        dedupe: false,
        hello: true,
    };
    for kind in ["file-replay", "late-return"] {
        let err = run_stub(
            &stub,
            1,
            plan(vec![fault(
                "x",
                kind,
                "b2r",
                &[
                    ("op", Value::Text(Text::new("hello").unwrap())),
                    ("after", ms(5)),
                ],
            )]),
        )
        .unwrap_err();
        assert_eq!(err, Error::NotRailItem, "{kind}");
    }
}

#[test]
fn rail_fault_plans_are_validated() {
    let cases: Vec<(FaultEcho, Error)> = vec![
        (
            fault("x", "late-return", "b2r", &[]),
            problem(0, FaultProblem::Missing(Param::After)),
        ),
        (
            fault(
                "x",
                "late-return",
                "b2r",
                &[("after", ms(5)), ("amount", money(0, "EUR"))],
            ),
            problem(0, FaultProblem::OutOfRange(Param::Amount)),
        ),
        (
            fault("x", "file-replay", "b2r", &[("amount", money(5, "EUR"))]),
            problem(0, FaultProblem::UnknownParam),
        ),
        (
            fault("x", "file-replay", "rail", &[]),
            problem(0, FaultProblem::WrongTarget(FaultKind::FileReplay)),
        ),
    ];
    for (f, want) in cases {
        assert_eq!(run_stub(&naive(), 0, plan(vec![f])).unwrap_err(), want);
    }
}

fn both(seed_chance: &str) -> FaultPlan {
    let chance = Value::Rate(WireRate::new(seed_chance).unwrap());
    plan(vec![
        fault(
            "late",
            "late-return",
            "b2r",
            &[
                ("after", ms(300)),
                ("count", msgs(2)),
                ("chance", chance.clone()),
            ],
        ),
        fault(
            "again",
            "file-replay",
            "b2r",
            &[("after", ms(20)), ("count", msgs(2)), ("chance", chance)],
        ),
    ])
}

#[test]
fn rail_faults_are_deterministic() {
    let mut shapes = BTreeSet::new();
    for seed in 0..60 {
        let a = run_stub(&fixed(), seed, both("0.5")).unwrap();
        let b = run_stub(&fixed(), seed, both("0.5")).unwrap();
        assert_eq!(a.run, b.run, "seed {seed}");
        let effects: Vec<u32> = a.run.faults.outcomes.iter().map(|o| o.effects).collect();
        shapes.insert(effects);
    }
    // The seed decides which items are hit.
    assert!(shapes.len() > 3, "{shapes:?}");
}

#[test]
fn presets_expand_to_the_documented_faults() {
    let f = run_stub(&naive(), 1, Preset::LateReturn.expand(slug("b2r")).unwrap()).unwrap();
    let ev = find(
        &f.run.trace,
        |e| matches!(&e.payload, Payload::State(p) if p.caused_by_fault),
    );
    assert_eq!(ev[0].t.as_millis(), LATENCY + 5000);
    assert_eq!(f.run.faults.outcomes[0].id.as_str(), "late-return");

    let g = run_stub(&naive(), 1, Preset::FileReplay.expand(slug("b2r")).unwrap()).unwrap();
    let copies = find(
        &g.run.trace,
        |e| matches!(&e.payload, Payload::Send(s) if s.injected),
    );
    assert_eq!(copies[0].t.as_millis(), LATENCY + 1000);
    assert_eq!(g.run.faults.outcomes[0].id.as_str(), "file-replay");
}

#[test]
fn without_rail_faults_the_stub_settles_both_files() {
    let f = run_stub(&naive(), 1, FaultPlan::new()).unwrap();
    assert_eq!((f.state.rail, f.state.bank), (35_000, 35_000));
    assert_eq!(final_discrepancy(&f.run.trace), 0);
}

fn returned_states(t: &Trace) -> usize {
    find(
        t,
        |e| matches!(&e.payload, Payload::State(p) if p.to.as_str() == "returned"),
    )
    .len()
}

#[test]
fn an_item_lost_at_arrival_is_never_returned() {
    // The rail is down when both items arrive, so neither reached it; the late return
    // that comes due after the window closes must not strike.
    let f = run_stub(
        &naive(),
        1,
        plan(vec![
            fault("down", "dependency-down", "rail", &[("for", ms(50))]),
            fault("late", "late-return", "b2r", &[("after", ms(100))]),
        ]),
    )
    .unwrap();
    let drops = find(&f.run.trace, |e| matches!(&e.payload, Payload::Drop(_)));
    assert_eq!(drops.len(), 2);
    assert_eq!(returned_states(&f.run.trace), 0);
    assert_eq!(f.state.rail, 0);
    let late = &f.run.faults.outcomes[1];
    assert_eq!((late.id.as_str(), late.effects), ("late", 0));
}

#[test]
fn a_crashed_rail_sends_no_late_return() {
    // F-1 settles; the rail crashes taking in F-2 and stays down, so the return of F-1
    // that comes due later must not strike.
    let f = run_stub(
        &naive(),
        1,
        plan(vec![
            fault(
                "crash",
                "crash-before-commit",
                "rail",
                &[(
                    "nth",
                    Value::Quantity(Quantity {
                        qty: 2,
                        unit: slug("commits"),
                    }),
                )],
            ),
            fault("late", "late-return", "b2r", &[("after", ms(100))]),
        ]),
    )
    .unwrap();
    assert_eq!(f.state.rail, 25_000);
    assert_eq!(returned_states(&f.run.trace), 0);
    let late = &f.run.faults.outcomes[1];
    assert_eq!((late.id.as_str(), late.effects), ("late", 0));
    assert_eq!(f.run.faults.outcomes[0].effects, 1);
}
