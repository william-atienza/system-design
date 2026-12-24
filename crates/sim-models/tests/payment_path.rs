//! The payment path model (P1-01): the happy path holds; drop response with the `blind`
//! policy charges 240.00 EUR against 120.00 EUR and `unknown-aware` holds under the same fault
//! and seed; each supported fault does what the model's documentation says; every marker is
//! reachable; the latency budget breaks when core banking is slow; runs are deterministic.
//! Snapshots (`insta`) pin the happy path, the lost response and the slow dependency.
#![cfg(feature = "module-a")]
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    reason = "test code: a failure should stop the test"
)]

use std::collections::BTreeSet;
use std::fmt::Write as _;

use sim_core::content::{Content, Part};
use sim_core::invariant::Payments;
use sim_core::model::{self, Finished, Request};
use sim_core::trace::{
    Amount, Bound, CurrencyCode, FaultEcho, Fields, InvariantPayload, InvariantStatus, Payload,
    Quantity, SendPayload, Value, WireMoney,
};
use sim_core::{Error, MsgId, Slug, Text, Trace};
use sim_models::payment_path::{
    APP_RETRIES, APP_TIMEOUT, BUDGET, JITTER, MARKERS, PaymentPath, Phase, RETRIES, RETRY_POLICY,
    RetryPolicy, State,
};

const BLIND: &str = "blind";
const AWARE: &str = "unknown-aware";
const SEED: u64 = 42;

fn slug(s: &str) -> Slug {
    Slug::new(s).unwrap()
}

fn ms(n: i128) -> Value {
    Value::Quantity(Quantity {
        qty: n,
        unit: slug("milliseconds"),
    })
}

fn tries(n: i128) -> Value {
    Value::Quantity(Quantity {
        qty: n,
        unit: slug("attempts"),
    })
}

fn fault(id: &str, kind: &str, target: &str, params: &[(&str, Value)]) -> FaultEcho {
    let mut fields = Fields::new();
    for (k, v) in params {
        fields.insert(slug(k), v.clone()).unwrap();
    }
    FaultEcho {
        id: slug(id),
        kind: slug(kind),
        target: slug(target),
        params: (!fields.is_empty()).then_some(fields),
    }
}

fn request(policy: &str, seed: u64, faults: &[FaultEcho], params: &[(&str, Value)]) -> Request {
    let mut r = Request::new(slug("test"), seed);
    r.params
        .insert(slug(RETRY_POLICY), Value::Text(Text::new(policy).unwrap()))
        .unwrap();
    for (k, v) in params {
        r.params.insert(slug(k), v.clone()).unwrap();
    }
    for f in faults {
        r.faults.push(f.clone()).unwrap();
    }
    r
}

fn run_with(policy: &str, faults: &[FaultEcho], params: &[(&str, Value)]) -> Finished<State> {
    model::run(&PaymentPath, &request(policy, SEED, faults, params)).unwrap()
}

fn run(policy: &str, faults: &[FaultEcho]) -> Finished<State> {
    run_with(policy, faults, &[])
}

fn checks<'a>(t: &'a Trace, id: &str) -> Vec<&'a InvariantPayload> {
    t.events()
        .iter()
        .filter_map(|e| match &e.payload {
            Payload::Invariant(p) if p.id.as_str() == id => Some(p),
            _ => None,
        })
        .collect()
}

fn last_check<'a>(t: &'a Trace, id: &str) -> &'a InvariantPayload {
    checks(t, id).last().copied().unwrap()
}

fn markers(t: &Trace) -> Vec<&str> {
    t.events()
        .iter()
        .filter_map(|e| e.annotations.marker.as_ref().map(Slug::as_str))
        .collect()
}

fn eur(minor: i128) -> WireMoney {
    WireMoney::new(minor, CurrencyCode::new("EUR").unwrap())
}

fn assert_double_charge(f: &Finished<State>) {
    let p = last_check(&f.run.trace, "charged-once");
    assert_eq!(p.status, InvariantStatus::Violated);
    assert_eq!(p.measured, eur(24_000));
    assert_eq!(p.expected, eur(12_000));
    assert_eq!(p.discrepancy, eur(12_000));
    assert_eq!(f.state.charged().len(), 2);
    assert_eq!(f.state.journal().entries(), 2);
    assert!(markers(&f.run.trace).contains(&"charged-again"));
}

