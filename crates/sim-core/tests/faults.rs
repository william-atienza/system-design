//! Fault plan: one test per fault showing its trace effect, the plan's validation errors,
//! the report of faults that matched nothing, and determinism with every fault armed.
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::arithmetic_side_effects,
    clippy::indexing_slicing,
    clippy::too_many_lines,
    clippy::assert_is_empty,
    reason = "test code: a failure should stop the test"
)]

use std::collections::BTreeMap;
use std::format;
use std::string::String;
use std::vec::Vec;

use sim_core::fault::{FaultError, FaultProblem, Param};
use sim_core::trace::{
    Annotations, CurrencyCode, DropReason, Event, FaultEcho, Fields, Payload, PostEntryPayload,
    Quantity, SendPayload, Side, TimeoutPayload, Value, WireMoney, WireRate,
};
use sim_core::{
    ActorId, Config, CrashPoint, Duration, EdgeId, Engine, Error, FaultKind, FaultPlan,
    FaultReport, MsgId, Next, Outgoing, Slug, Text, Time, Trace,
};

// ---------------------------------------------------------------- helpers

fn slug(s: &str) -> Slug {
    Slug::new(s).unwrap()
}
fn actor(s: &str) -> ActorId {
    ActorId::new(s).unwrap()
}
fn edge(s: &str) -> EdgeId {
    EdgeId::new(s).unwrap()
}
fn dur(n: u64) -> Duration {
    Duration::from_millis(n).unwrap()
}
fn qty(n: i128, unit: &str) -> Value {
    Value::Quantity(Quantity {
        qty: n,
        unit: slug(unit),
    })
}
fn ms(n: i128) -> Value {
    qty(n, "milliseconds")
}
fn msgs(n: i128) -> Value {
    qty(n, "messages")
}
fn text(s: &str) -> Value {
    Value::Text(Text::new(s).unwrap())
}

fn fault(id: &str, kind: &str, target: &str, params: &[(&str, Value)]) -> FaultEcho {
    let params = if params.is_empty() {
        None
    } else {
        let mut f = Fields::new();
        for (k, v) in params {
            f.insert(slug(k), v.clone()).unwrap();
        }
        Some(f)
    };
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

// ---------------------------------------------------------------- the toy model

#[derive(Clone, Debug, PartialEq, Eq)]
enum Data {
    Start(u32),
    Pay(u32),
    Charge(u32),
    Charged(u32),
    Paid(u32),
    Timeout(u32, MsgId),
}

/// A client pays three times (at 0, 10 and 20 ms) through an API that posts to its ledger,
/// charges a payment service provider and replies. Every hop takes a fixed time, so each
/// fault's effect is easy to see; `jitter` adds seeded random latency instead.
struct Toy {
    e: Engine<Data>,
    next_msg: u32,
    done: BTreeMap<u32, bool>,
    forged: u32,
    jitter: bool,
}

impl Toy {
    fn new(seed: u64, faults: &FaultPlan, jitter: bool) -> Result<Self, Error> {
        let mut e = Engine::new(Config::new(slug("toy-faults"), slug("standard"), seed))?;
        for (id, kind) in [
            ("client", "client"),
            ("api", "service"),
            ("ledger", "ledger"),
            ("psp", "external"),
            ("db", "store"),
        ] {
            e.declare_actor(actor(id), slug(kind))?;
        }
        for (id, from, to) in [
            ("c2a", "client", "api"),
            ("a2c", "api", "client"),
            ("a2p", "api", "psp"),
            ("p2a", "psp", "api"),
        ] {
            e.declare_edge(edge(id), actor(from), actor(to))?;
        }
        e.install_faults(faults, &FaultKind::ALL)?;
        Ok(Self {
            e,
            next_msg: 0,
            done: BTreeMap::new(),
            forged: 0,
            jitter,
        })
    }

    fn send(&mut self, from: &str, on: &str, op: &str, base: u64, data: Data) -> MsgId {
        self.next_msg += 1;
        let msg = MsgId::new(&format!("m{}", self.next_msg)).unwrap();
        let latency = if self.jitter {
            self.e.rng().between(base / 2, base * 2).unwrap()
        } else {
            base
        };
        let mut payload = SendPayload::new(msg.clone(), slug(op));
        if let Data::Pay(n) = data {
            payload.reference = Some(Text::new(&format!("tr-{n}")).unwrap());
            payload.amount = Some(WireMoney::new(12_000, CurrencyCode::new("EUR").unwrap()));
        }
        self.e
            .send(Outgoing {
                actor: actor(from),
                edge: edge(on),
                payload,
                latency: dur(latency),
                on_send: Annotations::NONE,
                on_receive: Annotations::NONE,
                data,
            })
            .unwrap()
    }

    fn run(mut self) -> (Trace, FaultReport) {
        let eur = CurrencyCode::new("EUR").unwrap();
        for n in 1..=3u32 {
            self.e
                .set_timer(actor("client"), dur(u64::from(n - 1) * 10), Data::Start(n))
                .unwrap();
        }
        while let Some(next) = self.e.step().unwrap() {
            match next {
                Next::Woke(w) => match w.data {
                    Data::Start(n) => {
                        let msg = self.send("client", "c2a", "pay", 30, Data::Pay(n));
                        self.done.insert(n, false);
                        self.e
                            .set_timer(actor("client"), dur(500), Data::Timeout(n, msg))
                            .unwrap();
                    }
                    Data::Timeout(n, msg) if !self.done[&n] => {
                        self.e
                            .record(
                                Some(actor("client")),
                                Annotations::NONE,
                                Payload::Timeout(TimeoutPayload {
                                    msg,
                                    after: dur(500),
                                }),
                            )
                            .unwrap();
                    }
                    _ => {}
                },
                Next::Delivered(d) => match d.data {
                    Data::Pay(n) => {
                        let api = actor("api");
                        if self.e.crash_point(&api, CrashPoint::BeforeCommit).unwrap() {
                            continue;
                        }
                        let group = slug(&format!("post-{}-{}", d.msg, self.e.now().as_millis()));
                        for (side, account) in [(Side::Dr, "customer"), (Side::Cr, "merchant")] {
                            self.e
                                .record(
                                    Some(actor("ledger")),
                                    Annotations::concurrent(group.clone()),
                                    Payload::PostEntry(PostEntryPayload {
                                        entry: slug(&format!("e-{}", d.msg)),
                                        transfer: Text::new(&format!("tr-{n}")).unwrap(),
                                        account: slug(account),
                                        side,
                                        amount: WireMoney::new(12_000, eur),
                                    }),
                                )
                                .unwrap();
                        }
                        if self.e.crash_point(&api, CrashPoint::AfterCommit).unwrap() {
                            continue;
                        }
                        self.send("api", "a2p", "charge", 20, Data::Charge(n));
                    }
                    Data::Charge(n) => {
                        self.send("psp", "p2a", "charged", 20, Data::Charged(n));
                    }
                    Data::Charged(n) => {
                        self.send("api", "a2c", "paid", 30, Data::Paid(n));
                    }
                    Data::Paid(n) => {
                        self.done.insert(n, true);
                    }
                    Data::Start(_) | Data::Timeout(..) => unreachable!("timer data"),
                },
                Next::Forged(_) => self.forged += 1,
                _ => unreachable!("this toy declares no concurrent pair"),
            }
        }
        let report = self.e.fault_report();
        (self.e.finish().unwrap(), report)
    }
}

fn run(faults: Vec<FaultEcho>) -> (Trace, FaultReport) {
    Toy::new(1, &plan(faults), false).unwrap().run()
}

fn sends<'a>(t: &'a Trace, op: &str) -> Vec<&'a Event> {
    t.events()
        .iter()
        .filter(|e| matches!(&e.payload, Payload::Send(p) if p.op.as_str() == op))
        .collect()
}

