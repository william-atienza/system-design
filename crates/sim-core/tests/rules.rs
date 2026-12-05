//! Each contract rule the recorder and engine enforce, one failing case per rule.
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    reason = "test code: a failure should stop the test"
)]

use sim_core::trace::{
    Actor, Amount, Annotations, Bound, Change, CurrencyCode, DropPayload, DropReason, Edge,
    FaultEcho, Fields, Header, InvariantPayload, InvariantStatus, Kind, Payload, Quantity,
    ReceivePayload, Recorder, RowUpdatePayload, SendPayload, StatePayload, TimeoutPayload, Value,
    WireMoney, WireRate,
};
use sim_core::{
    ActorId, Config, Duration, EdgeId, Engine, Error, MsgId, Next, Outgoing, Slug, Text, Time,
};

fn slug(s: &str) -> Slug {
    Slug::new(s).unwrap()
}
fn actor(s: &str) -> ActorId {
    ActorId::new(s).unwrap()
}
fn edge(s: &str) -> EdgeId {
    EdgeId::new(s).unwrap()
}
fn msg(s: &str) -> MsgId {
    MsgId::new(s).unwrap()
}
fn ms(n: u64) -> Duration {
    Duration::from_millis(n).unwrap()
}
fn at(n: u64) -> Time {
    Time::from_millis(n).unwrap()
}
fn eur(minor: i128) -> WireMoney {
    WireMoney::new(minor, CurrencyCode::new("EUR").unwrap())
}

fn recorder() -> Recorder {
    let mut r = Recorder::new(
        Header {
            model: slug("toy"),
            scenario: slug("rules"),
            seed: 1,
        },
        100,
    )
    .unwrap();
    for id in ["client", "api"] {
        r.declare_actor(Actor {
            id: actor(id),
            kind: slug("service"),
        })
        .unwrap();
    }
    r.declare_edge(Edge {
        id: edge("c2a"),
        from: actor("client"),
        to: actor("api"),
    })
    .unwrap();
    r
}

fn send(r: &mut Recorder, t: u64, id: &str) -> Result<u32, Error> {
    r.record(
        at(t),
        Some(actor("client")),
        Some(edge("c2a")),
        Annotations::NONE,
        Payload::Send(SendPayload::new(msg(id), slug("pay"))),
    )
}

fn receive(r: &mut Recorder, id: &str, duplicate: bool) -> Result<u32, Error> {
    r.record(
        at(10),
        Some(actor("api")),
        Some(edge("c2a")),
        Annotations::NONE,
        Payload::Receive(ReceivePayload {
            msg: msg(id),
            delayed_by: None,
            duplicate,
            reordered: false,
        }),
    )
}

fn engine() -> Engine<u8> {
    let mut e = Engine::new(Config::new(slug("toy"), slug("rules"), 7)).unwrap();
    e.declare_actor(actor("client"), slug("client")).unwrap();
    e.declare_actor(actor("api"), slug("service")).unwrap();
    e.declare_edge(edge("c2a"), actor("client"), actor("api"))
        .unwrap();
    e
}

fn outgoing(id: &str, latency: u64) -> Outgoing<u8> {
    Outgoing {
        actor: actor("client"),
        edge: edge("c2a"),
        payload: SendPayload::new(msg(id), slug("pay")),
        latency: ms(latency),
        on_send: Annotations::NONE,
        on_receive: Annotations::NONE,
        data: 0,
    }
}

#[test]
fn declarations() {
    let mut r = recorder();
    let dup = Actor {
        id: actor("api"),
        kind: slug("service"),
    };
    assert_eq!(r.declare_actor(dup), Err(Error::DuplicateId));
    let clash = Actor {
        id: actor("c2a"),
        kind: slug("service"),
    };
    assert_eq!(r.declare_actor(clash), Err(Error::DuplicateId));
    let dangling = Edge {
        id: edge("x"),
        from: actor("client"),
        to: actor("nobody"),
    };
    assert_eq!(r.declare_edge(dangling), Err(Error::UnknownActor));
    let fault = |target: &str| FaultEcho {
        id: slug("f1"),
        kind: slug("drop"),
        target: slug(target),
        params: None,
    };
    assert_eq!(r.declare_fault(fault("nowhere")), Err(Error::UnknownTarget));
    r.declare_fault(fault("c2a")).unwrap();
    assert_eq!(r.declare_fault(fault("api")), Err(Error::DuplicateId));
}

