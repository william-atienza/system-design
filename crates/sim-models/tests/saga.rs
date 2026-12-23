//! The transfer saga model (P1-06). With no saga, a crash, a lost message or a closed account
//! leaves a partial transfer. The orchestrated and the choreographed saga hold all three
//! invariants under every supported fault, at every place the fault can strike. Each saga
//! completes, compensates or waits for a person. A failed refund is tried again, and the alarm
//! occurs at the deadline. A tombstone rejects a late step. A stopped choreography has no
//! service that knows where the money is. Snapshots (`insta`) pin the three designs.
//!
//! Every test sits in module `saga`, so `cargo test -p sim-models saga` selects them all.
#![cfg(feature = "module-d")]
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::panic,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    reason = "test code: a failure should stop the test"
)]

mod saga {
    use std::collections::{BTreeMap, BTreeSet};
    use std::fmt::Write as _;
    use std::time::Instant;

    use sim_core::invariant::builtin::DebitsEqualCredits;
    use sim_core::model::{self, Finished, Model, Request};
    use sim_core::trace::{
        Amount, FaultEcho, Fields, InvariantStatus, Payload, Quantity, Value, WireMoney,
    };
    use sim_core::{Currency, Error, FaultKind, Money, Slug, Text, Trace};
    use sim_models::saga::{
        AMOUNT, CLEARING_ZERO, GAP, LATENCY, MARKERS, RECEIVER_ACCOUNT, REPAIR_AFTER, RETRY_AFTER,
        RequestStatus, STEP_DEADLINE, SagaState, State, TRANSFER_WHOLE, TRANSFERS, TransferSaga,
        VARIANT, Variant,
    };

    const SEED: u64 = 7;
    const EDGES: [&str; 6] = [
        "app-to-transfers",
        "transfers-to-app",
        "transfers-to-sender",
        "sender-to-transfers",
        "transfers-to-receiver",
        "receiver-to-transfers",
    ];

