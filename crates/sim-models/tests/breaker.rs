//! The circuit breaker and bulkhead model (P1-07): under "dependency slow" the shared pool
//! makes wallet payments miss their deadline, and the breaker with bulkheads holds both
//! invariants with the same fault and seed; the breaker opens, probes and recovers; a reject
//! never moves money; every marker is reachable; runs are deterministic. Snapshots (`insta`)
//! pin both designs under "dependency slow" and "dependency down".
//!
//! Every test sits in module `breaker`, so `cargo test -p sim-models breaker` selects them
//! all.
#![cfg(feature = "module-e")]
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    reason = "test code: a failure should stop the test"
)]

mod breaker {
    use std::collections::{BTreeMap, BTreeSet};
    use std::fmt::Write as _;

    use sim_core::model::{self, Finished, Request};
    use sim_core::trace::{
        FaultEcho, Fields, InvariantPayload, InvariantStatus, Payload, Quantity, Value,
    };
    use sim_core::{Slug, Text, Trace};
    use sim_models::breaker::{
        Answer, Breaker, CALL_TIMEOUT, CORE_PAYMENTS, CORE_SLOTS, CircuitBreaker, Class, FAILURES,
        MARKERS, OPEN_FOR, PROBES, REJECTED_NOT_POSTED, SHARED_SLOTS, State, VARIANT,
        WALLET_IN_DEADLINE, WALLET_PAYMENTS, WALLET_SLOTS,
    };

    const SEED: u64 = 7;
    const SHARED: &str = "shared-pool";
    const FIXED: &str = "breaker-bulkhead";
    const BOTH: [&str; 2] = [SHARED, FIXED];
    const SLOW: &str = "dependency-slow";
    const DOWN: &str = "dependency-down";

    fn slug(s: &str) -> Slug {
        Slug::new(s).unwrap()
    }

    fn word(s: &str) -> Value {
        Value::Text(Text::new(s).unwrap())
    }

    fn q(qty: i128, unit: &str) -> Value {
        Value::Quantity(Quantity {
            qty,
            unit: slug(unit),
        })
    }

    fn ms(n: i128) -> Value {
        q(n, "milliseconds")
    }

    fn payments(n: i128) -> Value {
        q(n, "payments")
    }

    fn fault(kind: &str, target: &str, params: &[(&str, i128)]) -> FaultEcho {
        let mut p = Fields::new();
        for (k, v) in params {
            p.insert(slug(k), ms(*v)).unwrap();
        }
        FaultEcho {
            id: slug(kind),
            kind: slug(kind),
            target: slug(target),
            params: Some(p),
        }
    }

    /// The lesson's fault: core banking is 2 s slow from 100 ms for 500 ms.
    fn slow(for_ms: i128) -> FaultEcho {
        fault(
            SLOW,
            "core-banking",
            &[("at", 100), ("for", for_ms), ("by", 2_000)],
        )
    }

    fn down(for_ms: i128) -> FaultEcho {
        fault(DOWN, "core-banking", &[("at", 100), ("for", for_ms)])
    }

    fn bypass() -> FaultEcho {
        fault("policy-bypass", "payments", &[])
    }

    fn run_with(variant: &str, params: &[(&str, Value)], faults: &[FaultEcho]) -> Finished<State> {
        let mut r = Request::new(slug("test"), SEED);
        r.params.insert(slug(VARIANT), word(variant)).unwrap();
        for (k, v) in params {
            r.params.insert(slug(k), v.clone()).unwrap();
        }
        for f in faults {
            r.faults.push(f.clone()).unwrap();
        }
        model::run(&CircuitBreaker, &r).unwrap()
    }

    fn run(variant: &str, faults: &[FaultEcho]) -> Finished<State> {
        run_with(variant, &[], faults)
    }

