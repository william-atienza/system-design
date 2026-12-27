//! The holds model (P1-39 slice B5). An authorisation with no hold lets a transfer spend the same
//! money (MF-12). A hold that nothing closes blocks the money of the customer (MF-24). Each has
//! its fix, with the same seed and the same fault. Snapshots (`insta`) pin the six runs of the
//! lesson.
//!
//! Every test sits in module `holds`, so `cargo test -p sim-models holds` selects them.
#![cfg(feature = "module-b5")]
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::panic,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    reason = "test code: a failure should stop the test"
)]

mod holds {
    use std::collections::{BTreeMap, BTreeSet};
    use std::fmt::Write as _;
    use std::time::Instant;

    use sim_core::model::{self, Finished, Request};
    use sim_core::trace::{
        Amount, FaultEcho, Fields, InvariantStatus, Payload, Quantity, Side, Value,
    };
    use sim_core::{Currency, Error, Money, Slug, Text};
    use sim_models::holds::{
        AUTHORISED, AVAILABLE_NOT_NEGATIVE, AccountHolds, CAPTURE_AFTER, CAPTURED, DESIGN, ENDING,
        HOLD_FOR, HOLDS_CLOSED, HoldStatus, LATENCY, MARKERS, OPENING, State, TRANSFER,
        TRANSFER_AFTER,
    };

    /// The seed of each run of the lesson.
    const SEED: u64 = 42;
    /// One day of the model.
    const DAY: i128 = 400;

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

    /// The fault `late-capture`: the processor sends the capture to the bank some days late.
    fn late_capture(days: i128) -> FaultEcho {
        fault(
            "late-capture",
            "delay",
            "processor-to-ledger",
            &[("by", ms(days * DAY))],
        )
    }

    /// The fault `lost-end`: the capture or the reversal of the merchant is lost.
    fn lost_end() -> FaultEcho {
        fault(
            "lost-end",
            "drop",
            "merchant-to-processor",
            &[("nth", qty(2, "messages"))],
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
        model::run(&AccountHolds, &r)
    }

    fn run(design: &str, more: &[(&str, Value)], faults: &[FaultEcho]) -> Finished<State> {
        try_run(design, more, faults).unwrap()
    }

    /// The transfer of 450.00 EUR, at its default time: 1.5 days.
    fn transfer() -> (&'static str, Value) {
        (TRANSFER, eur(45_000))
    }

    // The six runs of the lesson.

    fn no_hold_quiet() -> Finished<State> {
        run("no-hold", &[], &[])
    }

    fn no_hold_two_channels() -> Finished<State> {
        run("no-hold", &[transfer()], &[late_capture(1)])
    }

    fn hold_two_channels() -> Finished<State> {
        run("hold-reference", &[transfer()], &[late_capture(1)])
    }

    fn hold_amount_match() -> Finished<State> {
        run("hold-amount", &[], &[])
    }

    fn hold_reference_match() -> Finished<State> {
        run("hold-reference", &[], &[])
    }

    /// The transfer is at 7.5 days, after the expiry. The capture is 7 days late, at 8 days.
    fn hold_late_capture() -> Finished<State> {
        run(
            "hold-reference",
            &[transfer(), (TRANSFER_AFTER, ms(3_000))],
            &[late_capture(7)],
        )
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

    /// The last measured amount and discrepancy of an invariant, in minor units.
    fn last(f: &Finished<State>, id: &str) -> (i128, i128) {
        let minor = |a: &Amount| match a {
            Amount::Money(m) => m.minor,
            Amount::Quantity(_) => panic!("not money"),
        };
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Invariant(p) if p.id.as_str() == id => {
                    Some((minor(&p.measured), minor(&p.discrepancy)))
                }
                _ => None,
            })
            .next_back()
            .unwrap()
    }

