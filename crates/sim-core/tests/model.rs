//! The `Model` trait and its helpers: parameter resolution, markers, the store table and
//! journal, the status helper, and the run loop's wiring of faults and invariants.
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    reason = "test code: a failure should stop the test"
)]

use std::boxed::Box;
use std::cell::Cell;
use std::rc::Rc;
use std::vec;
use std::vec::Vec;

use sim_core::invariant::{DebitsEqualCredits, Ledger};
use sim_core::model::{
    self, Ctx, Journal, Leg, MAX_VISIBLE_ROWS, Message, Model, ParamError, ParamKind, ParamProblem,
    ParamSpec, Params, Request, Status, Table, actor, edge,
};
use sim_core::trace::{
    Actor, Annotations, CurrencyCode, Edge, FaultEcho, Fields, Kind, Payload, Quantity, Side,
    Value, WireMoney, WireRate,
};
use sim_core::{
    Currency, Duration, EdgeId, Error, FaultKind, Invariant, Money, Next, Outcome, Slug, Text,
};

fn slug(s: &str) -> Slug {
    Slug::new(s).unwrap()
}
fn eur(minor: i128) -> Money {
    Money::from_minor(minor, Currency::from_code("EUR").unwrap())
}
fn text(s: &str) -> Value {
    Value::Text(Text::new(s).unwrap())
}
fn ms(n: i128) -> Value {
    Value::Quantity(Quantity {
        qty: n,
        unit: slug("milliseconds"),
    })
}

// ---------------------------------------------------------------- parameters

const SPECS: &[ParamSpec] = &[
    ParamSpec {
        name: "variant",
        kind: ParamKind::Choice {
            options: &["naive", "fixed"],
            default: "naive",
        },
    },
    ParamSpec {
        name: "strict",
        kind: ParamKind::Flag { default: false },
    },
    ParamSpec {
        name: "latency",
        kind: ParamKind::Quantity {
            unit: "milliseconds",
            min: 1,
            max: 100,
            default: 10,
        },
    },
    ParamSpec {
        name: "amount",
        kind: ParamKind::Money {
            currencies: &["EUR", "JPY"],
            min: 1,
            max: 100_000,
            default: 12_000,
        },
    },
    ParamSpec {
        name: "fee",
        kind: ParamKind::Rate {
            min: 0,
            max: 1_000_000_000_000_000_000,
            default: 2_500_000_000_000_000,
        },
    },
];

fn given(entries: &[(&str, Value)]) -> Fields {
    let mut f = Fields::new();
    for (k, v) in entries {
        f.insert(slug(k), v.clone()).unwrap();
    }
    f
}

fn param_err(index: u8, problem: ParamProblem) -> Error {
    Error::Param(ParamError { index, problem })
}

#[test]
fn defaults_fill_every_parameter() {
    let p = Params::defaults(SPECS).unwrap();
    assert_eq!(p.choice("variant").unwrap(), "naive");
    assert!(!p.flag("strict").unwrap());
    assert_eq!(p.quantity("latency").unwrap(), 10);
    assert_eq!(
        p.duration("latency").unwrap(),
        Duration::from_millis(10).unwrap()
    );
    assert_eq!(p.money("amount").unwrap(), eur(12_000));
    assert_eq!(p.rate("fee").unwrap().to_wire().unwrap().as_str(), "0.0025");
}

#[test]
fn given_values_replace_defaults() {
    let p = Params::resolve(
        SPECS,
        &given(&[
            ("variant", text("fixed")),
            ("strict", Value::Bool(true)),
            ("latency", ms(100)),
            (
                "amount",
                Value::Money(WireMoney::new(500, CurrencyCode::new("JPY").unwrap())),
            ),
            ("fee", Value::Rate(WireRate::new("0").unwrap())),
        ]),
    )
    .unwrap();
    assert_eq!(p.choice("variant").unwrap(), "fixed");
    assert!(p.flag("strict").unwrap());
    assert_eq!(p.quantity("latency").unwrap(), 100);
    assert_eq!(p.money("amount").unwrap().currency().code().as_str(), "JPY");
    assert_eq!(p.rate("fee").unwrap().units(), 0);
}

