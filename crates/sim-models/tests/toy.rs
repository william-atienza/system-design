//! The toy request-and-response model: the happy path holds, each teaching fault breaks the
//! naive variant and the fixed variant holds under the same fault and seed; parameters,
//! faults, markers and the registry behave as documented; and runs are deterministic.
#![cfg(feature = "toy")]
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    reason = "test code: a failure should stop the test"
)]

use sim_core::fault::{FaultError, FaultProblem};
use sim_core::invariant::Payments;
use sim_core::model::{self, Finished, ParamError, ParamProblem, Request, Run};
use sim_core::trace::{
    Event, FaultEcho, Fields, InvariantPayload, InvariantStatus, Payload, Quantity, Side, Value,
    WireMoney,
};
use sim_core::{Error, FaultKind, Slug, Text, Trace};
use sim_models::toy::request_response::{
    AMOUNT, MARKERS, RETRIES, RequestResponse, State, VARIANT, Variant,
};

fn slug(s: &str) -> Slug {
    Slug::new(s).unwrap()
}

fn ms(n: i128) -> Value {
    Value::Quantity(Quantity {
        qty: n,
        unit: slug("milliseconds"),
    })
}

fn count(n: i128) -> Value {
    Value::Quantity(Quantity {
        qty: n,
        unit: slug("messages"),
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

fn request(variant: &str, seed: u64, faults: &[FaultEcho]) -> Request {
    let mut r = Request::new(slug("test"), seed);
    r.params
        .insert(slug(VARIANT), Value::Text(Text::new(variant).unwrap()))
        .unwrap();
    for f in faults {
        r.faults.push(f.clone()).unwrap();
    }
    r
}

fn run(variant: &str, faults: &[FaultEcho]) -> Finished<State> {
    model::run(&RequestResponse, &request(variant, 42, faults)).unwrap()
}

fn checks(t: &Trace) -> Vec<&InvariantPayload> {
    t.events()
        .iter()
        .filter_map(|e| match &e.payload {
            Payload::Invariant(p) => Some(p),
            _ => None,
        })
        .collect()
}

fn last_check(t: &Trace) -> &InvariantPayload {
    checks(t).last().copied().unwrap()
}

fn markers(t: &Trace) -> Vec<&str> {
    t.events()
        .iter()
        .filter_map(|e| e.annotations.marker.as_ref().map(Slug::as_str))
        .collect()
}

fn eur(minor: i128) -> WireMoney {
    WireMoney::new(minor, sim_core::trace::CurrencyCode::new("EUR").unwrap())
}

fn assert_double_charge(f: &Finished<State>) {
    let p = last_check(&f.run.trace);
    assert_eq!(p.id.as_str(), "charged-once");
    assert_eq!(p.status, InvariantStatus::Violated);
    assert_eq!(p.measured, eur(24_000));
    assert_eq!(p.expected, eur(12_000));
    assert_eq!(p.discrepancy, eur(12_000));
    assert_eq!(f.state.charged().len(), 2);
}

fn assert_holds_throughout(f: &Finished<State>) {
    let all = checks(&f.run.trace);
    assert_ne!(all.len(), 0);
    assert!(all.iter().all(|p| p.status == InvariantStatus::Holds));
}

fn duplicate_request() -> FaultEcho {
    fault(
        "redeliver",
        "duplicate",
        "client-to-service",
        &[("after", ms(10))],
    )
}

fn lost_reply() -> FaultEcho {
    fault("lose-reply", "drop", "service-to-client", &[])
}

fn slow_request() -> FaultEcho {
    fault("slow", "delay", "client-to-service", &[("by", ms(300))])
}

#[test]
fn happy_path_holds_in_both_variants() {
    for variant in ["naive", "fixed"] {
        let f = run(variant, &[]);
        assert_holds_throughout(&f);
        assert_eq!(f.state.client_state(), "done");
        assert_eq!(f.state.attempts(), 1);
        assert_eq!(f.state.charged().len(), 1);
        assert_eq!(f.state.journal().entries(), 1);
        let p = last_check(&f.run.trace);
        assert_eq!((p.measured.value(), p.expected.value()), (12_000, 12_000));
        assert_eq!(markers(&f.run.trace), ["start", "charged", "done"]);
    }
}

#[test]
fn duplicate_breaks_the_naive_variant() {
    let f = run("naive", &[duplicate_request()]);
    assert_eq!(f.state.variant(), Variant::Naive);
    assert_double_charge(&f);
    // The violation is recorded at the end of the handler that posted the second charge,
    // at the same simulated time.
    let events = f.run.trace.events();
    let at = events
        .iter()
        .position(|e| matches!(&e.payload, Payload::Invariant(p) if p.status == InvariantStatus::Violated))
        .unwrap();
    let posted = events[..at]
        .iter()
        .rev()
        .find(|e| matches!(e.payload, Payload::PostEntry(_)))
        .unwrap();
    assert!(
        matches!(&posted.payload, Payload::PostEntry(p) if p.entry.as_str() == "e2" && p.side == Side::Cr)
    );
    assert_eq!(posted.t, events[at].t);
    assert_eq!(f.run.faults.outcomes[0].effects, 1);
}

#[test]
fn the_fixed_variant_holds_under_the_same_duplicate() {
    let f = run("fixed", &[duplicate_request()]);
    assert_eq!(f.state.variant(), Variant::Fixed);
    assert_holds_throughout(&f);
    assert_eq!(f.state.charged().len(), 1);
    assert_eq!(f.state.keys().len(), 1);
    assert!(markers(&f.run.trace).contains(&"replayed"));
}

#[test]
fn a_lost_reply_and_a_retry_charge_twice_only_in_naive() {
    let naive = run("naive", &[lost_reply()]);
    assert_double_charge(&naive);
    assert_eq!(naive.state.attempts(), 2);
    assert_eq!(naive.state.client_state(), "done");

    let fixed = run("fixed", &[lost_reply()]);
    assert_holds_throughout(&fixed);
    assert_eq!(fixed.state.attempts(), 2);
    assert_eq!(fixed.state.client_state(), "done");
    assert_eq!(
        markers(&fixed.run.trace),
        ["start", "charged", "timeout", "retry", "replayed", "done"]
    );
}

#[test]
fn a_slow_request_and_a_retry_charge_twice_only_in_naive() {
    assert_double_charge(&run("naive", &[slow_request()]));
    let fixed = run("fixed", &[slow_request()]);
    assert_holds_throughout(&fixed);
    assert_eq!(fixed.state.charged().len(), 1);
}

#[test]
fn a_request_lost_on_every_attempt_charges_nothing_and_the_client_gives_up() {
    let lose_all = fault(
        "lose-all",
        "drop",
        "client-to-service",
        &[("count", count(2))],
    );
    for variant in ["naive", "fixed"] {
        let f = run(variant, std::slice::from_ref(&lose_all));
        assert_holds_throughout(&f);
        assert_eq!(f.state.charged().len(), 0);
        assert_eq!(f.state.client_state(), "failed");
        assert!(markers(&f.run.trace).contains(&"gave-up"));
    }
}

#[test]
fn the_fixed_store_row_moves_from_processing_to_captured() {
    let f = run("fixed", &[]);
    let kinds: Vec<_> = f
        .run
        .trace
        .events()
        .iter()
        .map(|e| e.payload.kind().as_str())
        .collect();
    let insert = kinds.iter().position(|k| *k == "row-insert").unwrap();
    let update = kinds.iter().position(|k| *k == "row-update").unwrap();
    let post = kinds.iter().position(|k| *k == "post-entry").unwrap();
    assert!(insert < post && post < update);
    let row = f.state.keys().get("k-1").unwrap();
    assert_eq!(
        row.get(&slug("status")),
        Some(&Value::Text(Text::new("captured").unwrap()))
    );
}

#[test]
fn journal_lines_post_debit_first_in_one_group() {
    let f = run("naive", &[duplicate_request()]);
    let posts: Vec<&Event> = f
        .run
        .trace
        .events()
        .iter()
        .filter(|e| matches!(e.payload, Payload::PostEntry(_)))
        .collect();
    assert_eq!(posts.len(), 4);
    for pair in posts.chunks(2) {
        let (Payload::PostEntry(dr), Payload::PostEntry(cr)) = (&pair[0].payload, &pair[1].payload)
        else {
            unreachable!()
        };
        assert_eq!((dr.side, cr.side), (Side::Dr, Side::Cr));
        assert_eq!(dr.entry, cr.entry);
        assert!(pair[0].annotations.concurrent.is_some());
        assert_eq!(
            pair[0].annotations.concurrent,
            pair[1].annotations.concurrent
        );
    }
}

#[test]
fn every_recorded_marker_is_declared_and_used_once() {
    let plans = [
        vec![],
        vec![duplicate_request()],
        vec![lost_reply()],
        vec![slow_request()],
    ];
    for variant in ["naive", "fixed"] {
        for plan in &plans {
            let f = run(variant, plan);
            let found = markers(&f.run.trace);
            for m in &found {
                assert!(MARKERS.contains(m), "{m} is not declared");
                assert_eq!(found.iter().filter(|x| *x == m).count(), 1);
            }
        }
    }
}

#[test]
fn the_same_seed_gives_the_same_trace() {
    let chance = fault(
        "flaky",
        "drop",
        "service-to-client",
        &[
            (
                "chance",
                Value::Rate(sim_core::trace::WireRate::new("0.5").unwrap()),
            ),
            ("count", count(3)),
        ],
    );
    let plans = [
        vec![],
        vec![duplicate_request()],
        vec![lost_reply(), slow_request()],
        vec![chance],
    ];
    for variant in ["naive", "fixed"] {
        for plan in &plans {
            for seed in 0..50 {
                let a = model::run(&RequestResponse, &request(variant, seed, plan)).unwrap();
                let b = model::run(&RequestResponse, &request(variant, seed, plan)).unwrap();
                assert_eq!(a.run, b.run);
            }
        }
    }
}

#[test]
fn an_unsupported_fault_is_refused() {
    let r = request(
        "fixed",
        1,
        &[fault("cut", "partition", "client-to-service", &[])],
    );
    assert_eq!(
        model::run(&RequestResponse, &r).map(|_| ()),
        Err(Error::Fault(FaultError {
            index: 0,
            problem: FaultProblem::Unsupported(FaultKind::Partition),
        }))
    );
}

#[test]
fn bad_parameters_are_refused() {
    let param_err = |index, problem| Err(Error::Param(ParamError { index, problem }));
    let with = |name: &str, value: Value| {
        let mut r = request("fixed", 1, &[]);
        r.params.insert(slug(name), value).unwrap();
        model::run(&RequestResponse, &r).map(|_| ())
    };
    // `variant` is declared first, `amount` second, `retries` fifth.
    assert_eq!(
        with(VARIANT, Value::Text(Text::new("clever").unwrap())),
        param_err(0, ParamProblem::NotAnOption)
    );
    assert_eq!(
        with(VARIANT, Value::Bool(true)),
        param_err(0, ParamProblem::WrongType)
    );
    assert_eq!(
        with(
            AMOUNT,
            Value::Money(WireMoney::new(
                5,
                sim_core::trace::CurrencyCode::new("USD").unwrap()
            ))
        ),
        param_err(1, ParamProblem::WrongUnit)
    );
    assert_eq!(
        with(AMOUNT, Value::Money(eur(0))),
        param_err(1, ParamProblem::OutOfRange)
    );
    assert_eq!(with(RETRIES, ms(1)), param_err(4, ParamProblem::WrongUnit));
    assert_eq!(
        with(
            RETRIES,
            Value::Quantity(Quantity {
                qty: 4,
                unit: slug("attempts"),
            })
        ),
        param_err(4, ParamProblem::OutOfRange)
    );
    // An unknown name is never ignored. The map is in key order: `colour`, then `variant`.
    assert_eq!(
        with("colour", Value::Null),
        param_err(0, ParamProblem::Unknown)
    );
}

#[test]
fn parameters_change_the_run() {
    let mut r = request("naive", 1, &[duplicate_request()]);
    r.params
        .insert(
            slug(AMOUNT),
            Value::Money(WireMoney::new(
                500,
                sim_core::trace::CurrencyCode::new("JPY").unwrap(),
            )),
        )
        .unwrap();
    let f = model::run(&RequestResponse, &r).unwrap();
    let p = last_check(&f.run.trace);
    assert_eq!(
        p.measured.as_money().map(|m| m.currency.as_str()),
        Some("JPY")
    );
    assert_eq!((p.measured.value(), p.expected.value()), (1_000, 500));

    // No retries: a lost reply leaves the client failed, charged once.
    let mut r = request("naive", 1, &[lost_reply()]);
    r.params
        .insert(
            slug(RETRIES),
            Value::Quantity(Quantity {
                qty: 0,
                unit: slug("attempts"),
            }),
        )
        .unwrap();
    let f = model::run(&RequestResponse, &r).unwrap();
    assert_eq!(f.state.client_state(), "failed");
    assert_eq!(f.state.charged().len(), 1);
}

#[test]
fn the_registry_runs_the_toy_by_id() {
    let m = sim_models::find("request-response").unwrap();
    let info = m.info();
    assert_eq!(info.markers, MARKERS);
    assert_eq!(
        info.supported_faults,
        [FaultKind::Drop, FaultKind::Delay, FaultKind::Duplicate]
    );
    assert_eq!(info.params.len(), 5);
    let r = request("naive", 42, &[duplicate_request()]);
    let Run { trace, faults } = m.run_request(&r).unwrap();
    assert_eq!(trace.header().model.as_str(), "request-response");
    assert_eq!(trace.faults().len(), 1);
    assert_eq!(faults.unmatched().count(), 0);
    assert_eq!(last_check(&trace).status, InvariantStatus::Violated);
    assert!(sim_models::find("no-such-model").is_none());
}

#[test]
fn a_fault_that_matches_nothing_is_reported() {
    // The reply edge carries one message, so a drop of the third never takes effect.
    let late = fault(
        "too-late",
        "drop",
        "service-to-client",
        &[("nth", count(3))],
    );
    let f = run("fixed", &[late]);
    let unmatched: Vec<_> = f.run.faults.unmatched().map(|o| o.id.as_str()).collect();
    assert_eq!(unmatched, ["too-late"]);
}
