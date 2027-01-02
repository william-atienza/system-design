//! The schema migration model (P1-40 slice G5). A change of a column in place, with 2 versions in
//! service, records 1.20 EUR for a payment of 120.00 EUR. Expand and contract records each amount
//! as paid, with the same payments. The expected events of the six runs are written by hand from
//! the contract of the lesson (`docs/models/schema-migration.md`).
//!
//! Every test sits in module `schema_migration`, so `cargo test -p sim-models schema_migration`
//! selects them.
#![cfg(feature = "module-g5")]
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::panic,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    reason = "test code: a failure should stop the test"
)]

mod schema_migration {
    use std::collections::BTreeSet;
    use std::fmt::Write as _;

    use sim_core::content::Part;
    use sim_core::model::{self, Finished, Model, Request};
    use sim_core::trace::{Amount, FaultEcho, InvariantStatus, Payload, Quantity, Value};
    use sim_core::{Currency, Error, Money, Slug, Text};
    use sim_models::schema_migration::{
        AMOUNT, AMOUNT_AS_PAID, COLUMNS_AGREE, DESIGN, FILL_GROUP, LATENCY, MARKERS,
        NO_REMOVED_COLUMN, OPENING, STEP, SchemaMigration, State,
    };

    /// The seed of each run of the lesson. The model draws no value from it.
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

    fn ms(n: i128) -> Value {
        qty(n, "milliseconds")
    }

    fn cash(minor: i128, currency: &str) -> Value {
        Value::Money(Money::from_minor(minor, Currency::from_code(currency).unwrap()).to_wire())
    }

    fn eur(minor: i128) -> Value {
        cash(minor, "EUR")
    }