#[test]
fn bad_values_name_the_parameter_and_the_problem() {
    let check = |entries: &[(&str, Value)]| Params::resolve(SPECS, &given(entries)).err();
    assert_eq!(
        check(&[("variant", text("other"))]),
        Some(param_err(0, ParamProblem::NotAnOption))
    );
    assert_eq!(
        check(&[("strict", text("yes"))]),
        Some(param_err(1, ParamProblem::WrongType))
    );
    assert_eq!(
        check(&[("latency", ms(0))]),
        Some(param_err(2, ParamProblem::OutOfRange))
    );
    assert_eq!(
        check(&[(
            "latency",
            Value::Quantity(Quantity {
                qty: 5,
                unit: slug("seconds"),
            })
        )]),
        Some(param_err(2, ParamProblem::WrongUnit))
    );
    assert_eq!(
        check(&[(
            "amount",
            Value::Money(WireMoney::new(5, CurrencyCode::new("PHP").unwrap()))
        )]),
        Some(param_err(3, ParamProblem::WrongUnit))
    );
    assert_eq!(
        check(&[("fee", Value::Rate(WireRate::new("1.5").unwrap()))]),
        Some(param_err(4, ParamProblem::OutOfRange))
    );
    assert_eq!(
        check(&[("latency", ms(5)), ("zzz", Value::Null)]),
        Some(param_err(1, ParamProblem::Unknown))
    );
}

#[test]
fn reading_an_undeclared_parameter_is_an_error() {
    let p = Params::defaults(SPECS).unwrap();
    assert_eq!(p.choice("colour"), Err(Error::UndeclaredParam));
    assert_eq!(p.money("variant"), Err(Error::UndeclaredParam));
}

#[test]
fn bad_declarations_are_model_defects() {
    let bad = |kind| Params::defaults(&[ParamSpec { name: "x", kind }]).err();
    let defect = Some(param_err(0, ParamProblem::BadDeclaration));
    assert_eq!(
        bad(ParamKind::Choice {
            options: &["a"],
            default: "b"
        }),
        defect
    );
    assert_eq!(
        bad(ParamKind::Quantity {
            unit: "ms",
            min: 1,
            max: 2,
            default: 3
        }),
        defect
    );
    assert_eq!(
        bad(ParamKind::Money {
            currencies: &[],
            min: 0,
            max: 1,
            default: 0
        }),
        defect
    );
    assert_eq!(
        Params::defaults(&[
            ParamSpec {
                name: "x",
                kind: ParamKind::Flag { default: true }
            },
            ParamSpec {
                name: "x",
                kind: ParamKind::Flag { default: true }
            },
        ])
        .err(),
        Some(param_err(1, ParamProblem::BadDeclaration))
    );
    assert_eq!(
        Params::defaults(&[ParamSpec {
            name: "Not a slug",
            kind: ParamKind::Flag { default: true }
        }])
        .err(),
        defect
    );
}

// ---------------------------------------------------------------- a probe model

/// What the probe does on each step, chosen by the test.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Plan {
    /// Ping the sink twice; the sink posts one balanced entry per ping.
    Ping,
    /// Post an entry with only a debit: the ledger stops balancing.
    Unbalanced,
    /// Fill the table past four rows.
    Overfill,
    /// Record a marker the model never declared.
    StrayMarker,
}

#[derive(Debug)]
struct Probe {
    plan: Plan,
    invariants: usize,
    checks: Rc<Cell<u32>>,
}

#[derive(Debug)]
struct ProbeState {
    journal: Journal,
    table: Table,
    status: Status,
}

impl Ledger for ProbeState {
    fn postings(&self) -> &[sim_core::invariant::Posting] {
        self.journal.postings()
    }
}

/// Counts how often the run loop evaluates it, and always holds.
struct Counted(Slug, Rc<Cell<u32>>);

impl Invariant<ProbeState> for Counted {
    fn id(&self) -> &Slug {
        &self.0
    }
    fn check(&self, _: &ProbeState) -> Result<Outcome, Error> {
        self.1.set(self.1.get() + 1);
        Outcome::new(eur(0), eur(0))
    }
}

/// Always holds; for models whose state has no money facts.
struct Always;

impl<S> Invariant<S> for Always {
    fn id(&self) -> &Slug {
        static ID: std::sync::OnceLock<Slug> = std::sync::OnceLock::new();
        ID.get_or_init(|| slug("always"))
    }
    fn check(&self, _: &S) -> Result<Outcome, Error> {
        Outcome::new(eur(0), eur(0))
    }
}

