//! The dual write and outbox model (P1-05): the dual write breaks one invariant in each
//! direction (a missing event, a phantom event); the outbox holds both under every supported
//! fault, at every place the fault can strike; a relay crash between the publish and the
//! checkpoint shows as a duplicate; every marker is reachable; runs are deterministic.
//! Snapshots (`insta`) pin both designs under crash faults.
//!
//! Every test sits in module `outbox`, so `cargo test -p sim-models outbox` selects them all.
#![cfg(feature = "module-d")]
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    reason = "test code: a failure should stop the test"
)]

mod outbox {
    use std::collections::BTreeSet;
    use std::fmt::Write as _;
    use std::time::Instant;

    use sim_core::model::{self, Finished, Model, Request};
    use sim_core::trace::{
        Amount, FaultEcho, Fields, InvariantStatus, Payload, Quantity, Side, Value, WireMoney,
    };
    use sim_core::{Currency, Error, FaultKind, Money, Slug, Text, Trace};
    use sim_models::outbox::{
        AMOUNT, EVENT_HAS_POSTING, GAP, LATENCY, MARKERS, ORDER, PAYMENTS, POSTING_HAS_EVENT,
        RELAY_LAG, RETRY_AFTER, State, TransactionalOutbox, VARIANT, Variant,
    };

    const SEED: u64 = 7;
    const EDGES: [&str; 8] = [
        "app-to-payments",
        "payments-to-app",
        "payments-to-broker",
        "outbox-to-relay",
        "relay-to-broker",
        "broker-to-relay",
        "broker-to-notifications",
        "notifications-to-broker",
    ];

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

    fn ledger_first() -> Vec<(&'static str, Value)> {
        vec![(VARIANT, word("dual-write"))]
    }

