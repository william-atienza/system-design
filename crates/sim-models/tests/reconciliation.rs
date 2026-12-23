//! The reconciliation model (P1-09): each of the six break classes comes from a named fault and
//! gets its class; a duplicate external payment shows its amount; net and gross settlement
//! agree; tolerance is zero in the fix, and the two naive designs hide or ignore a break; the
//! fix holds both invariants under every supported fault; every marker is reachable; runs are
//! deterministic. Snapshots (`insta`) pin the clean run and one run per break class.
//!
//! Every test sits in module `reconciliation`, so `cargo test -p sim-models reconciliation`
//! selects them all.
#![cfg(feature = "module-g")]
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    clippy::panic,
    reason = "test code: a failure should stop the test"
)]

mod reconciliation {
    use std::collections::BTreeSet;
    use std::fmt::Write as _;

    use sim_core::model::{self, Finished, Model, Request};
    use sim_core::trace::{
        Amount, FaultEcho, Fields, InvariantStatus, Payload, Quantity, Value, WireMoney,
    };
    use sim_core::{Currency, Error, FaultKind, Money, Slug, Text, Trace};
    use sim_models::reconciliation::{
        AMOUNT, BreakClass, CLEARING_ZERO, CUT_OFF, FEE, GAP, LATENCY, LINES_CLASSIFIED, MARKERS,
        PAYMENTS, Reconciliation, SETTLEMENT, State, TOLERANCE, VARIANT, Variant,
    };

    const SEED: u64 = 7;
    const GROSS: i128 = 12_000;
    const EDGES: [&str; 3] = [
        "payments-to-processor",
        "payments-to-ledger",
        "processor-to-reconciler",
    ];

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

    fn money_of(minor: i128, currency: &str) -> Money {
        Money::from_minor(minor, Currency::from_code(currency).unwrap())
    }

    fn eur(minor: i128) -> Money {
        money_of(minor, "EUR")
    }

    fn money(minor: i128) -> Value {
        Value::Money(eur(minor).to_wire())
    }

    fn net(fee: i128) -> Vec<(&'static str, Value)> {
        vec![(FEE, money(fee))]
    }

    fn gross(fee: i128) -> Vec<(&'static str, Value)> {
        vec![(SETTLEMENT, word("gross")), (FEE, money(fee))]
    }