impl Model for Probe {
    type State = ProbeState;
    type Msg = u8;

    fn id(&self) -> &'static str {
        "probe"
    }
    fn params(&self) -> &[ParamSpec] {
        SPECS
    }
    fn markers(&self) -> &[&str] {
        &["start", "posted"]
    }
    fn supported_faults(&self) -> &[FaultKind] {
        &[FaultKind::Duplicate]
    }
    fn actors(&self, _: &Params) -> Result<Vec<Actor>, Error> {
        Ok(vec![actor("source", "client")?, actor("sink", "ledger")?])
    }
    fn edges(&self, _: &Params) -> Result<Vec<Edge>, Error> {
        Ok(vec![edge("ping", "source", "sink")?])
    }
    fn invariants(&self, _: &Params) -> Result<Vec<Box<dyn Invariant<ProbeState>>>, Error> {
        let mut all: Vec<Box<dyn Invariant<ProbeState>>> = vec![
            Box::new(Counted(slug("counted"), Rc::clone(&self.checks))),
            Box::new(DebitsEqualCredits::new(Currency::from_code("EUR")?)?),
        ];
        all.truncate(self.invariants);
        Ok(all)
    }
    fn init(&self, params: &Params, ctx: &mut Ctx<u8>) -> Result<ProbeState, Error> {
        let latency = params.duration("latency")?;
        let start = ctx.marker("start")?;
        for n in 0..2 {
            let on_send = if n == 0 {
                start.clone()
            } else {
                Annotations::NONE
            };
            ctx.send(
                Message::new(EdgeId::new("ping")?, slug("ping"), n)
                    .latency(latency)
                    .amount(eur(100))
                    .on_send(on_send),
            )?;
        }
        Ok(ProbeState {
            journal: Journal::new(sim_core::ActorId::new("sink")?),
            table: Table::new(sim_core::ActorId::new("sink")?, "rows")?,
            status: Status::new(sim_core::ActorId::new("sink")?, "idle")?,
        })
    }
    fn handle(
        &self,
        state: &mut ProbeState,
        next: Next<u8>,
        ctx: &mut Ctx<u8>,
    ) -> Result<(), Error> {
        let Next::Delivered(d) = next else {
            return Ok(());
        };
        state.status.set(ctx, "processing", Annotations::NONE)?;
        match self.plan {
            Plan::Ping => {
                let posted = ctx.marker("posted")?;
                state.journal.post(
                    ctx,
                    "tr-1",
                    &[
                        Leg::credit("merchant", eur(100))?,
                        Leg::debit("customer", eur(100))?,
                    ],
                    posted,
                )?;
            }
            Plan::Unbalanced => {
                state.journal.post(
                    ctx,
                    "tr-1",
                    &[Leg::debit("customer", eur(100))?],
                    Annotations::NONE,
                )?;
            }
            Plan::Overfill => {
                for n in 0..=MAX_VISIBLE_ROWS {
                    let key = std::format!("{}-{n}", d.msg);
                    state
                        .table
                        .insert(ctx, &key, Fields::new(), Annotations::NONE)?;
                }
            }
            Plan::StrayMarker => {
                ctx.record_marker(None, "not-declared")?;
            }
        }
        state.status.set(ctx, "done", Annotations::NONE)?;
        Ok(())
    }
}

fn probe(plan: Plan) -> Probe {
    Probe {
        plan,
        invariants: 2,
        checks: Rc::new(Cell::new(0)),
    }
}

fn request() -> Request {
    Request::new(slug("probe"), 7)
}

#[test]
fn the_run_loop_evaluates_after_setup_and_after_every_handled_event() {
    let p = probe(Plan::Ping);
    let f = model::run(&p, &request()).unwrap();
    // Once after `init`, once after each of the two deliveries.
    assert_eq!(p.checks.get(), 3);
    let t = &f.run.trace;
    let kinds: Vec<Kind> = t.events().iter().map(|e| e.payload.kind()).collect();
    // Both invariants are recorded on the first evaluation, before anything is delivered;
    // after that `counted` never changes and `debits-equal-credits` changes once (0 to 100).
    assert_eq!(
        kinds,
        [
            Kind::Send,
            Kind::Send,
            Kind::Invariant,
            Kind::Invariant,
            Kind::Receive,
            Kind::State,
            Kind::PostEntry,
            Kind::PostEntry,
            Kind::State,
            Kind::Invariant,
            Kind::Receive,
            Kind::State,
            Kind::PostEntry,
            Kind::PostEntry,
            Kind::State,
            Kind::Invariant,
        ]
    );
    assert_eq!(t.header().model.as_str(), "probe");
    assert_eq!(t.header().scenario.as_str(), "probe");
    assert_eq!(t.actors().len(), 2);
}