    const EVENT_EDGES: [&str; 8] = [
        "app-to-transfers",
        "transfers-to-app",
        "transfers-to-broker",
        "broker-to-transfers",
        "sender-to-broker",
        "broker-to-sender",
        "receiver-to-broker",
        "broker-to-receiver",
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

    fn minor(wire: WireMoney) -> i128 {
        Money::from_wire(wire).unwrap().minor()
    }

    fn naive() -> Vec<(&'static str, Value)> {
        vec![(VARIANT, word("no-saga"))]
    }

    fn closed() -> Vec<(&'static str, Value)> {
        vec![(RECEIVER_ACCOUNT, word("closed"))]
    }

    /// `params` with the choreographed design.
    fn events(params: &[(&'static str, Value)]) -> Vec<(&'static str, Value)> {
        let mut all = params.to_vec();
        all.push((VARIANT, word("choreographed")));
        all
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

    /// The teaching fault: the transfers service stops between the debit and the credit.
    fn crash_between() -> FaultEcho {
        fault(
            "crash-after-commit",
            "transfers",
            &[("nth", qty(2, "commits")), ("restart-after", ms(500))],
        )
    }

    /// The sender's service stops when it must post the refund, and is back after `restart`.
    fn refund_crash(restart: Option<i128>) -> FaultEcho {
        let mut p = vec![("nth", qty(2, "commits"))];
        p.extend(restart.map(|r| ("restart-after", ms(r))));
        fault("crash-before-commit", "sender", &p)
    }

    /// The first credit arrives after the deadline.
    fn late_credit() -> FaultEcho {
        fault(
            "delay",
            "transfers-to-receiver",
            &[
                ("op", word("credit")),
                ("count", qty(5, "messages")),
                ("by", ms(3_000)),
            ],
        )
    }

    /// The same in the choreographed design: the `debited` event arrives after the deadline.
    fn late_debited() -> FaultEcho {
        fault(
            "delay",
            "broker-to-receiver",
            &[
                ("op", word("debited")),
                ("count", qty(5, "messages")),
                ("by", ms(3_000)),
            ],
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
        model::run(&TransferSaga, &r)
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

    /// The last discrepancy of the clearing invariant, in minor units.
    fn missing(f: &Finished<State>) -> i128 {
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Invariant(p) if p.id.as_str() == CLEARING_ZERO => {
                    match (&p.measured, &p.expected) {
                        (Amount::Money(m), Amount::Money(x)) => Some(minor(*m) - minor(*x)),
                        _ => None,
                    }
                }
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

    /// `(time, attempt)` of each send with operation `op`.
    fn sends(f: &Finished<State>, op: &str) -> Vec<(u64, Option<u16>)> {
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Send(p) if p.op.as_str() == op => Some((e.t.as_millis(), p.attempt)),
                _ => None,
            })
            .collect()
    }

    /// `(time, from, to)` of each `state` event about one saga: from the saga log, or from the
    /// transfers service in the choreographed design.
    fn alarms(f: &Finished<State>) -> Vec<(u64, String, String)> {
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::State(p) if p.reference.is_some() => Some((
                    e.t.as_millis(),
                    p.from.as_str().to_owned(),
                    p.to.as_str().to_owned(),
                )),
                _ => None,
            })
            .collect()
    }

    /// What `transfer` moved, in minor units: `wallet-a`, `clearing`, `wallet-b`.
    fn moved(f: &Finished<State>, transfer: u32) -> [i128; 3] {
        ["wallet-a", "clearing", "wallet-b"].map(|a| f.state.moved(transfer, a).unwrap().minor())
    }

    const DELIVERED: [i128; 3] = [-12_000, 0, 12_000];
    const IN_LIMBO: [i128; 3] = [-12_000, 12_000, 0];
    const NOTHING: [i128; 3] = [0, 0, 0];

    // ---- No fault --------------------------------------------------------------------------

    #[test]
    fn every_design_completes_a_transfer_with_no_fault() {
        for params in [naive(), vec![], events(&[])] {
            let f = run(&params, &[]);
            assert!(broken(&f).is_empty());
            assert_eq!(moved(&f, 1), DELIVERED);
            assert_eq!(f.state.app_state(), "done");
            assert_eq!(f.state.ledger().entries(), 2);
            assert_eq!(alarms(&f), []);
        }
    }

    // ---- No saga: a partial transfer --------------------------------------------------------

    #[test]
    fn no_saga_crash_between_the_steps_leaves_a_partial_transfer() {
        for kind in ["crash-before-commit", "crash-after-commit"] {
            for restart in [None, Some(100)] {
                let mut p = vec![("nth", qty(2, "commits"))];
                p.extend(restart.map(|r| ("restart-after", ms(r))));
                let f = run(&naive(), &[fault(kind, "transfers", &p)]);
                assert_eq!(
                    broken(&f),
                    BTreeSet::from([TRANSFER_WHOLE.to_owned(), CLEARING_ZERO.to_owned()])
                );
                // The sender paid, the receiver got nothing, and the discrepancy says how much.
                assert_eq!(moved(&f, 1), IN_LIMBO);
                assert_eq!(missing(&f), 12_000);
                assert_eq!(f.state.app_state(), "waiting");
                assert!(markers(&f.run.trace).contains(&"partial-transfer"));
            }
        }
    }

    #[test]
    fn no_saga_loses_the_credit_or_its_refusal() {
        let lost = [fault("drop", "transfers-to-receiver", &[])];
        let mut refused = naive();
        refused.extend(closed());
        for f in [run(&naive(), &lost), run(&refused, &[])] {
            assert_eq!(moved(&f, 1), IN_LIMBO);
            assert_eq!(missing(&f), 12_000);
            assert_eq!(f.state.app_state(), "failed");
        }
    }

    /// The service stops its wait, and then the late debit is posted. No one sends the credit.
    #[test]
    fn no_saga_late_debit_leaves_a_partial_transfer() {
        let late = fault("delay", "transfers-to-sender", &[("by", ms(3_000))]);
        for faults in [
            vec![late.clone()],
            // The sender's service also stops after the commit.
            vec![late, {
                let mut crash = fault("crash-after-commit", "sender", &[]);
                crash.id = slug("crash");
                crash
            }],
        ] {
            let f = run(&naive(), &faults);
            assert_eq!(moved(&f, 1), IN_LIMBO);
            assert_eq!(missing(&f), 12_000);
            assert_eq!(f.state.app_state(), "failed");
            let seen = markers(&f.run.trace);
            let at = |m: &str| seen.iter().position(|x| *x == m).unwrap();
            assert!(at("failed") < at("debited"));
            assert!(at("debited") < at("partial-transfer"));
        }
        assert!(!markers(&run(&naive(), &[]).run.trace).contains(&"partial-transfer"));
    }

    // ---- The orchestrated saga --------------------------------------------------------------

    /// The faults that break the naive design, against the saga with the same seed.
    #[test]
    fn orchestrated_holds_under_the_faults_that_break_no_saga() {
        let crash = run(&[], &[crash_between()]);
        let lost = run(&[], &[fault("drop", "transfers-to-receiver", &[])]);
        for f in [crash, lost] {
            assert!(broken(&f).is_empty());
            assert_eq!(moved(&f, 1), DELIVERED);
            assert_eq!(f.state.saga(1), Some(SagaState::Completed));
            assert_eq!(f.state.app_state(), "done");
        }
        let refused = run(&closed(), &[]);
        assert!(broken(&refused).is_empty());
        assert_eq!(moved(&refused, 1), NOTHING);
        // The refund is a new entry: the debit stays in the journal.
        assert_eq!(refused.state.ledger().entries(), 2);
        assert_eq!(refused.state.saga(1), Some(SagaState::Compensated));
        assert_eq!(refused.state.app_state(), "failed");
    }

    /// The end of each saga agrees with the journal. Returns the state.
    fn check_end(f: &Finished<State>, transfer: u32, what: &str) -> Option<SagaState> {
        let amounts = moved(f, transfer);
        let saga = f.state.saga(transfer);
        match saga {
            None | Some(SagaState::Compensated) => assert_eq!(amounts, NOTHING, "{what}"),
            Some(SagaState::Completed) => assert_eq!(amounts, DELIVERED, "{what}"),
            Some(SagaState::NeedsRepair) => {
                assert!(
                    [NOTHING, IN_LIMBO, DELIVERED].contains(&amounts),
                    "{amounts:?} {what}"
                );
            }
            Some(open) => panic!("the saga stopped in {open:?}: {what}"),
        }
        saga
    }

    /// The end of each choreographed saga agrees with the journal. Returns the status of the
    /// request.
    fn check_event_end(f: &Finished<State>, transfer: u32, what: &str) -> Option<RequestStatus> {
        let amounts = moved(f, transfer);
        let request = f.state.request(transfer);
        match request {
            None | Some(RequestStatus::Compensated) => assert_eq!(amounts, NOTHING, "{what}"),
            Some(RequestStatus::Completed) => assert_eq!(amounts, DELIVERED, "{what}"),
            // The status does not say where the money is.
            Some(RequestStatus::Requested | RequestStatus::NeedsRepair) => assert!(
                [NOTHING, IN_LIMBO, DELIVERED].contains(&amounts),
                "{amounts:?} {what}"
            ),
        }
        // Money in `clearing` always has a sender that waits for the result.
        assert!(amounts != IN_LIMBO || f.state.is_open(transfer), "{what}");
        request
    }

    fn stays_down(fault: &FaultEcho) -> bool {
        fault.kind.as_str().starts_with("crash")
            && fault
                .params
                .as_ref()
                .is_none_or(|p| p.get(&slug("restart-after")).is_none())
    }

    /// Every supported kind, on every edge or actor, at every match.
    fn every_fault(edges: &[&str]) -> Vec<FaultEcho> {
        let mut faults = Vec::new();
        for kind in TransferSaga.supported_faults() {
            for nth in 1..=5 {
                let by = |name: &'static str, n| (name, ms(n));
                match kind {
                    FaultKind::CrashBeforeCommit | FaultKind::CrashAfterCommit => {
                        for actor in ["transfers", "sender", "receiver"] {
                            for after in [None, Some(1), Some(100), Some(5_000)] {
                                let mut p = vec![("nth", qty(nth, "commits"))];
                                p.extend(after.map(|a| by("restart-after", a)));
                                faults.push(fault(kind.as_str(), actor, &p));
                            }
                        }
                    }
                    FaultKind::Drop | FaultKind::Duplicate | FaultKind::Delay => {
                        for edge in edges {
                            for (count, wait) in [(1, 10), (3, 350), (8, 2_500)] {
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
        faults
    }

    /// Runs `variant` with each fault, across timings, with an open and a closed account.
    fn grid(
        variant: &'static str,
        edges: &[&str],
        mut check: impl FnMut(&Finished<State>, &FaultEcho, &str),
    ) {
        let timings: [Vec<(&str, Value)>; 4] = [
            vec![(TRANSFERS, qty(2, TRANSFERS))],
            // Transfers overlap.
            vec![(TRANSFERS, qty(3, TRANSFERS)), (GAP, ms(1))],
            // Messages go out again while the answer is on its way.
            vec![(RETRY_AFTER, ms(15))],
            // The deadline comes before the answer, so compensation races each forward step.
            vec![(STEP_DEADLINE, ms(30)), (RETRY_AFTER, ms(25))],
        ];
        let faults = every_fault(edges);
        let mut effects = 0;
        for timing in &timings {
            for account in ["open", "closed"] {
                let mut params = timing.clone();
                params.push((VARIANT, word(variant)));
                params.push((RECEIVER_ACCOUNT, word(account)));
                for fault in &faults {
                    let f = run(&params, std::slice::from_ref(fault));
                    let what = format!("{params:?} {fault:?}");
                    effects += f.run.faults.outcomes[0].effects;
                    assert!(broken(&f).is_empty(), "{what}");
                    check(&f, fault, &what);
                }
            }
        }
        assert!(effects > 1_000, "{effects} effects");
    }

    #[test]
    fn orchestrated_holds_under_every_supported_fault() {
        let mut ends = [0; 3];
        grid("orchestrated", &EDGES, |f, fault, what| {
            for t in 1..=3 {
                match check_end(f, t, what) {
                    Some(SagaState::Completed) => ends[0] += 1,
                    Some(SagaState::Compensated) => ends[1] += 1,
                    Some(SagaState::NeedsRepair) => {
                        // The faults here lose at most eight messages, and that is too few to
                        // stop a saga. Only a service that stays down does it. A longer
                        // series of lost messages also does it: see
                        // `many_lost_messages_leave_a_saga_for_a_person`.
                        assert!(stays_down(fault), "{what}");
                        ends[2] += 1;
                    }
                    _ => {}
                }
            }
        });
        assert!(ends.iter().all(|&n| n > 20), "{ends:?}");
    }

    #[test]
    fn choreographed_holds_under_every_supported_fault() {
        let mut ends = [0; 4];
        grid("choreographed", &EVENT_EDGES, |f, fault, what| {
            for t in 1..=3 {
                match check_event_end(f, t, what) {
                    Some(RequestStatus::Completed) => ends[0] += 1,
                    Some(RequestStatus::Compensated) => ends[1] += 1,
                    Some(RequestStatus::NeedsRepair) => {
                        assert!(stays_down(fault), "{what}");
                        ends[2] += 1;
                    }
                    Some(RequestStatus::Requested) => {
                        // The transfers service stays down, so it cannot write an end.
                        assert!(stays_down(fault), "{what}");
                        assert_eq!(fault.target.as_str(), "transfers", "{what}");
                        ends[3] += 1;
                    }
                    None => {}
                }
            }
        });
        assert!(ends.iter().all(|&n| n > 20), "{ends:?}");
    }

    /// A fault with an end can also stop a saga: it loses each message for two days.
    #[test]
    fn many_lost_messages_leave_a_saga_for_a_person() {
        let lost = |edge| fault("drop", edge, &[("count", qty(1_000, "messages"))]);
        let f = run(&[], &[lost("transfers-to-receiver")]);
        assert!(broken(&f).is_empty());
        assert_eq!(f.state.saga(1), Some(SagaState::NeedsRepair));
        assert_eq!(moved(&f, 1), IN_LIMBO);
        let f = run(&events(&[]), &[lost("broker-to-receiver")]);
        assert!(broken(&f).is_empty());
        assert_eq!(f.state.request(1), Some(RequestStatus::NeedsRepair));
        assert_eq!(moved(&f, 1), IN_LIMBO);
    }

    /// Several faults in one run: all three services crash, and messages are lost, late and
    /// doubled.
    #[test]
    fn both_sagas_hold_under_faults_together() {
        let orchestrated = [
            "sender-to-transfers",
            "transfers-to-receiver",
            "transfers-to-sender",
        ];
        let choreographed = ["sender-to-broker", "broker-to-receiver", "broker-to-sender"];
        for (nth, edges) in (1..=4).flat_map(|n| [(n, orchestrated), (n, choreographed)]) {
            for wait in [1, 90, 210, 1_700] {
                for mut params in [vec![], closed(), vec![(STEP_DEADLINE, ms(50))]] {
                    if edges == choreographed {
                        params = events(&params);
                    }
                    let crash = |kind, actor, n| {
                        fault(
                            kind,
                            actor,
                            &[("nth", qty(n, "commits")), ("restart-after", ms(wait))],
                        )
                    };
                    let mut faults = vec![
                        crash("crash-after-commit", "transfers", nth),
                        crash("crash-before-commit", "sender", 2),
                        crash("crash-after-commit", "receiver", 1),
                        fault("drop", edges[0], &[("nth", qty(nth, "messages"))]),
                        fault("delay", edges[1], &[("by", ms(wait))]),
                        fault("duplicate", edges[2], &[("after", ms(wait))]),
                    ];
                    for (n, f) in faults.iter_mut().enumerate() {
                        f.id = slug(&format!("fault-{n}"));
                    }
                    params.push((TRANSFERS, qty(4, TRANSFERS)));
                    let f = run(&params, &faults);
                    let what = format!("{nth} {wait} {params:?}");
                    assert!(broken(&f).is_empty(), "{what}");
                    for t in 1..=4 {
                        if edges == choreographed {
                            let end = check_event_end(&f, t, &what);
                            assert!(end.is_none_or(RequestStatus::is_ended), "{end:?} {what}");
                            continue;
                        }
                        assert_ne!(
                            check_end(&f, t, &what),
                            Some(SagaState::NeedsRepair),
                            "{what}"
                        );
                    }
                }
            }
        }
    }

    // ---- Compensation, the alarm and the repair state -----------------------------------------

    #[test]
    fn a_failed_refund_is_sent_again_and_the_alarm_occurs_at_the_deadline() {
        let f = run(&closed(), &[refund_crash(Some(1_500))]);
        assert!(broken(&f).is_empty());
        // The refund starts at 100 ms. The wait doubles, and the service is back at 1,620 ms.
        assert_eq!(
            sends(&f, "refund"),
            [
                (100, Some(1)),
                (300, Some(2)),
                (700, Some(3)),
                (1_500, Some(4)),
                (3_100, Some(5)),
            ]
        );
        assert_eq!(
            alarms(&f),
            [
                (1_100, "refunding".into(), "stuck".into()),
                (3_140, "stuck".into(), "compensated".into()),
            ]
        );
        assert_eq!(f.state.saga(1), Some(SagaState::Compensated));
        assert_eq!(moved(&f, 1), NOTHING);
    }

    #[test]
    fn a_lost_refund_message_is_sent_again() {
        let lost = fault("drop", "transfers-to-sender", &[("op", word("refund"))]);
        let f = run(&closed(), &[lost]);
        assert_eq!(sends(&f, "refund"), [(100, Some(1)), (300, Some(2))]);
        assert_eq!(alarms(&f), []);
        assert_eq!(moved(&f, 1), NOTHING);
    }

    #[test]
    fn a_service_that_stays_down_leaves_a_saga_for_a_person() {
        // The sender cannot post the refund, or the receiver cannot say if it posted the credit.
        for (params, fault) in [
            (closed(), refund_crash(None)),
            (vec![], fault("crash-before-commit", "receiver", &[])),
        ] {
            let f = run(&params, &[fault]);
            assert!(broken(&f).is_empty());
            assert_eq!(f.state.saga(1), Some(SagaState::NeedsRepair));
            assert!(f.state.is_open(1));
            assert_eq!(moved(&f, 1), IN_LIMBO);
            assert_eq!(f.state.app_state(), "waiting");
            let log = alarms(&f);
            assert_eq!(log[0].2, "stuck");
            assert_eq!(log[1].2, "needs-repair");
            assert_eq!(log[1].0 - log[0].0, REPAIR_AFTER - 1_000);
        }
    }

    /// The alarm belongs to the saga log, so it also occurs when the coordinator is down.
    #[test]
    fn the_alarm_does_not_need_the_coordinator() {
        let down = |restart: Option<i128>| {
            let mut p = vec![("nth", qty(2, "commits"))];
            p.extend(restart.map(|r| ("restart-after", ms(r))));
            run(&[], &[fault("crash-after-commit", "transfers", &p)])
        };
        let gone = down(None);
        assert_eq!(alarms(&gone)[0].1, "crediting");
        assert_eq!(gone.state.saga(1), Some(SagaState::NeedsRepair));
        // Back after the deadline: the saga compensates, and the money goes back.
        let late = down(Some(2_000));
        assert_eq!(alarms(&late).len(), 2);
        assert_eq!(late.state.saga(1), Some(SagaState::Compensated));
        assert_eq!(moved(&late, 1), NOTHING);
        assert!(broken(&late).is_empty());
    }

    // ---- Tombstones ---------------------------------------------------------------------------

    #[test]
    fn a_tombstone_rejects_a_late_credit() {
        let f = run(&[], &[late_credit()]);
        assert!(broken(&f).is_empty());
        assert_eq!(f.state.saga(1), Some(SagaState::Compensated));
        assert_eq!(moved(&f, 1), NOTHING);
        let seen = markers(&f.run.trace);
        let at = |m: &str| seen.iter().position(|x| *x == m).unwrap();
        assert!(at("credit-cancelled") < at("refunded"));
        assert!(at("compensated") < at("late-step-rejected"));
        assert!(!seen.contains(&"credited"));
        // The late credit did arrive, after the saga ended.
        let late = f.run.trace.events().iter().any(|e| {
            e.t.as_millis() > 3_000
                && matches!(e.payload, Payload::Receive(_))
                && e.edge.as_ref().unwrap().as_str() == "transfers-to-receiver"
        });
        assert!(late);
    }

    #[test]
    fn a_tombstone_rejects_a_late_debit() {
        let late = fault(
            "delay",
            "transfers-to-sender",
            &[
                ("op", word("debit")),
                ("count", qty(5, "messages")),
                ("by", ms(3_000)),
            ],
        );
        let f = run(&[], &[late]);
        assert!(broken(&f).is_empty());
        assert_eq!(f.state.saga(1), Some(SagaState::Compensated));
        assert_eq!(f.state.ledger().entries(), 0);
        assert!(markers(&f.run.trace).contains(&"debit-cancelled"));
        assert!(markers(&f.run.trace).contains(&"late-step-rejected"));
    }

    /// The credit is posted and its answers are lost. The cancel is too late, so the saga
    /// completes. It must not refund.
    #[test]
    fn a_cancel_after_the_credit_completes_the_saga() {
        let lost = fault(
            "drop",
            "receiver-to-transfers",
            &[("count", qty(3, "messages"))],
        );
        let f = run(&[], &[lost]);
        assert_eq!(sends(&f, "cancel")[0], (1_060, Some(1)));
        assert_eq!(sends(&f, "refund"), []);
        assert_eq!(f.state.saga(1), Some(SagaState::Completed));
        assert_eq!(moved(&f, 1), DELIVERED);
        assert!(broken(&f).is_empty());
    }

    // ---- The choreographed saga ----------------------------------------------------------------

    /// The faults that break the naive design, against the services that react to events.
    #[test]
    fn choreographed_holds_under_the_faults_that_break_no_saga() {
        let crash = run(
            &events(&[]),
            &[fault(
                "crash-after-commit",
                "sender",
                &[("restart-after", ms(500))],
            )],
        );
        let lost = run(&events(&[]), &[fault("drop", "broker-to-receiver", &[])]);
        for f in [crash, lost] {
            assert!(broken(&f).is_empty());
            assert_eq!(moved(&f, 1), DELIVERED);
            assert_eq!(f.state.request(1), Some(RequestStatus::Completed));
            assert_eq!(f.state.app_state(), "done");
        }
        let refused = run(&events(&closed()), &[]);
        assert!(broken(&refused).is_empty());
        assert_eq!(moved(&refused, 1), NOTHING);
        assert_eq!(refused.state.ledger().entries(), 2);
        assert_eq!(refused.state.request(1), Some(RequestStatus::Compensated));
        assert_eq!(refused.state.app_state(), "failed");
    }

    /// The transfers service stops after it commits the end, before it tells the app. The broker
    /// sends the end event again, and the service then tells the app.
    #[test]
    fn a_repeated_end_event_tells_the_app_again() {
        for (params, end, app) in [
            (events(&[]), RequestStatus::Completed, "done"),
            (events(&closed()), RequestStatus::Compensated, "failed"),
        ] {
            let f = run(&params, &[crash_between()]);
            assert!(broken(&f).is_empty());
            assert_eq!(f.state.request(1), Some(end));
            assert_eq!(f.state.app_state(), app);
            assert!(markers(&f.run.trace).contains(&"duplicate-ignored"));
        }
    }

    /// The broker gets `debited` 400 ms after the deadline. The sender must not replace it in the
    /// outbox: the receiver then posts the credit, and there is no compensation.
    #[test]
    fn the_deadline_waits_until_the_broker_has_debited() {
        let lost = fault(
            "drop",
            "sender-to-broker",
            &[("op", word("debited")), ("count", qty(3, "messages"))],
        );
        let f = run(&events(&[]), &[lost]);
        assert!(broken(&f).is_empty());
        let to_broker: Vec<_> = sends(&f, "debited").into_iter().take(4).collect();
        assert_eq!(
            to_broker,
            [
                (60, Some(1)),
                (260, Some(2)),
                (660, Some(3)),
                (1_460, Some(4))
            ]
        );
        assert_eq!(sends(&f, "timed-out"), []);
        assert_eq!(moved(&f, 1), DELIVERED);
        assert_eq!(f.state.request(1), Some(RequestStatus::Completed));
    }

    /// The business row and the outbox row have one commit: a crash after it does not lose the
    /// event, and a crash before it leaves neither.
    #[test]
    fn the_outbox_keeps_an_event_through_a_crash() {
        let crash = |kind| fault(kind, "sender", &[("restart-after", ms(500))]);
        let after = run(&events(&[]), &[crash("crash-after-commit")]);
        // The commit is at 60 ms, and the service is back at 560 ms.
        assert_eq!(sends(&after, "debited")[0], (660, Some(1)));
        let before = run(&events(&[]), &[crash("crash-before-commit")]);
        assert_eq!(sends(&before, "requested").len(), 4);
        for f in [after, before] {
            assert_eq!(moved(&f, 1), DELIVERED);
            assert_eq!(f.state.ledger().entries(), 2);
        }
    }

    #[test]
    fn a_failed_refund_is_tried_again_with_no_coordinator() {
        let f = run(&events(&closed()), &[refund_crash(Some(1_500))]);
        assert!(broken(&f).is_empty());
        // One send to the broker, then the broker sends it until the sender is back.
        assert_eq!(
            sends(&f, "rejected"),
            [
                (100, Some(1)),
                (120, Some(1)),
                (320, Some(2)),
                (720, Some(3)),
                (1_520, Some(4)),
                (3_120, Some(5)),
            ]
        );
        // The request is at 20 ms, and its deadline is two times `step-deadline`.
        assert_eq!(
            alarms(&f),
            [
                (2_020, "requested".into(), "stuck".into()),
                (3_180, "stuck".into(), "compensated".into()),
            ]
        );
        assert_eq!(moved(&f, 1), NOTHING);
    }

    #[test]
    fn a_tombstone_rejects_a_late_debited_event() {
        let f = run(&events(&[]), &[late_debited()]);
        assert!(broken(&f).is_empty());
        assert_eq!(f.state.request(1), Some(RequestStatus::Compensated));
        assert_eq!(moved(&f, 1), NOTHING);
        assert_eq!(alarms(&f), []);
        let seen = markers(&f.run.trace);
        let at = |m: &str| seen.iter().position(|x| *x == m).unwrap();
        assert!(at("compensation-started") < at("credit-cancelled"));
        assert!(at("credit-cancelled") < at("refunded"));
        assert!(at("compensated") < at("late-step-rejected"));
        assert!(!seen.contains(&"credited"));
    }

    /// The deadline is a timer, and it reads the row again (BK-12). `credited` arrives at
    /// 140 ms, and the debit is at 60 ms.
    #[test]
    fn a_result_near_the_deadline_never_gives_a_refund() {
        let with = |deadline| run(&events(&[(STEP_DEADLINE, ms(deadline))]), &[]);
        // The deadline is 1 ms after the result, and at the same moment.
        for deadline in [81, 80] {
            assert_eq!(sends(&with(deadline), "refunded"), []);
            assert_eq!(moved(&with(deadline), 1), DELIVERED);
        }
        assert_eq!(sends(&with(81), "timed-out"), []);
        // Before the result: the sender asks, and does not refund. The credit is posted.
        let early = with(79);
        assert_eq!(sends(&early, "timed-out")[0], (139, Some(1)));
        assert_eq!(sends(&early, "refunded"), []);
        assert_eq!(sends(&early, "cancelled"), []);
        assert_eq!(moved(&early, 1), DELIVERED);
        assert_eq!(early.state.request(1), Some(RequestStatus::Completed));
        // No reply arrives at all: the timer still starts the compensation.
        let lost = fault(
            "drop",
            "broker-to-receiver",
            &[("op", word("debited")), ("count", qty(1_000, "messages"))],
        );
        let silent = run(&events(&[]), &[lost]);
        assert_eq!(sends(&silent, "timed-out")[0], (1_060, Some(1)));
        assert_eq!(moved(&silent, 1), NOTHING);
        assert_eq!(silent.state.request(1), Some(RequestStatus::Compensated));
    }

    /// What `actor` recorded about its transfers, with no time: its rows and its states. The
    /// crash itself is not in it.
    fn view(f: &Finished<State>, actor: &str) -> Vec<String> {
        f.run
            .trace
            .events()
            .iter()
            .filter(|e| e.actor.as_ref().is_some_and(|a| a.as_str() == actor))
            .filter(|e| match &e.payload {
                Payload::State(p) => !p.caused_by_fault,
                Payload::RowInsert(_) | Payload::RowUpdate(_) => true,
                _ => false,
            })
            .map(|e| format!("{:?}", e.payload))
            .collect()
    }

    /// The runs in which a wallet service stops for good at a commit, and the transfer stops.
    fn stopped(params: &[(&'static str, Value)]) -> Vec<Finished<State>> {
        let mut runs = Vec::new();
        for kind in ["crash-before-commit", "crash-after-commit"] {
            for actor in ["sender", "receiver"] {
                runs.push(run(params, &[fault(kind, actor, &[])]));
            }
        }
        runs
    }

    /// A stopped choreography has no single place that knows the state. The fact in the trace:
    /// for each service, two stopped runs have the same records in that service, and the money
    /// is in different places. The saga log of the orchestrated design names the step.
    #[test]
    fn no_service_knows_where_a_stopped_choreography_is() {
        let runs = stopped(&events(&[]));
        for f in &runs {
            assert_eq!(f.state.request(1), Some(RequestStatus::NeedsRepair));
            assert!(broken(f).is_empty());
            // The alarm says that the transfer is late. It has the same words for each stop.
            let words: Vec<_> = alarms(f).into_iter().map(|(_, a, b)| (a, b)).collect();
            assert_eq!(
                words,
                [
                    ("requested".to_owned(), "stuck".to_owned()),
                    ("stuck".to_owned(), "needs-repair".to_owned()),
                ]
            );
            assert!(
                f.run
                    .trace
                    .actors()
                    .iter()
                    .all(|a| a.id.as_str() != "saga-log")
            );
        }
        for actor in ["transfers", "sender", "receiver"] {
            let mut places: BTreeMap<Vec<String>, BTreeSet<[i128; 3]>> = BTreeMap::new();
            for f in &runs {
                places
                    .entry(view(f, actor))
                    .or_default()
                    .insert(moved(f, 1));
            }
            assert!(places.values().any(|p| p.len() > 1), "{actor} knows");
        }
        // The receiver stops before or after the credit. The other two services record the same.
        let (before, after) = (&runs[1], &runs[3]);
        assert_eq!(moved(before, 1), IN_LIMBO);
        assert_eq!(moved(after, 1), DELIVERED);
        for actor in ["transfers", "sender"] {
            assert_eq!(view(before, actor), view(after, actor));
        }
        // The same stops in the orchestrated design: one place names the step.
        let steps: BTreeSet<String> = stopped(&[])
            .iter()
            .map(|f| alarms(f)[0].1.clone())
            .collect();
        assert_eq!(
            steps,
            BTreeSet::from(["cancelling".to_owned(), "refunding".to_owned()])
        );
    }

    /// Each of three events is one day late, so the end arrives after `needs-repair`.
    #[test]
    fn a_late_end_replaces_needs_repair() {
        let late = |id: &str, edge, op| {
            let mut f = fault(
                "delay",
                edge,
                &[
                    ("op", word(op)),
                    ("count", qty(1_000, "messages")),
                    ("by", ms(86_400_000)),
                ],
            );
            f.id = slug(id);
            f
        };
        let f = run(
            &events(&closed()),
            &[
                late("one", "broker-to-sender", "requested"),
                late("two", "broker-to-sender", "rejected"),
                late("three", "broker-to-transfers", "refunded"),
            ],
        );
        assert!(broken(&f).is_empty());
        let seen = markers(&f.run.trace);
        let at = |m: &str| seen.iter().position(|x| *x == m).unwrap();
        assert!(at("needs-repair") < at("compensated"));
        assert_eq!(f.state.request(1), Some(RequestStatus::Compensated));
        assert_eq!(moved(&f, 1), NOTHING);
        assert_eq!(f.state.app_state(), "failed");
    }

    /// The alarm is in the transfers service, so it is late when that service is down.
    #[test]
    fn the_choreographed_alarm_needs_the_transfers_service() {
        let down = |restart: Option<i128>| {
            let mut p = vec![];
            p.extend(restart.map(|r| ("restart-after", ms(r))));
            run(
                &events(&[]),
                &[fault("crash-after-commit", "transfers", &p)],
            )
        };
        // The request is committed, and its event stays in the outbox.
        let gone = down(None);
        assert_eq!(alarms(&gone), []);
        assert_eq!(gone.state.request(1), Some(RequestStatus::Requested));
        assert_eq!(moved(&gone, 1), NOTHING);
        // Back after the deadline: the outbox sends the event, and the transfer completes.
        let late = down(Some(2_500));
        assert_eq!(late.state.request(1), Some(RequestStatus::Completed));
        assert_eq!(moved(&late, 1), DELIVERED);
    }

    // ---- The rest --------------------------------------------------------------------------

    #[test]
    fn every_step_is_idempotent() {
        for edge in EVENT_EDGES {
            for params in [events(&[]), events(&closed())] {
                let twice = fault("duplicate", edge, &[("count", qty(9, "messages"))]);
                let f = run(&params, &[twice]);
                assert!(broken(&f).is_empty());
                assert_eq!(f.state.ledger().entries(), 2, "{edge}");
            }
        }
        for edge in EDGES {
            for params in [naive(), vec![], closed()] {
                let twice = fault("duplicate", edge, &[("count", qty(9, "messages"))]);
                let f = run(&params, &[twice]);
                assert!(broken(&f).is_empty());
                assert_eq!(f.state.ledger().entries(), 2, "{edge}");
            }
        }
    }

    #[test]
    fn every_marker_is_reachable() {
        let late_debit = fault(
            "delay",
            "transfers-to-sender",
            &[("count", qty(5, "messages")), ("by", ms(3_000))],
        );
        let runs = [
            run(&naive(), &[crash_between()]),
            run(&[], &[fault("drop", "transfers-to-receiver", &[])]),
            run(&closed(), &[refund_crash(None)]),
            run(&closed(), &[]),
            run(&[], &[late_credit()]),
            run(&[], &[late_debit]),
            run(&events(&[]), &[fault("duplicate", "broker-to-sender", &[])]),
        ];
        let markers_of = |f: &Finished<State>| -> BTreeSet<String> {
            markers(&f.run.trace)
                .into_iter()
                .map(str::to_owned)
                .collect()
        };
        // The choreographed design records each marker but these.
        let choreographed: BTreeSet<String> = [
            run(&events(&[]), &[fault("drop", "broker-to-receiver", &[])]),
            run(&events(&closed()), &[refund_crash(None)]),
            run(&events(&closed()), &[]),
            run(&events(&[]), &[late_debited()]),
            run(
                &events(&[]),
                &[fault("crash-after-commit", "transfers", &[])],
            ),
            run(&events(&[]), &[fault("duplicate", "broker-to-sender", &[])]),
        ]
        .iter()
        .flat_map(markers_of)
        .collect();
        let never: Vec<&str> = MARKERS
            .iter()
            .copied()
            .filter(|m| !choreographed.contains(*m))
            .collect();
        assert_eq!(never, ["partial-transfer", "debit-cancelled"]);
        let seen: BTreeSet<&str> = runs.iter().flat_map(|f| markers(&f.run.trace)).collect();
        let declared: BTreeSet<&str> = MARKERS.iter().copied().collect();
        assert_eq!(seen, declared);
        assert_eq!(declared.len(), MARKERS.len());
    }

    #[test]
    fn bounds_are_checked_and_the_extremes_run() {
        for (name, unit, max) in [
            (TRANSFERS, "transfers", 4),
            (GAP, "milliseconds", 60_000),
            (LATENCY, "milliseconds", 60_000),
            (RETRY_AFTER, "milliseconds", 86_400_000),
            (STEP_DEADLINE, "milliseconds", 60_000),
        ] {
            for bad in [0, max + 1] {
                let r = try_run(&[(name, qty(bad, unit))], &[]);
                assert!(matches!(r, Err(Error::Param(_))), "{name} {bad}");
            }
            for good in [1, max] {
                let f = run(&[(name, qty(good, unit))], &[crash_between()]);
                assert!(broken(&f).is_empty(), "{name} {good}");
                check_end(&f, 1, name);
                let f = run(&events(&[(name, qty(good, unit))]), &[crash_between()]);
                assert!(broken(&f).is_empty(), "{name} {good}");
                let end = check_event_end(&f, 1, name);
                assert!(end.unwrap().is_ended(), "{name} {good}");
            }
        }
        // The slowest network with the shortest retry and deadline: still an end.
        let slow = [
            (LATENCY, ms(60_000)),
            (RETRY_AFTER, ms(1)),
            (STEP_DEADLINE, ms(1)),
        ];
        assert!(run(&slow, &[]).state.saga(1).unwrap().is_ended());
        let f = run(&events(&slow), &[]);
        assert!(f.state.request(1).unwrap().is_ended());
    }

    #[test]
    fn the_amount_is_the_same_in_the_ledger_and_the_messages() {
        let jpy = Money::from_minor(5_000, Currency::from_code("JPY").unwrap());
        let wire: WireMoney = jpy.to_wire();
        let mut params = closed();
        params.push((AMOUNT, Value::Money(wire)));
        for params in [events(&params), params] {
            for e in run(&params, &[]).run.trace.events() {
                match &e.payload {
                    Payload::PostEntry(p) => assert_eq!(p.amount, wire),
                    // The two answers about an event carry no money.
                    Payload::Send(p) if ["accepted", "acked"].contains(&p.op.as_str()) => {
                        assert_eq!(p.amount, None);
                    }
                    Payload::Send(p) => assert_eq!(p.amount.as_ref(), Some(&wire)),
                    _ => {}
                }
            }
        }
    }

    #[test]
    fn runs_are_deterministic() {
        for params in [naive(), closed(), vec![], events(&closed())] {
            let faults = [crash_between()];
            assert_eq!(run(&params, &faults).run, run(&params, &faults).run);
        }
    }

    /// 50 ms is the budget for one scenario, in the browser. This is a debug build.
    #[test]
    fn a_scenario_is_small_and_fast() {
        for (params, faults, events) in [
            (naive(), crash_between(), 70),
            (vec![], crash_between(), 70),
            (closed(), refund_crash(Some(1_500)), 70),
            (vec![], late_credit(), 70),
            // Each event goes through an outbox and the broker, so there are more messages.
            (events(&[]), crash_between(), 100),
            (events(&closed()), refund_crash(Some(1_500)), 100),
            (events(&[]), late_debited(), 100),
        ] {
            let start = Instant::now();
            let f = run(&params, &[faults]);
            assert!(start.elapsed().as_millis() < 50);
            assert!(f.run.trace.events().len() <= events);
        }
    }

    #[test]
    fn the_registry_finds_the_model() {
        let m = sim_models::find("transfer-saga").unwrap();
        assert_eq!(m.info().markers, MARKERS);
        let f = run(&[], &[]);
        assert_eq!(f.state.variant(), Variant::Orchestrated);
        assert_eq!(run(&naive(), &[]).state.variant(), Variant::NoSaga);
        assert_eq!(
            run(&events(&[]), &[]).state.variant(),
            Variant::Choreographed
        );
        let ids: BTreeSet<&str> = f
            .run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Invariant(p) => Some(p.id.as_str()),
                _ => None,
            })
            .collect();
        assert_eq!(
            ids,
            BTreeSet::from([TRANSFER_WHOLE, DebitsEqualCredits::ID, CLEARING_ZERO])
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
    fn snapshot_no_saga_partial_transfer() {
        insta::assert_snapshot!(render(&run(&naive(), &[crash_between()])));
    }

    #[test]
    fn snapshot_orchestrated_success() {
        insta::assert_snapshot!(render(&run(&[], &[])));
    }

    #[test]
    fn snapshot_orchestrated_failed_credit() {
        insta::assert_snapshot!(render(&run(&closed(), &[])));
    }

    #[test]
    fn snapshot_orchestrated_failed_compensation() {
        let faults = [refund_crash(Some(1_500))];
        insta::assert_snapshot!(render(&run(&closed(), &faults)));
    }

    #[test]
    fn snapshot_choreographed_success() {
        insta::assert_snapshot!(render(&run(&events(&[]), &[])));
    }

    #[test]
    fn snapshot_choreographed_failed_credit() {
        insta::assert_snapshot!(render(&run(&events(&closed()), &[])));
    }

    #[test]
    fn snapshot_choreographed_failed_compensation() {
        let faults = [refund_crash(Some(1_500))];
        insta::assert_snapshot!(render(&run(&events(&closed()), &faults)));
    }

    #[test]
    fn snapshot_choreographed_late_credit() {
        insta::assert_snapshot!(render(&run(&events(&[]), &[late_debited()])));
    }

    #[test]
    fn snapshot_orchestrated_late_credit() {
        insta::assert_snapshot!(render(&run(&[], &[late_credit()])));
    }
}
