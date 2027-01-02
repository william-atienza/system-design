//! The backpressure and load shedding model (P1-101 slice E3). A slow ledger makes a line with
//! no limit answer late; a line with a limit refuses at once; the payroll job waits for room.
//! Snapshots (`insta`) pin the six runs of the lesson.
//!
//! Every test sits in module `backpressure`, so `cargo test -p sim-models backpressure`
//! selects them.
#![cfg(feature = "module-e")]
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::panic,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    reason = "test code: a failure should stop the test"
)]

mod backpressure {
    use std::collections::BTreeSet;
    use std::fmt::Write as _;

    use sim_core::model::{self, Finished, Request};
    use sim_core::trace::{FaultEcho, Fields, InvariantStatus, Payload, Quantity, Side, Value};
    use sim_core::{Slug, Text};
    use sim_models::backpressure::{
        ANSWER_IN_TIME, Backpressure, DESIGN, GAP, Item, JOBS, LINE_BOUNDED, LOOK_AFTER, MARKERS,
        OURS, PAYMENTS, READS, REFUSED_MOVES_NOTHING, State,
    };

    /// The seed of each run of the lesson.
    const SEED: u64 = 42;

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

    /// The fault `ledger-slow`: the ledger answers in 100 ms, not in 40 ms.
    fn ledger_slow() -> FaultEcho {
        let mut params = Fields::new();
        for (k, v) in [("at", 0), ("for", 2_000), ("by", 60)] {
            params.insert(slug(k), qty(v, "milliseconds")).unwrap();
        }
        FaultEcho {
            id: slug("ledger-slow"),
            kind: slug("dependency-slow"),
            target: slug("ledger"),
            params: Some(params),
        }
    }

    fn run(params: &[(&str, Value)], faults: &[FaultEcho]) -> Finished<State> {
        let mut r = Request::new(slug("test"), SEED);
        for (k, v) in params {
            r.params.insert(slug(k), v.clone()).unwrap();
        }
        for f in faults {
            r.faults.push(f.clone()).unwrap();
        }
        model::run(&Backpressure, &r).unwrap()
    }

