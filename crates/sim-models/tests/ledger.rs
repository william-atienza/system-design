//! The ledger model (P1-03): the naive single-entry design loses money when the service
//! crashes between the debit and the credit, and the double-entry design holds under the same
//! fault and seed; the one-transaction design survives the crash too, but commits wrong
//! balances from a defect and keeps no record of the transfer; the double-entry design refuses
//! an unbalanced posting set with a typed error and posts nothing; the ledger component's checks, balances and chart behave as
//! documented; every marker is reachable; runs are deterministic. Snapshots (`insta`) pin a
//! balanced transfer, the crash after the first commit in every design, and the unbalanced set
//! in every design. Snapshot money is written as a minor-unit string and a currency code,
//! never a number.
//!
//! Every test sits in module `ledger`, so `cargo test -p sim-models ledger` selects them all.
#![cfg(feature = "module-b")]
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    reason = "test code: a failure should stop the test"
)]

mod ledger {
    use std::collections::BTreeSet;
    use std::fmt::Write as _;

    use sim_core::model::{self, Finished, Request};
    use sim_core::trace::{
        CurrencyCode, FaultEcho, Fields, InvariantPayload, InvariantStatus, Payload, Quantity,
        Side, Value, WireMoney,
    };
    use sim_core::{ActorId, Currency, Error, Money, Rng, Slug, Text, Trace};
    use sim_models::ledger::{
        ACCOUNTS, AMOUNT, Account, AccountSpec, AccountType, Chart, FEE, FEE_LEG, LATENCY, Ledger,
        LedgerError, LedgerModel, Leg, MARKERS, MAX_LEGS, OPENING, State, TotalConserved, VARIANT,
        Variant,
    };

    const SEED: u64 = 7;
    const SINGLE: &str = "single-entry";
    const ATOMIC: &str = "one-transaction";
    const DOUBLE: &str = "double-entry";
    const DEC: &str = "debits-equal-credits";
    const CONSERVED: &str = TotalConserved::ID;

    fn slug(s: &str) -> Slug {
        Slug::new(s).unwrap()
    }

    fn word(s: &str) -> Value {
        Value::Text(Text::new(s).unwrap())
    }

    fn eur() -> Currency {
        Currency::from_code("EUR").unwrap()
    }

    fn money(minor: i128) -> Money {
        Money::from_minor(minor, eur())
    }

    fn wire(minor: i128, code: &str) -> Value {
        Value::Money(WireMoney::new(minor, CurrencyCode::new(code).unwrap()))
    }

    fn commits(n: i128) -> Value {
        Value::Quantity(Quantity {
            qty: n,
            unit: slug("commits"),
        })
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

    /// The lesson's story (MF-20): the transfers service crashes after its first commit.
    fn crash_after(nth: i128) -> FaultEcho {
        fault(
            "crash",
            "crash-after-commit",
            "transfers",
            &[("nth", commits(nth))],
        )
    }

    fn crash_before(nth: i128) -> FaultEcho {
        fault(
            "crash",
            "crash-before-commit",
            "transfers",
            &[("nth", commits(nth))],
        )
    }

    /// A 1.00 EUR fee whose credit leg the posting code forgets.
    fn fee_leg_missing() -> Vec<(&'static str, Value)> {
        vec![(FEE, wire(100, "EUR")), (FEE_LEG, word("missing"))]
    }

    fn request(
        variant: &str,
        seed: u64,
        faults: &[FaultEcho],
        params: &[(&str, Value)],
    ) -> Request {
        let mut r = Request::new(slug("test"), seed);
        r.params.insert(slug(VARIANT), word(variant)).unwrap();
        for (k, v) in params {
            r.params.insert(slug(k), v.clone()).unwrap();
        }
        for f in faults {
            r.faults.push(f.clone()).unwrap();
        }
        r
    }

    fn try_run(
        variant: &str,
        faults: &[FaultEcho],
        params: &[(&str, Value)],
    ) -> Result<Finished<State>, Error> {
        model::run(&LedgerModel, &request(variant, SEED, faults, params))
    }

    fn run_with(variant: &str, faults: &[FaultEcho], params: &[(&str, Value)]) -> Finished<State> {
        try_run(variant, faults, params).unwrap()
    }

    fn run(variant: &str, faults: &[FaultEcho]) -> Finished<State> {
        run_with(variant, faults, &[])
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

    fn holds_throughout(f: &Finished<State>) {
        for id in [DEC, CONSERVED] {
            let all = checks(&f.run.trace, id);
            assert_ne!(all.len(), 0);
            assert!(
                all.iter().all(|p| p.status == InvariantStatus::Holds),
                "{id} broke"
            );
        }
    }

    fn markers(t: &Trace) -> Vec<&str> {
        t.events()
            .iter()
            .filter_map(|e| e.annotations.marker.as_ref().map(Slug::as_str))
            .collect()
    }

    /// The `post-entry` lines of transfer `tr-1`, as (entry, account, side, minor).
    fn transfer_lines(t: &Trace) -> Vec<(String, String, Side, i128)> {
        t.events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::PostEntry(p) if p.transfer.as_str() == "tr-1" => Some((
                    p.entry.as_str().to_owned(),
                    p.account.as_str().to_owned(),
                    p.side,
                    p.amount.minor,
                )),
                _ => None,
            })
            .collect()
    }

