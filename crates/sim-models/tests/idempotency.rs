//! The idempotency model (P1-02): the naive design charges twice when the reply is lost and
//! the key table holds under the same fault and seed; each naive variant of the keyed design
//! reproduces its catalogue failure (no key MF-01, check-then-insert MF-13, no fingerprint
//! MF-07, short time-to-live MF-08) and the fix holds; the two alternatives behave as the B1
//! script says; the key table records only `row-insert` and `row-update` within four rows;
//! every marker is reachable; every variant is deterministic. Snapshots (`insta`) pin the
//! naive design, the fix, each variant and each alternative.
#![cfg(feature = "module-b")]
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    reason = "test code: a failure should stop the test"
)]

use std::collections::BTreeSet;
use std::fmt::Write as _;

use sim_core::content::Part;
use sim_core::invariant::Payments;
use sim_core::model::{self, Finished, Request};
use sim_core::trace::{
    CurrencyCode, FaultEcho, Fields, InvariantPayload, InvariantStatus, Payload, Quantity,
    SendPayload, Value, WireMoney,
};
use sim_core::{Slug, Text, Trace};
use sim_models::idempotency::{
    APP_RETRIES, APP_TIMEOUT, AppOutcome, CORE_TIMEOUT, DEDUPE_WINDOW, DESIGN, FINGERPRINT,
    Idempotency, KEY_TTL, KEY_WRITE, KeyStatus, MARKERS, RETRY_POLICY, SECOND_AMOUNT, SECOND_AT,
    SECOND_PAYMENT, State,
};
use sim_models::payment_path::Answer;

const SEED: u64 = 42;

fn slug(s: &str) -> Slug {
    Slug::new(s).unwrap()
}