fn receives<'a>(t: &'a Trace, msg: &str) -> Vec<&'a Event> {
    t.events()
        .iter()
        .filter(|e| matches!(&e.payload, Payload::Receive(p) if p.msg.as_str() == msg))
        .collect()
}

fn drops(t: &Trace) -> Vec<(String, DropReason, u64)> {
    t.events()
        .iter()
        .filter_map(|e| match &e.payload {
            Payload::Drop(p) => Some((String::from(p.msg.as_str()), p.reason, e.t.as_millis())),
            _ => None,
        })
        .collect()
}

fn states(t: &Trace, who: &str) -> Vec<(String, String, u64)> {
    t.events()
        .iter()
        .filter_map(|e| match &e.payload {
            Payload::State(p) if e.actor.as_ref().is_some_and(|a| a.as_str() == who) => {
                assert!(p.caused_by_fault, "fault states carry cause: fault");
                Some((
                    String::from(p.from.as_str()),
                    String::from(p.to.as_str()),
                    e.t.as_millis(),
                ))
            }
            _ => None,
        })
        .collect()
}

fn st(from: &str, to: &str, t: u64) -> (String, String, u64) {
    (String::from(from), String::from(to), t)
}

fn effects(r: &FaultReport) -> Vec<u32> {
    r.outcomes.iter().map(|o| o.effects).collect()
}

fn posts(t: &Trace) -> usize {
    t.events()
        .iter()
        .filter(|e| matches!(e.payload, Payload::PostEntry(_)))
        .count()
}

// ---------------------------------------------------------------- baseline

#[test]
fn no_faults_every_payment_completes() {
    let (t, r) = run(vec![]);
    assert!(t.faults().is_empty());
    assert!(r.outcomes.is_empty());
    assert_eq!(sends(&t, "pay").len(), 3);
    assert_eq!(sends(&t, "paid").len(), 3);
    assert!(drops(&t).is_empty());
    assert!(
        !t.events()
            .iter()
            .any(|e| matches!(e.payload, Payload::Timeout(_)))
    );
    // m1 pay at 0, arrives 30.
    assert_eq!(receives(&t, "m1")[0].t.as_millis(), 30);
}

// ---------------------------------------------------------------- one test per fault

#[test]
fn drop_loses_the_matched_request_when_sent() {
    let (t, r) = run(vec![fault("lose", "drop", "c2a", &[("nth", msgs(2))])]);
    let pays = sends(&t, "pay");
    let second = match &pays[1].payload {
        Payload::Send(p) => p.msg.clone(),
        _ => unreachable!(),
    };
    assert_eq!(
        drops(&t),
        vec![(String::from(second.as_str()), DropReason::Fault, 10)]
    );
    assert!(receives(&t, second.as_str()).is_empty());
    assert_eq!(t.faults()[0].kind.as_str(), "drop");
    assert_eq!(effects(&r), vec![1]);
    // The client gives up on the lost payment.
    assert_eq!(
        t.events()
            .iter()
            .filter(|e| matches!(e.payload, Payload::Timeout(_)))
            .count(),
        1
    );
}

#[test]
fn drop_on_a_reply_edge_loses_a_response() {
    let (t, r) = run(vec![fault("lose-reply", "drop", "a2c", &[])]);
    let d = drops(&t);
    assert_eq!(d.len(), 1);
    let paid = sends(&t, "paid");
    assert!(matches!(&paid[0].payload, Payload::Send(p) if p.msg.as_str() == d[0].0));
    assert_eq!(effects(&r), vec![1]);
}

#[test]
fn delay_adds_latency_and_shows_delayed_by() {
    let (t, r) = run(vec![fault("slow", "delay", "c2a", &[("by", ms(100))])]);
    let rx = receives(&t, "m1");
    assert_eq!(rx[0].t.as_millis(), 130);
    assert!(matches!(&rx[0].payload, Payload::Receive(p) if p.delayed_by == Some(dur(100))));
    // Only the first send matched.
    assert!(
        matches!(&receives(&t, "m2")[0].payload, Payload::Receive(p) if p.delayed_by.is_none())
    );
    assert_eq!(effects(&r), vec![1]);
}

