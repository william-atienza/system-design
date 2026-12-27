//! The queue and log model (P1-100 slice D2). A queue with two workers loses the order of two
//! postings of one account, and a log with the account as its key keeps it, with the same seed
//! and the same fault (MF-27). A message that no worker can read ends in the dead-letter store
//! and stays counted, or is lost (MF-26). Snapshots (`insta`) pin the teaching runs.
//!
//! Every test sits in module `queue_log`, so `cargo test -p sim-models queue_log` selects them.
#![cfg(feature = "module-d")]
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::panic,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    reason = "test code: a failure should stop the test"
)]

mod queue_log {
    use std::collections::BTreeSet;
    use std::fmt::Write as _;
    use std::time::Instant;

    use sim_core::model::{self, Finished, Request};
    use sim_core::trace::{Amount, FaultEcho, Fields, InvariantStatus, Payload, Quantity, Value};
    use sim_core::{Currency, Error, Money, Slug, Text};
    use sim_models::queue_log::{
        ACCOUNT_ORDER, AMOUNT, AT_LIMIT, DESIGN, EARLY_REVERSAL, GAP, KEY, LATENCY, MARKERS,
        MAX_DELIVERIES, MONEY_COUNTED, PAYMENTS, POISON, Phase, QueueLog, REDELIVER_AFTER,
        REVERSAL, State, WORK,
    };

    const SEED: u64 = 7;

    type Params<'a> = &'a [(&'a str, &'a str)];

    // The teaching runs. The lesson uses the same parameters.
    const QUEUE: Params = &[(DESIGN, "queue")];
    const LOG: Params = &[(DESIGN, "log")];
    const LOG_EVENT_KEY: Params = &[(DESIGN, "log"), (KEY, "event")];
    const QUEUE_RETRY: Params = &[(DESIGN, "queue"), (EARLY_REVERSAL, "retry")];
    const QUEUE_POISON: Params = &[(DESIGN, "queue"), (REVERSAL, "no"), (POISON, "first")];
    const QUEUE_DISCARD: Params = &[
        (DESIGN, "queue"),
        (REVERSAL, "no"),
        (POISON, "first"),
        (AT_LIMIT, "discard"),
    ];
    const LOG_POISON: Params = &[(DESIGN, "log"), (REVERSAL, "no"), (POISON, "first")];
    const LOG_DISCARD: Params = &[
        (DESIGN, "log"),
        (REVERSAL, "no"),
        (POISON, "first"),
        (AT_LIMIT, "discard"),
    ];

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

    fn payments(n: i128) -> (&'static str, Value) {
        (PAYMENTS, qty(n, PAYMENTS))
    }

    fn eur(minor: i128) -> Money {
        Money::from_minor(minor, Currency::from_code("EUR").unwrap())
    }

