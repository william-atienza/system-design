//! Isolation (P1-04). One wallet: four behaviours never lose a debit; read committed does. Two
//! wallets: three behaviours never go below the combined limit; read committed and snapshot do.

use sim_core::Rng;
use sim_models::isolation::BalanceIsolation;

use crate::common::{
    Params, SEEDS, assert_breaks, assert_holds, assert_refuses_bad_params, eur, fault, ms, one_of,
    pick, qty, run, sweep, violated, word,
};

const BALANCE_MATCHES_LEDGER: &str = "balance-matches-ledger";
const DEBITS_EQUAL_CREDITS: &str = "debits-equal-credits";
const COMBINED_NOT_NEGATIVE: &str = "combined-balance-not-negative";
const SAFE: [&str; 4] = [
    "repeatable-read-locking",
    "snapshot",
    "serializable-locking",
    "serializable-snapshot",
];

/// The behaviours that prevent write skew on row reads.
const NO_SKEW: [&str; 3] = [
    "repeatable-read-locking",
    "serializable-locking",
    "serializable-snapshot",
];

fn inputs(rng: &mut Rng) -> Params {
    vec![
        ("opening", eur(pick(rng, 1, 100_000))),
        ("amount-1", eur(pick(rng, 1, 50_000))),
        ("amount-2", eur(pick(rng, 1, 50_000))),
        ("max-attempts", qty(pick(rng, 1, 5), "attempts")),
        ("step-gap", ms(pick(rng, 1, 100))),
        ("retry-after", ms(pick(rng, 1, 100))),
        ("latency", ms(pick(rng, 1, 100))),
    ]
}

/// A safe behaviour, or `conditional` with any behaviour.
fn safe(rng: &mut Rng) -> Params {
    let mut p = inputs(rng);
    if rng.below(5).unwrap() == 0 {
        p.push(("isolation", word("read-committed")));
        p.push(("update", word("conditional")));
    } else {
        p.push(("isolation", word(one_of(rng, &SAFE))));
    }
    p
}

#[test]
fn safe_behaviours_hold_under_every_declared_fault() {
    sweep(&BalanceIsolation, safe, |seed, run, faults| {
        let what = format!("seed {seed} {faults:?}");
        assert_holds(run, &[BALANCE_MATCHES_LEDGER, DEBITS_EQUAL_CREDITS], &what);
    });
}

#[test]
fn read_committed_loses_a_debit_when_both_read_first() {
    let pair = fault(
        "pair",
        "concurrent-pair",
        "accounts",
        &[("schedule", word("abbaab"))],
    );
    assert_breaks(
        &BalanceIsolation,
        |rng| {
            vec![
                ("isolation", word("read-committed")),
                ("amount-1", eur(pick(rng, 1, 25_000))),
                ("amount-2", eur(pick(rng, 1, 25_000))),
            ]
        },
        &[pair],
        BALANCE_MATCHES_LEDGER,
    );
}

/// Two wallets with a behaviour that prevents write skew, and either kind of update.
fn safe_two_wallets(rng: &mut Rng) -> Params {
    let mut p = inputs(rng);
    p.push(("workload", word("two-wallets")));
    p.push(("opening-2", eur(pick(rng, 1, 100_000))));
    p.push(("isolation", word(one_of(rng, &NO_SKEW))));
    p.push((
        "update",
        word(one_of(rng, &["read-then-write", "conditional"])),
    ));
    p
}

#[test]
fn three_behaviours_keep_the_combined_limit_under_every_declared_fault() {
    sweep(&BalanceIsolation, safe_two_wallets, |seed, run, faults| {
        let what = format!("seed {seed} {faults:?}");
        let all = [
            COMBINED_NOT_NEGATIVE,
            BALANCE_MATCHES_LEDGER,
            DEBITS_EQUAL_CREDITS,
        ];
        assert_holds(run, &all, &what);
    });
}

/// Each amount is more than half of the combined balance, so the balance pays for one only.
#[test]
fn read_committed_and_snapshot_break_the_combined_limit() {
    let pair = fault(
        "pair",
        "concurrent-pair",
        "accounts",
        &[("schedule", word("abbaab"))],
    );
    assert_breaks(
        &BalanceIsolation,
        |rng| {
            vec![
                ("workload", word("two-wallets")),
                (
                    "isolation",
                    word(one_of(rng, &["read-committed", "snapshot"])),
                ),
                ("opening", eur(30_000)),
                ("opening-2", eur(20_000)),
                ("amount-1", eur(pick(rng, 25_001, 50_000))),
                ("amount-2", eur(pick(rng, 25_001, 50_000))),
            ]
        },
        &[pair],
        COMBINED_NOT_NEGATIVE,
    );
}

/// With no named schedule the seed picks one. The books still balance while a debit is lost.
#[test]
fn some_seeds_lose_a_debit_under_read_committed() {
    let pair = [fault("pair", "concurrent-pair", "accounts", &[])];
    let mut lost = 0;
    for seed in 0..SEEDS {
        let r = run(
            &BalanceIsolation,
            seed,
            &[("isolation", word("read-committed"))],
            &pair,
        );
        assert_holds(&r, &[DEBITS_EQUAL_CREDITS], &format!("seed {seed}"));
        lost += u64::from(violated(&r).contains(BALANCE_MATCHES_LEDGER));
    }
    // 18 of the 20 schedules interleave.
    assert!(lost > SEEDS * 3 / 4 && lost < SEEDS, "{lost}");
}

#[test]
fn out_of_range_parameters_are_refused() {
    assert_refuses_bad_params(&BalanceIsolation);
}