#[test]
fn duplicate_redelivers_the_same_id() {
    let (t, r) = run(vec![fault(
        "twice",
        "duplicate",
        "c2a",
        &[("after", ms(5))],
    )]);
    let rx = receives(&t, "m1");
    assert_eq!(rx.len(), 2);
    assert!(matches!(&rx[0].payload, Payload::Receive(p) if !p.duplicate));
    assert!(matches!(&rx[1].payload, Payload::Receive(p) if p.duplicate));
    assert_eq!(rx[1].t.as_millis(), 35);
    // Canonical form: no second send, no copy id.
    assert_eq!(sends(&t, "pay").len(), 3);
    assert!(t.events().iter().all(
        |e| !matches!(&e.payload, Payload::Send(p) if p.duplicate_of.is_some() || p.injected)
    ));
    // The naive API posts twice for one payment.
    assert_eq!(posts(&t), 8);
    assert_eq!(effects(&r), vec![1]);
}

#[test]
fn reorder_lets_the_next_message_overtake() {
    let (t, r) = run(vec![fault("swap", "reorder", "c2a", &[])]);
    let m1 = receives(&t, "m1");
    let pays = sends(&t, "pay");
    let m2 = match &pays[1].payload {
        Payload::Send(p) => p.msg.clone(),
        _ => unreachable!(),
    };
    let m2_rx = receives(&t, m2.as_str());
    assert!(m2_rx[0].seq < m1[0].seq, "the later message arrives first");
    assert_eq!(m1[0].t, m2_rx[0].t);
    assert!(matches!(&m1[0].payload, Payload::Receive(p) if p.reordered));
    assert!(matches!(&m2_rx[0].payload, Payload::Receive(p) if !p.reordered));
    assert_eq!(effects(&r), vec![1]);
}

#[test]
fn reorder_with_nothing_to_overtake_is_reported() {
    // The third payment is the last on its edge: it is held, then delivered at the hold
    // deadline without being overtaken, so the fault took no effect.
    let (t, r) = run(vec![fault(
        "swap-last",
        "reorder",
        "c2a",
        &[("nth", msgs(3)), ("hold", ms(50))],
    )]);
    let pays = sends(&t, "pay");
    let m = match &pays[2].payload {
        Payload::Send(p) => p.msg.clone(),
        _ => unreachable!(),
    };
    let rx = receives(&t, m.as_str());
    assert_eq!(rx[0].t.as_millis(), 100);
    assert!(matches!(&rx[0].payload, Payload::Receive(p) if !p.reordered));
    assert_eq!(r.unmatched().count(), 1);
}

#[test]
fn crash_before_commit_loses_the_commit_and_later_messages() {
    let (t, r) = run(vec![fault("crash", "crash-before-commit", "api", &[])]);
    assert_eq!(states(&t, "api"), vec![st("up", "crashed", 30)]);
    assert_eq!(posts(&t), 0);
    // m2 and m3 arrive while the API is down.
    let d = drops(&t);
    assert_eq!(d.len(), 2);
    assert!(d.iter().all(|(_, reason, _)| *reason == DropReason::Crash));
    assert_eq!(effects(&r), vec![1]);
}

#[test]
fn crash_after_commit_keeps_the_commit_and_loses_the_reply() {
    let (t, r) = run(vec![fault(
        "crash",
        "crash-after-commit",
        "api",
        &[("restart-after", ms(15))],
    )]);
    assert_eq!(
        states(&t, "api"),
        vec![st("up", "crashed", 30), st("crashed", "up", 45)]
    );
    // m1 posted; m2 (arrives 40, still down) lost; m3 (arrives 50, back up) posted.
    assert_eq!(posts(&t), 4);
    assert_eq!(drops(&t).len(), 1);
    assert_eq!(sends(&t, "charge").len(), 1);
    assert_eq!(effects(&r), vec![1]);
}

#[test]
fn crash_hits_the_nth_commit_only() {
    let (t, _) = run(vec![fault(
        "crash",
        "crash-before-commit",
        "api",
        &[("nth", qty(3, "commits"))],
    )]);
    assert_eq!(states(&t, "api"), vec![st("up", "crashed", 50)]);
    assert_eq!(posts(&t), 4);
}

#[test]
fn dependency_slow_delays_what_the_dependency_sends() {
    let (t, r) = run(vec![fault(
        "slow-psp",
        "dependency-slow",
        "psp",
        &[("by", ms(200)), ("for", ms(100))],
    )]);
    assert_eq!(
        states(&t, "psp"),
        vec![st("up", "slow", 0), st("slow", "up", 100)]
    );
    let charged = sends(&t, "charged");
    let first = match &charged[0].payload {
        Payload::Send(p) => p.msg.clone(),
        _ => unreachable!(),
    };
    let rx = receives(&t, first.as_str());
    assert!(matches!(&rx[0].payload, Payload::Receive(p) if p.delayed_by == Some(dur(200))));
    // window opening + three slowed replies (sent at 50, 60, 70)
    assert_eq!(effects(&r), vec![4]);
}

#[test]
fn dependency_down_loses_what_arrives() {
    let (t, r) = run(vec![fault(
        "psp-down",
        "dependency-down",
        "psp",
        &[("at", ms(55)), ("for", ms(10))],
    )]);
    assert_eq!(
        states(&t, "psp"),
        vec![st("up", "down", 55), st("down", "up", 65)]
    );
    // Charges arrive at psp at 50, 60 and 70: only the one at 60 is lost.
    let d = drops(&t);
    assert_eq!(d.len(), 1);
    assert_eq!(d[0].1, DropReason::Fault);
    assert_eq!(d[0].2, 60);
    assert_eq!(effects(&r), vec![2]);
}