    fn fault(kind: &str, target: &str, params: &[(&str, Value)]) -> FaultEcho {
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

    /// The teaching fault: the payment is 200 ms late at worker 1.
    fn late_payment() -> FaultEcho {
        fault("delay", "broker-to-worker-1", &[("by", ms(200))])
    }

    fn try_run(
        words: Params,
        more: &[(&str, Value)],
        faults: &[FaultEcho],
    ) -> Result<Finished<State>, Error> {
        let mut r = Request::new(slug("test"), SEED);
        for (k, v) in words {
            r.params.insert(slug(k), word(v)).unwrap();
        }
        for (k, v) in more {
            r.params.insert(slug(k), v.clone()).unwrap();
        }
        for f in faults {
            r.faults.push(f.clone()).unwrap();
        }
        model::run(&QueueLog, &r)
    }

    fn run(words: Params, more: &[(&str, Value)], faults: &[FaultEcho]) -> Finished<State> {
        try_run(words, more, faults).unwrap()
    }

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

    /// The last measured and expected amounts of the money invariant, in minor units.
    fn money(f: &Finished<State>) -> (i128, i128) {
        let minor = |a: &Amount| match a {
            Amount::Money(m) => m.minor,
            Amount::Quantity(_) => panic!("not money"),
        };
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Invariant(p) if p.id.as_str() == MONEY_COUNTED => {
                    Some((minor(&p.measured), minor(&p.expected)))
                }
                _ => None,
            })
            .next_back()
            .unwrap()
    }

    /// `(from, to)` of each change to the row `key` of the broker.
    fn changes(f: &Finished<State>, key: &str) -> Vec<(Value, Value)> {
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::RowUpdate(p)
                    if p.table.as_str() == "messages" && p.key.as_str() == key =>
                {
                    Some(&p.changes)
                }
                _ => None,
            })
            .flatten()
            .map(|c| (c.from.clone(), c.to.clone()))
            .collect()
    }

    fn markers(f: &Finished<State>) -> Vec<&str> {
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| e.annotations.marker.as_ref().map(Slug::as_str))
            .collect()
    }

    /// `(time, reference, attempt)` of each send on `edge`.
    fn sends(f: &Finished<State>, edge: &str) -> Vec<(u64, String, Option<u16>)> {
        f.run
            .trace
            .events()
            .iter()
            .filter(|e| e.edge.as_ref().is_some_and(|x| x.as_str() == edge))
            .filter_map(|e| match &e.payload {
                Payload::Send(p) => Some((
                    e.t.as_millis(),
                    p.reference.as_ref().unwrap().as_str().to_owned(),
                    p.attempt,
                )),
                _ => None,
            })
            .collect()
    }

    /// The operations sent on `edge`.
    fn ops<'a>(f: &'a Finished<State>, edge: &str) -> Vec<&'a str> {
        f.run
            .trace
            .events()
            .iter()
            .filter(|e| e.edge.as_ref().is_some_and(|x| x.as_str() == edge))
            .filter_map(|e| match &e.payload {
                Payload::Send(p) => Some(p.op.as_str()),
                _ => None,
            })
            .collect()
    }

    /// `(time, reference)` of each entry, in posting order.
    fn entries(f: &Finished<State>) -> Vec<(u64, String)> {
        let mut out: Vec<(u64, String)> = Vec::new();
        for e in f.run.trace.events() {
            if let Payload::PostEntry(p) = &e.payload {
                let entry = (e.t.as_millis(), p.transfer.as_str().to_owned());
                if out.last() != Some(&entry) {
                    out.push(entry);
                }
            }
        }
        out
    }

    fn posted(f: &Finished<State>) -> Vec<String> {
        entries(f).into_iter().map(|(_, r)| r).collect()
    }

    fn balance(f: &Finished<State>, account: &str) -> i128 {
        f.state
            .ledger()
            .balance(account)
            .unwrap()
            .map_or(0, Money::minor)
    }

    fn phases(f: &Finished<State>) -> Vec<Phase> {
        f.state.phases().map(|(_, p)| p).collect()
    }

    // ---- Order (MF-27) ---------------------------------------------------------------------

    #[test]
    fn each_design_keeps_the_order_with_no_fault() {
        for words in [QUEUE, LOG, LOG_EVENT_KEY] {
            let f = run(words, &[], &[]);
            assert_eq!(broken(&f), BTreeSet::new());
            assert_eq!(posted(&f), ["pay-1", "rev-1"]);
            assert_eq!(balance(&f, "wallet-a"), 0);
            assert_eq!(markers(&f).last(), Some(&"done"));
        }
    }

    #[test]
    fn a_queue_with_two_workers_loses_the_order_of_one_account() {
        let f = run(QUEUE, &[], &[late_payment()]);
        assert_eq!(broken(&f), BTreeSet::from([ACCOUNT_ORDER, MONEY_COUNTED]));
        assert_eq!(f.state.out_of_order(), 1);
        // The payment is posted and nothing reverses it: 120.00 EUR of the customer.
        assert_eq!(posted(&f), ["pay-1"]);
        assert_eq!(balance(&f, "merchant"), 12_000);
        assert_eq!(money(&f), (12_000, 24_000));
        // The broker shows no error.
        assert_eq!(phases(&f), [Phase::Done, Phase::Done]);
        assert_eq!(sends(&f, "broker-to-worker-1")[0].1, "pay-1");
        assert_eq!(sends(&f, "broker-to-worker-2")[0].1, "rev-1");
    }

    #[test]
    fn a_log_with_the_account_as_its_key_keeps_the_order() {
        let f = run(LOG, &[], &[late_payment()]);
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(f.run.faults.outcomes[0].effects, 1);
        assert_eq!(posted(&f), ["pay-1", "rev-1"]);
        assert_eq!(balance(&f, "merchant"), 0);
        // One worker has both. It gets the reversal only after it commits the payment.
        assert_eq!(sends(&f, "broker-to-worker-2"), []);
        let commit = sends(&f, "worker-1-to-broker")[0].0;
        assert!(sends(&f, "broker-to-worker-1")[1].0 > commit);
        assert!(markers(&f).contains(&"waits-behind"));
    }

    #[test]
    fn a_log_with_the_event_as_its_key_loses_the_order() {
        let f = run(LOG_EVENT_KEY, &[], &[late_payment()]);
        assert_eq!(broken(&f), BTreeSet::from([ACCOUNT_ORDER, MONEY_COUNTED]));
        assert_eq!(posted(&f), ["pay-1"]);
    }

    /// Order for each account, and not for the topic: the other account does not wait.
    #[test]
    fn another_account_does_not_wait_for_a_late_payment() {
        let f = run(LOG, &[payments(2)], &[late_payment()]);
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(posted(&f), ["pay-2", "pay-1", "rev-1"]);
    }

    #[test]
    fn a_retry_brings_the_early_reversal_back_after_the_payment() {
        let f = run(QUEUE_RETRY, &[], &[late_payment()]);
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(posted(&f), ["pay-1", "rev-1"]);
        assert_eq!(balance(&f, "merchant"), 0);
        let marks = markers(&f);
        assert!(marks.contains(&"reversal-early") && marks.contains(&"redelivered"));
    }

    /// The other cause of a lost order: the worker with the payment crashes, and the message is
    /// visible again too late.
    #[test]
    fn a_worker_crash_has_the_same_result() {
        let crash = [fault("crash-before-commit", "worker-1", &[])];
        let queue = run(QUEUE, &[], &crash);
        assert_eq!(queue.state.out_of_order(), 1);
        assert_eq!(posted(&queue), ["pay-1"]);
        // The group gives the partition to worker 2, which starts at the committed offset.
        let log = run(LOG, &[], &crash);
        assert_eq!(broken(&log), BTreeSet::new());
        assert_eq!(posted(&log), ["pay-1", "rev-1"]);
        assert!(markers(&log).contains(&"partition-moved"));
        assert_eq!(
            sends(&log, "broker-to-worker-2")
                .iter()
                .map(|s| s.1.as_str())
                .collect::<Vec<_>>(),
            ["pay-1", "rev-1"]
        );
    }

    // ---- The message that no worker can read (MF-26) ----------------------------------------

    #[test]
    fn a_poison_message_goes_to_the_dead_letter_store_and_is_counted() {
        for words in [QUEUE_POISON, LOG_POISON] {
            let f = run(words, &[payments(2)], &[]);
            assert_eq!(broken(&f), BTreeSet::new());
            assert_eq!(phases(&f), [Phase::Dead, Phase::Done]);
            assert_eq!(posted(&f), ["pay-2"]);
            assert_eq!(f.state.dead_lettered().unwrap(), eur(12_000));
            assert_eq!(money(&f), (24_000, 24_000));
            let row = f.state.dead_letters().get("p1").unwrap();
            assert_eq!(
                row.get(&slug(AMOUNT)),
                Some(&Value::Money(eur(12_000).to_wire()))
            );
            assert_eq!(row.get(&slug("sent")), Some(&qty(3, "times")));
            assert_eq!(ops(&f, "broker-to-dead-letters"), ["dead"]);
        }
    }

    #[test]
    fn a_discarded_message_is_lost_money() {
        for words in [QUEUE_DISCARD, LOG_DISCARD] {
            let f = run(words, &[payments(2)], &[]);
            assert_eq!(broken(&f), BTreeSet::from([MONEY_COUNTED]));
            assert_eq!(phases(&f), [Phase::Discarded, Phase::Done]);
            assert_eq!(money(&f), (12_000, 24_000));
            // The run has no store to look in.
            assert!(
                f.run
                    .trace
                    .actors()
                    .iter()
                    .all(|a| a.id.as_str() != "dead-letters")
            );
        }
    }

    /// In a queue the broker counts and the other messages go on. In a log the worker counts and
    /// each later record of the partition waits.
    #[test]
    fn a_poison_message_blocks_its_partition_and_not_a_queue() {
        let queue = run(QUEUE_POISON, &[payments(3)], &[]);
        let log = run(LOG_POISON, &[payments(3)], &[]);
        assert_eq!(broken(&queue), BTreeSet::new());
        assert_eq!(broken(&log), BTreeSet::new());
        let dead = |f: &Finished<State>| sends(f, "broker-to-dead-letters")[0].0;
        let third = |f: &Finished<State>| {
            entries(f)
                .into_iter()
                .find(|(_, r)| r == "pay-3")
                .unwrap()
                .0
        };
        assert!(third(&queue) < dead(&queue));
        assert!(third(&log) > dead(&log));
        assert_eq!(ops(&queue, "worker-1-to-broker"), ["ack"; 0]);
        assert_eq!(ops(&log, "worker-1-to-broker"), ["dead", "commit"]);
        let skip = run(LOG_DISCARD, &[payments(3)], &[]);
        assert_eq!(ops(&skip, "worker-1-to-broker"), ["skip", "commit"]);
    }

    #[test]
    fn the_limit_is_the_number_of_deliveries() {
        for words in [QUEUE_POISON, LOG_POISON] {
            for most in 1..=8_u16 {
                let limit = (MAX_DELIVERIES, qty(i128::from(most), "deliveries"));
                let f = run(words, &[limit], &[]);
                let attempts: Vec<_> = sends(&f, "broker-to-worker-1")
                    .iter()
                    .map(|s| s.2.unwrap())
                    .collect();
                assert_eq!(attempts, (1..=most).collect::<Vec<_>>());
                assert_eq!(phases(&f), [Phase::Dead]);
            }
        }
    }

    /// With no worker that can refuse an event there is no limit: a good event is not moved.
    #[test]
    fn a_good_event_is_delivered_until_a_worker_confirms_it() {
        let lost = fault(
            "drop",
            "broker-to-worker-1",
            &[("count", qty(9, "messages"))],
        );
        for words in [QUEUE, LOG] {
            let f = run(
                words,
                &[(REVERSAL, word("no"))],
                std::slice::from_ref(&lost),
            );
            assert_eq!(phases(&f), [Phase::Done]);
            assert_eq!(sends(&f, "broker-to-worker-1").len(), 10);
        }
    }

    // ---- Delivery ---------------------------------------------------------------------------

    #[test]
    fn a_second_delivery_posts_nothing_again() {
        for words in [QUEUE, LOG, LOG_EVENT_KEY] {
            for f in [
                fault("drop", "worker-1-to-broker", &[]),
                fault("crash-after-commit", "worker-1", &[]),
                fault("duplicate", "broker-to-worker-1", &[("after", ms(300))]),
            ] {
                let done = run(words, &[], std::slice::from_ref(&f));
                assert_eq!(posted(&done), ["pay-1", "rev-1"], "{words:?} {f:?}");
                assert_eq!(phases(&done), [Phase::Done; 2]);
            }
        }
    }

    #[test]
    fn a_lost_publish_is_sent_again_in_order() {
        for edge in ["payments-to-broker", "broker-to-payments"] {
            let f = run(LOG, &[], &[fault("drop", edge, &[])]);
            assert_eq!(broken(&f), BTreeSet::new());
            assert_eq!(posted(&f), ["pay-1", "rev-1"]);
            assert_eq!(sends(&f, "payments-to-broker")[1].2, Some(2));
        }
    }

    #[test]
    fn two_crashed_workers_leave_the_events_waiting() {
        let mut faults = vec![
            fault("crash-before-commit", "worker-1", &[]),
            fault("crash-before-commit", "worker-2", &[]),
        ];
        faults[1].id = slug("second");
        for words in [QUEUE, LOG] {
            let f = run(words, &[(REVERSAL, word("no"))], &faults);
            assert_eq!(phases(&f), [Phase::Waiting]);
            assert_eq!(broken(&f), BTreeSet::new());
        }
        // The longest restart that a fault can name is still in time.
        for f in &mut faults {
            let mut p = Fields::new();
            p.insert(slug("restart-after"), ms(86_400_000)).unwrap();
            f.params = Some(p);
        }
        for words in [QUEUE, LOG] {
            let f = run(words, &[(REVERSAL, word("no"))], &faults);
            assert_eq!(phases(&f), [Phase::Done]);
        }
    }

    /// The key of a record is the account only in a log that has it as the key.
    #[test]
    fn the_key_of_a_message_is_the_key_of_the_record() {
        for (words, keys) in [
            (QUEUE, ["p1", "r1"]),
            (LOG, ["w-a", "w-a"]),
            (LOG_EVENT_KEY, ["p1", "r1"]),
        ] {
            let f = run(words, &[], &[]);
            let got: Vec<&str> = f
                .run
                .trace
                .events()
                .iter()
                .filter(|e| {
                    e.edge
                        .as_ref()
                        .is_some_and(|x| x.as_str() == "payments-to-broker")
                })
                .filter_map(|e| match &e.payload {
                    Payload::Send(p) => p.key.as_ref().map(Text::as_str),
                    _ => None,
                })
                .collect();
            assert_eq!(got, keys);
        }
    }

    #[test]
    fn partitions_and_offsets() {
        let cells = |words: Params| -> Vec<(Value, Value)> {
            let f = run(words, &[payments(3)], &[]);
            f.state
                .messages()
                .rows()
                .map(|(_, r)| {
                    let cell = |n: &str| r.get(&slug(n)).unwrap().clone();
                    (cell("partition"), cell("offset"))
                })
                .collect()
        };
        let at = |partition: &str, offset: &str| (word(partition), word(offset));
        // The rows are p1, r1, p2 and p3.
        assert_eq!(
            cells(LOG),
            [at("0", "0"), at("0", "1"), at("1", "0"), at("0", "2")]
        );
        assert_eq!(
            cells(LOG_EVENT_KEY),
            [at("0", "0"), at("1", "0"), at("0", "1"), at("1", "1")]
        );
    }

    // ---- The rows of the broker ------------------------------------------------------------

    /// A queue counts its deliveries, and deletes each message that is finished.
    #[test]
    fn a_queue_row_counts_deliveries_until_it_is_deleted() {
        for words in [QUEUE, QUEUE_POISON, QUEUE_DISCARD] {
            let f = run(words, &[], &[]);
            for (_, row) in f.state.messages().rows() {
                let cells: Vec<_> = row.iter().map(|(n, v)| (n.as_str(), v.clone())).collect();
                assert_eq!(cells, [("sent", word("deleted"))], "{words:?}");
            }
        }
        let changes: Vec<(Value, Value)> = changes(&run(QUEUE_DISCARD, &[], &[]), "p1");
        let times = |n| qty(n, "times");
        assert_eq!(
            changes,
            [
                (times(0), times(1)),
                (times(1), times(2)),
                (times(2), times(3)),
                (times(3), word("deleted")),
            ]
        );
    }

    /// A record of a log has a partition and an offset. No delivery and no commit changes it.
    #[test]
    fn a_log_row_never_changes() {
        for words in [LOG, LOG_EVENT_KEY, LOG_POISON] {
            let f = run(words, &[payments(3)], &[]);
            for (key, row) in f.state.messages().rows() {
                let names: Vec<&str> = row.iter().map(|(n, _)| n.as_str()).collect();
                assert_eq!(names, ["offset", "partition"]);
                assert_eq!(changes(&f, key.as_str()), []);
            }
        }
    }

    /// A log has no row change at the limit, so the `skip` of the worker has the marker.
    #[test]
    fn a_log_that_discards_marks_the_skip() {
        let f = run(LOG_POISON, &[(AT_LIMIT, word("discard"))], &[]);
        assert_eq!(markers(&f).iter().filter(|m| **m == "discarded").count(), 1);
        assert_eq!(broken(&f), BTreeSet::from([MONEY_COUNTED]));
        assert!(f.run.trace.events().iter().any(|e| {
            matches!(&e.payload, Payload::Send(p) if p.op.as_str() == "skip")
                && e.annotations.marker == Some(slug("discarded"))
        }));
    }

    // ---- The rest --------------------------------------------------------------------------

    #[test]
    fn every_marker_is_reachable() {
        let crash = [fault("crash-before-commit", "worker-1", &[])];
        let runs = [
            run(QUEUE, &[], &[late_payment()]),
            run(QUEUE_RETRY, &[], &[late_payment()]),
            run(LOG, &[], &crash),
            run(QUEUE_POISON, &[], &[]),
            run(QUEUE_DISCARD, &[], &[]),
        ];
        let seen: BTreeSet<&str> = runs.iter().flat_map(markers).collect();
        let declared: BTreeSet<&str> = MARKERS.iter().copied().collect();
        assert_eq!(seen, declared);
        assert_eq!(declared.len(), MARKERS.len());
    }

    #[test]
    fn the_extremes_run() {
        for words in [QUEUE, LOG, QUEUE_POISON, LOG_POISON] {
            for name in [GAP, LATENCY, WORK, REDELIVER_AFTER] {
                for value in [1, 60_000] {
                    let f = run(words, &[payments(3), (name, ms(value))], &[]);
                    assert!(
                        f.state
                            .phases()
                            .all(|(_, p)| matches!(p, Phase::Done | Phase::Dead)),
                        "{words:?} {name} {value}"
                    );
                }
            }
        }
        let most = Money::from_minor(1_000_000_000_000, Currency::from_code("KWD").unwrap());
        let f = run(
            LOG,
            &[payments(3), (AMOUNT, Value::Money(most.to_wire()))],
            &[],
        );
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(money(&f), (4 * most.minor(), 4 * most.minor()));
    }

    /// 50 ms is the budget for one scenario, in the browser. This is a debug build.
    #[test]
    fn a_scenario_is_small_and_fast() {
        for (words, more, faults) in [
            (QUEUE, vec![], vec![late_payment()]),
            (LOG, vec![], vec![late_payment()]),
            (QUEUE_POISON, vec![payments(2)], vec![]),
            (LOG_POISON, vec![payments(3)], vec![]),
        ] {
            let start = Instant::now();
            let f = run(words, &more, &faults);
            assert!(start.elapsed().as_millis() < 50);
            assert!(f.run.trace.events().len() <= 90);
        }
    }

    #[test]
    fn the_registry_finds_the_model() {
        let m = sim_models::find("queue-log").unwrap();
        assert_eq!(m.info().markers, MARKERS);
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
    fn snapshot_queue_late_payment() {
        insta::assert_snapshot!(render(&run(QUEUE, &[], &[late_payment()])));
    }

    #[test]
    fn snapshot_log_late_payment() {
        insta::assert_snapshot!(render(&run(LOG, &[], &[late_payment()])));
    }

    #[test]
    fn snapshot_queue_dead_letter() {
        insta::assert_snapshot!(render(&run(QUEUE_POISON, &[payments(2)], &[])));
    }

    #[test]
    fn snapshot_log_dead_letter() {
        insta::assert_snapshot!(render(&run(LOG_POISON, &[payments(3)], &[])));
    }
}
