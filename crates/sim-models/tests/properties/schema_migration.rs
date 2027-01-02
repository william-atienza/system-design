//! Schema migration (P1-40 slice G5): with expand and contract, each posting has the amount that
//! the customer paid, for each amount, latency and group of the fill. A change in place breaks the
//! amount of each payment of version 1, and an early contract stops those payments.

use sim_core::Rng;
use sim_models::schema_migration::SchemaMigration;

use crate::common::{
    Params, SEEDS, assert_breaks, assert_holds, assert_refuses_bad_params, eur, ms, pick, qty, rng,
    run, word,
};

const AMOUNT_AS_PAID: &str = "amount-as-paid";
const COLUMNS_AGREE: &str = "columns-agree";
const NO_REMOVED_COLUMN: &str = "no-removed-column";

fn some(rng: &mut Rng, design: &str, step: &str) -> Params {
    let amount = pick(rng, 100, 1_000_000);
    vec![
        ("design", word(design)),
        ("step", word(step)),
        ("amount", eur(amount)),
        ("opening", eur(amount + pick(rng, 0, 1_000_000))),
        ("latency", ms(pick(rng, 1, 60_000))),
        ("fill-group", qty(pick(rng, 1, 4), "rows")),
    ]
}

/// The fix direction. The model supports no fault, so the sweep has only parameters.
fn keeps(step: &str, ids: &[&str]) {
    for seed in 0..SEEDS {
        let params = some(&mut rng(seed), "expand-contract", step);
        let run = run(&SchemaMigration, seed, &params, &[]);
        assert_holds(&run, ids, &format!("{step}, seed {seed}"));
    }
}

#[test]
fn expand_and_contract_keeps_each_amount() {
    for step in ["none", "change", "old-writer", "contract-early", "contract"] {
        keeps(step, &[AMOUNT_AS_PAID]);
    }
}

#[test]
fn a_contract_after_the_check_keeps_each_rule() {
    let ids = [AMOUNT_AS_PAID, COLUMNS_AGREE, NO_REMOVED_COLUMN];
    keeps("contract", &ids);
}

#[test]
fn a_change_in_place_always_breaks_the_amount_of_version_1() {
    let params = |rng: &mut Rng| some(rng, "in-place", "change");
    assert_breaks(&SchemaMigration, params, &[], AMOUNT_AS_PAID);
}

#[test]
fn an_early_contract_always_stops_version_1() {
    let params = |rng: &mut Rng| some(rng, "expand-contract", "contract-early");
    assert_breaks(&SchemaMigration, params, &[], NO_REMOVED_COLUMN);
}

/// The old writer is before the check. With a longer latency, its row comes after the check.
#[test]
fn a_check_always_finds_the_row_of_an_old_writer() {
    let params = |rng: &mut Rng| {
        let mut p = some(rng, "expand-contract", "old-writer");
        p[4].1 = ms(pick(rng, 1, 39));
        p
    };
    assert_breaks(&SchemaMigration, params, &[], COLUMNS_AGREE);
}

#[test]
fn each_parameter_refuses_a_bad_value() {
    assert_refuses_bad_params(&SchemaMigration);
}