fn word(s: &str) -> Value {
    Value::Text(Text::new(s).unwrap())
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

fn eur(minor: i128) -> WireMoney {
    WireMoney::new(minor, CurrencyCode::new("EUR").unwrap())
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

/// The lesson's story: the reply is lost between the gateway and the app.
fn reply_lost() -> FaultEcho {
    fault("lose-reply", "drop", "gateway-to-app", &[])
}

/// Two copies of the first payment's `pay` at the payments service, interleaved as `schedule`.
fn pair(schedule: &str) -> FaultEcho {
    fault(
        "race",
        "concurrent-pair",
        "payments",
        &[("at", ms(1)), ("schedule", word(schedule))],
    )
}

fn request(design: &str, seed: u64, faults: &[FaultEcho], params: &[(&str, Value)]) -> Request {
    let mut r = Request::new(slug("test"), seed);
    r.params.insert(slug(DESIGN), word(design)).unwrap();
    for (k, v) in params {
        r.params.insert(slug(k), v.clone()).unwrap();
    }
    for f in faults {
        r.faults.push(f.clone()).unwrap();
    }
    r
}

fn run_with(design: &str, faults: &[FaultEcho], params: &[(&str, Value)]) -> Finished<State> {
    model::run(&Idempotency, &request(design, SEED, faults, params)).unwrap()
}

fn run(design: &str, faults: &[FaultEcho]) -> Finished<State> {
    run_with(design, faults, &[])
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

fn holds_throughout(f: &Finished<State>, id: &str) {
    let all = checks(&f.run.trace, id);
    assert_ne!(all.len(), 0);
    assert!(
        all.iter().all(|p| p.status == InvariantStatus::Holds),
        "{id} broke"
    );
}

fn assert_double_charge(f: &Finished<State>) {
    let p = last_check(&f.run.trace, "charged-once");
    assert_eq!(p.status, InvariantStatus::Violated);
    assert_eq!(p.measured, eur(24_000));
    assert_eq!(p.expected, eur(12_000));
    assert_eq!(p.discrepancy, eur(12_000));
    assert_eq!(f.state.charged().len(), 2);
    assert_eq!(f.state.path().journal().entries(), 2);
    assert!(markers(&f.run.trace).contains(&"charged-again"));
}

fn assert_charged_once(f: &Finished<State>) {
    holds_throughout(f, "charged-once");
    holds_throughout(f, "paid-means-charged");
    assert_eq!(f.state.charged().len(), 1);
    assert_eq!(f.state.path().journal().entries(), 1);
}

fn app_outcome(f: &Finished<State>, n: usize) -> Option<AppOutcome> {
    f.state.app_payments()[n].outcome()
}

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

// ---- The naive design and the fix ------------------------------------------------------------

#[test]
fn every_design_pays_once_on_a_good_day() {
    for design in ["naive", "keyed", "unique-reference", "dedupe-window"] {
        let f = run(design, &[]);
        assert_charged_once(&f);
        assert_eq!(f.state.app_state(), "done", "{design}");
        assert!(markers(&f.run.trace).contains(&"done"));
    }
}

#[test]
fn the_naive_design_charges_twice_when_the_reply_is_lost() {
    // MF-01: no key. The resend is a new payment.
    let f = run("naive", &[reply_lost()]);
    assert_double_charge(&f);
    let m = markers(&f.run.trace);
    for marker in ["start", "app-timeout", "app-retry", "charged-again", "done"] {
        assert!(m.contains(&marker), "{marker}");
    }
    assert!(f.state.keys().is_empty());
}

#[test]
fn the_key_table_holds_under_the_same_fault_and_seed() {
    let f = run("keyed", &[reply_lost()]);
    assert_charged_once(&f);
    assert_eq!(f.state.app_state(), "done");
    assert_eq!(app_outcome(&f, 0), Some(AppOutcome::Answered(Answer::Paid)));
    let m = markers(&f.run.trace);
    for marker in [
        "start",
        "key-inserted",
        "key-completed",
        "app-timeout",
        "app-retry",
        "replayed",
        "done",
    ] {
        assert!(m.contains(&marker), "{marker}");
    }
    // The key is written before any money moves, and the reply is stored before it is sent.
    let pos = |k: &str| m.iter().position(|x| *x == k).unwrap();
    assert!(pos("key-inserted") < pos("charged"));
    assert!(pos("charged") < pos("key-completed"));
    assert!(pos("key-completed") < pos("replayed"));
    let row = &f.state.key_rows()[0];
    assert_eq!(row.status(), KeyStatus::Completed(Answer::Paid));
    // The app sent the same key twice, and the replay carries it back.
    let p = &f.state.app_payments()[0];
    assert_eq!(p.attempts(), 2);
    assert_eq!(p.key(), Some(row.key()));
}

#[test]
fn the_key_travels_on_every_request_and_answer() {
    let f = run("keyed", &[reply_lost()]);
    let key = f.state.key_rows()[0].key().to_owned();
    for e in f.run.trace.events() {
        if let Payload::Send(s) = &e.payload {
            let on_key_path = matches!(
                e.edge.as_ref().map(sim_core::EdgeId::as_str),
                Some(
                    "app-to-gateway"
                        | "gateway-to-payments"
                        | "payments-to-gateway"
                        | "gateway-to-app"
                )
            );
            if on_key_path {
                assert_eq!(s.key.as_ref().map(Text::as_str), Some(key.as_str()));
            }
        }
    }
}

#[test]
fn a_reply_lost_before_the_gateway_is_replayed_too() {
    let lost = fault("lose", "drop", "payments-to-gateway", &[]);
    assert_double_charge(&run("naive", std::slice::from_ref(&lost)));
    let f = run("keyed", &[lost]);
    assert_charged_once(&f);
    assert!(markers(&f.run.trace).contains(&"replayed"));
}

#[test]
fn a_double_submit_is_answered_in_progress() {
    let twice = fault("twice", "duplicate", "gateway-to-payments", &[]);
    assert_double_charge(&run("naive", std::slice::from_ref(&twice)));
    let f = run("keyed", &[twice]);
    assert_charged_once(&f);
    assert!(markers(&f.run.trace).contains(&"in-progress"));
    assert_eq!(f.state.app_state(), "done");
}

#[test]
fn a_resend_while_the_payment_runs_gets_in_progress() {
    // Core banking is slow, so the app's resend arrives while the first `pay` still runs.
    let slow = fault(
        "slow",
        "dependency-slow",
        "core-banking",
        &[("at", ms(1)), ("for", ms(10_000)), ("by", ms(3_000))],
    );
    let params = [(CORE_TIMEOUT, ms(10_000))];
    let f = run_with("keyed", std::slice::from_ref(&slow), &params);
    holds_throughout(&f, "charged-once");
    assert!(markers(&f.run.trace).contains(&"in-progress"));
    let naive = run_with("naive", &[slow], &params);
    assert_eq!(
        last_check(&naive.run.trace, "charged-once").status,
        InvariantStatus::Violated
    );
}

// ---- The four naive variants -------------------------------------------------------------

#[test]
fn check_then_insert_lets_two_requests_with_one_key_both_charge() {
    // MF-13: both look the key up before either inserts it.
    let check = [(KEY_WRITE, word("check-then-insert"))];
    for schedule in ["abab", "abba", "baab", "baba"] {
        let f = run_with("keyed", &[pair(schedule)], &check);
        assert_double_charge(&f);
        let m = markers(&f.run.trace);
        assert!(m.contains(&"key-checked"), "{schedule}");
        assert!(m.contains(&"key-overwritten"), "{schedule}");
    }
    // A serial schedule does not race.
    for schedule in ["aabb", "bbaa"] {
        assert_charged_once(&run_with("keyed", &[pair(schedule)], &check));
    }
}

#[test]
fn insert_first_charges_once_under_every_schedule() {
    for schedule in ["aabb", "abab", "abba", "baab", "baba", "bbaa"] {
        let f = run_with("keyed", &[pair(schedule)], &[]);
        assert_charged_once(&f);
        assert!(markers(&f.run.trace).contains(&"in-progress"), "{schedule}");
        assert_eq!(f.state.app_state(), "done");
    }
}

#[test]
fn the_naive_design_and_the_dedupe_window_race_too() {
    for design in ["naive", "dedupe-window"] {
        let f = run(design, &[pair("abab")]);
        assert_eq!(
            last_check(&f.run.trace, "charged-once").status,
            InvariantStatus::Violated,
            "{design}"
        );
    }
    assert_charged_once(&run("unique-reference", &[pair("abab")]));
}

fn reused_key(fingerprint: &str) -> Finished<State> {
    reused_key_for(fingerprint, 9_500)
}

fn reused_key_for(fingerprint: &str, minor: i128) -> Finished<State> {
    run_with(
        "keyed",
        &[],
        &[
            (FINGERPRINT, word(fingerprint)),
            (SECOND_PAYMENT, word("reuse-key")),
            (SECOND_AMOUNT, Value::Money(eur(minor))),
            (SECOND_AT, ms(5_000)),
        ],
    )
}

/// The `send` events that carry `marker`.
fn sends_with<'a>(t: &'a Trace, marker: &str) -> Vec<&'a sim_core::trace::SendPayload> {
    t.events()
        .iter()
        .filter(|e| {
            e.annotations
                .marker
                .as_ref()
                .is_some_and(|m| m.as_str() == marker)
        })
        .filter_map(|e| match &e.payload {
            Payload::Send(s) => Some(s),
            _ => None,
        })
        .collect()
}

#[test]
fn the_replay_is_the_first_result_under_its_own_reference() {
    // MF-07 is the client accepting the first result, not the service confirming the second.
    let f = reused_key("unchecked");
    let replay = sends_with(&f.run.trace, "replayed");
    assert_eq!(replay.len(), 1);
    assert_eq!(replay[0].op.as_str(), "paid");
    assert_eq!(replay[0].reference.as_ref().map(Text::as_str), Some("tr-1"));
    assert_eq!(replay[0].amount, Some(eur(12_000)));
}

#[test]
fn a_reused_key_sent_while_the_first_runs_is_refused_and_the_first_still_settles() {
    // The second payment starts before the first has its answer, so both are unsettled when
    // the answers arrive. Each answer settles the payment with its own key and reference.
    for at in [1, 10, 25, 50] {
        let f = run_with(
            "keyed",
            &[],
            &[
                (FINGERPRINT, word("checked")),
                (SECOND_PAYMENT, word("reuse-key")),
                (SECOND_AMOUNT, Value::Money(eur(9_500))),
                (SECOND_AT, ms(at)),
            ],
        );
        assert_charged_once(&f);
        assert_eq!(
            app_outcome(&f, 0),
            Some(AppOutcome::Answered(Answer::Paid)),
            "{at}"
        );
        assert_eq!(
            app_outcome(&f, 1),
            Some(AppOutcome::Answered(Answer::Mismatch)),
            "{at}"
        );
    }
}

#[test]
fn a_reused_key_whose_short_hash_collides_is_still_refused() {
    // `tr-2` for 516.40, 908.93 or 1112.63 EUR folds to the same `request-hash` as `tr-1`
    // for 120.00 EUR. The check compares the stored request itself, so each is refused.
    for minor in [51_640, 90_893, 111_263] {
        let f = reused_key_for("checked", minor);
        assert_charged_once(&f);
        assert_eq!(
            app_outcome(&f, 1),
            Some(AppOutcome::Answered(Answer::Mismatch)),
            "{minor}"
        );
    }
}

#[test]
fn without_a_fingerprint_a_reused_key_returns_the_first_result() {
    // MF-07: a client bug sends the key again for 95.00 EUR. The app shows success; no money
    // moves.
    let f = reused_key("unchecked");
    let p = last_check(&f.run.trace, "paid-means-charged");
    assert_eq!(p.status, InvariantStatus::Violated);
    assert_eq!(p.measured, eur(9_500));
    assert_eq!(p.expected, eur(0));
    assert_eq!(f.state.charged().len(), 1);
    assert_eq!(app_outcome(&f, 1), Some(AppOutcome::Answered(Answer::Paid)));
    assert!(markers(&f.run.trace).contains(&"replayed"));
    holds_throughout(&f, "charged-once");
}

#[test]
fn with_a_fingerprint_a_reused_key_is_refused_and_moves_no_money() {
    let f = reused_key("checked");
    assert_charged_once(&f);
    assert_eq!(
        app_outcome(&f, 1),
        Some(AppOutcome::Answered(Answer::Mismatch))
    );
    assert_eq!(f.state.app_state(), "rejected");
    let m = markers(&f.run.trace);
    assert!(m.contains(&"key-mismatch"));
    assert!(m.contains(&"rejected"));
    assert!(m.contains(&"second-payment"));
}

#[test]
fn a_key_that_expires_before_a_late_resend_lets_it_charge_again() {
    // MF-08: the key lives 1 s; the app resends after 2 s.
    let f = run_with("keyed", &[reply_lost()], &[(KEY_TTL, ms(1_000))]);
    assert_double_charge(&f);
    let m = markers(&f.run.trace);
    assert!(m.contains(&"key-expired"));
    assert!(!m.contains(&"replayed"));
    // The expired row is reused for the late resend, and completes again.
    assert_eq!(
        f.state.key_rows()[0].status(),
        KeyStatus::Completed(Answer::Paid)
    );
}

#[test]
fn a_key_kept_past_the_longest_retry_holds_for_a_queued_resend() {
    // A resend queued for 6 hours still finds the 24-hour key.
    let late = [(APP_TIMEOUT, ms(21_600_000))];
    assert_charged_once(&run_with("keyed", &[reply_lost()], &late));
    assert_double_charge(&run_with(
        "keyed",
        &[reply_lost()],
        &[(APP_TIMEOUT, ms(21_600_000)), (KEY_TTL, ms(3_600_000))],
    ));
}

// ---- The two alternatives ----------------------------------------------------------------

#[test]
fn a_unique_reference_refuses_the_resend_with_an_error() {
    let f = run("unique-reference", &[reply_lost()]);
    assert_charged_once(&f);
    assert_eq!(
        app_outcome(&f, 0),
        Some(AppOutcome::Answered(Answer::Duplicate))
    );
    assert_eq!(f.state.app_state(), "rejected");
    let m = markers(&f.run.trace);
    assert!(m.contains(&"duplicate-refused"));
    assert!(m.contains(&"app-retry"));
    assert!(f.state.keys().is_empty());
}

#[test]
fn a_dedupe_window_stops_a_quick_resend() {
    let f = run("dedupe-window", &[reply_lost()]);
    assert_charged_once(&f);
    assert!(markers(&f.run.trace).contains(&"deduped"));
    assert!(markers(&f.run.trace).contains(&"app-retry"));
    assert_eq!(f.state.app_state(), "rejected");
}

#[test]
fn a_dedupe_window_blocks_a_genuine_second_purchase() {
    let repeat = [(SECOND_PAYMENT, word("repeat")), (SECOND_AT, ms(5_000))];
    let f = run_with("dedupe-window", &[], &repeat);
    holds_throughout(&f, "charged-once");
    assert_eq!(f.state.charged().len(), 1);
    assert_eq!(
        app_outcome(&f, 1),
        Some(AppOutcome::Answered(Answer::Duplicate))
    );
    // The key table charges both: each purchase has its own key.
    let keyed = run_with("keyed", &[], &repeat);
    assert_eq!(keyed.state.charged().len(), 2);
    holds_throughout(&keyed, "charged-once");
    assert_eq!(keyed.state.key_rows().len(), 2);
    assert_ne!(
        keyed.state.key_rows()[0].key(),
        keyed.state.key_rows()[1].key()
    );
}

#[test]
fn a_dedupe_window_misses_a_resend_after_the_window() {
    let late = [(APP_TIMEOUT, ms(400_000)), (DEDUPE_WINDOW, ms(300_000))];
    assert_double_charge(&run_with("dedupe-window", &[reply_lost()], &late));
    assert_charged_once(&run_with("keyed", &[reply_lost()], &late));
}

/// The service's state changes, as `from -> to`.
fn service_states(t: &Trace) -> Vec<String> {
    t.events()
        .iter()
        .filter(|e| e.actor.as_ref().map(sim_core::ActorId::as_str) == Some("payments"))
        .filter_map(|e| match &e.payload {
            Payload::State(p) => Some(format!("{} -> {}", p.from.as_str(), p.to.as_str())),
            _ => None,
        })
        .collect()
}

#[test]
fn the_service_shows_rejected_only_when_it_refuses() {
    // Both alternatives refuse the resend: one change, just before the `duplicate` answer.
    for design in ["unique-reference", "dedupe-window"] {
        let f = run(design, &[reply_lost()]);
        assert_eq!(
            service_states(&f.run.trace),
            ["idle -> rejected"],
            "{design}"
        );
        assert_eq!(f.state.service_state(), "rejected");
    }
    // A fingerprint mismatch is a refusal too.
    let f = reused_key("checked");
    assert_eq!(service_states(&f.run.trace), ["idle -> rejected"]);
    // A replay (with or without a fingerprint) and a good day record no service state (#158).
    for f in [
        run("keyed", &[reply_lost()]),
        reused_key("unchecked"),
        run("naive", &[]),
        run("keyed", &[]),
    ] {
        assert_eq!(service_states(&f.run.trace), Vec::<String>::new());
        assert_eq!(f.state.service_state(), "idle");
    }
}

#[test]
fn a_request_taken_after_a_refusal_clears_the_chip() {
    // The window refuses the resend, then takes a second purchase of another amount.
    let f = run_with(
        "dedupe-window",
        &[reply_lost()],
        &[
            (SECOND_PAYMENT, word("reuse-key")),
            (SECOND_AMOUNT, Value::Money(eur(9_500))),
            (SECOND_AT, ms(5_000)),
        ],
    );
    assert_eq!(
        service_states(&f.run.trace),
        ["idle -> rejected", "rejected -> idle"]
    );
    assert_eq!(f.state.service_state(), "idle");
}

// ---- Shape, markers, determinism ---------------------------------------------------------

#[test]
fn the_key_table_records_only_row_inserts_and_updates_within_four_rows() {
    for f in [
        run("keyed", &[reply_lost()]),
        run_with(
            "keyed",
            &[pair("abab")],
            &[(KEY_WRITE, word("check-then-insert"))],
        ),
        run_with("keyed", &[reply_lost()], &[(KEY_TTL, ms(1_000))]),
        run_with("keyed", &[], &[(SECOND_PAYMENT, word("repeat"))]),
    ] {
        let kinds: BTreeSet<&str> = f
            .run
            .trace
            .events()
            .iter()
            .filter(|e| e.actor.as_ref().is_some_and(|a| a.as_str() == "keys"))
            .map(|e| e.payload.kind().as_str())
            .collect();
        assert!(kinds.contains("row-insert"));
        assert!(kinds.contains("row-update"));
        assert!(
            kinds
                .iter()
                .all(|k| ["row-insert", "row-update", "marker"].contains(k)),
            "{kinds:?}"
        );
        assert!(f.state.keys().len() <= 4);
    }
}

#[test]
fn every_marker_is_reachable() {
    let lost_answer = fault("lose-answer", "drop", "core-to-payments", &[]);
    let lost_debit = fault("lose-debit", "drop", "payments-to-core", &[]);
    let late_debit = fault(
        "late-debit",
        "delay",
        "payments-to-core",
        &[("by", ms(400))],
    );
    let down = fault(
        "down",
        "dependency-down",
        "core-banking",
        &[("at", ms(1)), ("for", ms(10_000))],
    );
    let lose_all = fault(
        "lose-all",
        "drop",
        "gateway-to-app",
        &[(
            "count",
            Value::Quantity(Quantity {
                qty: 10,
                unit: slug("messages"),
            }),
        )],
    );
    let blind = (RETRY_POLICY, word("blind"));
    let aware = (RETRY_POLICY, word("unknown-aware"));
    // On the heap: sixteen finished runs are larger than clippy's stack-array limit.
    let runs = vec![
        run("naive", &[reply_lost()]),
        run("keyed", &[reply_lost()]),
        run(
            "keyed",
            &[fault("twice", "duplicate", "gateway-to-payments", &[])],
        ),
        run_with(
            "keyed",
            &[pair("abab")],
            &[(KEY_WRITE, word("check-then-insert"))],
        ),
        run_with("keyed", &[reply_lost()], &[(KEY_TTL, ms(1_000))]),
        reused_key("checked"),
        run("unique-reference", &[reply_lost()]),
        run("dedupe-window", &[reply_lost()]),
        run_with(
            "keyed",
            std::slice::from_ref(&lost_answer),
            std::slice::from_ref(&blind),
        ),
        run_with("keyed", &[lost_answer], std::slice::from_ref(&aware)),
        run_with("keyed", &[lost_debit], std::slice::from_ref(&aware)),
        run_with("keyed", &[late_debit], std::slice::from_ref(&aware)),
        run_with("keyed", std::slice::from_ref(&down), &[blind]),
        run_with("keyed", &[down], &[aware]),
        run_with("keyed", &[lose_all], &[(APP_RETRIES, tries(0))]),
    ];
    let mut seen = BTreeSet::new();
    for f in &runs {
        seen.extend(markers(&f.run.trace).into_iter().map(str::to_owned));
    }
    let missing: Vec<&str> = MARKERS
        .iter()
        .copied()
        .filter(|m| !seen.contains(*m))
        .collect();
    assert!(missing.is_empty(), "never recorded: {missing:?}");
}

/// A design, its faults and its parameters.
type Variant = (&'static str, Vec<FaultEcho>, Vec<(&'static str, Value)>);

