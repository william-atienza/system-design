//! B7 decimals and rounding: the fixed variant never makes or loses a minor unit.

use std::collections::BTreeMap;

use sim_core::money::RATE_SCALE;
use sim_core::trace::{Payload, Side, Value, WireRate};
use sim_core::{Rate, Rng};
use sim_models::decimals::{CHARGE_REFUND_ZERO, Decimals, PARTS_EQUAL_WHOLE};

use crate::common::{
    self, SEEDS, assert_breaks, assert_holds, one_of, pick, qty, rng, run, sweep, wire, word,
};

const CALCULATIONS: [&str; 6] = ["payment", "fee", "statement", "interest", "split", "refund"];

fn rate(units: i128) -> Value {
    let wire: WireRate = Rate::from_units(units).to_wire().unwrap();
    Value::Rate(wire)
}

/// Any amount, rate, count, currency and mode, to the bounds of the parameters.
fn params(r: &mut Rng) -> common::Params {
    let top = 10_u64.pow(u32::try_from(pick(r, 1, 12)).unwrap());
    let currency = *one_of(r, &["EUR", "PHP", "JPY", "KWD"]);
    let scale = u64::try_from(RATE_SCALE).unwrap();
    let units = match r.below(3).unwrap() {
        // Rates such as 0.02 and 0.0035 give exact halves. Any other rate gives long fractions.
        0 => pick(r, 0, 1_000) * (RATE_SCALE / 1_000),
        1 => pick(r, 0, 200) * (RATE_SCALE / 10_000),
        _ => pick(r, 0, scale),
    };
    let most = *one_of(r, &[4, 40, 2_000_000]);
    vec![
        ("variant", word("fixed")),
        ("calculation", word(one_of(r, &CALCULATIONS))),
        ("rounding", word(one_of(r, &["half-up", "half-even"]))),
        ("split", word(one_of(r, &["two-parts", "three-parts"]))),
        ("amount", Value::Money(wire(pick(r, 1, top), currency))),
        ("rate", rate(units)),
        ("lines", qty(pick(r, 1, most), "lines")),
    ]
}

/// The credit minus the debit of each account, from the trace.
fn balances(run: &sim_core::model::Run) -> BTreeMap<String, i128> {
    let mut accounts = BTreeMap::new();
    for e in run.trace.events() {
        if let Payload::PostEntry(p) = &e.payload {
            let sign = if p.side == Side::Cr { 1 } else { -1 };
            *accounts.entry(p.account.as_str().to_owned()).or_default() += sign * p.amount.minor;
        }
    }
    accounts
}

fn text<'a>(p: &'a common::Params, name: &str) -> &'a str {
    match &p.iter().find(|(n, _)| *n == name).unwrap().1 {
        Value::Text(t) => t.as_str(),
        other => panic!("{name}: {other:?}"),
    }
}

/// `numerator / denominator` rounded on its own, so the check does not use the model's code.
fn round(numerator: i128, denominator: i128, mode: &str) -> i128 {
    let (q, r) = (numerator / denominator, numerator % denominator);
    let up = match mode {
        "half-even" => 2 * r > denominator || (2 * r == denominator && q % 2 == 1),
        _ => 2 * r >= denominator,
    };
    q + i128::from(up)
}

#[test]
fn fixed_never_makes_or_loses_a_minor_unit() {
    for seed in 0..SEEDS {
        let p = params(&mut rng(seed));
        let r = run(&Decimals, seed, &p, &[]);
        let what = format!("seed {seed}: {p:?}");
        assert_holds(&r, &[PARTS_EQUAL_WHOLE, CHARGE_REFUND_ZERO], &what);

        let accounts = balances(&r);
        assert_eq!(accounts.values().sum::<i128>(), 0, "{what}");
        let get = |name: &str| accounts.get(name).copied().unwrap_or(0);
        let Value::Money(amount) = &p[4].1 else {
            panic!("{what}")
        };
        let Value::Rate(rate) = &p[5].1 else {
            panic!("{what}")
        };
        let Value::Quantity(lines) = &p[6].1 else {
            panic!("{what}")
        };
        let units = Rate::parse(rate.as_str()).unwrap().units();
        let volume = amount.minor * lines.qty;
        let mode = text(&p, "rounding");
        // The money that left the payer is the correct amount, calculated here a second time.
        match text(&p, "calculation") {
            "payment" => assert_eq!(-get("customer"), volume, "{what}"),
            "fee" => {
                let fee = round(volume * units, RATE_SCALE, mode);
                assert_eq!(get("fee-income"), fee, "{what}");
            }
            "interest" => {
                let interest = round(volume * units, 365 * RATE_SCALE, mode);
                assert_eq!(get("customer"), interest, "{what}");
            }
            "statement" => {
                let each = |n: i128| round(n * amount.minor * units, RATE_SCALE, mode);
                let fees = each(1) + each(3) + each(5) + each(7);
                assert_eq!(get("fee-income"), fees, "{what}");
            }
            "split" => assert_eq!(-get("customer"), amount.minor, "{what}"),
            _ => assert!(accounts.values().all(|b| *b == 0), "{what}"),
        }
    }
}

#[test]
fn fixed_holds_under_every_declared_fault() {
    sweep(&Decimals, params, |seed, r, faults| {
        assert_holds(
            r,
            &[PARTS_EQUAL_WHOLE, CHARGE_REFUND_ZERO],
            &format!("seed {seed} {faults:?}"),
        );
    });
}

/// Each naive calculation breaks its invariant for a range of parameters, not for one example.
#[test]
fn naive_breaks() {
    let base = |calculation: &str, amount: i128| -> common::Params {
        vec![
            ("variant", word("naive")),
            ("calculation", word(calculation)),
            ("amount", common::eur(amount)),
        ]
    };
    // 0.004 EUR for each line: amount × 0.02 ends in 0.4 cent.
    assert_breaks(
        &Decimals,
        |r| {
            let mut p = base("fee", 50 * pick(r, 0, 500) + 20);
            p.push(("lines", qty(pick(r, 2, 2_000_000), "lines")));
            p
        },
        &[],
        PARTS_EQUAL_WHOLE,
    );
    // Divided 70/30, the two parts end in exactly half a cent, and both round up.
    assert_breaks(
        &Decimals,
        |r| base("split", 10 * pick(r, 0, 100_000) + 5),
        &[],
        PARTS_EQUAL_WHOLE,
    );
    // 5.479 cents each day. The break shows from the second day.
    assert_breaks(
        &Decimals,
        |r| {
            let mut p = base("interest", 100_000);
            p.push(("lines", qty(pick(r, 2, 365), "lines")));
            p
        },
        &[],
        PARTS_EQUAL_WHOLE,
    );
    assert_breaks(
        &Decimals,
        |r| {
            let mut p = base("payment", 1_999);
            p.push(("lines", qty(pick(r, 1, 2_000_000), "lines")));
            p
        },
        &[],
        PARTS_EQUAL_WHOLE,
    );
    // Fees that end in exactly half a cent.
    assert_breaks(
        &Decimals,
        |r| base("refund", 50 * pick(r, 0, 100_000) + 25),
        &[],
        CHARGE_REFUND_ZERO,
    );
    assert_breaks(
        &Decimals,
        |r| base("statement", 50 * pick(r, 0, 100_000) + 25),
        &[],
        PARTS_EQUAL_WHOLE,
    );
}

#[test]
fn refuses_bad_params() {
    common::assert_refuses_bad_params(&Decimals);
}