#[test]
fn actor_and_edge_limits() {
    let mut r = Recorder::new(
        Header {
            model: slug("toy"),
            scenario: slug("limits"),
            seed: 0,
        },
        10,
    )
    .unwrap();
    for n in 0..64 {
        r.declare_actor(Actor {
            id: actor(&format!("a{n}")),
            kind: slug("service"),
        })
        .unwrap();
    }
    let extra = Actor {
        id: actor("a64"),
        kind: slug("service"),
    };
    assert_eq!(r.declare_actor(extra), Err(Error::TooMany));
}

#[test]
fn send_rules() {
    let mut r = recorder();
    send(&mut r, 0, "m1").unwrap();
    assert_eq!(send(&mut r, 1, "m1"), Err(Error::DuplicateMessage));
    let wrong = r.record(
        at(1),
        Some(actor("api")),
        Some(edge("c2a")),
        Annotations::NONE,
        Payload::Send(SendPayload::new(msg("m2"), slug("pay"))),
    );
    assert_eq!(wrong, Err(Error::WrongSender));
    let mut copy = SendPayload::new(msg("m3"), slug("pay"));
    copy.duplicate_of = Some(msg("m9"));
    let orphan = r.record(
        at(1),
        Some(actor("client")),
        Some(edge("c2a")),
        Annotations::NONE,
        Payload::Send(copy),
    );
    assert_eq!(orphan, Err(Error::UnknownMessage));
    let mut bad_attempt = SendPayload::new(msg("m4"), slug("pay"));
    bad_attempt.attempt = Some(0);
    let shaped = r.record(
        at(1),
        Some(actor("client")),
        Some(edge("c2a")),
        Annotations::NONE,
        Payload::Send(bad_attempt),
    );
    assert_eq!(shaped, Err(Error::Shape(Kind::Send)));
}

#[test]
fn receive_rules() {
    let mut r = recorder();
    assert_eq!(receive(&mut r, "m1", false), Err(Error::UnknownMessage));
    send(&mut r, 0, "m1").unwrap();
    let wrong = r.record(
        at(10),
        Some(actor("client")),
        Some(edge("c2a")),
        Annotations::NONE,
        Payload::Receive(ReceivePayload {
            msg: msg("m1"),
            delayed_by: None,
            duplicate: false,
            reordered: false,
        }),
    );
    assert_eq!(wrong, Err(Error::WrongReceiver));
    receive(&mut r, "m1", false).unwrap();
    assert_eq!(receive(&mut r, "m1", false), Err(Error::AlreadyReceived));
    receive(&mut r, "m1", true).unwrap();

    // A first delivery may carry `duplicate: true` only for a copy a fault made.
    send(&mut r, 10, "m2").unwrap();
    assert_eq!(
        receive(&mut r, "m2", true),
        Err(Error::DuplicateFlagOnOriginal)
    );
    receive(&mut r, "m2", false).unwrap();
    let mut copy = SendPayload::new(msg("m3"), slug("pay"));
    copy.duplicate_of = Some(msg("m2"));
    r.record(
        at(10),
        Some(actor("client")),
        Some(edge("c2a")),
        Annotations::NONE,
        Payload::Send(copy),
    )
    .unwrap();
    receive(&mut r, "m3", true).unwrap();
    // A copy's first delivery without the flag is also valid; the engine always sets it.
    let mut plain = SendPayload::new(msg("m4"), slug("pay"));
    plain.duplicate_of = Some(msg("m2"));
    r.record(
        at(10),
        Some(actor("client")),
        Some(edge("c2a")),
        Annotations::NONE,
        Payload::Send(plain),
    )
    .unwrap();
    receive(&mut r, "m4", false).unwrap();
}

