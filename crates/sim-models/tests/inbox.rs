//! The inbox model (P1-100 slice D4). A lost ACK gives a second credit (MF-03) and a second
//! message (MF-05). An inbox row in the transaction of the credit stops both, with the same seed
//! and the same fault. Snapshots (`insta`) pin the six runs of the lesson.
//!
//! Every test sits in module `inbox`, so `cargo test -p sim-models inbox` selects them.
#![cfg(feature = "module-d4")]
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::panic,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    reason = "test code: a failure should stop the test"
)]

mod inbox {
    use std::collections::BTreeSet;
    use std::fmt::Write as _;
    use std::time::Instant;

    use sim_core::model::{self, Finished, Request};
    use sim_core::trace::{Amount, FaultEcho, Fields, InvariantStatus, Payload, Quantity, Value};
    use sim_core::{Currency, Error, Money, Slug, Text};
    use sim_models::inbox::{
        ACKED_IN_LEDGER, AMOUNT, CREDITED_ONCE, DELIVER_AT, DESIGN, FIRST_READ, Inbox, KEEP_FOR,
        LATENCY, MARKERS, MAX_DELIVERIES, ONE_MESSAGE, OPENING, READ_AT, REDELIVER_AFTER,
        REPLAY_AT, State, WORK,
    };

    /// The seed of each run of the lesson.
    const SEED: u64 = 42;
    const DESIGNS: [&str; 3] = ["no-inbox", "inbox", "inbox-two-tx"];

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

    fn cash(minor: i128, currency: &str) -> Value {
        Value::Money(Money::from_minor(minor, Currency::from_code(currency).unwrap()).to_wire())
    }