    fn row_events(t: &Trace) -> usize {
        t.events()
            .iter()
            .filter(|e| matches!(e.payload, Payload::RowInsert(_) | Payload::RowUpdate(_)))
            .count()
    }

    fn derived(f: &Finished<State>, account: &str) -> Money {
        f.state.ledger().balance(account).unwrap().unwrap()
    }

    fn assert_money(p: &InvariantPayload, measured: i128, expected: i128, discrepancy: i128) {
        let m = |minor| sim_core::trace::Amount::Money(WireMoney::new(minor, eur().code()));
        assert_eq!(p.measured, m(measured), "measured");
        assert_eq!(p.expected, m(expected), "expected");
        assert_eq!(p.discrepancy, m(discrepancy), "discrepancy");
    }

    // ---- The three designs -----------------------------------------------------------------

    #[test]
    fn balanced_transfer_holds_and_derives_balances() {
        let f = run(DOUBLE, &[]);
        holds_throughout(&f);
        assert_eq!(
            transfer_lines(&f.run.trace),
            vec![
                ("e2".to_owned(), "wallet-a".to_owned(), Side::Dr, 12_000),
                ("e2".to_owned(), "wallet-b".to_owned(), Side::Cr, 12_000),
            ]
        );
        assert_eq!(derived(&f, "wallet-a"), money(38_000));
        assert_eq!(derived(&f, "wallet-b"), money(12_000));
        assert_eq!(derived(&f, "settlement-bank"), money(50_000));
        assert_eq!(derived(&f, "fee-income"), money(0));
        assert_money(last_check(&f.run.trace, CONSERVED), 50_000, 50_000, 0);
        assert_money(last_check(&f.run.trace, DEC), 62_000, 62_000, 0);
        assert_eq!(f.state.app_state(), "done");
        // No stored balance is touched in the fixed design.
        assert_eq!(row_events(&f.run.trace), 0);
        assert!(f.state.balances().is_empty());
    }

    #[test]
    fn transfer_entry_is_one_concurrent_group() {
        let f = run(DOUBLE, &[]);
        let groups: Vec<_> = f
            .run
            .trace
            .events()
            .iter()
            .filter(
                |e| matches!(&e.payload, Payload::PostEntry(p) if p.transfer.as_str() == "tr-1"),
            )
            .map(|e| e.annotations.concurrent.clone())
            .collect();
        assert_eq!(groups, vec![Some(slug("entry-e2")); 2]);
    }

    #[test]
    fn single_entry_without_fault_holds() {
        let f = run(SINGLE, &[]);
        holds_throughout(&f);
        assert_eq!(f.state.stored_balance("wallet-a"), Some(money(38_000)));
        assert_eq!(f.state.stored_balance("wallet-b"), Some(money(12_000)));
        assert_eq!(f.state.app_state(), "done");
        // Two single-line entries: no counter-leg on either.
        assert_eq!(
            transfer_lines(&f.run.trace),
            vec![
                ("e2".to_owned(), "wallet-a".to_owned(), Side::Dr, 12_000),
                ("e3".to_owned(), "wallet-b".to_owned(), Side::Cr, 12_000),
            ]
        );
    }

