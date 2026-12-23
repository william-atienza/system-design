//! The idempotency store (P1-02): the keyed design charges once; each naive variant breaks.

use std::collections::BTreeSet;

use sim_core::model::Run;
use sim_core::trace::Payload;
use sim_core::{Rng, Text};
use sim_models::idempotency::Idempotency;

use crate::common::{
    Params, assert_breaks, assert_holds, assert_refuses_bad_params, eur, fault, ms, one_of, pick,
    qty, run, sweep, violated, word,
};

const CHARGED_ONCE: &str = "charged-once";
const PAID_MEANS_CHARGED: &str = "paid-means-charged";

fn keyed(rng: &mut Rng) -> Params {
    vec![
        ("design", word("keyed")),
        (
            "second-payment",
            word(one_of(rng, &["none", "repeat", "reuse-key"])),
        ),
        ("second-at", ms(pick(rng, 1, 3_000))),
        ("app-timeout", ms(pick(rng, 50, 3_000))),
        ("app-retries", qty(pick(rng, 0, 2), "attempts")),
        ("core-timeout", ms(pick(rng, 50, 500))),
        ("jitter", ms(pick(rng, 0, 20))),
    ]
}

/// `true` if the app got an answer about `tr-1` after it sent `tr-2`. With `reuse-key` both have
/// one key, so the app takes the old answer for the new payment. This is an accepted limit of the
/// model (issue #320, "Accepted limit" in the module documentation).
fn old_answer_after_the_second_payment(run: &Run) -> bool {
    let mut sent = BTreeSet::new();
    let mut second_started = false;
    for e in run.trace.events() {
        let on = |edge: &str| e.edge.as_ref().is_some_and(|x| x.as_str() == edge);
        match &e.payload {
            Payload::Send(s) => {
                let reference = s.reference.as_ref().map(Text::as_str);
                second_started |= on("app-to-gateway") && reference == Some("tr-2");
                if on("gateway-to-app") && reference == Some("tr-1") {
                    sent.insert(s.msg.clone());
                }
            }
            Payload::Receive(r) if second_started && sent.contains(&r.msg) => return true,
            _ => {}
        }
    }
    false
}

#[test]
fn the_keyed_design_holds_under_every_declared_fault() {
    let mut excused = 0;
    sweep(&Idempotency, keyed, |seed, run, faults| {
        let what = format!("seed {seed} {faults:?}");
        assert_holds(run, &[CHARGED_ONCE], &what);
        // Only the accepted limit is excused, and only for this invariant.
        if violated(run).contains(PAID_MEANS_CHARGED) && old_answer_after_the_second_payment(run) {
            excused += 1;
        } else {
            assert_holds(run, &[PAID_MEANS_CHARGED], &what);
        }
    });
    assert!(excused < 20, "{excused}");
}

/// Pins the accepted limit (issue #320): a client that uses one key for two payments can take a
/// late answer for the wrong one. If the model changes and this test goes red, remove it, the
/// excuse above and the "Accepted limit" section of the module documentation.
#[test]
fn accepted_limit_a_late_answer_shows_the_second_payment_as_paid() {
    let faults = [
        fault(
            "late",
            "delay",
            "gateway-to-app",
            &[("by", ms(1_702)), ("nth", qty(1, "messages"))],
        ),
        fault(
            "slow",
            "dependency-slow",
            "payments",
            &[("at", ms(540)), ("for", ms(1_144)), ("by", ms(812))],
        ),
    ];
    let params = [
        ("second-payment", word("reuse-key")),
        ("second-at", ms(1_571)),
        ("app-timeout", ms(388)),
    ];
    let r = run(&Idempotency, 0, &params, &faults);
    assert!(old_answer_after_the_second_payment(&r));
    assert!(violated(&r).contains(PAID_MEANS_CHARGED));
}

fn design(extra: &[(&'static str, &str)]) -> impl Fn(&mut Rng) -> Params {
    let extra: Params = extra.iter().map(|(k, v)| (*k, word(v))).collect();
    move |rng| {
        let mut p = extra.clone();
        p.push(("jitter", ms(pick(rng, 0, 20))));
        p
    }
}

#[test]
fn with_no_key_a_lost_reply_charges_twice() {
    assert_breaks(
        &Idempotency,
        design(&[("design", "naive")]),
        &[fault("lost", "drop", "gateway-to-app", &[])],
        CHARGED_ONCE,
    );
}

#[test]
fn check_then_insert_races_into_a_double_charge() {
    assert_breaks(
        &Idempotency,
        design(&[("key-write", "check-then-insert")]),
        &[fault(
            "pair",
            "concurrent-pair",
            "payments",
            &[("schedule", word("abab"))],
        )],
        CHARGED_ONCE,
    );
}

#[test]
fn an_unchecked_fingerprint_shows_paid_with_no_charge() {
    assert_breaks(
        &Idempotency,
        |rng| {
            let mut p = design(&[
                ("second-payment", "reuse-key"),
                ("fingerprint", "unchecked"),
            ])(rng);
            p.push(("second-amount", eur(pick(rng, 1, 11_999))));
            p
        },
        &[],
        PAID_MEANS_CHARGED,
    );
}

#[test]
fn a_key_that_expires_before_the_resend_charges_twice() {
    assert_breaks(
        &Idempotency,
        |rng| {
            let mut p = design(&[])(rng);
            p.push(("key-ttl", ms(pick(rng, 1, 1_000))));
            p
        },
        &[fault("lost", "drop", "gateway-to-app", &[])],
        CHARGED_ONCE,
    );
}

#[test]
fn out_of_range_parameters_are_refused() {
    assert_refuses_bad_params(&Idempotency);
}