#[test]
fn journal_entries_post_debits_first_as_one_group() {
    let f = model::run(&probe(Plan::Ping), &request()).unwrap();
    let posts: Vec<_> = f
        .run
        .trace
        .events()
        .iter()
        .filter(|e| e.payload.kind() == Kind::PostEntry)
        .collect();
    let sides: Vec<Side> = posts
        .iter()
        .map(|e| match &e.payload {
            Payload::PostEntry(p) => p.side,
            _ => unreachable!(),
        })
        .collect();
    // Given credit first, recorded debit first.
    assert_eq!(sides, [Side::Dr, Side::Cr, Side::Dr, Side::Cr]);
    assert_eq!(posts[0].annotations.marker, Some(slug("posted")));
    assert_eq!(posts[1].annotations.marker, None);
    assert_eq!(posts[2].annotations.marker, None);
    assert_eq!(posts[0].annotations.concurrent, Some(slug("entry-e1")));
    assert_eq!(posts[3].annotations.concurrent, Some(slug("entry-e2")));
    assert_eq!(f.state.journal.entries(), 2);
    assert_eq!(f.state.journal.postings().len(), 4);
    assert_eq!(f.state.status.get(), "done");
}

#[test]
fn an_unbalanced_entry_is_recorded_and_caught_by_the_invariant() {
    let f = model::run(&probe(Plan::Unbalanced), &request()).unwrap();
    let last = f
        .run
        .trace
        .events()
        .iter()
        .rev()
        .find_map(|e| match &e.payload {
            Payload::Invariant(p) if p.id.as_str() == "debits-equal-credits" => Some(p.clone()),
            _ => None,
        })
        .unwrap();
    assert_eq!((last.measured.value(), last.expected.value()), (200, 0));
    // A one-line entry has no concurrent group (a group needs two events).
    assert!(
        f.run
            .trace
            .events()
            .iter()
            .filter(|e| e.payload.kind() == Kind::PostEntry)
            .all(|e| e.annotations.concurrent.is_none())
    );
}

#[test]
fn a_visible_table_holds_at_most_four_rows() {
    assert_eq!(
        model::run(&probe(Plan::Overfill), &request()).err(),
        Some(Error::TableFull)
    );
}

#[test]
fn a_marker_must_be_declared() {
    assert_eq!(
        model::run(&probe(Plan::StrayMarker), &request()).err(),
        Some(Error::UndeclaredMarker)
    );
}

#[test]
fn the_model_declares_one_to_four_invariants() {
    let mut p = probe(Plan::Ping);
    p.invariants = 0;
    assert_eq!(
        model::run(&p, &request()).err(),
        Some(Error::InvariantCount)
    );
}

#[test]
fn the_fault_plan_is_checked_against_the_supported_faults() {
    let mut r = request();
    let mut params = Fields::new();
    params.insert(slug("after"), ms(5)).unwrap();
    r.faults
        .push(FaultEcho {
            id: slug("twice"),
            kind: slug("duplicate"),
            target: slug("ping"),
            params: Some(params),
        })
        .unwrap();
    let f = model::run(&probe(Plan::Ping), &r).unwrap();
    assert_eq!(f.run.trace.faults().len(), 1);
    assert_eq!(f.run.faults.outcomes[0].effects, 1);
    // A duplicated ping is a third delivery, so a third entry.
    assert_eq!(f.state.journal.entries(), 3);

    r.faults
        .push(FaultEcho {
            id: slug("lose"),
            kind: slug("drop"),
            target: slug("ping"),
            params: None,
        })
        .unwrap();
    assert!(matches!(
        model::run(&probe(Plan::Ping), &r),
        Err(Error::Fault(_))
    ));
}

