//! The stand-in model (P1-101 slice E5). Core banking is down: a service that refuses each
//! payment loses the sales, and a service that approves each payment has no limit on its loss.
//! A stand-in service with limits is between them. Snapshots (`insta`) pin the six runs of the
//! lesson.
//!
//! Every test sits in module `stand_in`, so `cargo test -p sim-models stand_in` selects them.
#![cfg(feature = "module-e")]
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::panic,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    reason = "test code: a failure should stop the test"
)]

mod stand_in {
    use std::collections::{BTreeMap, BTreeSet};
    use std::fmt::Write as _;
    use std::time::Instant;

    use sim_core::model::{self, Finished, Request};
    use sim_core::trace::{
        Amount, FaultEcho, Fields, InvariantStatus, Payload, Quantity, Side, Value,
    };
    use sim_core::{Currency, Error, Money, Slug, Text};
    use sim_models::stand_in::{
        ACCOUNT_LIMIT, APPROVALS_POSTED_ONCE, CALL_TIMEOUT, DESIGN, EXPOSURE_WITHIN_LIMIT,
        FIRST_AT, GAP, LATENCY, LIVE, LIVE_AT, MARKERS, MAX_TRIES, OPEN_FOR, OPENING, OTHERS_USED,
        PAYMENTS, Payment, REFUSED_MOVES_NOTHING, REPLAY_AFTER, StandIn, State, TOTAL_LIMIT,
    };

    /// The seed of each run of the lesson.
    const SEED: u64 = 42;
    const NO_STAND_IN: &str = "no-stand-in";
    const LIVE_FIRST: &str = "stand-in-live-first";
    const REPLAY_FIRST: &str = "stand-in-replay-first";
    const DESIGNS: [&str; 3] = [NO_STAND_IN, LIVE_FIRST, REPLAY_FIRST];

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

    /// The fault `core-down`: the outage of the lesson.
    fn core_down() -> FaultEcho {
        fault(
            "core-down",
            "dependency-down",
            "core-banking",
            &[("at", ms(50)), ("for", ms(1_500))],
        )
    }

    /// The fault `fail-open`: the payments service approves what core cannot decide.
    fn fail_open() -> FaultEcho {
        fault("fail-open", "policy-bypass", "payments", &[])
    }

    /// The fault `no-limit-check`: the stand-in service does not look at its limits.
    fn no_limit_check() -> FaultEcho {
        fault("no-limit-check", "policy-bypass", "stand-in", &[])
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
        model::run(&StandIn, &r)
    }

    fn run(design: &str, more: &[(&str, Value)], faults: &[FaultEcho]) -> Finished<State> {
        try_run(design, more, faults).unwrap()
    }

    /// The payment of 200.00 EUR that comes 40 ms after core is back.
    fn live() -> (&'static str, Value) {
        (LIVE, eur(20_000))
    }

    // The six runs of the lesson.

    fn quiet() -> Finished<State> {
        run(REPLAY_FIRST, &[], &[])
    }

    fn refuse_all_core_down() -> Finished<State> {
        run(NO_STAND_IN, &[], &[core_down()])
    }

    fn approve_all_core_down() -> Finished<State> {
        run(NO_STAND_IN, &[], &[core_down(), fail_open()])
    }

    fn stand_in_core_down() -> Finished<State> {
        run(REPLAY_FIRST, &[], &[core_down()])
    }

    fn stand_in_live_first() -> Finished<State> {
        run(LIVE_FIRST, &[live()], &[core_down()])
    }

    fn stand_in_replay_first() -> Finished<State> {
        run(REPLAY_FIRST, &[live()], &[core_down()])
    }

    const RUNS: [fn() -> Finished<State>; 6] = [
        quiet,
        refuse_all_core_down,
        approve_all_core_down,
        stand_in_core_down,
        stand_in_live_first,
        stand_in_replay_first,
    ];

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

