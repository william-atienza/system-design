//! The transfer saga model (P1-06, slice 1): with no saga, a crash, a lost message or a closed
//! account leaves a partial transfer; the orchestrated saga holds all three invariants under
//! every supported fault, at every place the fault can strike, and each saga ends completed,
//! compensated or in `needs-repair`; a failed refund is sent again and the alarm occurs at the
//! deadline; a tombstone rejects a late step. Snapshots (`insta`) pin both designs.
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
    use std::collections::BTreeSet;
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
        STEP_DEADLINE, SagaState, State, TRANSFER_WHOLE, TRANSFERS, TransferSaga, VARIANT, Variant,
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

    /// `(time, from, to)` of each `state` event of the saga log.
    fn alarms(f: &Finished<State>) -> Vec<(u64, String, String)> {
        f.run
            .trace
            .events()
            .iter()
            .filter(|e| e.actor.as_ref().is_some_and(|a| a.as_str() == "saga-log"))
            .filter_map(|e| match &e.payload {
                Payload::State(p) => Some((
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
    fn both_designs_complete_a_transfer_with_no_fault() {
        for params in [naive(), vec![]] {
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

    /// Every supported kind, on every edge or actor, at every match, across timings, with an
    /// open and a closed account.
    #[test]
    fn orchestrated_holds_under_every_supported_fault() {
        let timings: [Vec<(&str, Value)>; 4] = [
            vec![(TRANSFERS, qty(2, TRANSFERS))],
            // Transfers overlap.
            vec![(TRANSFERS, qty(3, TRANSFERS)), (GAP, ms(1))],
            // Commands go out again while the answer is on its way.
            vec![(RETRY_AFTER, ms(15))],
            // The deadline comes before the answer, so compensation races each forward step.
            vec![(STEP_DEADLINE, ms(30)), (RETRY_AFTER, ms(25))],
        ];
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
                        for edge in EDGES {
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
        let mut effects = 0;
        let mut ends = [0; 3];
        for timing in &timings {
            for account in ["open", "closed"] {
                let mut params = timing.clone();
                params.push((RECEIVER_ACCOUNT, word(account)));
                for fault in &faults {
                    let f = run(&params, std::slice::from_ref(fault));
                    let what = format!("{params:?} {fault:?}");
                    effects += f.run.faults.outcomes[0].effects;
                    assert!(broken(&f).is_empty(), "{what}");
                    let stays_down = fault.kind.as_str().starts_with("crash")
                        && fault
                            .params
                            .as_ref()
                            .is_none_or(|p| p.get(&slug("restart-after")).is_none());
                    for t in 1..=3 {
                        match check_end(&f, t, &what) {
                            Some(SagaState::Completed) => ends[0] += 1,
                            Some(SagaState::Compensated) => ends[1] += 1,
                            Some(SagaState::NeedsRepair) => {
                                // Only a service that never returns needs a person.
                                assert!(stays_down, "{what}");
                                ends[2] += 1;
                            }
                            _ => {}
                        }
                    }
                }
            }
        }
        assert!(effects > 1_000, "{effects} effects");
        assert!(ends.iter().all(|&n| n > 20), "{ends:?}");
    }

    /// Several faults in one run: all three services crash, and messages are lost, late and
    /// doubled.
    #[test]
    fn orchestrated_holds_under_faults_together() {
        for nth in 1..=4 {
            for wait in [1, 90, 210, 1_700] {
                for params in [vec![], closed(), vec![(STEP_DEADLINE, ms(50))]] {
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
                        fault(
                            "drop",
                            "sender-to-transfers",
                            &[("nth", qty(nth, "messages"))],
                        ),
                        fault("delay", "transfers-to-receiver", &[("by", ms(wait))]),
                        fault("duplicate", "transfers-to-sender", &[("after", ms(wait))]),
                    ];
                    for (n, f) in faults.iter_mut().enumerate() {
                        f.id = slug(&format!("fault-{n}"));
                    }
                    let mut params = params;
                    params.push((TRANSFERS, qty(4, TRANSFERS)));
                    let f = run(&params, &faults);
                    let what = format!("{nth} {wait} {params:?}");
                    assert!(broken(&f).is_empty(), "{what}");
                    for t in 1..=4 {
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

    // ---- The rest --------------------------------------------------------------------------

    #[test]
    fn every_step_is_idempotent() {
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
        ];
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
            (RETRY_AFTER, "milliseconds", 60_000),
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
            }
        }
        // The slowest network with the shortest retry and deadline: still an end.
        let f = run(
            &[
                (LATENCY, ms(60_000)),
                (RETRY_AFTER, ms(1)),
                (STEP_DEADLINE, ms(1)),
            ],
            &[],
        );
        assert!(f.state.saga(1).unwrap().is_ended());
    }

    #[test]
    fn the_amount_is_the_same_in_the_ledger_and_the_messages() {
        let jpy = Money::from_minor(5_000, Currency::from_code("JPY").unwrap());
        let wire: WireMoney = jpy.to_wire();
        let mut params = closed();
        params.push((AMOUNT, Value::Money(wire)));
        for e in run(&params, &[]).run.trace.events() {
            match &e.payload {
                Payload::PostEntry(p) => assert_eq!(p.amount, wire),
                Payload::Send(p) => assert_eq!(p.amount.as_ref(), Some(&wire)),
                _ => {}
            }
        }
    }

    #[test]
    fn runs_are_deterministic() {
        for params in [naive(), closed(), vec![]] {
            let faults = [crash_between()];
            assert_eq!(run(&params, &faults).run, run(&params, &faults).run);
        }
    }

    /// 50 ms is the budget for one scenario, in the browser. This is a debug build.
    #[test]
    fn a_scenario_is_small_and_fast() {
        for (params, faults) in [
            (naive(), crash_between()),
            (vec![], crash_between()),
            (closed(), refund_crash(Some(1_500))),
            (vec![], late_credit()),
        ] {
            let start = Instant::now();
            let f = run(&params, &[faults]);
            assert!(start.elapsed().as_millis() < 50);
            assert!(f.run.trace.events().len() <= 70);
        }
    }

    #[test]
    fn the_registry_finds_the_model() {
        let m = sim_models::find("transfer-saga").unwrap();
        assert_eq!(m.info().markers, MARKERS);
        let f = run(&[], &[]);
        assert_eq!(f.state.variant(), Variant::Orchestrated);
        assert_eq!(run(&naive(), &[]).state.variant(), Variant::NoSaga);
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
    fn snapshot_orchestrated_late_credit() {
        insta::assert_snapshot!(render(&run(&[], &[late_credit()])));
    }
}