#[test]
fn partition_of_an_edge_loses_messages_in_transit() {
    let (t, r) = run(vec![fault(
        "cut",
        "partition",
        "c2a",
        &[("at", ms(15)), ("for", ms(10))],
    )]);
    // m1 (0 -> 30) and m2 (10 -> 40) are in transit at 15 and lost then; the third pay is
    // sent at 20, inside the window, and lost as it is sent.
    let d = drops(&t);
    assert_eq!(d.len(), 3);
    assert!(
        d.iter()
            .all(|(_, reason, _)| *reason == DropReason::Partition)
    );
    assert_eq!(d.iter().map(|x| x.2).collect::<Vec<_>>(), vec![15, 15, 20]);
    // An edge has no actor to change state.
    assert!(states(&t, "client").is_empty());
    assert_eq!(effects(&r), vec![3]);
}

#[test]
fn partition_of_an_actor_cuts_all_its_edges() {
    let (t, r) = run(vec![fault("isolate", "partition", "psp", &[])]);
    assert_eq!(states(&t, "psp"), vec![st("connected", "partitioned", 0)]);
    let d = drops(&t);
    assert_eq!(d.len(), 3);
    assert!(
        d.iter()
            .all(|(_, reason, _)| *reason == DropReason::Partition)
    );
    assert!(sends(&t, "charged").is_empty());
    assert_eq!(effects(&r), vec![4]);
}

#[test]
fn clock_skew_moves_the_actors_clock() {
    let mut e: Engine<u8> = Engine::new(Config::new(slug("toy"), slug("skew"), 0)).unwrap();
    e.declare_actor(actor("api"), slug("service")).unwrap();
    e.install_faults(
        &plan(vec![fault(
            "skew",
            "clock-skew",
            "api",
            &[("by", ms(-5000)), ("for", ms(20))],
        )]),
        &[FaultKind::ClockSkew],
    )
    .unwrap();
    assert_eq!(e.clock_skew(&actor("api")), -5000);
    assert_eq!(e.local_millis(&actor("api")).unwrap(), -5000);
    e.set_timer(actor("api"), dur(25), 0).unwrap();
    assert!(e.step().unwrap().is_some());
    assert_eq!(e.clock_skew(&actor("api")), 0);
    assert_eq!(e.local_millis(&actor("api")).unwrap(), 25);
    let report = e.fault_report();
    let t = e.finish().unwrap();
    assert_eq!(
        states(&t, "api"),
        vec![st("in-sync", "skewed", 0), st("skewed", "in-sync", 20)]
    );
    assert_eq!(effects(&report), vec![1]);
}

#[test]
fn inject_message_forges_a_callback() {
    let (t, r) = run(vec![fault(
        "forged-callback",
        "inject-message",
        "p2a",
        &[
            ("op", text("charged")),
            ("at", ms(5)),
            ("latency", ms(10)),
            ("ref", text("tr-9")),
        ],
    )]);
    let forged_send = t
        .events()
        .iter()
        .find(|e| matches!(&e.payload, Payload::Send(p) if p.injected))
        .unwrap();
    assert_eq!(forged_send.t.as_millis(), 5);
    assert_eq!(forged_send.actor.as_ref().unwrap().as_str(), "psp");
    match &forged_send.payload {
        Payload::Send(p) => {
            assert_eq!(p.msg.as_str(), "inj-1");
            assert_eq!(p.op.as_str(), "charged");
            assert_eq!(p.reference.as_ref().unwrap().as_str(), "tr-9");
            assert!(p.duplicate_of.is_none());
        }
        _ => unreachable!(),
    }
    let rx = receives(&t, "inj-1");
    assert_eq!(rx[0].t.as_millis(), 15);
    assert!(matches!(&rx[0].payload, Payload::Receive(p) if !p.duplicate));
    assert_eq!(effects(&r), vec![1]);
}

#[test]
fn forged_messages_reach_the_model_as_forged() {
    let mut e: Engine<u8> = Engine::new(Config::new(slug("toy"), slug("forge"), 0)).unwrap();
    e.declare_actor(actor("psp"), slug("external")).unwrap();
    e.declare_actor(actor("api"), slug("service")).unwrap();
    e.declare_edge(edge("p2a"), actor("psp"), actor("api"))
        .unwrap();
    e.install_faults(
        &plan(vec![fault(
            "forge",
            "inject-message",
            "p2a",
            &[("op", text("charged"))],
        )]),
        &[FaultKind::InjectMessage],
    )
    .unwrap();
    match e.step().unwrap() {
        Some(Next::Forged(f)) => {
            assert_eq!(f.msg.as_str(), "inj-1");
            assert!(f.payload.injected);
            assert_eq!(f.to.as_str(), "api");
        }
        other => panic!("expected a forged delivery, got {other:?}"),
    }
    // A forged message carries no model data to hand back.
    assert_eq!(e.step().unwrap(), None);
}

#[test]
fn inject_message_replay_sends_a_copy_with_its_own_id() {
    let (t, r) = run(vec![fault(
        "replay",
        "inject-message",
        "c2a",
        &[("replay", Value::Bool(true)), ("after", ms(100))],
    )]);
    let copy = t
        .events()
        .iter()
        .find(|e| matches!(&e.payload, Payload::Send(p) if p.duplicate_of.is_some()))
        .unwrap();
    assert_eq!(copy.t.as_millis(), 130);
    assert_eq!(copy.actor.as_ref().unwrap().as_str(), "client");
    match &copy.payload {
        Payload::Send(p) => {
            assert_eq!(p.msg.as_str(), "inj-1");
            assert_eq!(p.duplicate_of.as_ref().unwrap().as_str(), "m1");
            assert!(p.injected);
            assert_eq!(p.reference.as_ref().unwrap().as_str(), "tr-1");
        }
        _ => unreachable!(),
    }
    // A copy's first receive is marked as a duplicate; the original's is not.
    let rx = receives(&t, "inj-1");
    assert_eq!(rx.len(), 1);
    assert!(matches!(&rx[0].payload, Payload::Receive(p) if p.duplicate));
    assert!(matches!(&receives(&t, "m1")[0].payload, Payload::Receive(p) if !p.duplicate));
    assert_eq!(posts(&t), 8);
    assert_eq!(effects(&r), vec![1]);
}