fn assert_charged_once_throughout(f: &Finished<State>) {
    let all = checks(&f.run.trace, "charged-once");
    assert_ne!(all.len(), 0);
    assert!(all.iter().all(|p| p.status == InvariantStatus::Holds));
    assert!(f.state.charged().len() <= 1);
}

fn assert_in_budget(f: &Finished<State>) {
    assert!(
        checks(&f.run.trace, "reply-in-budget")
            .iter()
            .all(|p| p.status == InvariantStatus::Holds)
    );
    assert!(!f.state.over_budget());
}

fn the_payment(f: &Finished<State>) -> (Phase, Vec<&str>) {
    let p = &f.state.payments()[0];
    (p.phase(), p.refs().iter().map(Text::as_str).collect())
}

fn row_status(f: &Finished<State>) -> Value {
    f.state
        .rows()
        .get("p-1")
        .unwrap()
        .get(&slug("status"))
        .cloned()
        .unwrap()
}

fn word(s: &str) -> Value {
    Value::Text(Text::new(s).unwrap())
}

/// One line per event: the snapshot form.
fn render(t: &Trace) -> String {
    let mut out = String::new();
    for e in t.events() {
        writeln!(
            out,
            "{:>4} {:>5}ms {} {}{}{} {:?}",
            e.seq,
            e.t.as_millis(),
            e.payload.kind().as_str(),
            e.actor.as_ref().map_or("-", |a| a.as_str()),
            e.edge
                .as_ref()
                .map_or(String::new(), |x| format!(" via {}", x.as_str())),
            e.annotations
                .marker
                .as_ref()
                .map_or(String::new(), |m| format!(" [{}]", m.as_str())),
            e.payload,
        )
        .unwrap();
    }
    out
}

fn drop_response() -> FaultEcho {
    fault("lose-debit-answer", "drop", "core-to-payments", &[])
}

fn drop_request() -> FaultEcho {
    fault("lose-debit", "drop", "payments-to-core", &[])
}

fn slow_request() -> FaultEcho {
    fault(
        "late-debit",
        "delay",
        "payments-to-core",
        &[("by", ms(300))],
    )
}

fn core_slow() -> FaultEcho {
    fault(
        "core-slow",
        "dependency-slow",
        "core-banking",
        &[("by", ms(300))],
    )
}

fn core_down(window: Option<i128>) -> FaultEcho {
    let mut params = vec![];
    if let Some(w) = window {
        params.push(("for", ms(w)));
    }
    fault("core-down", "dependency-down", "core-banking", &params)
}

#[test]
fn happy_path_charges_once_in_budget_with_both_policies() {
    for policy in [BLIND, AWARE] {
        let f = run(policy, &[]);
        assert_charged_once_throughout(&f);
        assert_in_budget(&f);
        assert_eq!(f.state.app_state(), "done");
        assert_eq!(f.state.app_attempts(), 1);
        assert_eq!(f.state.charged().len(), 1);
        assert_eq!(the_payment(&f), (Phase::Captured, vec!["p-1"]));
        assert_eq!(row_status(&f), word("captured"));
        assert_eq!(
            markers(&f.run.trace),
            [
                "start",
                "forwarded",
                "recorded",
                "debit-sent",
                "charged",
                "captured",
                "done"
            ]
        );
        // Five hops each way at the default latencies: 20 + 5 + 30, there and back.
        assert_eq!(f.run.trace.events().last().unwrap().t.as_millis(), 110);
    }
}

#[test]
fn drop_response_with_blind_retry_charges_240_against_120() {
    let f = run(BLIND, &[drop_response()]);
    assert_eq!(f.state.policy(), RetryPolicy::Blind);
    assert_double_charge(&f);
    // The retry is a new instruction: a new core reference.
    assert_eq!(the_payment(&f), (Phase::Captured, vec!["p-1", "p-1-r2"]));
    assert_eq!(f.state.app_state(), "done");
    let m = markers(&f.run.trace);
    assert!(m.contains(&"timeout") && m.contains(&"retry"));
    assert!(!m.contains(&"inquiry"));
    assert_eq!(f.run.faults.outcomes[0].effects, 1);
}

