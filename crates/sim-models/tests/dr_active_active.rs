//! The active-active model (P1-36, lesson G4). In `nearest`, two regions post two payments of one
//! account, and the account does not have the money for the two. In `home`, one region checks the
//! balance and refuses the second payment. The price: while that region is down, its accounts cannot
//! pay. Snapshots (`insta`) pin the four runs.
//!
//! Every test sits in module `dr_active_active`, so `cargo test -p sim-models dr_active_active`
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

mod dr_active_active {
    use std::collections::BTreeSet;
    use std::fmt::Write as _;
    use std::time::Instant;

    use sim_core::model::{self, Finished, Model, Request};
    use sim_core::trace::{
        Amount, FaultEcho, Fields, InvariantStatus, Payload, Quantity, Value, WireMoney,
    };
    use sim_core::{Error, FaultKind, Money, Slug, Text};
    use sim_models::dr_active_active::{
        ACCOUNT_NOT_OVERDRAWN, AMOUNT, ANSWER_ON_TIME, Account, DrActiveActive, GAP, MARKERS,
        MAX_SENDS, OPENING, PAYMENTS, Region, State, VARIANT,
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

    fn wire(minor: i128, currency: &str) -> WireMoney {
        Money::from_minor(minor, sim_core::Currency::from_code(currency).unwrap()).to_wire()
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

    /// The forwarder and region B get no answer from region A.
    fn region_a_down() -> FaultEcho {
        fault("dependency-down", "region-a", &[])
    }

    /// The copies of region A do not arrive.
    fn no_link() -> FaultEcho {
        fault("partition", "region-a-to-region-b", &[])
    }

    fn try_run(params: Params, faults: &[FaultEcho]) -> Result<Finished<State>, Error> {
        let mut r = Request::new(slug("test"), 7);
        for (k, v) in params {
            r.params.insert(slug(k), v.clone()).unwrap();
        }
        for f in faults {
            r.faults.push(f.clone()).unwrap();
        }
        model::run(&DrActiveActive, &r)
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
    fn over(f: &Finished<State>) -> Vec<(u64, i128)> {
        let minor = |m: WireMoney| Money::from_wire(m).unwrap().minor();
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Invariant(p) if p.id.as_str() == ACCOUNT_NOT_OVERDRAWN => {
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

    fn payments(n: i128) -> (&'static str, Value) {
        (PAYMENTS, qty(n, "payments"))
    }

    /// The rows of the payments 1 to 4 in a region: `p` is posted, `r` is rejected.
    fn rows(f: &Finished<State>, region: Region) -> String {
        (1..=4)
            .map(|p| match f.state.row(region, p) {
                Some(true) => 'p',
                Some(false) => 'r',
                None => '-',
            })
            .collect()
    }

    /// The balance of the first account in the two regions, in minor units.
    fn balances(f: &Finished<State>, account: Account) -> [i128; 2] {
        [Region::A, Region::B].map(|r| f.state.balance(r, account).minor())
    }

    fn names(f: &Finished<State>) -> BTreeSet<&str> {
        markers(f).into_iter().map(|m| m.1).collect()
    }

    // ---- Two payments of one account ----

    #[test]
    fn two_regions_debit_one_balance() {
        let f = run("nearest", &[]);
        assert_eq!(broken(&f), BTreeSet::from([ACCOUNT_NOT_OVERDRAWN]));
        // 600.00 EUR leaves an account that has 500.00 EUR.
        assert_eq!(over(&f), [(0, 0), (40, 0), (140, 10_000)]);
        assert_eq!(f.state.debited(Account::One).unwrap().minor(), 60_000);
        assert_eq!([f.state.answer(1), f.state.answer(2)], [Some(true); 2]);
        assert_eq!(balances(&f, Account::One), [-10_000; 2]);
        assert_eq!(
            markers(&f),
            [
                (0, "start"),
                (40, "posted"),
                (60, "paid"),
                (140, "second-debit"),
                (180, "done"),
                (230, "copied"),
                (230, "overdrawn"),
            ]
        );
    }

    #[test]
    fn the_home_region_refuses_the_second_payment() {
        let f = run("home", &[]);
        assert!(broken(&f).is_empty());
        assert_eq!(over(&f), [(0, 0), (40, 0)]);
        assert_eq!(f.state.answer(1), Some(true));
        assert_eq!(f.state.answer(2), Some(false));
        assert_eq!(
            (rows(&f, Region::A), rows(&f, Region::B)),
            ("pr--".into(), "p---".into())
        );
        assert_eq!(balances(&f, Account::One), [20_000; 2]);
        // The second customer waits 160 ms, not 80 ms: the home region is far.
        assert_eq!(
            markers(&f),
            [
                (0, "start"),
                (40, "posted"),
                (60, "paid"),
                (120, "sent-home"),
                (180, "rejected"),
                (230, "copied"),
                (240, "refused"),
                (260, "done"),
            ]
        );
    }

    /// The naive check is correct when the copy arrives before the second payment.
    #[test]
    fn a_region_with_the_copy_refuses_the_second_payment() {
        let params = [design("nearest"), (GAP, ms(1_000))];
        let f = try_run(&params, &[]).unwrap();
        assert!(broken(&f).is_empty());
        assert_eq!(f.state.answer(2), Some(false));
        // Without the link between the regions, the time between the payments does not help.
        let f = try_run(&params, &[no_link()]).unwrap();
        assert_eq!(broken(&f), BTreeSet::from([ACCOUNT_NOT_OVERDRAWN]));
        assert_eq!(f.state.answer(2), Some(true));
        assert_eq!(over(&f).last(), Some(&(1_040, 10_000)));
        // The fix does not use the link for its decision.
        let f = run("home", &[no_link()]);
        assert!(broken(&f).is_empty());
        assert_eq!(f.state.answer(2), Some(false));
    }

    // ---- Two accounts ----

    #[test]
    fn each_region_is_the_home_of_its_own_accounts() {
        let f = try_run(&[design("home"), payments(4)], &[]).unwrap();
        assert!(broken(&f).is_empty());
        assert_eq!(
            (rows(&f, Region::A), rows(&f, Region::B)),
            ("prp-".into(), "p-pr".into())
        );
        assert_eq!(balances(&f, Account::Two), [20_000; 2]);
        for payment in 1..=4 {
            assert_eq!(f.state.answer(payment), Some(payment % 2 == 1));
        }
        // In the naive design, the two accounts are overdrawn.
        let f = try_run(&[design("nearest"), payments(4)], &[]).unwrap();
        assert_eq!(over(&f).last(), Some(&(340, 20_000)));
    }

    /// The overdraft of one account does not hide behind the money of the other one.
    #[test]
    fn the_accounts_do_not_share_money() {
        let f = try_run(&[design("nearest"), payments(3)], &[]).unwrap();
        assert_eq!(over(&f).last(), Some(&(240, 10_000)));
        assert_eq!(balances(&f, Account::One), [-10_000; 2]);
        assert_eq!(balances(&f, Account::Two), [20_000; 2]);
    }

    // ---- A region is down: the price of the fix ----

    #[test]
    fn a_home_region_that_is_down_stops_its_accounts() {
        let three = |variant| {
            let small = (AMOUNT, Value::Money(wire(20_000, "EUR")));
            try_run(&[design(variant), payments(3), small], &[region_a_down()]).unwrap()
        };
        let f = three("home");
        assert_eq!(broken(&f), BTreeSet::from([ANSWER_ON_TIME]));
        let answers = [1, 2, 3].map(|p| f.state.answer(p));
        assert_eq!(answers, [None, None, Some(true)]);
        assert_eq!(f.state.app_state(), "unknown");
        assert!(markers(&f).contains(&(1_500, "answer-late")));
        // In the naive design, region B takes the payment that region A did not answer.
        let f = three("nearest");
        assert!(broken(&f).is_empty());
        assert_eq!([1, 2, 3].map(|p| f.state.answer(p)), [Some(true); 3]);
        assert_eq!(rows(&f, Region::B), "ppp-");
        assert!(markers(&f).contains(&(420, "rerouted")));
        assert!(markers(&f).contains(&(560, "done")));
    }

    /// The answer of region A is lost, so region B gets the same payment. It has one reference, so
    /// it counts one time in each region.
    #[test]
    fn one_payment_in_two_regions_counts_once() {
        let mut lost = fault("drop", "region-a-to-forwarder", &[]);
        lost.id = slug("lost");
        let f = try_run(&[design("nearest"), payments(1)], &[lost, no_link()]).unwrap();
        assert_eq!(
            (rows(&f, Region::A), rows(&f, Region::B)),
            ("p---".into(), "p---".into())
        );
        assert!(broken(&f).is_empty());
        assert_eq!(balances(&f, Account::One), [20_000; 2]);
        assert_eq!(f.state.debited(Account::One).unwrap().minor(), 30_000);
    }

    /// Region B refused `pay-1`, and then the copy from region A says that it is posted. The row
    /// changes, and the customer still has the first answer.
    #[test]
    fn a_copy_changes_a_refused_row() {
        let mut answer = fault("delay", "region-a-to-forwarder", &[("by", ms(600))]);
        answer.id = slug("answer");
        let copy = fault("delay", "region-a-to-region-b", &[("by", ms(500))]);
        let f = run("nearest", &[answer, copy]);
        assert_eq!(f.state.answer(1), Some(false));
        assert_eq!(rows(&f, Region::B), "pp--");
        assert_eq!(balances(&f, Account::One), [-10_000; 2]);
        let updates = f
            .run
            .trace
            .events()
            .iter()
            .filter(|e| matches!(e.payload, Payload::RowUpdate(_)));
        assert_eq!(updates.count(), 1);
    }

    #[test]
    fn a_second_copy_changes_nothing() {
        let twice = fault("duplicate", "region-a-to-region-b", &[("after", ms(50))]);
        let f = run("home", &[twice]);
        assert_eq!(balances(&f, Account::One), [20_000; 2]);
        assert_eq!(sends(&f, "ack").len(), 2);
    }

    #[test]
    fn the_copies_stop_so_that_the_run_ends() {
        let f = run("home", &[no_link()]);
        assert_eq!(sends(&f, "copy").len(), usize::from(MAX_SENDS));
    }

    // ---- The contract with the lesson ----

    #[test]
    fn the_declaration_is_what_the_lesson_uses() {
        assert_eq!(DrActiveActive.id(), "dr-active-active");
        assert_eq!(DrActiveActive.markers(), MARKERS);
        for kind in [FaultKind::DependencyDown, FaultKind::Partition] {
            assert!(DrActiveActive.supported_faults().contains(&kind));
        }
        let crash = fault("crash-after-commit", "region-a", &[]);
        assert!(matches!(try_run(&[], &[crash]), Err(Error::Fault(_))));
    }

    /// G3 has the same request path, and a control path that G4 does not have.
    #[test]
    fn the_actors_and_the_edges_are_those_of_the_request_path_of_g3() {
        let mut r = Request::new(slug("test"), 7);
        let g4 = model::run(&DrActiveActive, &r).unwrap().run.trace;
        r.seed = 8;
        let g3 = model::run(&sim_models::dr_active_passive::DrActivePassive, &r)
            .unwrap()
            .run
            .trace;
        let is_control = |a: &str| matches!(a, "controller" | "lease-store");
        let mut actors = g3.actors().to_vec();
        actors.retain(|a| !is_control(a.id.as_str()));
        assert_eq!(actors, g4.actors());
        let mut edges = g3.edges().to_vec();
        edges.retain(|e| !is_control(e.from.as_str()) && !is_control(e.to.as_str()));
        assert_eq!(edges, g4.edges());
        assert_eq!((g3.actors().len(), g3.edges().len()), (6, 11));
    }

    /// `(time, key, region)` of each new row of the forwarder. No row changes.
    #[test]
    fn the_forwarder_has_its_routes_from_the_start() {
        let routes = |variant: &str| -> Vec<(u64, String, String)> {
            run(variant, &[])
                .run
                .trace
                .events()
                .iter()
                .filter(|e| e.actor.as_ref().is_some_and(|a| a.as_str() == "forwarder"))
                .filter_map(|e| match &e.payload {
                    Payload::RowInsert(p) => {
                        assert_eq!(p.table.as_str(), "routes");
                        let Some(Value::Text(region)) = p.row.get(&slug("region")) else {
                            panic!("a route has a region");
                        };
                        let key = p.key.as_str().to_owned();
                        Some((e.t.as_millis(), key, region.as_str().to_owned()))
                    }
                    Payload::RowUpdate(_) => panic!("a route does not change"),
                    _ => None,
                })
                .collect()
        };
        let row = |key: &str, region: &str| (0, key.to_owned(), region.to_owned());
        assert_eq!(routes("nearest"), [row("all", "nearest")]);
        assert_eq!(
            routes("home"),
            [row("acc-1", "region-a"), row("acc-2", "region-b")]
        );
    }

    #[test]
    fn two_currencies_are_refused() {
        for name in [OPENING, AMOUNT] {
            let got = try_run(&[(name, Value::Money(wire(100, "JPY")))], &[]);
            assert!(matches!(got, Err(Error::CurrencyMismatch)));
        }
    }

    /// The runs together record each marker, so a lesson can use each one.
    #[test]
    fn each_marker_is_in_a_run() {
        let runs = [
            run("nearest", &[]),
            run("nearest", &[region_a_down()]),
            run("home", &[]),
            run("home", &[region_a_down()]),
        ];
        let seen: BTreeSet<&str> = runs.iter().flat_map(names).collect();
        assert_eq!(seen, MARKERS.iter().copied().collect());
    }

    /// NEP-24 and NEP-25: a packet label has four letters or fewer, and an answer does not have
    /// the label of its command.
    #[test]
    fn packet_labels_are_short() {
        let mut ops = BTreeSet::new();
        for f in [run("nearest", &[]), run("home", &[])] {
            for e in f.run.trace.events() {
                if let Payload::Send(p) = &e.payload {
                    ops.insert(p.op.as_str().to_owned());
                }
            }
        }
        let expected = ["ack", "copy", "no", "ok", "paid", "pay", "post"];
        assert_eq!(ops.iter().map(String::as_str).collect::<Vec<_>>(), expected);
    }

    #[test]
    fn each_run_is_short() {
        for variant in ["nearest", "home"] {
            for (count, faults) in [
                (3, vec![]),
                (3, vec![region_a_down()]),
                (2, vec![no_link()]),
            ] {
                let start = Instant::now();
                let f = try_run(&[design(variant), payments(count)], &faults).unwrap();
                assert!(start.elapsed().as_millis() < 50);
                assert!(f.run.trace.events().len() <= 70);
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
    fn snapshot_nearest() {
        insta::assert_snapshot!(render(&run("nearest", &[])));
    }

    #[test]
    fn snapshot_home() {
        insta::assert_snapshot!(render(&run("home", &[])));
    }

    #[test]
    fn snapshot_nearest_region_down() {
        insta::assert_snapshot!(render(&run("nearest", &[region_a_down()])));
    }

    #[test]
    fn snapshot_home_region_down() {
        insta::assert_snapshot!(render(&run("home", &[region_a_down()])));
    }
}