    #[test]
    fn single_entry_crash_between_debit_and_credit_loses_money() {
        let f = run(SINGLE, &[crash_after(1)]);
        // Wallet A was debited, wallet B never credited.
        assert_eq!(f.state.stored_balance("wallet-a"), Some(money(38_000)));
        assert_eq!(f.state.stored_balance("wallet-b"), Some(money(0)));
        let conserved = last_check(&f.run.trace, CONSERVED);
        assert_eq!(conserved.status, InvariantStatus::Violated);
        // The discrepancy is money: 120.00 EUR vanished.
        assert_money(conserved, 38_000, 50_000, -12_000);
        let dec = last_check(&f.run.trace, DEC);
        assert_eq!(dec.status, InvariantStatus::Violated);
        assert_money(dec, 62_000, 50_000, 12_000);
        assert_eq!(f.state.app_state(), "waiting");
        assert!(markers(&f.run.trace).contains(&"service-crashed"));
        assert_eq!(f.run.faults.outcomes[0].effects, 1);
    }

    #[test]
    fn double_entry_holds_under_the_same_crash() {
        let f = run(DOUBLE, &[crash_after(1)]);
        holds_throughout(&f);
        assert_eq!(transfer_lines(&f.run.trace).len(), 2);
        assert_eq!(derived(&f, "wallet-b"), money(12_000));
        assert_eq!(f.state.app_state(), "waiting");
        assert!(markers(&f.run.trace).contains(&"service-crashed"));
    }

    #[test]
    fn crash_before_the_first_commit_writes_nothing() {
        for variant in [SINGLE, ATOMIC, DOUBLE] {
            let f = run(variant, &[crash_before(1)]);
            holds_throughout(&f);
            assert_eq!(transfer_lines(&f.run.trace), vec![], "{variant}");
        }
    }

    #[test]
    fn single_entry_crash_before_the_credit_loses_money() {
        let f = run(SINGLE, &[crash_before(2)]);
        assert_money(last_check(&f.run.trace, CONSERVED), 38_000, 50_000, -12_000);
    }

    #[test]
    fn double_entry_rejects_an_unbalanced_posting_set() {
        let f = run_with(DOUBLE, &[], &fee_leg_missing());
        assert_eq!(
            f.state.rejection(),
            Some(&LedgerError::Unbalanced {
                currency: eur(),
                debits: money(12_100),
                credits: money(12_000),
            })
        );
        assert_eq!(
            f.state.rejection().unwrap().discrepancy().unwrap(),
            Some(money(100))
        );
        assert_eq!(transfer_lines(&f.run.trace), vec![]);
        holds_throughout(&f);
        assert_eq!(f.state.service_state(), "rejected");
        assert_eq!(f.state.app_state(), "rejected");
    }

    #[test]
    fn single_entry_writes_an_unbalanced_set_and_loses_the_fee() {
        let f = run_with(SINGLE, &[], &fee_leg_missing());
        assert_money(last_check(&f.run.trace, CONSERVED), 49_900, 50_000, -100);
        assert_money(last_check(&f.run.trace, DEC), 62_100, 62_000, 100);
    }