#[test]
fn drop_response_with_unknown_aware_holds_under_the_same_fault_and_seed() {
    let f = run(AWARE, &[drop_response()]);
    assert_eq!(f.state.policy(), RetryPolicy::UnknownAware);
    assert_charged_once_throughout(&f);
    assert_in_budget(&f);
    assert_eq!(f.state.charged().len(), 1);
    assert_eq!(the_payment(&f), (Phase::Captured, vec!["p-1"]));
    assert_eq!(f.state.app_state(), "done");
    assert_eq!(
        markers(&f.run.trace),
        [
            "start",
            "forwarded",
            "recorded",
            "debit-sent",
            "charged",
            "timeout",
            "held-unknown",
            "inquiry",
            "found",
            "captured",
            "done"
        ]
    );
    let last = last_check(&f.run.trace, "charged-once");
    assert_eq!(last.measured, eur(12_000));
    assert_eq!(last.expected, eur(12_000));
}

#[test]
fn the_violation_follows_the_second_charge_at_the_same_time() {
    let f = run(BLIND, &[drop_response()]);
    let events = f.run.trace.events();
    let at = events
        .iter()
        .position(|e| {
            matches!(&e.payload, Payload::Invariant(p)
                if p.id.as_str() == "charged-once" && p.status == InvariantStatus::Violated)
        })
        .unwrap();
    let second = events
        .iter()
        .position(|e| e.annotations.marker.as_ref().map(Slug::as_str) == Some("charged-again"))
        .unwrap();
    assert!(second < at);
    assert_eq!(events[second].t, events[at].t);
}

#[test]
fn drop_request_charges_once_with_both_policies() {
    let blind = run(BLIND, &[drop_request()]);
    assert_charged_once_throughout(&blind);
    assert_eq!(blind.state.charged().len(), 1);
    assert_eq!(blind.state.app_state(), "done");

    let aware = run(AWARE, &[drop_request()]);
    assert_charged_once_throughout(&aware);
    assert_eq!(aware.state.charged().len(), 1);
    assert_eq!(aware.state.app_state(), "done");
    // Not found, so the same reference is sent again.
    assert_eq!(the_payment(&aware), (Phase::Captured, vec!["p-1"]));
    let m = markers(&aware.run.trace);
    assert!(m.contains(&"not-found") && m.contains(&"retry"));
}

#[test]
fn a_late_debit_charges_twice_only_with_blind() {
    assert_double_charge(&run(BLIND, &[slow_request()]));
    let aware = run(AWARE, &[slow_request()]);
    assert_charged_once_throughout(&aware);
    assert_eq!(aware.state.charged().len(), 1);
    // The inquiry overtook the late debit: not found, retried with the same reference, and
    // core banking refused to charge the late original again.
    let m = markers(&aware.run.trace);
    assert!(m.contains(&"not-found") && m.contains(&"already-debited"));
}

#[test]
fn a_slow_dependency_charges_twice_only_with_blind() {
    let blind = run(BLIND, &[core_slow()]);
    assert_double_charge(&blind);
    let aware = run(AWARE, &[core_slow()]);
    assert_charged_once_throughout(&aware);
    assert_eq!(aware.state.app_state(), "done");
}

#[test]
fn a_slow_dependency_breaks_the_latency_budget() {
    let f = run_with(AWARE, &[core_slow()], &[(BUDGET, ms(300))]);
    let all = checks(&f.run.trace, "reply-in-budget");
    // 0 at the start; 301 ms when the budget runs out with no answer; then the late answer's
    // own wait.
    let waits: Vec<i128> = all.iter().map(|p| p.measured.value()).collect();
    assert_eq!(waits[..2], [0, 301]);
    assert_eq!(all[1].status, InvariantStatus::Violated);
    assert_eq!(all[1].discrepancy, qty(1));
    let p = all.last().unwrap();
    assert_eq!(p.status, InvariantStatus::Violated);
    assert_eq!(p.expected, qty(300));
    assert_eq!(p.measured.value(), i128::from(f.state.waited()));
    assert_eq!(p.discrepancy, qty(p.measured.value() - 300));
    assert!(f.state.over_budget());
    assert!(markers(&f.run.trace).contains(&"over-budget"));
    // The customer is still charged once.
    assert_charged_once_throughout(&f);
}

#[test]
fn a_dependency_down_charges_nobody_twice() {
    let blind = run(BLIND, &[core_down(None)]);
    assert_charged_once_throughout(&blind);
    assert_eq!(blind.state.charged().len(), 0);
    assert_eq!(blind.state.app_state(), "failed");
    assert_eq!(row_status(&blind), word("failed"));
    assert!(markers(&blind.run.trace).contains(&"gave-up"));

    let aware = run(AWARE, &[core_down(None)]);
    assert_charged_once_throughout(&aware);
    assert_eq!(aware.state.charged().len(), 0);
    assert_eq!(aware.state.app_state(), "pending");
    assert_eq!(row_status(&aware), word("unknown"));
    assert_eq!(aware.state.payments()[0].phase(), Phase::Unknown);
    assert!(markers(&aware.run.trace).contains(&"unresolved"));
}