    fn checks<'a>(
        t: &'a Trace,
        id: &'a str,
    ) -> impl DoubleEndedIterator<Item = &'a InvariantPayload> {
        t.events().iter().filter_map(move |e| match &e.payload {
            Payload::Invariant(p) if p.id.as_str() == id => Some(p),
            _ => None,
        })
    }

    fn assert_check(f: &Finished<State>, id: &str, measured: i128) {
        let p = checks(&f.run.trace, id).next_back().unwrap();
        assert_eq!(p.measured.value(), measured, "{id}");
        let want = if measured == 0 {
            InvariantStatus::Holds
        } else {
            InvariantStatus::Violated
        };
        assert_eq!(p.status, want, "{id}");
    }

    fn assert_never_broken(f: &Finished<State>) {
        for id in [WALLET_IN_DEADLINE, REJECTED_NOT_POSTED] {
            assert!(
                checks(&f.run.trace, id).all(|p| p.status == InvariantStatus::Holds),
                "{id}"
            );
        }
    }

    fn markers(t: &Trace) -> Vec<&str> {
        t.events()
            .iter()
            .filter_map(|e| e.annotations.marker.as_ref().map(Slug::as_str))
            .collect()
    }

    /// The `state` changes of `actor`, as (time, new word).
    fn states<'a>(t: &'a Trace, actor: &str) -> Vec<(u64, &'a str)> {
        t.events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::State(s) if e.actor.as_ref().is_some_and(|a| a.as_str() == actor) => {
                    Some((e.t.as_millis(), s.to.as_str()))
                }
                _ => None,
            })
            .collect()
    }

    /// Each payment's answer, by reference.
    fn answers(f: &Finished<State>) -> BTreeMap<&str, Answer> {
        f.state
            .payments()
            .iter()
            .filter_map(|p| Some((p.reference(), p.answer()?)))
            .collect()
    }

    fn answered(f: &Finished<State>, answer: Answer) -> Vec<&str> {
        f.state
            .payments()
            .iter()
            .filter(|p| p.answer() == Some(answer))
            .map(sim_models::breaker::Payment::reference)
            .collect()
    }

    /// The `ref` of every journal line.
    fn posted(t: &Trace) -> Vec<&str> {
        t.events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::PostEntry(p) => Some(p.transfer.as_str()),
                _ => None,
            })
            .collect()
    }

    /// The `ref` of every `debit` sent.
    fn debits(t: &Trace) -> Vec<&str> {
        t.events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Send(s) if s.op.as_str() == "debit" => {
                    s.reference.as_ref().map(Text::as_str)
                }
                _ => None,
            })
            .collect()
    }

    // ---- The two designs -------------------------------------------------------------------

    #[test]
    fn without_a_fault_both_designs_pay_everything() {
        for variant in BOTH {
            let f = run(variant, &[]);
            assert_never_broken(&f);
            assert_eq!(answered(&f, Answer::Paid).len(), 13, "{variant}");
            assert_eq!(f.state.breaker(), Breaker::Closed);
        }
    }

    #[test]
    fn a_slow_core_stalls_wallet_payments_behind_a_shared_pool() {
        let f = run(SHARED, &[slow(500)]);
        assert_check(&f, WALLET_IN_DEADLINE, 2);
        assert_check(&f, REJECTED_NOT_POSTED, 0);
        assert!(markers(&f.run.trace).contains(&"wallet-queued"));
        // They are paid in the end, but too late. They never call core banking.
        let a = answers(&f);
        assert_eq!(a["wallet-1"], Answer::Paid);
        assert_eq!(a["wallet-2"], Answer::Paid);
    }

    #[test]
    fn a_down_core_stalls_wallet_payments_behind_a_shared_pool() {
        let f = run(SHARED, &[down(500)]);
        assert_check(&f, WALLET_IN_DEADLINE, 2);
        assert_check(&f, REJECTED_NOT_POSTED, 0);
    }

    /// The same fault, parameters and seed as the two tests above.
    #[test]
    fn breaker_and_bulkhead_hold_both_invariants_under_the_same_fault() {
        for fault in [slow(500), down(500)] {
            let f = run(FIXED, &[fault]);
            assert_never_broken(&f);
            for p in f.state.payments() {
                if p.class() == Class::Wallet {
                    assert_eq!(p.answer(), Some(Answer::Paid), "{}", p.reference());
                }
            }
        }
    }

    // ---- The breaker -----------------------------------------------------------------------

    #[test]
    fn the_breaker_opens_probes_and_recovers() {
        for fault in [slow(500), down(500)] {
            let f = run(FIXED, &[fault]);
            assert_eq!(
                states(&f.run.trace, "breaker"),
                [
                    (0, "closed"),
                    (530, "open"),
                    (730, "half-open"),
                    (850, "closed")
                ]
            );
            let seen = markers(&f.run.trace);
            for m in ["half-open", "probe", "breaker-closed"] {
                assert!(seen.contains(&m), "{m}");
            }
            let a = answers(&f);
            // The probe, then a normal account payment.
            assert_eq!(a["core-9"], Answer::Paid);
            assert_eq!(a["core-10"], Answer::Paid);
            assert_eq!(f.state.breaker(), Breaker::Closed);
        }
    }

    #[test]
    fn a_probe_timeout_opens_the_breaker_again_and_a_later_probe_closes_it() {
        let f = run_with(FIXED, &[(CORE_PAYMENTS, payments(16))], &[slow(800)]);
        assert_eq!(
            states(&f.run.trace, "breaker"),
            [
                (0, "closed"),
                (530, "open"),
                (730, "half-open"),
                (1_130, "open"),
                (1_330, "half-open"),
                (1_450, "closed")
            ]
        );
        assert!(markers(&f.run.trace).contains(&"probe-failed"));
        // While the probe is out, the next account payments are refused.
        let a = answers(&f);
        assert_eq!(a["core-9"], Answer::Pending);
        assert_eq!(a["core-10"], Answer::Rejected);
        assert_never_broken(&f);
    }

    #[test]
    fn a_half_open_breaker_needs_every_probe() {
        let f = run_with(
            FIXED,
            &[(CORE_PAYMENTS, payments(16)), (PROBES, payments(2))],
            &[slow(500)],
        );
        // Two probes (at 810 and 910): the first answer does not close it, the second does.
        assert_eq!(
            states(&f.run.trace, "breaker"),
            [
                (0, "closed"),
                (530, "open"),
                (730, "half-open"),
                (950, "closed")
            ]
        );
    }

    #[test]
    fn failures_and_open_for_are_parameters() {
        let f = run_with(FIXED, &[(FAILURES, q(1, "failures"))], &[slow(500)]);
        assert_eq!(states(&f.run.trace, "breaker")[1], (430, "open"));
        let f = run_with(FIXED, &[(OPEN_FOR, ms(400))], &[slow(500)]);
        assert_eq!(states(&f.run.trace, "breaker")[2], (930, "half-open"));
        let f = run_with(FIXED, &[(CALL_TIMEOUT, ms(250))], &[slow(500)]);
        assert_eq!(states(&f.run.trace, "breaker")[1], (460, "open"));
    }

    /// The payments service does not show `timeout` to the end of the run. It is `up` after its
    /// next definite answer, or when a late reply arrives.
    #[test]
    fn a_timeout_of_the_payments_service_ends() {
        let last = |f: &Finished<State>| {
            let mut timed_out = false;
            let mut ups = 0;
            for e in f.run.trace.events() {
                if e.actor.as_ref().is_none_or(|a| a.as_str() != "payments") {
                    continue;
                }
                match &e.payload {
                    Payload::Timeout(_) => timed_out = true,
                    Payload::State(s) => {
                        assert_eq!((s.from.as_str(), s.to.as_str()), ("timeout", "up"));
                        assert!(timed_out, "one `up` for each timeout state");
                        timed_out = false;
                        ups += 1;
                    }
                    _ => {}
                }
            }
            (timed_out, ups)
        };
        for variant in BOTH {
            assert_eq!(last(&run(variant, &[])), (false, 0), "{variant}");
            for f in [slow(500), down(500)] {
                let (timed_out, ups) = last(&run(variant, &[f]));
                assert!(!timed_out && ups > 0, "{variant}");
            }
            // The only call times out, and its reply is late: no later answer, but a late reply.
            let one = [(CORE_PAYMENTS, payments(1)), (WALLET_PAYMENTS, payments(0))];
            let f = fault(
                SLOW,
                "core-banking",
                &[("at", 0), ("for", 100), ("by", 2_000)],
            );
            assert_eq!(
                last(&run_with(variant, &one, &[f])),
                (false, 1),
                "{variant}"
            );
            // With no reply at all, the timeout is the last thing that happened.
            let f = fault(DOWN, "core-banking", &[("at", 0), ("for", 9_000)]);
            assert_eq!(last(&run_with(variant, &one, &[f])), (true, 0), "{variant}");
        }
    }

    /// Timeouts that are not in a row do not open the breaker.
    #[test]
    fn a_reply_in_time_resets_the_failure_count() {
        // Two single-reply delays, with good replies between them.
        let late = |nth: i128| {
            let mut p = Fields::new();
            p.insert(slug("by"), ms(2_000)).unwrap();
            p.insert(slug("nth"), q(nth, "messages")).unwrap();
            FaultEcho {
                id: slug(&format!("late-{nth}")),
                kind: slug("delay"),
                target: slug("core-to-payments"),
                params: Some(p),
            }
        };
        let f = run(FIXED, &[late(2), late(6)]);
        assert_eq!(answered(&f, Answer::Pending).len(), 2);
        assert_eq!(states(&f.run.trace, "breaker"), [(0, "closed")]);
        let f = run(FIXED, &[late(2), late(3)]);
        assert_eq!(states(&f.run.trace, "breaker")[1].1, "open");
    }

    #[test]
    fn a_bypassed_breaker_lets_calls_through_and_the_pools_still_hold() {
        let f = run(FIXED, &[slow(500), bypass()]);
        assert!(markers(&f.run.trace).contains(&"bypassed"));
        assert!(!markers(&f.run.trace).contains(&"rejected-open"));
        // Account payments that the breaker would refuse reach core banking.
        let calls = debits(&f.run.trace);
        assert!(calls.contains(&"core-7") && calls.contains(&"core-8"));
        assert_never_broken(&f);
    }

    /// A bypassed call is not a probe: it does not close or open the breaker.
    #[test]
    fn a_bypassed_call_does_not_count_for_the_breaker() {
        let mut p = Fields::new();
        p.insert(slug("at"), ms(600)).unwrap();
        let late_bypass = FaultEcho {
            id: slug("later"),
            kind: slug("policy-bypass"),
            target: slug("payments"),
            params: Some(p),
        };
        let f = run(FIXED, &[slow(500), late_bypass]);
        // core-7 to core-10 pass while open or half open. None of them closes the breaker.
        assert_eq!(answers(&f)["core-10"], Answer::Paid);
        assert_eq!(
            states(&f.run.trace, "breaker"),
            [(0, "closed"), (530, "open"), (730, "half-open")]
        );
    }

    // ---- Pools and money -------------------------------------------------------------------

    #[test]
    fn a_pool_never_holds_more_than_its_slots_and_every_change_is_an_event() {
        for (variant, pools) in [
            (SHARED, vec![("shared-pool", 3)]),
            (FIXED, vec![("core-pool", 2), ("wallet-pool", 1)]),
        ] {
            let f = run(variant, &[slow(500)]);
            for (pool, slots) in pools {
                let mut taken = 0_i64;
                let mut most = 0;
                for (_, w) in states(&f.run.trace, pool) {
                    let next: i64 = w.strip_prefix("in-use-").unwrap().parse().unwrap();
                    assert_eq!((next - taken).abs(), 1, "{pool}");
                    taken = next;
                    most = most.max(next);
                }
                assert_eq!((most, taken), (slots, 0), "{pool}");
            }
        }
    }

    #[test]
    fn slot_counts_are_parameters() {
        let f = run_with(SHARED, &[(SHARED_SLOTS, q(8, "slots"))], &[slow(500)]);
        assert_check(&f, WALLET_IN_DEADLINE, 0);
        let f = run_with(FIXED, &[(CORE_SLOTS, q(1, "slots"))], &[slow(500)]);
        assert_eq!(answers(&f)["core-3"], Answer::Rejected);
    }

    /// The wallet pool is bounded too, and a refused wallet payment misses its deadline.
    #[test]
    fn a_full_wallet_pool_rejects_and_the_invariant_counts_it() {
        let f = run_with(
            FIXED,
            &[("wallet-gap", ms(1)), (WALLET_SLOTS, q(1, "slots"))],
            &[],
        );
        assert_eq!(answered(&f, Answer::Rejected), ["wallet-2", "wallet-3"]);
        assert_check(&f, WALLET_IN_DEADLINE, 2);
        assert_check(&f, REJECTED_NOT_POSTED, 0);
    }

    #[test]
    fn a_reject_is_definite_and_moves_no_money() {
        for fault in [slow(500), down(500)] {
            let f = run(FIXED, &[fault]);
            let rejected = answered(&f, Answer::Rejected);
            assert_eq!(rejected, ["core-4", "core-5", "core-7", "core-8"]);
            for r in rejected {
                assert!(!debits(&f.run.trace).contains(&r), "{r}");
                assert!(!posted(&f.run.trace).contains(&r), "{r}");
            }
        }
    }

    /// A call that timed out is unknown, not rejected: core banking did post it.
    #[test]
    fn a_timed_out_call_is_pending_and_may_be_posted() {
        for variant in BOTH {
            let f = run(variant, &[slow(500)]);
            let pending = answered(&f, Answer::Pending);
            assert_ne!(pending, [] as [&str; 0]);
            for r in pending {
                // One debit line and one credit line.
                assert_eq!(posted(&f.run.trace).iter().filter(|p| **p == r).count(), 2);
            }
        }
    }

    // ---- The rest --------------------------------------------------------------------------

    #[test]
    fn a_delayed_answer_to_the_app_misses_the_deadline() {
        let mut p = Fields::new();
        p.insert(slug("by"), ms(500)).unwrap();
        p.insert(slug("op"), word("paid")).unwrap();
        p.insert(slug("count"), q(100, "messages")).unwrap();
        let delay = FaultEcho {
            id: slug("late"),
            kind: slug("delay"),
            target: slug("payments-to-app"),
            params: Some(p),
        };
        // Every `paid` reply is 500 ms late, so no wallet payment is in time.
        let f = run(FIXED, &[delay]);
        assert_check(&f, WALLET_IN_DEADLINE, 3);
    }

    #[test]
    fn no_payments_is_an_empty_run() {
        let f = run_with(
            FIXED,
            &[(CORE_PAYMENTS, payments(0)), (WALLET_PAYMENTS, payments(0))],
            &[slow(500)],
        );
        assert_eq!(f.state.payments(), []);
        assert_check(&f, WALLET_IN_DEADLINE, 0);
    }

    #[test]
    fn the_largest_inputs_run_to_the_end() {
        for variant in BOTH {
            let f = run_with(
                variant,
                &[
                    (CORE_PAYMENTS, payments(20)),
                    (WALLET_PAYMENTS, payments(10)),
                    ("core-gap", ms(60_000)),
                    ("wallet-at", ms(60_000)),
                    ("wallet-gap", ms(60_000)),
                    (CALL_TIMEOUT, ms(600_000)),
                    ("deadline", ms(600_000)),
                    (OPEN_FOR, ms(600_000)),
                    ("app-latency", ms(60_000)),
                    ("dependency-latency", ms(60_000)),
                    ("amount", money(1_000_000_000_000)),
                ],
                &[],
            );
            assert_eq!(f.state.payments().len(), 30);
        }
    }

    fn money(minor: i128) -> Value {
        Value::Money(
            sim_core::Money::parse(&minor.to_string(), "EUR")
                .unwrap()
                .to_wire(),
        )
    }

    #[test]
    fn every_marker_is_reachable() {
        let runs = [
            run(SHARED, &[slow(500)]),
            run(FIXED, &[slow(500)]),
            run_with(FIXED, &[(CORE_PAYMENTS, payments(16))], &[slow(800)]),
            run(FIXED, &[slow(500), bypass()]),
        ];
        let seen: BTreeSet<&str> = runs.iter().flat_map(|f| markers(&f.run.trace)).collect();
        let declared: BTreeSet<&str> = MARKERS.iter().copied().collect();
        assert_eq!(seen, declared);
    }

    #[test]
    fn runs_are_deterministic() {
        for variant in BOTH {
            for fault in [slow(500), down(500)] {
                assert_eq!(
                    run(variant, std::slice::from_ref(&fault)).run,
                    run(variant, std::slice::from_ref(&fault)).run
                );
            }
        }
    }

    #[test]
    fn the_registry_finds_the_model() {
        let m = sim_models::find("circuit-breaker").unwrap();
        assert_eq!(m.info().markers, MARKERS);
    }

    // ---- Snapshots -------------------------------------------------------------------------

    /// One line per event: the snapshot form.
    fn render(t: &Trace) -> String {
        let mut out = String::new();
        for e in t.events() {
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
    fn snapshot_shared_pool_dependency_slow() {
        insta::assert_snapshot!(render(&run(SHARED, &[slow(500)]).run.trace));
    }

    #[test]
    fn snapshot_breaker_bulkhead_dependency_slow() {
        insta::assert_snapshot!(render(&run(FIXED, &[slow(500)]).run.trace));
    }

    #[test]
    fn snapshot_shared_pool_dependency_down() {
        insta::assert_snapshot!(render(&run(SHARED, &[down(500)]).run.trace));
    }

    #[test]
    fn snapshot_breaker_bulkhead_dependency_down() {
        insta::assert_snapshot!(render(&run(FIXED, &[down(500)]).run.trace));
    }
}