#[test]
fn every_variant_gives_the_same_trace_twice() {
    let variants: Vec<Variant> = vec![
        ("naive", vec![reply_lost()], vec![]),
        ("keyed", vec![reply_lost()], vec![]),
        (
            "keyed",
            vec![pair("abab")],
            vec![(KEY_WRITE, word("check-then-insert"))],
        ),
        (
            "keyed",
            vec![],
            vec![
                (FINGERPRINT, word("unchecked")),
                (SECOND_PAYMENT, word("reuse-key")),
            ],
        ),
        ("keyed", vec![reply_lost()], vec![(KEY_TTL, ms(1_000))]),
        ("unique-reference", vec![reply_lost()], vec![]),
        ("dedupe-window", vec![reply_lost()], vec![]),
    ];
    for (design, faults, params) in &variants {
        for seed in [1, 7, SEED, 1_000] {
            let a = model::run(&Idempotency, &request(design, seed, faults, params)).unwrap();
            let b = model::run(&Idempotency, &request(design, seed, faults, params)).unwrap();
            assert_eq!(a.run, b.run, "{design} {params:?}");
            assert_eq!(render(&a.run.trace), render(&b.run.trace));
        }
    }
}

#[test]
fn the_key_comes_from_the_seed() {
    let key = |seed| {
        let f = model::run(&Idempotency, &request("keyed", seed, &[], &[])).unwrap();
        f.state.key_rows()[0].key().to_owned()
    };
    assert_eq!(key(SEED), key(SEED));
    assert_ne!(key(1), key(2));
}