#[test]
fn a_request_parameter_reaches_the_model() {
    let mut r = request();
    r.params.insert(slug("latency"), ms(25)).unwrap();
    let f = model::run(&probe(Plan::Ping), &r).unwrap();
    let first_receive = f
        .run
        .trace
        .events()
        .iter()
        .find(|e| e.payload.kind() == Kind::Receive)
        .unwrap();
    assert_eq!(first_receive.t.as_millis(), 25);
}

#[test]
fn ctx_marker_hands_each_marker_out_once() {
    // Exercised through a tiny model whose init asks for `start` twice.
    struct Twice;
    impl Model for Twice {
        type State = Pair;
        type Msg = u8;
        fn id(&self) -> &'static str {
            "twice"
        }
        fn params(&self) -> &[ParamSpec] {
            &[]
        }
        fn markers(&self) -> &[&str] {
            &["start"]
        }
        fn supported_faults(&self) -> &[FaultKind] {
            &[]
        }
        fn actors(&self, _: &Params) -> Result<Vec<Actor>, Error> {
            Ok(vec![actor("a", "client")?])
        }
        fn edges(&self, _: &Params) -> Result<Vec<Edge>, Error> {
            Ok(vec![])
        }
        fn invariants(&self, _: &Params) -> Result<Vec<Box<dyn Invariant<Self::State>>>, Error> {
            Ok(vec![Box::new(Always)])
        }
        fn init(&self, _: &Params, ctx: &mut Ctx<u8>) -> Result<Self::State, Error> {
            let first = ctx.marker("start")?;
            let second = ctx.marker("start")?;
            assert!(!ctx.record_marker(None, "start")?);
            Ok(Pair(first, second))
        }
        fn handle(&self, _: &mut Self::State, _: Next<u8>, _: &mut Ctx<u8>) -> Result<(), Error> {
            Ok(())
        }
    }
    #[derive(Debug)]
    struct Pair(Annotations, Annotations);
    let f = model::run(&Twice, &request()).unwrap();
    assert_eq!(f.state.0, Annotations::marker(slug("start")));
    assert_eq!(f.state.1, Annotations::NONE);
}

#[test]
fn table_updates_record_only_changed_fields() {
    // Driven through the probe's types directly: a table update with no change records
    // nothing and returns false.
    struct Rows;
    impl Model for Rows {
        type State = Table;
        type Msg = u8;
        fn id(&self) -> &'static str {
            "rows"
        }
        fn params(&self) -> &[ParamSpec] {
            &[]
        }
        fn markers(&self) -> &[&str] {
            &[]
        }
        fn supported_faults(&self) -> &[FaultKind] {
            &[]
        }
        fn actors(&self, _: &Params) -> Result<Vec<Actor>, Error> {
            Ok(vec![actor("db", "store")?])
        }
        fn edges(&self, _: &Params) -> Result<Vec<Edge>, Error> {
            Ok(vec![])
        }
        fn invariants(&self, _: &Params) -> Result<Vec<Box<dyn Invariant<Table>>>, Error> {
            Ok(vec![Box::new(Always)])
        }
        fn init(&self, _: &Params, ctx: &mut Ctx<u8>) -> Result<Table, Error> {
            let mut t = Table::new(sim_core::ActorId::new("db")?, "keys")?;
            let mut row = Fields::new();
            row.insert(slug("status"), text("pending"))?;
            t.insert(ctx, "k-1", row.clone(), Annotations::NONE)?;
            assert_eq!(
                t.insert(ctx, "k-1", row, Annotations::NONE),
                Err(Error::DuplicateRow)
            );
            assert!(!t.update(
                ctx,
                "k-1",
                &[("status", text("pending"))],
                Annotations::NONE
            )?);
            assert!(t.update(
                ctx,
                "k-1",
                &[("status", text("done")), ("note", text("ok"))],
                Annotations::NONE
            )?);
            assert_eq!(
                t.update(ctx, "k-2", &[("status", text("done"))], Annotations::NONE),
                Err(Error::UnknownRow)
            );
            Ok(t)
        }
        fn handle(&self, _: &mut Table, _: Next<u8>, _: &mut Ctx<u8>) -> Result<(), Error> {
            Ok(())
        }
    }
    let f = model::run(&Rows, &request()).unwrap();
    let updates: Vec<_> = f
        .run
        .trace
        .events()
        .iter()
        .filter_map(|e| match &e.payload {
            Payload::RowUpdate(p) => Some(p),
            _ => None,
        })
        .collect();
    assert_eq!(updates.len(), 1);
    let fields: Vec<(&str, &Value, &Value)> = updates[0]
        .changes
        .iter()
        .map(|c| (c.field.as_str(), &c.from, &c.to))
        .collect();
    assert_eq!(
        fields,
        [
            ("status", &text("pending"), &text("done")),
            ("note", &Value::Null, &text("ok"))
        ]
    );
    assert_eq!(
        f.state.get("k-1").unwrap().get(&slug("status")),
        Some(&text("done"))
    );
}