    fn reads_and_payments() -> [(&'static str, Value); 3] {
        [
            (PAYMENTS, qty(1, "payments")),
            (READS, qty(3, "reads")),
            (OURS, qty(1, "payments")),
        ]
    }

    fn quiet() -> Finished<State> {
        run(
            &[
                (DESIGN, word("no-limit")),
                (PAYMENTS, qty(2, "payments")),
                (OURS, qty(2, "payments")),
                (GAP, qty(35, "milliseconds")),
            ],
            &[],
        )
    }

    fn no_limit() -> Finished<State> {
        run(
            &[(DESIGN, word("no-limit")), (PAYMENTS, qty(6, "payments"))],
            &[ledger_slow()],
        )
    }

    fn shed() -> Finished<State> {
        run(&[(PAYMENTS, qty(6, "payments"))], &[ledger_slow()])
    }

    fn reads_first() -> Finished<State> {
        let mut params = reads_and_payments().to_vec();
        params.push((LOOK_AFTER, qty(0, "milliseconds")));
        run(&params, &[ledger_slow()])
    }

    fn payments_first() -> Finished<State> {
        let mut params = reads_and_payments().to_vec();
        params.push((DESIGN, word("shed-payments-first")));
        run(&params, &[ledger_slow()])
    }

    fn job() -> Finished<State> {
        run(
            &[
                (DESIGN, word("backpressure")),
                (PAYMENTS, qty(0, "payments")),
                (JOBS, qty(4, "postings")),
            ],
            &[ledger_slow()],
        )
    }

    const RUNS: [fn() -> Finished<State>; 6] =
        [quiet, no_limit, shed, reads_first, payments_first, job];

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

    /// The time of the event with a marker.
    fn at(f: &Finished<State>, marker: &str) -> u64 {
        assert!(MARKERS.contains(&marker));
        f.run
            .trace
            .events()
            .iter()
            .find(|e| {
                e.annotations
                    .marker
                    .as_ref()
                    .is_some_and(|m| m.as_str() == marker)
            })
            .unwrap_or_else(|| panic!("no marker {marker}"))
            .t
            .as_millis()
    }

    fn end(f: &Finished<State>) -> u64 {
        f.run.trace.events().last().unwrap().t.as_millis()
    }

    /// The balance of `account`, credits minus debits, from the entries of the trace.
    fn balance(f: &Finished<State>, account: &str) -> i128 {
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::PostEntry(p) if p.account.as_str() == account => Some(match p.side {
                    Side::Cr => p.amount.minor,
                    Side::Dr => -p.amount.minor,
                }),
                _ => None,
            })
            .sum()
    }

    /// `(time, op, reference, amount)` of each message to the sender `to`.
    fn answers(f: &Finished<State>, edge: &str) -> Vec<(u64, String, String, Option<i128>)> {
        f.run
            .trace
            .events()
            .iter()
            .filter(|e| e.edge.as_ref().is_some_and(|x| x.as_str() == edge))
            .filter_map(|e| match &e.payload {
                Payload::Send(s) => Some((
                    e.t.as_millis(),
                    s.op.as_str().to_owned(),
                    s.reference.as_ref().unwrap().as_str().to_owned(),
                    s.amount.as_ref().map(|a| a.minor),
                )),
                _ => None,
            })
            .collect()
    }

    fn refused(f: &Finished<State>) -> Vec<&str> {
        let items = f.state.items().iter();
        items.filter(|i| i.refused()).map(Item::reference).collect()
    }

    fn late(f: &Finished<State>) -> Vec<&str> {
        let items = f.state.items().iter();
        items.filter(|i| i.late()).map(Item::reference).collect()
    }

    /// The last answer on the app edge: what the app shows at the end.
    fn last_to_app(f: &Finished<State>) -> (String, Option<i128>) {
        let (_, op, _, amount) = answers(f, "payments-to-app").pop().unwrap();
        (op, amount)
    }

    #[test]
    fn with_a_quiet_ledger_the_line_has_one_request_at_most() {
        let f = quiet();
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(f.state.largest_line(), 1);
        assert_eq!((late(&f), refused(&f)), (vec![], vec![]));
        assert_eq!(f.state.app_state(), "done");
        assert_eq!(balance(&f, "wallet"), 38_000);
        assert_eq!(balance(&f, "merchant"), 24_000);
        assert_eq!(last_to_app(&f), ("balance".to_owned(), Some(38_000)));
        // The ledger answers in 40 ms.
        assert_eq!(at(&f, "our-answered") - at(&f, "our-sent"), 50);
    }

    #[test]
    fn a_line_with_no_limit_answers_late() {
        let f = no_limit();
        assert_eq!(broken(&f), BTreeSet::from([ANSWER_IN_TIME, LINE_BOUNDED]));
        assert_eq!(f.state.largest_line(), 5);
        assert_eq!(late(&f), ["pay-4", "pay-5", "pay-6"]);
        // The three late payments, and the second send of our customer.
        assert_eq!(f.state.late_answers(), 4);
        assert_eq!(f.state.repeated_work(), 1);
        // The app stops waiting at 300 ms and sends again with the same key.
        assert_eq!(at(&f, "our-sent"), 48);
        assert_eq!(at(&f, "our-timeout"), 348);
        assert_eq!(at(&f, "sent-again"), 348);
        assert_eq!(at(&f, "our-posted"), 425);
        assert_eq!(at(&f, "gave-up"), 648);
        assert_eq!(f.state.app_state(), "unknown");
        // One debit, and each payment one time.
        assert_eq!(balance(&f, "wallet"), 38_000);
        assert_eq!(balance(&f, "merchant"), 72_000);
        assert_eq!(last_to_app(&f), ("balance".to_owned(), Some(38_000)));
        assert!(end(&f) <= 1_200, "{}", end(&f));
    }

    #[test]
    fn a_line_with_a_limit_refuses_before_a_debit() {
        let f = shed();
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(f.state.largest_line(), 2);
        assert_eq!(refused(&f), ["pay-4", "pay-5", "pay-6"]);
        assert_eq!(late(&f), Vec::<&str>::new());
        // The refusal reaches the app in 10 ms.
        assert_eq!(at(&f, "our-refused-shown") - at(&f, "our-sent"), 10);
        assert_eq!(f.state.app_state(), "rejected");
        assert_eq!(balance(&f, "wallet"), 50_000);
        assert_eq!(balance(&f, "merchant"), 36_000);
        assert_eq!(last_to_app(&f), ("balance".to_owned(), Some(50_000)));
    }

    #[test]
    fn reads_that_come_first_take_the_line() {
        let f = reads_first();
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(refused(&f), ["pay-1"]);
        assert_eq!(f.state.app_state(), "rejected");
        assert_eq!(balance(&f, "wallet"), 50_000);
        assert_eq!(balance(&f, "merchant"), 0);
    }

    #[test]
    fn payments_first_gives_reads_the_kept_value() {
        let f = payments_first();
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(refused(&f), Vec::<&str>::new());
        assert_eq!(late(&f), Vec::<&str>::new());
        assert_eq!(f.state.app_state(), "done");
        assert_eq!(balance(&f, "wallet"), 38_000);
        assert_eq!(balance(&f, "merchant"), 12_000);
        let sent = answers(&f, "payments-to-app");
        let old: Vec<_> = sent.iter().filter(|a| a.1 == "old-balance").collect();
        assert_eq!(old.len(), 4);
        assert!(old[..3].iter().all(|a| a.3 == Some(50_000)));
        assert_eq!(last_to_app(&f), ("old-balance".to_owned(), Some(38_000)));
    }

    #[test]
    fn the_job_waits_for_room_and_nothing_is_refused() {
        let f = job();
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(f.state.largest_line(), 2);
        assert_eq!(refused(&f), Vec::<&str>::new());
        assert!(f.state.items().iter().all(Item::posted));
        assert_eq!(balance(&f, "employer"), 0);
        assert_eq!(balance(&f, "staff"), 48_000);
        assert_eq!(at(&f, "job-waits"), 24);
        assert_eq!(at(&f, "job-done"), 410);
    }

    /// With no room in the sender, the same line refuses postings.
    #[test]
    fn a_job_that_does_not_wait_loses_postings() {
        let f = run(
            &[(PAYMENTS, qty(0, "payments")), (JOBS, qty(9, "postings"))],
            &[ledger_slow()],
        );
        assert_eq!(refused(&f).len(), 6);
        assert_eq!(broken(&f), BTreeSet::new());
    }

    /// A longer burst, with no more parameters: 9 payments, and 6 late replies.
    #[test]
    fn a_burst_of_nine_has_one_digit_in_line() {
        let f = run(&[(DESIGN, word("no-limit"))], &[ledger_slow()]);
        assert_eq!(f.state.largest_line(), 8);
        assert_eq!(late(&f).len(), 6);
        assert!(end(&f) <= 1_200, "{}", end(&f));
    }

    /// A sender with nothing to send is not in the picture.
    #[test]
    fn a_run_has_only_the_senders_that_send() {
        let senders = |f: &Finished<State>| -> Vec<String> {
            let actors = f.run.trace.actors().iter();
            actors
                .map(|a| a.id.as_str().to_owned())
                .filter(|a| a == "app" || a == "payroll")
                .collect()
        };
        assert_eq!(senders(&shed()), ["app"]);
        assert_eq!(senders(&job()), ["payroll"]);
    }

    #[test]
    fn each_run_ends_in_1200_ms_with_one_digit_in_line() {
        for run in RUNS {
            let f = run();
            assert!(end(&f) <= 1_200);
            assert!(f.state.largest_line() <= 9);
            let checked: BTreeSet<&str> = f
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
                checked,
                BTreeSet::from([ANSWER_IN_TIME, LINE_BOUNDED, REFUSED_MOVES_NOTHING])
            );
        }
    }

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
    fn snapshot_quiet() {
        insta::assert_snapshot!(render(&quiet()));
    }

    #[test]
    fn snapshot_no_limit_slow_ledger() {
        insta::assert_snapshot!(render(&no_limit()));
    }

    #[test]
    fn snapshot_shed_slow_ledger() {
        insta::assert_snapshot!(render(&shed()));
    }

    #[test]
    fn snapshot_shed_reads_first() {
        insta::assert_snapshot!(render(&reads_first()));
    }

    #[test]
    fn snapshot_shed_payments_first() {
        insta::assert_snapshot!(render(&payments_first()));
    }

    #[test]
    fn snapshot_job_backpressure() {
        insta::assert_snapshot!(render(&job()));
    }
}