#[test]
fn drop_and_timeout_rules() {
    let mut r = recorder();
    r.declare_edge(Edge {
        id: edge("a2c"),
        from: actor("api"),
        to: actor("client"),
    })
    .unwrap();
    send(&mut r, 0, "m1").unwrap();
    let wrong_edge = r.record(
        at(1),
        None,
        Some(edge("a2c")),
        Annotations::NONE,
        Payload::Drop(DropPayload {
            msg: msg("m1"),
            reason: DropReason::Fault,
        }),
    );
    assert_eq!(wrong_edge, Err(Error::WrongEdge));
    let timeout = |m: &str| {
        Payload::Timeout(TimeoutPayload {
            msg: msg(m),
            after: ms(5),
        })
    };
    assert_eq!(
        r.record(
            at(5),
            Some(actor("client")),
            None,
            Annotations::NONE,
            timeout("m7")
        ),
        Err(Error::UnknownMessage)
    );
    r.record(
        at(5),
        Some(actor("client")),
        None,
        Annotations::NONE,
        timeout("m1"),
    )
    .unwrap();
}

#[test]
fn shape_rules() {
    let mut r = recorder();
    // A marker event needs a marker.
    assert_eq!(
        r.record(at(0), None, None, Annotations::NONE, Payload::Marker),
        Err(Error::Shape(Kind::Marker))
    );
    // A state event needs an actor and has no edge.
    let state = || {
        Payload::State(StatePayload {
            from: slug("idle"),
            to: slug("busy"),
            caused_by_fault: false,
            reference: None,
            key: None,
        })
    };
    assert_eq!(
        r.record(at(0), None, None, Annotations::NONE, state()),
        Err(Error::Shape(Kind::State))
    );
    assert_eq!(
        r.record(
            at(0),
            Some(actor("api")),
            Some(edge("c2a")),
            Annotations::NONE,
            state()
        ),
        Err(Error::Shape(Kind::State))
    );
    assert_eq!(
        r.record(
            at(0),
            Some(actor("ghost")),
            None,
            Annotations::NONE,
            state()
        ),
        Err(Error::UnknownActor)
    );
    // A row update has one to 32 changes.
    let update = |n: usize| {
        Payload::RowUpdate(RowUpdatePayload {
            table: slug("keys"),
            key: Text::new("k1").unwrap(),
            changes: (0..n)
                .map(|i| Change {
                    field: slug(&format!("f{i}")),
                    from: Value::Null,
                    to: Value::Bool(true),
                })
                .collect(),
        })
    };
    for n in [0, 33] {
        assert_eq!(
            r.record(
                at(0),
                Some(actor("api")),
                None,
                Annotations::NONE,
                update(n)
            ),
            Err(Error::Shape(Kind::RowUpdate))
        );
    }
    r.record(
        at(0),
        Some(actor("api")),
        None,
        Annotations::NONE,
        update(32),
    )
    .unwrap();
}

#[test]
fn time_markers_and_groups() {
    let mut r = recorder();
    let mark = |m: &str| Annotations::marker(slug(m));
    r.record(at(10), None, None, mark("intro"), Payload::Marker)
        .unwrap();
    assert_eq!(
        r.record(at(9), None, None, mark("later"), Payload::Marker),
        Err(Error::TimeWentBackwards)
    );
    assert_eq!(
        r.record(at(10), None, None, mark("intro"), Payload::Marker),
        Err(Error::DuplicateMarker)
    );
    let group = Annotations {
        concurrent: Some(slug("g")),
        marker: Some(slug("one")),
    };
    r.record(at(10), None, None, group, Payload::Marker)
        .unwrap();
    assert_eq!(r.clone().finish(), Err(Error::LoneConcurrent));
    let second = Annotations {
        concurrent: Some(slug("g")),
        marker: Some(slug("two")),
    };
    r.record(at(10), None, None, second, Payload::Marker)
        .unwrap();
    assert_eq!(r.finish().unwrap().events().len(), 3);
}

