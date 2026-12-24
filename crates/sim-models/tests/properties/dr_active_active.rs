//! Active-active regions (P1-36): `home` posts no more money than an account has under any declared
//! fault. `nearest` posts more when the second payment comes before the copy of the first one.

use sim_core::Rng;
use sim_core::model;
use sim_models::dr_active_active::{Account, DrActiveActive, Region};

use crate::common::{
    Params, SEEDS, assert_breaks, assert_holds, assert_refuses_bad_params, eur, fault, ms, pick,
    qty, request, rng, sweep, word,
};

const ACCOUNT_NOT_OVERDRAWN: &str = "account-not-overdrawn";
const ANSWER_ON_TIME: &str = "answer-on-time";

fn timing(rng: &mut Rng, variant: &str) -> Params {
    vec![
        ("variant", word(variant)),
        ("payments", qty(pick(rng, 1, 4), "payments")),
        ("gap", ms(pick(rng, 1, 600))),
        ("opening", eur(pick(rng, 1, 100_000))),
        ("amount", eur(pick(rng, 1, 100_000))),
        ("latency", ms(pick(rng, 1, 100))),
        ("region-latency", ms(pick(rng, 1, 200))),
        ("copy-lag", ms(pick(rng, 1, 600))),
        ("retry-after", ms(pick(rng, 50, 500))),
    ]
}

#[test]
fn home_overdraws_no_account_under_every_declared_fault() {
    let params = |rng: &mut Rng| timing(rng, "home");
    sweep(&DrActiveActive, params, |seed, run, faults| {
        let what = format!("seed {seed} {faults:?}");
        assert_holds(run, &[ACCOUNT_NOT_OVERDRAWN], &what);
    });
}

/// With no fault, each payment gets an answer, the two regions have the same balances, and `paid`
/// is true for each posted payment only.
#[test]
fn home_answers_each_payment_with_no_fault() {
    for seed in 0..SEEDS {
        let params = timing(&mut rng(seed), "home");
        let done = model::run(&DrActiveActive, &request(seed, &params, &[])).unwrap();
        let what = format!("seed {seed}");
        assert_holds(&done.run, &[ACCOUNT_NOT_OVERDRAWN, ANSWER_ON_TIME], &what);
        assert_eq!(done.state.app_state(), "done", "{what}");
        for account in [Account::One, Account::Two] {
            assert_eq!(
                done.state.balance(Region::A, account),
                done.state.balance(Region::B, account),
                "{what}"
            );
            assert!(
                done.state.balance(Region::A, account).minor() >= 0,
                "{what}"
            );
        }
        for payment in 1..=4 {
            let home = Account::of(payment).home();
            assert_eq!(
                done.state.answer(payment),
                done.state.row(home, payment),
                "{what}"
            );
        }
    }
}

/// The account has the money for one payment, not for two. The copy leaves after the second one.
#[test]
fn nearest_overdraws_the_account_with_no_fault() {
    assert_breaks(
        &DrActiveActive,
        |rng| {
            let amount = pick(rng, 2, 50_000);
            let more = pick(rng, 0, u64::try_from(amount - 1).unwrap());
            vec![
                ("variant", word("nearest")),
                ("opening", eur(amount + more)),
                ("amount", eur(amount)),
                ("latency", ms(pick(rng, 1, 100))),
                ("gap", ms(pick(rng, 1, 100))),
                ("copy-lag", ms(pick(rng, 100, 300))),
            ]
        },
        &[],
        ACCOUNT_NOT_OVERDRAWN,
    );
}

#[test]
fn a_home_region_that_is_down_gives_no_answer() {
    assert_breaks(
        &DrActiveActive,
        |rng| timing(rng, "home"),
        &[fault("f", "dependency-down", "region-a", &[])],
        ANSWER_ON_TIME,
    );
}

#[test]
fn out_of_range_parameters_are_refused() {
    assert_refuses_bad_params(&DrActiveActive);
}