#[test]
fn replica_lag_and_policy_bypass_are_windows_the_model_reads() {
    let mut e: Engine<u8> = Engine::new(Config::new(slug("toy"), slug("reads"), 0)).unwrap();
    e.declare_actor(actor("db"), slug("store")).unwrap();
    e.declare_actor(actor("authz"), slug("service")).unwrap();
    e.install_faults(
        &plan(vec![
            fault(
                "lag",
                "replica-lag",
                "db",
                &[("by", ms(2000)), ("at", ms(10)), ("for", ms(10))],
            ),
            fault("open", "policy-bypass", "authz", &[("at", ms(15))]),
        ]),
        &[FaultKind::ReplicaLag, FaultKind::PolicyBypass],
    )
    .unwrap();
    assert_eq!(e.replica_lag(&actor("db")), None);
    assert!(!e.policy_bypassed(&actor("authz")));
    e.set_timer(actor("db"), dur(12), 0).unwrap();
    e.set_timer(actor("db"), dur(16), 0).unwrap();
    e.set_timer(actor("db"), dur(30), 0).unwrap();
    e.step().unwrap();
    assert_eq!(e.replica_lag(&actor("db")), Some(dur(2000)));
    assert!(!e.policy_bypassed(&actor("authz")));
    e.step().unwrap();
    assert!(e.policy_bypassed(&actor("authz")));
    e.step().unwrap();
    assert_eq!(e.replica_lag(&actor("db")), None);
    assert!(e.policy_bypassed(&actor("authz")));
    assert_eq!(e.step().unwrap(), None);
    let report = e.fault_report();
    let t = e.finish().unwrap();
    assert_eq!(
        states(&t, "db"),
        vec![st("in-sync", "lagging", 10), st("lagging", "in-sync", 20)]
    );
    assert_eq!(states(&t, "authz"), vec![st("enforcing", "bypassed", 15)]);
    assert_eq!(effects(&report), vec![1, 1]);
}

// ---------------------------------------------------------------- matching

#[test]
fn match_by_op_count_and_chance() {
    // Drop two `paid` replies from the second one on.
    let (t, r) = run(vec![fault(
        "lose-replies",
        "drop",
        "a2c",
        &[("op", text("paid")), ("nth", msgs(2)), ("count", msgs(2))],
    )]);
    assert_eq!(drops(&t).len(), 2);
    assert_eq!(effects(&r), vec![2]);

    // A chance of 1 always applies; the seed decides a smaller one, repeatably.
    let certain = fault(
        "always",
        "drop",
        "c2a",
        &[
            ("count", msgs(3)),
            ("chance", Value::Rate(WireRate::new("1").unwrap())),
        ],
    );
    let (t, _) = run(vec![certain]);
    assert_eq!(drops(&t).len(), 3);
    let half = || {
        fault(
            "coin",
            "drop",
            "c2a",
            &[
                ("count", msgs(3)),
                ("chance", Value::Rate(WireRate::new("0.5").unwrap())),
            ],
        )
    };
    let lost: Vec<usize> = (0..40)
        .map(|seed| {
            let (t, _) = Toy::new(seed, &plan(vec![half()]), false).unwrap().run();
            drops(&t).len()
        })
        .collect();
    assert!(lost.contains(&0) && lost.iter().any(|&n| n > 0));
    let again: Vec<usize> = (0..40)
        .map(|seed| drops(&Toy::new(seed, &plan(vec![half()]), false).unwrap().run().0).len())
        .collect();
    assert_eq!(lost, again);
}

#[test]
fn a_fault_that_matches_nothing_is_reported() {
    let (t, r) = run(vec![
        fault("never", "drop", "c2a", &[("nth", msgs(50))]),
        fault("late", "dependency-down", "psp", &[("at", ms(86_400_000))]),
        fault("used", "delay", "a2c", &[("by", ms(1))]),
    ]);
    assert_eq!(t.faults().len(), 3, "every fault is echoed in the trace");
    let unmatched: Vec<&str> = r.unmatched().map(|o| o.id.as_str()).collect();
    assert_eq!(unmatched, vec!["never", "late"]);
}

// ---------------------------------------------------------------- validation

fn rejects(faults: Vec<FaultEcho>, supported: &[FaultKind]) -> Error {
    let mut e: Engine<u8> = Engine::new(Config::new(slug("toy"), slug("bad"), 0)).unwrap();
    e.declare_actor(actor("client"), slug("client")).unwrap();
    e.declare_actor(actor("api"), slug("service")).unwrap();
    e.declare_edge(edge("c2a"), actor("client"), actor("api"))
        .unwrap();
    e.install_faults(&plan(faults), supported).unwrap_err()
}

fn problem(index: u8, problem: FaultProblem) -> Error {
    Error::Fault(FaultError { index, problem })
}