    fn event_first() -> Vec<(&'static str, Value)> {
        vec![(VARIANT, word("dual-write")), (ORDER, word("event-first"))]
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

    /// A crash at the first commit point of `actor`, which stays down.
    fn crash(kind: &str, actor: &str) -> FaultEcho {
        fault(kind, actor, &[])
    }

    /// The teaching fault: the relay crashes after the publish and before the checkpoint, and
    /// is back 100 ms later.
    fn relay_crash() -> FaultEcho {
        fault(
            "crash-before-commit",
            "relay",
            &[("restart-after", ms(100))],
        )
    }

    fn try_run(params: Params, faults: &[FaultEcho]) -> Result<Finished<State>, Error> {
        let mut r = Request::new(slug("test"), SEED);
        for (k, v) in params {
            r.params.insert(slug(k), v.clone()).unwrap();
        }
        for f in faults {
            r.faults.push(f.clone()).unwrap();
        }
        model::run(&TransactionalOutbox, &r)
    }

    fn run(params: Params, faults: &[FaultEcho]) -> Finished<State> {
        try_run(params, faults).unwrap()
    }

    /// The invariants that were violated at any point of the run.
    fn broken(f: &Finished<State>) -> BTreeSet<String> {
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Invariant(p) if p.status == InvariantStatus::Violated => {
                    Some(p.id.as_str().to_owned())
                }
                _ => None,
            })
            .collect()
    }

    /// The last measured value of an invariant.
    fn measured(f: &Finished<State>, id: &str) -> i128 {
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Invariant(p) if p.id.as_str() == id => match &p.measured {
                    Amount::Quantity(q) => Some(q.qty),
                    Amount::Money(_) => None,
                },
                _ => None,
            })
            .next_back()
            .unwrap()
    }

    fn markers(t: &Trace) -> Vec<&str> {
        t.events()
            .iter()
            .filter_map(|e| e.annotations.marker.as_ref().map(Slug::as_str))
            .collect()
    }

    /// `(time, key, attempt)` of each send with operation `op`.
    fn sends(f: &Finished<State>, op: &str) -> Vec<(u64, String, Option<u16>)> {
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Send(p) if p.op.as_str() == op => Some((
                    e.t.as_millis(),
                    p.key.as_ref().map_or("", Text::as_str).to_owned(),
                    p.attempt,
                )),
                _ => None,
            })
            .collect()
    }

    fn sent(f: &Finished<State>, payments: u32) -> Vec<u32> {
        (1..=payments).map(|p| f.state.messages_sent(p)).collect()
    }

    // ---- No fault --------------------------------------------------------------------------

    #[test]
    fn every_design_agrees_with_no_fault() {
        for params in [ledger_first(), event_first(), vec![]] {
            let f = run(&params, &[]);
            assert!(broken(&f).is_empty());
            assert_eq!(f.state.ledger().entries(), 2);
            assert_eq!(sent(&f, 2), [1, 1]);
            assert_eq!(f.state.app_state(), "done");
            assert_eq!(f.state.pending(), &[] as &[u32]);
        }
    }

    // ---- The dual write breaks -------------------------------------------------------------

    #[test]
    fn dual_write_crash_after_the_commit_loses_the_event() {
        let f = run(&ledger_first(), &[crash("crash-after-commit", "payments")]);
        assert_eq!(broken(&f), BTreeSet::from([POSTING_HAS_EVENT.to_owned()]));
        assert_eq!(measured(&f, POSTING_HAS_EVENT), 1);
        assert!(f.state.is_posted(1));
        assert_eq!(f.state.accepted().count(), 0);
        assert_eq!(sent(&f, 2), [0, 0]);
    }

    #[test]
    fn dual_write_crash_before_the_commit_leaves_a_phantom_event() {
        let f = run(&event_first(), &[crash("crash-before-commit", "payments")]);
        assert_eq!(broken(&f), BTreeSet::from([EVENT_HAS_POSTING.to_owned()]));
        assert_eq!(measured(&f, EVENT_HAS_POSTING), 1);
        // Nothing in the ledger, and the customer got a message about it.
        assert_eq!(f.state.ledger().entries(), 0);
        assert_eq!(sent(&f, 2), [1, 0]);
        assert!(markers(&f.run.trace).contains(&"phantom-notified"));
    }

    #[test]
    fn dual_write_loses_the_event_when_the_publish_is_dropped() {
        for params in [ledger_first(), event_first()] {
            let f = run(&params, &[fault("drop", "payments-to-broker", &[])]);
            assert_eq!(broken(&f), BTreeSet::from([POSTING_HAS_EVENT.to_owned()]));
            assert_eq!(sent(&f, 2), [0, 1]);
            // Nobody sees an error: the app has both answers.
            assert_eq!(f.state.app_state(), "done");
        }
    }

    /// Each order is safe from the crash that breaks the other.
    #[test]
    fn each_order_breaks_in_one_direction_only() {
        let before = [crash("crash-before-commit", "payments")];
        let after = [crash("crash-after-commit", "payments")];
        assert!(broken(&run(&ledger_first(), &before)).is_empty());
        assert!(broken(&run(&event_first(), &after)).is_empty());
    }

    /// A restart does not repair the loss: the ledger has no note of what it still owes.
    #[test]
    fn a_restart_does_not_bring_the_lost_event_back() {
        let f = run(
            &ledger_first(),
            &[fault(
                "crash-after-commit",
                "payments",
                &[("restart-after", ms(100))],
            )],
        );
        assert_eq!(measured(&f, POSTING_HAS_EVENT), 1);
        assert_eq!(sent(&f, 2), [0, 1]);
    }

    // ---- The outbox holds ------------------------------------------------------------------

    /// The faults that break the dual write, against the outbox with the same seed.
    #[test]
    fn outbox_holds_under_the_faults_that_break_the_dual_write() {
        let after = run(&[], &[crash("crash-after-commit", "payments")]);
        assert!(broken(&after).is_empty());
        // The service is down, and the relay still delivers the event.
        assert_eq!(sent(&after, 2), [1, 0]);

        let before = run(&[], &[crash("crash-before-commit", "payments")]);
        assert!(broken(&before).is_empty());
        assert_eq!(before.state.ledger().entries(), 0);
        assert!(before.state.outbox().is_empty());
        assert_eq!(before.state.accepted().count(), 0);

        let lost = run(&[], &[fault("drop", "relay-to-broker", &[])]);
        assert!(broken(&lost).is_empty());
        assert_eq!(sent(&lost, 2), [1, 1]);
        assert_eq!(sends(&lost, "publish")[1], (260, "evt-1".into(), Some(2)));
    }

    /// Every supported kind, on every edge or actor, at every match, across timings: both
    /// invariants hold at every event, and every posted payment reaches the customer.
    #[test]
    fn outbox_holds_under_every_supported_fault() {
        let timings: [Vec<(&str, Value)>; 4] = [
            vec![(PAYMENTS, qty(3, PAYMENTS))],
            // Payments overlap.
            vec![(PAYMENTS, qty(4, PAYMENTS)), (GAP, ms(1))],
            // Rows are sent again while still in progress.
            vec![(GAP, ms(30)), (RETRY_AFTER, ms(15))],
            vec![(LATENCY, ms(1)), (RELAY_LAG, ms(500)), (GAP, ms(50))],
        ];
        let mut faults = Vec::new();
        for kind in TransactionalOutbox.supported_faults() {
            for nth in 1..=5 {
                let by = |name: &'static str, n| (name, ms(n));
                match kind {
                    FaultKind::CrashBeforeCommit | FaultKind::CrashAfterCommit => {
                        for actor in ["payments", "relay"] {
                            for after in [1, 100, 5_000] {
                                let p = [("nth", qty(nth, "commits")), by("restart-after", after)];
                                faults.push(fault(kind.as_str(), actor, &p));
                            }
                        }
                    }
                    FaultKind::Drop | FaultKind::Duplicate | FaultKind::Delay => {
                        for edge in EDGES {
                            for (count, wait) in [(1, 10), (3, 350)] {
                                let mut p = vec![
                                    ("nth", qty(nth, "messages")),
                                    ("count", qty(count, "messages")),
                                ];
                                match kind {
                                    FaultKind::Duplicate => p.push(by("after", wait)),
                                    FaultKind::Delay => p.push(by("by", wait)),
                                    _ => {}
                                }
                                faults.push(fault(kind.as_str(), edge, &p));
                            }
                        }
                    }
                    other => panic!("no case for {other}"),
                }
            }
        }
        let mut effects = 0;
        for params in &timings {
            for fault in &faults {
                let f = run(params, std::slice::from_ref(fault));
                effects += f.run.faults.outcomes[0].effects;
                assert!(broken(&f).is_empty(), "{params:?} {fault:?}");
                assert!(f.state.pending().is_empty(), "{params:?} {fault:?}");
                for p in 1..=4 {
                    assert_eq!(
                        f.state.messages_sent(p) > 0,
                        f.state.is_posted(p),
                        "payment {p} {params:?} {fault:?}"
                    );
                }
            }
        }
        assert!(effects > 1_000, "{effects} effects");
    }

    /// Several faults in one run: both services crash, and messages are lost, late and doubled.
    #[test]
    fn outbox_holds_under_faults_together() {
        for nth in 1..=4 {
            for wait in [1, 90, 210, 700] {
                let mut faults = vec![
                    fault(
                        "crash-after-commit",
                        "payments",
                        &[("restart-after", ms(wait))],
                    ),
                    fault(
                        "crash-before-commit",
                        "relay",
                        &[("nth", qty(nth, "commits")), ("restart-after", ms(wait))],
                    ),
                    fault("drop", "broker-to-relay", &[("nth", qty(nth, "messages"))]),
                    fault("delay", "relay-to-broker", &[("by", ms(wait))]),
                    fault("duplicate", "outbox-to-relay", &[("after", ms(wait))]),
                    fault("drop", "broker-to-notifications", &[]),
                ];
                for (n, f) in faults.iter_mut().enumerate() {
                    f.id = slug(&format!("fault-{n}"));
                }
                let f = run(&[(PAYMENTS, qty(4, PAYMENTS))], &faults);
                assert!(broken(&f).is_empty(), "{nth} {wait}");
                assert!(f.state.pending().is_empty(), "{nth} {wait}");
                for p in 1..=4 {
                    assert_eq!(f.state.messages_sent(p) > 0, f.state.is_posted(p));
                }
            }
        }
    }

    /// The dual write has no outbox and no relay, so its run does not declare them. A fault on
    /// one of them is refused.
    #[test]
    fn a_dual_write_run_has_no_outbox_and_no_relay() {
        for params in [ledger_first(), event_first()] {
            let f = run(&params, &[]);
            let actors: Vec<&str> = f.run.trace.actors().iter().map(|a| a.id.as_str()).collect();
            assert_eq!(
                actors,
                ["app", "payments", "ledger", "broker", "notifications"]
            );
            let edges: Vec<&str> = f.run.trace.edges().iter().map(|e| e.id.as_str()).collect();
            assert_eq!(
                edges,
                [
                    "app-to-payments",
                    "payments-to-app",
                    "payments-to-broker",
                    "broker-to-notifications",
                    "notifications-to-broker"
                ]
            );
            assert!(try_run(&params, &[relay_crash()]).is_err());
        }
    }

    /// After a long outage the relay gets the waiting row soon, and not after a wait as long as
    /// the outage.
    #[test]
    fn publishing_resumes_soon_after_a_long_relay_outage() {
        for outage in [10_000, 600_000, 7_200_000, 86_400_000] {
            let f = run(
                &[],
                &[fault(
                    "crash-before-commit",
                    "relay",
                    &[("restart-after", ms(outage))],
                )],
            );
            // The crash is at 100 ms.
            let back = u64::try_from(outage).unwrap() + 100;
            let resumed = sends(&f, "publish")[1].0;
            assert!(
                (back..=back + 60_000).contains(&resumed),
                "{outage} {resumed}"
            );
            assert_eq!(f.state.pending(), &[] as &[u32]);
        }
    }

    /// The broker delivers each copy it accepted as attempt 1, also a republished one.
    #[test]
    fn a_republished_event_is_attempt_1_of_a_new_copy() {
        let f = run(&[], &[relay_crash()]);
        let attempts: Vec<_> = sends(&f, "event").into_iter().map(|s| (s.1, s.2)).collect();
        assert_eq!(
            attempts,
            [
                ("evt-1".into(), Some(1)),
                ("evt-1".into(), Some(1)),
                ("evt-2".into(), Some(1))
            ]
        );
    }

    #[test]
    fn a_relay_that_stays_down_leaves_events_late_and_not_lost() {
        for (kind, pending) in [
            ("crash-before-commit", vec![1, 2]),
            ("crash-after-commit", vec![2]),
        ] {
            let f = run(&[], &[crash(kind, "relay")]);
            assert!(broken(&f).is_empty());
            assert_eq!(f.state.pending(), pending);
        }
        // The longest restart a fault can name is still in time.
        let f = run(
            &[],
            &[fault(
                "crash-before-commit",
                "relay",
                &[("restart-after", ms(86_400_000))],
            )],
        );
        assert_eq!(f.state.pending(), &[] as &[u32]);
        assert_eq!(sent(&f, 2), [2, 1]);
    }

    // ---- At least once ---------------------------------------------------------------------

    #[test]
    fn a_relay_crash_between_publish_and_checkpoint_shows_a_duplicate() {
        let f = run(&[], &[relay_crash()]);
        assert!(broken(&f).is_empty());
        // The broker accepted the event, the relay crashed, and the same event goes out again.
        assert_eq!(
            sends(&f, "publish"),
            [
                (60, "evt-1".into(), Some(1)),
                (260, "evt-1".into(), Some(2)),
                (460, "evt-2".into(), Some(1)),
            ]
        );
        assert_eq!(f.state.accepted().collect::<Vec<_>>(), [1, 1, 2]);
        assert_eq!(sent(&f, 2), [2, 1]);
        // One posting for the payment, whatever the number of messages.
        assert_eq!(f.state.ledger().entries(), 2);

        // The story in the trace, in order.
        let seen = markers(&f.run.trace);
        let story: Vec<&str> = seen
            .into_iter()
            .filter(|m| {
                [
                    "published",
                    "relay-crashed",
                    "republished",
                    "checkpointed",
                    "duplicate-notified",
                ]
                .contains(m)
            })
            .collect();
        assert_eq!(
            story,
            [
                "published",
                "relay-crashed",
                "republished",
                "checkpointed",
                "duplicate-notified"
            ]
        );
        // The counter goes from 1 to 2 on the row the learner sees.
        let bumped = f.run.trace.events().iter().any(|e| {
            matches!(&e.payload, Payload::RowUpdate(p)
                if p.key.as_str() == "evt-1"
                    && p.changes[0].from == qty(1, "messages")
                    && p.changes[0].to == qty(2, "messages"))
        });
        assert!(bumped);
    }

    #[test]
    fn a_relay_crash_after_the_checkpoint_gives_no_duplicate() {
        let f = run(
            &[],
            &[fault(
                "crash-after-commit",
                "relay",
                &[("restart-after", ms(100))],
            )],
        );
        assert_eq!(sent(&f, 2), [1, 1]);
    }

    #[test]
    fn a_lost_acknowledgement_gives_a_duplicate() {
        for edge in ["broker-to-relay", "notifications-to-broker"] {
            let f = run(&[], &[fault("drop", edge, &[])]);
            assert!(broken(&f).is_empty());
            assert_eq!(sent(&f, 2), [2, 1], "{edge}");
        }
    }

    // ---- The outbox table and the relay ----------------------------------------------------

    /// Every row has a sequence stamp, counted in commit order, in the transaction of its
    /// posting.
    #[test]
    fn each_outbox_row_has_a_sequence_stamp_and_commits_with_its_posting() {
        let f = run(&[(PAYMENTS, qty(4, PAYMENTS))], &[]);
        let events = f.run.trace.events();
        let mut rows = 0;
        for (n, e) in events.iter().enumerate() {
            let Payload::RowInsert(p) = &e.payload else {
                continue;
            };
            if p.table.as_str() != "outbox" {
                continue;
            }
            rows += 1;
            assert_eq!(p.key.as_str(), format!("evt-{rows}"));
            assert_eq!(p.row.get(&slug("seq")), Some(&word(&rows.to_string())));
            assert_eq!(p.row.get(&slug("status")), Some(&word("pending")));
            // The two lines of the entry and the row are one `concurrent` group, at one time.
            let group = slug(&format!("entry-e{rows}"));
            for (line, side) in [(&events[n - 2], Side::Dr), (&events[n - 1], Side::Cr)] {
                assert!(matches!(&line.payload, Payload::PostEntry(l) if l.side == side));
                assert_eq!(line.annotations.concurrent.as_ref(), Some(&group));
                assert_eq!(line.t, e.t);
            }
            assert_eq!(e.annotations.concurrent.as_ref(), Some(&group));
        }
        assert_eq!(rows, 4);
        assert_eq!(f.state.checkpoint(), 4);
    }

    /// Rows wait for each other: the relay publishes in commit order, even when all of them
    /// commit before it reads the first.
    #[test]
    fn the_relay_publishes_in_commit_order() {
        let f = run(
            &[
                (PAYMENTS, qty(4, PAYMENTS)),
                (GAP, ms(1)),
                (RETRY_AFTER, ms(1_000)),
            ],
            &[fault("delay", "relay-to-broker", &[("by", ms(300))])],
        );
        let keys: Vec<String> = sends(&f, "publish").into_iter().map(|s| s.1).collect();
        assert_eq!(keys, ["evt-1", "evt-2", "evt-3", "evt-4"]);
    }

    /// The checkpoint passes a row only after the relay has the broker's answer about that row,
    /// even when late answers about earlier rows still arrive.
    #[test]
    fn the_checkpoint_waits_for_the_answer_about_its_own_row() {
        let f = run(
            &[
                (PAYMENTS, qty(4, PAYMENTS)),
                (GAP, ms(1)),
                (RETRY_AFTER, ms(15)),
            ],
            &[],
        );
        let mut answered = BTreeSet::new();
        let mut keys = std::collections::BTreeMap::new();
        let mut published = Vec::new();
        for e in f.run.trace.events() {
            match &e.payload {
                Payload::Send(p) => {
                    keys.insert(p.msg.clone(), p.key.clone());
                }
                Payload::Receive(p) if e.actor.as_ref().unwrap().as_str() == "relay" => {
                    if e.edge.as_ref().unwrap().as_str() == "broker-to-relay" {
                        answered.insert(keys[&p.msg].clone().unwrap());
                    }
                }
                Payload::RowUpdate(p) if p.table.as_str() == "outbox" => {
                    assert!(answered.contains(&p.key), "{} too early", p.key.as_str());
                    published.push(p.key.as_str().to_owned());
                }
                _ => {}
            }
        }
        assert_eq!(published, ["evt-1", "evt-2", "evt-3", "evt-4"]);
    }

    #[test]
    fn relay_lag_moves_the_publish() {
        for lag in [1, 40, 5_000] {
            let f = run(&[(RELAY_LAG, ms(lag)), (RETRY_AFTER, ms(60_000))], &[]);
            // The first payment commits at 20 ms.
            let at = i128::from(sends(&f, "publish")[0].0);
            assert_eq!(at, 20 + lag);
        }
    }

    #[test]
    fn a_repeated_payment_request_posts_once() {
        for params in [ledger_first(), event_first(), vec![]] {
            let f = run(
                &params,
                &[fault("duplicate", "app-to-payments", &[("after", ms(50))])],
            );
            assert_eq!(f.state.ledger().entries(), 2);
            assert_eq!(sent(&f, 2), [1, 1]);
        }
    }

    // ---- The rest --------------------------------------------------------------------------

    #[test]
    fn every_marker_is_reachable() {
        let runs = [
            run(&[], &[relay_crash()]),
            run(&[], &[fault("drop", "relay-to-broker", &[])]),
            run(&event_first(), &[crash("crash-before-commit", "payments")]),
        ];
        let seen: BTreeSet<&str> = runs.iter().flat_map(|f| markers(&f.run.trace)).collect();
        let declared: BTreeSet<&str> = MARKERS.iter().copied().collect();
        assert_eq!(seen, declared);
        assert_eq!(declared.len(), MARKERS.len());
    }

    #[test]
    fn bounds_are_checked_and_the_extremes_run() {
        for (name, unit, max) in [
            (PAYMENTS, "payments", 4),
            (GAP, "milliseconds", 60_000),
            (LATENCY, "milliseconds", 60_000),
            (RELAY_LAG, "milliseconds", 60_000),
            (RETRY_AFTER, "milliseconds", 60_000),
        ] {
            for bad in [0, max + 1] {
                let r = try_run(&[(name, qty(bad, unit))], &[]);
                assert!(matches!(r, Err(Error::Param(_))), "{name} {bad}");
            }
            for good in [1, max] {
                let f = run(&[(name, qty(good, unit))], &[relay_crash()]);
                assert!(broken(&f).is_empty(), "{name} {good}");
                assert!(f.state.pending().is_empty(), "{name} {good}");
            }
        }
        // The slowest network with the shortest retry: many resends, and still an end.
        let f = run(
            &[
                (LATENCY, ms(60_000)),
                (RELAY_LAG, ms(60_000)),
                (RETRY_AFTER, ms(1)),
            ],
            &[],
        );
        assert_eq!(f.state.pending(), &[] as &[u32]);
    }

    #[test]
    fn the_amount_is_the_same_in_the_ledger_and_the_event() {
        let jpy = Money::from_minor(5_000, Currency::from_code("JPY").unwrap());
        let wire: WireMoney = jpy.to_wire();
        let f = run(&[(AMOUNT, Value::Money(wire))], &[]);
        for e in f.run.trace.events() {
            match &e.payload {
                Payload::PostEntry(p) => assert_eq!(p.amount, wire),
                Payload::Send(p) if p.op.as_str() != "acked" => {
                    assert_eq!(p.amount.as_ref(), Some(&wire));
                }
                _ => {}
            }
        }
        assert_eq!(
            f.state.ledger().balance("wallet-b").unwrap(),
            Some(Money::from_minor(10_000, jpy.currency()))
        );
    }

    #[test]
    fn runs_are_deterministic() {
        for (params, faults) in [
            (ledger_first(), [crash("crash-after-commit", "payments")]),
            (event_first(), [crash("crash-before-commit", "payments")]),
            (vec![], [relay_crash()]),
        ] {
            assert_eq!(run(&params, &faults).run, run(&params, &faults).run);
        }
    }

    /// 50 ms is the budget for one scenario, in the browser. This is a debug build.
    #[test]
    fn a_scenario_is_small_and_fast() {
        for (params, faults) in [
            (ledger_first(), crash("crash-after-commit", "payments")),
            (event_first(), crash("crash-before-commit", "payments")),
            (vec![], crash("crash-after-commit", "payments")),
            (vec![], relay_crash()),
        ] {
            let start = Instant::now();
            let f = run(&params, &[faults]);
            assert!(start.elapsed().as_millis() < 50);
            assert!(f.run.trace.events().len() <= 70);
        }
    }

    #[test]
    fn the_registry_finds_the_model() {
        let m = sim_models::find("transactional-outbox").unwrap();
        assert_eq!(m.info().markers, MARKERS);
        assert_eq!(run(&[], &[]).state.variant(), Variant::Outbox);
        assert_eq!(
            run(&ledger_first(), &[]).state.variant(),
            Variant::LedgerFirst
        );
        assert_eq!(
            run(&event_first(), &[]).state.variant(),
            Variant::EventFirst
        );
    }

    // ---- Snapshots -------------------------------------------------------------------------

    /// One line per event: the snapshot form.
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
            let group = e
                .annotations
                .concurrent
                .as_ref()
                .map_or(String::new(), |g| format!(" {{{}}}", g.as_str()));
            writeln!(
                out,
                "{:>4} {:>5}ms {} {actor}{via}{marker}{group} {:?}",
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
    fn snapshot_dual_write_missing_event() {
        let faults = [crash("crash-after-commit", "payments")];
        insta::assert_snapshot!(render(&run(&ledger_first(), &faults)));
    }

    #[test]
    fn snapshot_dual_write_phantom_event() {
        let faults = [crash("crash-before-commit", "payments")];
        insta::assert_snapshot!(render(&run(&event_first(), &faults)));
    }

    #[test]
    fn snapshot_outbox_service_crash() {
        let faults = [crash("crash-after-commit", "payments")];
        insta::assert_snapshot!(render(&run(&[], &faults)));
    }

    #[test]
    fn snapshot_outbox_relay_crash() {
        insta::assert_snapshot!(render(&run(&[], &[relay_crash()])));
    }
}