#[test]
fn unknown_aware_charges_once_when_the_dependency_comes_back() {
    // Down for the first debit and the first inquiry; up again for the second inquiry, which
    // finds nothing, so the third retry sends the debit again with the same reference.
    let f = run_with(AWARE, &[core_down(Some(400))], &[(RETRIES, tries(3))]);
    assert_charged_once_throughout(&f);
    assert_eq!(f.state.charged().len(), 1);
    assert_eq!(f.state.app_state(), "done");
    assert_eq!(the_payment(&f), (Phase::Captured, vec!["p-1"]));
}

#[test]
fn a_last_not_found_answers_pending_not_failed() {
    // The debit is lost and the one retry is spent on the inquiry: `not-found` with no retries
    // left. A `debit` could still be travelling, so the payment stays `unknown` and the app
    // hears `pending`, never `failed`.
    let f = run_with(AWARE, &[drop_request()], &[(RETRIES, tries(1))]);
    assert_eq!(f.state.charged().len(), 0);
    assert_eq!(f.state.app_state(), "pending");
    assert_eq!(row_status(&f), word("unknown"));
    assert_eq!(f.state.payments()[0].phase(), Phase::Unknown);
    let m = markers(&f.run.trace);
    assert!(m.contains(&"not-found") && m.contains(&"unresolved"));
    assert!(!m.contains(&"gave-up"));
}

#[test]
fn a_debit_landing_after_the_last_not_found_is_captured_not_failed() {
    // Review and QA case on #151, at seed 42: retries 1, the first debit delayed by 300 ms.
    // The inquiry finds nothing (core banking answers at 305 ms), `pending` goes out at 335 ms,
    // and the late debit lands at 355 ms, where core banking charges. The payment must stay
    // `unknown`, then end captured with the app `done`: never "debited but failed".
    let f = run_with(AWARE, &[slow_request()], &[(RETRIES, tries(1))]);
    assert_charged_once_throughout(&f);
    assert_eq!(f.state.charged().len(), 1);
    assert_eq!(f.state.payments()[0].phase(), Phase::Captured);
    assert_eq!(row_status(&f), word("captured"));
    assert_eq!(f.state.app_state(), "done");
    let m = markers(&f.run.trace);
    let order: Vec<usize> = ["not-found", "unresolved", "charged", "captured", "done"]
        .iter()
        .map(|x| m.iter().position(|y| y == x).unwrap())
        .collect();
    assert!(order.windows(2).all(|w| w[0] < w[1]), "{m:?}");
    assert!(!m.contains(&"gave-up"));
    // The charge lands after the `pending` answer left the payments service.
    let t_of = |name: &str| {
        f.run
            .trace
            .events()
            .iter()
            .find(|e| e.annotations.marker.as_ref().map(Slug::as_str) == Some(name))
            .unwrap()
            .t
            .as_millis()
    };
    assert!(t_of("unresolved") < t_of("charged"));
}

#[test]
fn unknown_aware_never_answers_failed() {
    let faults = [
        vec![],
        vec![drop_request()],
        vec![drop_response()],
        vec![slow_request()],
        vec![core_slow()],
        vec![core_down(None)],
        vec![core_down(Some(400))],
    ];
    for retries in 0..=5 {
        for f in &faults {
            let r = run_with(AWARE, f, &[(RETRIES, tries(retries))]);
            assert!(
                r.state
                    .payments()
                    .iter()
                    .all(|p| p.phase() != Phase::Failed),
                "retries {retries}, faults {f:?}"
            );
            assert_ne!(r.state.app_state(), "failed");
        }
    }
}

#[test]
fn a_late_answer_still_captures_an_unknown_payment() {
    // Core banking is slow beyond every retry: the service answers `pending`, then the late
    // `debited` captures the payment and the app moves on to `done`.
    let f = run_with(
        AWARE,
        &[fault(
            "core-very-slow",
            "dependency-slow",
            "core-banking",
            &[("by", ms(2_000))],
        )],
        &[(RETRIES, tries(0))],
    );
    assert_charged_once_throughout(&f);
    assert_eq!(f.state.payments()[0].phase(), Phase::Captured);
    assert_eq!(f.state.app_state(), "done");
    let m = markers(&f.run.trace);
    let pending = m.iter().position(|x| *x == "pending").unwrap();
    let done = m.iter().position(|x| *x == "done").unwrap();
    assert!(pending < done);
}

