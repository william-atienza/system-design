//! The rate limiter model (P1-08): under one shared limit a noisy client takes the other
//! client's share, and each per-client design holds both quota invariants with the same seed
//! and inputs; bursts are admitted differently by the token bucket, the sliding window and
//! the fixed quota; every rejection carries limit, remaining, reset and retry-after; every
//! marker is reachable; runs are deterministic. Snapshots (`insta`) pin one noisy client
//! beside one normal client in each design.
//!
//! Every test sits in module `limiter`, so `cargo test -p sim-models limiter` selects them
//! all.
#![cfg(feature = "module-e")]
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    reason = "test code: a failure should stop the test"
)]

mod limiter {
    use std::collections::BTreeSet;
    use std::fmt::Write as _;

    use sim_core::model::{self, Finished, Request};
    use sim_core::trace::{FaultEcho, InvariantPayload, InvariantStatus, Payload, Quantity, Value};
    use sim_core::{Slug, Text, Trace};
    use sim_models::limiter::{
        ALL_CLIENTS, BANK_APP, BURST, BURST_AT, Decision, FOLLOW_UP_GAP, FOLLOW_UPS, LIMIT,
        MARKERS, NOISY, NORMAL, QUOTA_NOT_REDUCED, RateLimiter, State, THIRD_PARTY, VARIANT,
        Variant, WINDOW, WITHIN_QUOTA,
    };

    const SEED: u64 = 7;
    const SHARED: &str = "shared-limit";
    const BUCKET: &str = "token-bucket";
    const SLIDING: &str = "sliding-window";
    const FIXED: &str = "fixed-quota";
    const PER_CLIENT: [&str; 3] = [BUCKET, SLIDING, FIXED];

    fn slug(s: &str) -> Slug {
        Slug::new(s).unwrap()
    }

    fn word(s: &str) -> Value {
        Value::Text(Text::new(s).unwrap())
    }

    fn requests(n: i128) -> Value {
        Value::Quantity(Quantity {
            qty: n,
            unit: slug("requests"),
        })
    }

    fn ms(n: i128) -> Value {
        Value::Quantity(Quantity {
            qty: n,
            unit: slug("milliseconds"),
        })
    }

    fn request(variant: &str, params: &[(&str, Value)], faults: &[FaultEcho]) -> Request {
        let mut r = Request::new(slug("test"), SEED);
        r.params.insert(slug(VARIANT), word(variant)).unwrap();
        for (k, v) in params {
            r.params.insert(slug(k), v.clone()).unwrap();
        }
        for f in faults {
            r.faults.push(f.clone()).unwrap();
        }
        r
    }

    fn run_with(variant: &str, params: &[(&str, Value)]) -> Finished<State> {
        model::run(&RateLimiter, &request(variant, params, &[])).unwrap()
    }

    fn run(variant: &str) -> Finished<State> {
        run_with(variant, &[])
    }