#[test]
fn the_teaching_result_holds_across_seeds() {
    for seed in 0..50 {
        let naive =
            model::run(&Idempotency, &request("naive", seed, &[reply_lost()], &[])).unwrap();
        assert_double_charge(&naive);
        let keyed =
            model::run(&Idempotency, &request("keyed", seed, &[reply_lost()], &[])).unwrap();
        assert_charged_once(&keyed);
    }
}

// ---- Snapshots ---------------------------------------------------------------------------

#[test]
fn snapshot_naive_reply_lost() {
    insta::assert_snapshot!(render(&run("naive", &[reply_lost()]).run.trace));
}

#[test]
fn snapshot_keyed_reply_lost() {
    insta::assert_snapshot!(render(&run("keyed", &[reply_lost()]).run.trace));
}

#[test]
fn snapshot_check_then_insert_race() {
    insta::assert_snapshot!(render(
        &run_with(
            "keyed",
            &[pair("abab")],
            &[(KEY_WRITE, word("check-then-insert"))]
        )
        .run
        .trace
    ));
}

#[test]
fn snapshot_unchecked_fingerprint_reused_key() {
    insta::assert_snapshot!(render(&reused_key("unchecked").run.trace));
}

#[test]
fn snapshot_short_ttl_late_resend() {
    insta::assert_snapshot!(render(
        &run_with("keyed", &[reply_lost()], &[(KEY_TTL, ms(1_000))])
            .run
            .trace
    ));
}