    /// The `row-update` events, as (key, marker, group).
    fn updates(t: &Trace) -> Vec<(String, Option<String>, Option<String>)> {
        let text = |s: &Option<Slug>| s.as_ref().map(|s| s.as_str().to_owned());
        t.events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::RowUpdate(p) => Some((
                    p.key.as_str().to_owned(),
                    text(&e.annotations.marker),
                    text(&e.annotations.concurrent),
                )),
                _ => None,
            })
            .collect()
    }

    /// The stored balances of wallet A, wallet B and the fee account, in minor units.
    fn stored(f: &Finished<State>) -> [i128; 3] {
        ["wallet-a", "wallet-b", "fee-income"].map(|a| f.state.stored_balance(a).unwrap().minor())
    }

    #[test]
    fn one_transaction_writes_every_balance_in_one_commit() {
        let f = run(ATOMIC, &[]);
        holds_throughout(&f);
        assert_eq!(stored(&f), [38_000, 12_000, 0]);
        let group = Some("commit-tr-1".to_owned());
        assert_eq!(
            updates(&f.run.trace),
            vec![
                (
                    "wallet-a".to_owned(),
                    Some("balances-written".to_owned()),
                    group.clone()
                ),
                ("wallet-b".to_owned(), None, group),
            ]
        );
        assert_eq!(f.state.app_state(), "done");
    }

    #[test]
    fn one_transaction_crash_applies_both_writes_or_neither() {
        // After the commit: both balances are in. Before it: both are rolled back.
        for (crash, balances, writes) in [
            (crash_after(1), [38_000, 12_000, 0], 2),
            (crash_before(1), [50_000, 0, 0], 0),
        ] {
            let f = run(ATOMIC, &[crash]);
            holds_throughout(&f);
            assert_eq!(stored(&f), balances);
            assert_eq!(updates(&f.run.trace).len(), writes);
            assert_money(last_check(&f.run.trace, CONSERVED), 50_000, 50_000, 0);
            assert_eq!(f.state.app_state(), "waiting");
            assert!(markers(&f.run.trace).contains(&"service-crashed"));
            assert_eq!(f.run.faults.outcomes[0].effects, 1);
        }
    }

    #[test]
    fn one_transaction_has_one_commit_point() {
        // No second commit exists, so a crash aimed at it never strikes.
        for crash in [crash_after(2), crash_before(2)] {
            let f = run(ATOMIC, &[crash]);
            assert_eq!(f.run.faults.outcomes[0].effects, 0);
            assert_eq!(f.state.app_state(), "done");
        }
    }

    #[test]
    fn one_transaction_commits_a_defect_and_keeps_no_record_of_it() {
        let f = run_with(ATOMIC, &[], &fee_leg_missing());
        assert_eq!(stored(&f), [37_900, 12_000, 0]);
        let conserved = last_check(&f.run.trace, CONSERVED);
        assert_eq!(conserved.status, InvariantStatus::Violated);
        assert_money(conserved, 49_900, 50_000, -100);
        // The customer is told that all is well.
        assert_eq!(f.state.app_state(), "done");
        assert_eq!(f.state.rejection(), None);
        // No journal, so there is nothing for "debits equal credits" to check.
        assert_eq!(f.state.ledger().lines(), []);
        assert_money(last_check(&f.run.trace, DEC), 0, 0, 0);
        // Each row holds an account's balance and nothing else: no row names the transfer.
        let rows: Vec<(&str, Vec<&str>)> = f
            .state
            .balances()
            .rows()
            .map(|(k, row)| (k.as_str(), row.iter().map(|(f, _)| f.as_str()).collect()))
            .collect();
        assert_eq!(
            rows,
            vec![
                ("wallet-a", vec!["balance"]),
                ("wallet-b", vec!["balance"]),
                ("fee-income", vec!["balance"]),
            ]
        );
    }

    /// Over random amounts, fees, openings and one crash at a random commit point: the
    /// one-transaction design holds the total whenever the set it is given balances, is off by
    /// exactly the missing fee when it commits a set that does not, and never posts an entry.
    /// The double-entry design always holds.
    #[test]
    fn property_a_crash_never_splits_one_transaction() {
        for case in 0..1_000 {
            let mut rng = Rng::from_seed(0x1ed9_0000 ^ case);
            let mut minor = |lo, hi| i128::from(rng.between(lo, hi).unwrap());
            let fee = minor(0, 500);
            let missing = minor(0, 1) == 1;
            let nth = minor(1, 3);
            let crash = minor(0, 2);
            let params = [
                (AMOUNT, wire(minor(1, 100_000), "EUR")),
                (OPENING, wire(minor(0, 200_000), "EUR")),
                (FEE, wire(fee, "EUR")),
                (FEE_LEG, word(if missing { "missing" } else { "present" })),
            ];
            let faults = match crash {
                0 => vec![],
                1 => vec![crash_before(nth)],
                _ => vec![crash_after(nth)],
            };
            holds_throughout(&run_with(DOUBLE, &faults, &params));

            let f = run_with(ATOMIC, &faults, &params);
            let rolled_back = crash == 1 && nth == 1;
            let lost = if missing && !rolled_back { fee } else { 0 };
            let legs = f.state.legs().unwrap().len();
            let writes = updates(&f.run.trace).len();
            assert_eq!(writes, if rolled_back { 0 } else { legs }, "case {case}");
            let check = last_check(&f.run.trace, CONSERVED);
            let expected = sim_core::trace::Amount::Money(WireMoney::new(-lost, eur().code()));
            assert_eq!(check.discrepancy, expected, "case {case}");
            assert!(f.state.ledger().lines().is_empty(), "case {case}");
        }
    }

    #[test]
    fn a_fee_with_its_leg_balances_in_three_legs() {
        let f = run_with(DOUBLE, &[], &[(FEE, wire(100, "EUR"))]);
        holds_throughout(&f);
        assert_eq!(transfer_lines(&f.run.trace).len(), 3);
        assert_eq!(derived(&f, "wallet-a"), money(37_900));
        assert_eq!(derived(&f, "fee-income"), money(100));
    }

    #[test]
    fn every_variant_conserves_without_faults_in_other_currencies() {
        for variant in [SINGLE, ATOMIC, DOUBLE] {
            let f = run_with(
                variant,
                &[],
                &[
                    (AMOUNT, wire(1_500, "JPY")),
                    (OPENING, wire(10_000, "JPY")),
                    (FEE, wire(15, "JPY")),
                ],
            );
            holds_throughout(&f);
        }
    }

    #[test]
    fn cross_parameter_currencies_must_match() {
        let opening = [(AMOUNT, wire(1_500, "JPY"))];
        assert_eq!(
            try_run(DOUBLE, &[], &opening).unwrap_err(),
            Error::CurrencyMismatch
        );
        let fee = [(FEE, wire(15, "JPY"))];
        assert_eq!(
            try_run(DOUBLE, &[], &fee).unwrap_err(),
            Error::CurrencyMismatch
        );
        // A zero fee adds no leg, whatever its currency.
        let zero_fee = [
            (AMOUNT, wire(1_500, "JPY")),
            (OPENING, wire(10_000, "JPY")),
            (FEE, wire(0, "EUR")),
        ];
        assert!(try_run(DOUBLE, &[], &zero_fee).is_ok());
    }

    #[test]
    fn every_marker_is_reachable() {
        let runs = [
            run(DOUBLE, &[]),
            run(SINGLE, &[]),
            run(SINGLE, &[crash_after(1)]),
            run(ATOMIC, &[]),
            run_with(DOUBLE, &[], &fee_leg_missing()),
        ];
        let seen: BTreeSet<&str> = runs.iter().flat_map(|f| markers(&f.run.trace)).collect();
        let declared: BTreeSet<&str> = MARKERS.iter().copied().collect();
        assert_eq!(seen, declared);
    }

    #[test]
    fn runs_are_deterministic() {
        for variant in [SINGLE, ATOMIC, DOUBLE] {
            for faults in [vec![], vec![crash_after(1)]] {
                for seed in [1, 42, 99] {
                    let a =
                        model::run(&LedgerModel, &request(variant, seed, &faults, &[])).unwrap();
                    let b =
                        model::run(&LedgerModel, &request(variant, seed, &faults, &[])).unwrap();
                    assert_eq!(a.run, b.run);
                }
            }
        }
    }

    #[test]
    fn latency_moves_the_answer() {
        let f = run_with(
            DOUBLE,
            &[],
            &[(
                LATENCY,
                Value::Quantity(Quantity {
                    qty: 50,
                    unit: slug("milliseconds"),
                }),
            )],
        );
        assert_eq!(f.run.trace.events().last().unwrap().t.as_millis(), 100);
    }

    #[test]
    fn the_registry_finds_the_model() {
        let m = sim_models::find("double-entry-ledger").unwrap();
        assert_eq!(m.info().markers, MARKERS);
        assert_eq!(f_variant(SINGLE), Variant::SingleEntry);
        assert_eq!(f_variant(ATOMIC), Variant::OneTransaction);
        assert_eq!(f_variant(DOUBLE), Variant::DoubleEntry);
    }

    fn f_variant(v: &str) -> Variant {
        run(v, &[]).state.variant()
    }

    // ---- The ledger component --------------------------------------------------------------

    fn chart() -> Chart {
        Chart::new(ACCOUNTS, eur()).unwrap()
    }

    fn ledger() -> Ledger {
        Ledger::new(ActorId::new("ledger").unwrap(), chart())
    }

    #[test]
    fn normal_sides_follow_the_account_type() {
        assert_eq!(AccountType::Asset.normal_side(), Side::Dr);
        assert_eq!(AccountType::Expense.normal_side(), Side::Dr);
        assert_eq!(AccountType::Liability.normal_side(), Side::Cr);
        assert_eq!(AccountType::Equity.normal_side(), Side::Cr);
        assert_eq!(AccountType::Income.normal_side(), Side::Cr);
        // Customer wallets are liabilities.
        assert_eq!(
            chart().get("wallet-a").unwrap().kind(),
            AccountType::Liability
        );
        assert_eq!(chart().get("wallet-a").unwrap().normal_side(), Side::Cr);
    }

    #[test]
    fn a_chart_refuses_a_repeated_account() {
        let specs = [
            AccountSpec {
                id: "wallet-a",
                kind: AccountType::Liability,
            },
            AccountSpec {
                id: "wallet-a",
                kind: AccountType::Asset,
            },
        ];
        assert_eq!(Chart::new(&specs, eur()), Err(Error::DuplicateId));
        let bad = [AccountSpec {
            id: "Wallet A",
            kind: AccountType::Liability,
        }];
        assert_eq!(Chart::new(&bad, eur()), Err(Error::InvalidSlug));
    }

    #[test]
    fn check_accepts_a_balanced_set() {
        let legs = [
            Leg::debit("wallet-a", money(12_100)).unwrap(),
            Leg::credit("wallet-b", money(12_000)).unwrap(),
            Leg::credit("fee-income", money(100)).unwrap(),
        ];
        assert_eq!(ledger().check(&legs).unwrap().legs(), &legs);
    }

    #[test]
    fn check_refuses_each_broken_rule_with_a_typed_error() {
        let l = ledger();
        assert_eq!(l.check(&[]), Err(LedgerError::Empty));
        let many = vec![Leg::debit("wallet-a", money(1)).unwrap(); MAX_LEGS + 1];
        assert_eq!(l.check(&many), Err(LedgerError::TooManyLegs));
        assert_eq!(
            l.check(&[Leg::debit("nowhere", money(1)).unwrap()]),
            Err(LedgerError::UnknownAccount {
                account: slug("nowhere")
            })
        );
        for minor in [0, -100] {
            assert_eq!(
                l.check(&[Leg::debit("wallet-a", money(minor)).unwrap()]),
                Err(LedgerError::NotPositive {
                    account: slug("wallet-a")
                })
            );
        }
        let php = Money::from_minor(100, Currency::from_code("PHP").unwrap());
        assert_eq!(
            l.check(&[Leg::debit("wallet-a", php).unwrap()]),
            Err(LedgerError::WrongCurrency {
                account: slug("wallet-a")
            })
        );
        let refused = l
            .check(&[
                Leg::debit("wallet-a", money(12_100)).unwrap(),
                Leg::credit("wallet-b", money(12_000)).unwrap(),
            ])
            .unwrap_err();
        assert_eq!(refused.as_str(), "unbalanced");
        assert_eq!(refused.discrepancy().unwrap(), Some(money(100)));
        assert_eq!(
            refused.to_string(),
            "debits 12100 EUR do not equal credits 12000 EUR"
        );
        let huge = Money::from_minor(i128::MAX, eur());
        assert_eq!(
            l.check(&[
                Leg::debit("wallet-a", huge).unwrap(),
                Leg::debit("wallet-b", huge).unwrap(),
            ]),
            Err(LedgerError::Overflow)
        );
        assert_eq!(LedgerError::Empty.discrepancy().unwrap(), None);
    }

    #[test]
    fn check_balances_per_currency() {
        let php = Currency::from_code("PHP").unwrap();
        let chart = Chart::from_accounts(vec![
            Account::new("eur-a", AccountType::Liability, eur()).unwrap(),
            Account::new("eur-b", AccountType::Liability, eur()).unwrap(),
            Account::new("php-a", AccountType::Liability, php).unwrap(),
            Account::new("php-b", AccountType::Liability, php).unwrap(),
        ])
        .unwrap();
        let l = Ledger::new(ActorId::new("ledger").unwrap(), chart);
        let p = |minor| Money::from_minor(minor, php);
        // Balanced in each currency.
        assert!(
            l.check(&[
                Leg::debit("eur-a", money(100)).unwrap(),
                Leg::credit("eur-b", money(100)).unwrap(),
                Leg::debit("php-a", p(5_000)).unwrap(),
                Leg::credit("php-b", p(5_000)).unwrap(),
            ])
            .is_ok()
        );
        // Equal totals across currencies are not a balance.
        assert_eq!(
            l.check(&[
                Leg::debit("eur-a", money(100)).unwrap(),
                Leg::credit("php-b", p(100)).unwrap(),
            ]),
            Err(LedgerError::Unbalanced {
                currency: eur(),
                debits: money(100),
                credits: money(0),
            })
        );
    }

    #[test]
    fn balances_derive_from_the_postings() {
        let f = run_with(DOUBLE, &[], &[(FEE, wire(250, "EUR"))]);
        let l = f.state.ledger();
        assert_eq!(l.entries(), 2);
        assert_eq!(l.lines().len(), 5);
        assert_eq!(l.balance("nowhere").unwrap(), None);
        assert_eq!(
            l.total(&[AccountType::Liability], eur()).unwrap(),
            money(50_000 - 250)
        );
        assert_eq!(
            l.total(&[AccountType::Liability, AccountType::Income], eur())
                .unwrap(),
            money(50_000)
        );
        assert_eq!(
            l.total(&[AccountType::Asset], eur()).unwrap(),
            money(50_000)
        );
    }

    // ---- Snapshots -------------------------------------------------------------------------

    /// Rewrites every `WireMoney { minor: N, currency: CurrencyCode([..]) }` of a debug line as
    /// `"N" EUR`, so a snapshot never holds money as a bare number.
    fn money_as_strings(line: &str) -> String {
        const OPEN: &str = "WireMoney { minor: ";
        const MID: &str = ", currency: CurrencyCode([";
        const CLOSE: &str = "]) }";
        let mut out = String::new();
        let mut rest = line;
        while let Some(at) = rest.find(OPEN) {
            out.push_str(&rest[..at]);
            let after = &rest[at + OPEN.len()..];
            let comma = after.find(MID).unwrap();
            let minor = &after[..comma];
            let codes = &after[comma + MID.len()..];
            let close = codes.find(CLOSE).unwrap();
            let code: String = codes[..close]
                .split(", ")
                .map(|b| char::from(b.parse::<u8>().unwrap()))
                .collect();
            write!(out, "\"{minor}\" {code}").unwrap();
            rest = &codes[close + CLOSE.len()..];
        }
        out.push_str(rest);
        out
    }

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
            let group = e
                .annotations
                .concurrent
                .as_ref()
                .map_or(String::new(), |g| format!(" {{{}}}", g.as_str()));
            let line = format!(
                "{:>4} {:>5}ms {} {actor}{via}{marker}{group} {:?}",
                e.seq,
                e.t.as_millis(),
                e.payload.kind().as_str(),
                e.payload
            );
            writeln!(out, "{}", money_as_strings(&line)).unwrap();
        }
        assert!(
            !out.contains("minor: ") && !out.contains("WireMoney"),
            "money left as a number"
        );
        out
    }

    #[test]
    fn render_writes_money_as_strings() {
        let line = "x WireMoney { minor: -12000, currency: CurrencyCode([69, 85, 82]) } y";
        assert_eq!(money_as_strings(line), "x \"-12000\" EUR y");
    }

    #[test]
    fn snapshot_balanced_transfer() {
        insta::assert_snapshot!(render(&run(DOUBLE, &[]).run.trace));
    }

    #[test]
    fn snapshot_single_entry_crash_between_debit_and_credit() {
        insta::assert_snapshot!(render(&run(SINGLE, &[crash_after(1)]).run.trace));
    }

    #[test]
    fn snapshot_double_entry_crash_after_commit() {
        insta::assert_snapshot!(render(&run(DOUBLE, &[crash_after(1)]).run.trace));
    }

    #[test]
    fn snapshot_double_entry_unbalanced_rejected() {
        insta::assert_snapshot!(render(&run_with(DOUBLE, &[], &fee_leg_missing()).run.trace));
    }

    #[test]
    fn snapshot_one_transaction_crash_after_commit() {
        insta::assert_snapshot!(render(&run(ATOMIC, &[crash_after(1)]).run.trace));
    }

    #[test]
    fn snapshot_one_transaction_unbalanced_written() {
        insta::assert_snapshot!(render(&run_with(ATOMIC, &[], &fee_leg_missing()).run.trace));
    }

    #[test]
    fn snapshot_single_entry_unbalanced_written() {
        insta::assert_snapshot!(render(&run_with(SINGLE, &[], &fee_leg_missing()).run.trace));
    }
}
