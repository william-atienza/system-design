//! The partitioning model (P1-38, lesson C3). In one moment, 9 customers pay one merchant, and the
//! writes of its row wait in one line (MF-17, seed 259). Six partitions give the same result.
//! Sub-accounts do not. Snapshots (`insta`) pin the six runs of the lesson.
//!
//! Every test sits in module `partitioning`, so `cargo test -p sim-models partitioning` selects
//! them.
#![cfg(feature = "module-c3")]
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::panic,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    reason = "test code: a failure should stop the test"
)]

mod partitioning {
    use std::collections::{BTreeMap, BTreeSet};
    use std::fmt::Write as _;

    use sim_core::model::{self, Finished, Model, Request};
    use sim_core::trace::{
        Actor, Amount, FaultEcho, Fields, InvariantStatus, Payload, Quantity, Value,
    };
    use sim_core::{Currency, Error, FaultKind, Money, Slug, Text};
    use sim_models::partitioning::{
        AMOUNT, ANSWER_IN_TIME, AccountPartitioning, DESIGN, GAP, HOT_SHARE, MARKERS,
        MERCHANT_TOTAL, OPENING, PART_FROM, PARTITIONS, PARTS, PAYMENTS, PAYOUT, PAYOUT_AMOUNT,
        PAYOUT_COVERED, RETRY_AFTER, Row, State, hash,
    };

