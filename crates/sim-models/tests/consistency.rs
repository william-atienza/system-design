//! The balance consistency model (P1-36, lesson C2). In `eventual`, a late replica shows an old
//! balance and the customer pays the rent again (MF-30). In `own-writes` and `strong`, the customer
//! always sees their own payment. Only `strong` gives no balance when the primary is down.
//! Snapshots (`insta`) pin the runs.
//!
//! Every test sits in module `consistency`, so `cargo test -p sim-models consistency` selects them.
#![cfg(feature = "module-c")]
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::panic,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    reason = "test code: a failure should stop the test"
)]

mod consistency {
    use std::collections::BTreeSet;
    use std::fmt::Write as _;
    use std::time::Instant;

    use sim_core::model::{self, Finished, Model, Request};
    use sim_core::trace::{Amount, FaultEcho, Fields, InvariantStatus, Payload, Quantity, Value};
    use sim_core::{ActorId, Currency, Error, FaultKind, Money, Slug, Text};
    use sim_models::consistency::{
        AMOUNT, ANSWER_ON_TIME, BalanceConsistency, MARKERS, OPENING, OWN_PAYMENT_SEEN,
        RENT_PAID_ONCE, State, VARIANT,
    };
    use sim_models::replication::LedgerReplication;

    const DESIGNS: [&str; 3] = ["eventual", "own-writes", "strong"];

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

    /// The teaching fault: a change shows on the replica `by` milliseconds after its commit.
    fn lag(by: i128) -> FaultEcho {
        fault("replica-lag", "replica", &[("by", ms(by))])
    }

    /// The teaching fault with a second id, for a run with two faults.
    fn second_lag() -> FaultEcho {
        let mut late = lag(500);
        late.id = slug("late");
        late
    }

    /// The primary stops after the payment and before the look.
    fn primary_down() -> FaultEcho {
        fault("dependency-down", "primary", &[("at", ms(100))])
    }

    fn euro(minor: i128) -> Value {
        Value::Money(Money::from_minor(minor, Currency::from_code("EUR").unwrap()).to_wire())
    }