    type Params<'a> = &'a [(&'a str, Value)];

    fn try_run(params: Params, faults: &[FaultEcho]) -> Result<Finished<State>, Error> {
        let mut r = Request::new(slug("test"), SEED);
        for (k, v) in params {
            r.params.insert(slug(k), v.clone()).unwrap();
        }
        for f in faults {
            r.faults.push(f.clone()).unwrap();
        }
        model::run(&SchemaMigration, &r)
    }

    fn run(params: Params) -> Finished<State> {
        try_run(params, &[]).unwrap()
    }

    // ---- The six runs of the lesson ----

    fn step(design: &str, step: &str) -> Finished<State> {
        run(&[(DESIGN, word(design)), (STEP, word(step))])
    }

    fn one_version_quiet() -> Finished<State> {
        run(&[(STEP, word("none"))])
    }

    fn in_place_two_versions() -> Finished<State> {
        step("in-place", "change")
    }

    fn expand_two_versions() -> Finished<State> {
        step("expand-contract", "change")
    }

    fn expand_old_writer() -> Finished<State> {
        step("expand-contract", "old-writer")
    }

    fn contract_early() -> Finished<State> {
        step("expand-contract", "contract-early")
    }

    fn contract_after_check() -> Finished<State> {
        step("expand-contract", "contract")
    }

    fn six() -> [Finished<State>; 6] {
        [
            one_version_quiet(),
            in_place_two_versions(),
            expand_two_versions(),
            expand_old_writer(),
            contract_early(),
            contract_after_check(),
        ]
    }

    // ---- Views of a trace ----

    fn show(value: &Value) -> String {
        match value {
            Value::Money(m) => format!("{}.{:02}", m.minor / 100, m.minor % 100),
            Value::Quantity(q) => format!("{} {}", q.qty, q.unit.as_str()),
            Value::Text(t) => t.as_str().to_owned(),
            Value::Null => "null".to_owned(),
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
                    if let Some(r) = &p.reference {
                        write!(s, " {}", r.as_str()).unwrap();
                    }
                    s
                }
                Payload::Receive(p) => format!("receive {}", op[&p.msg]),
                Payload::State(p) => format!(
                    "{} {} to {}",
                    e.actor.as_ref().unwrap().as_str(),
                    p.from.as_str(),
                    p.to.as_str()
                ),
                Payload::RowInsert(p) => {
                    let mut s = format!("{} insert {}", p.table.as_str(), p.key.as_str());
                    for (k, v) in p.row.iter() {
                        write!(s, ", {} {}", k.as_str(), show(v)).unwrap();
                    }
                    s
                }
                Payload::RowUpdate(p) => {
                    let mut s = format!("{} update {}", p.table.as_str(), p.key.as_str());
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

    // ---- The six runs: each event, in order ----

    const READY: &str = "0 ledger empty to in-euros [ready]";
    /// The rows of a table with one amount column.
    const ONE_COLUMN: [&str; 3] = [
        READY,
        "0 postings insert open-1, amount 500.00, credit w-1, debit bank (opening)",
        "0 postings insert open-2, amount 500.00, credit w-2, debit bank (opening)",
    ];
    /// The rows after the fill.
    const FILLED: [&str; 4] = [
        READY,
        "0 postings insert open-1, amount 500.00, amount-minor 50000, credit w-1, debit bank (opening)",
        "0 postings insert open-2, amount 500.00, amount-minor 50000, credit w-2, debit bank (opening)",
        "0 postings insert p-40, amount 120.00, amount-minor 12000, credit m-1, debit w-2 (opening)",
    ];

    /// The payment of our customer in euros, from `pay` at `t` ms. `minor` is ` amount-minor null,`
    /// in a table with 2 columns.
    fn paid_in_euros(t: u64, minor: &str) -> Vec<String> {
        vec![
            format!("{t} send pay 120.00 p-41 [pay-sent]"),
            format!("{t} app idle to waiting"),
            format!("{} receive pay", t + 4),
            format!("{} send post 120.00 p-41 [post-sent]", t + 4),
            format!("{} receive post", t + 8),
            format!(
                "{} postings insert p-41, amount 120.00,{minor} credit m-1, debit w-1 [posted]",
                t + 8
            ),
            format!("{} send posted 120.00 p-41", t + 8),
            format!("{} receive posted", t + 12),
            format!("{} send done 120.00 p-41 [done-sent]", t + 12),
            format!("{} receive done", t + 16),
            format!("{} app waiting to done", t + 16),
            format!("{} send balance 380.00 [balance-sent]", t + 16),
            format!("{} receive balance", t + 20),
        ]
    }

    const NULL_MINOR: &str = " amount-minor null,";

    fn check(f: &Finished<State>, parts: &[Vec<String>]) {
        assert_eq!(story(f), parts.concat());
    }

    fn lines(all: &[&str]) -> Vec<String> {
        all.iter().map(|s| (*s).to_owned()).collect()
    }

    #[test]
    fn one_version_writes_each_amount_as_paid() {
        let f = one_version_quiet();
        // The good day has its own names for 2 markers.
        let paid = paid_in_euros(20, "").into_iter().map(|l| {
            l.replace("[pay-sent]", "[quiet-pay-sent]")
                .replace("[done-sent]", "[quiet-done-sent]")
        });
        check(&f, &[lines(&ONE_COLUMN), paid.collect()]);
        assert_eq!(breaks(&f), []);
    }

    #[test]
    fn a_change_in_place_records_one_euro_twenty() {
        let f = in_place_two_versions();
        check(
            &f,
            &[
                lines(&ONE_COLUMN),
                lines(&[
                    "20 send convert [convert-sent]",
                    "24 receive convert",
                    "24 postings update open-1, amount 500.00 to 50000 (convert) [converted]",
                    "24 postings update open-2, amount 500.00 to 50000 (convert)",
                    "24 ledger in-euros to in-cents (convert)",
                    "24 send converted",
                    "28 receive converted",
                    "40 send post 120.00 p-40 [new-post-sent]",
                    "44 receive post",
                    "44 postings insert p-40, amount 12000, credit m-1, debit w-2",
                    "44 send posted 120.00 p-40",
                    "48 receive posted",
                    "60 send pay 120.00 p-41 [pay-sent]",
                    "60 app idle to waiting",
                    "64 receive pay",
                    "64 send post 120.00 p-41 [post-sent]",
                    "68 receive post",
                    "68 postings insert p-41, amount 120, credit m-1, debit w-1 [posted]",
                    "68 send posted 1.20 p-41",
                    "72 receive posted",
                    "72 send done 120.00 p-41 [done-sent]",
                    "76 receive done",
                    "76 app waiting to done",
                    "76 send balance 498.80 [balance-sent]",
                    "80 receive balance",
                ]),
            ],
        );
        // 240.00 EUR paid, 121.20 EUR recorded: 118.80 EUR are not in the ledger.
        assert_eq!(breaks(&f), [(68, AMOUNT_AS_PAID, 12_120, 24_000)]);
        assert_eq!(f.state.app(), "done");
    }

    #[test]
    fn expand_records_each_amount_as_paid() {
        let f = expand_two_versions();
        check(
            &f,
            &[
                lines(&[
                    READY,
                    "0 postings insert open-1, amount 500.00, amount-minor null, credit w-1, debit bank (opening)",
                    "0 postings insert open-2, amount 500.00, amount-minor null, credit w-2, debit bank (opening)",
                    "40 send post 120.00 p-40 [new-post-sent]",
                    "44 receive post",
                    "44 postings insert p-40, amount 120.00, amount-minor 12000, credit m-1, debit w-2",
                    "44 send posted 120.00 p-40",
                    "48 receive posted",
                ]),
                paid_in_euros(60, NULL_MINOR),
                lines(&[
                    "100 send fill [fill-sent]",
                    "104 receive fill",
                    "104 postings update open-1, amount-minor null to 50000 (fill-1) [filled]",
                    "104 postings update open-2, amount-minor null to 50000 (fill-1)",
                    "104 send filled",
                    "108 receive filled",
                    "108 send fill",
                    "112 receive fill",
                    "112 postings update p-41, amount-minor null to 12000",
                    "112 send filled [fill-ended]",
                    "116 receive filled",
                    "116 send check [check-sent]",
                    "120 receive check",
                    "120 send checked [check-clean]",
                    "124 receive checked",
                    "124 job idle to differ-0",
                ]),
            ],
        );
        assert_eq!(breaks(&f), []);
    }

    /// BK-43: old code does not know the new column.
    #[test]
    fn a_check_finds_the_row_of_an_old_writer() {
        let f = expand_old_writer();
        check(
            &f,
            &[
                lines(&FILLED),
                paid_in_euros(20, NULL_MINOR),
                lines(&[
                    "60 send check [check-sent]",
                    "64 receive check",
                    "64 send checked [check-found]",
                    "68 receive checked",
                    "68 job idle to differ-1",
                    "68 send fill [fill-sent]",
                    "72 receive fill",
                    "72 postings update p-41, amount-minor null to 12000 [filled]",
                    "72 send filled [fill-ended]",
                    "76 receive filled",
                    "76 send check",
                    "80 receive check",
                    "80 send checked [check-clean]",
                    "84 receive checked",
                    "84 job differ-1 to differ-0",
                ]),
            ],
        );
        assert_eq!(breaks(&f), [(64, COLUMNS_AGREE, 1, 0)]);
        assert_eq!(holds_again(&f, COLUMNS_AGREE), Some(80));
        assert_eq!(f.state.differ(), 0);
    }

    const DROPPED: [&str; 4] = [
        "postings update open-1, amount 500.00 to null (drop) [dropped]",
        "postings update open-2, amount 500.00 to null (drop)",
        "postings update p-40, amount 120.00 to null (drop)",
        "ledger in-euros to amount-removed (drop)",
    ];

    fn dropped(t: u64) -> Vec<String> {
        DROPPED.iter().map(|l| format!("{t} {l}")).collect()
    }

    #[test]
    fn an_early_contract_stops_the_payments_of_version_1() {
        let f = contract_early();
        check(
            &f,
            &[
                lines(&FILLED),
                lines(&["20 send drop-column [drop-sent]", "24 receive drop-column"]),
                dropped(24),
                lines(&[
                    "24 send dropped",
                    "28 receive dropped",
                    "40 send pay 120.00 p-41 [pay-sent]",
                    "40 app idle to waiting",
                    "44 receive pay",
                    "44 send post 120.00 p-41 [post-sent]",
                    "48 receive post",
                    "48 send error p-41 [post-refused]",
                    "52 receive error",
                    "52 send failed 120.00 p-41 [failed-sent]",
                    "56 receive failed",
                    "56 app waiting to failed",
                    "56 send read [read-sent]",
                    "60 receive read",
                    "60 send balance 500.00",
                    "64 receive balance",
                    "64 send balance 500.00 [balance-sent]",
                    "68 receive balance",
                ]),
            ],
        );
        assert_eq!(breaks(&f), [(48, NO_REMOVED_COLUMN, 1, 0)]);
        assert_eq!(f.state.table().len(), 3);
    }

    #[test]
    fn a_contract_after_the_check_breaks_no_rule() {
        let f = contract_after_check();
        check(
            &f,
            &[
                lines(&FILLED),
                lines(&[
                    "20 send check [check-sent]",
                    "24 receive check",
                    "24 send checked [check-clean]",
                    "28 receive checked",
                    "28 job idle to differ-0",
                    "28 send drop-column [drop-sent]",
                    "32 receive drop-column",
                ]),
                dropped(32),
                lines(&[
                    "32 send dropped",
                    "36 receive dropped",
                    "40 send post 120.00 p-42 [new-post-sent]",
                    "44 receive post",
                    "44 postings insert p-42, amount null, amount-minor 12000, credit m-1, debit w-2 [posted]",
                    "44 send posted 120.00 p-42",
                    "48 receive posted",
                ]),
            ],
        );
        assert_eq!(breaks(&f), []);
        assert_eq!(f.state.balance("w-2").unwrap().minor(), 26_000);
    }

    /// When an invariant that was violated holds again.
    fn holds_again(f: &Finished<State>, id: &str) -> Option<u64> {
        let mut broken = false;
        for e in f.run.trace.events() {
            if let Payload::Invariant(p) = &e.payload
                && p.id.as_str() == id
            {
                match p.status {
                    InvariantStatus::Violated => broken = true,
                    InvariantStatus::Holds if broken => return Some(e.t.as_millis()),
                    InvariantStatus::Holds => {}
                }
            }
        }
        None
    }

    #[test]
    fn the_amounts_of_the_app_views() {
        let runs = six();
        assert_eq!(amount_at(&runs[0], "quiet-pay-sent"), 12_000);
        assert_eq!(amount_at(&runs[0], "balance-sent"), 38_000);
        for (f, balance) in runs[1..].iter().zip([49_880, 38_000, 38_000, 50_000]) {
            assert_eq!(amount_at(f, "pay-sent"), 12_000);
            assert_eq!(amount_at(f, "balance-sent"), balance);
        }
    }

    /// The payments of the break and of the fix are at the same times, for compare mode.
    #[test]
    fn the_break_and_the_fix_have_the_same_payments() {
        let times = |f: &Finished<State>| -> Vec<(u64, String)> {
            let ids = [
                "new-post-sent",
                "pay-sent",
                "post-sent",
                "posted",
                "done-sent",
                "balance-sent",
            ];
            let all = f.run.trace.events().iter();
            all.filter_map(|e| {
                let m = e.annotations.marker.as_ref()?.as_str();
                ids.contains(&m).then(|| (e.t.as_millis(), m.to_owned()))
            })
            .collect()
        };
        assert_eq!(
            times(&in_place_two_versions()),
            times(&expand_two_versions())
        );
    }

    // ---- The messages ----

    /// The body of the message with this marker.
    fn body(f: &Finished<State>, marker: &str) -> Vec<String> {
        let all = f.run.trace.events().iter();
        let send = all
            .filter(|e| {
                e.annotations
                    .marker
                    .as_ref()
                    .is_some_and(|m| m.as_str() == marker)
            })
            .find_map(|e| match &e.payload {
                Payload::Send(p) => p.content.as_ref(),
                _ => None,
            })
            .unwrap();
        let fields = send.fields(Part::Body).iter();
        fields
            .map(|(name, v)| format!("{name} {}", show(v)))
            .collect()
    }

    /// Version 1 sends the same bytes in each run: its code does not change.
    #[test]
    fn version_1_always_sends_euros() {
        for f in &six()[..5] {
            assert_eq!(
                body(f, "post-sent"),
                [
                    "posting.amount 120.00",
                    "posting.credit m-1",
                    "posting.debit w-1",
                    "posting.id p-41"
                ]
            );
        }
    }

    #[test]
    fn version_2_sends_the_columns_of_its_step() {
        for (f, amounts) in [
            (in_place_two_versions(), vec!["posting.amount 12000"]),
            (
                expand_two_versions(),
                vec!["posting.amount 120.00", "posting.amount_minor 12000"],
            ),
            (contract_after_check(), vec!["posting.amount_minor 12000"]),
        ] {
            let got = body(&f, "new-post-sent");
            assert_eq!(got[..got.len() - 3], amounts);
        }
        assert_eq!(
            body(&contract_early(), "post-refused"),
            ["reason no column amount"]
        );
        assert_eq!(body(&expand_old_writer(), "check-found"), ["differ 1"]);
    }

    // ---- The rules ----

    /// The number of `fill` messages.
    fn fills(f: &Finished<State>) -> usize {
        story(f).iter().filter(|l| l.contains(" send fill")).count() / 2
    }

    #[test]
    fn a_fill_ends_with_a_group_that_is_not_full() {
        for (group, count) in [(1, 4), (2, 2), (3, 2), (4, 1)] {
            let f = run(&[(FILL_GROUP, qty(group, "rows"))]);
            assert_eq!(fills(&f), count, "{group}");
            assert_eq!(f.state.rows_that_differ(), 0, "{group}");
            assert_eq!(breaks(&f), [], "{group}");
        }
    }

    /// A column of whole numbers rounds. The amount is wrong for each payment of version 1.
    #[test]
    fn a_column_of_cents_rounds_the_euros_of_version_1() {
        for (paid, cell, recorded) in [(12_049, "120", 120), (12_050, "121", 121), (100, "1", 1)] {
            let params = [(DESIGN, word("in-place")), (AMOUNT, eur(paid))];
            let f = run(&params);
            let row = f.state.table().get("p-41").unwrap();
            assert_eq!(row.get(&slug(AMOUNT)), Some(&word(cell)));
            assert_eq!(f.state.balance("w-1").unwrap().minor(), 50_000 - recorded);
            assert_eq!(broken(&f), BTreeSet::from([AMOUNT_AS_PAID]));
        }
    }

    /// The change in place is correct when only one version is in service: version 2 writes cents.
    #[test]
    fn the_change_in_place_is_correct_for_version_2() {
        let f = in_place_two_versions();
        assert_eq!(f.state.balance("w-2").unwrap().minor(), 38_000);
    }

    // ---- Parameters and faults ----

    #[test]
    fn a_step_that_the_design_does_not_have_is_refused() {
        for s in ["old-writer", "contract-early", "contract"] {
            let got = try_run(&[(DESIGN, word("in-place")), (STEP, word(s))], &[]);
            assert!(matches!(got, Err(Error::Param(p)) if p.index == 1), "{s}");
        }
        assert_eq!(breaks(&step("in-place", "none")), []);
    }

    #[test]
    fn bad_values_are_refused() {
        for bad in [
            (AMOUNT, eur(50_001)),
            (AMOUNT, eur(99)),
            (AMOUNT, cash(12_000, "PHP")),
            (OPENING, eur(11_999)),
            (LATENCY, ms(0)),
            (FILL_GROUP, qty(5, "rows")),
        ] {
            let name = bad.0;
            assert!(
                matches!(try_run(&[bad], &[]), Err(Error::Param(_))),
                "{name}"
            );
        }
        assert_eq!(breaks(&run(&[(AMOUNT, eur(50_000))])), []);
    }

    #[test]
    fn the_model_supports_no_fault() {
        assert_eq!(SchemaMigration.supported_faults(), []);
        let lost = FaultEcho {
            id: slug("lost"),
            kind: slug("drop"),
            target: slug("app-to-payments-v1"),
            params: None,
        };
        assert!(matches!(try_run(&[], &[lost]), Err(Error::Fault(_))));
    }

    // ---- The contract with the lesson ----

    #[test]
    fn a_run_has_the_actors_and_the_edges_that_it_uses() {
        let all = ["app", "payments-v1", "payments-v2", "job", "ledger"];
        let sets: [(&[&str], usize); 6] = [
            (&["app", "payments-v1", "ledger"], 4),
            (&all, 8),
            (&all, 8),
            (&all, 8),
            (&all, 8),
            (&["payments-v2", "job", "ledger"], 4),
        ];
        for (f, (ids, edges)) in six().iter().zip(sets) {
            let got: Vec<&str> = f.run.trace.actors().iter().map(|a| a.id.as_str()).collect();
            assert_eq!(got, ids);
            assert_eq!(f.run.trace.edges().len(), edges);
        }
    }

    #[test]
    fn the_counts_of_the_messages_and_the_ends() {
        let counts = [(5, 40), (9, 80), (13, 124), (11, 84), (9, 68), (6, 48)];
        for (f, (count, end)) in six().iter().zip(counts) {
            let all = f.run.trace.events();
            let sent = all.iter().filter(|e| matches!(e.payload, Payload::Send(_)));
            assert_eq!(sent.count(), count);
            assert_eq!(all.last().unwrap().t.as_millis(), end);
        }
    }

    #[test]
    fn each_marker_is_in_a_run_of_the_lesson() {
        let runs = six();
        let seen: BTreeSet<&str> = runs.iter().flat_map(markers).collect();
        assert_eq!(seen, MARKERS.iter().copied().collect());
    }

    #[test]
    fn the_same_request_gives_the_same_run() {
        assert_eq!(six(), six());
    }
}
