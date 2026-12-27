//! The caching model (P1-38, lesson C4). In `cache-check`, a payment is checked against an old
//! cached balance and the wallet goes below zero (MF-31). In `ledger-check`, the ledger refuses
//! it. Many cached balances that expire at one time send all their reads to the ledger (the
//! thundering herd), and a random part with one fill prevents this. Snapshots (`insta`) pin the
//! runs of the lesson.
//!
//! Every test sits in module `caching`, so `cargo test -p sim-models caching` selects them.
#![cfg(feature = "module-c")]
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::panic,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    reason = "test code: a failure should stop the test"
)]

mod caching {
    use std::collections::BTreeSet;
    use std::fmt::Write as _;

    use sim_core::model::{self, Finished, Model, Request};
    use sim_core::trace::{Amount, FaultEcho, Fields, InvariantStatus, Payload, Quantity, Value};
    use sim_core::{Currency, Error, FaultKind, Money, Slug, Text};
    use sim_models::caching::{
        AMOUNT, BALANCE_NOT_NEGATIVE, BalanceCaching, CACHE_START, GATEWAY, HERD, HERD_PAY_AFTER,
        KEYS, LEDGER_READS_BOUNDED, LEDGER_WORK, MARKERS, NO_CACHED_DECISION, OPENING, POSTED_ONCE,
        RENT, SPREAD, State, VARIANT, gateway::COPIES,
    };