#[test]
fn snapshot_unique_reference_reply_lost() {
    insta::assert_snapshot!(render(&run("unique-reference", &[reply_lost()]).run.trace));
}

#[test]
fn snapshot_dedupe_window_reply_lost() {
    insta::assert_snapshot!(render(&run("dedupe-window", &[reply_lost()]).run.trace));
}

// ---- What the B1 scene needs (P1-12, #159) -------------------------------------------------

/// The five scenarios of the B1 lesson.
fn b1_scenarios() -> Vec<Finished<State>> {
    vec![
        run("naive", &[]),
        run("naive", &[reply_lost()]),
        run("keyed", &[reply_lost()]),
        run("unique-reference", &[reply_lost()]),
        run("dedupe-window", &[reply_lost()]),
    ]
}

#[test]
fn the_b1_scenarios_fit_the_scene() {
    for f in b1_scenarios() {
        let actors: Vec<(&str, &str)> = f
            .run
            .trace
            .actors()
            .iter()
            .map(|a| (a.id.as_str(), a.kind.as_str()))
            .collect();
        assert!(actors.contains(&("keys", "store")));
        assert!(f.state.keys().len() <= 2);
        assert!(f.state.path().rows().len() <= 2);
        assert!(f.state.charged().len() <= 2);
        // `debit` and its answer give different packet labels (NEP-25).
        let ops: BTreeSet<&str> = f
            .run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Send(s) => Some(s.op.as_str()),
                _ => None,
            })
            .collect();
        assert!(ops.contains("debit"));
        assert!(!ops.contains("debited"));
    }
}