#[test]
fn plans_are_validated() {
    use FaultProblem as P;
    let all = &FaultKind::ALL;
    let ok = fault("ok", "drop", "c2a", &[]);
    let cases: Vec<(Vec<FaultEcho>, &[FaultKind], Error)> = vec![
        (
            vec![fault("x", "meteor", "c2a", &[])],
            all,
            problem(0, P::UnknownKind),
        ),
        (
            vec![ok.clone(), fault("x", "delay", "c2a", &[("by", ms(5))])],
            &[FaultKind::Drop],
            problem(1, P::Unsupported(FaultKind::Delay)),
        ),
        (
            vec![fault("x", "drop", "ghost", &[])],
            all,
            problem(0, P::UnknownTarget),
        ),
        (
            vec![fault("x", "drop", "api", &[])],
            all,
            problem(0, P::WrongTarget(FaultKind::Drop)),
        ),
        (
            vec![fault("x", "crash-after-commit", "c2a", &[])],
            all,
            problem(0, P::WrongTarget(FaultKind::CrashAfterCommit)),
        ),
        (
            vec![fault("x", "drop", "c2a", &[("by", ms(5))])],
            all,
            problem(0, P::UnknownParam),
        ),
        (
            vec![fault("x", "drop", "c2a", &[("colour", text("red"))])],
            all,
            problem(0, P::UnknownParam),
        ),
        (
            vec![fault("x", "delay", "c2a", &[("by", text("5"))])],
            all,
            problem(0, P::WrongType(Param::By)),
        ),
        (
            vec![fault("x", "delay", "c2a", &[("by", qty(5, "seconds"))])],
            all,
            problem(0, P::WrongUnit(Param::By)),
        ),
        (
            vec![fault("x", "delay", "c2a", &[])],
            all,
            problem(0, P::Missing(Param::By)),
        ),
        (
            vec![fault("x", "delay", "c2a", &[("by", ms(0))])],
            all,
            problem(0, P::OutOfRange(Param::By)),
        ),
        (
            vec![fault("x", "delay", "c2a", &[("by", ms(86_400_001))])],
            all,
            problem(0, P::OutOfRange(Param::By)),
        ),
        (
            vec![fault("x", "drop", "c2a", &[("nth", msgs(0))])],
            all,
            problem(0, P::OutOfRange(Param::Nth)),
        ),
        (
            vec![fault("x", "drop", "c2a", &[("count", msgs(1001))])],
            all,
            problem(0, P::OutOfRange(Param::Count)),
        ),
        (
            vec![fault(
                "x",
                "drop",
                "c2a",
                &[("chance", Value::Rate(WireRate::new("0").unwrap()))],
            )],
            all,
            problem(0, P::OutOfRange(Param::Chance)),
        ),
        (
            vec![fault(
                "x",
                "drop",
                "c2a",
                &[("chance", Value::Rate(WireRate::new("1.5").unwrap()))],
            )],
            all,
            problem(0, P::OutOfRange(Param::Chance)),
        ),
        (
            vec![fault("x", "drop", "c2a", &[("op", text("Not A Slug"))])],
            all,
            problem(0, P::OutOfRange(Param::Op)),
        ),
        (
            vec![fault("x", "clock-skew", "api", &[("by", ms(0))])],
            all,
            problem(0, P::OutOfRange(Param::By)),
        ),
        (
            vec![fault("x", "partition", "api", &[("for", ms(0))])],
            all,
            problem(0, P::OutOfRange(Param::For)),
        ),
        (
            vec![fault("x", "inject-message", "c2a", &[])],
            all,
            problem(0, P::Missing(Param::Op)),
        ),
        (
            vec![fault(
                "x",
                "inject-message",
                "c2a",
                &[("replay", Value::Bool(true)), ("at", ms(5))],
            )],
            all,
            problem(0, P::UnknownParam),
        ),
        (
            vec![
                ok.clone(),
                fault("ok", "delay", "c2a", &[("by", ms(5)), ("nth", msgs(9))]),
            ],
            all,
            problem(1, P::DuplicateId),
        ),
        (
            vec![ok.clone(), fault("slow", "delay", "c2a", &[("by", ms(5))])],
            all,
            problem(1, P::Conflict { with: 0 }),
        ),
        (
            vec![
                fault("a", "crash-before-commit", "api", &[]),
                fault("b", "crash-after-commit", "api", &[]),
            ],
            all,
            problem(1, P::Conflict { with: 0 }),
        ),
        (
            vec![
                fault("a", "partition", "c2a", &[("at", ms(0)), ("for", ms(100))]),
                fault("b", "partition", "api", &[("at", ms(50))]),
            ],
            all,
            problem(1, P::Conflict { with: 0 }),
        ),
        (
            vec![
                fault("a", "dependency-down", "api", &[("for", ms(100))]),
                fault(
                    "b",
                    "dependency-slow",
                    "api",
                    &[("by", ms(5)), ("at", ms(99))],
                ),
            ],
            all,
            problem(1, P::Conflict { with: 0 }),
        ),
    ];
    for (n, (faults, supported, want)) in cases.into_iter().enumerate() {
        assert_eq!(rejects(faults, supported), want, "case {n}");
    }
}

#[test]
fn compatible_combinations_are_accepted() {
    let mut e: Engine<u8> = Engine::new(Config::new(slug("toy"), slug("ok"), 0)).unwrap();
    e.declare_actor(actor("client"), slug("client")).unwrap();
    e.declare_actor(actor("api"), slug("service")).unwrap();
    e.declare_edge(edge("c2a"), actor("client"), actor("api"))
        .unwrap();
    let p = plan(vec![
        // Different messages.
        fault("a", "drop", "c2a", &[("nth", msgs(1))]),
        fault("b", "delay", "c2a", &[("by", ms(5)), ("nth", msgs(2))]),
        // Different commits.
        fault("c", "crash-before-commit", "api", &[]),
        fault(
            "d",
            "crash-after-commit",
            "api",
            &[("nth", qty(2, "commits"))],
        ),
        // Windows that touch but do not overlap.
        fault("e", "partition", "c2a", &[("at", ms(0)), ("for", ms(100))]),
        fault("f", "partition", "c2a", &[("at", ms(100))]),
    ]);
    e.install_faults(&p, &FaultKind::ALL).unwrap();
}