// ---------------------------------------------------------------- a hop of 0 ms

/// At 5 ms, `a` sets a timer of 0 ms and sends one control message and one message, each with no
/// latency.
struct NoDelay;

const NO_DELAY_LOG: [&str; 4] = ["first", "queued", "control", "plain"];

impl Model for NoDelay {
    type State = Vec<(u64, &'static str)>;
    type Msg = &'static str;

    fn id(&self) -> &'static str {
        "no-delay"
    }
    fn params(&self) -> &[ParamSpec] {
        &[]
    }
    fn markers(&self) -> &[&str] {
        &[]
    }
    fn supported_faults(&self) -> &[FaultKind] {
        &[]
    }
    fn actors(&self, _: &Params) -> Result<Vec<Actor>, Error> {
        Ok(vec![actor("a", "service")?, actor("b", "service")?])
    }
    fn edges(&self, _: &Params) -> Result<Vec<Edge>, Error> {
        Ok(vec![edge("a-to-b", "a", "b")?])
    }
    fn invariants(&self, _: &Params) -> Result<Vec<Box<dyn Invariant<Self::State>>>, Error> {
        Ok(vec![Box::new(Quiet(slug("quiet")))])
    }
    fn init(&self, _: &Params, ctx: &mut Ctx<Self::Msg>) -> Result<Self::State, Error> {
        ctx.set_timer(slug("a").into(), Duration::from_millis(5)?, "first")?;
        Ok(Vec::new())
    }
    fn handle(
        &self,
        state: &mut Self::State,
        next: Next<Self::Msg>,
        ctx: &mut Ctx<Self::Msg>,
    ) -> Result<(), Error> {
        let data = match next {
            Next::Woke(w) => w.data,
            Next::Delivered(d) => d.data,
            _ => return Ok(()),
        };
        state.push((ctx.now().as_millis(), data));
        if data == "first" {
            ctx.set_timer(slug("a").into(), Duration::ZERO, "queued")?;
            let message = |op, data| Message::new(EdgeId::new("a-to-b").unwrap(), slug(op), data);
            ctx.send(message("control", "control").control())?;
            ctx.send(message("plain", "plain"))?;
        }
        Ok(())
    }
}

/// An invariant that always holds: a model must have one.
struct Quiet(Slug);

impl<S> Invariant<S> for Quiet {
    fn id(&self) -> &Slug {
        &self.0
    }
    fn check(&self, _: &S) -> Result<Outcome, Error> {
        Outcome::quantity(0, 0, slug("faults"))
    }
}

/// A message with a latency of 0 ms arrives at the time of its `send`, after what was in the queue
/// for that time. A control message has an id of its own series.
#[test]
fn a_hop_of_no_time_arrives_after_what_was_queued() {
    let done = model::run(&NoDelay, &Request::new(slug("test"), 7)).unwrap();
    assert_eq!(done.state, NO_DELAY_LOG.map(|what| (5, what)));
    let hops: Vec<(u64, Kind, String)> = done
        .run
        .trace
        .events()
        .iter()
        .filter_map(|e| match &e.payload {
            Payload::Send(p) => Some((e.t.as_millis(), Kind::Send, p.msg.as_str().to_owned())),
            Payload::Receive(p) => {
                Some((e.t.as_millis(), Kind::Receive, p.msg.as_str().to_owned()))
            }
            _ => None,
        })
        .collect();
    let hop = |kind, id: &str| (5, kind, id.to_owned());
    assert_eq!(
        hops,
        [
            hop(Kind::Send, "c1"),
            hop(Kind::Send, "m1"),
            hop(Kind::Receive, "c1"),
            hop(Kind::Receive, "m1"),
        ]
    );
}
