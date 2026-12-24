//! The replication model (P1-36, lesson C1). In `async`, a crash of the primary loses a payment
//! that has an answer, and the new primary gives its number again. In `sync`, no crash loses one,
//! but a replica that is down stops the answers. Snapshots (`insta`) pin the four runs.
//!
//! Every test sits in module `replication`, so `cargo test -p sim-models replication` selects them.
#![cfg(feature = "module-c")]
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::panic,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    reason = "test code: a failure should stop the test"
)]

mod replication {
    use std::collections::BTreeSet;
    use std::fmt::Write as _;
    use std::time::Instant;

    use sim_core::model::{self, Finished, Model, Request};
    use sim_core::trace::{
        Amount, FaultEcho, Fields, InvariantStatus, Payload, Quantity, Value, WireMoney,
    };
    use sim_core::{Error, FaultKind, Money, Slug, Text};
    use sim_models::replication::{
        ANSWER_ON_TIME, LedgerReplication, MARKERS, MAX_SENDS, Node, PAID_PAYMENT_KEPT, PAYMENTS,
        State, VARIANT,
    };

    type Params<'a> = &'a [(&'a str, Value)];

    fn slug(s: &str) -> Slug {
        Slug::new(s).unwrap()
    }

    fn word(s: &str) -> Value {
        Value::Text(Text::new(s).unwrap())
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

    fn design(name: &str) -> (&'static str, Value) {
        (VARIANT, word(name))
    }

    fn fault(kind: &str, target: &str, params: Params) -> FaultEcho {
        let mut fields = Fields::new();
        for (k, v) in params {
            fields.insert(slug(k), v.clone()).unwrap();
        }
        FaultEcho {
            id: slug("fault"),
            kind: slug(kind),
            target: slug(target),
            params: (!params.is_empty()).then_some(fields),
        }
    }

    /// The teaching fault: the primary stops when it has the second row.
    fn crash() -> FaultEcho {
        fault(
            "crash-after-commit",
            "primary",
            &[("nth", qty(2, "commits"))],
        )
    }

    fn replica_down() -> FaultEcho {
        fault("dependency-down", "replica", &[])
    }

    fn try_run(params: Params, faults: &[FaultEcho]) -> Result<Finished<State>, Error> {
        let mut r = Request::new(slug("test"), 7);
        for (k, v) in params {
            r.params.insert(slug(k), v.clone()).unwrap();
        }
        for f in faults {
            r.faults.push(f.clone()).unwrap();
        }
        model::run(&LedgerReplication, &r)
    }

    fn run(variant: &str, faults: &[FaultEcho]) -> Finished<State> {
        try_run(&[design(variant)], faults).unwrap()
    }

    /// The invariants that were violated at any point of the run.
    fn broken(f: &Finished<State>) -> BTreeSet<&str> {
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Invariant(p) if p.status == InvariantStatus::Violated => {
                    Some(p.id.as_str())
                }
                _ => None,
            })
            .collect()
    }

    /// `(time, discrepancy)` of each result of the money invariant, in minor units.
    fn missing(f: &Finished<State>) -> Vec<(u64, i128)> {
        let minor = |m: WireMoney| Money::from_wire(m).unwrap().minor();
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Invariant(p) if p.id.as_str() == PAID_PAYMENT_KEPT => {
                    match p.discrepancy {
                        Amount::Money(m) => Some((e.t.as_millis(), minor(m))),
                        Amount::Quantity(_) => panic!("the invariant is about money"),
                    }
                }
                _ => None,
            })
            .collect()
    }

    /// `(time, name)` of each marker.
    fn markers(f: &Finished<State>) -> Vec<(u64, &str)> {
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| {
                let marker = e.annotations.marker.as_ref()?;
                Some((e.t.as_millis(), marker.as_str()))
            })
            .collect()
    }

    /// `(time, reference)` of each `send` of `op`.
    fn sends(f: &Finished<State>, op: &str) -> Vec<(u64, String)> {
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Send(p) if p.op.as_str() == op => Some((
                    e.t.as_millis(),
                    p.reference.as_ref().unwrap().as_str().to_owned(),
                )),
                _ => None,
            })
            .collect()
    }

    // ---- No fault ----

    #[test]
    fn the_two_designs_keep_each_payment_with_no_fault() {
        for variant in ["async", "sync"] {
            let f = run(variant, &[]);
            assert!(broken(&f).is_empty());
            assert_eq!(f.state.app_state(), "done");
            assert_eq!(f.state.current(), Node::Primary);
            for node in [Node::Primary, Node::Replica] {
                assert_eq!(f.state.number(node, 1), Some(1));
                assert_eq!(f.state.number(node, 2), Some(2));
            }
        }
    }

    /// The price of `sync`: one round trip to the replica in each answer.
    #[test]
    fn sync_answers_one_round_trip_later() {
        let first = |variant| {
            markers(&run(variant, &[]))
                .iter()
                .find(|m| m.1 == "paid")
                .unwrap()
                .0
        };
        assert_eq!(first("async"), 60);
        assert_eq!(first("sync"), 100);
    }

    // ---- The crash of the primary ----

    #[test]
    fn async_loses_a_payment_that_has_an_answer() {
        let f = run("async", &[crash()]);
        assert_eq!(broken(&f), BTreeSet::from([PAID_PAYMENT_KEPT]));
        assert_eq!(f.state.lost().collect::<Vec<_>>(), [1]);
        assert!(f.state.is_answered(1));
        // The loss is exact, and it occurs at the failover.
        assert_eq!(
            missing(&f),
            [(0, 0), (80, 0), (340, -12_000), (580, -12_000)]
        );
        // The app sends the second payment again. It takes the number of the lost payment.
        assert_eq!(f.state.number(Node::Primary, 1), Some(1));
        assert_eq!(f.state.number(Node::Replica, 2), Some(1));
        assert_eq!(f.state.app_state(), "done");
        assert_eq!(
            markers(&f),
            [
                (0, "start"),
                (40, "posted"),
                (60, "paid"),
                (140, "primary-crashed"),
                (340, "primary-timeout"),
                (340, "promoted"),
                (340, "payment-lost"),
                (500, "pay-retried"),
                (540, "number-reused"),
                (580, "done"),
            ]
        );
    }

    /// The payments service stops waiting for `pay-2`, then the replica becomes the primary. The
    /// service is `up` again when the app sends `pay-2` again.
    #[test]
    fn the_service_times_out_before_the_failover() {
        for (variant, first) in [("async", "m6"), ("sync", "m8")] {
            let f = run(variant, &[crash()]);
            let seen: Vec<_> = f
                .run
                .trace
                .events()
                .iter()
                .filter_map(|e| match &e.payload {
                    Payload::Timeout(p) => Some((
                        e.t.as_millis(),
                        format!("{} {}", p.msg.as_str(), p.after.as_millis()),
                    )),
                    Payload::State(p) if e.t.as_millis() > 200 => {
                        Some((e.t.as_millis(), p.to.as_str().to_owned()))
                    }
                    _ => None,
                })
                .collect();
            assert_eq!(
                seen,
                [
                    (340, format!("{first} 220")),
                    (340, "primary".to_owned()),
                    (520, "up".to_owned()),
                    (580, "done".to_owned()),
                ]
            );
        }
        // No crash, no timeout.
        let f = run("sync", &[replica_down()]);
        assert!(!markers(&f).iter().any(|m| m.1 == "primary-timeout"));
    }

    /// An `ok` ends the wait for its payment only. The service waits for a `post` with no `ok`.
    #[test]
    fn an_ok_ends_the_wait_of_the_service() {
        for variant in ["async", "sync"] {
            let f = run(variant, &[]);
            assert_eq!(f.state.waits_for().count(), 0, "{variant}");
        }
        // `dependency-down` starts no failover, so the service waits for each `post` of `pay-2`.
        let at = fault("dependency-down", "primary", &[("at", ms(100))]);
        let f = run("async", &[at]);
        let waits: BTreeSet<_> = f.state.waits_for().collect();
        assert!(f.state.is_answered(1));
        assert_eq!(waits, BTreeSet::from([2]));
        // After a failover, it waits for no `ok` of the old primary.
        let f = run("async", &[crash()]);
        assert_eq!(f.state.waits_for().count(), 0);
    }

    #[test]
    fn sync_keeps_each_payment_under_the_same_crash() {
        for kind in ["crash-before-commit", "crash-after-commit"] {
            let mut f = crash();
            f.kind = slug(kind);
            let f = run("sync", &[f]);
            assert!(broken(&f).is_empty());
            assert_eq!(f.state.current(), Node::Replica);
            assert_eq!(f.state.lost().count(), 0);
            assert_eq!(f.state.number(Node::Replica, 1), Some(1));
            assert_eq!(f.state.number(Node::Replica, 2), Some(2));
            let seen: Vec<_> = markers(&f).iter().map(|m| m.1).collect();
            assert!(!seen.contains(&"payment-lost") && !seen.contains(&"number-reused"));
            assert_eq!(f.state.app_state(), "done");
        }
    }

    /// The primary is back before the check: it has its rows, so no payment is lost.
    #[test]
    fn a_fast_restart_starts_no_failover() {
        for variant in ["async", "sync"] {
            let mut c = crash();
            let mut params = c.params.take().unwrap();
            params.insert(slug("restart-after"), ms(100)).unwrap();
            c.params = Some(params);
            let f = run(variant, &[c]);
            assert!(broken(&f).is_empty());
            assert_eq!(f.state.current(), Node::Primary);
            assert_eq!(f.state.app_state(), "done");
            // The primary continues the copies.
            assert_eq!(f.state.number(Node::Replica, 2), Some(2));
        }
    }

    /// A copy that arrives after the failover does not go into the new primary. It arrives at
    /// 411 ms: after the failover, and before the app sends `pay-2` again.
    #[test]
    fn the_new_primary_refuses_a_late_copy() {
        let mut late = fault("delay", "primary-to-replica", &[("by", ms(350))]);
        late.id = slug("late");
        let params = [
            design("async"),
            ("copy-lag", ms(1)),
            (PAYMENTS, qty(2, "payments")),
        ];
        let f = try_run(&params, &[crash(), late]).unwrap();
        assert_eq!(f.state.lost().collect::<Vec<_>>(), [1]);
        assert_eq!(f.state.number(Node::Replica, 1), None);
        assert_eq!(f.state.number(Node::Replica, 2), Some(1));
    }

    /// The old primary is back after the failover. A late `post` writes nothing in it.
    #[test]
    fn the_old_primary_is_fenced() {
        let mut c = crash();
        c.params = None;
        let mut fields = Fields::new();
        fields.insert(slug("restart-after"), ms(300)).unwrap();
        c.params = Some(fields);
        let mut late = fault(
            "delay",
            "payments-to-primary",
            &[("nth", qty(2, "messages")), ("by", ms(1_000))],
        );
        late.id = slug("late");
        let f = run("sync", &[c, late]);
        assert_eq!(f.state.current(), Node::Replica);
        assert_eq!(f.state.number(Node::Primary, 2), None);
        assert!(broken(&f).is_empty());
    }

    // ---- The replica is down ----

    #[test]
    fn a_replica_that_is_down_stops_sync_and_not_async() {
        let f = run("async", &[replica_down()]);
        assert!(broken(&f).is_empty());
        assert_eq!(f.state.app_state(), "done");

        let f = run("sync", &[replica_down()]);
        assert_eq!(broken(&f), BTreeSet::from([ANSWER_ON_TIME]));
        assert_eq!(f.state.app_state(), "unknown");
        assert_eq!(sends(&f, "paid").len(), 0);
        assert_eq!(f.state.current(), Node::Primary);
        // The primary has the two rows, but it does not answer.
        assert_eq!(f.state.number(Node::Primary, 2), Some(2));
        assert_eq!(f.state.number(Node::Replica, 1), None);
        assert!(markers(&f).contains(&(1_500, "answer-late")));
    }

    /// The replica is back after one second: the copies start again and the answers go out.
    #[test]
    fn sync_continues_when_the_replica_is_back() {
        let short = fault("dependency-down", "replica", &[("for", ms(1_000))]);
        let f = run("sync", &[short]);
        assert!(broken(&f).is_empty());
        assert_eq!(f.state.app_state(), "done");
        // The app sent `pay-2` again before the answer, so `pay-2` gets a second answer.
        assert_eq!(
            sends(&f, "paid"),
            [
                (1_300, "pay-1".to_owned()),
                (1_340, "pay-2".to_owned()),
                (1_360, "pay-2".to_owned()),
            ]
        );
    }

    #[test]
    fn the_copies_stop_so_that_the_run_ends() {
        let f = run("async", &[replica_down()]);
        assert_eq!(sends(&f, "copy").len(), usize::from(MAX_SENDS));
        assert!(sends(&f, "copy").iter().all(|(_, r)| r == "pay-1"));
    }

    // ---- The contract with the lesson ----

    #[test]
    fn the_declaration_is_what_the_lesson_uses() {
        assert_eq!(LedgerReplication.id(), "ledger-replication");
        assert_eq!(LedgerReplication.markers(), MARKERS);
        for kind in [
            FaultKind::CrashAfterCommit,
            FaultKind::DependencyDown,
            FaultKind::Partition,
        ] {
            assert!(LedgerReplication.supported_faults().contains(&kind));
        }
        let lag = fault("replica-lag", "replica", &[("by", ms(100))]);
        assert!(matches!(try_run(&[], &[lag]), Err(Error::Fault(_))));
    }

    /// The runs together record each marker, so a lesson can use each one.
    #[test]
    fn each_marker_is_in_a_run() {
        let seen: BTreeSet<String> = [
            run("async", &[]),
            run("async", &[crash()]),
            run("sync", &[replica_down()]),
        ]
        .iter()
        .flat_map(|f| {
            markers(f)
                .into_iter()
                .map(|m| m.1.to_owned())
                .collect::<Vec<_>>()
        })
        .collect();
        assert_eq!(seen, MARKERS.iter().map(|&m| m.to_owned()).collect());
    }

    /// NEP-24 and NEP-25: a packet label has four letters or fewer, and an answer does not have
    /// the label of its command.
    #[test]
    fn packet_labels_are_short() {
        let mut ops = BTreeSet::new();
        for f in [run("async", &[crash()]), run("sync", &[])] {
            for e in f.run.trace.events() {
                if let Payload::Send(p) = &e.payload {
                    ops.insert(p.op.as_str().to_owned());
                }
            }
        }
        let expected = ["ack", "copy", "ok", "paid", "pay", "post"];
        assert_eq!(ops.iter().map(String::as_str).collect::<Vec<_>>(), expected);
        assert!(ops.iter().all(|op| op.len() <= 4));
    }

    #[test]
    fn each_run_is_short() {
        for variant in ["async", "sync"] {
            for faults in [vec![], vec![crash()], vec![replica_down()]] {
                let start = Instant::now();
                let f = run(variant, &faults);
                assert!(start.elapsed().as_millis() < 50);
                assert!(f.run.trace.events().len() <= 70);
            }
        }
    }

    // ---- Snapshots ----

    fn render(f: &Finished<State>) -> String {
        let mut out = String::new();
        for e in f.run.trace.events() {
            let actor = e.actor.as_ref().map_or("-", |a| a.as_str());
            let via = e
                .edge
                .as_ref()
                .map_or(String::new(), |x| format!(" via {}", x.as_str()));
            let marker = e
                .annotations
                .marker
                .as_ref()
                .map_or(String::new(), |m| format!(" [{}]", m.as_str()));
            writeln!(
                out,
                "{:>4} {:>5}ms {} {actor}{via}{marker} {:?}",
                e.seq,
                e.t.as_millis(),
                e.payload.kind().as_str(),
                e.payload
            )
            .unwrap();
        }
        out
    }

    #[test]
    fn snapshot_async_crash() {
        insta::assert_snapshot!(render(&run("async", &[crash()])));
    }

    #[test]
    fn snapshot_sync_crash() {
        insta::assert_snapshot!(render(&run("sync", &[crash()])));
    }

    #[test]
    fn snapshot_async_replica_down() {
        insta::assert_snapshot!(render(&run("async", &[replica_down()])));
    }

    #[test]
    fn snapshot_sync_replica_down() {
        insta::assert_snapshot!(render(&run("sync", &[replica_down()])));
    }
}
