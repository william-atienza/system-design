//! The decimals and rounding model (P1-73): each named scenario gives the numbers of lesson B7,
//! the fixed variant holds both invariants with the same parameters, and the integer version of
//! IEEE 754 binary64 agrees with the hardware. Snapshots (`insta`) pin the scenarios of the lesson.
//!
//! Every test sits in module `decimals`, so `cargo test -p sim-models decimals` selects them all.
#![cfg(feature = "module-b")]
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    reason = "test code: a failure should stop the test"
)]

mod decimals {
    use std::collections::BTreeSet;
    use std::fmt::Write as _;

    use sim_core::invariant::Ledger as _;
    use sim_core::model::{self, Finished, Request};
    use sim_core::trace::{
        FaultEcho, Fields, InvariantPayload, InvariantStatus, Payload, Quantity, Side, Value,
        WireMoney, WireRate,
    };
    use sim_core::{Currency, Money, Rng, Slug, Text, Trace};
    use sim_models::decimals::{CHARGE_REFUND_ZERO, Decimals, MARKERS, PARTS_EQUAL_WHOLE, State};
    use sim_models::decimals_naive_f64::{Binary64, in_32_bits, round_half_ceiling};

    const SEED: u64 = 73;

    /// The parameters of a run, without the variant.
    #[derive(Clone, Copy)]
    struct Case {
        calculation: &'static str,
        amount: (i128, &'static str),
        rate: &'static str,
        lines: i128,
        rounding: &'static str,
        split: &'static str,
    }

    const fn case(calculation: &'static str, minor: i128) -> Case {
        Case {
            calculation,
            amount: (minor, "EUR"),
            rate: "0.02",
            lines: 2_000_000,
            rounding: "half-up",
            split: "two-parts",
        }
    }

    // The six scenarios of the lesson.
    const PAYMENT_FLOAT: Case = Case {
        lines: 3,
        ..case("payment", 1_999)
    };
    const FEE_BATCH: Case = case("fee", 1_270);
    const STATEMENT_MODES: Case = case("statement", 25);
    const INTEREST_DAILY: Case = Case {
        lines: 30,
        ..case("interest", 100_000)
    };
    const SPLIT_70_30: Case = case("split", 5);
    const REFUND_SIGN: Case = case("refund", 125);

    // The same calculations with other parameters, for the other catalogue entries.
    const PAYMENT_YEN: Case = Case {
        amount: (1_200, "JPY"),
        lines: 1,
        ..case("payment", 0)
    };
    const PAYMENT_DINAR: Case = Case {
        amount: (12_000, "KWD"),
        lines: 1,
        ..case("payment", 0)
    };
    const FEE_LINES: Case = Case {
        lines: 3,
        ..case("fee", 1_270)
    };
    const FEE_ZERO: Case = Case {
        rate: "0.003",
        lines: 1_000,
        ..case("fee", 100)
    };
    const FEE_OVERFLOW: Case = case("fee", 200_000);
    const SPLIT_THIRDS: Case = Case {
        split: "three-parts",
        ..case("split", 1_000)
    };

    fn slug(s: &str) -> Slug {
        Slug::new(s).unwrap()
    }

    fn word(s: &str) -> Value {
        Value::Text(Text::new(s).unwrap())
    }

    fn qty(qty: i128, unit: &str) -> Value {
        Value::Quantity(Quantity {
            qty,
            unit: slug(unit),
        })
    }

    fn money((minor, code): (i128, &str)) -> WireMoney {
        Money::from_minor(minor, Currency::from_code(code).unwrap()).to_wire()
    }

    fn run_with(variant: &str, c: Case, faults: &[FaultEcho]) -> Finished<State> {
        let mut r = Request::new(slug("test"), SEED);
        for (name, value) in [
            ("variant", word(variant)),
            ("calculation", word(c.calculation)),
            ("rounding", word(c.rounding)),
            ("split", word(c.split)),
            ("amount", Value::Money(money(c.amount))),
            ("rate", Value::Rate(WireRate::new(c.rate).unwrap())),
            ("lines", qty(c.lines, "lines")),
        ] {
            r.params.insert(slug(name), value).unwrap();
        }
        for f in faults {
            r.faults.push(f.clone()).unwrap();
        }
        model::run(&Decimals, &r).unwrap()
    }