    fn try_run(params: Params, faults: &[FaultEcho]) -> Result<Finished<State>, Error> {
        let mut r = Request::new(slug("test"), 7);
        for (k, v) in params {
            r.params.insert(slug(k), v.clone()).unwrap();
        }
        for f in faults {
            r.faults.push(f.clone()).unwrap();
        }
        model::run(&BalanceConsistency, &r)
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

    /// `(time, measured, expected)` of each result of the money invariant `id`, in minor units.
    fn results(f: &Finished<State>, id: &str) -> Vec<(u64, i128, i128)> {
        let minor = |a: &Amount| match a {
            Amount::Money(m) => Money::from_wire(*m).unwrap().minor(),
            Amount::Quantity(_) => panic!("the invariant is about money"),
        };
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Invariant(p) if p.id.as_str() == id => {
                    Some((e.t.as_millis(), minor(&p.measured), minor(&p.expected)))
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

    /// The last balance on the screen, in minor units.
    fn screen(f: &Finished<State>) -> Option<i128> {
        f.state.screen().unwrap().map(|(seen, _)| seen.minor())
    }

    /// How many messages with the operation `op` the run sends.
    fn sends(f: &Finished<State>, op: &str) -> usize {
        let all = f.run.trace.events().iter();
        all.filter(|e| matches!(&e.payload, Payload::Send(p) if p.op.as_str() == op))
            .count()
    }

    /// How many messages the run delivers a second time.
    fn repeats(f: &Finished<State>) -> usize {
        let all = f.run.trace.events().iter();
        all.filter(|e| matches!(&e.payload, Payload::Receive(p) if p.duplicate))
            .count()
    }

    // ---- No fault ----

    #[test]
    fn each_design_shows_the_payment_with_no_fault() {
        for variant in DESIGNS {
            let f = run(variant, &[]);
            assert!(broken(&f).is_empty());
            assert_eq!(f.state.payments(), 1);
            assert_eq!(screen(&f), Some(38_000));
            assert_eq!(f.state.app_state(), "done");
            assert_eq!(f.state.shown(), f.state.version());
        }
    }

    // ---- The phone ----

    /// The balance screen of lesson C2 reads these events: each has the money at its marker.
    #[test]
    fn each_balance_that_the_app_gets_has_a_marker_and_its_money() {
        let f = run("eventual", &[lag(500)]);
        let at = |name: &str| {
            let all = f.run.trace.events().iter();
            let mut marked = all.filter(|e| {
                e.annotations
                    .marker
                    .as_ref()
                    .is_some_and(|m| m.as_str() == name)
            });
            marked.next().unwrap().payload.clone()
        };
        let sent = |name: &str| match at(name) {
            Payload::Send(p) => p.amount.map(Value::Money),
            other => panic!("`{name}` is not on a send: {other:?}"),
        };
        assert_eq!(sent("first-balance"), Some(euro(50_000)));
        assert_eq!(sent("second-balance"), Some(euro(38_000)));
        let Payload::RowInsert(row) = at("opened") else {
            panic!("`opened` is not on a row insert");
        };
        assert_eq!(row.row.get(&slug("balance")), Some(&euro(50_000)));
    }

    // ---- The late replica ----

    #[test]
    fn eventual_shows_an_old_balance_and_the_customer_pays_again() {
        let f = run("eventual", &[lag(500)]);
        assert_eq!(
            broken(&f),
            BTreeSet::from([RENT_PAID_ONCE, OWN_PAYMENT_SEEN])
        );
        assert_eq!(f.state.payments(), 2);
        // The rent left the wallet two times.
        assert_eq!(
            results(&f, RENT_PAID_ONCE),
            [(0, 0, 0), (40, 12_000, 12_000), (500, 24_000, 12_000)]
        );
        // The first look shows 500.00 EUR. The second one shows 380.00 EUR, and the wallet has
        // 260.00 EUR: the customer does not see the second payment.
        assert_eq!(
            results(&f, OWN_PAYMENT_SEEN),
            [
                (0, 50_000, 50_000),
                (260, 50_000, 38_000),
                (720, 38_000, 26_000)
            ]
        );
        assert_eq!(
            markers(&f),
            [
                (0, "opened"),
                (0, "start"),
                (40, "posted"),
                (60, "paid"),
                (180, "looked"),
                (240, "first-balance"),
                (260, "old-balance"),
                (460, "paid-again"),
                (500, "paid-twice"),
                (540, "copied"),
                (700, "second-balance"),
                (720, "done"),
            ]
        );
    }

    /// Late is not wrong: the replica gets the correct balance. The second payment stays.
    #[test]
    fn the_replica_catches_up_and_the_second_payment_stays() {
        let f = run("eventual", &[lag(500)]);
        assert_eq!(f.state.shown(), f.state.version());
        assert_eq!(f.state.version(), 3);
        assert_eq!(f.state.payments(), 2);
    }

    /// The first copy arrives after the second one. The replica keeps the later version.
    #[test]
    fn the_replica_does_not_go_back_to_an_earlier_version() {
        let first = [
            ("op", word("copy")),
            ("nth", qty(1, "messages")),
            ("by", ms(1_000)),
        ];
        let params = [design("eventual"), ("retry-after", ms(5_000))];
        let f = try_run(&params, &[fault("delay", "primary-to-replica", &first)]).unwrap();
        // The first copy is not there at the first look, so the customer pays again.
        assert_eq!(f.state.version(), 3);
        // The replica has one change: version 3 at 520 ms. Version 2 arrives at 1,060 ms.
        let changes: Vec<(u64, Option<&Value>)> = f
            .run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::RowUpdate(p) if e.actor == Some(ActorId::new("replica").unwrap()) => {
                    Some((
                        e.t.as_millis(),
                        p.changes
                            .iter()
                            .find(|c| c.field.as_str() == "seq")
                            .map(|c| &c.to),
                    ))
                }
                _ => None,
            })
            .collect();
        assert_eq!(changes, [(520, Some(&word("3")))]);
        assert_eq!(f.state.shown(), 3);
        // The replica answers each copy, also the late one.
        assert_eq!(sends(&f, "ack"), 2);
    }

    #[test]
    fn own_writes_and_strong_ask_the_primary() {
        for variant in ["own-writes", "strong"] {
            let f = run(variant, &[lag(500)]);
            assert!(broken(&f).is_empty());
            assert_eq!(f.state.payments(), 1);
            assert_eq!(screen(&f), Some(38_000));
        }
        // The price of `own-writes`: one more round trip, only when the replica is late.
        let shown = |variant, faults: &[FaultEcho]| {
            let f = run(variant, faults);
            let all = markers(&f);
            all.iter().find(|m| m.1 == "new-balance").unwrap().0
        };
        assert_eq!(shown("own-writes", &[]), 260);
        assert_eq!(shown("strong", &[lag(500)]), 260);
        assert_eq!(shown("own-writes", &[lag(500)]), 300);
    }

    /// A lag that is shorter than the time to the look does no harm.
    #[test]
    fn a_short_lag_does_no_harm() {
        // The change shows at 40 + 180 = 220 ms, when the replica gets the look.
        assert!(broken(&run("eventual", &[lag(180)])).is_empty());
        assert_eq!(broken(&run("eventual", &[lag(181)])).len(), 2);
    }

    /// The lag window closes before the look: the replica shows the change.
    #[test]
    fn a_replica_that_is_in_sync_again_shows_the_change() {
        let short = fault(
            "replica-lag",
            "replica",
            &[("by", ms(5_000)), ("for", ms(200))],
        );
        let f = run("eventual", &[short]);
        assert!(broken(&f).is_empty());
        assert_eq!(f.state.payments(), 1);
    }

    // ---- A database is down ----

    #[test]
    fn strong_gives_no_balance_when_the_primary_is_down() {
        for variant in ["eventual", "own-writes"] {
            let f = run(variant, &[primary_down()]);
            assert!(broken(&f).is_empty());
            assert_eq!(screen(&f), Some(38_000));
            assert_eq!(f.state.app_state(), "done");
        }
        let f = run("strong", &[primary_down()]);
        assert_eq!(broken(&f), BTreeSet::from([ANSWER_ON_TIME]));
        assert_eq!(screen(&f), None);
        assert_eq!(f.state.app_state(), "unknown");
        assert!(markers(&f).contains(&(1_680, "answer-late")));
    }

    /// The model has no failover: a late replica cannot answer, and the primary is down.
    #[test]
    fn own_writes_gives_no_balance_when_the_replica_is_late_and_the_primary_is_down() {
        let f = run("own-writes", &[second_lag(), primary_down()]);
        assert_eq!(broken(&f), BTreeSet::from([ANSWER_ON_TIME]));
        assert_eq!(screen(&f), None);
        assert_eq!(f.state.app_state(), "unknown");
        assert_eq!(f.state.payments(), 1);
    }

    #[test]
    fn the_primary_answers_when_the_replica_is_down() {
        for variant in DESIGNS {
            let f = run(variant, &[fault("dependency-down", "replica", &[])]);
            assert!(broken(&f).is_empty());
            assert_eq!(screen(&f), Some(38_000));
            assert_eq!(f.state.payments(), 1);
        }
    }

    // ---- The books ----

    #[test]
    fn a_repeated_payment_is_taken_one_time() {
        for target in ["app-to-payments", "payments-to-primary"] {
            let f = run("own-writes", &[fault("duplicate", target, &[])]);
            assert_eq!(f.state.payments(), 1);
        }
        // The answer is lost: the app sends the same payment again.
        let lost = fault("drop", "payments-to-app", &[("op", word("paid"))]);
        let f = run("own-writes", &[lost]);
        assert!(broken(&f).is_empty());
        assert_eq!(f.state.payments(), 1);
    }

    /// A message that arrives two times has one effect.
    #[test]
    fn a_repeated_paid_read_or_bal_has_one_effect() {
        for (edge, op) in [
            ("payments-to-app", "paid"),
            ("app-to-payments", "read"),
            ("payments-to-app", "bal"),
        ] {
            let twice = fault(
                "duplicate",
                edge,
                &[
                    ("op", word(op)),
                    ("nth", qty(1, "messages")),
                    ("after", ms(10)),
                ],
            );
            // With a late replica, the customer pays two times and looks two times.
            for (faults, asks) in [(vec![twice.clone()], 1), (vec![twice, second_lag()], 2)] {
                let f = run("eventual", &faults);
                assert_eq!(repeats(&f), 1, "{op}");
                for each in ["pay", "paid", "read", "get", "row", "bal"] {
                    assert_eq!(sends(&f, each), asks, "{op}: {each}");
                }
                assert_eq!(f.state.payments(), asks, "{op}");
                assert_eq!(f.state.app_state(), "done", "{op}");
            }
        }
    }

    #[test]
    fn a_balance_that_is_too_low_refuses_the_payment() {
        let f = try_run(&[(OPENING, euro(11_999))], &[]).unwrap();
        assert_eq!(f.state.app_state(), "failed");
        assert_eq!(f.state.payments(), 0);
        assert!(broken(&f).is_empty());
        // The second payment can be refused too: the customer pays one time only.
        let params = [design("eventual"), (OPENING, euro(20_000))];
        let f = try_run(&params, &[lag(500)]).unwrap();
        assert_eq!(f.state.payments(), 1);
        assert_eq!(broken(&f), BTreeSet::from([OWN_PAYMENT_SEEN]));
        assert_eq!(f.state.app_state(), "done");
    }

    #[test]
    fn two_currencies_are_refused() {
        let yen =
            Value::Money(Money::from_minor(100, Currency::from_code("JPY").unwrap()).to_wire());
        assert_eq!(
            try_run(&[(AMOUNT, yen.clone())], &[]).unwrap_err(),
            Error::CurrencyMismatch
        );
        // The check comes before the first event. With no room for an event, a run with one
        // currency has a different error.
        let mut r = Request::new(slug("test"), 7);
        r.max_events = 0;
        let one = model::run(&BalanceConsistency, &r).unwrap_err();
        assert_ne!(one, Error::CurrencyMismatch);
        r.params.insert(slug(AMOUNT), yen).unwrap();
        assert_eq!(
            model::run(&BalanceConsistency, &r).unwrap_err(),
            Error::CurrencyMismatch
        );
    }

    // ---- The contract with the lesson ----

    #[test]
    fn the_declaration_is_what_the_lesson_uses() {
        assert_eq!(BalanceConsistency.id(), "balance-consistency");
        assert_eq!(BalanceConsistency.markers(), MARKERS);
        assert!(
            BalanceConsistency
                .supported_faults()
                .contains(&FaultKind::ReplicaLag)
        );
        let crash = fault("crash-after-commit", "primary", &[]);
        assert!(matches!(try_run(&[], &[crash]), Err(Error::Fault(_))));
    }

    /// The lessons C1 and C2 have one layout: the same actors and the same edges.
    #[test]
    fn the_layout_is_that_of_the_replication_model() {
        let this = run("strong", &[]).run.trace;
        let other = model::run(&LedgerReplication, &Request::new(slug("test"), 7))
            .unwrap()
            .run
            .trace;
        assert_eq!(this.actors(), other.actors());
        assert_eq!(this.edges(), other.edges());
    }

    /// The runs together record each marker, so a lesson can use each one.
    #[test]
    fn each_marker_is_in_a_run() {
        let seen: BTreeSet<String> = [
            run("eventual", &[lag(500)]),
            run("own-writes", &[lag(500)]),
            run("strong", &[primary_down()]),
            try_run(&[(OPENING, euro(1))], &[]).unwrap(),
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
        for f in [
            run("own-writes", &[lag(500)]),
            try_run(&[(OPENING, euro(1))], &[]).unwrap(),
        ] {
            for e in f.run.trace.events() {
                if let Payload::Send(p) = &e.payload {
                    ops.insert(p.op.as_str().to_owned());
                }
            }
        }
        let expected = [
            "ack", "bal", "copy", "get", "late", "no", "ok", "paid", "pay", "post", "read", "row",
        ];
        assert_eq!(ops.iter().map(String::as_str).collect::<Vec<_>>(), expected);
        assert!(ops.iter().all(|op| op.len() <= 4));
    }

    #[test]
    fn each_run_is_short() {
        for variant in DESIGNS {
            for faults in [vec![], vec![lag(500)], vec![primary_down()]] {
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
    fn snapshot_eventual_late_replica() {
        insta::assert_snapshot!(render(&run("eventual", &[lag(500)])));
    }

    #[test]
    fn snapshot_own_writes_late_replica() {
        insta::assert_snapshot!(render(&run("own-writes", &[lag(500)])));
    }

    #[test]
    fn snapshot_strong_late_replica() {
        insta::assert_snapshot!(render(&run("strong", &[lag(500)])));
    }

    #[test]
    fn snapshot_own_writes_primary_down() {
        insta::assert_snapshot!(render(&run("own-writes", &[primary_down()])));
    }

    #[test]
    fn snapshot_strong_primary_down() {
        insta::assert_snapshot!(render(&run("strong", &[primary_down()])));
    }
}