    type Params<'a> = &'a [(&'a str, Value)];

    /// The seed of each run of the lesson. Its payment IDs put 3 payments on each sub-account,
    /// and the one of our customer on `m7/1`: the partition of the hot row.
    const SEED: u64 = 259;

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

    fn money(minor: i128, currency: &str) -> Value {
        Value::Money(Money::from_minor(minor, Currency::from_code(currency).unwrap()).to_wire())
    }

    fn euro(minor: i128) -> Value {
        money(minor, "EUR")
    }

    fn fault(kind: &str, target: &str, params: Params) -> FaultEcho {
        let mut fields = Fields::new();
        for (k, v) in params {
            fields.insert(slug(k), v.clone()).unwrap();
        }
        FaultEcho {
            id: slug("test"),
            kind: slug(kind),
            target: slug(target),
            params: (!params.is_empty()).then_some(fields),
        }
    }

    fn try_run(seed: u64, params: Params, faults: &[FaultEcho]) -> Result<Finished<State>, Error> {
        let mut r = Request::new(slug("test"), seed);
        for (k, v) in params {
            r.params.insert(slug(k), v.clone()).unwrap();
        }
        for f in faults {
            r.faults.push(f.clone()).unwrap();
        }
        model::run(&AccountPartitioning, &r)
    }

    fn run(params: Params) -> Finished<State> {
        try_run(SEED, params, &[]).unwrap()
    }

    // ---- The six runs of the lesson ----

    fn quiet_with(seed: u64) -> Finished<State> {
        let params = [
            (DESIGN, word("one-row")),
            (HOT_SHARE, qty(0, "percent")),
            (PAYMENTS, qty(6, "payments")),
        ];
        try_run(seed, &params, &[]).unwrap()
    }

    fn spread_quiet() -> Finished<State> {
        quiet_with(SEED)
    }

    fn hot_merchant() -> Finished<State> {
        run(&[(DESIGN, word("one-row"))])
    }

    fn hot_six_partitions() -> Finished<State> {
        run(&[(DESIGN, word("one-row")), (PARTITIONS, word("six"))])
    }

    fn hot_sub_accounts() -> Finished<State> {
        run(&[])
    }

    fn payout_one_part() -> Finished<State> {
        run(&[(PAYOUT, word("one-part"))])
    }

    fn payout_after_sweep() -> Finished<State> {
        run(&[(PAYOUT, word("after-sweep")), (GAP, ms(8))])
    }

    fn all() -> [Finished<State>; 6] {
        [
            spread_quiet(),
            hot_merchant(),
            hot_six_partitions(),
            hot_sub_accounts(),
            payout_one_part(),
            payout_after_sweep(),
        ]
    }

    fn broken(f: &Finished<State>) -> BTreeSet<&str> {
        let all = f.run.trace.events().iter();
        all.filter_map(|e| match &e.payload {
            Payload::Invariant(p) if p.status == InvariantStatus::Violated => Some(p.id.as_str()),
            _ => None,
        })
        .collect()
    }

    /// `(time, measured)` of each result of the invariant `id`.
    fn results(f: &Finished<State>, id: &str) -> Vec<(u64, i128)> {
        let number = |a: &Amount| match a {
            Amount::Money(m) => m.minor,
            Amount::Quantity(q) => q.qty,
        };
        let all = f.run.trace.events().iter();
        all.filter_map(|e| match &e.payload {
            Payload::Invariant(p) if p.id.as_str() == id => {
                Some((e.t.as_millis(), number(&p.measured)))
            }
            _ => None,
        })
        .collect()
    }

    /// The time of the marker `name`.
    fn at(f: &Finished<State>, name: &str) -> Option<u64> {
        f.run.trace.events().iter().find_map(|e| {
            (e.annotations.marker.as_ref()?.as_str() == name).then(|| e.t.as_millis())
        })
    }

    /// The amount of the send that has the marker `name`.
    fn amount(f: &Finished<State>, name: &str) -> i128 {
        let found = f.run.trace.events().iter().find_map(|e| {
            match (&e.payload, e.annotations.marker.as_ref()?.as_str() == name) {
                (Payload::Send(p), true) => p.amount.as_ref().map(|a| a.minor),
                _ => None,
            }
        });
        found.unwrap_or_else(|| panic!("no send with an amount has the marker {name}"))
    }

    /// `(time, actor, key)` of each send with the operation `op`.
    fn sends(f: &Finished<State>, op: &str) -> Vec<(u64, String, String)> {
        let all = f.run.trace.events().iter();
        all.filter_map(|e| match &e.payload {
            Payload::Send(p) if p.op.as_str() == op => Some((
                e.t.as_millis(),
                e.actor.as_ref().unwrap().as_str().to_owned(),
                p.key.as_ref().map_or("", |k| k.as_str()).to_owned(),
            )),
            _ => None,
        })
        .collect()
    }

    /// How many answers each partition sends.
    fn load(f: &Finished<State>) -> BTreeMap<String, usize> {
        let mut load = BTreeMap::new();
        for (_, actor, _) in sends(f, "posted") {
            *load.entry(actor).or_default() += 1;
        }
        load
    }

    fn loads(expected: &[(&str, usize)]) -> BTreeMap<String, usize> {
        let all = expected.iter();
        all.map(|(actor, n)| ((*actor).to_owned(), *n)).collect()
    }

    /// The state words of `actor`, in order.
    fn states(f: &Finished<State>, actor: &str) -> Vec<String> {
        let all = f.run.trace.events().iter();
        all.filter(|e| e.actor.as_ref().is_some_and(|a| a.as_str() == actor))
            .filter_map(|e| match &e.payload {
                Payload::State(p) => Some(p.to.as_str().to_owned()),
                _ => None,
            })
            .collect()
    }

    fn balance(f: &Finished<State>, row: Row) -> i128 {
        f.state.balance(row).minor()
    }

    fn parts(f: &Finished<State>) -> [i128; 3] {
        [1, 2, 3].map(|n| balance(f, Row::Part(n)))
    }

    /// `(time, actor, row, minor units)` of each row at its start and after each change.
    fn rows(f: &Finished<State>) -> Vec<(u64, String, String, i128)> {
        let cell = |v: &Value| match v {
            Value::Money(m) => m.minor,
            _ => panic!("not money"),
        };
        let mut rows = Vec::new();
        for e in f.run.trace.events() {
            let (key, minor) = match &e.payload {
                Payload::RowInsert(p) => {
                    // A table shows the account and its balance, and nothing more.
                    assert_eq!(p.row.iter().count(), 1);
                    (&p.key, cell(p.row.iter().next().unwrap().1))
                }
                Payload::RowUpdate(p) => (&p.key, cell(&p.changes[0].to)),
                _ => continue,
            };
            let actor = e.actor.as_ref().unwrap().as_str().to_owned();
            rows.push((e.t.as_millis(), actor, key.as_str().to_owned(), minor));
        }
        rows
    }

    // ---- The numbers of the plan ----

    #[test]
    fn the_good_day_has_two_payments_on_each_partition() {
        let f = spread_quiet();
        assert_eq!(broken(&f), BTreeSet::new());
        let two = loads(&[("partition-1", 2), ("partition-2", 2), ("partition-3", 2)]);
        assert_eq!(load(&f), two);
        // 6 different merchants get 120.00 EUR each.
        for n in 1..=6 {
            assert_eq!(balance(&f, Row::Merchant(n)), 12_000, "m{n}");
        }
        assert_eq!(f.state.app_state(), "done");
        assert_eq!(amount(&f, "quiet-paid"), 12_000);
        assert_eq!(amount(&f, "quiet-balance"), 38_000);
        // No write waits.
        for n in 1..=3 {
            assert_eq!(states(&f, &format!("partition-{n}")), [""; 0]);
        }
        // A partition takes 40 ms. The app has its answer 56 ms after it pays.
        assert_eq!(at(&f, "quiet-pay"), Some(20));
        assert_eq!(at(&f, "quiet-debited"), Some(20 + 8 + 40));
        assert_eq!(at(&f, "quiet-paid"), Some(20 + 56 - 4));
    }

    /// The hash, and not the seed, puts two of the six merchants on each partition.
    #[test]
    fn the_good_day_is_the_same_with_each_seed() {
        for seed in 0..200 {
            let f = quiet_with(seed);
            assert!(load(&f).values().all(|n| *n == 2), "{seed}");
            assert_eq!(f.state.late(), 0, "{seed}");
        }
    }

    /// MF-17, seed 259. No fault: the traffic is the cause.
    #[test]
    fn one_hot_row_makes_two_of_nine_payments_late() {
        let f = hot_merchant();
        assert_eq!(broken(&f), BTreeSet::from([ANSWER_IN_TIME]));
        assert_eq!(results(&f, ANSWER_IN_TIME), [(0, 0), (328, 1), (332, 2)]);
        // One partition does all the work.
        assert_eq!(load(&f), loads(&[("partition-3", 9)]));
        assert!(sends(&f, "post").iter().all(|(_, _, key)| key == "m7"));
        // One write each 40 ms.
        let times: Vec<u64> = sends(&f, "posted").iter().map(|s| s.0).collect();
        assert_eq!(times, [48, 88, 128, 168, 208, 248, 288, 328, 368]);
        // The line has one digit.
        let line = states(&f, "partition-3");
        assert!(line.contains(&"in-line-8".to_owned()), "{line:?}");
        assert!(!line.contains(&"in-line-9".to_owned()), "{line:?}");
        // The app has no answer, and the money moves later (lesson A2).
        assert_eq!(states(&f, "app"), ["waiting", "unknown"]);
        assert_eq!(at(&f, "hot-unknown"), Some(332));
        assert_eq!(at(&f, "hot-debited"), Some(368));
        assert_eq!(at(&f, "hot-paid"), None);
        assert_eq!(balance(&f, Row::Customer(1)), 38_000);
        assert_eq!(balance(&f, Row::Merchant(7)), 108_000);
    }

    /// BK-27: the key is one key, so it is on one partition again.
    #[test]
    fn six_partitions_give_the_same_number_of_late_payments() {
        let (three, six) = (hot_merchant(), hot_six_partitions());
        assert_eq!(six.state.late(), three.state.late());
        assert_eq!(
            results(&six, ANSWER_IN_TIME),
            results(&three, ANSWER_IN_TIME)
        );
        assert_eq!(load(&six), loads(&[("partitions-1-to-3", 9)]));
        // It is partition 3 again: the remainder is 2.
        assert_eq!(hash("m7") % 6, 2);
        assert_eq!(hash("m7") % 3, 2);
        assert_eq!(six.run.trace.actors().len(), 4);
        assert_eq!(six.run.trace.edges().len(), 6);
    }

    #[test]
    fn sub_accounts_give_each_payment_its_answer_in_time() {
        let f = hot_sub_accounts();
        assert_eq!(broken(&f), BTreeSet::new());
        let three = loads(&[("partition-1", 3), ("partition-2", 3), ("partition-3", 3)]);
        assert_eq!(load(&f), three);
        assert_eq!(parts(&f), [36_000; 3]);
        assert_eq!(f.state.merchant_total().unwrap().minor(), 108_000);
        assert_eq!(results(&f, MERCHANT_TOTAL).last(), Some(&(136, 108_000)));
        assert_eq!(f.state.app_state(), "done");
        assert_eq!(amount(&f, "hot-balance"), 38_000);
        // The payment starts at the time of the other run.
        assert_eq!(at(&f, "hot-pay"), at(&hot_merchant(), "hot-pay"));
    }

    /// The hash of the payment ID selects the sub-account.
    #[test]
    fn the_payment_id_selects_the_sub_account() {
        for seed in 0..50 {
            let f = try_run(seed, &[], &[]).unwrap();
            let mut expected = [0; 3];
            for payment in f.state.payments() {
                let n = usize::try_from(hash(&payment.id) % u32::from(PARTS)).unwrap();
                expected[n] += 12_000;
            }
            assert_eq!(parts(&f), expected, "{seed}");
            assert_eq!(f.state.late(), 0, "{seed}");
        }
    }

    #[test]
    fn a_payout_from_one_part_is_refused() {
        let f = payout_one_part();
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(amount(&f, "payout-sent"), 90_000);
        // The part has 360.00 EUR, and the total is sufficient.
        assert_eq!(amount(&f, "payout-refused"), 36_000);
        assert_eq!(f.state.merchant_total().unwrap().minor(), 108_000);
        assert_eq!(balance(&f, Row::Payouts), 0);
        assert_eq!(at(&f, "payout-posted"), None);
    }

    /// The sweep is a set of balanced entries: the total does not change, and each debit of a part
    /// has its credit of the main row in the same group.
    #[test]
    fn a_sweep_and_then_a_payout_from_the_main_row() {
        let f = payout_after_sweep();
        assert_eq!(broken(&f), BTreeSet::new());
        let changes: Vec<_> = rows(&f).into_iter().filter(|r| r.0 > 0).collect();
        let line = |t, actor: &str, key: &str, minor| (t, actor.to_owned(), key.to_owned(), minor);
        assert_eq!(
            changes,
            [
                line(64, "partition-3", "m7", 36_000),
                line(64, "partition-3", "m7/1", 0),
                line(72, "partition-3", "m7", 72_000),
                line(72, "partition-1", "m7/2", 0),
                line(80, "partition-3", "m7", 108_000),
                line(80, "partition-2", "m7/3", 0),
                line(128, "partition-3", "m7", 18_000),
            ]
        );
        let events = f.run.trace.events().iter();
        let groups: Vec<_> = events
            .filter(|e| e.t.as_millis() > 0)
            .filter_map(|e| e.annotations.concurrent.as_ref())
            .map(|g| g.as_str().to_owned())
            .collect();
        // Two sweeps with two rows and an answer. The last sweep has its answer out of the group.
        // Then the payout with one row and an answer.
        assert_eq!(groups.len(), 10);
        assert!(groups[..6].chunks(3).all(|g| g[0] == g[1] && g[1] == g[2]));
        assert!(groups[6..].chunks(2).all(|g| g[0] == g[1]));
        // A step starts at that answer, after the last change of the sweep.
        assert_eq!(at(&f, "sweep-done"), Some(80));
        // The total is the same until the payout.
        let total = results(&f, MERCHANT_TOTAL);
        assert_eq!(total, [(0, 108_000), (128, 18_000)]);
        assert_eq!(results(&f, PAYOUT_COVERED), [(0, 0), (128, 90_000)]);
        assert_eq!(amount(&f, "payout-sent"), 90_000);
        assert_eq!(amount(&f, "payout-done"), 90_000);
    }

    /// With one row, a payout needs no sweep.
    #[test]
    fn a_payout_from_one_row_needs_no_sweep() {
        for payout in ["one-part", "after-sweep"] {
            let f = run(&[(DESIGN, word("one-row")), (PAYOUT, word(payout))]);
            assert_eq!(balance(&f, Row::Merchant(7)), 18_000);
            assert_eq!(sends(&f, "sweep").len(), 0);
        }
    }

    #[test]
    fn a_payout_above_the_total_is_refused_after_the_sweep() {
        for (payout, left) in [(108_000, 0), (108_001, 108_000)] {
            let params = [(PAYOUT, word("after-sweep")), (PAYOUT_AMOUNT, euro(payout))];
            let f = run(&params);
            assert_eq!(balance(&f, Row::Merchant(7)), left, "{payout}");
            assert_eq!(broken(&f), BTreeSet::new());
        }
    }

    /// Debits are equal to credits: the money of the bank is what it owes.
    #[test]
    fn the_entries_balance_in_each_run() {
        for f in all() {
            let mut owed = balance(&f, Row::Payouts) + f.state.merchant_total().unwrap().minor();
            for n in 1..=9 {
                owed += balance(&f, Row::Customer(n));
            }
            assert_eq!(balance(&f, Row::Bank), 450_000);
            assert_eq!(owed, 450_000);
        }
    }

    // ---- The choice of the sub-account, and a second try ----

    /// The answer of the last payment is lost, and the app sends the payment again.
    fn second_try(seed: u64, part_from: &str) -> Finished<State> {
        let lost = fault("drop", "payments-to-app", &[("nth", qty(1, "messages"))]);
        let params = [(PART_FROM, word(part_from)), (RETRY_AFTER, ms(200))];
        try_run(seed, &params, &[lost]).unwrap()
    }

    #[test]
    fn a_second_try_goes_to_the_same_sub_account() {
        for seed in 0..50 {
            let f = second_try(seed, "payment-id");
            assert_eq!(sends(&f, "pay").len(), 2, "{seed}");
            assert_eq!(balance(&f, Row::Customer(1)), 38_000, "{seed}");
            assert_eq!(broken(&f), BTreeSet::new(), "{seed}");
            assert_eq!(f.state.app_state(), "done", "{seed}");
        }
    }

    /// With a random choice, a different sub-account does not know the payment: it posts it again.
    #[test]
    fn a_random_sub_account_pays_the_merchant_two_times() {
        let f = second_try(SEED, "random");
        assert_eq!(broken(&f), BTreeSet::from([MERCHANT_TOTAL]));
        assert_eq!(balance(&f, Row::Customer(1)), 26_000);
        assert_eq!(f.state.merchant_total().unwrap().minor(), 120_000);
    }

    // ---- The traffic ----

    /// The seed decides which payments go to the hot merchant.
    #[test]
    fn the_share_of_the_hot_merchant_comes_from_the_seed() {
        let hot = |seed, share| {
            let params = [(HOT_SHARE, qty(share, "percent"))];
            let f = try_run(seed, &params, &[]).unwrap();
            f.state
                .payments()
                .iter()
                .filter(|p| p.merchant == 7)
                .count()
        };
        let sum = |share| (0..1_000).map(|seed| hot(seed, share)).sum::<usize>();
        assert_eq!(sum(0), 0);
        assert_eq!(sum(100), 9_000);
        assert!((6_000..6_600).contains(&sum(70)), "{}", sum(70));
        assert_eq!(hot(SEED, 50), hot(SEED, 50));
    }

    #[test]
    fn the_hash_is_the_hash_code_of_java() {
        // "Aa" and "BB" have the same hash code, 2112,. This is the usual example.
        for (key, expected) in [
            ("", 0),
            ("a", 97),
            ("Aa", 2_112),
            ("BB", 2_112),
            ("m7", 3_434),
        ] {
            assert_eq!(hash(key), expected, "{key}");
        }
    }

    #[test]
    fn a_customer_with_too_little_money_is_refused() {
        let f = run(&[(OPENING, euro(11_999))]);
        assert_eq!(f.state.app_state(), "failed");
        assert_eq!(balance(&f, Row::Customer(1)), 11_999);
        assert_eq!(f.state.merchant_total().unwrap().minor(), 0);
        assert_eq!(broken(&f), BTreeSet::new());
    }

    // ---- Faults ----

    #[test]
    fn a_message_that_arrives_two_times_has_one_effect() {
        let mut edges = vec!["app-to-payments".to_owned(), "payments-to-app".to_owned()];
        for n in 1..=3 {
            edges.push(format!("payments-to-partition-{n}"));
            edges.push(format!("partition-{n}-to-payments"));
        }
        for edge in edges {
            for nth in 1..=3 {
                let params = [("nth", qty(nth, "messages")), ("after", ms(1))];
                let twice = [fault("duplicate", &edge, &params)];
                let f = try_run(SEED, &[], &twice).unwrap();
                assert_eq!(parts(&f), [36_000; 3], "{edge} {nth}");
                assert_eq!(balance(&f, Row::Customer(1)), 38_000, "{edge} {nth}");
                assert_eq!(f.state.app_state(), "done", "{edge} {nth}");
                let f = try_run(SEED, &[(PAYOUT, word("after-sweep"))], &twice).unwrap();
                assert_eq!(balance(&f, Row::Merchant(7)), 18_000, "{edge} {nth}");
            }
        }
    }

    #[test]
    fn a_fault_that_the_model_does_not_declare_is_refused() {
        let crash = fault("crash-after-commit", "partition-1", &[]);
        assert!(matches!(try_run(SEED, &[], &[crash]), Err(Error::Fault(_))));
        let declared = AccountPartitioning.supported_faults();
        assert!(!declared.contains(&FaultKind::ReplicaLag));
    }

    // ---- Parameters ----

    #[test]
    fn two_currencies_are_refused() {
        for name in [AMOUNT, PAYOUT_AMOUNT] {
            let got = try_run(SEED, &[(name, money(100, "PHP"))], &[]);
            assert_eq!(got.unwrap_err(), Error::CurrencyMismatch, "{name}");
        }
    }

    #[test]
    fn the_limits_of_the_parameters() {
        let ok = |name, value: Value| try_run(SEED, &[(name, value)], &[]);
        for (name, low, high, unit) in [
            (PAYMENTS, 1, 9, "payments"),
            (HOT_SHARE, 0, 100, "percent"),
            (RETRY_AFTER, 0, 60_000, "milliseconds"),
        ] {
            assert!(ok(name, qty(low, unit)).is_ok(), "{name}");
            assert!(ok(name, qty(high, unit)).is_ok(), "{name}");
            for bad in [low - 1, high + 1] {
                assert!(matches!(ok(name, qty(bad, unit)), Err(Error::Param(_))));
            }
        }
        assert!(matches!(ok(AMOUNT, euro(0)), Err(Error::Param(_))));
        assert!(matches!(ok(DESIGN, word("none")), Err(Error::Param(_))));
    }

    // ---- The contract with the lesson ----

    #[test]
    fn the_declaration_is_what_the_lesson_uses() {
        assert_eq!(AccountPartitioning.id(), "account-partitioning");
        assert_eq!(AccountPartitioning.markers(), MARKERS);
        for f in [spread_quiet(), hot_merchant(), payout_after_sweep()] {
            let ids: Vec<&str> = f.run.trace.actors().iter().map(actor_id).collect();
            assert_eq!(
                ids,
                [
                    "app",
                    "payments",
                    "partition-1",
                    "partition-2",
                    "partition-3"
                ]
            );
            assert_eq!(f.run.trace.edges().len(), 8);
        }
    }

    fn actor_id(a: &Actor) -> &str {
        a.id.as_str()
    }

    #[test]
    fn each_marker_is_in_a_run() {
        let slow = ("row-work", ms(100));
        let mut runs: Vec<Finished<State>> = all().into();
        // A lesson does not play these: the markers of the other results.
        runs.push(run(&[(PARTITIONS, word("six"))]));
        runs.push(run(&[
            (HOT_SHARE, qty(0, "percent")),
            ("answer-limit", ms(40)),
            slow,
        ]));
        for name in MARKERS {
            assert!(runs.iter().any(|f| at(f, name).is_some()), "{name}");
        }
    }

    #[test]
    fn each_run_is_short() {
        for f in all() {
            let last = f.run.trace.events().last().unwrap().t.as_millis();
            assert!(last <= 400);
        }
    }

    /// Time, actor, kind, the main fields and the marker of each event.
    fn render(f: &Finished<State>) -> String {
        let mut out = String::new();
        for e in f.run.trace.events() {
            let actor = e.actor.as_ref().map_or("-", |a| a.as_str());
            let marker = e.annotations.marker.as_ref().map_or("", |m| m.as_str());
            writeln!(out, "{} {actor} {:?} {marker}", e.t.as_millis(), e.payload).unwrap();
        }
        out
    }

    #[test]
    fn the_same_request_gives_the_same_run() {
        for (one, two) in all().iter().zip(all().iter()) {
            assert_eq!(render(one), render(two));
        }
    }

    #[test]
    fn snapshot_spread_quiet() {
        insta::assert_snapshot!(render(&spread_quiet()));
    }

    #[test]
    fn snapshot_hot_merchant() {
        insta::assert_snapshot!(render(&hot_merchant()));
    }

    #[test]
    fn snapshot_hot_six_partitions() {
        insta::assert_snapshot!(render(&hot_six_partitions()));
    }

    #[test]
    fn snapshot_hot_sub_accounts() {
        insta::assert_snapshot!(render(&hot_sub_accounts()));
    }

    #[test]
    fn snapshot_payout_one_part() {
        insta::assert_snapshot!(render(&payout_one_part()));
    }

    #[test]
    fn snapshot_payout_after_sweep() {
        insta::assert_snapshot!(render(&payout_after_sweep()));
    }
}