    fn naive(c: Case) -> Finished<State> {
        run_with("naive", c, &[])
    }

    fn fixed(c: Case) -> Finished<State> {
        run_with("fixed", c, &[])
    }

    /// The last value of invariant `id`: measured and expected, in minor units.
    fn last(f: &Finished<State>, id: &str) -> (i128, i128) {
        let p = checks(&f.run.trace, id).next_back().unwrap();
        (p.measured.value(), p.expected.value())
    }

    fn checks<'a>(
        t: &'a Trace,
        id: &'a str,
    ) -> impl DoubleEndedIterator<Item = &'a InvariantPayload> {
        t.events().iter().filter_map(move |e| match &e.payload {
            Payload::Invariant(p) if p.id.as_str() == id => Some(p),
            _ => None,
        })
    }

    fn parts(f: &Finished<State>) -> (i128, i128) {
        last(f, PARTS_EQUAL_WHOLE)
    }

    fn net(f: &Finished<State>) -> i128 {
        last(f, CHARGE_REFUND_ZERO).0
    }

    fn holds(f: &Finished<State>) -> bool {
        [PARTS_EQUAL_WHOLE, CHARGE_REFUND_ZERO]
            .iter()
            .all(|id| checks(&f.run.trace, id).all(|p| p.status == InvariantStatus::Holds))
    }

    /// Debits equal credits, in every run: a rounding break never shows as a broken entry.
    fn assert_balanced(f: &Finished<State>) {
        let side = |s: Side| -> i128 {
            let lines = f.state.journal().postings().iter();
            lines
                .filter(|p| p.side == s)
                .map(|p| p.amount.minor())
                .sum()
        };
        assert_eq!(side(Side::Dr), side(Side::Cr));
    }

    fn markers(t: &Trace) -> Vec<&str> {
        t.events()
            .iter()
            .filter_map(|e| e.annotations.marker.as_ref().map(Slug::as_str))
            .collect()
    }

    /// The amounts in the column `posted`, in row order.
    fn posted(f: &Finished<State>) -> Vec<i128> {
        let posted = slug("posted");
        f.state
            .table()
            .rows()
            .filter_map(|(_, row)| match row.get(&posted) {
                Some(Value::Money(m)) => Some(m.minor),
                _ => None,
            })
            .collect()
    }

    /// The column `exact-eur`, in row order.
    fn exact(f: &Finished<State>) -> Vec<String> {
        exact_in(f, "eur")
    }

    /// The column `exact-<currency>`, in row order.
    fn exact_in(f: &Finished<State>, currency: &str) -> Vec<String> {
        let exact = slug(&format!("exact-{currency}"));
        f.state
            .table()
            .rows()
            .filter_map(|(_, row)| match row.get(&exact) {
                Some(Value::Text(t)) => Some(t.as_str().to_owned()),
                _ => None,
            })
            .collect()
    }

    /// MF-32 and MF-46: 19.99 × 100 as a binary float is 1998.9999999999998.
    #[test]
    fn payment_float_loses_one_cent_on_each_line() {
        let f = naive(PAYMENT_FLOAT);
        let float = Binary64::parse(1_999, 2).unwrap().times(100).unwrap();
        assert_eq!(float.to_decimal().unwrap(), "1998.9999999999998");
        // The table shows the first four decimals, and does not round them.
        assert_eq!(exact(&f), ["19.989999"; 3]);
        assert_eq!(posted(&f), [1_998; 3]);
        assert_eq!(parts(&f), (5_994, 5_997));
        // The break grows with the volume: 20,000.00 EUR on 2,000,000 lines.
        let big = naive(Case {
            lines: 2_000_000,
            ..PAYMENT_FLOAT
        });
        let wrapped = in_32_bits(1_998 * 2_000_000).unwrap();
        assert_eq!(parts(&big), (wrapped, 3_998_000_000));
        assert_eq!(big.state.posted().minor(), 3_998_000_000 - 2_000_000);
        let f = fixed(PAYMENT_FLOAT);
        assert_eq!(parts(&f), (5_997, 5_997));
        assert!(holds(&f));
    }

    /// MF-34: the factor 100 is wrong for a currency with zero or three decimals.
    #[test]
    fn a_fixed_factor_of_100_is_wrong_for_yen_and_dinar() {
        assert_eq!(parts(&naive(PAYMENT_YEN)), (120_000, 1_200));
        assert_eq!(parts(&naive(PAYMENT_DINAR)), (1_200, 12_000));
        for c in [PAYMENT_YEN, PAYMENT_DINAR] {
            assert!(markers(&naive(c).run.trace).contains(&"wrong-exponent"));
            assert!(holds(&fixed(c)));
        }
    }

    /// MF-33 and the stakes of the lesson: 2,000,000 postings × 0.004 EUR = 8,000.00 EUR.
    #[test]
    fn fee_batch_breaks_by_eight_thousand_euro() {
        let f = naive(FEE_BATCH);
        assert_eq!(exact(&f), ["0.254", "0.254", "0.254", "507999.238"]);
        assert_eq!(posted(&f), [25, 25, 25, 49_999_925]);
        assert_eq!(parts(&f), (50_000_000, 50_800_000));
        let steps: Vec<i128> = checks(&f.run.trace, PARTS_EQUAL_WHOLE)
            .map(|p| p.discrepancy.value())
            .collect();
        // One line looks correct. The break shows at the second line.
        assert_eq!(steps, [0, 0, -1, -1, -800_000]);
        assert!(f.run.trace.events().len() < 50, "the bulk is one message");

        let f = fixed(FEE_BATCH);
        assert_eq!(posted(&f), [26, 25, 25, 50_799_924]);
        assert_eq!(parts(&f), (50_800_000, 50_800_000));
        assert!(holds(&f));
        // Half-even does not repair it: 25.4 is not a half.
        let even = naive(Case {
            rounding: "half-even",
            ..FEE_BATCH
        });
        assert_eq!(parts(&even), (50_000_000, 50_800_000));
    }

    /// MF-57: three lines of 0.25 on a statement with a total of 0.76.
    #[test]
    fn fee_lines_do_not_add_to_the_total() {
        let f = naive(FEE_LINES);
        assert_eq!(posted(&f), [25, 25, 25]);
        assert_eq!(parts(&f), (75, 76));
        let f = fixed(FEE_LINES);
        assert_eq!(posted(&f), [26, 25, 25]);
        assert_eq!(parts(&f), (76, 76));
    }

    /// MF-53: 0.3% of 1.00 EUR is 0.3 cent, which rounds to zero.
    #[test]
    fn a_small_fee_rounds_to_zero() {
        let f = naive(FEE_ZERO);
        assert_eq!(parts(&f), (0, 300));
        assert_eq!(f.state.journal().entries(), 0);
        assert!(markers(&f.run.trace).contains(&"rounded-to-zero"));
        let f = fixed(FEE_ZERO);
        assert_eq!(parts(&f), (300, 300));
        assert!(holds(&f));
    }

    /// MF-35: 2,000,000 fees of 40.00 EUR do not fit in 32 bits.
    #[test]
    fn a_32_bit_total_wraps() {
        let f = naive(FEE_OVERFLOW);
        assert_eq!(parts(&f), (-589_934_592, 8_000_000_000));
        assert_eq!(
            f.state.posted().minor(),
            8_000_000_000,
            "each entry is right"
        );
        assert!(markers(&f.run.trace).contains(&"total-wrapped"));
        assert!(holds(&fixed(FEE_OVERFLOW)));
    }

    /// MF-48: fees of 0.5, 1.5, 2.5 and 3.5 cents in two services.
    #[test]
    fn two_rounding_modes_disagree_on_halves_only() {
        let even_case = Case {
            rounding: "half-even",
            ..STATEMENT_MODES
        };
        let up = naive(STATEMENT_MODES);
        assert_eq!(exact(&up), ["0.005", "0.015", "0.025", "0.035"]);
        assert_eq!(posted(&up), [1, 2, 3, 4]);
        assert_eq!(parts(&up), (10, 8));
        assert!(markers(&up.run.trace).contains(&"mode-mismatch"));
        let even = naive(even_case);
        assert_eq!(posted(&even), [0, 2, 2, 4]);
        assert_eq!(parts(&even), (8, 8));
        assert!(holds(&even));
        // With one mode in the two services, each mode holds.
        let up = fixed(STATEMENT_MODES);
        assert_eq!(parts(&up), (10, 10));
        assert!(holds(&up) && holds(&fixed(even_case)));
        // The two sides of the compare pair have these markers in common, in this order.
        for f in [&up, &even, &naive(STATEMENT_MODES), &fixed(even_case)] {
            let common = ["start", "rounded-alone", "first-posted", "total-sent"];
            let found: Vec<&str> = markers(&f.run.trace)
                .into_iter()
                .filter(|m| common.contains(m))
                .collect();
            assert_eq!(found, common);
        }
    }

    /// MF-34: 1 270 minor units are 1 270 JPY, 12.70 EUR or 1.270 KWD. The table shows the exact fee
    /// in the main unit of its currency.
    #[test]
    fn an_exact_fee_uses_the_minor_digits_of_its_currency() {
        for (code, column, text) in [
            ("JPY", "jpy", "25.4"),
            ("EUR", "eur", "0.254"),
            ("KWD", "kwd", "0.0254"),
        ] {
            let c = Case {
                amount: (1_270, code),
                ..FEE_LINES
            };
            for f in [naive(c), fixed(c)] {
                assert_eq!(exact_in(&f, column), [text; 3]);
            }
        }
    }

    /// MF-50: 1,000.00 EUR at 2% for 30 days.
    #[test]
    fn daily_rounding_drifts_from_the_contract() {
        let f = naive(INTEREST_DAILY);
        assert_eq!(exact(&f), ["0.054795", "0.054795", "0.054795", "1.479452"]);
        assert_eq!(parts(&f), (150, 164));
        let f = fixed(INTEREST_DAILY);
        assert_eq!(parts(&f), (164, 164));
        assert_eq!(f.state.journal().entries(), 1);
        assert!(holds(&f));
    }

    /// MF-33 and BK-23: 0.05 EUR divided 70/30.
    #[test]
    fn a_split_neither_makes_nor_loses_a_cent() {
        for rounding in ["half-up", "half-even"] {
            let c = Case {
                rounding,
                ..SPLIT_70_30
            };
            let f = naive(c);
            assert_eq!(exact(&f), ["0.035", "0.015"]);
            assert_eq!(posted(&f), [4, 2]);
            assert_eq!(parts(&f), (6, 5));
            let f = fixed(c);
            assert_eq!(posted(&f), [4, 1]);
            assert!(holds(&f));
        }
        let f = naive(SPLIT_THIRDS);
        assert_eq!(posted(&f), [333, 333, 333]);
        assert_eq!(parts(&f), (999, 1_000));
        let f = fixed(SPLIT_THIRDS);
        assert_eq!(posted(&f), [334, 333, 333]);
        assert!(holds(&f));
    }

    /// MF-54: a fee of 2.5 cents and its full refund.
    #[test]
    fn a_refund_gives_back_the_same_amount() {
        let f = naive(REFUND_SIGN);
        assert_eq!(exact(&f), ["0.025", "\u{2212}0.025"]);
        assert_eq!(posted(&f), [3, -2]);
        assert_eq!(net(&f), 1);
        assert_eq!(parts(&f), (0, 0));
        let f = fixed(REFUND_SIGN);
        assert_eq!(posted(&f), [3, -3]);
        assert_eq!(net(&f), 0);
        assert!(holds(&f));
    }

    const ALL: [Case; 12] = [
        PAYMENT_FLOAT,
        FEE_BATCH,
        STATEMENT_MODES,
        INTEREST_DAILY,
        SPLIT_70_30,
        REFUND_SIGN,
        PAYMENT_YEN,
        PAYMENT_DINAR,
        FEE_LINES,
        FEE_ZERO,
        FEE_OVERFLOW,
        SPLIT_THIRDS,
    ];

    #[test]
    fn every_scenario_breaks_naive_holds_fixed_and_balances() {
        let mut seen = BTreeSet::new();
        for c in ALL {
            let (bad, good) = (naive(c), fixed(c));
            assert!(!holds(&bad) && holds(&good), "{}", c.calculation);
            for (f, end) in [(&bad, "break-found"), (&good, "totals-match")] {
                assert_balanced(f);
                assert_eq!(markers(&f.run.trace).last(), Some(&end));
                seen.extend(markers(&f.run.trace).into_iter().map(str::to_owned));
            }
        }
        let declared: BTreeSet<String> = MARKERS.iter().map(|m| (*m).to_owned()).collect();
        assert_eq!(seen, declared, "every marker is reachable");
    }

    /// A late line changes the order, not the result.
    #[test]
    fn a_delay_does_not_change_the_totals() {
        for edge in [
            "payments-to-calculator",
            "calculator-to-ledger",
            "ledger-to-control",
        ] {
            let mut params = Fields::new();
            params
                .insert(slug("by"), qty(5_000, "milliseconds"))
                .unwrap();
            let delay = FaultEcho {
                id: slug("late"),
                kind: slug("delay"),
                target: slug(edge),
                params: Some(params),
            };
            for c in ALL {
                for variant in ["naive", "fixed"] {
                    let late = run_with(variant, c, core::slice::from_ref(&delay));
                    let on_time = run_with(variant, c, &[]);
                    assert_eq!(late.run.faults.outcomes[0].effects, 1);
                    assert_eq!(parts(&late), parts(&on_time), "{} {edge}", c.calculation);
                    assert_eq!(net(&late), net(&on_time));
                    assert!(variant == "naive" || holds(&late));
                }
            }
        }
    }

    /// Everything the hardware says about `minor / 10^decimals × factor`.
    #[expect(
        clippy::float_arithmetic,
        clippy::cast_precision_loss,
        clippy::cast_possible_truncation,
        reason = "P1-73, plan section \"Decimal and rounding problems in ledgers\": the only float \
                  use of the workspace. It proves the integer version of binary64 (B7)"
    )]
    fn assert_agrees(minor: i64, decimals: u8, factor: i32) {
        let ours = Binary64::parse(i128::from(minor), decimals).unwrap();
        let scale = [1.0_f64, 10.0, 100.0, 1_000.0][usize::from(decimals)];
        let real = minor as f64 / scale;
        assert_eq!(ours.to_bits().unwrap(), real.to_bits(), "{minor} / {scale}");
        let ours = ours.times(i128::from(factor)).unwrap();
        let real = real * f64::from(factor);
        assert_eq!(
            ours.to_bits().unwrap(),
            real.to_bits(),
            "{minor} / {scale} × {factor}"
        );
        assert_eq!(ours.truncate().unwrap(), i128::from(real as i64), "{real}");
        if real < 0.1 {
            assert!(ours.to_decimal().is_err(), "{real}");
            return;
        }
        // 17 significant digits always read back as the same value.
        let text = ours.to_decimal().unwrap();
        assert_eq!(
            text.parse::<f64>().unwrap().to_bits(),
            real.to_bits(),
            "{text}"
        );
        let digits = text.trim_start_matches(['0', '.']).replace('.', "");
        assert!(digits.trim_end_matches('0').len() <= 17, "{text}");
    }

    #[test]
    fn binary64_agrees_with_the_hardware() {
        for decimals in [0, 1, 2, 3] {
            for minor in 1..=50_000 {
                assert_agrees(minor, decimals, 100);
            }
        }
        // The whole range of the parameter `amount`, and other factors.
        let mut rng = Rng::from_seed(SEED);
        for n in 0..200_000_u32 {
            let top = 10_u64.pow(n % 13);
            let minor = i64::try_from(rng.between(1, top).unwrap()).unwrap();
            let decimals = u8::try_from(rng.between(0, 3).unwrap()).unwrap();
            let factor = i32::try_from(rng.between(1, 1_000).unwrap()).unwrap();
            assert_agrees(minor, decimals, factor);
        }
        for minor in [1, 999_999_999_999, 1_000_000_000_000] {
            for decimals in 0..=3 {
                assert_agrees(minor, decimals, 100);
            }
        }
    }

    /// The parser itself: `"19.99"` as text gives the same bits.
    #[test]
    fn binary64_agrees_with_a_text_parser() {
        for minor in 1..=20_000_i128 {
            let text = format!("{}.{:02}", minor / 100, minor % 100);
            let bits = text.parse::<f64>().unwrap().to_bits();
            assert_eq!(
                Binary64::parse(minor, 2).unwrap().to_bits(),
                Ok(bits),
                "{text}"
            );
        }
        let x = Binary64::parse(1_999, 2).unwrap();
        assert_eq!(x.to_bits(), Ok(0x4033_fd70_a3d7_0a3d));
        assert_eq!(x.times(100).unwrap().to_bits(), Ok(0x409f_3bff_ffff_ffff));
    }

    #[test]
    fn binary64_refuses_values_out_of_range() {
        for (minor, decimals) in [(0, 2), (-1, 2), (1 << 53, 0), (1, 4)] {
            assert!(Binary64::parse(minor, decimals).is_err());
        }
        let one = Binary64::parse(1, 0).unwrap();
        assert!(one.times(0).is_err() && one.times(1_001).is_err());
    }

    #[test]
    fn half_ceiling_and_32_bits() {
        let got: Vec<i128> = [25, 24, 35, -25, -26, -24, -35, 0]
            .into_iter()
            .map(|n| round_half_ceiling(n, 10).unwrap())
            .collect();
        assert_eq!(got, [3, 2, 4, -2, -3, -2, -3, 0]);
        for n in [0, 1, -1, 2_147_483_647, -2_147_483_648] {
            assert_eq!(in_32_bits(n), Ok(n));
        }
        assert_eq!(in_32_bits(2_147_483_648), Ok(-2_147_483_648));
        assert_eq!(in_32_bits(1 << 32), Ok(0));
    }

    fn render(f: &Finished<State>) -> String {
        let mut out = String::new();
        for e in f.run.trace.events() {
            let actor = e.actor.as_ref().map_or("-", |a| a.as_str());
            let marker = e
                .annotations
                .marker
                .as_ref()
                .map_or(String::new(), |m| format!(" [{}]", m.as_str()));
            writeln!(
                out,
                "{:>4} {:>5}ms {} {actor}{marker} {:?}",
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
    fn snapshot_payment_float_naive() {
        insta::assert_snapshot!(render(&naive(PAYMENT_FLOAT)));
    }

    #[test]
    fn snapshot_fee_batch_naive() {
        insta::assert_snapshot!(render(&naive(FEE_BATCH)));
    }

    #[test]
    fn snapshot_fee_batch_fixed() {
        insta::assert_snapshot!(render(&fixed(FEE_BATCH)));
    }

    #[test]
    fn snapshot_statement_modes_naive() {
        insta::assert_snapshot!(render(&naive(STATEMENT_MODES)));
    }

    #[test]
    fn snapshot_interest_daily_naive() {
        insta::assert_snapshot!(render(&naive(INTEREST_DAILY)));
    }

    #[test]
    fn snapshot_split_70_30_naive() {
        insta::assert_snapshot!(render(&naive(SPLIT_70_30)));
    }

    #[test]
    fn snapshot_refund_sign_naive() {
        insta::assert_snapshot!(render(&naive(REFUND_SIGN)));
    }
}