#[test]
fn invariant_rules() {
    let p = InvariantPayload::check(slug("balanced"), eur(120), eur(100)).unwrap();
    assert_eq!(p.status, InvariantStatus::Violated);
    assert_eq!(p.discrepancy, eur(20));
    let usd = WireMoney::new(100, CurrencyCode::new("USD").unwrap());
    assert_eq!(
        InvariantPayload::check(slug("balanced"), eur(100), usd),
        Err(Error::CurrencyMismatch)
    );
    assert_eq!(
        InvariantPayload::check(slug("balanced"), eur(i128::MIN), eur(1)),
        Err(Error::InvariantArithmetic)
    );
    let mut r = recorder();
    let mut lie = InvariantPayload::check(slug("balanced"), eur(100), eur(100)).unwrap();
    lie.status = InvariantStatus::Violated;
    assert_eq!(
        r.record(
            at(0),
            None,
            None,
            Annotations::NONE,
            Payload::Invariant(lie)
        ),
        Err(Error::InvariantArithmetic)
    );
}

fn qms(n: i128) -> Quantity {
    Quantity::new(n, slug("milliseconds"))
}

/// Contract 1.1 (issue #156): `invariant` amounts may be quantities with a unit.
#[test]
fn invariant_quantity_amounts() {
    let p = InvariantPayload::check(slug("answer-latency"), qms(110), qms(500)).unwrap();
    assert_eq!(p.status, InvariantStatus::Violated);
    assert_eq!(p.discrepancy, Amount::Quantity(qms(-390)));
    assert!(p.is_quantity());
    let held = InvariantPayload::check(slug("answer-latency"), qms(0), qms(0)).unwrap();
    assert_eq!(held.status, InvariantStatus::Holds);
    assert_eq!(held.discrepancy, Amount::Quantity(qms(0)));
    // Money never meets a quantity, and two units never mix.
    assert_eq!(
        InvariantPayload::check(slug("answer-latency"), qms(1), eur(1)),
        Err(Error::UnitMismatch)
    );
    let seconds = Quantity::new(1, slug("seconds"));
    assert_eq!(
        InvariantPayload::check(slug("answer-latency"), qms(1), seconds.clone()),
        Err(Error::UnitMismatch)
    );
    assert_eq!(
        InvariantPayload::check(slug("answer-latency"), qms(i128::MIN), qms(1)),
        Err(Error::InvariantArithmetic)
    );
    // The recorder checks the same rules on a payload built by hand.
    let mut r = recorder();
    let mut mixed = p.clone();
    mixed.expected = Amount::Quantity(seconds);
    assert_eq!(
        r.record(
            at(0),
            None,
            None,
            Annotations::NONE,
            Payload::Invariant(mixed)
        ),
        Err(Error::UnitMismatch)
    );
    let mut half_money = p.clone();
    half_money.discrepancy = Amount::Money(eur(-390));
    assert_eq!(
        r.record(
            at(0),
            None,
            None,
            Annotations::NONE,
            Payload::Invariant(half_money)
        ),
        Err(Error::UnitMismatch)
    );
    let mut lie = p.clone();
    lie.discrepancy = Amount::Quantity(qms(390));
    assert_eq!(
        r.record(
            at(0),
            None,
            None,
            Annotations::NONE,
            Payload::Invariant(lie)
        ),
        Err(Error::InvariantArithmetic)
    );
    r.record(at(0), None, None, Annotations::NONE, Payload::Invariant(p))
        .unwrap();
}