#[test]
fn the_key_row_shows_key_status_and_reply() {
    let f = run("keyed", &[reply_lost()]);
    let key = f.state.app_payments()[0].key().unwrap().to_owned();
    let insert = f
        .run
        .trace
        .events()
        .iter()
        .find_map(|e| match &e.payload {
            Payload::RowInsert(p) if p.table.as_str() == "idempotency-keys" => Some(p),
            _ => None,
        })
        .unwrap();
    // The row key is the key the app sends.
    assert_eq!(insert.key.as_str(), key);
    // No money field, and `status` then `reply` lead the fields in trace order (K-7).
    let names: Vec<&str> = insert.row.iter().map(|(k, _)| k.as_str()).collect();
    assert_eq!(names, ["reply", "request-hash", "scope", "status"]);
    assert!(
        insert
            .row
            .iter()
            .all(|(_, v)| !matches!(v, Value::Money(_)))
    );
}

#[test]
fn a_second_amount_in_another_currency_is_refused() {
    // Parameter validation checks each currency alone; the cross-parameter check refuses a
    // `reuse-key` payment whose amount is in another currency than the first's.
    let jpy = Value::Money(WireMoney::new(12_000, CurrencyCode::new("JPY").unwrap()));
    let r = request(
        "keyed",
        SEED,
        &[],
        &[(SECOND_PAYMENT, word("reuse-key")), ("amount", jpy)],
    );
    assert_eq!(
        model::run(&Idempotency, &r).err(),
        Some(sim_core::Error::CurrencyMismatch)
    );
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

fn field(p: &SendPayload, part: Part, name: &str) -> Option<Value> {
    let fields = p.content.as_ref().unwrap().fields(part);
    let found = fields.iter().find(|(n, _)| *n == name);
    found.map(|(_, v)| v.clone())
}

/// The first and the second `pay` of the app.
fn app_pays(t: &Trace) -> (&SendPayload, &SendPayload) {
    let pays: Vec<&SendPayload> = sends(t)
        .into_iter()
        .filter(|p| p.op.as_str() == "pay" && p.attempt.is_some())
        .collect();
    assert_eq!(pays.len(), 2);
    (pays[0], pays[1])
}

#[test]
fn the_resend_carries_the_same_key_and_content() {
    let mut keys = BTreeSet::new();
    for seed in [7, 42] {
        let request = request("keyed", seed, &[reply_lost()], &[]);
        let f = model::run(&Idempotency, &request).unwrap();
        let (first, second) = app_pays(&f.run.trace);
        let key = field(first, Part::Headers, "Idempotency-Key").unwrap();
        assert_eq!(first.key.clone().map(Value::Text), Some(key.clone()));
        assert_eq!(first.content, second.content);
        assert_eq!((&second.made_from, &second.reply_to), (&None, &None));
        // Each message with the key shows it in its content too, and no message has another.
        for p in sends(&f.run.trace) {
            let shown = field(p, Part::Headers, "Idempotency-Key");
            assert_eq!(shown, p.key.clone().map(Value::Text));
            assert!(shown.is_none_or(|k| k == key));
        }
        keys.insert(format!("{key:?}"));
    }
    assert_eq!(keys.len(), 2, "a new seed gives a new key");
}

#[test]
fn a_replay_has_the_content_of_the_first_answer() {
    let f = run("keyed", &[reply_lost()]);
    let paid: Vec<&SendPayload> = sends(&f.run.trace)
        .into_iter()
        .filter(|p| p.op.as_str() == "paid")
        .collect();
    assert_eq!(paid.len(), 4);
    assert!(paid.iter().all(|p| p.content == paid[0].content));
    assert_eq!(field(paid[0], Part::Body, "payment"), Some(word("p-1")));
    // The first answer came from core banking. No message brought the replay to the service.
    assert!(paid[0].made_from.is_some());
    assert_eq!(paid[2].made_from, None);
    assert!(paid.iter().all(|p| p.reply_to.is_some()));
}

#[test]
fn without_a_key_the_resend_gets_a_second_payment() {
    let f = run("naive", &[reply_lost()]);
    let t = &f.run.trace;
    let (first, second) = app_pays(t);
    assert_eq!(first.content, second.content);
    assert_eq!(field(first, Part::Headers, "Idempotency-Key"), None);
    let payments: BTreeSet<String> = sends(t)
        .into_iter()
        .filter_map(|p| field(p, Part::Body, "payment"))
        .map(|v| format!("{v:?}"))
        .collect();
    assert_eq!(payments.len(), 2);
}

#[test]
fn a_refusal_names_no_payment() {
    for design in ["unique-reference", "dedupe-window"] {
        let f = run(design, &[reply_lost()]);
        let refused: Vec<&SendPayload> = sends(&f.run.trace)
            .into_iter()
            .filter(|p| p.op.as_str() == "duplicate")
            .collect();
        assert_eq!(refused.len(), 2);
        for p in refused {
            assert_eq!(field(p, Part::Line, "status"), Some(word("409")));
            assert_eq!(field(p, Part::Body, "payment"), None);
            assert!(p.reply_to.is_some());
        }
    }
}
