//! The double-entry ledger (P1-03): one balanced entry keeps the money; single writes lose it.

use sim_core::Rng;
use sim_models::ledger::LedgerModel;

use crate::common::{
    Params, assert_breaks, assert_holds, assert_refuses_bad_params, eur, fault, ms, one_of, pick,
    qty, sweep, word,
};

const DEBITS_EQUAL_CREDITS: &str = "debits-equal-credits";
const TOTAL_CONSERVED: &str = "total-conserved";

fn double_entry(rng: &mut Rng) -> Params {
    vec![
        ("variant", word("double-entry")),
        ("amount", eur(pick(rng, 1, 100_000))),
        ("fee", eur(pick(rng, 0, 500))),
        ("fee-leg", word(one_of(rng, &["present", "missing"]))),
        ("opening", eur(pick(rng, 0, 100_000))),
        ("latency", ms(pick(rng, 1, 100))),
    ]
}

#[test]
fn double_entry_holds_under_every_declared_fault() {
    sweep(&LedgerModel, double_entry, |seed, run, faults| {
        let what = format!("seed {seed} {faults:?}");
        assert_holds(run, &[DEBITS_EQUAL_CREDITS, TOTAL_CONSERVED], &what);
    });
}

#[test]
fn single_entry_loses_money_in_a_crash_between_the_writes() {
    assert_breaks(
        &LedgerModel,
        |rng| {
            vec![
                ("variant", word("single-entry")),
                ("amount", eur(pick(rng, 1, 50_000))),
            ]
        },
        &[fault(
            "crash",
            "crash-after-commit",
            "transfers",
            &[("nth", qty(1, "commits"))],
        )],
        TOTAL_CONSERVED,
    );
}

#[test]
fn with_no_check_a_missing_fee_leg_changes_the_total() {
    for variant in ["single-entry", "one-transaction"] {
        assert_breaks(
            &LedgerModel,
            |rng| {
                vec![
                    ("variant", word(variant)),
                    ("fee", eur(pick(rng, 1, 500))),
                    ("fee-leg", word("missing")),
                ]
            },
            &[],
            TOTAL_CONSERVED,
        );
    }
}

#[test]
fn out_of_range_parameters_are_refused() {
    assert_refuses_bad_params(&LedgerModel);
}