    fn variant(v: &str) -> Vec<(&'static str, Value)> {
        vec![(VARIANT, word(v))]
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

    fn drop_on(edge: &str, nth: i128) -> FaultEcho {
        fault("drop", edge, &[("nth", qty(nth, "messages"))])
    }

    fn delay_on(edge: &str, nth: i128, by: i128) -> FaultEcho {
        fault(
            "delay",
            edge,
            &[("nth", qty(nth, "messages")), ("by", ms(by))],
        )
    }

    fn inject(op: &str, reference: &str, amount: Money, at: i128) -> FaultEcho {
        fault(
            "inject-message",
            "payments-to-processor",
            &[
                ("op", word(op)),
                ("ref", word(reference)),
                ("amount", Value::Money(amount.to_wire())),
                ("at", ms(at)),
            ],
        )
    }

    /// The named fault of each break class, as the module documentation lists them.
    fn named(class: BreakClass) -> FaultEcho {
        match class {
            BreakClass::MissingInLedger => drop_on("payments-to-ledger", 2),
            BreakClass::MissingInStatement => drop_on("payments-to-processor", 2),
            BreakClass::AmountMismatch => inject("amend", "in-2", eur(11_000), 0),
            BreakClass::Duplicate => fault(
                "duplicate",
                "payments-to-processor",
                &[("nth", qty(2, "messages"))],
            ),
            BreakClass::TimingDifference => delay_on("payments-to-processor", 2, 1_200),
            BreakClass::UnmatchedReference => inject("collect", "in-9", eur(4_200), 50),
        }
    }

    fn try_run(params: Params, faults: &[FaultEcho]) -> Result<Finished<State>, Error> {
        let mut r = Request::new(slug("test"), SEED);
        for (k, v) in params {
            r.params.insert(slug(k), v.clone()).unwrap();
        }
        for (n, f) in faults.iter().enumerate() {
            let mut f = f.clone();
            f.id = slug(&format!("fault-{n}"));
            r.faults.push(f).unwrap();
        }
        model::run(&Reconciliation, &r)
    }

    fn run(params: Params, faults: &[FaultEcho]) -> Finished<State> {
        try_run(params, faults).unwrap()
    }

    /// The invariants that were violated at any point of the run.
    fn broken(f: &Finished<State>) -> BTreeSet<String> {
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Invariant(p) if p.status == InvariantStatus::Violated => {
                    Some(p.id.as_str().to_owned())
                }
                _ => None,
            })
            .collect()
    }

    fn last(f: &Finished<State>, id: &str) -> Amount {
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Invariant(p) if p.id.as_str() == id => Some(p.measured.clone()),
                _ => None,
            })
            .next_back()
            .unwrap()
    }

    fn unexplained(f: &Finished<State>) -> WireMoney {
        match last(f, CLEARING_ZERO) {
            Amount::Money(m) => m,
            Amount::Quantity(_) => panic!("money"),
        }
    }

    fn unclassified(f: &Finished<State>) -> i128 {
        match last(f, LINES_CLASSIFIED) {
            Amount::Quantity(q) => q.qty,
            Amount::Money(_) => panic!("lines"),
        }
    }

    fn markers(t: &Trace) -> Vec<&str> {
        t.events()
            .iter()
            .filter_map(|e| e.annotations.marker.as_ref().map(Slug::as_str))
            .collect()
    }

    /// `(reference, class, discrepancy in minor units, open)` of every break.
    fn breaks(f: &Finished<State>) -> Vec<(&str, BreakClass, i128, bool)> {
        f.state
            .breaks()
            .iter()
            .map(|b| (b.reference.as_str(), b.class, b.discrepancy.minor(), b.open))
            .collect()
    }

    fn balance(f: &Finished<State>, account: &str) -> i128 {
        f.state.ledger().balance(account).unwrap().unwrap().minor()
    }

    /// The `breaks` row `key` as it is at the end.
    fn cell(f: &Finished<State>, key: &str, field: &str) -> Value {
        f.state
            .table()
            .get(key)
            .unwrap()
            .get(&slug(field))
            .unwrap()
            .clone()
    }

    // ---- No fault --------------------------------------------------------------------------

    #[test]
    fn a_clean_run_matches_every_line_and_clears_the_accounts() {
        for params in [vec![], net(150), gross(150), variant("tolerance")] {
            let f = run(&params, &[]);
            assert!(broken(&f).is_empty(), "{params:?}");
            assert!(f.state.breaks().is_empty(), "{params:?}");
            assert!(f.state.table().is_empty());
            assert_eq!(balance(&f, "rail-clearing"), 0);
            assert_eq!(balance(&f, "suspense"), 0);
            assert_eq!(balance(&f, "merchant-wallet"), 3 * GROSS);
            assert_eq!(f.state.reconciler_state(), "done");
        }
    }

    #[test]
    fn net_and_gross_settlement_reach_the_same_balances() {
        for (params, lines) in [(net(150), 3), (gross(150), 6), (gross(0), 3)] {
            let f = run(&params, &[]);
            assert_eq!(f.state.lines_received(), lines);
            let fee = if params.contains(&(FEE, money(150))) {
                150
            } else {
                0
            };
            assert_eq!(balance(&f, "fee-expense"), 3 * fee);
            assert_eq!(balance(&f, "settlement-bank"), 3 * (GROSS - fee));
        }
    }

    // ---- The six classes -------------------------------------------------------------------

    #[test]
    fn each_class_comes_from_its_named_fault() {
        use BreakClass as C;
        for (class, reference, discrepancy, open) in [
            (C::MissingInLedger, "in-2", GROSS, true),
            (C::MissingInStatement, "in-2", GROSS, true),
            (C::AmountMismatch, "in-2", 1_000, true),
            (C::Duplicate, "in-2", GROSS, true),
            (C::TimingDifference, "in-2", GROSS, false),
            (C::UnmatchedReference, "in-9", 4_200, true),
        ] {
            for params in [vec![], net(150), gross(150)] {
                let f = run(&params, &[named(class)]);
                assert!(broken(&f).is_empty(), "{class:?} {params:?}");
                let mut want = vec![(reference, class, discrepancy, open)];
                // The second fee line of a duplicate is a break of its own.
                if class == C::Duplicate && params == gross(150) {
                    want.push((reference, class, 150, true));
                }
                assert_eq!(breaks(&f), want, "{params:?}");
                assert!(markers(&f.run.trace).contains(&class.as_str()));
                assert_eq!(cell(&f, reference, "status"), word(class.status()));
                assert!(
                    class.status().len() <= 8,
                    "the STATUS column holds 8 letters"
                );
                assert_eq!(cell(&f, reference, "discrepancy"), money(discrepancy));
                assert_eq!(
                    cell(&f, reference, "resolution"),
                    word(if open { "open" } else { "cleared" })
                );
            }
        }
        assert_eq!(BreakClass::ALL.len(), 6);
    }

    /// The duplicate charges the customer twice. Its amount is the discrepancy, and it waits in
    /// suspense, less the fee that the processor took for it. That fee is not a cost.
    #[test]
    fn a_duplicate_external_payment_shows_its_amount() {
        for params in [vec![], net(150), gross(150)] {
            let f = run(&params, &[named(BreakClass::Duplicate)]);
            let mut want = vec![("in-2", BreakClass::Duplicate, GROSS, true)];
            if params == gross(150) {
                want.push(("in-2", BreakClass::Duplicate, 150, true));
                assert_eq!(cell(&f, "in-2-fee", "status"), word("twice"));
                assert_eq!(cell(&f, "in-2-fee", "discrepancy"), money(150));
            }
            assert_eq!(breaks(&f), want);
            let fee = if params.is_empty() { 0 } else { 150 };
            assert_eq!(balance(&f, "suspense"), GROSS - fee);
            assert_eq!(balance(&f, "fee-expense"), 3 * fee);
            assert_eq!(balance(&f, "rail-clearing"), 0);
            assert_eq!(balance(&f, "settlement-bank"), 4 * (GROSS - fee));
            let posted = f.run.trace.events().iter().any(|e| {
                matches!(&e.payload, Payload::PostEntry(p)
                    if p.account.as_str() == "suspense" && p.amount.minor == GROSS)
            });
            assert!(posted);
        }
    }

    #[test]
    fn a_missing_item_stays_in_its_account() {
        let f = run(&[], &[named(BreakClass::MissingInStatement)]);
        assert_eq!(balance(&f, "rail-clearing"), GROSS);
        let f = run(&[], &[named(BreakClass::MissingInLedger)]);
        assert_eq!(balance(&f, "suspense"), GROSS);
        assert_eq!(balance(&f, "merchant-wallet"), 2 * GROSS);
    }

    /// The day-1 close calls the item missing. The day-2 statement shows that it crossed the
    /// cut-off.
    #[test]
    fn a_timing_difference_clears_on_the_next_statement() {
        let f = run(&[], &[named(BreakClass::TimingDifference)]);
        let row: Vec<_> = f
            .run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::RowInsert(p) => Some(p.row.get(&slug("status")).unwrap().clone()),
                Payload::RowUpdate(p) => p
                    .changes
                    .iter()
                    .find(|c| c.field.as_str() == "status")
                    .map(|c| c.to.clone()),
                _ => None,
            })
            .collect();
        assert_eq!(row, [word("no-line"), word("late")]);
        assert_eq!(balance(&f, "rail-clearing"), 0);
        let seen = markers(&f.run.trace);
        let story = [
            "cut-off",
            "missing-in-statement",
            "timing-difference",
            "cleared",
            "next-statement",
            "done",
        ];
        let got: Vec<&str> = seen.into_iter().filter(|m| story.contains(m)).collect();
        assert_eq!(got, story);
    }

    /// An item processed after the day-2 statement is on no statement, and stays missing.
    #[test]
    fn an_item_later_than_both_statements_stays_missing() {
        let f = run(&[], &[delay_on("payments-to-processor", 1, 5_000)]);
        assert!(broken(&f).is_empty());
        assert_eq!(
            breaks(&f),
            [("in-1", BreakClass::MissingInStatement, GROSS, true)]
        );
    }

    /// The cut-off itself belongs to day 2.
    #[test]
    fn the_cut_off_instant_is_day_two() {
        // Payment 1 reaches the processor at 20 ms plus the delay.
        for (by, class) in [(979, None), (980, Some(BreakClass::TimingDifference))] {
            let f = run(&[], &[delay_on("payments-to-processor", 1, by)]);
            assert_eq!(f.state.breaks().first().map(|b| b.class), class, "{by}");
        }
    }

    // ---- Matching order and zero tolerance -------------------------------------------------

    #[test]
    fn one_minor_unit_is_a_break() {
        for amount in [GROSS - 1, GROSS + 1] {
            let f = run(&[], &[inject("amend", "in-1", eur(amount), 0)]);
            assert_eq!(breaks(&f), [("in-1", BreakClass::AmountMismatch, 1, true)]);
            assert!(broken(&f).is_empty());
            assert_eq!(balance(&f, "rail-clearing"), GROSS - amount);
        }
    }

    /// The amend arrives before the processor has the payment, or after it and before the
    /// statement. After the statement it has no effect.
    #[test]
    fn an_amendment_counts_until_the_line_leaves() {
        for (at, found) in [(0, 1), (500, 1), (1_100, 0)] {
            let f = run(&[], &[inject("amend", "in-1", eur(11_000), at)]);
            assert_eq!(f.state.breaks().len(), found, "{at}");
        }
    }

    #[test]
    fn another_currency_is_an_amount_mismatch_and_posts_nothing() {
        let f = run(
            &net(150),
            &[inject("amend", "in-1", money_of(12_000, "PHP"), 0)],
        );
        assert!(broken(&f).is_empty());
        assert_eq!(
            breaks(&f),
            [("in-1", BreakClass::AmountMismatch, GROSS, true)]
        );
        assert_eq!(balance(&f, "rail-clearing"), GROSS);
    }

    /// Reference first: an unknown reference with the right amount is not a match, and a known
    /// one with a wrong amount is not unmatched.
    #[test]
    fn the_reference_decides_before_the_amount() {
        let f = run(&[], &[inject("collect", "in-9", eur(GROSS), 0)]);
        assert_eq!(
            breaks(&f),
            [("in-9", BreakClass::UnmatchedReference, GROSS, true)]
        );
        assert_eq!(balance(&f, "suspense"), GROSS);
        // The same reference again, with another amount: a duplicate, not an amount mismatch.
        let f = run(&[], &[inject("collect", "in-1", eur(500), 100)]);
        assert_eq!(breaks(&f), [("in-1", BreakClass::Duplicate, 500, true)]);
    }

    #[test]
    fn a_booking_that_arrives_late_moves_the_money_out_of_suspense() {
        let f = run(&[], &[delay_on("payments-to-ledger", 2, 3_000)]);
        assert!(broken(&f).is_empty());
        assert_eq!(
            breaks(&f),
            [("in-2", BreakClass::MissingInLedger, GROSS, false)]
        );
        assert_eq!(balance(&f, "suspense"), 0);
        assert_eq!(balance(&f, "rail-clearing"), 0);
    }

    #[test]
    fn a_late_booking_of_a_lost_item_is_missing_in_statement() {
        let f = run(
            &[],
            &[
                drop_on("payments-to-processor", 1),
                delay_on("payments-to-ledger", 1, 3_000),
            ],
        );
        assert!(broken(&f).is_empty());
        assert_eq!(
            breaks(&f),
            [("in-1", BreakClass::MissingInStatement, GROSS, true)]
        );
    }

    #[test]
    fn a_line_that_is_only_late_clears_the_break() {
        // Sent before the day-1 cut-off, and delivered after the close.
        let f = run(&[], &[delay_on("processor-to-reconciler", 1, 300)]);
        assert!(broken(&f).is_empty());
        assert_eq!(
            breaks(&f),
            [("in-1", BreakClass::MissingInStatement, GROSS, false)]
        );
    }

    #[test]
    fn a_statement_line_delivered_twice_is_not_a_duplicate_payment() {
        for params in [vec![], gross(150)] {
            let f = run(
                &params,
                &[fault("duplicate", "processor-to-reconciler", &[])],
            );
            assert_eq!(f.state.breaks(), []);
            assert!(broken(&f).is_empty());
        }
    }

    #[test]
    fn a_lost_fee_line_is_a_break_for_the_fee() {
        let f = run(&gross(150), &[drop_on("processor-to-reconciler", 2)]);
        assert!(broken(&f).is_empty());
        assert_eq!(
            breaks(&f),
            [("in-1", BreakClass::MissingInStatement, 150, true)]
        );
        assert!(f.state.table().get("in-1-fee").is_some());
        assert_eq!(balance(&f, "fee-expense"), 300);

        let late = run(&gross(150), &[delay_on("processor-to-reconciler", 2, 300)]);
        assert_eq!(
            breaks(&late),
            [("in-1", BreakClass::MissingInStatement, 150, false)]
        );
        assert_eq!(balance(&late, "fee-expense"), 450);
    }

    #[test]
    fn two_breaks_of_one_reference_have_two_rows() {
        let f = run(
            &[],
            &[
                inject("amend", "in-1", eur(11_000), 0),
                fault("duplicate", "payments-to-processor", &[]),
            ],
        );
        assert!(f.state.table().get("in-1").is_some());
        assert!(f.state.table().get("in-1-2").is_some());
        assert!(broken(&f).is_empty());
    }

    // ---- The naive designs -----------------------------------------------------------------

    #[test]
    fn with_no_reconciliation_the_lines_stay_unread_and_clearing_stays_full() {
        for params in [
            variant("none"),
            vec![(VARIANT, word("none")), (FEE, money(150))],
        ] {
            let f = run(&params, &[]);
            assert_eq!(
                broken(&f),
                BTreeSet::from([LINES_CLASSIFIED.to_owned(), CLEARING_ZERO.to_owned()])
            );
            assert_eq!(unclassified(&f), 3);
            assert_eq!(unexplained(&f).minor, 3 * GROSS);
            assert_eq!(f.state.breaks(), []);
            assert_eq!(f.state.reconciler_state(), "waiting");
        }
    }

    /// The same fault and seed: the tolerance hides what zero tolerance finds.
    #[test]
    fn a_tolerance_hides_a_small_break() {
        let faults = [inject("amend", "in-2", eur(GROSS - 100), 0)];
        let naive = run(&variant("tolerance"), &faults);
        assert_eq!(naive.state.breaks(), []);
        assert_eq!(broken(&naive), BTreeSet::from([CLEARING_ZERO.to_owned()]));
        assert_eq!(unexplained(&naive), eur(100).to_wire());
        assert!(markers(&naive.run.trace).contains(&"tolerated"));

        let exact = run(&[], &faults);
        assert_eq!(
            breaks(&exact),
            [("in-2", BreakClass::AmountMismatch, 100, true)]
        );
        assert!(broken(&exact).is_empty());
        assert_eq!(unexplained(&exact).minor, 0);
    }

    #[test]
    fn a_tolerance_still_reports_a_larger_difference() {
        let f = run(
            &variant("tolerance"),
            &[inject("amend", "in-2", eur(GROSS - 101), 0)],
        );
        assert_eq!(
            breaks(&f),
            [("in-2", BreakClass::AmountMismatch, 101, true)]
        );
        let zero = run(
            &[(VARIANT, word("tolerance")), (TOLERANCE, money(0))],
            &[inject("amend", "in-2", eur(GROSS - 1), 0)],
        );
        assert_eq!(zero.state.breaks().len(), 1);
    }

    // ---- Every fault -----------------------------------------------------------------------

    fn single_faults() -> Vec<FaultEcho> {
        let mut faults = Vec::new();
        for kind in Reconciliation.supported_faults() {
            for edge in EDGES {
                if *kind == FaultKind::InjectMessage {
                    for op in ["amend", "collect", "line", "book"] {
                        for (reference, at) in [("in-1", 0), ("in-2", 700), ("in-9", 1_500)] {
                            for amount in [eur(1), eur(151), eur(GROSS), money_of(7, "JPY")] {
                                let mut f = inject(op, reference, amount, at);
                                f.target = slug(edge);
                                faults.push(f);
                            }
                        }
                    }
                    continue;
                }
                for nth in 1..=8 {
                    for (count, wait) in [(1, 10), (3, 1_000), (8, 1_500), (1, 5_000)] {
                        let mut p = vec![
                            ("nth", qty(nth, "messages")),
                            ("count", qty(count, "messages")),
                        ];
                        match kind {
                            FaultKind::Duplicate => p.push(("after", ms(wait))),
                            FaultKind::Delay => p.push(("by", ms(wait))),
                            _ => {}
                        }
                        faults.push(fault(kind.as_str(), edge, &p));
                    }
                }
            }
        }
        faults
    }

    #[test]
    fn the_fix_holds_under_every_supported_fault() {
        let params = [
            vec![],
            net(150),
            gross(150),
            vec![(PAYMENTS, qty(4, PAYMENTS)), (LATENCY, ms(1)), (GAP, ms(1))],
        ];
        let mut effects = 0;
        for p in &params {
            for f in single_faults() {
                let done = run(p, std::slice::from_ref(&f));
                effects += done.run.faults.outcomes[0].effects;
                assert!(broken(&done).is_empty(), "{p:?} {f:?}");
            }
        }
        assert!(effects > 500, "{effects} effects");
    }

    #[test]
    fn the_fix_holds_under_faults_together_and_the_table_keeps_four_rows() {
        for wait in [1, 900, 1_500] {
            let faults = [
                fault(
                    "duplicate",
                    "payments-to-processor",
                    &[("count", qty(4, "messages")), ("after", ms(wait))],
                ),
                delay_on("payments-to-ledger", 1, wait),
                drop_on("payments-to-ledger", 2),
                delay_on("processor-to-reconciler", 1, wait),
                drop_on("processor-to-reconciler", 3),
                inject("collect", "in-9", eur(1_000), wait),
            ];
            for p in [vec![], gross(150)] {
                let mut p = p;
                p.push((PAYMENTS, qty(4, PAYMENTS)));
                let f = run(&p, &faults);
                assert!(broken(&f).is_empty(), "{wait} {p:?}");
                assert!(f.state.breaks().len() > 4);
                assert_eq!(f.state.table().len(), 4);
                assert!(markers(&f.run.trace).contains(&"table-full"));
                let keys: BTreeSet<&str> =
                    f.state.breaks().iter().map(|b| b.key.as_str()).collect();
                assert_eq!(keys.len(), f.state.breaks().len());
            }
        }
    }

    /// An injected reference that spells the key of another row does not end the run.
    #[test]
    fn an_injected_reference_cannot_take_a_row_key() {
        let mut first = inject("collect", "in-1-2", eur(5), 0);
        first.id = slug("a");
        let f = run(
            &[],
            &[first, fault("duplicate", "payments-to-processor", &[])],
        );
        assert_eq!(f.state.breaks().len(), 2);
        assert_eq!(f.state.table().len(), 2);
    }

    /// The longest reference still gets a row for each of its breaks: its key is cut, and the
    /// keys stay different.
    #[test]
    fn the_longest_injected_reference_has_a_row_for_each_break() {
        for length in [250, 255, 256] {
            let long = "r".repeat(length);
            let faults: Vec<FaultEcho> = (0..4)
                .map(|n| {
                    let mut f = inject("collect", &long, eur(1_000), n);
                    f.id = slug(&format!("long-{n}"));
                    f
                })
                .collect();
            for params in [vec![], gross(150)] {
                let f = run(&params, &faults);
                let keys: BTreeSet<&str> =
                    f.state.breaks().iter().map(|b| b.key.as_str()).collect();
                assert_eq!(keys.len(), 4, "{length}");
                assert_eq!(f.state.table().len(), 4, "{length}");
                assert!(broken(&f).is_empty(), "{length}");
            }
        }
    }

    /// Two keys in turn are taken: `in-9-2`, then `in-9-2-3`. The second break of `in-9` gets the
    /// next free key.
    #[test]
    fn a_row_key_that_is_taken_two_times_gets_the_next_free_one() {
        let faults: Vec<FaultEcho> = ["in-9-2", "in-9-2-3", "in-9", "in-9"]
            .into_iter()
            .zip(0..)
            .map(|(reference, at)| inject("collect", reference, eur(1_000), at))
            .collect();
        let f = run(&[], &faults);
        let keys: Vec<&str> = f.state.breaks().iter().map(|b| b.key.as_str()).collect();
        assert_eq!(keys, ["in-9-2", "in-9-2-3", "in-9", "in-9-2-4"]);
        assert_eq!(f.state.table().len(), 4);
        assert!(broken(&f).is_empty());
    }

    /// The accepted limit in the module documentation: the fee of an unknown reference is a cost.
    #[test]
    fn the_fee_of_an_unmatched_reference_posts_as_a_cost() {
        for params in [net(150), gross(150)] {
            let f = run(&params, &[named(BreakClass::UnmatchedReference)]);
            assert_eq!(
                breaks(&f),
                [("in-9", BreakClass::UnmatchedReference, 4_200, true)]
            );
            assert_eq!(balance(&f, "suspense"), 4_200);
            assert_eq!(balance(&f, "fee-expense"), 4 * 150);
            assert!(broken(&f).is_empty());
        }
    }

    /// Amounts that the processor cannot take are refused.
    #[test]
    fn injected_amounts_are_bounded() {
        for amount in [0, -5, 150, 1_000_000_000_001, i128::MAX] {
            let f = run(&net(150), &[inject("collect", "in-9", eur(amount), 0)]);
            assert!(f.state.breaks().is_empty(), "{amount}");
        }
    }

    // ---- The rest --------------------------------------------------------------------------

    #[test]
    fn every_marker_is_reachable() {
        let mut runs: Vec<_> = BreakClass::ALL
            .iter()
            .map(|&c| run(&[], &[named(c)]))
            .collect();
        runs.push(run(&variant("none"), &[]));
        runs.push(run(
            &variant("tolerance"),
            &[inject("amend", "in-1", eur(GROSS - 1), 0)],
        ));
        runs.push(run(
            &[(PAYMENTS, qty(4, PAYMENTS))],
            &[
                fault(
                    "duplicate",
                    "payments-to-processor",
                    &[("count", qty(4, "messages"))],
                ),
                inject("collect", "in-9", eur(1), 0),
            ],
        ));
        let seen: BTreeSet<&str> = runs.iter().flat_map(|f| markers(&f.run.trace)).collect();
        let declared: BTreeSet<&str> = MARKERS.iter().copied().collect();
        assert_eq!(seen, declared);
        assert_eq!(declared.len(), MARKERS.len());
    }

    #[test]
    fn bounds_are_checked_and_the_extremes_run() {
        for (name, unit, min, max) in [
            (PAYMENTS, "payments", 1, 4),
            (GAP, "milliseconds", 1, 100),
            (LATENCY, "milliseconds", 1, 100),
            (CUT_OFF, "milliseconds", 500, 60_000),
        ] {
            for bad in [min - 1, max + 1] {
                let r = try_run(&[(name, qty(bad, unit))], &[]);
                assert!(matches!(r, Err(Error::Param(_))), "{name} {bad}");
            }
            for good in [min, max] {
                let f = run(&[(name, qty(good, unit))], &[]);
                assert!(broken(&f).is_empty(), "{name} {good}");
                assert!(f.state.breaks().is_empty(), "{name} {good}");
            }
        }
        // The slowest run with no fault stays on day 1.
        let f = run(
            &[
                (PAYMENTS, qty(4, PAYMENTS)),
                (GAP, ms(100)),
                (LATENCY, ms(100)),
                (CUT_OFF, ms(500)),
            ],
            &[],
        );
        assert_eq!(f.state.breaks(), []);
        let big = run(&[(AMOUNT, money(1_000_000_000_000)), (FEE, money(1))], &[]);
        assert_eq!(balance(&big, "settlement-bank"), 3 * 999_999_999_999);
        assert!(matches!(
            try_run(&[(AMOUNT, money(1_000_000_000_001))], &[]),
            Err(Error::Param(_))
        ));
    }

    #[test]
    fn a_fee_or_tolerance_that_does_not_fit_the_amount_is_refused() {
        let php = Value::Money(money_of(1, "PHP").to_wire());
        for params in [
            vec![(FEE, money(GROSS))],
            vec![(FEE, php.clone())],
            vec![(VARIANT, word("tolerance")), (TOLERANCE, php.clone())],
        ] {
            assert!(matches!(try_run(&params, &[]), Err(Error::Param(_))));
        }
        // The tolerance matters only to the variant that uses it.
        run(&[(TOLERANCE, php)], &[]);
    }

    #[test]
    fn another_currency_runs() {
        let jpy = money_of(5_000, "JPY");
        let f = run(&[(AMOUNT, Value::Money(jpy.to_wire()))], &[]);
        assert!(broken(&f).is_empty());
        assert_eq!(unexplained(&f), Money::zero(jpy.currency()).to_wire());
        assert_eq!(balance(&f, "settlement-bank"), 15_000);
    }

    #[test]
    fn runs_are_deterministic() {
        for class in BreakClass::ALL {
            let faults = [named(class)];
            assert_eq!(run(&[], &faults).run, run(&[], &faults).run);
        }
    }

    /// A lesson scene: at most four rows and about 60 events.
    #[test]
    fn a_scenario_is_small() {
        for class in BreakClass::ALL {
            for params in [vec![], gross(150)] {
                let f = run(&params, &[named(class)]);
                let n = f.run.trace.events().len();
                assert!(n <= 60, "{class:?} {n}");
                assert!(f.state.table().len() <= 4);
            }
        }
    }

    #[test]
    fn the_registry_finds_the_model() {
        let m = sim_models::find("reconciliation").unwrap();
        assert_eq!(m.info().markers, MARKERS);
        assert_eq!(run(&[], &[]).state.variant(), Variant::Exact);
        assert_eq!(run(&variant("none"), &[]).state.variant(), Variant::None);
        assert_eq!(
            run(&variant("tolerance"), &[]).state.variant(),
            Variant::Tolerance
        );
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
            let group = e
                .annotations
                .concurrent
                .as_ref()
                .map_or(String::new(), |g| format!(" {{{}}}", g.as_str()));
            writeln!(
                out,
                "{:>4} {:>5}ms {} {actor}{via}{marker}{group} {:?}",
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
    fn snapshot_clean() {
        insta::assert_snapshot!(render(&run(&[], &[])));
    }

    #[test]
    fn snapshot_missing_in_ledger() {
        insta::assert_snapshot!(render(&run(&[], &[named(BreakClass::MissingInLedger)])));
    }

    #[test]
    fn snapshot_missing_in_statement() {
        insta::assert_snapshot!(render(&run(&[], &[named(BreakClass::MissingInStatement)])));
    }

    #[test]
    fn snapshot_amount_mismatch() {
        insta::assert_snapshot!(render(&run(&[], &[named(BreakClass::AmountMismatch)])));
    }

    #[test]
    fn snapshot_duplicate() {
        insta::assert_snapshot!(render(&run(&[], &[named(BreakClass::Duplicate)])));
    }

    #[test]
    fn snapshot_timing_difference() {
        insta::assert_snapshot!(render(&run(&[], &[named(BreakClass::TimingDifference)])));
    }

    #[test]
    fn snapshot_unmatched_reference() {
        insta::assert_snapshot!(render(&run(&[], &[named(BreakClass::UnmatchedReference)])));
    }
}