    fn eur(minor: i128) -> Value {
        cash(minor, "EUR")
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
            params: (!params.is_empty()).then_some(fields),
        }
    }

    /// The fault `ack-lost`: the first ACK does not come to the broker.
    fn ack_lost() -> FaultEcho {
        fault(
            "ack-lost",
            "drop",
            "wallet-to-broker",
            &[("nth", qty(1, "messages"))],
        )
    }

    /// The fault `stop`: the service stops at a commit, and starts again after 100 ms.
    fn stop(kind: &str, nth: i128) -> FaultEcho {
        fault(
            "stop",
            kind,
            "wallet",
            &[("nth", qty(nth, "commits")), ("restart-after", ms(100))],
        )
    }

    fn try_run(
        design: &str,
        more: &[(&str, Value)],
        faults: &[FaultEcho],
    ) -> Result<Finished<State>, Error> {
        let mut r = Request::new(slug("test"), SEED);
        r.params.insert(slug(DESIGN), word(design)).unwrap();
        for (k, v) in more {
            r.params.insert(slug(k), v.clone()).unwrap();
        }
        for f in faults {
            r.faults.push(f.clone()).unwrap();
        }
        model::run(&Inbox, &r)
    }

    fn run(design: &str, more: &[(&str, Value)], faults: &[FaultEcho]) -> Finished<State> {
        try_run(design, more, faults).unwrap()
    }

    // The six runs of the lesson.

    fn no_inbox_quiet() -> Finished<State> {
        run(
            "no-inbox",
            &[(FIRST_READ, word("yes")), (READ_AT, ms(240))],
            &[],
        )
    }

    fn no_inbox_ack_lost() -> Finished<State> {
        run("no-inbox", &[], &[ack_lost()])
    }

    fn inbox_ack_lost() -> Finished<State> {
        run("inbox", &[], &[ack_lost()])
    }

    fn inbox_split_stop() -> Finished<State> {
        run("inbox-two-tx", &[], &[stop("crash-after-commit", 1)])
    }

    fn inbox_one_tx_stop() -> Finished<State> {
        run("inbox", &[], &[stop("crash-before-commit", 1)])
    }

    fn inbox_late_replay() -> Finished<State> {
        run(
            "inbox",
            &[
                (KEEP_FOR, ms(300)),
                (REPLAY_AT, ms(700)),
                (READ_AT, ms(820)),
            ],
            &[],
        )
    }

    fn six() -> [Finished<State>; 6] {
        [
            no_inbox_quiet(),
            no_inbox_ack_lost(),
            inbox_ack_lost(),
            inbox_split_stop(),
            inbox_one_tx_stop(),
            inbox_late_replay(),
        ]
    }

    // ---- Views of a trace ----

    fn show(value: &Value) -> String {
        match value {
            Value::Money(m) => format!("{}.{:02}", m.minor / 100, m.minor % 100),
            Value::Quantity(q) => format!("{} {}", q.qty, q.unit.as_str()),
            Value::Text(t) => t.as_str().to_owned(),
            other => format!("{other:?}"),
        }
    }

    /// One short line for each event that is not an invariant: the tables of the contract.
    fn story(f: &Finished<State>) -> Vec<String> {
        let mut op = std::collections::BTreeMap::new();
        let mut out = Vec::new();
        for e in f.run.trace.events() {
            let what = match &e.payload {
                Payload::Invariant(_) => continue,
                Payload::Send(p) => {
                    op.insert(p.msg.clone(), p.op.as_str().to_owned());
                    let mut s = format!("send {}", p.op.as_str());
                    if let Some(a) = &p.amount {
                        write!(s, " {}", show(&Value::Money(*a))).unwrap();
                    }
                    if p.op.as_str() == "evt" {
                        write!(s, " attempt {}", p.attempt.unwrap()).unwrap();
                    }
                    s
                }
                Payload::Receive(p) => format!("receive {}", op[&p.msg]),
                Payload::Drop(p) => format!("drop {} {}", op[&p.msg], p.reason.as_str()),
                Payload::State(p) => format!(
                    "{} {} to {}{}",
                    e.actor.as_ref().unwrap().as_str(),
                    p.from.as_str(),
                    p.to.as_str(),
                    if p.caused_by_fault { " (fault)" } else { "" }
                ),
                Payload::RowInsert(p) => {
                    let mut s = format!("{} insert", p.table.as_str());
                    for (k, v) in p.row.iter() {
                        write!(s, ", {} {}", k.as_str(), show(v)).unwrap();
                    }
                    s
                }
                Payload::RowUpdate(p) => {
                    let mut s = p.table.as_str().to_owned();
                    for c in &p.changes {
                        write!(
                            s,
                            ", {} {} to {}",
                            c.field.as_str(),
                            show(&c.from),
                            show(&c.to)
                        )
                        .unwrap();
                    }
                    s
                }
                Payload::Marker => "marker".to_owned(),
                other => panic!("{other:?}"),
            };
            let mut line = format!("{} {what}", e.t.as_millis());
            if let Some(g) = &e.annotations.concurrent {
                write!(line, " ({})", g.as_str()).unwrap();
            }
            if let Some(m) = &e.annotations.marker {
                write!(line, " [{}]", m.as_str()).unwrap();
            }
            out.push(line);
        }
        out
    }

    fn broken(f: &Finished<State>) -> BTreeSet<&str> {
        breaks(f).into_iter().map(|b| b.1).collect()
    }

    /// `(time, invariant, measured, expected)` of each violated invariant event.
    fn breaks(f: &Finished<State>) -> Vec<(u64, &str, i128, i128)> {
        let n = |a: &Amount| match a {
            Amount::Money(m) => m.minor,
            Amount::Quantity(q) => q.qty,
        };
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Invariant(p) if p.status == InvariantStatus::Violated => Some((
                    e.t.as_millis(),
                    p.id.as_str(),
                    n(&p.measured),
                    n(&p.expected),
                )),
                _ => None,
            })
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

    /// The amount on the event with this marker.
    fn amount_at(f: &Finished<State>, marker: &str) -> i128 {
        f.run
            .trace
            .events()
            .iter()
            .find_map(|e| match (&e.annotations.marker, &e.payload) {
                (Some(m), Payload::Send(p)) if m.as_str() == marker => p.amount.map(|a| a.minor),
                _ => None,
            })
            .unwrap()
    }

    /// `(balance in minor units, credits, messages, deliveries)` at the end.
    fn end(f: &Finished<State>) -> (i128, u32, u32, u16) {
        (
            f.state.balance().unwrap().minor(),
            f.state.credits(),
            f.state.messages(),
            f.state.deliveries(),
        )
    }

    // ---- The six runs: each event, in order --------------------------------------------------

    const OPEN: [&str; 2] = [
        "0 events insert, amount 100.00, status waiting",
        "0 accounts insert, balance 20.00, credits 0 credits",
    ];
    const FIRST: [&str; 3] = [
        "100 send evt 100.00 attempt 1 [delivered]",
        "100 events, status waiting to sent",
        "120 receive evt",
    ];

    fn check(f: &Finished<State>, parts: &[&[&str]]) {
        assert_eq!(story(f), parts.concat());
    }

    #[test]
    fn no_inbox_quiet_credits_the_deposit() {
        let f = no_inbox_quiet();
        check(
            &f,
            &[
                &OPEN,
                &[
                    "0 send read [first-read]",
                    "20 receive read",
                    "20 send balance 20.00 [balance-opened]",
                    "40 receive balance",
                ],
                &FIRST,
                &[
                    "140 accounts, balance 20.00 to 120.00, credits 0 credits to 1 credits [credited]",
                    "140 send msg [message-sent]",
                    "140 send ack",
                    "140 marker [acked]",
                    "160 receive msg",
                    "160 messages insert, sent 1 messages",
                    "160 receive ack",
                    "160 events, status sent to done",
                    "240 send read [balance-asked]",
                    "260 receive read",
                    "260 send balance 120.00 [balance-read]",
                    "280 receive balance",
                ],
            ],
        );
        assert_eq!(breaks(&f), []);
    }

    /// MF-03 and MF-05, fault `ack-lost`, seed 42.
    #[test]
    fn no_inbox_ack_lost_credits_two_times() {
        let f = no_inbox_ack_lost();
        check(
            &f,
            &[
                &OPEN,
                &FIRST,
                &[
                    "140 accounts, balance 20.00 to 120.00, credits 0 credits to 1 credits [credited]",
                    "140 send msg [message-sent]",
                    "140 send ack",
                    "140 drop ack fault",
                    "140 marker [ack-lost]",
                    "160 receive msg",
                    "160 messages insert, sent 1 messages",
                    "400 send evt 100.00 attempt 2 [redelivered]",
                    "420 receive evt",
                    "440 accounts, balance 120.00 to 220.00, credits 1 credits to 2 credits [credited-again]",
                    "440 send msg [message-again]",
                    "440 send ack",
                    "440 marker [acked]",
                    "460 receive msg",
                    "460 messages, sent 1 messages to 2 messages",
                    "460 receive ack",
                    "460 events, status sent to done",
                    "520 send read [balance-asked]",
                    "540 receive read",
                    "540 send balance 220.00 [balance-read]",
                    "560 receive balance",
                ],
            ],
        );
        assert_eq!(
            breaks(&f),
            [
                (440, CREDITED_ONCE, 20_000, 10_000),
                (460, ONE_MESSAGE, 2, 1),
            ]
        );
    }

    /// The fix, with the same fault and the same seed.
    #[test]
    fn inbox_ack_lost_finds_the_duplicate() {
        let f = inbox_ack_lost();
        check(
            &f,
            &[
                &OPEN,
                &FIRST,
                &[
                    "140 inbox insert, status done (tx-evt-41) [inbox-written]",
                    "140 accounts, balance 20.00 to 120.00, credits 0 credits to 1 credits (tx-evt-41) [credited]",
                    "140 send msg [message-sent]",
                    "140 send ack",
                    "140 drop ack fault",
                    "140 marker [ack-lost]",
                    "160 receive msg",
                    "160 messages insert, sent 1 messages",
                    "400 send evt 100.00 attempt 2 [redelivered]",
                    "420 receive evt",
                    "440 wallet up to duplicate [duplicate-found]",
                    "440 send ack",
                    "440 marker [acked]",
                    "460 receive ack",
                    "460 events, status sent to done",
                    "520 send read [balance-asked]",
                    "540 receive read",
                    "540 send balance 120.00 [balance-read]",
                    "560 receive balance",
                ],
            ],
        );
        assert_eq!(breaks(&f), []);
    }

    /// The deposit is lost: the inbox row is there, and the credit is not.
    #[test]
    fn inbox_split_stop_loses_the_deposit() {
        let f = inbox_split_stop();
        check(
            &f,
            &[
                &OPEN,
                &FIRST,
                &[
                    "140 inbox insert, status done [inbox-written]",
                    "140 wallet up to crashed (fault)",
                    "140 marker [service-stopped]",
                    "240 wallet crashed to up (fault)",
                    "400 send evt 100.00 attempt 2 [redelivered]",
                    "420 receive evt",
                    "440 wallet up to duplicate [duplicate-found]",
                    "440 send ack",
                    "440 marker [acked]",
                    "460 receive ack",
                    "460 events, status sent to done",
                    "520 send read [balance-asked]",
                    "540 receive read",
                    "540 send balance 20.00 [balance-read]",
                    "560 receive balance",
                ],
            ],
        );
        assert_eq!(breaks(&f), [(460, ACKED_IN_LEDGER, 0, 10_000)]);
    }

    #[test]
    fn inbox_one_tx_stop_credits_at_the_second_delivery() {
        let f = inbox_one_tx_stop();
        check(
            &f,
            &[
                &OPEN,
                &FIRST,
                &[
                    "140 wallet up to crashed (fault)",
                    "140 marker [service-stopped]",
                    "240 wallet crashed to up (fault)",
                    "400 send evt 100.00 attempt 2 [redelivered]",
                    "420 receive evt",
                    "440 inbox insert, status done (tx-evt-41) [inbox-written]",
                    "440 accounts, balance 20.00 to 120.00, credits 0 credits to 1 credits (tx-evt-41) [credited]",
                    "440 send msg [message-sent]",
                    "440 send ack",
                    "440 marker [acked]",
                    "460 receive msg",
                    "460 messages insert, sent 1 messages",
                    "460 receive ack",
                    "460 events, status sent to done",
                    "520 send read [balance-asked]",
                    "540 receive read",
                    "540 send balance 120.00 [balance-read]",
                    "560 receive balance",
                ],
            ],
        );
        assert_eq!(breaks(&f), []);
    }

    /// BK-34: the replay comes after the removal of the row.
    #[test]
    fn inbox_late_replay_credits_again() {
        let f = inbox_late_replay();
        check(
            &f,
            &[
                &OPEN,
                &FIRST,
                &[
                    "140 inbox insert, status done (tx-evt-41) [inbox-written]",
                    "140 accounts, balance 20.00 to 120.00, credits 0 credits to 1 credits (tx-evt-41) [credited]",
                    "140 send msg [message-sent]",
                    "140 send ack",
                    "140 marker [acked]",
                    "160 receive msg",
                    "160 messages insert, sent 1 messages",
                    "160 receive ack",
                    "160 events, status sent to done",
                    "440 inbox, status done to removed [row-removed]",
                    "700 send evt 100.00 attempt 2 [replayed]",
                    "700 events, status done to sent",
                    "720 receive evt",
                    "740 inbox, status removed to done (tx-evt-41-2)",
                    "740 accounts, balance 120.00 to 220.00, credits 1 credits to 2 credits (tx-evt-41-2) [credited-again]",
                    "740 send msg [message-again]",
                    "740 send ack",
                    "760 receive msg",
                    "760 messages, sent 1 messages to 2 messages",
                    "760 receive ack",
                    "760 events, status sent to done",
                    "820 send read [balance-asked]",
                    "840 receive read",
                    "840 send balance 220.00 [balance-read]",
                    "860 receive balance",
                ],
            ],
        );
        assert_eq!(
            breaks(&f),
            [
                (740, CREDITED_ONCE, 20_000, 10_000),
                (760, ONE_MESSAGE, 2, 1),
            ]
        );
    }

    /// The amounts of the phone.
    #[test]
    fn the_last_balance_is_that_of_the_contract() {
        let got = six().map(|f| amount_at(&f, "balance-read"));
        assert_eq!(got, [12_000, 22_000, 12_000, 2_000, 12_000, 22_000]);
        assert_eq!(amount_at(&no_inbox_quiet(), "balance-opened"), 2_000);
    }

    /// The keys, the references and the replies.
    #[test]
    fn each_message_names_the_event_and_each_answer_its_question() {
        for f in six() {
            let mut last_read = None;
            for e in f.run.trace.events() {
                let Payload::Send(p) = &e.payload else {
                    continue;
                };
                let key = p.key.as_ref().map(Text::as_str);
                let reference = p.reference.as_ref().map(Text::as_str);
                assert_eq!(p.duplicate_of, None);
                match p.op.as_str() {
                    "read" => {
                        assert_eq!((key, reference), (None, None));
                        last_read = Some(p.msg.clone());
                    }
                    "balance" => {
                        assert_eq!(key, None);
                        assert_eq!(p.reply_to, last_read);
                        assert!(p.reply_to.is_some());
                    }
                    "evt" => assert_eq!((key, reference), (Some("evt-41"), Some("dep-41"))),
                    "ack" | "msg" => assert_eq!((key, reference), (Some("evt-41"), None)),
                    other => panic!("{other}"),
                }
            }
            for e in f.run.trace.events() {
                match &e.payload {
                    Payload::State(p) if p.to.as_str() == "duplicate" => {
                        assert_eq!(p.key.as_ref().map(Text::as_str), Some("evt-41"));
                    }
                    _ => {}
                }
            }
        }
    }

    /// The table of the scene is the journal, and each entry has two legs.
    #[test]
    fn the_rows_and_the_journal_agree_in_each_run() {
        for f in six() {
            let rows = story(&f);
            let last = rows.iter().rfind(|l| l.contains(" accounts")).unwrap();
            let balance = f.state.balance().unwrap().minor();
            assert!(last.contains(&format!("{}.00, credits", balance / 100)));
            assert_eq!(
                balance,
                2_000 + 10_000 * i128::from(f.state.credits()),
                "{last}"
            );
            assert_eq!(f.state.posted("settlement-bank").unwrap().minor(), -balance);
        }
    }

    /// The lesson ends a step between the credit and its message, and the page shows the result.
    #[test]
    fn the_result_of_a_credit_is_before_its_message() {
        for (f, marker) in [
            (no_inbox_quiet(), "message-sent"),
            (no_inbox_ack_lost(), "message-again"),
            (inbox_ack_lost(), "message-sent"),
            (inbox_one_tx_stop(), "message-sent"),
            (inbox_late_replay(), "message-again"),
        ] {
            let events = f.run.trace.events();
            let send = events
                .iter()
                .position(|e| {
                    e.annotations
                        .marker
                        .as_ref()
                        .is_some_and(|m| m.as_str() == marker)
                })
                .unwrap();
            assert!(
                matches!(&events[send - 1].payload, Payload::Invariant(i) if i.id.as_str() == "credited-once"),
                "{marker}"
            );
        }
    }

    #[test]
    fn the_scene_budget_holds() {
        for f in six() {
            let trace = &f.run.trace;
            let sends = trace
                .events()
                .iter()
                .filter(|e| matches!(e.payload, Payload::Send(_)))
                .count();
            assert!(sends <= 12);
            assert!(trace.events().last().unwrap().t.as_millis() <= 860);
            assert_eq!(trace.edges().len(), 5);
        }
    }

    #[test]
    fn only_a_design_with_an_inbox_has_the_actor() {
        for design in DESIGNS {
            let f = run(design, &[], &[]);
            let ids: Vec<&str> = f.run.trace.actors().iter().map(|a| a.id.as_str()).collect();
            let has = design != "no-inbox";
            assert_eq!(ids.contains(&"inbox"), has, "{design}");
            assert_eq!(ids.len(), if has { 6 } else { 5 });
            assert_eq!(broken(&f), BTreeSet::new());
            assert_eq!(end(&f), (12_000, 1, 1, 1));
        }
    }

    // ---- The faults --------------------------------------------------------------------------

    /// Each crash at each commit, in each design: `(balance, credits, messages, deliveries)` and
    /// the invariants that break.
    #[test]
    fn a_stop_at_each_commit() {
        let once = (12_000, 1, 1, 2);
        // The commit is there, and the message is not: the gap that lesson D1 closes.
        let silent = (12_000, 1, 0, 2);
        let twice = (22_000, 2, 1, 2);
        let lost = (2_000, 0, 0, 2);
        let no: &[&str] = &[];
        for (design, kind, nth, want, breaks) in [
            ("no-inbox", "crash-before-commit", 1, once, no),
            ("no-inbox", "crash-after-commit", 1, twice, &[CREDITED_ONCE]),
            ("inbox", "crash-before-commit", 1, once, no),
            ("inbox", "crash-after-commit", 1, silent, no),
            ("inbox-two-tx", "crash-before-commit", 1, once, no),
            (
                "inbox-two-tx",
                "crash-after-commit",
                1,
                lost,
                &[ACKED_IN_LEDGER],
            ),
            (
                "inbox-two-tx",
                "crash-before-commit",
                2,
                lost,
                &[ACKED_IN_LEDGER],
            ),
            ("inbox-two-tx", "crash-after-commit", 2, silent, no),
        ] {
            let f = run(design, &[], &[stop(kind, nth)]);
            let what = format!("{design} {kind} {nth}");
            assert_eq!(f.run.faults.outcomes[0].effects, 1, "{what}");
            assert_eq!(end(&f), want, "{what}");
            assert_eq!(broken(&f), breaks.iter().copied().collect(), "{what}");
        }
    }

    /// The first message goes out after the second credit: it is not a second message.
    #[test]
    fn a_first_message_after_a_stop_is_the_first() {
        let f = run("no-inbox", &[], &[stop("crash-after-commit", 1)]);
        assert!(markers(&f).contains(&"credited-again"));
        assert!(markers(&f).contains(&"message-sent"));
        assert!(!markers(&f).contains(&"message-again"));
    }

    /// A lost message on each edge of the broker and of Notifications.
    #[test]
    fn a_lost_message_on_each_edge() {
        for (design, edge, want) in [
            ("no-inbox", "broker-to-wallet", (12_000, 1, 1, 2)),
            ("no-inbox", "wallet-to-broker", (22_000, 2, 2, 2)),
            ("no-inbox", "wallet-to-notifications", (12_000, 1, 0, 1)),
            ("inbox", "broker-to-wallet", (12_000, 1, 1, 2)),
            ("inbox", "wallet-to-broker", (12_000, 1, 1, 2)),
            ("inbox", "wallet-to-notifications", (12_000, 1, 0, 1)),
            ("inbox", "app-to-wallet", (12_000, 1, 1, 1)),
            ("inbox", "wallet-to-app", (12_000, 1, 1, 1)),
        ] {
            let f = run(design, &[], &[fault("lost", "drop", edge, &[])]);
            assert_eq!(f.run.faults.outcomes[0].effects, 1, "{edge}");
            assert_eq!(end(&f), want, "{design} {edge}");
        }
    }

    #[test]
    fn a_service_that_stays_down_ends_the_run() {
        let dead = fault("dead", "crash-before-commit", "wallet", &[]);
        for design in DESIGNS {
            let f = run(design, &[], std::slice::from_ref(&dead));
            assert_eq!(end(&f), (2_000, 0, 0, MAX_DELIVERIES));
            assert!(!f.state.acked());
            assert_eq!(broken(&f), BTreeSet::new());
            assert!(!markers(&f).contains(&"balance-read"));
        }
    }

    /// With no answer at all, the broker stops: 10 deliveries, one each 300 ms.
    #[test]
    fn the_broker_stops_after_its_last_delivery() {
        let none = fault(
            "no-acks",
            "drop",
            "wallet-to-broker",
            &[("count", qty(1_000, "messages"))],
        );
        let naive = run("no-inbox", &[], std::slice::from_ref(&none));
        assert_eq!(end(&naive), (102_000, 10, 10, 10));
        let fixed = run("inbox", &[], &[none]);
        assert_eq!(end(&fixed), (12_000, 1, 1, 10));
        assert_eq!(broken(&fixed), BTreeSet::new());
        let times: Vec<u64> = fixed
            .run
            .trace
            .events()
            .iter()
            .filter(|e| matches!(&e.payload, Payload::Send(p) if p.op.as_str() == "evt"))
            .map(|e| e.t.as_millis())
            .collect();
        assert_eq!(times, (0..10).map(|n| 100 + 300 * n).collect::<Vec<_>>());
    }

    #[test]
    fn other_fault_kinds_are_refused() {
        for (kind, target, params) in [
            ("duplicate", "broker-to-wallet", vec![("after", ms(10))]),
            ("delay", "broker-to-wallet", vec![("by", ms(10))]),
            (
                "partition",
                "broker-to-wallet",
                vec![("at", ms(0)), ("for", ms(10))],
            ),
            (
                "dependency-down",
                "ledger",
                vec![("at", ms(0)), ("for", ms(10))],
            ),
        ] {
            let got = try_run("inbox", &[], &[fault("f", kind, target, &params)]);
            assert!(matches!(got, Err(Error::Fault(_))), "{kind}");
        }
        // A `no-inbox` run has no inbox to name.
        let got = try_run(
            "no-inbox",
            &[],
            &[fault("f", "crash-before-commit", "inbox", &[])],
        );
        assert!(matches!(got, Err(Error::Fault(_))));
    }

    /// The engine accepts each actor of the run as a crash target. The report says that the fault
    /// took no effect, and `sdc build` refuses such a lesson.
    #[test]
    fn a_crash_of_another_actor_takes_no_effect() {
        for target in ["app", "broker", "inbox", "ledger", "notifications"] {
            for kind in ["crash-before-commit", "crash-after-commit"] {
                let f = run("inbox", &[], &[fault("f", kind, target, &[])]);
                assert_eq!(f.run.faults.unmatched().count(), 1, "{kind} {target}");
                assert_eq!(end(&f), (12_000, 1, 1, 1));
            }
        }
    }

    // ---- The replay and the removal ----------------------------------------------------------

    #[test]
    fn a_replay_is_safe_while_the_row_stays() {
        // The row is written at 140 ms. The replay commits 40 ms after it starts.
        for (keep, replay, credits) in [
            (0, 700, 1),
            (600, 699, 1),
            (600, 700, 2),
            (601, 700, 1),
            (300, 700, 2),
        ] {
            let f = run(
                "inbox",
                &[(KEEP_FOR, ms(keep)), (REPLAY_AT, ms(replay))],
                &[],
            );
            assert_eq!(f.state.credits(), credits, "{keep} {replay}");
            assert_eq!(f.state.messages(), credits);
            assert_eq!(f.state.deliveries(), 2);
        }
        let naive = run("no-inbox", &[(REPLAY_AT, ms(700))], &[]);
        assert_eq!(end(&naive), (22_000, 2, 2, 2));
    }

    #[test]
    fn a_replay_before_the_first_delivery_does_nothing() {
        for (at, deliveries) in [(1, 1), (99, 1), (100, 2), (101, 2)] {
            let f = run("inbox", &[(REPLAY_AT, ms(at))], &[]);
            assert_eq!(f.state.deliveries(), deliveries, "{at}");
            assert_eq!(f.state.credits(), 1);
        }
    }

    /// A replay takes the place of the timer of the delivery before it.
    #[test]
    fn a_replay_with_no_ack_is_delivered_again() {
        let lost = fault(
            "lost",
            "drop",
            "wallet-to-broker",
            &[("count", qty(2, "messages"))],
        );
        let f = run("inbox", &[(REPLAY_AT, ms(200))], &[lost]);
        let sent: Vec<String> = story(&f)
            .into_iter()
            .filter(|l| l.contains("send evt"))
            .collect();
        assert_eq!(
            sent,
            [
                "100 send evt 100.00 attempt 1 [delivered]",
                "200 send evt 100.00 attempt 2 [replayed]",
                "500 send evt 100.00 attempt 3 [redelivered]",
            ]
        );
    }

    /// The service leaves `duplicate` when it commits again, so a crash after that starts at `up`.
    #[test]
    fn a_commit_after_a_duplicate_starts_from_up() {
        // Duplicate at 440 ms, removal at 640 ms, replay at 700 ms.
        let f = run(
            "inbox",
            &[(KEEP_FOR, ms(500)), (REPLAY_AT, ms(700))],
            &[ack_lost(), stop("crash-before-commit", 2)],
        );
        let states: Vec<String> = story(&f)
            .into_iter()
            .filter(|l| l.contains(" wallet "))
            .collect();
        assert_eq!(
            states[..4],
            [
                "440 wallet up to duplicate [duplicate-found]",
                "740 wallet duplicate to up",
                "740 wallet up to crashed (fault)",
                "840 wallet crashed to up (fault)",
            ]
        );
    }

    /// The state word does not change again at a third delivery.
    #[test]
    fn a_second_duplicate_has_no_second_state_event() {
        let lost = fault(
            "lost",
            "drop",
            "wallet-to-broker",
            &[("count", qty(2, "messages"))],
        );
        let f = run("inbox", &[], &[lost]);
        assert_eq!(f.state.deliveries(), 3);
        let n = story(&f).iter().filter(|l| l.contains("duplicate")).count();
        assert_eq!(n, 1);
    }

    // ---- The parameters ----------------------------------------------------------------------

    #[test]
    fn every_marker_is_reachable() {
        let runs = six();
        let seen: BTreeSet<&str> = runs.iter().flat_map(markers).collect();
        let declared: BTreeSet<&str> = MARKERS.iter().copied().collect();
        assert_eq!(seen, declared);
        assert_eq!(declared.len(), MARKERS.len());
    }

    #[test]
    fn the_extremes_run() {
        for design in DESIGNS {
            for (name, low) in [
                (LATENCY, 1),
                (WORK, 1),
                (DELIVER_AT, 1),
                (REDELIVER_AFTER, 1),
                (KEEP_FOR, 0),
                (REPLAY_AT, 0),
                (READ_AT, 1),
            ] {
                for value in [low, 60_000] {
                    let f = run(design, &[(name, ms(value))], &[]);
                    let what = format!("{design} {name} {value}");
                    assert!(f.state.acked(), "{what}");
                    assert!(f.state.credits() >= 1, "{what}");
                    assert!(f.state.deliveries() <= MAX_DELIVERIES, "{what}");
                    if design != "no-inbox" {
                        assert_eq!(broken(&f), BTreeSet::new(), "{what}");
                    }
                }
            }
        }
        let most = 1_000_000_000_000;
        let f = run(
            "no-inbox",
            &[(AMOUNT, cash(most, "KWD")), (OPENING, cash(most, "KWD"))],
            &[ack_lost()],
        );
        assert_eq!(f.state.balance().unwrap().minor(), 3 * most);
        let least = run("inbox", &[(AMOUNT, eur(1)), (OPENING, eur(0))], &[]);
        assert_eq!(least.state.balance().unwrap().minor(), 1);
    }

    #[test]
    fn values_outside_the_limits_are_refused() {
        for (name, value) in [
            (AMOUNT, eur(0)),
            (AMOUNT, eur(1_000_000_000_001)),
            (AMOUNT, cash(100, "USD")),
            (OPENING, eur(-1)),
            (OPENING, eur(1_000_000_000_001)),
            (LATENCY, ms(0)),
            (LATENCY, ms(60_001)),
            (WORK, ms(0)),
            (WORK, ms(60_001)),
            (DELIVER_AT, ms(0)),
            (DELIVER_AT, ms(60_001)),
            (REDELIVER_AFTER, ms(0)),
            (REDELIVER_AFTER, ms(60_001)),
            (KEEP_FOR, ms(-1)),
            (KEEP_FOR, ms(60_001)),
            (REPLAY_AT, ms(-1)),
            (REPLAY_AT, ms(60_001)),
            (READ_AT, ms(0)),
            (READ_AT, ms(60_001)),
            (FIRST_READ, word("maybe")),
        ] {
            let got = try_run("inbox", &[(name, value.clone())], &[]);
            assert!(matches!(got, Err(Error::Param(_))), "{name} {value:?}");
        }
        assert!(matches!(try_run("outbox", &[], &[]), Err(Error::Param(_))));
    }

    #[test]
    fn the_two_amounts_have_one_currency() {
        let got = try_run("inbox", &[(AMOUNT, cash(100, "PHP"))], &[]);
        assert!(matches!(got, Err(Error::CurrencyMismatch)));
        // A zero balance can be in any currency.
        let f = run(
            "inbox",
            &[(AMOUNT, cash(100, "PHP")), (OPENING, eur(0))],
            &[],
        );
        assert_eq!(f.state.balance().unwrap().currency().code().as_str(), "PHP");
    }

    /// 50 ms is the budget for one scenario, in the browser. This is a debug build.
    #[test]
    fn a_scenario_is_small_and_fast() {
        for go in [
            no_inbox_quiet,
            no_inbox_ack_lost,
            inbox_ack_lost,
            inbox_split_stop,
            inbox_one_tx_stop,
            inbox_late_replay,
        ] {
            let start = Instant::now();
            let f = go();
            assert!(start.elapsed().as_millis() < 50);
            assert!(f.run.trace.events().len() <= 60);
        }
    }

    #[test]
    fn the_registry_finds_the_model() {
        let m = sim_models::find("inbox").unwrap();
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
    fn snapshot_no_inbox_quiet() {
        insta::assert_snapshot!(render(&no_inbox_quiet()));
    }

    #[test]
    fn snapshot_no_inbox_ack_lost() {
        insta::assert_snapshot!(render(&no_inbox_ack_lost()));
    }

    #[test]
    fn snapshot_inbox_ack_lost() {
        insta::assert_snapshot!(render(&inbox_ack_lost()));
    }

    #[test]
    fn snapshot_inbox_split_stop() {
        insta::assert_snapshot!(render(&inbox_split_stop()));
    }

    #[test]
    fn snapshot_inbox_one_tx_stop() {
        insta::assert_snapshot!(render(&inbox_one_tx_stop()));
    }

    #[test]
    fn snapshot_inbox_late_replay() {
        insta::assert_snapshot!(render(&inbox_late_replay()));
    }
}