    type Params<'a> = &'a [(&'a str, Value)];

    /// The seed of the herd run with a random part: one more key than the hot one is due.
    const SEED: u64 = 9;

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

    fn fault(id: &str, kind: &str, target: &str, params: Params) -> FaultEcho {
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

    fn try_run(seed: u64, params: Params, faults: &[FaultEcho]) -> Result<Finished<State>, Error> {
        let mut r = Request::new(slug("test"), seed);
        for (k, v) in params {
            r.params.insert(slug(k), v.clone()).unwrap();
        }
        for f in faults {
            r.faults.push(f.clone()).unwrap();
        }
        model::run(&BalanceCaching, &r)
    }

    fn run(params: Params) -> Finished<State> {
        try_run(SEED, params, &[]).unwrap()
    }

    // ---- The six runs of the lesson ----

    fn cache_quiet() -> Finished<State> {
        run(&[
            (VARIANT, word("cache-check")),
            (CACHE_START, word("empty")),
            (RENT, euro(0)),
        ])
    }

    fn cache_debit_old() -> Finished<State> {
        run(&[(VARIANT, word("cache-check"))])
    }

    fn ledger_debit_old() -> Finished<State> {
        run(&[])
    }

    fn herd_same_expiry() -> Finished<State> {
        run(&[(HERD, word("same-expiry")), (LEDGER_WORK, ms(200))])
    }

    fn herd_spread_expiry() -> Finished<State> {
        run(&[(HERD, word("spread-expiry")), (LEDGER_WORK, ms(200))])
    }

    fn gateway_key_cache() -> Finished<State> {
        run(&[(GATEWAY, word("key-cache"))])
    }

    fn all() -> [Finished<State>; 6] {
        [
            cache_quiet(),
            cache_debit_old(),
            ledger_debit_old(),
            herd_same_expiry(),
            herd_spread_expiry(),
            gateway_key_cache(),
        ]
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

    /// `(time, measured, expected, violated)` of each result of the invariant `id`.
    fn results(f: &Finished<State>, id: &str) -> Vec<(u64, i128, i128, bool)> {
        let number = |a: &Amount| match a {
            Amount::Money(m) => Money::from_wire(*m).unwrap().minor(),
            Amount::Quantity(q) => q.qty,
        };
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Invariant(p) if p.id.as_str() == id => Some((
                    e.t.as_millis(),
                    number(&p.measured),
                    number(&p.expected),
                    p.status == InvariantStatus::Violated,
                )),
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

    /// `(op, ref, amount)` of the send that has the marker `name`.
    fn marked(f: &Finished<State>, name: &str) -> (String, String, Option<i128>) {
        let found = f.run.trace.events().iter().find_map(|e| {
            if e.annotations.marker.as_ref()?.as_str() != name {
                return None;
            }
            match &e.payload {
                Payload::Send(p) => Some((
                    p.op.as_str().to_owned(),
                    p.reference.as_ref()?.as_str().to_owned(),
                    p.amount.map(|a| Money::from_wire(a).unwrap().minor()),
                )),
                _ => None,
            }
        });
        found.unwrap_or_else(|| panic!("no send has the marker {name}"))
    }

    /// The age that the app shows: the time from the fill of the cache to the `bal`.
    fn age(f: &Finished<State>, shown: &str, read: &str) -> u64 {
        at(f, shown).unwrap() - at(f, read).unwrap()
    }

    fn amount(f: &Finished<State>, name: &str) -> i128 {
        marked(f, name).2.unwrap()
    }

    /// The times of the sends with the operation `op`.
    fn sends(f: &Finished<State>, op: &str) -> Vec<u64> {
        let all = f.run.trace.events().iter();
        all.filter(|e| matches!(&e.payload, Payload::Send(p) if p.op.as_str() == op))
            .map(|e| e.t.as_millis())
            .collect()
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

    fn balance(f: &Finished<State>) -> i128 {
        f.state.balance().minor()
    }

    // ---- The numbers of the plan ----

    #[test]
    fn the_good_day_goes_from_500_to_380() {
        let f = cache_quiet();
        assert_eq!(amount(&f, "balance-first"), 50_000);
        assert_eq!(amount(&f, "day-pay"), 12_000);
        assert_eq!(amount(&f, "paid"), 12_000);
        assert_eq!(amount(&f, "balance-after"), 38_000);
        assert_eq!(balance(&f), 38_000);
        assert_eq!(f.state.app_state(), "done");
        // The cache had no value at the first read and after the delete.
        assert_eq!(sends(&f, "miss"), [20, 630]);
        assert_eq!(sends(&f, "hit"), [380]);
        assert_eq!(at(&f, "balance-cached"), None);
        assert_eq!(at(&f, "rent-sent"), None);
        // The design decides from the cache, also on a good day.
        assert_eq!(broken(&f), BTreeSet::from([NO_CACHED_DECISION]));
        assert_eq!(f.state.cached_decisions(), 1);
    }

    #[test]
    fn a_payment_from_an_old_balance_leaves_minus_70() {
        let f = cache_debit_old();
        // The cache is filled at the start: no look before the rent.
        assert_eq!(at(&f, "cache-filled"), Some(0));
        assert_eq!(at(&f, "start"), None);
        assert_eq!(amount(&f, "rent-sent"), 45_000);
        assert_eq!(amount(&f, "balance-cached"), 50_000);
        assert_eq!(marked(&f, "balance-cached").1, "look-2");
        assert_eq!(age(&f, "balance-cached", "cache-filled"), 300);
        assert_eq!(amount(&f, "balance-after"), -7_000);
        assert_eq!(f.state.app_state(), "done");
        assert_eq!(
            results(&f, BALANCE_NOT_NEGATIVE),
            [
                (0, 50_000, 50_000, false),
                (180, 5_000, 5_000, false),
                (550, -7_000, 0, true),
            ]
        );
        assert_eq!(
            results(&f, NO_CACHED_DECISION),
            [(0, 0, 0, false), (390, 1, 0, true)]
        );
        assert_eq!(at(&f, "rent-posted"), Some(180));
        assert_eq!(at(&f, "cache-used"), Some(390));
        assert_eq!(at(&f, "overdrawn"), Some(550));
    }

    #[test]
    fn the_ledger_refuses_the_payment_and_stays_at_50() {
        let f = ledger_debit_old();
        assert!(broken(&f).is_empty());
        assert_eq!(amount(&f, "balance-cached"), 50_000);
        assert_eq!(age(&f, "balance-cached", "cache-filled"), 300);
        assert_eq!(amount(&f, "ledger-refused"), 5_000);
        assert_eq!(amount(&f, "refused"), 12_000);
        assert_eq!(amount(&f, "balance-after"), 5_000);
        assert_eq!(balance(&f), 5_000);
        assert_eq!(f.state.app_state(), "failed");
        assert_eq!(at(&f, "posted"), None);
        // No question about the payment goes to the cache: only the look before it and
        // the last one.
        assert_eq!(sends(&f, "get"), [280, 600]);
    }

    /// The salary case: the ledger has enough and the cache does not.
    #[test]
    fn an_old_low_balance_refuses_a_good_payment() {
        let f = run(&[
            (VARIANT, word("cache-check")),
            (RENT, euro(0)),
            (OPENING, euro(5_000)),
        ]);
        assert_eq!(f.state.app_state(), "failed");
        assert_eq!(broken(&f), BTreeSet::from([NO_CACHED_DECISION]));
        assert_eq!(sends(&f, "debit"), Vec::<u64>::new());
        assert_eq!(marked(&f, "cache-used").0, "no");
    }

    /// The bound of the balance is zero: a wallet can be empty.
    #[test]
    fn a_balance_of_zero_holds_and_one_cent_less_does_not() {
        for variant in ["cache-check", "ledger-check"] {
            let f = run(&[(VARIANT, word(variant)), (RENT, euro(38_000))]);
            assert_eq!(balance(&f), 0, "{variant}");
            assert!(!broken(&f).contains(BALANCE_NOT_NEGATIVE));
        }
        let short = run(&[(VARIANT, word("cache-check")), (RENT, euro(38_001))]);
        assert_eq!(balance(&short), -1);
        assert!(broken(&short).contains(BALANCE_NOT_NEGATIVE));
        let refused = run(&[(RENT, euro(38_001))]);
        assert_eq!(balance(&refused), 11_999);
        assert_eq!(refused.state.app_state(), "failed");
    }

    #[test]
    fn nine_reads_reach_the_ledger_and_the_payment_has_no_answer() {
        let f = herd_same_expiry();
        // One read each 10 ms. The first reply comes later: at that time all 9 wait for a reply.
        let reads: Vec<u64> = (0..9).map(|n| 170 + 10 * n).collect();
        assert_eq!(sends(&f, "load"), reads);
        // The count goes to 9 in one step, and the violation stays.
        let reads = results(&f, LEDGER_READS_BOUNDED);
        let counts: Vec<i128> = reads.iter().map(|r| r.1).collect();
        assert_eq!(counts, [0, 9]);
        assert!(reads.iter().all(|r| r.2 == 4 && r.3 == (r.1 > 4)));
        assert_eq!(broken(&f), BTreeSet::from([LEDGER_READS_BOUNDED]));
        assert_eq!(at(&f, "keys-expired"), Some(170));
        assert_eq!(at(&f, "pay-waits"), Some(285));
        assert_eq!(at(&f, "answer-late"), Some(545));
        // The app records the timeout of its own payment, after 280 ms.
        let events = || f.run.trace.events().iter();
        let payment = events().find_map(|e| match &e.payload {
            Payload::Send(p) if p.op.as_str() == "pay" => Some(p.msg.clone()),
            _ => None,
        });
        let timeouts: Vec<_> = events()
            .filter_map(|e| match &e.payload {
                Payload::Timeout(p) => Some((e.t.as_millis(), p.msg.clone(), p.after.as_millis())),
                _ => None,
            })
            .collect();
        assert_eq!(timeouts, [(545, payment.unwrap(), 280)]);
        // All the reads are at the ledger before the customer pays.
        assert_eq!(at(&f, "herd-pay"), Some(265));
        // The chip of the ledger: 5 reads and the payment wait, and then the ledger takes 4 reads.
        let line = [1, 2, 3, 4, 5, 6, 5, 4, 3, 2].map(|n| format!("in-line-{n}"));
        assert_eq!(states(&f, "ledger"), line);
        assert_eq!(f.state.app_state(), "unknown");
        // The ledger gave 4 replies in this time. The payment is still in its line.
        assert_eq!(sends(&f, "row"), [380, 390, 400, 410]);
        assert_eq!(balance(&f), 50_000);
        assert_eq!(f.run.trace.events().last().unwrap().t.as_millis(), 545);
    }

    /// The names of the fields that the rows of `table` get in the run.
    fn fields(f: &Finished<State>, table: &str) -> BTreeSet<String> {
        let events = f.run.trace.events().iter();
        events
            .flat_map(|e| match &e.payload {
                Payload::RowInsert(p) if p.table.as_str() == table => {
                    p.row.iter().map(|(k, _)| k.to_string()).collect()
                }
                Payload::RowUpdate(p) if p.table.as_str() == table => {
                    p.changes.iter().map(|c| c.field.to_string()).collect()
                }
                _ => Vec::new(),
            })
            .collect()
    }

    /// A cache keeps a value and an expiry time. It has no status.
    #[test]
    fn a_cache_row_has_only_what_a_cache_keeps() {
        let names = |all: &[&str]| all.iter().map(|n| (*n).to_owned()).collect();
        for f in [cache_quiet(), herd_same_expiry(), herd_spread_expiry()] {
            assert_eq!(fields(&f, "balances"), names(&["balance", "expiry"]));
        }
        assert_eq!(fields(&gateway_key_cache(), "keys"), names(&["value"]));
    }

    #[test]
    fn a_random_part_and_one_fill_keep_the_reads_low() {
        let f = herd_spread_expiry();
        assert!(broken(&f).is_empty());
        // The hot key and one other key are due: the other 7 are not.
        assert_eq!(sends(&f, "load"), [170, 180]);
        assert_eq!(states(&f, "ledger"), Vec::<String>::new());
        // The customer looks at the hot key while one request fills it.
        assert_eq!(sends(&f, "old"), [190]);
        assert_eq!(
            marked(&f, "old-served"),
            ("bal".to_owned(), "look-2".to_owned(), Some(50_000))
        );
        assert_eq!(age(&f, "old-served", "herd-ready"), 200);
        assert_eq!(at(&f, "answer-late"), None);
        assert_eq!(f.state.app_state(), "done");
        assert_eq!(balance(&f), 38_000);
    }

    /// The two runs of the herd pay at one time. A payment 40 ms before or after it changes nothing.
    #[test]
    fn the_payment_is_in_time_with_the_two_rules_only() {
        for after in [55, 95, 135] {
            for (herd, state) in [("same-expiry", "unknown"), ("spread-expiry", "done")] {
                let work = (LEDGER_WORK, ms(200));
                let f = run(&[(HERD, word(herd)), work, (HERD_PAY_AFTER, ms(after))]);
                assert_eq!(f.state.app_state(), state, "{herd} {after}");
            }
        }
    }

    /// The count of reads comes from the seed.
    #[test]
    fn the_seed_decides_how_many_keys_are_due() {
        let loads = |seed| {
            let f = try_run(
                seed,
                &[(HERD, word("spread-expiry")), (KEYS, qty(12, "keys"))],
                &[],
            )
            .unwrap();
            sends(&f, "load").len()
        };
        assert_eq!([0, 9, 4, 273].map(loads), [1, 2, 3, 4]);
        // With a spread of 1 ms, all values are due at one time. The look at the hot key adds no
        // read.
        let f = run(&[(HERD, word("spread-expiry")), (SPREAD, ms(1))]);
        assert_eq!(sends(&f, "load").len(), 9);
    }

    #[test]
    fn four_reads_hold_and_five_do_not() {
        for (keys, ok) in [(4, true), (5, false)] {
            let f = run(&[(HERD, word("same-expiry")), (KEYS, qty(keys, "keys"))]);
            assert_eq!(!broken(&f).contains(LEDGER_READS_BOUNDED), ok, "{keys}");
        }
    }

    // ---- The gateway ----

    /// 6 requests with one key. 2 reach the service: the first, and the one after the cache lost
    /// the key. The ledger posts 1 time.
    #[test]
    fn the_gateway_stops_each_copy_that_the_cache_knows() {
        let f = gateway_key_cache();
        assert!(broken(&f).is_empty());
        let gate = f.state.gate().unwrap();
        assert_eq!((gate.reached(), gate.stopped()), (2, 1 + COPIES));
        assert_eq!(gate.posted(), 1);
        assert_eq!(balance(&f), 38_000);
        assert_eq!(f.state.app_state(), "done");
        // One question to the key cache for each request.
        let requests = [0, 60, 270, 290, 310, 410];
        assert_eq!(sends(&f, "set-if-absent"), requests.map(|t| t + 10));
        // The first copy comes while the payment is in progress.
        assert_eq!(sends(&f, "conflict"), [90]);
        assert_eq!(at(&f, "key-posted"), Some(200));
        // The later copies get the stored reply. No debit goes to the ledger for them.
        assert_eq!(sends(&f, "debit"), [40, 450]);
        assert_eq!(sends(&f, "exists"), [610]);
        assert_eq!(states(&f, "gateway").last().unwrap(), "stopped-4");
        assert_eq!(states(&f, "payments"), ["requests-1", "requests-2"]);
    }

    /// With no unique reference in the ledger, a lost key is a second debit.
    #[test]
    fn a_key_cache_alone_does_not_prevent_a_second_debit() {
        let f = run(&[(GATEWAY, word("key-cache-only"))]);
        assert_eq!(broken(&f), BTreeSet::from([POSTED_ONCE]));
        assert_eq!(f.state.gate().unwrap().posted(), 2);
        assert_eq!(balance(&f), 26_000);
    }

    /// A refusal is a reply too: the copies get it, and nothing is posted.
    #[test]
    fn the_copies_of_a_refused_payment_get_the_refusal() {
        let f = run(&[(GATEWAY, word("key-cache")), (OPENING, euro(5_000))]);
        assert!(broken(&f).is_empty());
        assert_eq!(f.state.app_state(), "failed");
        assert_eq!(f.state.gate().unwrap().posted(), 0);
        assert_eq!(balance(&f), 5_000);
        assert_eq!(sends(&f, "paid"), Vec::<u64>::new());
    }

    #[test]
    fn a_key_cache_that_is_down_leaves_the_payment_unknown() {
        let down = fault("down", "dependency-down", "keys", &[("at", ms(1))]);
        let f = try_run(SEED, &[(GATEWAY, word("key-cache"))], &[down]).unwrap();
        assert_eq!(f.state.app_state(), "unknown");
        assert_eq!(f.state.gate().unwrap().reached(), 0);
        assert_eq!(balance(&f), 50_000);
    }

    // ---- The faults ----

    /// MF-31 with a named fault: the delete of the key is lost, and the next look shows the old
    /// balance.
    #[test]
    fn a_lost_delete_leaves_an_old_balance() {
        let del = [("op", word("del"))];
        let lost = fault("lost-delete", "drop", "payments-to-cache", &del);
        let params = [
            (VARIANT, word("cache-check")),
            (CACHE_START, word("empty")),
            (RENT, euro(0)),
        ];
        let f = try_run(SEED, &params, &[lost]).unwrap();
        assert_eq!(amount(&f, "balance-after"), 50_000);
        assert_eq!(balance(&f), 38_000);
        assert_eq!(f.state.app_state(), "done");
    }

    #[test]
    fn a_cache_that_is_down_does_not_stop_a_payment_of_the_fix() {
        let down = fault("cache-down", "dependency-down", "cache", &[("at", ms(350))]);
        let f = try_run(SEED, &[], &[down]).unwrap();
        assert_eq!(amount(&f, "refused"), 12_000);
        assert_eq!(balance(&f), 5_000);
        // The last look has no answer: the service reads no balance without the cache.
        assert_eq!(at(&f, "after-shown"), None);
        assert_eq!(f.state.app_state(), "unknown");
    }

    #[test]
    fn a_lost_answer_is_unknown() {
        let lost = fault("lost", "drop", "payments-to-app", &[("op", word("paid"))]);
        let f = try_run(SEED, &[(RENT, euro(0))], &[lost]).unwrap();
        assert_eq!(f.state.app_state(), "unknown");
        assert_eq!(balance(&f), 38_000);
    }

    #[test]
    fn a_slow_or_cut_off_ledger_gives_no_answer_in_time() {
        for f in [
            fault(
                "slow",
                "dependency-slow",
                "ledger",
                &[("at", ms(350)), ("by", ms(1_000))],
            ),
            fault("cut", "partition", "ledger", &[("at", ms(350))]),
            fault(
                "late",
                "delay",
                "payments-to-ledger",
                &[("op", word("debit")), ("by", ms(500))],
            ),
        ] {
            let done = try_run(SEED, &[(RENT, euro(0))], std::slice::from_ref(&f)).unwrap();
            assert_eq!(at(&done, "answer-late"), Some(640), "{f:?}");
        }
    }

    #[test]
    fn a_message_that_arrives_two_times_has_one_effect() {
        for edge in [
            "app-to-payments",
            "payments-to-app",
            "payments-to-cache",
            "cache-to-payments",
            "payments-to-ledger",
            "ledger-to-payments",
            "orders-to-ledger",
        ] {
            for nth in 1..=4 {
                let params = [("nth", qty(nth, "messages")), ("after", ms(1))];
                let twice = fault("twice", "duplicate", edge, &params);
                let f = try_run(SEED, &[], &[twice]).unwrap();
                assert_eq!(balance(&f), 5_000, "{edge} {nth}");
                assert_eq!(f.state.app_state(), "failed", "{edge} {nth}");
                let f = try_run(
                    SEED,
                    &[(RENT, euro(0))],
                    std::slice::from_ref(&fault("twice", "duplicate", edge, &params)),
                );
                // Without the rent there is no standing order, so that edge has no message.
                assert_eq!(balance(&f.unwrap()), 38_000, "{edge} {nth}");
            }
        }
    }

    #[test]
    fn a_fault_that_the_model_does_not_declare_is_refused() {
        let crash = fault("crash", "crash-after-commit", "ledger", &[]);
        assert!(matches!(try_run(SEED, &[], &[crash]), Err(Error::Fault(_))));
        assert!(
            !BalanceCaching
                .supported_faults()
                .contains(&FaultKind::ReplicaLag)
        );
    }

    // ---- Parameters ----

    #[test]
    fn two_currencies_are_refused() {
        for name in [AMOUNT, RENT] {
            let got = try_run(SEED, &[(name, money(100, "PHP"))], &[]);
            assert_eq!(got.unwrap_err(), Error::CurrencyMismatch, "{name}");
        }
        assert!(try_run(SEED, &[(RENT, money(0, "PHP"))], &[]).is_ok());
    }

    #[test]
    fn the_limits_of_the_parameters() {
        let ok = |name, value: Value| {
            try_run(SEED, &[(HERD, word("spread-expiry")), (name, value)], &[])
        };
        for (name, low, high, unit) in [(KEYS, 1, 26, "keys"), (SPREAD, 1, 60_000, "milliseconds")]
        {
            assert!(ok(name, qty(low, unit)).is_ok(), "{name}");
            assert!(ok(name, qty(high, unit)).is_ok(), "{name}");
            assert!(matches!(ok(name, qty(low - 1, unit)), Err(Error::Param(_))));
            assert!(matches!(
                ok(name, qty(high + 1, unit)),
                Err(Error::Param(_))
            ));
        }
        assert!(matches!(ok(AMOUNT, euro(0)), Err(Error::Param(_))));
        assert!(matches!(ok(OPENING, euro(0)), Err(Error::Param(_))));
        assert!(matches!(
            ok(VARIANT, word("no-cache")),
            Err(Error::Param(_))
        ));
    }

    // ---- The contract with the lesson ----

    #[test]
    fn the_declaration_is_what_the_lesson_uses() {
        assert_eq!(BalanceCaching.id(), "balance-caching");
        assert_eq!(BalanceCaching.markers(), MARKERS);
        let trace = cache_quiet().run.trace;
        assert_eq!(trace.actors().len(), 5);
        assert_eq!(trace.edges().len(), 7);
        // A run with a gateway has no rail from the app to the service.
        let trace = gateway_key_cache().run.trace;
        assert_eq!(trace.actors().len(), 5);
        assert_eq!(trace.edges().len(), 7);
        let direct = |e: &sim_core::trace::Edge| e.id.as_str() == "app-to-payments";
        assert!(!trace.edges().iter().any(direct));
    }

    #[test]
    fn each_marker_is_in_a_run() {
        let runs = all();
        for name in MARKERS {
            assert!(runs.iter().any(|f| at(f, name).is_some()), "{name}");
        }
    }

    #[test]
    fn each_run_is_short() {
        for f in all() {
            let last = f.run.trace.events().last().unwrap().t.as_millis();
            assert!(last <= 1_200, "{last}");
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
    fn snapshot_cache_quiet() {
        insta::assert_snapshot!(render(&cache_quiet()));
    }

    #[test]
    fn snapshot_cache_debit_old() {
        insta::assert_snapshot!(render(&cache_debit_old()));
    }

    #[test]
    fn snapshot_ledger_debit_old() {
        insta::assert_snapshot!(render(&ledger_debit_old()));
    }

    #[test]
    fn snapshot_herd_same_expiry() {
        insta::assert_snapshot!(render(&herd_same_expiry()));
    }

    #[test]
    fn snapshot_herd_spread_expiry() {
        insta::assert_snapshot!(render(&herd_spread_expiry()));
    }

    #[test]
    fn snapshot_gateway_key_cache() {
        insta::assert_snapshot!(render(&gateway_key_cache()));
    }
}