    /// Each measured amount and discrepancy of an invariant, in minor units or as a count.
    fn checks(f: &Finished<State>, id: &str) -> Vec<(i128, i128)> {
        let number = |a: &Amount| match a {
            Amount::Money(m) => m.minor,
            Amount::Quantity(q) => q.qty,
        };
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Invariant(p) if p.id.as_str() == id => {
                    Some((number(&p.measured), number(&p.discrepancy)))
                }
                _ => None,
            })
            .collect()
    }

    /// The largest measured amount of an invariant, with its discrepancy.
    fn worst(f: &Finished<State>, id: &str) -> (i128, i128) {
        checks(f, id).into_iter().max().unwrap()
    }

    fn markers(f: &Finished<State>) -> Vec<&str> {
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| e.annotations.marker.as_ref().map(Slug::as_str))
            .collect()
    }

    /// The time of the event with a marker.
    fn at(f: &Finished<State>, marker: &str) -> u64 {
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

    fn balance(f: &Finished<State>) -> i128 {
        f.state.balance().unwrap().minor()
    }

    /// The answers that the terminal has, in the order of the references: `+` or `-`.
    fn answers(f: &Finished<State>) -> String {
        f.state
            .payments()
            .iter()
            .filter_map(Payment::answer)
            .map(|approved| if approved { '+' } else { '-' })
            .collect()
    }

    /// `(time, balance)` or `(time, used amount)`: each value of the row `key`, from the trace and
    /// not from the state of the model. The last value at each time. A row of the limits has its
    /// limit first, and then its used amount.
    fn amounts(f: &Finished<State>, key: &str) -> Vec<(u64, i128)> {
        let mut out: BTreeMap<u64, i128> = BTreeMap::new();
        for e in f.run.trace.events() {
            let cells: Vec<&Value> = match &e.payload {
                Payload::RowInsert(p) if p.key.as_str() == key => {
                    p.row.iter().map(|(_, v)| v).collect()
                }
                Payload::RowUpdate(p) if p.key.as_str() == key => {
                    p.changes.iter().map(|c| &c.to).collect()
                }
                _ => continue,
            };
            for value in cells {
                if let Value::Money(m) = value {
                    out.insert(e.t.as_millis(), m.minor);
                }
            }
        }
        out.into_iter().collect()
    }

    /// The last status of each row of the log.
    fn log(f: &Finished<State>) -> BTreeMap<String, String> {
        let mut out = BTreeMap::new();
        for e in f.run.trace.events() {
            let (table, key, value) = match &e.payload {
                Payload::RowInsert(p) => (&p.table, &p.key, p.row.get(&slug("status"))),
                Payload::RowUpdate(p) => (&p.table, &p.key, p.changes.first().map(|c| &c.to)),
                _ => continue,
            };
            if let (true, Some(Value::Text(t))) = (table.as_str() == "approvals", value) {
                out.insert(key.as_str().to_owned(), t.as_str().to_owned());
            }
        }
        out
    }

    fn sends(f: &Finished<State>, op: &str) -> usize {
        f.run
            .trace
            .events()
            .iter()
            .filter(|e| matches!(&e.payload, Payload::Send(s) if s.op.as_str() == op))
            .count()
    }

    // ---- The six runs: each balance after each change ----------------------------------------

    #[test]
    fn on_a_good_day_core_decides_each_payment() {
        let f = quiet();
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(answers(&f), "+-++");
        assert_eq!(
            amounts(&f, "balance"),
            [(0, 20_000), (140, 8_000), (640, 4_000), (890, 1_000)]
        );
        assert_eq!(amounts(&f, "account"), [(0, 0)]);
        assert_eq!(sends(&f, "decide") + sends(&f, "ping"), 0);
    }

    #[test]
    fn refuse_all_loses_the_sales_and_no_money() {
        let f = refuse_all_core_down();
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(answers(&f), "----");
        assert_eq!(amounts(&f, "balance"), [(0, 20_000)]);
        assert_eq!(f.state.refused().unwrap().minor(), 31_000);
        // The outcome of `pay-1` was unknown, so core must not post it later.
        assert_eq!(sends(&f, "reverse"), 1);
    }

    /// Faults `core-down` and `fail-open`, seed 42: nothing limits the loss.
    #[test]
    fn approve_all_breaks_the_limit() {
        let f = approve_all_core_down();
        assert_eq!(f.run.faults.outcomes[1].effects, 1);
        assert_eq!(broken(&f), BTreeSet::from([EXPOSURE_WITHIN_LIMIT]));
        assert_eq!(answers(&f), "++++");
        assert_eq!(
            amounts(&f, "balance"),
            [
                (0, 20_000),
                (1_780, 8_000),
                (1_820, -4_000),
                (1_860, -8_000),
                (1_900, -11_000)
            ]
        );
        // 310.00 EUR is approved, and the limit is 150.00 EUR.
        assert_eq!(worst(&f, EXPOSURE_WITHIN_LIMIT), (31_000, 16_000));
        assert_eq!(at(&f, "limit-broken"), 370);
    }

    /// The fix, with the same outage and the same seed.
    #[test]
    fn a_stand_in_service_stays_in_the_limit() {
        let f = stand_in_core_down();
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(answers(&f), "+--+");
        assert_eq!(
            amounts(&f, "balance"),
            [(0, 20_000), (2_000, 8_000), (2_040, 5_000)]
        );
        assert_eq!(
            amounts(&f, "account"),
            [(0, 0), (240, 12_000), (890, 15_000)]
        );
        assert_eq!(amounts(&f, "account"), amounts(&f, "total"));
        assert_eq!(worst(&f, EXPOSURE_WITHIN_LIMIT), (15_000, 0));
        assert_eq!(checks(&f, APPROVALS_POSTED_ONCE), [(0, 0), (1, 0), (2, 0)]);
        assert_eq!(
            log(&f),
            [("pay-1", "posted"), ("pay-4", "posted")]
                .map(|(k, v)| (k.to_owned(), v.to_owned()))
                .into()
        );
        // The first outcome was unknown, and the payment is approved: no reverse.
        assert_eq!(sends(&f, "reverse"), 0);
    }

    /// Fault `core-down`, seed 42: core approves on a balance that has no stand-in payment in it.
    #[test]
    fn a_live_payment_before_the_replay_spends_the_same_money() {
        let f = stand_in_live_first();
        // No invariant breaks: the loss is 150.00 EUR, and that is the limit.
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(answers(&f), "+--++");
        assert_eq!(
            amounts(&f, "balance"),
            [(0, 20_000), (1_840, 0), (2_000, -12_000), (2_040, -15_000)]
        );
        assert_eq!(at(&f, "stale-approval"), 1_840);
        assert_eq!(at(&f, "overdrawn"), 2_000);
    }

    /// The fix, with the same outage, the same live payment and the same seed.
    #[test]
    fn a_live_payment_after_the_replay_meets_the_real_balance() {
        let f = stand_in_replay_first();
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(answers(&f), "+--+-");
        assert_eq!(
            amounts(&f, "balance"),
            [(0, 20_000), (2_000, 8_000), (2_040, 5_000)]
        );
        let seen = markers(&f);
        assert!(seen.contains(&"payment-waits"));
        assert!(!seen.contains(&"stale-approval") && !seen.contains(&"overdrawn"));
        assert_eq!(at(&f, "circuit-closed"), 2_080);
        assert_eq!(at(&f, "live-1-answered"), 2_120);
    }

    /// The rows are the state of the model, each entry has two legs, and each run ends.
    #[test]
    fn the_rows_and_the_journal_agree_in_each_run() {
        for go in RUNS {
            let f = go();
            assert_eq!(amounts(&f, "balance").pop().unwrap().1, balance(&f));
            let sum = |side: Side| -> i128 {
                f.state
                    .journal()
                    .iter()
                    .filter(|l| l.side == side)
                    .map(|l| l.amount.minor())
                    .sum()
            };
            assert_eq!(sum(Side::Dr), sum(Side::Cr));
            assert_eq!(f.state.unposted().unwrap().minor(), 0);
            assert_eq!(markers(&f).last(), Some(&"done"));
        }
    }

    /// The two legs of each entry: debit, credit and minor units.
    fn entries(f: &Finished<State>) -> Vec<(&str, &str, i128)> {
        f.state
            .journal()
            .chunks(2)
            .map(|legs| {
                assert_eq!((legs[0].side, legs[1].side), (Side::Dr, Side::Cr));
                assert_eq!(legs[0].amount, legs[1].amount);
                let (from, to) = (legs[0].account.as_str(), legs[1].account.as_str());
                (from, to, legs[0].amount.minor())
            })
            .collect()
    }

    /// The bank owes the money of a payment to the card scheme, not to another account.
    #[test]
    fn a_payment_credits_the_card_scheme() {
        const SCHEME: &str = "card-scheme";
        let opening = ("settlement-bank", "customer", 20_000);
        for (f, payments) in [
            (quiet(), vec![12_000, 4_000, 3_000]),
            (approve_all_core_down(), vec![12_000, 12_000, 4_000, 3_000]),
            (stand_in_core_down(), vec![12_000, 3_000]),
            (stand_in_live_first(), vec![20_000, 12_000, 3_000]),
        ] {
            let posted = payments.into_iter().map(|n| ("customer", SCHEME, n));
            let expected: Vec<_> = std::iter::once(opening).chain(posted).collect();
            assert_eq!(entries(&f), expected);
        }
        // A posting that core takes back goes the other way.
        let f = run(NO_STAND_IN, &[], &[slow_core()]);
        assert_eq!(
            entries(&f),
            [
                opening,
                ("customer", SCHEME, 12_000),
                (SCHEME, "customer", 12_000)
            ]
        );
    }

    // ---- The limits ------------------------------------------------------------------------

    /// The breach of the limit: faults `core-down` and `no-limit-check`, seed 42.
    #[test]
    fn a_stand_in_service_with_no_limit_check_breaks_the_limit() {
        let f = run(REPLAY_FIRST, &[], &[core_down(), no_limit_check()]);
        assert_eq!(broken(&f), BTreeSet::from([EXPOSURE_WITHIN_LIMIT]));
        assert_eq!(worst(&f, EXPOSURE_WITHIN_LIMIT), (31_000, 16_000));
        assert_eq!(balance(&f), -11_000);
        // It still counts and logs, so each approval has a record.
        assert_eq!(log(&f).len(), 4);
        assert_eq!(
            amounts(&f, "account"),
            [
                (0, 0),
                (240, 12_000),
                (390, 24_000),
                (640, 28_000),
                (890, 31_000)
            ]
        );
    }

    /// Equal is enough: the account can use the last cent of the limit.
    #[test]
    fn the_account_limit_is_exact() {
        for (limit, expected) in [
            (11_999, "--++"),
            (12_000, "+---"),
            (14_999, "+---"),
            (15_000, "+--+"),
            (16_000, "+-+-"),
            (31_000, "++++"),
            (0, "----"),
        ] {
            let more = [(ACCOUNT_LIMIT, eur(limit))];
            let f = run(REPLAY_FIRST, &more, &[core_down()]);
            assert_eq!(answers(&f), expected, "{limit}");
            assert_eq!(broken(&f), BTreeSet::new());
        }
    }

    /// The other accounts can take the total limit first.
    #[test]
    fn the_total_limit_is_exact() {
        for (others, expected) in [
            (85_000, "+--+"),
            (85_001, "+---"),
            (88_001, "--++"),
            (100_000, "----"),
            (150_000, "----"),
        ] {
            let more = [(OTHERS_USED, eur(others))];
            let f = run(REPLAY_FIRST, &more, &[core_down()]);
            assert_eq!(answers(&f), expected, "{others}");
            assert_eq!(broken(&f), BTreeSet::new());
        }
        // The row `total` shows what all the accounts use, and the row `account` only this account.
        let more = [(OTHERS_USED, eur(85_000))];
        let f = run(REPLAY_FIRST, &more, &[core_down()]);
        let used = |key| amounts(&f, key).iter().map(|a| a.1).collect::<Vec<_>>();
        assert_eq!(used("total"), [85_000, 97_000, 100_000]);
        assert_eq!(used("account"), [0, 12_000, 15_000]);
        // The invariant uses the smaller limit too: 1,000.00 less 900.00 is 100.00 EUR.
        let more = [(OTHERS_USED, eur(90_000))];
        let f = run(REPLAY_FIRST, &more, &[core_down(), no_limit_check()]);
        assert_eq!(worst(&f, EXPOSURE_WITHIN_LIMIT), (31_000, 21_000));
    }

    /// The stand-in service does not know the balance. The approval binds the bank.
    #[test]
    fn the_replay_posts_an_approval_above_the_balance() {
        let f = run(REPLAY_FIRST, &[(OPENING, eur(0))], &[core_down()]);
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(balance(&f), -15_000);
        assert_eq!(log(&f)["pay-4"], "posted");
    }

    /// The store on screen has four rows. A fifth approval is counted and replayed too.
    #[test]
    fn a_fifth_approval_has_no_row_and_is_posted() {
        let more = [
            (LIVE, eur(1_000)),
            (LIVE_AT, ms(1_000)),
            (ACCOUNT_LIMIT, eur(32_000)),
        ];
        let f = run(REPLAY_FIRST, &more, &[core_down()]);
        assert_eq!(answers(&f), "+++++");
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(log(&f).len(), 4);
        assert_eq!(worst(&f, EXPOSURE_WITHIN_LIMIT), (32_000, 0));
        assert_eq!(balance(&f), -12_000);
        assert_eq!(checks(&f, APPROVALS_POSTED_ONCE).pop().unwrap(), (5, 0));
    }

    // ---- Unknown outcomes ------------------------------------------------------------------

    /// Core is slow and not down. It posts the first payment, and its answer comes too late.
    fn slow_core() -> FaultEcho {
        fault(
            "slow-core",
            "dependency-slow",
            "core-banking",
            &[("at", ms(50)), ("for", ms(1_500)), ("by", ms(2_000))],
        )
    }

    #[test]
    fn an_approval_that_core_has_posted_is_not_posted_again() {
        let f = run(REPLAY_FIRST, &[], &[slow_core()]);
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(answers(&f), "+--+");
        assert_eq!(sends(&f, "post"), 2);
        assert_eq!(
            amounts(&f, "balance")
                .iter()
                .map(|a| a.1)
                .collect::<Vec<_>>(),
            [20_000, 8_000, 5_000]
        );
        assert_eq!(checks(&f, APPROVALS_POSTED_ONCE).pop().unwrap(), (2, 0));
    }

    #[test]
    fn a_refused_payment_that_core_has_posted_is_taken_back() {
        let f = run(NO_STAND_IN, &[], &[slow_core()]);
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(answers(&f), "----");
        assert_eq!(
            amounts(&f, "balance")
                .iter()
                .map(|a| a.1)
                .collect::<Vec<_>>(),
            [20_000, 8_000, 20_000]
        );
        assert!(markers(&f).contains(&"reversed"));
        assert_eq!(worst(&f, REFUSED_MOVES_NOTHING), (12_000, 0));
    }

    /// The `debit` arrives after its `reverse`. Core knows the key and does not post it.
    #[test]
    fn a_debit_after_its_reverse_is_not_posted() {
        let late = fault(
            "late-debit",
            "delay",
            "payments-to-core",
            &[("by", ms(5_000))],
        );
        let more = [
            (PAYMENTS[1], eur(0)),
            (PAYMENTS[2], eur(0)),
            (PAYMENTS[3], eur(0)),
        ];
        let f = run(NO_STAND_IN, &more, &[late]);
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(answers(&f), "-");
        assert_eq!(amounts(&f, "balance"), [(0, 20_000)]);
    }

    /// The first `posted` of `pay-1` is late. It arrives while the entry of `pay-4` is on its way,
    /// and it does not end that entry.
    #[test]
    fn a_late_answer_does_not_end_the_next_entry() {
        let late = fault(
            "late-posted",
            "delay",
            "core-to-stand-in",
            &[("nth", qty(1, "messages")), ("by", ms(110))],
        );
        let f = run(REPLAY_FIRST, &[], &[core_down(), late]);
        assert_eq!(broken(&f), BTreeSet::new());
        // `pay-1` is sent two times, and `pay-4` one time.
        assert_eq!(sends(&f, "post"), 3);
        assert_eq!(
            amounts(&f, "balance"),
            [(0, 20_000), (2_000, 8_000), (2_140, 5_000)]
        );
        assert!(at(&f, "replay-ended") > at(&f, "pay-4-posted"));
        assert_eq!(log(&f)["pay-4"], "posted");
    }

    /// A payment arrives after a `ping` and before its answer. It does not wait: the stand-in
    /// service decides, and it does not matter if core is back.
    #[test]
    fn a_payment_between_a_ping_and_its_answer_does_not_wait() {
        // The `ping` of 920 ms gets no answer. That of 1,720 ms gets its answer at 1,760 ms.
        for sent in [910, 1_710] {
            let more = [
                (PAYMENTS[3], eur(0)),
                (LIVE, eur(3_000)),
                (LIVE_AT, ms(sent)),
            ];
            let f = run(REPLAY_FIRST, &more, &[core_down()]);
            assert_eq!(broken(&f), BTreeSet::new());
            assert_eq!(answers(&f), "+--+", "{sent}");
            let answered = u64::try_from(sent).unwrap() + 60;
            assert_eq!(at(&f, "live-1-answered"), answered);
            assert!(!markers(&f).contains(&"payment-waits"), "{sent}");
            assert_eq!(log(&f)["live-1"], "posted");
            assert_eq!(balance(&f), 5_000);
        }
    }

    /// Core is back, and the stand-in service still decides a payment. The replay and the breaker
    /// wait for that decision, so one replay has each approval.
    #[test]
    fn an_open_decision_holds_the_replay_and_the_breaker() {
        let late = fault(
            "late-decision",
            "delay",
            "stand-in-to-payments",
            &[("nth", qty(4, "messages")), ("by", ms(1_000))],
        );
        let more = [
            (PAYMENTS[3], eur(0)),
            (LIVE, eur(3_000)),
            (LIVE_AT, ms(1_710)),
        ];
        let f = run(REPLAY_FIRST, &more, &[core_down(), late]);
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(answers(&f), "+--+");
        assert_eq!(at(&f, "core-back"), 1_760);
        assert_eq!(at(&f, "live-1-answered"), 2_770);
        assert!(at(&f, "replay-started") > 2_770);
        assert!(at(&f, "circuit-closed") > at(&f, "live-1-posted"));
        assert_eq!(sends(&f, "replay"), 1);
        assert_eq!(balance(&f), 5_000);
    }

    /// Core goes down again during the replay: the entry is sent again, and posted one time.
    #[test]
    fn the_replay_goes_on_after_a_second_outage() {
        for (from, attempts) in [(1_990, 3), (2_010, 2)] {
            let again = fault(
                "again",
                "dependency-down",
                "core-banking",
                &[("at", ms(from)), ("for", ms(200))],
            );
            for go in [LIVE_FIRST, REPLAY_FIRST] {
                let f = run(go, &[], &[core_down(), again.clone()]);
                assert_eq!(broken(&f), BTreeSet::new());
                assert_eq!(balance(&f), 5_000, "{go} {from}");
                assert!(sends(&f, "post") > attempts, "{go} {from}");
                assert_eq!(markers(&f).last(), Some(&"done"));
            }
        }
    }

    /// A core that never comes back must not keep the run going.
    #[test]
    fn a_core_that_stays_down_ends_the_run() {
        let down = fault("down", "dependency-down", "core-banking", &[]);
        for design in DESIGNS {
            for open_for in [1, 60_000] {
                let more = [(OPEN_FOR, ms(open_for))];
                let f = run(design, &more, std::slice::from_ref(&down));
                assert_eq!(sends(&f, "ping"), usize::from(MAX_TRIES));
                assert_eq!(balance(&f), 20_000);
                assert!(!markers(&f).contains(&"done"));
                assert!(f.run.trace.events().len() < 1_500);
            }
        }
        // Core comes back for one `ping` only, so the replay has no answer.
        let again = fault(
            "again",
            "dependency-down",
            "core-banking",
            &[("at", ms(1_800))],
        );
        let f = run(REPLAY_FIRST, &[], &[core_down(), again]);
        assert_eq!(sends(&f, "post"), usize::from(MAX_TRIES));
        assert_eq!(f.state.unposted().unwrap().minor(), 15_000);
        assert_eq!(broken(&f), BTreeSet::new());
    }

    /// The used amount does not go down after the replay. A second outage has the rest only.
    #[test]
    fn a_second_outage_has_the_rest_of_the_limit() {
        let again = fault(
            "again",
            "dependency-down",
            "core-banking",
            &[("at", ms(2_500)), ("for", ms(500))],
        );
        for (last, answer) in [(3_000, '+'), (3_001, '-')] {
            let more = [
                (PAYMENTS[3], eur(0)),
                (LIVE, eur(last)),
                (LIVE_AT, ms(2_600)),
            ];
            let f = run(REPLAY_FIRST, &more, &[core_down(), again.clone()]);
            assert_eq!(answers(&f), format!("+--{answer}"));
            assert_eq!(broken(&f), BTreeSet::new());
            assert_eq!(markers(&f).last(), Some(&"done"));
        }
    }

    /// The lesson runs with a second copy of one message: no answer and no balance changes.
    #[test]
    fn a_second_copy_changes_nothing() {
        for (design, faults) in [
            (NO_STAND_IN, vec![core_down()]),
            (NO_STAND_IN, vec![core_down(), fail_open()]),
            (LIVE_FIRST, vec![core_down()]),
            (REPLAY_FIRST, vec![core_down()]),
        ] {
            let clean = run(design, &[live()], &faults);
            let edges = clean.run.trace.edges().to_vec();
            for edge in edges {
                for nth in 1..=5 {
                    let twice = fault(
                        "twice",
                        "duplicate",
                        edge.id.as_str(),
                        &[("nth", qty(nth, "messages")), ("after", ms(30))],
                    );
                    let mut faults = faults.clone();
                    faults.push(twice);
                    let f = run(design, &[live()], &faults);
                    let what = format!("{design} {} {nth}", edge.id.as_str());
                    assert_eq!(answers(&f), answers(&clean), "{what}");
                    assert_eq!(balance(&f), balance(&clean), "{what}");
                    assert_eq!(broken(&f), broken(&clean), "{what}");
                }
            }
        }
    }

    // ---- The rest --------------------------------------------------------------------------

    #[test]
    fn every_marker_is_reachable() {
        let runs = [
            quiet(),
            refuse_all_core_down(),
            approve_all_core_down(),
            stand_in_core_down(),
            stand_in_live_first(),
            stand_in_replay_first(),
            run(NO_STAND_IN, &[], &[slow_core()]),
        ];
        let seen: BTreeSet<&str> = runs.iter().flat_map(markers).collect();
        let mut declared: BTreeSet<&str> = MARKERS.iter().copied().collect();
        assert_eq!(declared.len(), MARKERS.len());
        assert_eq!(seen, declared);
        assert!(declared.remove("done"));
    }

    #[test]
    fn only_a_design_with_a_stand_in_service_has_its_actors() {
        for (design, actors, edges) in [
            (NO_STAND_IN, 3, 4),
            (LIVE_FIRST, 6, 8),
            (REPLAY_FIRST, 6, 8),
        ] {
            let trace = run(design, &[], &[]).run.trace;
            assert_eq!((trace.actors().len(), trace.edges().len()), (actors, edges));
        }
    }

    #[test]
    fn the_extremes_run() {
        for design in DESIGNS {
            for name in [
                FIRST_AT,
                GAP,
                LIVE_AT,
                CALL_TIMEOUT,
                OPEN_FOR,
                REPLAY_AFTER,
                LATENCY,
            ] {
                for value in [1, 60_000] {
                    let f = run(design, &[live(), (name, ms(value))], &[core_down()]);
                    assert_eq!(broken(&f), BTreeSet::new(), "{design} {name} {value}");
                    assert_eq!(markers(&f).last(), Some(&"done"));
                }
            }
            // A run with no payment.
            let none: Vec<_> = PAYMENTS.iter().map(|p| (*p, eur(0))).collect();
            assert_eq!(answers(&run(design, &none, &[core_down()])), "");
        }
        let most = cash(1_000_000_000_000, "KWD");
        let all: Vec<_> = PAYMENTS
            .into_iter()
            .chain([OPENING, LIVE, ACCOUNT_LIMIT, TOTAL_LIMIT])
            .map(|name| (name, most.clone()))
            .collect();
        let f = run(REPLAY_FIRST, &all, &[core_down()]);
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!((answers(&f).as_str(), balance(&f)), ("+----", 0));
    }

    #[test]
    fn all_the_amounts_have_one_currency() {
        for name in PAYMENTS
            .into_iter()
            .chain([LIVE, ACCOUNT_LIMIT, TOTAL_LIMIT, OTHERS_USED])
        {
            let got = try_run(REPLAY_FIRST, &[(name, cash(100, "PHP"))], &[]);
            assert!(matches!(got, Err(Error::CurrencyMismatch)), "{name}");
            assert!(try_run(REPLAY_FIRST, &[(name, cash(0, "PHP"))], &[]).is_ok());
        }
    }

    /// 50 ms is the budget for one scenario, in the browser. This is a debug build.
    #[test]
    fn a_scenario_is_small_and_fast() {
        for go in RUNS {
            let start = Instant::now();
            let f = go();
            assert!(start.elapsed().as_millis() < 50);
            assert!(f.run.trace.events().len() <= 130);
        }
    }

    #[test]
    fn the_registry_finds_the_model() {
        let m = sim_models::find("stand-in").unwrap();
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
    fn snapshot_quiet() {
        insta::assert_snapshot!(render(&quiet()));
    }

    #[test]
    fn snapshot_refuse_all_core_down() {
        insta::assert_snapshot!(render(&refuse_all_core_down()));
    }

    #[test]
    fn snapshot_approve_all_core_down() {
        insta::assert_snapshot!(render(&approve_all_core_down()));
    }

    #[test]
    fn snapshot_stand_in_core_down() {
        insta::assert_snapshot!(render(&stand_in_core_down()));
    }

    #[test]
    fn snapshot_stand_in_live_first() {
        insta::assert_snapshot!(render(&stand_in_live_first()));
    }

    #[test]
    fn snapshot_stand_in_replay_first() {
        insta::assert_snapshot!(render(&stand_in_replay_first()));
    }
}
