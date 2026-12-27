//! The isolation model, slices 1 and 2 (P1-04): lost update and write skew on row reads under five
//! behaviours, in both directions, over every schedule and over 1,000 seeds. The cost of each
//! behaviour that prevents an anomaly (a wait, an abort, a retry) is in the trace. The deadlock
//! victim, the lock manager, the version store and the dependencies have their own tests.
//! Snapshots (`insta`) pin each behaviour under one schedule.
//!
//! Every test sits in module `isolation`, so `cargo test -p sim-models isolation` selects them
//! all.
#![cfg(feature = "module-b3")]
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    reason = "test code: a failure should stop the test"
)]

mod isolation {
    use std::collections::{BTreeMap, BTreeSet};
    use std::fmt::Write as _;

    use sim_core::model::{self, Finished, Model as _, Params, Request};
    use sim_core::trace::{FaultEcho, Fields, InvariantStatus, Payload, Quantity, Value};
    use sim_core::{Currency, Error, Money, Schedule, Slug, Text, Trace};
    use sim_models::isolation::dependencies::Dependencies;
    use sim_models::isolation::locks::{Grant, Locks, Mode};
    use sim_models::isolation::versions::Versions;
    use sim_models::isolation::{
        AMOUNT_1, AMOUNT_2, BALANCE_MATCHES_LEDGER, BalanceIsolation, COMBINED_NOT_NEGATIVE, ID,
        ISOLATION, LATENCY, LIMIT_COUNTER, LOCK_ORDER, MARKERS, MAX_ATTEMPTS, OPENING, OPENING_2,
        Phase, RETRY_AFTER, STEP_GAP, State, Tx, UPDATE, WORKLOAD,
    };

    const RC: &str = "read-committed";
    const RR: &str = "repeatable-read-locking";
    const SI: &str = "snapshot";
    const SER: &str = "serializable-locking";
    const SSI: &str = "serializable-snapshot";
    const ALL: [&str; 5] = [RC, RR, SI, SER, SSI];
    const LOCKING: [&str; 2] = [RR, SER];
    const SNAPSHOT: [&str; 2] = [SI, SSI];

    /// The lost-update column of the matrix: `true` if the behaviour allows it.
    const LOST_UPDATE_ALLOWED: [(&str, bool); 5] = [
        (RC, true),
        (RR, false),
        (SI, false),
        (SER, false),
        (SSI, false),
    ];

    /// The column of the matrix for write skew on row reads: `true` if the behaviour allows it.
    const WRITE_SKEW_ALLOWED: [(&str, bool); 5] = [
        (RC, true),
        (RR, false),
        (SI, true),
        (SER, false),
        (SSI, false),
    ];

    /// Both transactions read, then both write, then both commit.
    const INTERLEAVED: &str = "ababab";

    type P<'a> = &'a [(&'a str, Value)];

    fn slug(s: &str) -> Slug {
        Slug::new(s).unwrap()
    }

    fn word(s: &str) -> Value {
        Value::Text(Text::new(s).unwrap())
    }

    fn q(qty: i128, unit: &str) -> Value {
        Value::Quantity(Quantity::new(qty, slug(unit)))
    }

    fn ms(n: i128) -> Value {
        q(n, "milliseconds")
    }

    fn eur(minor: i128) -> Money {
        Money::from_minor(minor, Currency::from_code("EUR").unwrap())
    }

    fn cash(minor: i128) -> Value {
        Value::Money(eur(minor).to_wire())
    }

    /// The concurrent-pair fault: `schedule` names the interleaving, or the seed picks it.
    fn pair(at: i128, schedule: Option<&str>) -> FaultEcho {
        let mut p = Fields::new();
        p.insert(slug("at"), ms(at)).unwrap();
        if let Some(s) = schedule {
            p.insert(slug("schedule"), word(s)).unwrap();
        }
        FaultEcho {
            id: slug("pair"),
            kind: slug("concurrent-pair"),
            target: slug("accounts"),
            params: Some(p),
        }
    }

    fn request(isolation: &str, params: P, faults: &[FaultEcho], seed: u64) -> Request {
        let mut r = Request::new(slug("test"), seed);
        r.params.insert(slug(ISOLATION), word(isolation)).unwrap();
        for (k, v) in params {
            r.params.insert(slug(k), v.clone()).unwrap();
        }
        for f in faults {
            r.faults.push(f.clone()).unwrap();
        }
        r
    }

    fn run_with(isolation: &str, params: P, faults: &[FaultEcho]) -> Finished<State> {
        model::run(&BalanceIsolation, &request(isolation, params, faults, 7)).unwrap()
    }

    fn run(isolation: &str, schedule: &str) -> Finished<State> {
        run_with(isolation, &[], &[pair(0, Some(schedule))])
    }

    fn serial(isolation: &str) -> Finished<State> {
        run_with(isolation, &[], &[])
    }

    /// Every schedule of the pair with these parameters.
    fn schedules(params: P) -> Vec<String> {
        let mut fields = Fields::new();
        for (k, v) in params {
            fields.insert(slug(k), v.clone()).unwrap();
        }
        let params = Params::resolve(BalanceIsolation.params(), &fields).unwrap();
        let shape = BalanceIsolation.concurrent_pair(&params).unwrap().unwrap();
        (0..shape.schedules())
            .map(|n| Schedule::nth(&shape, n).unwrap().to_text())
            .collect()
    }

    /// The invariants that were violated at any point of the run.
    fn broken(t: &Trace) -> BTreeSet<&str> {
        t.events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Invariant(p) if p.status == InvariantStatus::Violated => {
                    Some(p.id.as_str())
                }
                _ => None,
            })
            .collect()
    }

    /// The new `state` that an event gives to a row of `withdrawals`: `(key, from, to)`.
    fn state_change(p: &Payload) -> Option<(&str, &str, &str)> {
        fn text(v: &Value) -> &str {
            match v {
                Value::Text(t) => t.as_str(),
                other => unreachable!("{other:?}"),
            }
        }
        match p {
            Payload::RowInsert(r) if r.table.as_str() == "withdrawals" => {
                Some((r.key.as_str(), "idle", text(r.row.get(&slug("state"))?)))
            }
            Payload::RowUpdate(r) if r.table.as_str() == "withdrawals" => {
                let c = r.changes.iter().find(|c| c.field.as_str() == "state")?;
                Some((r.key.as_str(), text(&c.from), text(&c.to)))
            }
            _ => None,
        }
    }