#[test]
fn the_app_resending_without_an_idempotency_key_charges_twice_with_both_policies() {
    // This model has no idempotency key: a resent `pay` is a new payment (`p-2`). Closing
    // this gap is the idempotency model's job (P1-02).
    let lose_answer = fault("lose-answer", "drop", "gateway-to-app", &[]);
    for policy in [BLIND, AWARE] {
        let f = run_with(
            policy,
            std::slice::from_ref(&lose_answer),
            &[(APP_RETRIES, tries(1))],
        );
        assert_double_charge(&f);
        assert_eq!(f.state.payments().len(), 2);
        assert_eq!(f.state.app_state(), "done");
        let m = markers(&f.run.trace);
        assert!(m.contains(&"app-timeout") && m.contains(&"app-retry"));
    }
}

#[test]
fn the_app_stops_waiting_when_no_answer_comes() {
    let f = run(AWARE, &[fault("lose-pay", "drop", "app-to-gateway", &[])]);
    assert_eq!(f.state.app_state(), "timed-out");
    assert_eq!(f.state.charged().len(), 0);
    let m = markers(&f.run.trace);
    assert!(m.contains(&"app-gave-up") && m.contains(&"over-budget"));
}

#[test]
fn every_declared_marker_is_reachable() {
    let lose_answer = fault("lose-answer", "drop", "gateway-to-app", &[]);
    let runs = [
        run(BLIND, &[drop_response()]),
        run(AWARE, &[drop_response()]),
        run(AWARE, &[slow_request()]),
        run(BLIND, &[core_down(None)]),
        run(AWARE, &[core_down(None)]),
        run(AWARE, &[fault("lose-pay", "drop", "app-to-gateway", &[])]),
        run_with(AWARE, &[lose_answer], &[(APP_RETRIES, tries(1))]),
    ];
    let seen: BTreeSet<&str> = runs.iter().flat_map(|f| markers(&f.run.trace)).collect();
    let declared: BTreeSet<&str> = MARKERS.iter().copied().collect();
    assert_eq!(seen, declared);
}

#[test]
fn the_same_seed_gives_the_same_trace_twice() {
    let jitter = [(JITTER, ms(25))];
    for policy in [BLIND, AWARE] {
        for faults in [vec![], vec![drop_response()], vec![core_slow()]] {
            for seed in [1, 7, SEED, 1_000] {
                let a = model::run(&PaymentPath, &request(policy, seed, &faults, &jitter)).unwrap();
                let b = model::run(&PaymentPath, &request(policy, seed, &faults, &jitter)).unwrap();
                assert_eq!(a.run, b.run);
                assert_eq!(render(&a.run.trace), render(&b.run.trace));
            }
        }
    }
}

#[test]
fn jitter_comes_from_the_seed() {
    let jitter = [(JITTER, ms(25))];
    let traces: BTreeSet<String> = (0..8)
        .map(|seed| {
            let f = model::run(&PaymentPath, &request(AWARE, seed, &[], &jitter)).unwrap();
            render(&f.run.trace)
        })
        .collect();
    assert!(traces.len() > 1, "jitter never changed the trace");
}

#[test]
fn the_teaching_result_holds_across_seeds_with_jitter() {
    let jitter = [(JITTER, ms(25))];
    for seed in 0..50 {
        let blind = model::run(
            &PaymentPath,
            &request(BLIND, seed, &[drop_response()], &jitter),
        )
        .unwrap();
        assert_double_charge(&blind);
        let aware = model::run(
            &PaymentPath,
            &request(AWARE, seed, &[drop_response()], &jitter),
        )
        .unwrap();
        assert_charged_once_throughout(&aware);
    }
}

#[test]
fn an_unsupported_fault_is_refused() {
    let r = request(
        AWARE,
        SEED,
        &[fault("twice", "duplicate", "app-to-gateway", &[])],
        &[],
    );
    assert!(matches!(model::run(&PaymentPath, &r), Err(Error::Fault(_))));
}

#[test]
fn the_registry_finds_the_model() {
    let m = sim_models::find("payment-path").unwrap();
    assert_eq!(m.info().id, "payment-path");
}

#[test]
fn snapshot_happy_path() {
    insta::assert_snapshot!(render(&run(AWARE, &[]).run.trace));
}

