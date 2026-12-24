//! The active-passive model (P1-36, lesson G3). A crash of the primary region loses a payment that
//! has an answer (RPO) and stops the payments (RTO). In `unfenced`, the old primary takes a late
//! write, so two regions debit one balance. In `fenced`, it takes none. Snapshots (`insta`) pin the
//! four runs.
//!
//! Every test sits in module `dr_active_passive`, so `cargo test -p sim-models dr_active_passive`
//! selects them.
#![cfg(feature = "module-g")]
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::panic,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    reason = "test code: a failure should stop the test"
)]

mod dr_active_passive {
    use std::collections::BTreeSet;
    use std::fmt::Write as _;
    use std::time::Instant;

    use sim_core::model::{self, Finished, Model, Request};
    use sim_core::trace::{
        Amount, FaultEcho, Fields, InvariantStatus, Payload, Quantity, Value, WireMoney,
    };
    use sim_core::{Error, FaultKind, Money, Slug, Text};
    use sim_models::dr_active_passive::{
        AMOUNT, ANSWER_LIMIT, BACK_WITHIN_RTO, COPY_LAG, DrActivePassive, FAILOVER_AFTER, LEASE_MS,
        LOSS_WITHIN_RPO, MARKERS, MAX_SENDS, OPENING, PAID_PAYMENT_KEPT, PAYMENTS, Region, State,
        VARIANT,
    };

    type Params<'a> = &'a [(&'a str, Value)];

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

    fn design(name: &str) -> (&'static str, Value) {
        (VARIANT, word(name))
    }

    fn fault(kind: &str, target: &str, params: Params) -> FaultEcho {
        let mut fields = Fields::new();
        for (k, v) in params {
            fields.insert(slug(k), v.clone()).unwrap();
        }
        FaultEcho {
            id: slug("fault"),
            kind: slug(kind),
            target: slug(target),
            params: (!params.is_empty()).then_some(fields),
        }
    }

    /// Region A stops before it writes the third payment.
    fn crash() -> FaultEcho {
        fault(
            "crash-before-commit",
            "region-a",
            &[("nth", qty(3, "commits"))],
        )
    }

    /// The same, and region A is up again 800 ms later.
    fn crash_and_back() -> FaultEcho {
        fault(
            "crash-before-commit",
            "region-a",
            &[("nth", qty(3, "commits")), ("restart-after", ms(800))],
        )
    }

    /// Region A gets the second payment 300 ms late.
    fn late_post() -> FaultEcho {
        fault(
            "delay",
            "forwarder-to-region-a",
            &[("nth", qty(2, "messages")), ("by", ms(300))],
        )
    }

    fn try_run(params: Params, faults: &[FaultEcho]) -> Result<Finished<State>, Error> {
        let mut r = Request::new(slug("test"), 7);
        for (k, v) in params {
            r.params.insert(slug(k), v.clone()).unwrap();
        }
        for f in faults {
            r.faults.push(f.clone()).unwrap();
        }
        model::run(&DrActivePassive, &r)
    }

    fn run(variant: &str, faults: &[FaultEcho]) -> Finished<State> {
        try_run(&[design(variant)], faults).unwrap()
    }

    /// The invariants that were violated at any point of the run.
    fn broken(f: &Finished<State>) -> BTreeSet<&str> {
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Invariant(p) if p.status == InvariantStatus::Violated => {
                    Some(p.id.as_str())
                }
                _ => None,
            })
            .collect()
    }