/// A trace says 1.0 unless it uses a 1.1 addition, so traces without one stay byte-identical.
#[test]
fn a_trace_carries_the_lowest_version_it_needs() {
    assert_eq!(sim_core::trace::SCHEMA_VERSION, (1, 2));
    let mut money_only = recorder();
    let check = InvariantPayload::check(slug("balanced"), eur(100), eur(100)).unwrap();
    money_only
        .record(
            at(0),
            None,
            None,
            Annotations::NONE,
            Payload::Invariant(check),
        )
        .unwrap();
    assert_eq!(money_only.finish().unwrap().schema_version(), (1, 0));
    assert_eq!(recorder().finish().unwrap().schema_version(), (1, 0));
    let mut with_quantity = recorder();
    let check = InvariantPayload::check(slug("answer-latency"), qms(0), qms(0)).unwrap();
    with_quantity
        .record(
            at(0),
            None,
            None,
            Annotations::NONE,
            Payload::Invariant(check),
        )
        .unwrap();
    assert_eq!(with_quantity.finish().unwrap().schema_version(), (1, 1));
    let mut with_bound = recorder();
    let check =
        InvariantPayload::check_bound(slug("answer-latency"), Bound::AtMost, qms(0), qms(500))
            .unwrap();
    with_bound
        .record(
            at(0),
            None,
            None,
            Annotations::NONE,
            Payload::Invariant(check),
        )
        .unwrap();
    assert_eq!(with_bound.finish().unwrap().schema_version(), (1, 2));
}

/// Contract 1.2 (issue #156): an at-most bound on a quantity holds while `measured <=
/// expected`, and its discrepancy is the overrun. Money keeps the equality rule.
#[test]
fn invariant_at_most_bound() {
    let at_most =
        |m: Quantity, e: Amount| InvariantPayload::check_bound(slug("reply"), Bound::AtMost, m, e);
    let within = at_most(qms(110), qms(500).into()).unwrap();
    assert_eq!(within.status, InvariantStatus::Holds);
    assert_eq!(within.discrepancy, Amount::Quantity(qms(0)));
    assert!(within.has_bound());
    let on_the_line = at_most(qms(500), qms(500).into()).unwrap();
    assert_eq!(on_the_line.status, InvariantStatus::Holds);
    let over = at_most(qms(530), qms(500).into()).unwrap();
    assert_eq!(over.status, InvariantStatus::Violated);
    assert_eq!(over.discrepancy, Amount::Quantity(qms(30)));
    assert_eq!(at_most(qms(1), eur(1).into()), Err(Error::UnitMismatch));
    assert_eq!(
        InvariantPayload::check_bound(slug("reply"), Bound::AtMost, eur(1), eur(2)),
        Err(Error::BoundOnMoney)
    );
    assert_eq!(
        at_most(qms(i128::MIN), qms(1).into()),
        Err(Error::InvariantArithmetic)
    );
    // The default bound is the 1.0 rule and leaves the debug text as it was.
    let exact = InvariantPayload::check(slug("reply"), qms(110), qms(500)).unwrap();
    assert_eq!(exact.bound, Bound::Exact);
    assert!(!format!("{exact:?}").contains("bound"));
    assert!(format!("{within:?}").contains("bound: AtMost"));
    // The recorder checks the same rules on a payload built by hand.
    let mut r = recorder();
    let rec = |r: &mut Recorder, p| r.record(at(0), None, None, Annotations::NONE, p);
    let mut negative = within.clone();
    negative.discrepancy = Amount::Quantity(qms(-390));
    assert_eq!(
        rec(&mut r, Payload::Invariant(negative)),
        Err(Error::InvariantArithmetic)
    );
    let mut lie = over.clone();
    lie.status = InvariantStatus::Holds;
    assert_eq!(
        rec(&mut r, Payload::Invariant(lie)),
        Err(Error::InvariantArithmetic)
    );
    let mut on_money = InvariantPayload::check(slug("balanced"), eur(1), eur(1)).unwrap();
    on_money.bound = Bound::AtMost;
    assert_eq!(
        rec(&mut r, Payload::Invariant(on_money)),
        Err(Error::BoundOnMoney)
    );
    // Without the bound, "110 of 500 holds with 0" breaks the equality rule.
    let mut unbounded = within.clone();
    unbounded.bound = Bound::Exact;
    assert_eq!(
        rec(&mut r, Payload::Invariant(unbounded)),
        Err(Error::InvariantArithmetic)
    );
    rec(&mut r, Payload::Invariant(within)).unwrap();
    rec(&mut r, Payload::Invariant(over)).unwrap();
}