    fn markers(f: &Finished<State>) -> Vec<&str> {
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| e.annotations.marker.as_ref().map(Slug::as_str))
            .collect()
    }

    /// Balance, held and available, in minor units.
    fn balances(f: &Finished<State>) -> (i128, i128, i128) {
        (
            f.state.ledger_balance().unwrap().minor(),
            f.state.held().minor(),
            f.state.available().unwrap().minor(),
        )
    }

    /// `(time, ledger, held, available, status of the hold)` after each time at which a row
    /// changed, from the rows of the trace and not from the state of the model.
    fn table(f: &Finished<State>) -> Vec<(u64, i128, i128, i128, String)> {
        let mut amounts: BTreeMap<String, i128> = BTreeMap::new();
        let mut status = "-".to_owned();
        let mut out: Vec<(u64, i128, i128, i128, String)> = Vec::new();
        for e in f.run.trace.events() {
            let (key, cells): (&str, Vec<(&str, &Value)>) = match &e.payload {
                Payload::RowInsert(p) => (
                    p.key.as_str(),
                    p.row.iter().map(|(k, v)| (k.as_str(), v)).collect(),
                ),
                Payload::RowUpdate(p) => (
                    p.key.as_str(),
                    p.changes
                        .iter()
                        .map(|c| (c.field.as_str(), &c.to))
                        .collect(),
                ),
                _ => continue,
            };
            for (field, value) in cells {
                match value {
                    Value::Money(m) => {
                        amounts.insert(key.to_owned(), m.minor);
                    }
                    Value::Text(t) if key == "auth-1" && field == "status" => {
                        t.as_str().clone_into(&mut status);
                    }
                    _ => {}
                }
            }
            let at = |k: &str| amounts.get(k).copied().unwrap_or_default();
            let line = (
                e.t.as_millis(),
                at("balance"),
                at("held"),
                at("available"),
                status.clone(),
            );
            if out.last().is_some_and(|l| l.0 == line.0) {
                out.pop();
            }
            out.push(line);
        }
        out
    }

    /// The entries of the trace: `(posting, transfer, account, side, minor units)`.
    fn entries(f: &Finished<State>) -> Vec<(String, String, String, Side, i128)> {
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::PostEntry(p) => Some((
                    p.entry.as_str().to_owned(),
                    p.transfer.as_str().to_owned(),
                    p.account.as_str().to_owned(),
                    p.side,
                    p.amount.minor,
                )),
                _ => None,
            })
            .collect()
    }

    /// The balance of a liability account from the entries of the trace: credits minus debits.
    fn owed(f: &Finished<State>, account: &str) -> i128 {
        entries(f)
            .iter()
            .filter(|e| e.2 == account)
            .map(|e| if e.3 == Side::Cr { e.4 } else { -e.4 })
            .sum()
    }

    fn line(
        time: u64,
        ledger: i128,
        held: i128,
        available: i128,
        status: &str,
    ) -> (u64, i128, i128, i128, String) {
        (time, ledger, held, available, status.to_owned())
    }

    // ---- The six runs: each balance after each change ----------------------------------------

    #[test]
    fn no_hold_quiet_posts_the_capture() {
        let f = no_hold_quiet();
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(
            table(&f),
            [
                line(0, 50_000, 0, 50_000, "-"),
                line(560, 38_160, 0, 38_160, "-"),
            ]
        );
    }

    /// MF-12, fault `late-capture`, seed 42.
    #[test]
    fn no_hold_spends_the_same_money_two_times() {
        let f = no_hold_two_channels();
        assert_eq!(broken(&f), BTreeSet::from([AVAILABLE_NOT_NEGATIVE]));
        assert_eq!(
            table(&f),
            [
                line(0, 50_000, 0, 50_000, "-"),
                line(640, 5_000, 0, 5_000, "-"),
                line(960, -6_840, 0, -6_840, "-"),
            ]
        );
        assert_eq!(last(&f, AVAILABLE_NOT_NEGATIVE), (-6_840, -6_840));
    }

    /// The fix of MF-12, with the same fault and the same seed.
    #[test]
    fn a_hold_refuses_the_second_channel() {
        let f = hold_two_channels();
        assert_eq!(f.run.faults.outcomes[0].effects, 1);
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(
            table(&f),
            [
                line(0, 50_000, 0, 50_000, "-"),
                line(60, 50_000, 12_000, 38_000, "held"),
                line(960, 38_160, 0, 38_160, "captured"),
            ]
        );
        assert!(markers(&f).contains(&"transfer-refused"));
    }

    /// MF-24: the capture does not find its hold.
    #[test]
    fn a_match_by_amount_leaves_an_orphaned_hold() {
        let f = hold_amount_match();
        assert_eq!(broken(&f), BTreeSet::from([HOLDS_CLOSED]));
        assert_eq!(
            table(&f),
            [
                line(0, 50_000, 0, 50_000, "-"),
                line(60, 50_000, 12_000, 38_000, "held"),
                line(560, 38_160, 12_000, 26_160, "held"),
            ]
        );
        // The customer is short of 120.00 EUR, and the balance is right.
        assert_eq!(last(&f, HOLDS_CLOSED), (12_000, 12_000));
        assert_eq!(last(&f, "debits-equal-credits"), (61_840, 0));
    }

    #[test]
    fn a_match_by_reference_closes_the_hold() {
        let f = hold_reference_match();
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(
            table(&f),
            [
                line(0, 50_000, 0, 50_000, "-"),
                line(60, 50_000, 12_000, 38_000, "held"),
                line(560, 38_160, 0, 38_160, "captured"),
            ]
        );
    }

    #[test]
    fn a_capture_after_the_expiry_makes_available_negative() {
        let f = hold_late_capture();
        assert_eq!(broken(&f), BTreeSet::from([AVAILABLE_NOT_NEGATIVE]));
        assert_eq!(
            table(&f),
            [
                line(0, 50_000, 0, 50_000, "-"),
                line(60, 50_000, 12_000, 38_000, "held"),
                line(2_880, 50_000, 0, 50_000, "expired"),
                line(3_040, 5_000, 0, 5_000, "expired"),
                line(3_360, -6_840, 0, -6_840, "expired"),
            ]
        );
        assert_eq!(f.state.hold(), Some(HoldStatus::Expired));
        assert!(markers(&f).contains(&"hold-not-found"));
    }

    fn lesson_runs() -> [Finished<State>; 6] {
        [
            no_hold_quiet(),
            no_hold_two_channels(),
            hold_two_channels(),
            hold_amount_match(),
            hold_reference_match(),
            hold_late_capture(),
        ]
    }

    /// The figures of the scene come from the records: the entries and the hold.
    #[test]
    fn the_figures_are_calculated_from_the_records_in_each_run() {
        for f in lesson_runs() {
            for (_, balance, held, available, status) in table(&f) {
                assert_eq!(available, balance - held);
                assert_eq!(held, if status == "held" { 12_000 } else { 0 });
            }
            let end = table(&f).pop().unwrap();
            assert_eq!((end.1, end.2, end.3), balances(&f));
            assert_eq!(owed(&f, "customer"), end.1);
            assert_eq!(markers(&f).last(), Some(&"done"));
        }
    }

    /// Each posting is Dr, then Cr, with one amount. The ledger only adds entries: the trace has
    /// no other event that writes to it, and no posting has the number of an earlier one.
    #[test]
    fn each_posting_balances_and_none_changes() {
        for f in lesson_runs() {
            let all = entries(&f);
            for (n, two) in all.chunks(2).enumerate() {
                assert_eq!(two[0].0, format!("e{}", n + 1));
                assert_eq!(two[0].0, two[1].0);
                assert_eq!((two[0].3, two[1].3), (Side::Dr, Side::Cr));
                assert_eq!(two[0].4, two[1].4);
            }
            assert_eq!(f.state.ledger().lines().len(), all.len());
            for e in f.run.trace.events() {
                let row = matches!(e.payload, Payload::RowInsert(_) | Payload::RowUpdate(_));
                assert!(!row || e.actor.as_ref().unwrap().as_str() == "holds");
            }
        }
    }

    /// The accounts and the sides. A debit makes the deposit of the customer smaller.
    #[test]
    fn each_movement_has_its_two_accounts() {
        let entry = |n: &str, of: &str, account: &str, side, minor| {
            (n.to_owned(), of.to_owned(), account.to_owned(), side, minor)
        };
        assert_eq!(
            entries(&no_hold_two_channels()),
            [
                entry("e1", "opening", "bank-cash", Side::Dr, 50_000),
                entry("e1", "opening", "customer", Side::Cr, 50_000),
                entry("e2", "tr-1", "customer", Side::Dr, 45_000),
                entry("e2", "tr-1", "transfers", Side::Cr, 45_000),
                entry("e3", "auth-1", "customer", Side::Dr, 11_840),
                entry("e3", "auth-1", "cards", Side::Cr, 11_840),
            ]
        );
    }

    /// A hold and its end are not postings: money moves only at the capture.
    #[test]
    fn a_hold_posts_nothing() {
        for ending in ["capture", "reversal"] {
            let f = run("hold-reference", &[(ENDING, word(ending))], &[lost_end()]);
            assert_eq!(f.state.hold(), Some(HoldStatus::Expired));
            assert_eq!(entries(&f).len(), 2);
        }
        let f = run("hold-reference", &[(ENDING, word("reversal"))], &[]);
        assert_eq!(f.state.hold(), Some(HoldStatus::Released));
        assert_eq!(entries(&f).len(), 2);
    }

    // ---- Why the runs give this result -------------------------------------------------------

    /// With no fault the capture comes before the transfer, and the naive design has luck.
    #[test]
    fn no_hold_is_safe_only_when_the_capture_is_first() {
        let f = run("no-hold", &[transfer()], &[]);
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(balances(&f), (38_160, 0, 38_160));
        assert!(markers(&f).contains(&"transfer-refused"));
    }

    #[test]
    fn a_match_by_amount_works_only_for_the_same_amount() {
        let f = run("hold-amount", &[(CAPTURED, eur(12_000))], &[]);
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(balances(&f), (38_000, 0, 38_000));
    }

    /// A capture above its authorisation: the reference finds the hold, the amount does not.
    #[test]
    fn a_capture_above_the_authorisation_posts_in_full() {
        let more = [(CAPTURED, eur(13_000))];
        let by_reference = run("hold-reference", &more, &[]);
        assert_eq!(broken(&by_reference), BTreeSet::new());
        assert_eq!(balances(&by_reference), (37_000, 0, 37_000));
        let by_amount = run("hold-amount", &more, &[]);
        assert_eq!(broken(&by_amount), BTreeSet::from([HOLDS_CLOSED]));
        assert_eq!(balances(&by_amount), (37_000, 12_000, 25_000));
    }

    /// The capture takes the money from the customer and gives it to the card scheme.
    #[test]
    fn a_capture_credits_the_card_scheme() {
        let f = hold_reference_match();
        assert_eq!(owed(&f, "cards"), 11_840);
        assert_eq!(owed(&f, "transfers"), 0);
    }

    /// MF-24, fault `lost-end`, seed 42: nothing tells the bank that the payment is over.
    #[test]
    fn a_lost_end_leaves_the_hold_with_no_sweeper() {
        for ending in ["capture", "reversal"] {
            let more = [(ENDING, word(ending))];
            let f = run("hold-amount", &more, &[lost_end()]);
            assert_eq!(broken(&f), BTreeSet::from([HOLDS_CLOSED]));
            assert_eq!(balances(&f), (50_000, 12_000, 38_000));
            assert!(markers(&f).contains(&"hold-late"));
            // The fix: the sweeper releases it at its expiry time.
            let f = run("hold-reference", &more, &[lost_end()]);
            assert_eq!(broken(&f), BTreeSet::new());
            assert_eq!(balances(&f), (50_000, 0, 50_000));
            assert_eq!(f.state.hold(), Some(HoldStatus::Expired));
        }
    }

    #[test]
    fn a_reversal_releases_the_hold_at_once() {
        for design in ["hold-amount", "hold-reference"] {
            let f = run(design, &[(ENDING, word("reversal"))], &[]);
            assert_eq!(broken(&f), BTreeSet::new());
            assert_eq!(
                table(&f).pop().unwrap(),
                line(580, 50_000, 0, 50_000, "released")
            );
            assert_eq!(markers(&f).last(), Some(&"done"));
        }
        let f = run("no-hold", &[(ENDING, word("reversal"))], &[]);
        assert_eq!(balances(&f), (50_000, 0, 50_000));
    }

    #[test]
    fn a_lost_release_is_sent_again() {
        let lost = fault("lost", "drop", "sweeper-to-holds", &[]);
        let f = run("hold-reference", &[], &[lost_end(), lost]);
        assert_eq!(f.state.hold(), Some(HoldStatus::Expired));
        assert_eq!(balances(&f), (50_000, 0, 50_000));
    }

    #[test]
    fn an_authorisation_above_available_is_declined() {
        for design in ["no-hold", "hold-amount", "hold-reference"] {
            let enough = run(design, &[(OPENING, eur(12_000))], &[]);
            assert!(markers(&enough).contains(&"approved"), "{design}");
            let short = run(design, &[(OPENING, eur(11_999))], &[]);
            assert!(markers(&short).contains(&"declined"), "{design}");
            assert_eq!(balances(&short), (11_999, 0, 11_999));
            assert_eq!(short.state.hold(), None);
            assert_eq!(markers(&short).last(), Some(&"done"));
        }
    }

    /// Equal is enough: the transfer can take the last cent that is available.
    #[test]
    fn a_transfer_can_take_all_of_available_and_not_more() {
        for (minor, left) in [(38_000, 0), (38_001, 38_000)] {
            let f = run(
                "hold-reference",
                &[(TRANSFER, eur(minor)), (TRANSFER_AFTER, ms(200))],
                &[],
            );
            assert_eq!(broken(&f), BTreeSet::new());
            let before_capture = &table(&f)[table(&f).len() - 2];
            assert_eq!(before_capture.3, left);
        }
    }

    #[test]
    fn a_second_copy_changes_nothing() {
        for (design, clean) in [
            ("no-hold", (38_160 - 10_000, 0, 38_160 - 10_000)),
            ("hold-amount", (28_160, 12_000, 16_160)),
            ("hold-reference", (28_160, 0, 28_160)),
        ] {
            let more = [(TRANSFER, eur(10_000))];
            assert_eq!(balances(&run(design, &more, &[])), clean);
            for edge in [
                "merchant-to-processor",
                "processor-to-merchant",
                "processor-to-authorisation",
                "authorisation-to-processor",
                "authorisation-to-ledger",
                "ledger-to-authorisation",
                "processor-to-ledger",
                "app-to-authorisation",
                "authorisation-to-app",
            ] {
                for nth in 1..=2 {
                    let twice = fault(
                        "twice",
                        "duplicate",
                        edge,
                        &[("nth", qty(nth, "messages")), ("after", ms(30))],
                    );
                    let f = run(design, &more, &[twice]);
                    assert_eq!(balances(&f), clean, "{design} {edge} {nth}");
                }
            }
        }
    }

    // ---- The rest --------------------------------------------------------------------------

    #[test]
    fn every_marker_is_reachable() {
        let runs = [
            no_hold_two_channels(),
            hold_two_channels(),
            hold_late_capture(),
            run("hold-amount", &[], &[lost_end()]),
            run("hold-reference", &[(ENDING, word("reversal"))], &[]),
            run("hold-reference", &[(OPENING, eur(0))], &[]),
        ];
        let seen: BTreeSet<&str> = runs.iter().flat_map(markers).collect();
        let declared: BTreeSet<&str> = MARKERS.iter().copied().collect();
        assert_eq!(seen, declared);
        assert_eq!(declared.len(), MARKERS.len());
    }

    #[test]
    fn only_the_design_with_an_expiry_has_a_sweeper() {
        for (design, has) in [
            ("no-hold", false),
            ("hold-amount", false),
            ("hold-reference", true),
        ] {
            let f = run(design, &[], &[]);
            let trace = &f.run.trace;
            assert_eq!(trace.actors().len(), if has { 7 } else { 6 });
            assert_eq!(
                trace.edges().iter().any(|e| e.from.as_str() == "sweeper"),
                has
            );
        }
    }

    #[test]
    fn the_extremes_run() {
        for design in ["no-hold", "hold-amount", "hold-reference"] {
            for name in [CAPTURE_AFTER, TRANSFER_AFTER, HOLD_FOR, LATENCY] {
                for value in [1, 60_000] {
                    let f = run(design, &[transfer(), (name, ms(value))], &[]);
                    let (ledger, held, available) = balances(&f);
                    assert_eq!(available, ledger - held);
                }
            }
        }
        let most = 1_000_000_000_000;
        let f = run(
            "hold-reference",
            &[
                (OPENING, cash(most, "KWD")),
                (AUTHORISED, cash(most, "KWD")),
                (CAPTURED, cash(most, "KWD")),
                (TRANSFER, cash(most, "KWD")),
            ],
            &[],
        );
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(balances(&f), (0, 0, 0));
    }

    #[test]
    fn all_the_amounts_have_one_currency() {
        for name in [AUTHORISED, CAPTURED, TRANSFER] {
            let got = try_run("hold-reference", &[(name, cash(100, "PHP"))], &[]);
            assert!(matches!(got, Err(Error::CurrencyMismatch)), "{name}");
        }
    }

    /// 50 ms is the budget for one scenario, in the browser. This is a debug build.
    #[test]
    fn a_scenario_is_small_and_fast() {
        for go in [
            no_hold_quiet,
            no_hold_two_channels,
            hold_two_channels,
            hold_amount_match,
            hold_reference_match,
            hold_late_capture,
        ] {
            let start = Instant::now();
            let f = go();
            assert!(start.elapsed().as_millis() < 50);
            assert!(f.run.trace.events().len() <= 70);
        }
    }

    #[test]
    fn the_registry_finds_the_model() {
        let m = sim_models::find("account-holds").unwrap();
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
    fn snapshot_no_hold_quiet() {
        insta::assert_snapshot!(render(&no_hold_quiet()));
    }

    #[test]
    fn snapshot_no_hold_two_channels() {
        insta::assert_snapshot!(render(&no_hold_two_channels()));
    }

    #[test]
    fn snapshot_hold_two_channels() {
        insta::assert_snapshot!(render(&hold_two_channels()));
    }

    #[test]
    fn snapshot_hold_amount_match() {
        insta::assert_snapshot!(render(&hold_amount_match()));
    }

    #[test]
    fn snapshot_hold_reference_match() {
        insta::assert_snapshot!(render(&hold_reference_match()));
    }

    #[test]
    fn snapshot_hold_late_capture() {
        insta::assert_snapshot!(render(&hold_late_capture()));
    }
}