#[test]
fn plan_length_and_install_time_are_bounded() {
    let mut p = FaultPlan::new();
    for n in 0..32 {
        p.push(fault(&format!("f{n}"), "drop", "c2a", &[])).unwrap();
    }
    assert_eq!(
        p.push(fault("f32", "drop", "c2a", &[])),
        Err(problem(32, FaultProblem::TooMany))
    );

    let mut e: Engine<u8> = Engine::new(Config::new(slug("toy"), slug("late"), 0)).unwrap();
    e.declare_actor(actor("api"), slug("service")).unwrap();
    e.set_timer(actor("api"), dur(1), 0).unwrap();
    assert_eq!(
        e.install_faults(&FaultPlan::new(), &[]),
        Err(Error::FaultPlanTooLate)
    );
    let mut e: Engine<u8> = Engine::new(Config::new(slug("toy"), slug("twice"), 0)).unwrap();
    e.declare_actor(actor("api"), slug("service")).unwrap();
    e.install_faults(&FaultPlan::new(), &[]).unwrap();
    assert_eq!(
        e.install_faults(&FaultPlan::new(), &[]),
        Err(Error::FaultPlanTooLate)
    );
}

#[test]
fn kind_and_param_names_are_stable() {
    let names: Vec<&str> = FaultKind::ALL.iter().map(|k| k.as_str()).collect();
    assert_eq!(
        names,
        vec![
            "drop",
            "delay",
            "duplicate",
            "reorder",
            "crash-before-commit",
            "crash-after-commit",
            "dependency-slow",
            "dependency-down",
            "partition",
            "clock-skew",
            "inject-message",
            "replica-lag",
            "policy-bypass",
            "concurrent-pair",
            "late-return",
            "file-replay",
        ]
    );
    for k in FaultKind::ALL {
        assert_eq!(FaultKind::from_name(k.as_str()), Some(k));
    }
    assert_eq!(Param::from_name("restart-after"), Some(Param::RestartAfter));
    assert_eq!(Param::from_name("for"), Some(Param::For));
}

#[test]
fn engine_rules_around_faults() {
    let mut e: Engine<u8> = Engine::new(Config::new(slug("toy"), slug("rules"), 0)).unwrap();
    e.declare_actor(actor("client"), slug("client")).unwrap();
    e.declare_actor(actor("api"), slug("service")).unwrap();
    e.declare_edge(edge("c2a"), actor("client"), actor("api"))
        .unwrap();
    e.install_faults(
        &plan(vec![fault("crash", "crash-before-commit", "client", &[])]),
        &FaultKind::ALL,
    )
    .unwrap();
    let out = |id: &str| Outgoing {
        actor: actor("client"),
        edge: edge("c2a"),
        payload: SendPayload::new(MsgId::new(id).unwrap(), slug("pay")),
        latency: dur(1),
        on_send: Annotations::NONE,
        on_receive: Annotations::NONE,
        data: 0u8,
    };
    assert_eq!(e.send(out("inj-7")), Err(Error::ReservedMessageId));
    e.set_timer(actor("client"), dur(5), 9).unwrap();
    assert!(
        e.crash_point(&actor("client"), CrashPoint::BeforeCommit)
            .unwrap()
    );
    assert!(e.is_crashed(&actor("client")));
    assert!(!e.is_up(&actor("client")));
    // Crashed: cannot send, and its timers never fire.
    assert_eq!(e.send(out("m1")), Err(Error::ActorCrashed));
    assert_eq!(e.step().unwrap(), None);
    assert_eq!(
        e.crash_point(&actor("ghost"), CrashPoint::AfterCommit),
        Err(Error::UnknownActor)
    );
    assert_eq!(e.now(), Time::from_millis(5).unwrap());
}

// ---------------------------------------------------------------- determinism

/// One fault of every kind, none conflicting, with seeded jitter and a `chance`.
fn every_fault() -> Vec<FaultEcho> {
    vec![
        fault(
            "lose-pay",
            "drop",
            "c2a",
            &[
                ("nth", msgs(3)),
                ("chance", Value::Rate(WireRate::new("0.5").unwrap())),
            ],
        ),
        fault("slow-pay", "delay", "c2a", &[("by", ms(40))]),
        fault("twice", "duplicate", "a2c", &[("after", ms(3))]),
        fault(
            "swap",
            "reorder",
            "c2a",
            &[("nth", msgs(2)), ("hold", ms(30))],
        ),
        fault(
            "crash-early",
            "crash-before-commit",
            "api",
            &[("nth", qty(4, "commits"))],
        ),
        fault(
            "crash-late",
            "crash-after-commit",
            "api",
            &[("nth", qty(2, "commits")), ("restart-after", ms(20))],
        ),
        fault(
            "slow-psp",
            "dependency-slow",
            "psp",
            &[("by", ms(25)), ("for", ms(60))],
        ),
        fault(
            "psp-down",
            "dependency-down",
            "psp",
            &[("at", ms(200)), ("for", ms(50))],
        ),
        fault(
            "cut",
            "partition",
            "a2c",
            &[("at", ms(90)), ("for", ms(15))],
        ),
        fault("skew", "clock-skew", "api", &[("by", ms(-3000))]),
        fault(
            "forge",
            "inject-message",
            "p2a",
            &[("op", text("charged")), ("at", ms(7))],
        ),
        fault(
            "replay",
            "inject-message",
            "c2a",
            &[("replay", Value::Bool(true)), ("after", ms(60))],
        ),
        fault(
            "lag",
            "replica-lag",
            "db",
            &[("by", ms(1500)), ("at", ms(5))],
        ),
        fault(
            "fail-open",
            "policy-bypass",
            "api",
            &[("at", ms(1)), ("for", ms(2))],
        ),
    ]
}

fn digest(trace: &Trace) -> u64 {
    let text: String = format!("{trace:?}");
    text.bytes().fold(0xcbf2_9ce4_8422_2325, |h, b| {
        (h ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3)
    })
}

fn full_run(seed: u64) -> (Trace, FaultReport) {
    Toy::new(seed, &plan(every_fault()), true).unwrap().run()
}

