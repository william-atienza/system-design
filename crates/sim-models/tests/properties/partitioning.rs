//! Partitioning (P1-38): with one row for each merchant or with sub-accounts from the payment ID,
//! under every declared fault, the merchant total equals its credits and a payout is never more
//! than the total. Nine payments to one row are late. With sub-accounts they are not. A random
//! sub-account breaks the total after a second try.

use sim_core::Rng;
use sim_models::partitioning::AccountPartitioning;

use crate::common::{
    Params, assert_breaks, assert_holds, assert_refuses_bad_params, eur, ms, pick, sweep, word,
};

const ANSWER_IN_TIME: &str = "answer-in-time";
const MERCHANT_TOTAL: &str = "merchant-total";
const PAYOUT_COVERED: &str = "payout-covered";

fn some(rng: &mut Rng, design: &str, payout: &str) -> Params {
    vec![
        ("design", word(design)),
        ("payout", word(payout)),
        ("opening", eur(pick(rng, 1, 90_000))),
        ("amount", eur(pick(rng, 1, 40_000))),
        ("payout-amount", eur(pick(rng, 1, 200_000))),
        ("latency", ms(pick(rng, 1, 30))),
        ("gap", ms(pick(rng, 1, 30))),
        ("row-work", ms(pick(rng, 1, 60))),
        ("retry-after", ms(pick(rng, 0, 400))),
    ]
}

#[test]
fn the_money_is_right_in_each_design_under_each_fault() {
    for design in ["one-row", "sub-accounts"] {
        for payout in ["none", "one-part", "after-sweep"] {
            let params = |rng: &mut Rng| some(rng, design, payout);
            sweep(&AccountPartitioning, params, |seed, run, faults| {
                let what = format!("{design} {payout} seed {seed} {faults:?}");
                assert_holds(run, &[MERCHANT_TOTAL, PAYOUT_COVERED], &what);
            });
        }
    }
}

#[test]
fn one_hot_row_is_always_late() {
    for partitions in ["three", "six"] {
        let params = move |rng: &mut Rng| {
            vec![
                ("design", word("one-row")),
                ("partitions", word(partitions)),
                ("row-work", ms(pick(rng, 40, 60))),
            ]
        };
        assert_breaks(&AccountPartitioning, params, &[], ANSWER_IN_TIME);
    }
}

#[test]
fn each_parameter_refuses_a_bad_value() {
    assert_refuses_bad_params(&AccountPartitioning);
}