#[test]
fn values() {
    assert!(CurrencyCode::new("JPY").is_ok());
    for bad in ["eur", "EU", "EURO", "XAU", "XXX", "E1R"] {
        assert_eq!(CurrencyCode::new(bad), Err(Error::InvalidCurrency), "{bad}");
    }
    for ok in [
        "0",
        "0.0025",
        "-1.5",
        "-0.5",
        "12",
        "0.000000000000000001",
        "-0.000000000000000001",
    ] {
        assert!(WireRate::new(ok).is_ok(), "{ok}");
    }
    for bad in [
        "",
        "01",
        "1.",
        ".5",
        "-0x1",
        "1e3",
        "+1",
        "0.0000000000000000001",
        " 1",
        // Negative zero: the engine is stricter than the schema here (follow-up to align).
        "-0",
        "-0.0",
        "-0.000000000000000000",
    ] {
        assert_eq!(WireRate::new(bad), Err(Error::InvalidRate), "{bad:?}");
    }
    let mut f = Fields::new();
    for n in 0..32 {
        f.insert(slug(&format!("f{n}")), Value::Null).unwrap();
    }
    f.insert(slug("f0"), Value::Bool(true)).unwrap();
    assert_eq!(f.insert(slug("f32"), Value::Null), Err(Error::TooMany));
}

#[test]
fn engine_delivers_in_time_then_insertion_order() {
    let mut e = engine();
    e.send(outgoing("m1", 30)).unwrap();
    e.send(outgoing("m2", 10)).unwrap();
    e.send(outgoing("m3", 10)).unwrap();
    let mut order = Vec::new();
    while let Some(Next::Delivered(d)) = e.step().unwrap() {
        order.push((e.now().as_millis(), d.msg.as_str().to_owned()));
    }
    assert_eq!(
        order,
        [
            (10, "m2".to_owned()),
            (10, "m3".to_owned()),
            (30, "m1".to_owned())
        ]
    );
    let trace = e.finish().unwrap();
    let kinds: Vec<Kind> = trace.events().iter().map(|ev| ev.payload.kind()).collect();
    assert_eq!(
        kinds,
        [
            Kind::Send,
            Kind::Send,
            Kind::Send,
            Kind::Receive,
            Kind::Receive,
            Kind::Receive
        ]
    );
}

#[test]
fn engine_drop_and_timers() {
    let mut e = engine();
    e.send(outgoing("m1", 30)).unwrap();
    assert!(e.is_in_flight(&msg("m1")));
    e.drop_in_flight(&msg("m1"), DropReason::Partition, Annotations::NONE)
        .unwrap();
    assert_eq!(
        e.drop_in_flight(&msg("m1"), DropReason::Fault, Annotations::NONE),
        Err(Error::NotInFlight)
    );
    let keep = e.set_timer(actor("client"), ms(5), 1).unwrap();
    let cancel = e.set_timer(actor("client"), ms(1), 2).unwrap();
    assert_eq!(e.cancel_timer(cancel), Ok(2));
    assert_eq!(e.cancel_timer(cancel), Err(Error::UnknownTimer));
    assert_eq!(
        e.set_timer(actor("ghost"), ms(1), 3),
        Err(Error::UnknownActor)
    );
    match e.step().unwrap() {
        Some(Next::Woke(w)) => {
            assert_eq!((w.timer, w.data), (keep, 1));
            assert_eq!(e.now().as_millis(), 5);
        }
        other => panic!("expected the timer, got {other:?}"),
    }
    assert_eq!(e.step(), Ok(None));
    assert_eq!(e.cancel_timer(keep), Err(Error::UnknownTimer));
}