#[test]
fn every_fault_kind_is_covered_by_the_determinism_plan() {
    let kinds: std::collections::BTreeSet<&str> = every_fault()
        .iter()
        .map(|f| f.kind.as_str())
        .map(|k| FaultKind::from_name(k).unwrap().as_str())
        .collect();
    // `concurrent-pair` needs a model that declares a pair, and the rail faults a rail
    // adapter; `tests/concurrent_pair.rs` and `tests/rail_faults.rs` cover their
    // determinism, so these pinned digests stay byte-identical.
    let later = ["concurrent-pair", "late-return", "file-replay"];
    assert_eq!(kinds.len() + later.len(), FaultKind::ALL.len());
    assert!(later.iter().all(|k| !kinds.contains(k)));
}

#[test]
fn same_plan_and_seed_give_the_same_trace() {
    for seed in 0..200 {
        let (a, ra) = full_run(seed);
        let (b, rb) = full_run(seed);
        assert_eq!(a, b, "seed {seed}");
        assert_eq!(ra, rb, "seed {seed}");
        assert_eq!(a.faults().len(), 14);
        let events = a.events();
        assert!(events.windows(2).all(|w| w[0].t <= w[1].t));
        for (n, ev) in events.iter().enumerate() {
            assert_eq!(ev.seq as usize, n);
        }
    }
}

#[test]
fn every_fault_takes_effect_for_some_seed() {
    let mut seen = vec![0u32; every_fault().len()];
    for seed in 0..200 {
        let (_, r) = full_run(seed);
        for (n, o) in r.outcomes.iter().enumerate() {
            seen[n] += o.effects;
        }
    }
    let idle: Vec<String> = every_fault()
        .iter()
        .zip(&seen)
        .filter(|(_, n)| **n == 0)
        .map(|(f, _)| String::from(f.id.as_str()))
        .collect();
    assert!(idle.is_empty(), "never took effect: {idle:?}");
}

#[test]
fn distinct_seeds_give_distinct_traces_under_faults() {
    let distinct: std::collections::BTreeSet<u64> =
        (0..50).map(|s| digest(&full_run(s).0)).collect();
    assert!(distinct.len() > 45, "only {} distinct", distinct.len());
}

#[test]
fn golden_digests_under_every_fault() {
    // Pinned: a change here means the fault engine's behaviour changed.
    let got: Vec<(u64, u64)> = [0, 42, u64::MAX]
        .into_iter()
        .map(|s| (s, digest(&full_run(s).0)))
        .collect();
    let expected = vec![
        (0, 0xcb30_8a77_0e70_5dc8),
        (42, 0x3fc3_de13_4ebe_deee),
        (u64::MAX, 0x06e2_345c_3bd8_c6e5),
    ];
    assert_eq!(got, expected, "digests: {got:x?}");
}

// ---------------------------------------------------------------- ordering at equal times

/// One client sends one `pay` with a `done` marker on its receive, under `faults`, and the
/// run steps to the end.
fn one_send(faults: Vec<FaultEcho>) -> (Trace, FaultReport) {
    let mut e: Engine<u8> = Engine::new(Config::new(slug("toy"), slug("ties"), 0)).unwrap();
    e.declare_actor(actor("client"), slug("client")).unwrap();
    e.declare_actor(actor("api"), slug("service")).unwrap();
    e.declare_edge(edge("c2a"), actor("client"), actor("api"))
        .unwrap();
    e.install_faults(&plan(faults), &FaultKind::ALL).unwrap();
    e.send(Outgoing {
        actor: actor("client"),
        edge: edge("c2a"),
        payload: SendPayload::new(MsgId::new("m1").unwrap(), slug("pay")),
        latency: dur(30),
        on_send: Annotations::NONE,
        on_receive: Annotations::marker(slug("done")),
        data: 0,
    })
    .unwrap();
    while e.step().unwrap().is_some() {}
    let report = e.fault_report();
    (e.finish().unwrap(), report)
}

#[test]
fn a_duplicate_at_the_same_time_arrives_after_the_original() {
    let (t, r) = one_send(vec![fault(
        "twice",
        "duplicate",
        "c2a",
        &[("after", ms(0))],
    )]);
    let rx = receives(&t, "m1");
    assert_eq!(rx.len(), 2);
    assert_eq!(rx[0].t, rx[1].t);
    // The original's narration lands on the original, not on its copy.
    assert!(matches!(&rx[0].payload, Payload::Receive(p) if !p.duplicate));
    assert_eq!(rx[0].annotations.marker, Some(slug("done")));
    assert!(matches!(&rx[1].payload, Payload::Receive(p) if p.duplicate));
    assert_eq!(rx[1].annotations.marker, None);
    assert_eq!(effects(&r), vec![1]);
}

#[test]
fn a_replay_at_the_same_time_is_sent_after_the_original_arrives() {
    let (t, r) = one_send(vec![fault(
        "again",
        "inject-message",
        "c2a",
        &[("replay", Value::Bool(true)), ("after", ms(0))],
    )]);
    let order: Vec<(&str, &str)> = t
        .events()
        .iter()
        .map(|e| match &e.payload {
            Payload::Send(p) => ("send", p.msg.as_str()),
            Payload::Receive(p) => ("receive", p.msg.as_str()),
            _ => ("other", ""),
        })
        .collect();
    assert_eq!(
        order,
        [
            ("send", "m1"),
            ("receive", "m1"),
            ("send", "inj-1"),
            ("receive", "inj-1")
        ]
    );
    assert_eq!(effects(&r), vec![1]);
}

#[test]
fn a_message_a_partition_loses_is_not_counted_as_delayed() {
    let (t, r) = one_send(vec![
        fault("slow", "delay", "c2a", &[("by", ms(50))]),
        fault(
            "cut",
            "partition",
            "c2a",
            &[("at", ms(40)), ("for", ms(10))],
        ),
    ]);
    assert_eq!(drops(&t).len(), 1);
    assert!(receives(&t, "m1").is_empty());
    // The delay never took effect; the partition did.
    assert_eq!(effects(&r), vec![0, 1]);
}