    fn last_check<'a>(t: &'a Trace, id: &str) -> &'a InvariantPayload {
        t.events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Invariant(p) if p.id.as_str() == id => Some(p),
                _ => None,
            })
            .next_back()
            .unwrap()
    }

    fn assert_check(f: &Finished<State>, id: &str, measured: i128) {
        let p = last_check(&f.run.trace, id);
        assert_eq!(p.measured.value(), measured, "{id}");
        let want = if measured == 0 {
            InvariantStatus::Holds
        } else {
            InvariantStatus::Violated
        };
        assert_eq!(p.status, want, "{id}");
    }

    fn markers(t: &Trace) -> Vec<&str> {
        t.events()
            .iter()
            .filter_map(|e| e.annotations.marker.as_ref().map(Slug::as_str))
            .collect()
    }

    /// The decisions for `client`.
    fn of<'a>(f: &'a Finished<State>, client: &str) -> Vec<&'a Decision> {
        f.state
            .decisions()
            .iter()
            .filter(|d| d.client == client)
            .collect()
    }

    /// When the admitted requests of `client` reached the API.
    fn admitted(f: &Finished<State>, client: &str) -> Vec<u64> {
        of(f, client)
            .iter()
            .filter(|d| d.allowed)
            .map(|d| d.at.as_millis())
            .collect()
    }

    // ---- Fairness --------------------------------------------------------------------------

    #[test]
    fn shared_limit_lets_one_burst_starve_the_other_client() {
        let f = run(SHARED);
        // The noisy client took ten places; its quota is five.
        assert_eq!(admitted(&f, THIRD_PARTY).len(), 10);
        assert_eq!(admitted(&f, BANK_APP), Vec::<u64>::new());
        assert_check(&f, WITHIN_QUOTA, 5);
        assert_check(&f, QUOTA_NOT_REDUCED, 4);
        assert_eq!(f.state.client_state(BANK_APP), Some("rejected"));
    }

    #[test]
    fn each_per_client_design_holds_with_the_same_inputs() {
        for variant in PER_CLIENT {
            let f = run(variant);
            for id in [WITHIN_QUOTA, QUOTA_NOT_REDUCED] {
                let broke = f.run.trace.events().iter().any(|e| {
                    matches!(&e.payload, Payload::Invariant(p)
                        if p.id.as_str() == id && p.status == InvariantStatus::Violated)
                });
                assert!(!broke, "{variant} {id}");
                assert_check(&f, id, 0);
            }
            assert_eq!(admitted(&f, BANK_APP).len(), 4, "{variant}");
            assert_eq!(f.state.client_state(BANK_APP), Some("done"), "{variant}");
        }
    }

    #[test]
    fn the_same_rules_apply_to_both_clients() {
        for variant in PER_CLIENT.into_iter().chain([SHARED]) {
            let a = run(variant);
            let b = run_with(variant, &[(NOISY, word(BANK_APP))]);
            assert_eq!(
                admitted(&a, THIRD_PARTY),
                admitted(&b, BANK_APP),
                "{variant}"
            );
            assert_eq!(
                admitted(&a, BANK_APP),
                admitted(&b, THIRD_PARTY),
                "{variant}"
            );
        }
    }

    /// Both invariants across bursts, limits, windows and gaps, for every per-client design.
    #[test]
    fn per_client_designs_hold_across_many_inputs() {
        for variant in PER_CLIENT {
            for limit in [1, 3, 5, 7] {
                for window in [10, 333, 1_000] {
                    for gap in [1, 7, 143, 333] {
                        let f = run_with(
                            variant,
                            &[
                                (LIMIT, requests(limit)),
                                (WINDOW, ms(window)),
                                (FOLLOW_UP_GAP, ms(gap)),
                                (FOLLOW_UPS, requests(10)),
                                (BURST, requests(9)),
                                (NORMAL, requests(10)),
                            ],
                        );
                        assert_eq!(
                            f.state.over_quota().unwrap(),
                            0,
                            "{variant} {limit} {window} {gap}"
                        );
                        assert_eq!(
                            f.state.refused_within_quota(),
                            0,
                            "{variant} {limit} {window} {gap}"
                        );
                    }
                }
            }
        }
    }

    // ---- Burst behaviour -------------------------------------------------------------------

    #[test]
    fn token_bucket_and_sliding_window_admit_after_a_burst_differently() {
        let burst = [920, 920, 920, 920, 920];
        // One token comes back every 200 ms, so every follow-up is admitted.
        let mut bucket = burst.to_vec();
        bucket.extend([1_120, 1_320, 1_520, 1_720]);
        assert_eq!(admitted(&run(BUCKET), THIRD_PARTY), bucket);
        // Nothing more until the burst is a full window old.
        assert_eq!(admitted(&run(SLIDING), THIRD_PARTY), burst);
        assert!(markers(&run(BUCKET).run.trace).contains(&"follow-up-allowed"));
        assert!(markers(&run(SLIDING).run.trace).contains(&"follow-up-rejected"));
    }

    #[test]
    fn fixed_quota_admits_a_second_burst_just_past_the_boundary() {
        // 920 is in the first period, 1120 in the second: nine admitted within 800 ms, where a
        // sliding window admits five.
        assert_eq!(
            admitted(&run(FIXED), THIRD_PARTY),
            [920, 920, 920, 920, 920, 1_120, 1_320, 1_520, 1_720]
        );
        let f = run_with(FIXED, &[(FOLLOW_UP_GAP, ms(100))]);
        assert_eq!(admitted(&f, THIRD_PARTY).len(), 9);
        assert_eq!(f.state.over_quota().unwrap(), 0);
    }

    // ---- Response values -------------------------------------------------------------------

    #[test]
    fn every_rejection_carries_limit_remaining_reset_and_retry_after() {
        let first_refusal = |variant| {
            let f = run(variant);
            let d = **of(&f, THIRD_PARTY).iter().find(|d| !d.allowed).unwrap();
            (d.limit, d.remaining, d.reset, d.retry_after)
        };
        // The bucket is empty: full in a window, one token in a fifth of it.
        assert_eq!(first_refusal(BUCKET), (5, 0, 1_000, 200));
        assert_eq!(first_refusal(SLIDING), (5, 0, 1_000, 1_000));
        // The period ends at 1000 and the request arrived at 920.
        assert_eq!(first_refusal(FIXED), (5, 0, 80, 80));
        // The shared limit reports the shared numbers.
        assert_eq!(first_refusal(SHARED), (10, 0, 1_000, 1_000));
    }

    #[test]
    fn admitted_requests_count_down_and_ask_for_no_wait() {
        for variant in PER_CLIENT {
            let f = run(variant);
            let seen: Vec<(u64, u64)> = of(&f, THIRD_PARTY)
                .iter()
                .take(5)
                .map(|d| (d.remaining, d.retry_after))
                .collect();
            assert_eq!(seen, [(4, 0), (3, 0), (2, 0), (1, 0), (0, 0)], "{variant}");
        }
    }

    /// A row has what a limiter keeps, and nothing that only a reply has.
    #[test]
    fn a_limits_row_holds_the_limit_and_what_remains() {
        let f = run_with(SLIDING, &[(FOLLOW_UPS, requests(0))]);
        let row = f.state.limits().get(THIRD_PARTY).unwrap();
        let fields: Vec<_> = row.iter().map(|(k, v)| (k.as_str(), v.clone())).collect();
        assert_eq!(fields, [("limit", requests(5)), ("remaining", requests(0))]);
    }

    /// The shared limit has one count, so its table has one row.
    #[test]
    fn the_shared_limit_is_one_row_for_all_clients() {
        let f = run_with(SHARED, &[(FOLLOW_UPS, requests(0))]);
        let limits = f.state.limits();
        assert_eq!(limits.len(), 1);
        let row = limits.get(ALL_CLIENTS).unwrap();
        assert_eq!(row.get(&slug("limit")), Some(&requests(10)));
        assert_eq!(row.get(&slug("remaining")), Some(&requests(0)));
    }

    /// A client that waits exactly `retry-after` is admitted, and one millisecond sooner is
    /// not. One follow-up after a burst of six, at the sixth request's `retry-after`.
    #[test]
    fn retry_after_is_exact() {
        for (variant, retry) in [(BUCKET, 200), (SLIDING, 1_000), (FIXED, 80)] {
            for (gap, allowed) in [(retry - 1, false), (retry, true)] {
                let f = run_with(
                    variant,
                    &[
                        (BURST, requests(6)),
                        (FOLLOW_UPS, requests(1)),
                        (FOLLOW_UP_GAP, ms(gap)),
                    ],
                );
                let last = **of(&f, THIRD_PARTY).last().unwrap();
                assert_eq!(last.allowed, allowed, "{variant} after {gap} ms");
            }
        }
    }

    // ---- The rest --------------------------------------------------------------------------

    #[test]
    fn a_dropped_request_is_not_counted() {
        let fault = FaultEcho {
            id: slug("lose"),
            kind: slug("drop"),
            target: slug("bank-app-to-api"),
            params: None,
        };
        let f = model::run(&RateLimiter, &request(BUCKET, &[], &[fault])).unwrap();
        assert!(of(&f, BANK_APP).len() < 4);
        assert_eq!(f.run.faults.outcomes[0].effects, 1);
        assert_check(&f, QUOTA_NOT_REDUCED, 0);
    }

    #[test]
    fn no_requests_is_an_empty_run() {
        let f = run_with(
            BUCKET,
            &[
                (BURST, requests(0)),
                (FOLLOW_UPS, requests(0)),
                (NORMAL, requests(0)),
                (BURST_AT, ms(0)),
            ],
        );
        assert_eq!(f.state.decisions(), []);
        assert_check(&f, WITHIN_QUOTA, 0);
    }

    #[test]
    fn every_marker_is_reachable() {
        let runs = [run(SHARED), run(BUCKET), run(SLIDING)];
        let seen: BTreeSet<&str> = runs.iter().flat_map(|f| markers(&f.run.trace)).collect();
        let declared: BTreeSet<&str> = MARKERS.iter().copied().collect();
        assert_eq!(seen, declared);
    }

    #[test]
    fn runs_are_deterministic() {
        for variant in PER_CLIENT.into_iter().chain([SHARED]) {
            assert_eq!(run(variant).run, run(variant).run);
        }
    }

    #[test]
    fn the_registry_finds_the_model() {
        let m = sim_models::find("rate-limiter").unwrap();
        assert_eq!(m.info().markers, MARKERS);
        assert_eq!(run(SHARED).state.variant(), Variant::SharedLimit);
        assert_eq!(run(FIXED).state.variant(), Variant::FixedQuota);
    }

    // ---- Snapshots -------------------------------------------------------------------------

    /// One line per event: the snapshot form.
    fn render(t: &Trace) -> String {
        let mut out = String::new();
        for e in t.events() {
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
    fn snapshot_shared_limit() {
        insta::assert_snapshot!(render(&run(SHARED).run.trace));
    }

    #[test]
    fn snapshot_token_bucket() {
        insta::assert_snapshot!(render(&run(BUCKET).run.trace));
    }

    #[test]
    fn snapshot_sliding_window() {
        insta::assert_snapshot!(render(&run(SLIDING).run.trace));
    }

    #[test]
    fn snapshot_fixed_quota() {
        insta::assert_snapshot!(render(&run(FIXED).run.trace));
    }
}