    /// `(time, from, to)` of each change of state of the transaction `tx`.
    fn states<'a>(t: &'a Trace, tx: &str) -> Vec<(u64, &'a str, &'a str)> {
        t.events()
            .iter()
            .filter_map(|e| {
                let (key, from, to) = state_change(&e.payload)?;
                (key == tx).then_some((e.t.as_millis(), from, to))
            })
            .collect()
    }

    /// `(time, from, to)` of each state change of the channel `actor`.
    fn channel<'a>(t: &'a Trace, actor: &str) -> Vec<(u64, &'a str, &'a str)> {
        t.events()
            .iter()
            .filter(|e| e.actor.as_ref().is_some_and(|a| a.as_str() == actor))
            .filter_map(|e| match &e.payload {
                Payload::State(s) => Some((e.t.as_millis(), s.from.as_str(), s.to.as_str())),
                _ => None,
            })
            .collect()
    }

    /// The balance that each transaction reads first.
    fn first_reads(t: &Trace) -> Vec<Value> {
        t.events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::RowInsert(r) if r.table.as_str() == "transactions" => {
                    r.row.get(&slug("read")).cloned()
                }
                _ => None,
            })
            .collect()
    }

    /// The state words that the transaction `tx` moves to, in order.
    fn words<'a>(t: &'a Trace, tx: &str) -> Vec<&'a str> {
        states(t, tx).into_iter().map(|(_, _, to)| to).collect()
    }

    fn markers(t: &Trace) -> Vec<&str> {
        t.events()
            .iter()
            .filter_map(|e| e.annotations.marker.as_ref().map(Slug::as_str))
            .collect()
    }

    fn phases(f: &Finished<State>) -> Vec<Phase> {
        f.state.txs().iter().map(Tx::phase).collect()
    }

    fn both_committed(f: &Finished<State>) {
        assert_eq!(phases(f), [Phase::Committed; 2]);
        assert_eq!(f.state.ledger_balance().unwrap(), eur(30_000));
    }

    /// The run ends with both debits in the balance, and it was correct at every step.
    fn assert_safe(f: &Finished<State>, what: &str) {
        assert_eq!(broken(&f.run.trace), BTreeSet::new(), "{what}");
        assert_eq!(f.state.balance().unwrap(), eur(30_000), "{what}");
        both_committed(f);
    }

    /// The run loses one debit: the balance is 500.00 minus the last committed amount.
    fn assert_lost(f: &Finished<State>, what: &str) {
        assert_eq!(
            broken(&f.run.trace),
            BTreeSet::from([BALANCE_MATCHES_LEDGER]),
            "{what}"
        );
        let last = f
            .run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::PostEntry(p) => Some(p.transfer.as_str()),
                _ => None,
            })
            .next_back()
            .unwrap();
        let want = if last == "w-1" { 38_000 } else { 42_000 };
        assert_eq!(f.state.balance().unwrap(), eur(want), "{what}");
        both_committed(f);
        assert!(markers(&f.run.trace).contains(&"lost-update"), "{what}");
    }

    /// `true` if one transaction ends before the other starts.
    fn is_serial(schedule: &str) -> bool {
        let half = schedule.len() / 2;
        schedule == ["a".repeat(half), "b".repeat(half)].concat()
            || schedule == ["b".repeat(half), "a".repeat(half)].concat()
    }

    // ---- The matrix: lost update ------------------------------------------------------------

    /// Both transactions read 500.00 in this schedule, and each writes its own result.
    #[test]
    fn two_transactions_read_500_and_only_read_committed_loses_a_debit() {
        for (isolation, allowed) in LOST_UPDATE_ALLOWED {
            let f = run(isolation, INTERLEAVED);
            assert_eq!(
                first_reads(&f.run.trace),
                [cash(50_000), cash(50_000)],
                "{isolation}"
            );
            if allowed {
                assert_lost(&f, isolation);
            } else {
                assert_safe(&f, isolation);
            }
        }
    }

    #[test]
    fn every_schedule_gives_the_result_of_the_matrix() {
        let all = schedules(&[]);
        assert_eq!(all.len(), 20);
        for (isolation, allowed) in LOST_UPDATE_ALLOWED {
            for s in &all {
                let f = run(isolation, s);
                if allowed && !is_serial(s) {
                    assert_lost(&f, &format!("{isolation} {s}"));
                } else {
                    assert_safe(&f, &format!("{isolation} {s}"));
                }
            }
        }
    }

    /// 1,000 seeds for `isolation`: the seed picks the schedule and nothing else.
    fn seed_loop(isolation: &str, allowed: bool) {
        let mut seen = BTreeSet::new();
        let mut lost = 0;
        for seed in 0..1_000 {
            let r = request(isolation, &[], &[pair(0, None)], seed);
            let f = model::run(&BalanceIsolation, &r).unwrap();
            let schedule = f.run.faults.schedule.as_ref().unwrap().to_text();
            let what = format!("{isolation} seed {seed} {schedule}");
            if allowed && !is_serial(&schedule) {
                lost += 1;
                assert_lost(&f, &what);
            } else {
                assert_safe(&f, &what);
            }
            seen.insert(schedule);
        }
        assert_eq!(seen.len(), 20, "{isolation}: every schedule comes up");
        assert_eq!(lost > 0, allowed, "{isolation}");
    }

    #[test]
    fn a_thousand_seeds_read_committed_loses_updates() {
        seed_loop(RC, true);
    }

    #[test]
    fn a_thousand_seeds_repeatable_read_locking_is_safe() {
        seed_loop(RR, false);
    }

    #[test]
    fn a_thousand_seeds_snapshot_is_safe() {
        seed_loop(SI, false);
    }

    #[test]
    fn a_thousand_seeds_serializable_locking_is_safe() {
        seed_loop(SER, false);
    }

    #[test]
    fn a_thousand_seeds_serializable_snapshot_is_safe() {
        seed_loop(SSI, false);
    }

    #[test]
    fn one_after_the_other_every_behaviour_is_correct_and_free() {
        for isolation in ALL {
            let f = serial(isolation);
            assert_safe(&f, isolation);
            for tx in ["w-1", "w-2"] {
                assert_eq!(words(&f.run.trace, tx), ["processing", "committed"]);
            }
            // The app sends w-1 at 0 ms. Online banking sends w-2 when the app has its reply.
            assert_eq!(states(&f.run.trace, "w-1")[1].0, 40);
            assert_eq!(
                channel(&f.run.trace, "app"),
                [(0, "idle", "waiting"), (60, "waiting", "done")]
            );
            assert_eq!(states(&f.run.trace, "w-2")[0].0, 80);
            assert_eq!(
                channel(&f.run.trace, "online-banking"),
                [(60, "idle", "waiting"), (120, "waiting", "done")]
            );
        }
    }

    // ---- The matrix: write skew on row reads ------------------------------------------------

    /// Two wallets, 300.00 and 200.00, and two withdrawals of 300.00. The combined balance pays
    /// for one.
    fn two_wallets() -> Vec<(&'static str, Value)> {
        vec![
            (WORKLOAD, word("two-wallets")),
            (OPENING, cash(30_000)),
            (OPENING_2, cash(20_000)),
            (AMOUNT_1, cash(30_000)),
            (AMOUNT_2, cash(30_000)),
        ]
    }

    fn skew(isolation: &str, schedule: &str) -> Finished<State> {
        run_with(isolation, &two_wallets(), &[pair(0, Some(schedule))])
    }

    /// The last balance of the `accounts` row `key`.
    fn wallet(t: &Trace, key: &str) -> Value {
        t.events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::RowInsert(r) if r.key.as_str() == key => {
                    r.row.get(&slug("balance")).cloned()
                }
                Payload::RowUpdate(r) if r.key.as_str() == key => r
                    .changes
                    .iter()
                    .find(|c| c.field.as_str() == "balance")
                    .map(|c| c.to.clone()),
                _ => None,
            })
            .next_back()
            .unwrap()
    }

    /// Both withdrawals committed, and the combined balance is 100.00 below zero. The balances
    /// agree with the ledger and the books balance, so no other invariant shows the problem.
    fn assert_skewed(f: &Finished<State>, what: &str) {
        let t = &f.run.trace;
        assert_eq!(broken(t), BTreeSet::from([COMBINED_NOT_NEGATIVE]), "{what}");
        assert_eq!(phases(f), [Phase::Committed; 2], "{what}");
        assert_eq!(wallet(t, "wallet-1"), cash(0), "{what}");
        assert_eq!(wallet(t, "wallet-2"), cash(-10_000), "{what}");
        assert_eq!(f.state.balance().unwrap(), eur(-10_000), "{what}");
        assert_eq!(f.state.ledger_balance().unwrap(), eur(-10_000), "{what}");
        assert_eq!(results(t), ["done", "done"], "{what}: no error occurs");
        assert!(markers(t).contains(&"write-skew"), "{what}");
        assert!(!markers(t).contains(&"lost-update"), "{what}");
    }

    /// One withdrawal committed and the other was rejected, and every step was correct.
    fn assert_no_skew(f: &Finished<State>, what: &str) {
        let t = &f.run.trace;
        assert_eq!(broken(t), BTreeSet::new(), "{what}");
        let (one, two) = match phases(f)[..] {
            [Phase::Committed, Phase::Rejected] => (0, 20_000),
            [Phase::Rejected, Phase::Committed] => (30_000, -10_000),
            ref other => unreachable!("{what}: {other:?}"),
        };
        assert_eq!(wallet(t, "wallet-1"), cash(one), "{what}");
        assert_eq!(wallet(t, "wallet-2"), cash(two), "{what}");
        assert_eq!(f.state.balance().unwrap(), eur(20_000), "{what}");
        assert_eq!(f.state.ledger_balance().unwrap(), eur(20_000), "{what}");
        assert!(!markers(t).contains(&"write-skew"), "{what}");
    }

    /// Both transactions read 500.00 in this schedule, and each updates a different row.
    #[test]
    fn two_transactions_check_500_and_two_behaviours_go_below_zero() {
        for (isolation, allowed) in WRITE_SKEW_ALLOWED {
            let f = skew(isolation, INTERLEAVED);
            assert_eq!(
                first_reads(&f.run.trace),
                [cash(50_000), cash(50_000)],
                "{isolation}"
            );
            if allowed {
                assert_skewed(&f, isolation);
            } else {
                assert_no_skew(&f, isolation);
            }
        }
    }

    #[test]
    fn every_schedule_gives_the_write_skew_result_of_the_matrix() {
        let all = schedules(&two_wallets());
        assert_eq!(all.len(), 20);
        for (isolation, allowed) in WRITE_SKEW_ALLOWED {
            for s in &all {
                let f = skew(isolation, s);
                if allowed && !is_serial(s) {
                    assert_skewed(&f, &format!("{isolation} {s}"));
                } else {
                    assert_no_skew(&f, &format!("{isolation} {s}"));
                }
            }
        }
    }

    /// 1,000 seeds for `isolation`: the seed picks the schedule and nothing else.
    fn skew_seed_loop(isolation: &str, allowed: bool) {
        let mut seen = BTreeSet::new();
        let mut skewed = 0;
        for seed in 0..1_000 {
            let r = request(isolation, &two_wallets(), &[pair(0, None)], seed);
            let f = model::run(&BalanceIsolation, &r).unwrap();
            let schedule = f.run.faults.schedule.as_ref().unwrap().to_text();
            let what = format!("{isolation} seed {seed} {schedule}");
            if allowed && !is_serial(&schedule) {
                skewed += 1;
                assert_skewed(&f, &what);
            } else {
                assert_no_skew(&f, &what);
            }
            seen.insert(schedule);
        }
        assert_eq!(seen.len(), 20, "{isolation}: every schedule comes up");
        assert_eq!(skewed > 0, allowed, "{isolation}");
    }

    #[test]
    fn a_thousand_seeds_read_committed_allows_write_skew() {
        skew_seed_loop(RC, true);
    }

    #[test]
    fn a_thousand_seeds_repeatable_read_locking_prevents_write_skew() {
        skew_seed_loop(RR, false);
    }

    #[test]
    fn a_thousand_seeds_snapshot_allows_write_skew() {
        skew_seed_loop(SI, true);
    }

    #[test]
    fn a_thousand_seeds_serializable_locking_prevents_write_skew() {
        skew_seed_loop(SER, false);
    }

    #[test]
    fn a_thousand_seeds_serializable_snapshot_prevents_write_skew() {
        skew_seed_loop(SSI, false);
    }

    /// With no fault, `w-2` reads after `w-1` commits and rejects its withdrawal.
    #[test]
    fn one_after_the_other_no_behaviour_goes_below_zero() {
        for isolation in ALL {
            let f = run_with(isolation, &two_wallets(), &[]);
            assert_no_skew(&f, isolation);
            assert_eq!(words(&f.run.trace, "w-1"), ["processing", "committed"]);
            assert_eq!(words(&f.run.trace, "w-2"), ["processing", "rejected"]);
        }
    }

    /// What each behaviour does with the same schedule: nothing, a deadlock, or a refused commit.
    #[test]
    fn the_cost_of_each_behaviour_is_in_the_trace() {
        let free: &[&str] = &["processing", "committed"];
        let retried: &[&str] = &["processing", "aborted", "retrying", "rejected"];
        let victim: &[&str] = &["processing", "blocked", "aborted", "retrying", "rejected"];
        let waited: &[&str] = &["processing", "blocked", "processing", "committed"];
        for (isolation, one, two, marker) in [
            (RC, free, free, None),
            (SI, free, free, None),
            (RR, waited, victim, Some("deadlock")),
            (SER, waited, victim, Some("deadlock")),
            (SSI, free, retried, Some("serialization-failure")),
        ] {
            let f = skew(isolation, INTERLEAVED);
            let t = &f.run.trace;
            assert_eq!(words(t, "w-1"), one, "{isolation}");
            assert_eq!(words(t, "w-2"), two, "{isolation}");
            let causes = ["deadlock", "write-conflict", "serialization-failure"];
            let seen = markers(t).into_iter().find(|m| causes.contains(m));
            assert_eq!(seen, marker, "{isolation}");
            // The retry reads what is left after the other withdrawal.
            let left = if marker.is_some() { 20_000 } else { 50_000 };
            assert_eq!(f.state.txs()[1].read(), Some(eur(left)), "{isolation}");
        }
    }

    /// If the combined balance pays for both withdrawals, both complete with every behaviour.
    /// `serializable-snapshot` and the locking behaviours still abort one: the cost comes with
    /// the conflict, not with the damage.
    #[test]
    fn enough_money_for_both_commits_both() {
        let mut params = two_wallets();
        params[1] = (OPENING, cash(50_000));
        for isolation in ALL {
            for s in schedules(&params) {
                let f = run_with(isolation, &params, &[pair(0, Some(&s))]);
                let what = format!("{isolation} {s}");
                assert_eq!(broken(&f.run.trace), BTreeSet::new(), "{what}");
                assert_eq!(phases(&f), [Phase::Committed; 2], "{what}");
                assert_eq!(f.state.balance().unwrap(), eur(10_000), "{what}");
            }
        }
        let f = run_with(SSI, &params, &[pair(0, Some(INTERLEAVED))]);
        assert_eq!(f.state.txs()[1].attempt(), 2);
    }

    /// A combined balance of exactly zero is allowed.
    #[test]
    fn the_combined_balance_can_be_zero() {
        let mut params = two_wallets();
        params[4] = (AMOUNT_2, cash(20_000));
        let f = run_with(SER, &params, &[pair(0, Some(INTERLEAVED))]);
        assert_eq!(broken(&f.run.trace), BTreeSet::new());
        assert_eq!(phases(&f), [Phase::Committed; 2]);
        assert_eq!(f.state.balance().unwrap(), eur(0));
        assert!(!markers(&f.run.trace).contains(&"write-skew"));
    }

    /// The statement checks both wallets but locks only the one that it writes. Thus it stops a
    /// lost update and does not stop a write skew.
    #[test]
    fn a_conditional_update_does_not_prevent_write_skew() {
        let mut params = two_wallets();
        params.push((UPDATE, word("conditional")));
        let all = schedules(&params);
        assert_eq!(all.len(), 6);
        for (isolation, allowed) in WRITE_SKEW_ALLOWED {
            for s in &all {
                let f = run_with(isolation, &params, &[pair(0, Some(s))]);
                let what = format!("{isolation} {s}");
                if allowed && !is_serial(s) {
                    assert_skewed(&f, &what);
                } else {
                    assert_no_skew(&f, &what);
                }
            }
        }
    }

    /// The pair can start while w-1 runs, or after both ended.
    #[test]
    fn a_late_pair_does_not_give_a_write_skew() {
        for isolation in [RR, SER, SSI] {
            for at in 0..80 {
                for s in schedules(&two_wallets()) {
                    let f = run_with(isolation, &two_wallets(), &[pair(at, Some(&s))]);
                    assert_no_skew(&f, &format!("{isolation} {s} at {at}"));
                }
            }
        }
    }

    // ---- The deadlock victim ----------------------------------------------------------------

    /// In every schedule of both workloads, the victim is the transaction that started last. It
    /// is not always the one that closes the cycle. The other transaction commits.
    #[test]
    fn the_deadlock_victim_is_the_transaction_that_started_last() {
        let mut closed_by = BTreeSet::new();
        for isolation in LOCKING {
            for params in [vec![], two_wallets()] {
                for s in schedules(&params) {
                    let f = run_with(isolation, &params, &[pair(0, Some(&s))]);
                    let t = &f.run.trace;
                    if !markers(t).contains(&"deadlock") {
                        continue;
                    }
                    let what = format!("{isolation} {s}");
                    let (victim, other) = if s.starts_with('a') {
                        ("w-2", "w-1")
                    } else {
                        ("w-1", "w-2")
                    };
                    assert!(words(t, victim).contains(&"aborted"), "{what}");
                    assert!(!words(t, other).contains(&"aborted"), "{what}");
                    assert_eq!(words(t, other).last(), Some(&"committed"), "{what}");
                    // The last to wait before the abort closed the cycle.
                    let closer = t
                        .events()
                        .iter()
                        .take_while(|e| !is_change(&e.payload, "aborted"))
                        .filter(|e| is_change(&e.payload, "blocked"))
                        .last()
                        .and_then(|e| state_change(&e.payload))
                        .unwrap();
                    closed_by.insert(closer.0 == victim);
                }
            }
        }
        assert_eq!(closed_by, BTreeSet::from([false, true]));
    }

    fn is_change(p: &Payload, to: &str) -> bool {
        state_change(p).is_some_and(|(_, _, word)| word == to)
    }

    /// The same seed gives the same victim, and each transaction is the victim for some seeds.
    #[test]
    fn the_seed_gives_the_deadlock_victim() {
        for isolation in LOCKING {
            for params in [vec![], two_wallets()] {
                let mut victims = BTreeSet::new();
                for seed in 0..100 {
                    let r = request(isolation, &params, &[pair(0, None)], seed);
                    let victim = |f: &Finished<State>| {
                        ["w-1", "w-2"]
                            .into_iter()
                            .find(|tx| words(&f.run.trace, tx).contains(&"aborted"))
                    };
                    let first = victim(&model::run(&BalanceIsolation, &r).unwrap());
                    let again = victim(&model::run(&BalanceIsolation, &r).unwrap());
                    assert_eq!(first, again, "{isolation} seed {seed}");
                    victims.extend(first);
                }
                assert_eq!(victims, BTreeSet::from(["w-1", "w-2"]), "{isolation}");
            }
        }
    }

    // ---- The cost: wait, abort, retry -------------------------------------------------------

    /// w-2 waits for the write lock, then writes the result of its old read.
    #[test]
    fn read_committed_waits_for_the_write_lock_and_still_loses_the_update() {
        let f = run(RC, INTERLEAVED);
        assert_eq!(words(&f.run.trace, "w-1"), ["processing", "committed"]);
        assert_eq!(
            words(&f.run.trace, "w-2"),
            ["processing", "blocked", "processing", "committed"]
        );
        assert_eq!(f.state.txs()[1].attempt(), 1);
    }

    #[test]
    fn locking_reads_deadlock_and_the_last_to_start_is_the_victim() {
        for isolation in LOCKING {
            for (schedule, victim, other) in [("abbaab", "w-2", "w-1"), ("baabab", "w-1", "w-2")] {
                let f = run(isolation, schedule);
                let t = &f.run.trace;
                assert_eq!(
                    words(t, victim),
                    ["processing", "blocked", "aborted", "retrying", "committed"],
                    "{isolation} {schedule}"
                );
                assert_eq!(
                    words(t, other),
                    ["processing", "blocked", "processing", "committed"],
                    "{isolation} {schedule}"
                );
                assert!(markers(t).contains(&"deadlock"));
                assert!(!markers(t).contains(&"write-conflict"));
            }
        }
    }

    /// w-2 reads after w-1 wrote: it waits, then reads the new balance. Nothing aborts.
    #[test]
    fn a_locking_read_waits_for_a_writer_and_reads_the_new_balance() {
        for isolation in LOCKING {
            let f = run(isolation, "aababb");
            assert_eq!(
                words(&f.run.trace, "w-2"),
                ["processing", "blocked", "processing", "committed"]
            );
            assert_eq!(f.state.txs()[1].read(), Some(eur(38_000)));
            assert_eq!(f.state.txs()[1].attempt(), 1);
        }
    }

    #[test]
    fn snapshot_reads_do_not_wait_and_the_second_writer_aborts() {
        for isolation in SNAPSHOT {
            // w-2 writes while w-1 has the lock: it waits, then aborts.
            let waits = run(isolation, INTERLEAVED);
            assert_eq!(
                words(&waits.run.trace, "w-2"),
                ["processing", "blocked", "aborted", "retrying", "committed"]
            );
            // w-2 reads the old version after w-1 wrote, and writes after w-1 committed.
            let late = run(isolation, "aababb");
            assert_eq!(
                words(&late.run.trace, "w-2"),
                ["processing", "aborted", "retrying", "committed"]
            );
            for f in [&waits, &late] {
                assert_eq!(
                    words(&f.run.trace, "w-1"),
                    ["processing", "committed"],
                    "the first writer never waits"
                );
                assert!(markers(&f.run.trace).contains(&"write-conflict"));
                assert!(!markers(&f.run.trace).contains(&"deadlock"));
                assert_eq!(f.state.txs()[1].attempt(), 2);
                assert_eq!(f.state.txs()[1].read(), Some(eur(38_000)));
            }
        }
    }

    #[test]
    fn a_step_that_comes_during_a_wait_is_done_after_it() {
        // w-2 waits from its write; its commit comes due before w-1 commits.
        let f = run_with(RC, &[(STEP_GAP, ms(7))], &[pair(0, Some("ababba"))]);
        let committed = states(&f.run.trace, "w-2").pop().unwrap();
        assert_eq!(committed, (27, "processing", "committed"));
        assert_lost(&f, "ababba");
    }

    #[test]
    fn an_abort_retries_after_the_wait_and_reads_again() {
        let f = run_with(
            SI,
            &[(STEP_GAP, ms(5)), (RETRY_AFTER, ms(100))],
            &[pair(3, Some(INTERLEAVED))],
        );
        assert_eq!(
            states(&f.run.trace, "w-2"),
            [
                (23, "idle", "processing"),
                (23, "processing", "blocked"),
                (23, "blocked", "aborted"),
                (123, "aborted", "retrying"),
                (133, "retrying", "committed"),
            ]
        );
    }

    /// In every schedule: each abort has its reason in the row, and a retry or `failed` after it.
    #[test]
    fn no_abort_is_silent() {
        let mut total = 0;
        for isolation in ALL {
            for (update, max) in [
                ("read-then-write", 1),
                ("read-then-write", 3),
                ("conditional", 1),
                ("conditional", 3),
            ] {
                let params = [(UPDATE, word(update)), (MAX_ATTEMPTS, q(max, "attempts"))];
                for s in schedules(&params) {
                    let f = run_with(isolation, &params, &[pair(0, Some(&s))]);
                    let t = &f.run.trace;
                    let next = if max == 1 { "failed" } else { "retrying" };
                    let mut aborts = 0;
                    for tx in ["w-1", "w-2"] {
                        let w = words(t, tx);
                        for n in (0..w.len()).filter(|n| w[*n] == "aborted") {
                            aborts += 1;
                            assert_eq!(w.get(n + 1), Some(&next), "{isolation} {s}");
                        }
                    }
                    assert_eq!(errors(t), aborts, "{isolation} {s}");
                    assert!(isolation != RC || aborts == 0, "{s}");
                    total += aborts;
                }
            }
        }
        assert!(total > 0);
    }

    /// How many times a row of `withdrawals` gets an error.
    fn errors(t: &Trace) -> usize {
        t.events()
            .iter()
            .filter(|e| match &e.payload {
                Payload::RowInsert(r) => r.row.get(&slug("error")).is_some(),
                Payload::RowUpdate(r) => r
                    .changes
                    .iter()
                    .any(|c| c.field.as_str() == "error" && c.to != Value::Null),
                _ => false,
            })
            .count()
    }

    /// With one attempt, the aborted withdrawal fails. It moves no money and the app knows.
    #[test]
    fn the_last_attempt_fails_and_moves_no_money() {
        for isolation in [RR, SI, SER, SSI] {
            let f = run_with(
                isolation,
                &[(MAX_ATTEMPTS, q(1, "attempts"))],
                &[pair(0, Some(INTERLEAVED))],
            );
            assert_eq!(phases(&f), [Phase::Committed, Phase::Failed], "{isolation}");
            assert_eq!(broken(&f.run.trace), BTreeSet::new());
            assert_eq!(f.state.balance().unwrap(), eur(38_000));
            // The deadlock victim fails before w-1 can commit; a write conflict comes after.
            let want = if LOCKING.contains(&isolation) {
                ["failed", "done"]
            } else {
                ["done", "failed"]
            };
            assert_eq!(results(&f.run.trace), want, "{isolation}");
        }
    }

    /// The replies that the service sends to the channels, in order.
    fn results(t: &Trace) -> Vec<&str> {
        t.events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Send(s) if s.op.as_str() != "withdraw" => Some(s.op.as_str()),
                _ => None,
            })
            .collect()
    }

    /// The app gets `done` two times while one debit is lost.
    #[test]
    fn a_lost_update_is_silent() {
        let f = run(RC, INTERLEAVED);
        assert_eq!(results(&f.run.trace), ["done", "done"]);
        assert_eq!(markers(&f.run.trace).last(), Some(&"done"));
    }

    // ---- The channels -----------------------------------------------------------------------

    /// `(op, reference)` of each message on `edge`.
    fn messages<'a>(t: &'a Trace, edge: &str) -> Vec<(&'a str, &'a str)> {
        t.events()
            .iter()
            .filter(|e| e.edge.as_ref().is_some_and(|x| x.as_str() == edge))
            .filter_map(|e| match &e.payload {
                Payload::Send(s) => Some((s.op.as_str(), s.reference.as_ref()?.as_str())),
                _ => None,
            })
            .collect()
    }

    /// Each channel sends its own withdrawal one time and gets its own result one time, also when
    /// the transaction starts again.
    #[test]
    fn each_channel_gets_the_result_of_its_own_withdrawal() {
        for (isolation, max, one, two) in [
            (RC, 3, "done", "done"),
            (SSI, 3, "done", "rejected"),
            (SSI, 1, "done", "failed"),
        ] {
            let mut params = two_wallets();
            params.push((MAX_ATTEMPTS, q(max, "attempts")));
            let f = run_with(isolation, &params, &[pair(0, Some(INTERLEAVED))]);
            let t = &f.run.trace;
            assert_eq!(messages(t, "app-to-payments"), [("withdraw", "w-1")]);
            assert_eq!(messages(t, "payments-to-app"), [(one, "w-1")]);
            let web = "online-banking";
            assert_eq!(
                messages(t, "online-banking-to-payments"),
                [("withdraw", "w-2")]
            );
            assert_eq!(messages(t, "payments-to-online-banking"), [(two, "w-2")]);
            for (actor, word) in [("app", one), (web, two)] {
                let seen: Vec<_> = channel(t, actor).into_iter().map(|c| c.2).collect();
                assert_eq!(seen, ["waiting", word], "{isolation} {actor}");
            }
        }
    }

    /// The pair makes the two channels send at one time. No step comes before the two requests.
    #[test]
    fn the_pair_starts_when_the_service_has_both_requests() {
        let f = run(RC, INTERLEAVED);
        let t = &f.run.trace;
        assert_eq!(channel(t, "app")[0].0, 0);
        assert_eq!(channel(t, "online-banking")[0].0, 0);
        for tx in ["w-1", "w-2"] {
            assert_eq!(states(t, tx)[0], (20, "idle", "processing"));
        }
    }

    // ---- The parameters ---------------------------------------------------------------------

    /// The conditional update is one statement, so no behaviour loses it.
    #[test]
    fn a_conditional_update_is_safe_with_every_behaviour() {
        let params = [(UPDATE, word("conditional"))];
        let all = schedules(&params);
        assert_eq!(all.len(), 6);
        for isolation in ALL {
            for s in &all {
                let f = run_with(isolation, &params, &[pair(0, Some(s))]);
                assert_safe(&f, &format!("{isolation} {s}"));
            }
        }
        // Read committed applies it to the new balance after the wait. A snapshot cannot.
        let rc = run_with(RC, &params, &[pair(0, Some("abab"))]);
        assert_eq!(rc.state.txs()[1].attempt(), 1);
        let si = run_with(SI, &params, &[pair(0, Some("abab"))]);
        assert_eq!(si.state.txs()[1].attempt(), 2);
    }

    /// 500.00 pays for one of two withdrawals of 300.00, not for both.
    #[test]
    fn a_balance_that_is_too_low_rejects_the_withdrawal() {
        for isolation in ALL {
            for update in ["read-then-write", "conditional"] {
                let params = [
                    (AMOUNT_1, cash(30_000)),
                    (AMOUNT_2, cash(30_000)),
                    (UPDATE, word(update)),
                ];
                let f = run_with(isolation, &params, &[]);
                assert_eq!(phases(&f), [Phase::Committed, Phase::Rejected]);
                assert_eq!(f.state.balance().unwrap(), eur(20_000));
                assert_eq!(broken(&f.run.trace), BTreeSet::new());
                assert_eq!(results(&f.run.trace), ["done", "rejected"]);
            }
        }
        // The exact balance is enough.
        let exact = [(OPENING, cash(20_000))];
        assert_eq!(run_with(RC, &exact, &[]).state.balance().unwrap(), eur(0));
    }

    /// A rejected withdrawal gives its lock to the transaction that waits.
    #[test]
    fn a_reject_releases_the_lock() {
        let params = [(AMOUNT_1, cash(60_000))];
        for isolation in ALL {
            for s in schedules(&[]) {
                let f = run_with(isolation, &params, &[pair(0, Some(&s))]);
                assert_eq!(
                    phases(&f),
                    [Phase::Rejected, Phase::Committed],
                    "{isolation} {s}"
                );
                assert_eq!(f.state.balance().unwrap(), eur(42_000));
            }
        }
    }

    /// P1-59 uses these two. They change nothing in the workloads of today.
    #[test]
    fn lock_order_and_limit_counter_change_nothing_here() {
        for isolation in ALL {
            for params in [vec![], two_wallets()] {
                let mut more = params.clone();
                more.push((LOCK_ORDER, word("by-account")));
                more.push((LIMIT_COUNTER, word("atomic")));
                let faults = [pair(0, Some(INTERLEAVED))];
                let base = run_with(isolation, &params, &faults);
                let set = run_with(isolation, &more, &faults);
                assert_eq!(base.run.trace.events(), set.run.trace.events());
            }
        }
    }

    #[test]
    fn two_currencies_are_refused() {
        let php =
            Value::Money(Money::from_minor(8_000, Currency::from_code("PHP").unwrap()).to_wire());
        for name in [AMOUNT_1, AMOUNT_2] {
            let r = request(RC, &[(name, php.clone())], &[], 7);
            assert_eq!(
                model::run(&BalanceIsolation, &r).unwrap_err(),
                Error::CurrencyMismatch
            );
        }
        // One wallet does not use the second balance.
        let r = request(RC, &[(OPENING_2, php.clone())], &[], 7);
        model::run(&BalanceIsolation, &r).unwrap();
        let mut params = two_wallets();
        params[2] = (OPENING_2, php);
        let r = request(RC, &params, &[], 7);
        assert_eq!(
            model::run(&BalanceIsolation, &r).unwrap_err(),
            Error::CurrencyMismatch
        );
    }

    #[test]
    fn the_largest_inputs_run_to_the_end() {
        for isolation in ALL {
            let f = run_with(
                isolation,
                &[
                    (OPENING, cash(10_000_000_000_000)),
                    (AMOUNT_1, cash(1_000_000_000_000)),
                    (AMOUNT_2, cash(1_000_000_000_000)),
                    (MAX_ATTEMPTS, q(5, "attempts")),
                    (STEP_GAP, ms(60_000)),
                    (RETRY_AFTER, ms(1)),
                    (LATENCY, ms(60_000)),
                ],
                &[pair(0, Some("ababba"))],
            );
            assert_eq!(phases(&f), [Phase::Committed; 2], "{isolation}");
            let f = run_with(
                isolation,
                &[
                    (WORKLOAD, word("two-wallets")),
                    (OPENING, cash(10_000_000_000_000)),
                    (OPENING_2, cash(10_000_000_000_000)),
                    (AMOUNT_1, cash(1_000_000_000_000)),
                    (AMOUNT_2, cash(1_000_000_000_000)),
                    (MAX_ATTEMPTS, q(5, "attempts")),
                    (STEP_GAP, ms(60_000)),
                    (RETRY_AFTER, ms(1)),
                    (LATENCY, ms(60_000)),
                ],
                &[pair(0, Some("ababba"))],
            );
            assert_eq!(phases(&f), [Phase::Committed; 2], "{isolation}");
        }
    }

    // ---- The schedule -----------------------------------------------------------------------

    /// The pair can start while w-1 runs, or after both ended. The run is still complete.
    #[test]
    fn a_late_pair_continues_the_transactions_that_run() {
        for isolation in [RR, SI, SER, SSI] {
            for at in 0..80 {
                for s in schedules(&[]) {
                    let f = run_with(isolation, &[], &[pair(at, Some(&s))]);
                    assert_safe(&f, &format!("{isolation} {s} at {at}"));
                }
            }
        }
    }

    /// The pair sets the time of every step, also when one transaction ends before the other
    /// starts.
    #[test]
    fn the_pair_places_every_step_that_does_not_wait() {
        for s in ["aaabbb", "bbbaaa"] {
            let f = run_with(SSI, &[], &[pair(5, Some(s))]);
            for tx in ["w-1", "w-2"] {
                assert_eq!(
                    states(&f.run.trace, tx),
                    [(25, "idle", "processing"), (25, "processing", "committed")]
                );
            }
        }
    }

    #[test]
    fn a_schedule_that_does_not_fit_is_refused() {
        for (params, schedule) in [
            (vec![], "abab"),
            (vec![(UPDATE, word("conditional"))], INTERLEAVED),
        ] {
            let r = request(RC, &params, &[pair(0, Some(schedule))], 7);
            assert!(matches!(
                model::run(&BalanceIsolation, &r),
                Err(Error::Fault(_))
            ));
        }
    }

    #[test]
    fn runs_are_deterministic() {
        for isolation in ALL {
            let r = request(isolation, &[], &[pair(0, None)], 42);
            assert_eq!(
                model::run(&BalanceIsolation, &r).unwrap().run,
                model::run(&BalanceIsolation, &r).unwrap().run
            );
        }
    }

    /// With reads by key, the two locking behaviours give the same events in both workloads. The
    /// two snapshot behaviours agree with one wallet. With two wallets they differ in each
    /// schedule that interleaves.
    #[test]
    fn two_behaviours_agree_until_a_read_shows_the_difference() {
        for s in schedules(&[]) {
            let same = |run: fn(&str, &str) -> Finished<State>, [a, b]: [&str; 2]| {
                run(a, &s).run.trace.events() == run(b, &s).run.trace.events()
            };
            assert!(same(run, LOCKING), "{s}");
            assert!(same(run, SNAPSHOT), "{s}");
            assert!(same(skew, LOCKING), "{s}");
            assert_eq!(same(skew, SNAPSHOT), is_serial(&s), "{s}");
        }
    }

    // ---- The lock manager -------------------------------------------------------------------

    #[test]
    fn readers_share_a_row_and_a_writer_waits_for_all_of_them() {
        let mut l = Locks::default();
        assert_eq!(l.request(0, "x", Mode::Shared), Grant::Granted);
        assert_eq!(l.request(1, "x", Mode::Shared), Grant::Granted);
        assert_eq!(l.request(2, "x", Mode::Exclusive), Grant::Waiting);
        assert_eq!(l.request(3, "y", Mode::Exclusive), Grant::Granted);
        assert_eq!(l.waits_for(), BTreeMap::from([(2, BTreeSet::from([0, 1]))]));
        assert_eq!(l.release(0), []);
        assert_eq!(l.release(1), [2]);
        assert_eq!(l.held(2, "x"), Some(Mode::Exclusive));
        assert_eq!(l.held(0, "x"), None);
    }

    #[test]
    fn a_reader_does_not_pass_a_writer_in_the_queue() {
        let mut l = Locks::default();
        assert_eq!(l.request(0, "x", Mode::Shared), Grant::Granted);
        assert_eq!(l.request(4, "x", Mode::Shared), Grant::Granted);
        assert_eq!(l.request(1, "x", Mode::Exclusive), Grant::Waiting);
        assert_eq!(l.request(2, "x", Mode::Shared), Grant::Waiting);
        assert_eq!(l.request(3, "x", Mode::Shared), Grant::Waiting);
        assert_eq!(l.waits_for()[&2], BTreeSet::from([1]));
        // A holder leaves and the writer still waits, so the readers wait too.
        assert_eq!(l.release(4), []);
        assert_eq!(l.release(0), [1]);
        // The two readers get the row together.
        assert_eq!(l.release(1), [2, 3]);
        assert_eq!(l.waits_for(), BTreeMap::new());
    }

    /// The one holder can make its lock stronger although another transaction is in the queue.
    #[test]
    fn a_holder_does_not_wait_for_the_queue() {
        let mut l = Locks::default();
        assert_eq!(l.request(0, "x", Mode::Shared), Grant::Granted);
        assert_eq!(l.request(1, "x", Mode::Exclusive), Grant::Waiting);
        assert_eq!(l.request(0, "x", Mode::Exclusive), Grant::Granted);
        assert_eq!(l.held(0, "x"), Some(Mode::Exclusive));
        // A weaker request keeps the stronger lock.
        assert_eq!(l.request(0, "x", Mode::Shared), Grant::Granted);
        assert_eq!(l.held(0, "x"), Some(Mode::Exclusive));
        assert_eq!(l.deadlock(1), BTreeSet::new());
    }

    #[test]
    fn a_deadlock_is_every_transaction_in_the_cycle() {
        let mut l = Locks::default();
        for (tx, row) in [(0, "x"), (1, "y"), (2, "z")] {
            assert_eq!(l.request(tx, row, Mode::Exclusive), Grant::Granted);
        }
        assert_eq!(l.request(0, "y", Mode::Exclusive), Grant::Waiting);
        assert_eq!(l.request(1, "z", Mode::Exclusive), Grant::Waiting);
        assert_eq!(l.deadlock(1), BTreeSet::new());
        assert_eq!(l.request(2, "x", Mode::Exclusive), Grant::Waiting);
        // tx 3 waits for the cycle and is not in it.
        assert_eq!(l.request(3, "x", Mode::Shared), Grant::Waiting);
        assert_eq!(l.deadlock(2), BTreeSet::from([0, 1, 2]));
        assert_eq!(l.deadlock(3), BTreeSet::new());
        assert_eq!(l.release(2), [1]);
        assert_eq!(l.deadlock(0), BTreeSet::new());
    }

    // ---- The version store ------------------------------------------------------------------

    #[test]
    fn a_snapshot_does_not_see_a_later_commit() {
        let mut v = Versions::default();
        assert_eq!(v.latest("x").unwrap_err(), Error::UnknownRow);
        assert_eq!(v.commit(&[("x", eur(500))]).unwrap(), 1);
        let snapshot = v.snapshot();
        assert_eq!(v.commit(&[("y", eur(1))]).unwrap(), 2);
        assert_eq!(v.commit(&[("x", eur(380))]).unwrap(), 3);
        assert_eq!(v.as_of("x", snapshot).unwrap().balance, eur(500));
        assert_eq!(v.as_of("x", 2).unwrap().number, 1);
        assert_eq!(v.as_of("y", snapshot).unwrap_err(), Error::UnknownRow);
        assert_eq!(v.latest("x").unwrap().balance, eur(380));
        assert_eq!(v.as_of("x", v.snapshot()).unwrap().number, 3);
    }

    #[test]
    fn the_rows_of_one_commit_share_its_number() {
        let mut v = Versions::default();
        assert_eq!(v.commit(&[("x", eur(300)), ("y", eur(200))]).unwrap(), 1);
        assert_eq!(v.commit(&[("y", eur(100))]).unwrap(), 2);
        assert_eq!(v.latest("x").unwrap().number, 1);
        assert_eq!(v.as_of("y", 1).unwrap().balance, eur(200));
    }

    // ---- The read-write dependencies --------------------------------------------------------

    /// Each transaction in `txs` starts with snapshot 1, reads `reads` and writes `writes`.
    fn dependencies(txs: &[(usize, &'static str, &'static str)]) -> Dependencies {
        let mut d = Dependencies::default();
        for (tx, reads, writes) in txs {
            d.begin(*tx, 1);
            d.read(*tx, reads);
            d.write(*tx, writes);
        }
        d
    }

    #[test]
    fn the_second_commit_of_a_write_skew_is_dangerous() {
        let mut d = dependencies(&[(0, "y", "x"), (1, "x", "y")]);
        // Each depends on the other, and no one committed: the first commit is safe.
        assert!(!d.dangerous(0));
        assert!(!d.dangerous(1));
        d.commit(0, 2);
        assert!(d.dangerous(1));
        // The abort removes the attempt. The retry sees the commit, so it is safe.
        d.forget(1);
        assert!(!d.dangerous(1));
        d.begin(1, 2);
        d.read(1, "x");
        d.write(1, "y");
        assert!(!d.dangerous(1));
    }

    #[test]
    fn one_dependency_is_not_dangerous() {
        // tx 1 read what tx 0 changed. No one read what tx 1 changed.
        let mut out = dependencies(&[(0, "z", "x"), (1, "x", "y")]);
        out.commit(0, 2);
        assert!(!out.dangerous(1));
        // tx 0 read what tx 1 changed. tx 1 read a row that no one changed.
        let mut to = dependencies(&[(0, "y", "x"), (1, "z", "y")]);
        to.commit(0, 2);
        assert!(!to.dangerous(1));
        // A transaction does not depend on itself.
        let mut own = dependencies(&[(0, "x", "x")]);
        assert!(!own.dangerous(0));
        own.commit(0, 2);
        assert!(!own.dangerous(0));
    }

    /// Transaction 0 depends on 1, and 1 depends on 2. There is no cycle, but 1 is refused: the
    /// rule is an approximation.
    #[test]
    fn a_dangerous_set_can_have_three_transactions() {
        let mut d = dependencies(&[(0, "y", "w"), (1, "x", "y"), (2, "z", "x")]);
        assert!(!d.dangerous(1));
        d.commit(2, 2);
        assert!(d.dangerous(1));
        assert!(!d.dangerous(0));
    }

    /// tx 1 reads a row that tx 0 changed, and its snapshot shows the change. tx 2 depends on
    /// tx 1. That is one dependency.
    #[test]
    fn a_change_that_the_snapshot_shows_is_not_a_dependency() {
        let mut d = dependencies(&[(0, "z", "x"), (1, "x", "y"), (2, "y", "w")]);
        d.commit(0, 2);
        assert!(d.dangerous(1));
        // A new attempt replaces the attempt before.
        d.begin(1, 2);
        d.read(1, "x");
        d.write(1, "y");
        assert!(!d.dangerous(1));
    }

    /// A transaction that ended before the other started is not concurrent with it.
    #[test]
    fn a_dependency_needs_two_concurrent_transactions() {
        let mut d = dependencies(&[(0, "y", "z")]);
        d.commit(0, 2);
        // tx 1 starts after tx 0. tx 2 is concurrent with tx 1 and commits first.
        d.begin(1, 2);
        d.read(1, "x");
        d.write(1, "y");
        d.begin(2, 2);
        d.write(2, "x");
        d.commit(2, 3);
        assert!(!d.dangerous(1));
        // tx 3 is concurrent and read what tx 1 changes.
        d.begin(3, 3);
        d.read(3, "y");
        assert!(d.dangerous(1));
    }

    // ---- The rest --------------------------------------------------------------------------

    #[test]
    fn every_marker_is_reachable() {
        let runs = [
            run(RC, INTERLEAVED),
            run(SI, INTERLEAVED),
            run_with(
                RR,
                &[(MAX_ATTEMPTS, q(1, "attempts"))],
                &[pair(0, Some(INTERLEAVED))],
            ),
            run_with(RC, &[(AMOUNT_1, cash(60_000))], &[]),
            skew(SI, INTERLEAVED),
            skew(SSI, INTERLEAVED),
        ];
        let seen: BTreeSet<&str> = runs.iter().flat_map(|f| markers(&f.run.trace)).collect();
        let declared: BTreeSet<&str> = MARKERS.iter().copied().collect();
        assert_eq!(seen, declared);
    }

    #[test]
    fn the_registry_finds_the_model() {
        let m = sim_models::find(ID).unwrap();
        assert_eq!(m.info().markers, MARKERS);
    }

    // ---- Snapshots -------------------------------------------------------------------------

    /// One line per event: the snapshot form.
    fn render(t: &Trace) -> String {
        let mut out = String::new();
        for e in t.events() {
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
    fn snapshot_one_after_the_other() {
        insta::assert_snapshot!(render(&serial(SSI).run.trace));
    }

    #[test]
    fn snapshot_read_committed() {
        insta::assert_snapshot!(render(&run(RC, INTERLEAVED).run.trace));
    }

    #[test]
    fn snapshot_repeatable_read_locking() {
        insta::assert_snapshot!(render(&run(RR, INTERLEAVED).run.trace));
    }

    #[test]
    fn snapshot_snapshot_isolation() {
        insta::assert_snapshot!(render(&run(SI, INTERLEAVED).run.trace));
    }

    #[test]
    fn snapshot_serializable_locking() {
        insta::assert_snapshot!(render(&run(SER, INTERLEAVED).run.trace));
    }

    #[test]
    fn snapshot_serializable_snapshot() {
        insta::assert_snapshot!(render(&run(SSI, INTERLEAVED).run.trace));
    }

    #[test]
    fn snapshot_write_skew_read_committed() {
        insta::assert_snapshot!(render(&skew(RC, INTERLEAVED).run.trace));
    }

    #[test]
    fn snapshot_write_skew_repeatable_read_locking() {
        insta::assert_snapshot!(render(&skew(RR, INTERLEAVED).run.trace));
    }

    #[test]
    fn snapshot_write_skew_snapshot_isolation() {
        insta::assert_snapshot!(render(&skew(SI, INTERLEAVED).run.trace));
    }

    #[test]
    fn snapshot_write_skew_serializable_locking() {
        insta::assert_snapshot!(render(&skew(SER, INTERLEAVED).run.trace));
    }

    #[test]
    fn snapshot_write_skew_serializable_snapshot() {
        insta::assert_snapshot!(render(&skew(SSI, INTERLEAVED).run.trace));
    }
}