#[test]
fn snapshot_response_lost_blind() {
    insta::assert_snapshot!(render(&run(BLIND, &[drop_response()]).run.trace));
}

#[test]
fn snapshot_response_lost_unknown_aware() {
    insta::assert_snapshot!(render(&run(AWARE, &[drop_response()]).run.trace));
}

#[test]
fn snapshot_dependency_slow_blind() {
    insta::assert_snapshot!(render(&run(BLIND, &[core_slow()]).run.trace));
}

#[test]
fn snapshot_dependency_slow_unknown_aware() {
    insta::assert_snapshot!(render(&run(AWARE, &[core_slow()]).run.trace));
}

fn qty(n: i128) -> Amount {
    Amount::Quantity(Quantity::new(n, slug("milliseconds")))
}

/// The payments service's `state` events: (to, reference, marker).
fn service_states(t: &Trace) -> Vec<(String, String)> {
    t.events()
        .iter()
        .filter(|e| e.actor.as_ref().is_some_and(|a| a.as_str() == "payments"))
        .filter_map(|e| match &e.payload {
            Payload::State(s) => Some((
                s.to.as_str().to_owned(),
                s.reference
                    .as_ref()
                    .map_or(String::new(), |r| r.as_str().to_owned()),
            )),
            _ => None,
        })
        .collect()
}

/// #156 slice 2: `reply-in-budget` is an at-most bound in milliseconds, the app's wait
/// against the budget. The trace says 1.3, because its messages carry content (P1-285).
#[test]
fn reply_in_budget_measures_the_wait_against_the_budget() {
    for policy in [BLIND, AWARE] {
        let f = run(policy, &[]);
        assert_eq!(f.run.trace.schema_version(), (1, 3));
        let all = checks(&f.run.trace, "reply-in-budget");
        assert!(all.iter().all(|p| p.bound == Bound::AtMost));
        assert_eq!(
            (&all[0].measured, &all[0].expected, &all[0].discrepancy),
            (&qty(0), &qty(500), &qty(0))
        );
        let last = all.last().unwrap();
        assert_eq!(last.status, InvariantStatus::Holds);
        assert_eq!(
            (&last.measured, &last.expected, &last.discrepancy),
            (&qty(110), &qty(500), &qty(0))
        );
        // The check that carries 110 ms follows the app's receive of `paid`.
        assert_eq!(all.len(), 2);
    }
}

/// The budget holds on its last millisecond and breaks on the next.
#[test]
fn an_answer_on_the_budget_keeps_it() {
    let on_the_line = run_with(AWARE, &[], &[(BUDGET, ms(110))]);
    assert_eq!(
        last_check(&on_the_line.run.trace, "reply-in-budget").status,
        InvariantStatus::Holds
    );
    assert!(!on_the_line.state.over_budget());
    let short = run_with(AWARE, &[], &[(BUDGET, ms(109))]);
    let p = last_check(&short.run.trace, "reply-in-budget");
    assert_eq!(p.status, InvariantStatus::Violated);
    assert_eq!(p.discrepancy, qty(1));
    assert!(short.state.over_budget());
}

/// #187: after a timeout, the payments service's chip ends with the answer, and a `blind`
/// retry shows its new reference.
#[test]
fn the_timeout_chip_clears_and_the_new_reference_shows() {
    let blind = run(BLIND, &[drop_response()]);
    assert_eq!(
        service_states(&blind.run.trace),
        [
            ("retrying".to_owned(), "p-1-r2".to_owned()),
            ("captured".to_owned(), "p-1-r2".to_owned()),
        ]
    );
    let aware = run(AWARE, &[drop_response()]);
    assert_eq!(
        service_states(&aware.run.trace),
        [("captured".to_owned(), "p-1".to_owned())]
    );
    let gave_up = run(BLIND, &[core_down(None)]);
    assert_eq!(
        service_states(&gave_up.run.trace).last().unwrap().0,
        "failed"
    );
    let pending = run(AWARE, &[core_down(None)]);
    assert_eq!(
        service_states(&pending.run.trace).last().unwrap().0,
        "unknown"
    );
    // No timeout, no service state: the happy path is unchanged on the service.
    assert_eq!(service_states(&run(AWARE, &[]).run.trace), []);
    // Every `from` is the word before it, starting from the timeout.
    for f in [&blind, &aware, &gave_up, &pending] {
        let mut word = "idle".to_owned();
        for e in f.run.trace.events() {
            if e.actor.as_ref().is_some_and(|a| a.as_str() == "payments") {
                match &e.payload {
                    Payload::Timeout(_) => word = "timed-out".to_owned(),
                    Payload::State(s) => {
                        assert_eq!(s.from.as_str(), word);
                        word = s.to.as_str().to_owned();
                    }
                    _ => {}
                }
            }
        }
    }
}