#[test]
fn engine_routes_message_kinds_through_primitives() {
    let mut e = engine();
    let p = Payload::Drop(DropPayload {
        msg: msg("m1"),
        reason: DropReason::Fault,
    });
    assert_eq!(
        e.record(None, Annotations::NONE, p),
        Err(Error::UsePrimitive(Kind::Drop))
    );
    let mut bad = outgoing("m1", 1);
    bad.actor = actor("api");
    assert_eq!(e.send(bad), Err(Error::WrongSender));
    assert_eq!(e.pending(), 0, "a refused send queues nothing");
}

#[test]
fn engine_limits() {
    let mut config = Config::new(slug("toy"), slug("limits"), 0);
    config.max_events = 100_001;
    assert!(matches!(
        Engine::<u8>::new(config.clone()),
        Err(Error::LimitTooHigh)
    ));

    config.max_events = 2;
    let mut e: Engine<u8> = Engine::new(config.clone()).unwrap();
    e.declare_actor(actor("client"), slug("client")).unwrap();
    e.declare_actor(actor("api"), slug("service")).unwrap();
    e.declare_edge(edge("c2a"), actor("client"), actor("api"))
        .unwrap();
    e.send(outgoing("m1", 1)).unwrap();
    e.send(outgoing("m2", 1)).unwrap();
    assert_eq!(e.send(outgoing("m3", 1)), Err(Error::EventLimit));

    config.max_events = 10;
    config.max_steps = 3;
    let mut e: Engine<u8> = Engine::new(config).unwrap();
    e.declare_actor(actor("client"), slug("client")).unwrap();
    for _ in 0..4 {
        e.set_timer(actor("client"), ms(1), 0).unwrap();
    }
    for _ in 0..3 {
        e.step().unwrap();
    }
    assert_eq!(e.step(), Err(Error::StepLimit));

    let mut e = engine();
    let end = ms(sim_core::clock::MAX_MILLIS);
    assert_eq!(e.send(outgoing("m1", 0)).map(|_| ()), Ok(()));
    e.step().unwrap();
    let mut late = outgoing("m2", 0);
    late.latency = end;
    e.set_timer(actor("client"), ms(1), 0).unwrap();
    e.step().unwrap();
    assert_eq!(e.send(late), Err(Error::TimeOverflow));
}

#[test]
fn review_fixes() {
    // A trace needs at least one actor.
    let empty = Recorder::new(
        Header {
            model: slug("toy"),
            scenario: slug("empty"),
            seed: 0,
        },
        10,
    )
    .unwrap();
    assert_eq!(empty.finish(), Err(Error::NoActors));
    let e: Engine<u8> = Engine::new(Config::new(slug("toy"), slug("empty"), 0)).unwrap();
    assert_eq!(e.finish(), Err(Error::NoActors));

    // The event limit refuses a delivery before taking it off the queue.
    let mut config = Config::new(slug("toy"), slug("limits"), 0);
    config.max_events = 1;
    let mut e: Engine<u8> = Engine::new(config).unwrap();
    e.declare_actor(actor("client"), slug("client")).unwrap();
    e.declare_actor(actor("api"), slug("service")).unwrap();
    e.declare_edge(edge("c2a"), actor("client"), actor("api"))
        .unwrap();
    e.send(outgoing("m1", 5)).unwrap();
    assert_eq!(e.step(), Err(Error::EventLimit));
    assert_eq!(e.pending(), 1);
    assert!(e.is_in_flight(&msg("m1")));
    assert_eq!(e.now().as_millis(), 0);

    // max_steps has a ceiling.
    let mut config = Config::new(slug("toy"), slug("limits"), 0);
    config.max_steps = sim_core::engine::MAX_STEPS + 1;
    assert!(matches!(
        Engine::<u8>::new(config),
        Err(Error::LimitTooHigh)
    ));

    // Pending timers are capped.
    let mut e = engine();
    for _ in 0..sim_core::engine::MAX_TIMERS {
        e.set_timer(actor("client"), ms(1), 0).unwrap();
    }
    assert_eq!(e.set_timer(actor("client"), ms(1), 0), Err(Error::TooMany));
}