    /// `(time, discrepancy)` of each result of the money invariant, in minor units.
    fn missing(f: &Finished<State>) -> Vec<(u64, i128)> {
        let minor = |m: WireMoney| Money::from_wire(m).unwrap().minor();
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Invariant(p) if p.id.as_str() == PAID_PAYMENT_KEPT => {
                    match p.discrepancy {
                        Amount::Money(m) => Some((e.t.as_millis(), minor(m))),
                        Amount::Quantity(_) => panic!("the invariant is about money"),
                    }
                }
                _ => None,
            })
            .collect()
    }

    /// `(time, name)` of each marker.
    fn markers(f: &Finished<State>) -> Vec<(u64, &str)> {
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| {
                let marker = e.annotations.marker.as_ref()?;
                Some((e.t.as_millis(), marker.as_str()))
            })
            .collect()
    }

    /// `(time, reference)` of each `send` of `op`.
    fn sends(f: &Finished<State>, op: &str) -> Vec<(u64, String)> {
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Send(p) if p.op.as_str() == op => Some((
                    e.t.as_millis(),
                    p.reference.as_ref().unwrap().as_str().to_owned(),
                )),
                _ => None,
            })
            .collect()
    }

    /// The payments of a region in row order, and its balance in minor units.
    fn books(f: &Finished<State>, region: Region) -> (Vec<u32>, i128) {
        let rows = f.state.rows(region).collect();
        (rows, f.state.balance(region).minor())
    }

    fn names(f: &Finished<State>) -> BTreeSet<&str> {
        markers(f).into_iter().map(|m| m.1).collect()
    }

    fn at(f: &Finished<State>, marker: &str) -> u64 {
        markers(f).iter().find(|m| m.1 == marker).unwrap().0
    }

    // ---- No fault ----

    #[test]
    fn the_two_designs_are_equal_with_no_fault() {
        for variant in ["unfenced", "fenced"] {
            let f = run(variant, &[]);
            assert!(broken(&f).is_empty());
            assert_eq!(f.state.app_state(), "done");
            assert_eq!(f.state.current(), Region::A);
            for region in [Region::A, Region::B] {
                assert_eq!(books(&f, region), (vec![1, 2, 3], 14_000));
            }
            // An answer does not wait for the copy.
            assert_eq!((at(&f, "paid"), at(&f, "copied")), (60, 380));
        }
    }

    // ---- Region A is down: the RPO and the RTO ----

    #[test]
    fn the_standby_does_not_have_the_last_payment() {
        for variant in ["unfenced", "fenced"] {
            let f = run(variant, &[crash()]);
            assert_eq!(broken(&f), BTreeSet::from([PAID_PAYMENT_KEPT]));
            assert_eq!(f.state.lost().collect::<Vec<_>>(), [2]);
            assert!(f.state.is_answered(2));
            // The loss is exact, and it occurs at the failover.
            assert_eq!(
                missing(&f),
                [(0, 0), (80, 0), (330, 0), (720, -12_000), (980, -12_000)]
            );
            assert_eq!(f.state.current(), Region::B);
            // The wallet has 260.00 EUR, and the three payments leave 140.00 EUR.
            assert_eq!(books(&f, Region::B), (vec![1, 3], 26_000));
            assert_eq!(
                markers(&f),
                [
                    (0, "start"),
                    (40, "posted"),
                    (60, "paid"),
                    (380, "copied"),
                    (540, "region-crashed"),
                    (720, "router-timeout"),
                    (720, "lead-sent"),
                    (720, "promoted"),
                    (720, "payment-lost"),
                    (900, "pay-retried"),
                    (940, "service-back"),
                    (980, "done"),
                ]
            );
        }
    }

    /// The row of `pay-2` is at 290 ms, the crash at 540 ms, the next payment at 940 ms.
    #[test]
    fn the_run_measures_the_loss_and_the_outage() {
        let f = run("fenced", &[crash()]);
        assert_eq!(f.state.loss_window().unwrap().as_millis(), 250);
        assert_eq!(f.state.outage().as_millis(), 400);
    }

    /// Late copies lose more than the business accepts. The older payment sets the measure.
    #[test]
    fn a_long_copy_lag_breaks_the_rpo() {
        let params = [design("fenced"), (COPY_LAG, ms(600))];
        let f = try_run(&params, &[crash()]).unwrap();
        assert_eq!(
            broken(&f),
            BTreeSet::from([PAID_PAYMENT_KEPT, LOSS_WITHIN_RPO])
        );
        assert_eq!(f.state.lost().collect::<Vec<_>>(), [1, 2]);
        assert_eq!(f.state.loss_window().unwrap().as_millis(), 500);
    }

    /// A slow decision loses the second send of the app, so the outage is three times as long.
    #[test]
    fn a_long_wait_breaks_the_rto() {
        let params = [design("fenced"), (FAILOVER_AFTER, ms(600))];
        let f = try_run(&params, &[crash()]).unwrap();
        assert_eq!(
            broken(&f),
            BTreeSet::from([PAID_PAYMENT_KEPT, BACK_WITHIN_RTO])
        );
        assert_eq!(f.state.outage().as_millis(), 1_200);
    }

    /// The two regions are down. The model measures the outage while it continues.
    #[test]
    fn no_region_is_up() {
        let mut down = fault("dependency-down", "region-b", &[]);
        down.id = slug("down");
        let f = run("fenced", &[crash(), down]);
        assert!(broken(&f).contains(BACK_WITHIN_RTO));
        assert_eq!(f.state.current(), Region::A);
        assert_eq!(f.state.app_state(), "unknown");
        assert!(names(&f).contains("answer-late"));
        assert!(!names(&f).contains("promoted"));
    }

    // ---- Region A is up again ----

    #[test]
    fn the_fenced_region_sends_its_last_payment() {
        let f = run("fenced", &[crash_and_back()]);
        assert_eq!(broken(&f), BTreeSet::from([PAID_PAYMENT_KEPT]));
        // The loss of 120.00 EUR ends when region B has the row.
        assert_eq!(missing(&f).last(), Some(&(1_560, 0)));
        assert_eq!(f.state.lost().count(), 0);
        assert_eq!(books(&f, Region::B), (vec![1, 3, 2], 14_000));
        assert_eq!(sends(&f, "late"), [(1_520, "pay-2".to_owned())]);
        assert_eq!(
            markers(&f)[12..],
            [
                (1_520, "fenced"),
                (1_520, "late-sent"),
                (1_560, "recovered")
            ]
        );
        // The naive design has no such rule.
        let f = run("unfenced", &[crash_and_back()]);
        assert_eq!(f.state.lost().collect::<Vec<_>>(), [2]);
        assert_eq!(sends(&f, "late").len(), 0);
    }

    /// Region A wrote `pay-3` before the crash, and the app sent it again to region B. The second
    /// copy of `pay-3` writes nothing.
    #[test]
    fn a_late_row_that_region_b_has_changes_nothing() {
        let mut c = crash_and_back();
        c.kind = slug("crash-after-commit");
        let f = run("fenced", &[c]);
        let sent: Vec<_> = sends(&f, "late").into_iter().map(|s| s.1).collect();
        assert_eq!(sent, ["pay-2", "pay-3"]);
        assert_eq!(books(&f, Region::B), (vec![1, 3, 2], 14_000));
        assert_eq!(f.state.lost().count(), 0);
    }

    /// The last copy is lost on the way. Region A sends it again.
    #[test]
    fn a_lost_late_row_goes_out_again() {
        let mut drop = fault("drop", "region-a-to-region-b", &[("op", word("late"))]);
        drop.id = slug("drop");
        let f = run("fenced", &[crash_and_back(), drop]);
        assert_eq!(sends(&f, "late").len(), 2);
        assert_eq!(f.state.lost().count(), 0);
    }

    // ---- Region A is slow: two primaries ----

    #[test]
    fn two_primaries_debit_one_balance() {
        let f = run("unfenced", &[late_post()]);
        assert_eq!(broken(&f), BTreeSet::from([PAID_PAYMENT_KEPT]));
        assert_eq!(f.state.second_primary_rows(), [2]);
        assert_eq!(f.state.lost().collect::<Vec<_>>(), [2]);
        // Each region says 260.00 EUR. The correct balance is 140.00 EUR.
        assert_eq!(books(&f, Region::A), (vec![1, 2], 26_000));
        assert_eq!(books(&f, Region::B), (vec![1, 3], 26_000));
        assert_eq!(
            markers(&f)[4..],
            [
                (470, "router-timeout"),
                (470, "lead-sent"),
                (470, "promoted"),
                (540, "service-back"),
                (590, "old-primary-wrote"),
                (630, "done"),
                (630, "payment-lost"),
            ]
        );
    }

    #[test]
    fn a_fenced_primary_takes_no_write() {
        let f = run("fenced", &[late_post()]);
        assert!(broken(&f).is_empty());
        assert_eq!(f.state.second_primary_rows(), [] as [u32; 0]);
        assert_eq!(books(&f, Region::A), (vec![1], 38_000));
        assert_eq!(books(&f, Region::B), (vec![1, 3, 2], 14_000));
        assert_eq!(f.state.app_state(), "done");
        assert_eq!(
            markers(&f)[4..],
            [
                (470, "router-timeout"),
                (470, "fenced"),
                (470, "lead-sent"),
                (470, "promoted"),
                (540, "service-back"),
                (590, "write-refused"),
                (650, "pay-retried"),
                (730, "done"),
            ]
        );
    }

    /// The row of `pay-2` is on region A before the failover, but its `ok` is late. The fenced
    /// forwarder ignores that `ok`, so the customer does not get `paid` for a payment that region B
    /// does not have.
    #[test]
    fn a_late_answer_of_the_old_primary_does_not_count() {
        let slow = fault(
            "dependency-slow",
            "region-a",
            &[("at", ms(250)), ("for", ms(80)), ("by", ms(300))],
        );
        let f = run("unfenced", std::slice::from_ref(&slow));
        assert_eq!(f.state.lost().collect::<Vec<_>>(), [2]);
        let f = run("fenced", &[slow]);
        assert!(broken(&f).is_empty());
        assert!(f.state.is_answered(2));
        assert_eq!(books(&f, Region::B), (vec![1, 3, 2], 14_000));
    }

    /// Region A answers 180 ms late, after the failover. The fenced forwarder sends no `paid` for
    /// that `ok`. Without the fence, it does.
    #[test]
    fn the_fenced_forwarder_drops_a_late_ok() {
        let slow = fault(
            "delay",
            "region-a-to-forwarder",
            &[("nth", qty(2, "messages")), ("by", ms(180))],
        );
        let unfenced = run("unfenced", std::slice::from_ref(&slow));
        let fenced = run("fenced", &[slow]);
        // Without the fence, the app gets `paid` for a payment that region B does not have.
        assert_eq!(unfenced.state.current(), Region::B);
        assert_eq!(unfenced.state.lost().collect::<Vec<_>>(), [2]);
        assert_eq!(
            sends(&unfenced, "pay")
                .iter()
                .filter(|s| s.1 == "pay-2")
                .count(),
            1
        );
        // With the fence, the app sends the payment again, and region B takes it.
        assert_eq!(fenced.state.current(), Region::B);
        assert_eq!(
            sends(&fenced, "pay")
                .iter()
                .filter(|s| s.1 == "pay-2")
                .count(),
            2
        );
        assert!(books(&fenced, Region::B).0.contains(&2));
        assert!(fenced.state.is_answered(2));
        assert!(broken(&fenced).is_empty());
    }

    /// Region B is down and region A is only slow. The `ok` of region A ends the failure, so the
    /// later `answer-limit` timers do not measure an outage.
    #[test]
    fn an_answer_of_region_a_ends_the_failure() {
        let mut down = fault(
            "dependency-down",
            "region-b",
            &[("at", ms(0)), ("for", ms(500))],
        );
        down.id = slug("down");
        let slow = fault(
            "delay",
            "region-a-to-forwarder",
            &[("nth", qty(2, "messages")), ("by", ms(180))],
        );
        for variant in ["unfenced", "fenced"] {
            let f = run(variant, &[down.clone(), slow.clone()]);
            assert_eq!(f.state.current(), Region::A);
            // From the `post` of `pay-2` to its `ok`.
            assert_eq!(f.state.outage().as_millis(), 220);
            assert!(broken(&f).is_empty());
        }
    }

    /// Region B is down, so no failover starts. The `ok` of `pay-2` left region A before the
    /// crash, and it arrives after the crash. That `ok` does not end the failure.
    #[test]
    fn an_answer_from_before_the_crash_does_not_end_the_failure() {
        let mut down = fault("dependency-down", "region-b", &[]);
        down.id = slug("down");
        let mut slow = fault(
            "delay",
            "region-a-to-forwarder",
            &[("nth", qty(2, "messages")), ("by", ms(300))],
        );
        slow.id = slug("slow");
        let f = run("fenced", &[crash(), down, slow]);
        assert_eq!(f.state.current(), Region::A);
        assert!(f.state.is_answered(2));
        // The failure starts at the `post` of `pay-2`, at 270 ms, and it continues to the end of
        // the run. If the late `ok` ended it, the outage would start at the crash: 3,180 ms.
        assert_eq!(f.state.outage().as_millis(), 3_450);
    }

    /// The price of a short wait: with a longer one, the same slow message starts no failover.
    #[test]
    fn a_longer_wait_starts_no_failover_for_a_slow_message() {
        for variant in ["unfenced", "fenced"] {
            let params = [design(variant), (FAILOVER_AFTER, ms(600))];
            let f = try_run(&params, &[late_post()]).unwrap();
            assert!(broken(&f).is_empty());
            assert_eq!(f.state.current(), Region::A);
            assert_eq!(books(&f, Region::A), (vec![1, 3, 2], 14_000));
        }
    }

    // ---- The parts of the router ----

    /// What the forwarder, the controller, the lease store and the regions do for a failover: the
    /// events of the control path, from the `timeout` on, as `time actor what`.
    fn control(f: &Finished<State>) -> Vec<String> {
        let is_control = |e: &str| e.starts_with("controller") || e.ends_with("controller");
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| {
                let edge = e.edge.as_ref().is_some_and(|x| is_control(x.as_str()));
                let what = match &e.payload {
                    Payload::Timeout(_) => "timeout".to_owned(),
                    Payload::Send(p) if edge => {
                        let text = p.reference.as_ref().unwrap().as_str();
                        format!("send {} {} {text}", p.msg.as_str(), p.op.as_str())
                    }
                    Payload::Receive(p) if edge => format!("receive {}", p.msg.as_str()),
                    Payload::Drop(p) if edge => format!("drop {}", p.msg.as_str()),
                    Payload::State(p)
                        if ["epoch-2", "fenced", "primary"].contains(&p.to.as_str()) =>
                    {
                        p.to.as_str().to_owned()
                    }
                    Payload::RowUpdate(p) if p.table.as_str() == "routes" => "route".to_owned(),
                    _ => return None,
                };
                let actor = e.actor.as_ref().map_or("-", |a| a.as_str());
                Some(format!("{} {actor}: {what}", e.t.as_millis()))
            })
            .collect()
    }

    /// The fence is in place before region B is the primary, all at the time of the timeout.
    #[test]
    fn a_failover_fences_first() {
        assert_eq!(
            control(&run("fenced", &[late_post()])),
            [
                "470 forwarder: timeout",
                "470 forwarder: send c1 fail region-a",
                "470 controller: receive c1",
                "470 lease-store: epoch-2",
                "470 controller: send c2 deny epoch-2",
                "470 region-a: receive c2",
                "470 region-a: fenced",
                "470 controller: send c3 lead epoch-2",
                "470 region-b: receive c3",
                "470 region-b: primary",
                "470 forwarder: route",
            ]
        );
        assert_eq!(
            control(&run("unfenced", &[late_post()])),
            [
                "470 forwarder: timeout",
                "470 forwarder: send c1 fail region-a",
                "470 controller: receive c1",
                "470 lease-store: epoch-2",
                "470 controller: send c2 lead epoch-2",
                "470 region-b: receive c2",
                "470 region-b: primary",
                "470 forwarder: route",
            ]
        );
    }

    /// Region A is down: `deny` is lost, and region B is the primary. Region A gets `deny` when it
    /// is up again.
    #[test]
    fn a_region_that_is_down_gets_deny_later() {
        assert_eq!(
            control(&run("fenced", &[crash_and_back()]))[4..],
            [
                "720 controller: send c2 deny epoch-2",
                "720 -: drop c2",
                "720 controller: send c3 lead epoch-2",
                "720 region-b: receive c3",
                "720 region-b: primary",
                "720 forwarder: route",
                "1520 controller: send c4 deny epoch-2",
                "1520 region-a: receive c4",
                "1520 region-a: fenced",
            ]
        );
    }

    /// Region A is down and `deny` is lost. A short timeout starts the failover before the lease of
    /// region A ends, so `lead` waits for that end.
    #[test]
    fn with_no_deny_the_lead_waits_for_the_end_of_the_lease() {
        let params = [design("fenced"), (FAILOVER_AFTER, ms(50))];
        let f = try_run(&params, &[crash_and_back()]).unwrap();
        let (down, end) = (at(&f, "region-crashed"), at(&f, "lead-sent"));
        assert!(at(&f, "router-timeout") < end);
        assert_eq!(end, down + LEASE_MS);
        assert_eq!(f.state.second_primary_rows(), [] as [u32; 0]);
        // The naive design does not wait.
        let params = [design("unfenced"), (FAILOVER_AFTER, ms(50))];
        let f = try_run(&params, &[crash_and_back()]).unwrap();
        assert_eq!(at(&f, "lead-sent"), at(&f, "router-timeout"));
    }

    /// The `lead` is lost, and region A is up again before the next one. Its lease ended, so it takes
    /// no write in that time.
    #[test]
    fn a_region_with_no_lease_takes_no_write() {
        let back = fault(
            "crash-before-commit",
            "region-a",
            &[("nth", qty(3, "commits")), ("restart-after", ms(190))],
        );
        let mut drop = fault("drop", "controller-to-region-b", &[]);
        drop.id = slug("drop");
        // `pay-4` arrives at region A at 790 ms, between the two `lead`s.
        let params = [design("fenced"), (PAYMENTS, qty(4, "payments"))];
        let f = try_run(&params, &[back, drop]).unwrap();
        assert_eq!((at(&f, "lead-sent"), at(&f, "promoted")), (720, 920));
        assert_eq!(at(&f, "write-refused"), 790);
        assert_eq!(books(&f, Region::A).0, [1, 2]);
        assert_eq!(books(&f, Region::B).1, 2_000);
    }

    /// Region A is up and `deny` is lost: no `lead` goes out before region A has the next `deny`.
    #[test]
    fn a_lost_deny_holds_the_lead() {
        let mut drop = fault("drop", "controller-to-region-a", &[]);
        drop.id = slug("drop");
        let f = run("fenced", &[late_post(), drop]);
        assert_eq!(
            control(&f)[4..],
            [
                "470 controller: send c2 deny epoch-2",
                "470 -: drop c2",
                "670 controller: send c3 deny epoch-2",
                "670 region-a: receive c3",
                "670 region-a: fenced",
                "670 controller: send c4 lead epoch-2",
                "670 region-b: receive c4",
                "670 region-b: primary",
                "670 forwarder: route",
            ]
        );
        // Region A posts `pay-2` before the failover is complete. It sends the row after the fence.
        assert_eq!(f.state.second_primary_rows(), [] as [u32; 0]);
        assert!(sends(&f, "late").iter().any(|s| s.1 == "pay-2"));
        assert_eq!(f.state.lost().count(), 0);
        assert_eq!(books(&f, Region::B).1, 14_000);
    }

    /// The controller sends a lost `lead` again.
    #[test]
    fn a_lost_lead_goes_out_again() {
        let mut drop = fault("drop", "controller-to-region-b", &[]);
        drop.id = slug("drop");
        let f = run("fenced", &[late_post(), drop]);
        assert_eq!(at(&f, "lead-sent"), 470);
        assert_eq!(at(&f, "promoted"), 670);
        assert_eq!(f.state.second_primary_rows(), [] as [u32; 0]);
        assert_eq!(f.state.app_state(), "done");
    }

    /// The control path is down. The payments continue on the last route, and no failover starts.
    #[test]
    fn with_no_controller_the_payments_continue() {
        let mut down = fault("dependency-down", "controller", &[]);
        down.id = slug("down");
        for variant in ["unfenced", "fenced"] {
            let f = run(variant, &[late_post(), down.clone()]);
            assert_eq!(f.state.current(), Region::A);
            assert_eq!(f.state.app_state(), "done");
            assert_eq!(books(&f, Region::A).1, 14_000);
            assert!(broken(&f).is_empty());
            assert!(!names(&f).contains("promoted"));
        }
    }

    // ---- The copies ----

    /// A `copy` from before the failover arrives after it. Region B refuses it.
    #[test]
    fn the_new_primary_refuses_an_early_copy() {
        let mut slow = fault("delay", "region-a-to-region-b", &[("by", ms(700))]);
        slow.id = slug("slow");
        let f = run("unfenced", &[crash(), slow]);
        assert_eq!(books(&f, Region::B).0, [3]);
        assert_eq!(f.state.lost().collect::<Vec<_>>(), [1, 2]);
        assert!(!names(&f).contains("copied"));
    }

    #[test]
    fn the_copies_stop_so_that_the_run_ends() {
        let down = fault("dependency-down", "region-b", &[]);
        let f = run("fenced", &[down]);
        assert!(broken(&f).is_empty());
        let first = sends(&f, "copy").iter().filter(|s| s.1 == "pay-1").count();
        assert_eq!(first, usize::from(MAX_SENDS));
    }

    /// Region A is up again before the forwarder knows. The next row starts the copies again.
    #[test]
    fn a_fast_restart_continues_the_copies() {
        let c = fault(
            "crash-after-commit",
            "region-a",
            &[("nth", qty(2, "commits")), ("restart-after", ms(50))],
        );
        let params = [design("fenced"), (FAILOVER_AFTER, ms(1_000))];
        let f = try_run(&params, &[c]).unwrap();
        assert_eq!(f.state.current(), Region::A);
        assert!(broken(&f).is_empty());
        assert_eq!(books(&f, Region::B).1, 14_000);
    }

    // ---- The contract with the lesson ----

    #[test]
    fn the_declaration_is_what_the_lesson_uses() {
        assert_eq!(DrActivePassive.id(), "dr-active-passive");
        assert_eq!(DrActivePassive.markers(), MARKERS);
        for kind in [FaultKind::CrashBeforeCommit, FaultKind::Delay] {
            assert!(DrActivePassive.supported_faults().contains(&kind));
        }
        let lag = fault("replica-lag", "region-b", &[("by", ms(100))]);
        assert!(matches!(try_run(&[], &[lag]), Err(Error::Fault(_))));
    }

    #[test]
    fn two_currencies_are_refused() {
        let yen = sim_core::Currency::from_code("JPY").unwrap();
        let yen = Value::Money(Money::from_minor(100, yen).to_wire());
        for name in [OPENING, AMOUNT] {
            let got = try_run(&[(name, yen.clone())], &[]);
            assert!(matches!(got, Err(Error::CurrencyMismatch)));
        }
    }

    /// The runs together record each marker, so a lesson can use each one.
    #[test]
    fn each_marker_is_in_a_run() {
        let short = [design("fenced"), (ANSWER_LIMIT, ms(30))];
        let runs = [
            run("fenced", &[crash_and_back()]),
            run("fenced", &[late_post()]),
            run("unfenced", &[late_post()]),
            try_run(&short, &[]).unwrap(),
        ];
        let seen: BTreeSet<&str> = runs.iter().flat_map(names).collect();
        assert_eq!(seen, MARKERS.iter().copied().collect());
    }

    /// NEP-24 and NEP-25: a packet label has four letters or fewer, and an answer does not have
    /// the label of its command.
    #[test]
    fn packet_labels_are_short() {
        let mut ops = BTreeSet::new();
        for f in [
            run("fenced", &[crash_and_back()]),
            run("fenced", &[late_post()]),
        ] {
            for e in f.run.trace.events() {
                if let Payload::Send(p) = &e.payload {
                    ops.insert(p.op.as_str().to_owned());
                }
            }
        }
        let expected = [
            "ack", "copy", "deny", "fail", "late", "lead", "no", "ok", "paid", "pay", "post",
        ];
        assert_eq!(ops.iter().map(String::as_str).collect::<Vec<_>>(), expected);
    }

    #[test]
    fn each_run_is_short() {
        for variant in ["unfenced", "fenced"] {
            for faults in [
                vec![],
                vec![crash()],
                vec![crash_and_back()],
                vec![late_post()],
            ] {
                let start = Instant::now();
                let f = run(variant, &faults);
                assert!(start.elapsed().as_millis() < 50);
                assert!(f.run.trace.events().len() <= 80);
            }
        }
    }

    // ---- Snapshots ----

    fn render(f: &Finished<State>) -> String {
        let mut out = String::new();
        for e in f.run.trace.events() {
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
    fn snapshot_unfenced_crash() {
        insta::assert_snapshot!(render(&run("unfenced", &[crash()])));
    }

    #[test]
    fn snapshot_fenced_crash_and_back() {
        insta::assert_snapshot!(render(&run("fenced", &[crash_and_back()])));
    }

    #[test]
    fn snapshot_unfenced_late_post() {
        insta::assert_snapshot!(render(&run("unfenced", &[late_post()])));
    }

    #[test]
    fn snapshot_fenced_late_post() {
        insta::assert_snapshot!(render(&run("fenced", &[late_post()])));
    }
}