/// #187: the `retry` marker opens the blind retry on the row update to the new reference.
#[test]
fn the_blind_retry_opens_on_its_new_reference() {
    let f = run(BLIND, &[drop_response()]);
    let at = f
        .run
        .trace
        .events()
        .iter()
        .find(|e| e.annotations.marker.as_ref().map(Slug::as_str) == Some("retry"))
        .unwrap();
    let Payload::RowUpdate(u) = &at.payload else {
        panic!("retry is on {:?}", at.payload);
    };
    assert_eq!(u.changes[0].field.as_str(), "ref");
    assert_eq!(u.changes[0].to, word("p-1-r2"));
}

/// The `attempt` of each send to core banking, in order: (op, attempt).
fn core_attempts(t: &Trace) -> Vec<(String, u16)> {
    t.events()
        .iter()
        .filter(|e| {
            e.edge
                .as_ref()
                .is_some_and(|x| x.as_str() == "payments-to-core")
        })
        .filter_map(|e| match &e.payload {
            Payload::Send(s) => Some((s.op.as_str().to_owned(), s.attempt.unwrap())),
            _ => None,
        })
        .collect()
}

/// #187: an inquiry is not a second try of the debit, so each op counts its own attempts.
#[test]
fn each_call_to_core_banking_counts_its_own_attempts() {
    let s = |op: &str, n| (op.to_owned(), n);
    assert_eq!(
        core_attempts(&run(AWARE, &[drop_response()]).run.trace),
        [s("debit", 1), s("inquire", 1)]
    );
    assert_eq!(
        core_attempts(&run(AWARE, &[drop_request()]).run.trace),
        [s("debit", 1), s("inquire", 1), s("debit", 2)]
    );
    assert_eq!(
        core_attempts(&run(BLIND, &[drop_response()]).run.trace),
        [s("debit", 1), s("debit", 2)]
    );
}

/// #187 (A1 flat timeouts): once the app gave up, a late `paid` changes nothing it shows; the
/// answer still reached it inside the budget.
#[test]
fn a_late_answer_leaves_a_timed_out_app_timed_out() {
    let slow = fault(
        "slow-core",
        "dependency-slow",
        "core-banking",
        &[("by", ms(100))],
    );
    let f = run_with(AWARE, &[slow], &[(APP_TIMEOUT, ms(200))]);
    assert_eq!(f.state.app_state(), "timed-out");
    assert_eq!(f.state.charged().len(), 1);
    assert!(!markers(&f.run.trace).contains(&"done"));
    let p = last_check(&f.run.trace, "reply-in-budget");
    assert_eq!(p.status, InvariantStatus::Holds);
    assert_eq!(p.measured, qty(210));
}

// ---- Message content (P1-285) -----------------------------------------------------------------

fn sends(t: &Trace) -> Vec<&SendPayload> {
    t.events()
        .iter()
        .filter_map(|e| match &e.payload {
            Payload::Send(p) => Some(p),
            _ => None,
        })
        .collect()
}

fn content(p: &SendPayload) -> &Content {
    p.content.as_ref().unwrap()
}

fn field<'a>(p: &'a SendPayload, part: Part, name: &str) -> Option<&'a Value> {
    let fields = content(p).fields(part);
    fields.iter().find(|(n, _)| *n == name).map(|(_, v)| v)
}

fn names(p: &SendPayload, part: Part) -> Vec<&'static str> {
    content(p).fields(part).iter().map(|(n, _)| *n).collect()
}

fn text(s: &str) -> Value {
    Value::Text(Text::new(s).unwrap())
}

/// Op, `reply_to` and `made_from` of each message, in order.
fn links(t: &Trace) -> Vec<(&str, Option<&str>, Option<&str>)> {
    sends(t)
        .iter()
        .map(|p| {
            (
                p.op.as_str(),
                p.reply_to.as_ref().map(MsgId::as_str),
                p.made_from.as_ref().map(MsgId::as_str),
            )
        })
        .collect()
}

