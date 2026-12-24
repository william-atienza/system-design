//! Active-passive disaster recovery (P1-36): in `fenced`, the old primary takes no write under any
//! declared fault, and its last rows come back. In `unfenced`, a late write makes two primaries. The
//! loss of a crash is less than the lag of the copies.

use sim_core::model::{self, Run};
use sim_core::trace::Payload;
use sim_core::{Duration, Rng};
use sim_models::dr_active_passive::{DrActivePassive, Region};

use crate::common::{
    Params, SEEDS, assert_breaks, assert_holds, assert_refuses_bad_params, eur, fault, ms, pick,
    qty, request, rng, sweep, word,
};

const PAID_PAYMENT_KEPT: &str = "paid-payment-kept";
const LOSS_WITHIN_RPO: &str = "loss-within-rpo";
const BACK_WITHIN_RTO: &str = "back-within-rto";

fn timing(rng: &mut Rng, variant: &str) -> Params {
    vec![
        ("variant", word(variant)),
        ("payments", qty(pick(rng, 1, 4), "payments")),
        ("gap", ms(pick(rng, 1, 600))),
        ("amount", eur(pick(rng, 1, 100_000))),
        ("latency", ms(pick(rng, 1, 100))),
        ("region-latency", ms(pick(rng, 1, 200))),
        ("copy-lag", ms(pick(rng, 1, 600))),
        ("retry-after", ms(pick(rng, 50, 500))),
        ("failover-after", ms(pick(rng, 1, 500))),
    ]
}

/// The new rows of region A after region B became the primary.
fn second_writes(run: &Run) -> usize {
    run.trace
        .events()
        .iter()
        .skip_while(|e| {
            e.annotations
                .marker
                .as_ref()
                .is_none_or(|m| m.as_str() != "promoted")
        })
        .filter(|e| {
            matches!(e.payload, Payload::RowInsert(_))
                && e.actor.as_ref().is_some_and(|a| a.as_str() == "region-a")
        })
        .count()
}

#[test]
fn a_fenced_region_takes_no_write_under_every_declared_fault() {
    let params = |rng: &mut Rng| timing(rng, "fenced");
    let mut failovers = 0;
    sweep(&DrActivePassive, params, |seed, run, faults| {
        assert_eq!(second_writes(run), 0, "seed {seed} {faults:?}");
        failovers += usize::from(
            run.trace
                .events()
                .iter()
                .any(|e| matches!(e.payload, Payload::Timeout(_))),
        );
    });
    assert!(failovers > 0);
}

/// The forwarder waits longer than one round trip, so there is no failover.
#[test]
fn each_design_holds_with_no_fault() {
    for variant in ["unfenced", "fenced"] {
        for seed in 0..SEEDS {
            let mut params = timing(&mut rng(seed), variant);
            params.push(("failover-after", ms(1_000)));
            let done = model::run(&DrActivePassive, &request(seed, &params, &[])).unwrap();
            let what = format!("seed {seed} {variant}");
            let ids = [PAID_PAYMENT_KEPT, LOSS_WITHIN_RPO, BACK_WITHIN_RTO];
            assert_holds(&done.run, &ids, &what);
            assert_eq!(done.state.app_state(), "done", "{what}");
            assert_eq!(done.state.current(), Region::A, "{what}");
            assert_eq!(
                done.state.balance(Region::A),
                done.state.balance(Region::B),
                "{what}"
            );
        }
    }
}

/// The post of `pay-2` arrives after the failover and before the app sends it again.
#[test]
fn an_unfenced_region_takes_a_late_write() {
    let params = |rng: &mut Rng| {
        vec![
            ("variant", word("unfenced")),
            ("amount", eur(pick(rng, 1, 100_000))),
            ("latency", ms(pick(rng, 1, 20))),
        ]
    };
    let late = fault(
        "f",
        "delay",
        "forwarder-to-region-a",
        &[("nth", qty(2, "messages")), ("by", ms(300))],
    );
    assert_breaks(
        &DrActivePassive,
        params,
        std::slice::from_ref(&late),
        PAID_PAYMENT_KEPT,
    );
    for seed in 0..SEEDS {
        let mut p = params(&mut rng(seed));
        let done = model::run(
            &DrActivePassive,
            &request(seed, &p, std::slice::from_ref(&late)),
        )
        .unwrap();
        assert_eq!(done.state.second_primary_rows(), [2], "seed {seed}");
        p.retain(|(name, _)| *name != "variant");
        let done = model::run(
            &DrActivePassive,
            &request(seed, &p, std::slice::from_ref(&late)),
        )
        .unwrap();
        assert_holds(&done.run, &[PAID_PAYMENT_KEPT], &format!("seed {seed}"));
    }
}

/// A crash with no other fault: the lost rows are newer than the lag of a copy, and region A has
/// them. In `fenced`, region B has them after region A is up again.
#[test]
fn a_crash_loses_less_than_the_lag_and_the_fix_gets_it_back() {
    let mut losses = 0;
    for seed in 0..SEEDS {
        let mut rng = rng(seed);
        let params = timing(&mut rng, "fenced");
        let nth = ("nth", qty(pick(&mut rng, 1, 4), "commits"));
        let lag = params
            .iter()
            .filter(|(name, _)| matches!(*name, "copy-lag" | "region-latency"))
            .map(|(_, v)| match v {
                sim_core::trace::Value::Quantity(q) => u64::try_from(q.qty).unwrap(),
                _ => panic!("a time"),
            })
            .sum();
        let crash = fault(
            "f",
            "crash-after-commit",
            "region-a",
            std::slice::from_ref(&nth),
        );
        let done = model::run(&DrActivePassive, &request(seed, &params, &[crash])).unwrap();
        for payment in done.state.lost() {
            losses += 1;
            assert!(done.state.rows(Region::A).any(|p| p == payment));
        }
        let window = done.state.loss_window().unwrap();
        assert!(window <= Duration::from_millis(lag).unwrap(), "seed {seed}");

        let back = ("restart-after", ms(100));
        let crash = fault("f", "crash-after-commit", "region-a", &[nth, back]);
        // The copies start again at a new row, or after the failover.
        let done = model::run(&DrActivePassive, &request(seed, &params, &[crash])).unwrap();
        assert_eq!(done.state.lost().count(), 0, "seed {seed}");
    }
    assert!(losses > 0);
}

#[test]
fn a_late_failover_breaks_the_rto() {
    assert_breaks(
        &DrActivePassive,
        |rng| {
            let mut params = timing(rng, "fenced");
            params.push(("failover-after", ms(501)));
            params
        },
        &[fault("f", "crash-before-commit", "region-a", &[])],
        BACK_WITHIN_RTO,
    );
}

#[test]
fn out_of_range_parameters_are_refused() {
    assert_refuses_bad_params(&DrActivePassive);
}