#[test]
fn the_gateway_changes_the_token_into_the_customer() {
    let f = run(AWARE, &[]);
    let sends = sends(&f.run.trace);
    let (app, gateway) = (sends[0], sends[1]);
    assert_eq!(names(app, Part::Headers), ["Authorization"]);
    assert_eq!(
        field(app, Part::Headers, "Authorization"),
        Some(&text("Bearer (token)"))
    );
    assert_eq!(names(gateway, Part::Headers), ["X-Customer-Id"]);
    assert_eq!(
        field(gateway, Part::Headers, "X-Customer-Id"),
        Some(&text("c-1"))
    );
    // It passes the rest on as it is.
    for part in [Part::Line, Part::Body] {
        assert_eq!(content(app).fields(part), content(gateway).fields(part));
    }
}

#[test]
fn each_message_names_its_request_and_its_source() {
    assert_eq!(
        links(&run(AWARE, &[]).run.trace),
        [
            ("pay", None, None),
            ("pay", None, Some("m1")),
            ("debit", None, Some("m2")),
            ("ok", Some("m3"), None),
            ("paid", Some("m2"), Some("m4")),
            ("paid", Some("m1"), Some("m5")),
        ]
    );
    // After a timeout an inquiry has no source: the service asks about its own debit.
    let lost = [fault("lost", "drop", "core-to-payments", &[])];
    assert_eq!(
        links(&run(AWARE, &lost).run.trace)[4..],
        [
            ("inquire", None, None),
            ("found", Some("m5"), None),
            ("paid", Some("m2"), Some("m6")),
            ("paid", Some("m1"), Some("m7")),
        ]
    );
    // A retry of the debit comes from the same request as the first debit.
    assert_eq!(
        links(&run(BLIND, &lost).run.trace)[4..],
        [
            ("debit", None, Some("m2")),
            ("ok", Some("m5"), None),
            ("paid", Some("m2"), Some("m6")),
            ("paid", Some("m1"), Some("m7")),
        ]
    );
}

#[test]
fn the_blind_retry_sends_a_new_reference() {
    let lost = [fault("lost", "drop", "core-to-payments", &[])];
    let f = run(BLIND, &lost);
    let debits: Vec<&SendPayload> = sends(&f.run.trace)
        .into_iter()
        .filter(|p| p.op.as_str() == "debit")
        .collect();
    let reference = |p| field(p, Part::Body, "reference").cloned();
    assert_eq!(debits.len(), 2);
    assert_eq!(reference(debits[0]), Some(text("p-1")));
    assert_eq!(reference(debits[1]), Some(text("p-1-r2")));
}

/// In each run, with each fault and policy, every message has content that agrees with the
/// message, and every answer names its request.
#[test]
fn content_agrees_with_the_message_in_each_run() {
    let slow = ms(700);
    let faults = [
        vec![],
        vec![fault("f", "drop", "core-to-payments", &[])],
        vec![fault("f", "drop", "payments-to-core", &[])],
        vec![fault(
            "f",
            "delay",
            "payments-to-core",
            &[("by", slow.clone())],
        )],
        vec![fault(
            "f",
            "dependency-slow",
            "core-banking",
            &[("by", slow)],
        )],
        vec![fault("f", "dependency-down", "core-banking", &[])],
    ];
    let mut ops = BTreeSet::new();
    for policy in [BLIND, AWARE] {
        for plan in &faults {
            let f = run(policy, plan);
            for p in sends(&f.run.trace) {
                let op = p.op.as_str();
                ops.insert(op.to_owned());
                let reference = p.reference.clone().map(Value::Text);
                if op == "inquire" {
                    let path = format!("/debits/{}", p.reference.as_ref().unwrap().as_str());
                    assert_eq!(field(p, Part::Line, "path"), Some(&text(&path)));
                } else {
                    assert_eq!(field(p, Part::Body, "reference").cloned(), reference);
                }
                let amount = p.amount.map(Value::Money);
                assert_eq!(field(p, Part::Body, "amount").cloned(), amount, "{op}");
                assert!(p.key.is_none());
                assert_eq!(field(p, Part::Headers, "Idempotency-Key"), None);
                let is_answer = !["pay", "debit", "inquire"].contains(&op);
                assert_eq!(p.reply_to.is_some(), is_answer, "{op}");
                assert_eq!(field(p, Part::Line, "status").is_some(), is_answer, "{op}");
            }
        }
    }
    let all = [
        "debit",
        "failed",
        "found",
        "inquire",
        "not-found",
        "ok",
        "paid",
        "pay",
        "pending",
    ];
    assert_eq!(ops.iter().map(String::as_str).collect::<Vec<_>>(), all);
}
