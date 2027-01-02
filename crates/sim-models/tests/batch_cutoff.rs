//! The batch cut-off model (P1-100 slice D6). A late clock puts a payment in no file (MF-28), and a
//! date from UTC lets a customer pay two times the daily limit in one day (MF-29). One stored
//! business date corrects the two, with the same seed and the same fault. Snapshots (`insta`) pin
//! the six runs of the lesson.
//!
//! Every test sits in module `batch_cutoff`, so `cargo test -p sim-models batch_cutoff` selects
//! them.
#![cfg(feature = "module-d6")]
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::panic,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    reason = "test code: a failure should stop the test"
)]

mod batch_cutoff {
    use std::collections::BTreeSet;
    use std::fmt::Write as _;

    use sim_core::content::Part;
    use sim_core::model::{self, Finished, Model, Request};
    use sim_core::trace::{Amount, FaultEcho, Fields, InvariantStatus, Payload, Quantity, Value};
    use sim_core::{Currency, Error, FaultKind, Money, Slug, Text};
    use sim_models::batch_cutoff::{
        AMOUNT, BatchCutoff, CLOSED_DAY_IN_FILE, CUT_OFF, DATE_FROM, END_OF_DAY, LIMIT,
        LIMIT_ONE_DAY, MARKERS, ONE_BUSINESS_DATE, OPENING, OTHER_AFTER, OTHERS_BEFORE, PAY_AT,
        SECOND_PAY_AT, START_AT, START_DAY, State, ZONE_OFFSET,
    };

    /// The seed of each run of the lesson. The model draws no value from it.
    const SEED: u64 = 42;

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

    fn cash(minor: i128, currency: &str) -> Value {
        Value::Money(Money::from_minor(minor, Currency::from_code(currency).unwrap()).to_wire())
    }

    fn eur(minor: i128) -> Value {
        cash(minor, "EUR")
    }

    fn fault(id: &str, kind: &str, target: &str, params: &[(&str, Value)]) -> FaultEcho {
        let mut fields = Fields::new();
        for (k, v) in params {
            fields.insert(slug(k), v.clone()).unwrap();
        }
        FaultEcho {
            id: slug(id),
            kind: slug(kind),
            target: slug(target),
            params: (!params.is_empty()).then_some(fields),
        }
    }

    type Params<'a> = &'a [(&'a str, Value)];

    /// The clock of `target` is `by` ms off. 1 ms of the run is 1 s of the day.
    fn skew(target: &str, by: i128) -> FaultEcho {
        fault("late-clock", "clock-skew", target, &[("by", ms(by))])
    }

    fn try_run(params: Params, faults: &[FaultEcho]) -> Result<Finished<State>, Error> {
        let mut r = Request::new(slug("test"), SEED);
        for (k, v) in params {
            r.params.insert(slug(k), v.clone()).unwrap();
        }
        for f in faults {
            r.faults.push(f.clone()).unwrap();
        }
        model::run(&BatchCutoff, &r)
    }

    fn run(params: Params, faults: &[FaultEcho]) -> Finished<State> {
        try_run(params, faults).unwrap()
    }

    // ---- The six runs of the lesson ----

    fn before_cut_off_quiet() -> Finished<State> {
        let params = [
            (DATE_FROM, word("own-clock")),
            (OTHERS_BEFORE, qty(2, "payments")),
            (OTHER_AFTER, word("yes")),
            (PAY_AT, ms(180)),
        ];
        run(&params, &[])
    }

    fn own_clock_skew() -> Finished<State> {
        run(
            &[(DATE_FROM, word("own-clock"))],
            &[skew("payments-2", -90)],
        )
    }

    fn stored_date_skew() -> Finished<State> {
        run(&[], &[skew("payments-2", -90)])
    }

    /// Two payments of 450.00 EUR at 07:50 and 08:10 local time.
    fn two_payments(date_from: &str, more: Params) -> Finished<State> {
        let mut params = vec![
            (DATE_FROM, word(date_from)),
            (START_DAY, qty(15, "day-of-june")),
            (START_AT, qty(7 * 60 + 49, "minutes")),
            (OPENING, eur(100_000)),
            (AMOUNT, eur(45_000)),
            (OTHERS_BEFORE, qty(0, "payments")),
            (PAY_AT, ms(60)),
            (SECOND_PAY_AT, ms(1_260)),
            (END_OF_DAY, word("no")),
        ];
        params.extend_from_slice(more);
        run(&params, &[])
    }

    fn utc_date_limit() -> Finished<State> {
        two_payments("utc-clock", &[])
    }

    fn business_date_limit() -> Finished<State> {
        two_payments("calendar", &[])
    }

    fn in_flight_at_cut_off() -> Finished<State> {
        run(&[(PAY_AT, ms(297))], &[])
    }

    fn six() -> [Finished<State>; 6] {
        [
            before_cut_off_quiet(),
            own_clock_skew(),
            stored_date_skew(),
            utc_date_limit(),
            business_date_limit(),
            in_flight_at_cut_off(),
        ]
    }

    // ---- Views of a trace ----

    fn show(value: &Value) -> String {
        match value {
            Value::Money(m) => format!("{}.{:02}", m.minor / 100, m.minor % 100),
            Value::Quantity(q) => format!("{} {}", q.qty, q.unit.as_str()),
            Value::Text(t) => t.as_str().to_owned(),
            other => format!("{other:?}"),
        }
    }

    /// One short line for each event that is not an invariant: the tables of the contract.
    fn story(f: &Finished<State>) -> Vec<String> {
        let mut op = std::collections::BTreeMap::new();
        let mut out = Vec::new();
        for e in f.run.trace.events() {
            let what = match &e.payload {
                Payload::Invariant(_) => continue,
                Payload::Send(p) => {
                    op.insert(p.msg.clone(), p.op.as_str().to_owned());
                    let mut s = format!("send {}", p.op.as_str());
                    if let Some(a) = &p.amount {
                        write!(s, " {}", show(&Value::Money(*a))).unwrap();
                    }
                    if let Some(r) = &p.reference {
                        write!(s, " {}", r.as_str()).unwrap();
                    }
                    s
                }
                Payload::Receive(p) => format!("receive {}", op[&p.msg]),
                Payload::State(p) => format!(
                    "{} {} to {}{}",
                    e.actor.as_ref().unwrap().as_str(),
                    p.from.as_str(),
                    p.to.as_str(),
                    if p.caused_by_fault { " (fault)" } else { "" }
                ),
                Payload::RowInsert(p) => {
                    let mut s = format!("{} insert {}", p.table.as_str(), p.key.as_str());
                    for (k, v) in p.row.iter() {
                        write!(s, ", {} {}", k.as_str(), show(v)).unwrap();
                    }
                    s
                }
                Payload::RowUpdate(p) => {
                    let mut s = p.table.as_str().to_owned();
                    for c in &p.changes {
                        write!(
                            s,
                            ", {} {} to {}",
                            c.field.as_str(),
                            show(&c.from),
                            show(&c.to)
                        )
                        .unwrap();
                    }
                    s
                }
                Payload::Marker => "marker".to_owned(),
                other => panic!("{other:?}"),
            };
            let mut line = format!("{} {what}", e.t.as_millis());
            if let Some(g) = &e.annotations.concurrent {
                write!(line, " ({})", g.as_str()).unwrap();
            }
            if let Some(m) = &e.annotations.marker {
                write!(line, " [{}]", m.as_str()).unwrap();
            }
            out.push(line);
        }
        out
    }

    fn broken(f: &Finished<State>) -> BTreeSet<&str> {
        breaks(f).into_iter().map(|b| b.1).collect()
    }

    /// `(time, invariant, measured, expected)` of each violated invariant event.
    fn breaks(f: &Finished<State>) -> Vec<(u64, &str, i128, i128)> {
        let n = |a: &Amount| match a {
            Amount::Money(m) => m.minor,
            Amount::Quantity(q) => q.qty,
        };
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Invariant(p) if p.status == InvariantStatus::Violated => Some((
                    e.t.as_millis(),
                    p.id.as_str(),
                    n(&p.measured),
                    n(&p.expected),
                )),
                _ => None,
            })
            .collect()
    }

    fn markers(f: &Finished<State>) -> Vec<&str> {
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| e.annotations.marker.as_ref().map(Slug::as_str))
            .collect()
    }

    /// The amount on the event with this marker.
    fn amount_at(f: &Finished<State>, marker: &str) -> i128 {
        f.run
            .trace
            .events()
            .iter()
            .find_map(|e| match (&e.annotations.marker, &e.payload) {
                (Some(m), Payload::Send(p)) if m.as_str() == marker => p.amount.map(|a| a.minor),
                _ => None,
            })
            .unwrap()
    }

    // ---- The six runs: each event, in order ----

    fn check(f: &Finished<State>, parts: &[&[&str]]) {
        assert_eq!(story(f), parts.concat());
    }

    const OPEN: [&str; 1] = ["0 marker [ready]"];
    const OPEN_STORED: [&str; 2] = [
        "0 marker [ready]",
        "0 calendar insert EUR, business-date 2027-06-14, cut-off 17:00 [date-stored]",
    ];
    const SKEWED: [&str; 1] = ["0 payments-2 in-sync to skewed (fault)"];
    /// The 3 other customers.
    const OTHERS: [&str; 9] = [
        "60 payments-1 idle to processing",
        "62 orders insert p-1, amount 120.00, business-date 2027-06-14, instant 2027-06-14T08:56:02Z (order-1) [others-paid]",
        "62 payments-1 processing to idle (order-1)",
        "120 payments-1 idle to processing",
        "122 orders insert p-2, amount 120.00, business-date 2027-06-14, instant 2027-06-14T08:57:02Z (order-2)",
        "122 payments-1 processing to idle (order-2)",
        "180 payments-1 idle to processing",
        "182 orders insert p-3, amount 120.00, business-date 2027-06-14, instant 2027-06-14T08:58:02Z (order-3)",
        "182 payments-1 processing to idle (order-3)",
    ];
    const FILE: [&str; 1] = [
        "300 files insert file-14, business-date 2027-06-14, payments 3 payments, total 360.00 (close-14) [day-closed]",
    ];
    const NEW_DATE: [&str; 1] =
        ["300 calendar, business-date 2027-06-14 to 2027-06-15 (close-14) [date-changed]"];
    const CLOSED: [&str; 1] = ["300 job waiting to closed (close-14)"];

    #[test]
    fn the_good_day_has_three_payments_in_the_file() {
        let f = before_cut_off_quiet();
        check(
            &f,
            &[
                &OPEN,
                &OTHERS[..6],
                &[
                    "180 send pay 120.00 p-3 [early-pay-sent]",
                    "180 app idle to waiting",
                    "182 receive pay",
                    "184 orders insert p-3, amount 120.00, business-date 2027-06-14, instant 2027-06-14T08:58:04Z [order-written]",
                    "184 send done 120.00 p-3 [done-sent]",
                    "186 receive done",
                    "186 app waiting to done",
                    "186 send balance 380.00 [balance-sent]",
                    "188 receive balance",
                ],
                &FILE,
                &CLOSED,
                &[
                    "480 payments-1 idle to processing",
                    "482 orders insert p-4, amount 120.00, business-date 2027-06-15, instant 2027-06-14T09:03:02Z (order-4) [after-cut-off]",
                    "482 payments-1 processing to idle (order-4)",
                ],
            ],
        );
        assert_eq!(broken(&f), BTreeSet::new());
    }

    /// The payment of 17:00:38. `date` and `instant` are in its order.
    fn late_payment(date: &str, instant: &str, lost: bool) -> Vec<String> {
        let mut all = vec![
            "338 send pay 120.00 p-4 [pay-sent]".to_owned(),
            "338 app idle to waiting".to_owned(),
            "340 receive pay".to_owned(),
            format!(
                "342 orders insert p-4, amount 120.00, business-date {date}, instant {instant} [order-written]"
            ),
        ];
        if lost {
            all.push("342 marker [not-in-file]".to_owned());
        }
        let rest = [
            "342 send done 120.00 p-4 [done-sent]",
            "344 receive done",
            "344 app waiting to done",
            "344 send balance 380.00 [balance-sent]",
            "346 receive balance",
        ];
        all.extend(rest.map(str::to_owned));
        all
    }

    /// MF-28, seed 42, the fault `late-clock`.
    #[test]
    fn a_late_clock_puts_a_payment_in_no_file() {
        let f = own_clock_skew();
        // The clock of the service reads 342 - 90 = 252 s after 16:55:00: 16:59:12.
        let late = late_payment("2027-06-14", "2027-06-14T08:59:12Z", true);
        let late: Vec<&str> = late.iter().map(String::as_str).collect();
        check(&f, &[&SKEWED, &OPEN, &OTHERS, &FILE, &CLOSED, &late]);
        assert_eq!(breaks(&f), [(342, CLOSED_DAY_IN_FILE, 36_000, 48_000)]);
        // The customer does not see it.
        assert_eq!(f.state.app(), "done");
        assert_eq!(f.state.balance().minor(), 38_000);
    }

    /// The violated row comes before `done`: it is in the step of the order.
    #[test]
    fn the_violation_comes_before_the_answer() {
        let f = own_clock_skew();
        let events = f.run.trace.events();
        let place = |found: &dyn Fn(&Payload) -> bool| {
            events.iter().position(|e| found(&e.payload)).unwrap()
        };
        let violated =
            place(&|p| matches!(p, Payload::Invariant(i) if i.status == InvariantStatus::Violated));
        let marker = events.iter().position(|e| {
            e.annotations
                .marker
                .as_ref()
                .is_some_and(|m| m.as_str() == "not-in-file")
        });
        assert!(violated < marker.unwrap());
        assert!(
            marker.unwrap() < place(&|p| matches!(p, Payload::Send(s) if s.op.as_str() == "done"))
        );
    }

    #[test]
    fn a_stored_date_gives_the_next_day_with_the_same_late_clock() {
        let f = stored_date_skew();
        let late = late_payment("2027-06-15", "2027-06-14T09:00:42Z", false);
        let late: Vec<&str> = late.iter().map(String::as_str).collect();
        check(
            &f,
            &[
                &SKEWED,
                &OPEN_STORED,
                &OTHERS,
                &FILE,
                &NEW_DATE,
                &CLOSED,
                &late,
            ],
        );
        assert_eq!(broken(&f), BTreeSet::new());
    }

    #[test]
    fn a_payment_that_commits_after_the_close_gets_the_next_day() {
        let f = in_flight_at_cut_off();
        check(
            &f,
            &[
                &OPEN_STORED,
                &OTHERS,
                &[
                    "297 send pay 120.00 p-4 [pay-sent]",
                    "297 app idle to waiting",
                    "299 receive pay",
                ],
                &FILE,
                &NEW_DATE,
                &CLOSED,
                &[
                    "301 orders insert p-4, amount 120.00, business-date 2027-06-15, instant 2027-06-14T09:00:01Z [order-written]",
                    "301 send done 120.00 p-4 [done-sent]",
                    "303 receive done",
                    "303 app waiting to done",
                    "303 send balance 380.00 [balance-sent]",
                    "305 receive balance",
                ],
            ],
        );
        assert_eq!(broken(&f), BTreeSet::new());
    }

    /// The payment of 07:50. `date` is in its order.
    fn first_payment(date: &str) -> Vec<String> {
        vec![
            "60 send pay 450.00 p-1 [early-pay-sent]".to_owned(),
            "60 app idle to waiting".to_owned(),
            "62 receive pay".to_owned(),
            format!(
                "64 orders insert p-1, amount 450.00, business-date {date}, instant 2027-06-14T23:50:04Z [order-written]"
            ),
            "64 send done 450.00 p-1 [done-sent]".to_owned(),
            "66 receive done".to_owned(),
            "66 app waiting to done".to_owned(),
            "66 send balance 550.00 [balance-sent]".to_owned(),
            "68 receive balance".to_owned(),
            "1260 send pay 450.00 p-2 [second-pay-sent]".to_owned(),
            "1260 app done to waiting".to_owned(),
            "1262 receive pay".to_owned(),
        ]
    }

    /// MF-29, seed 42, no fault.
    #[test]
    fn a_utc_date_lets_a_customer_pay_two_times_the_limit() {
        let f = utc_date_limit();
        let first = first_payment("2027-06-14");
        let first: Vec<&str> = first.iter().map(String::as_str).collect();
        check(
            &f,
            &[
                &["0 marker [ready]"],
                &first,
                &[
                    "1264 orders insert p-2, amount 450.00, business-date 2027-06-15, instant 2027-06-15T00:10:04Z [second-order-written]",
                    "1264 send done 450.00 p-2 [second-done-sent]",
                    "1266 receive done",
                    "1266 app waiting to done",
                    "1266 send balance 100.00 [second-balance-sent]",
                    "1268 receive balance",
                ],
            ],
        );
        assert_eq!(breaks(&f), [(1_264, LIMIT_ONE_DAY, 90_000, 50_000)]);
    }

    #[test]
    fn a_business_date_refuses_the_second_payment() {
        let f = business_date_limit();
        let first = first_payment("2027-06-15");
        let first: Vec<&str> = first.iter().map(String::as_str).collect();
        check(
            &f,
            &[
                &[
                    "0 marker [ready]",
                    "0 calendar insert EUR, business-date 2027-06-15, cut-off 17:00 [date-stored]",
                ],
                &first,
                &[
                    "1264 send refused 450.00 p-2 [refused-sent]",
                    "1266 receive refused",
                    "1266 app waiting to failed",
                    "1266 send balance 550.00 [second-balance-sent]",
                    "1268 receive balance",
                ],
            ],
        );
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(f.state.dates(), [Some(15)]);
    }

    #[test]
    fn the_amounts_of_the_app_views() {
        let cut_off = [
            before_cut_off_quiet(),
            own_clock_skew(),
            stored_date_skew(),
            in_flight_at_cut_off(),
        ];
        for (f, pay) in cut_off
            .iter()
            .zip(["early-pay-sent", "pay-sent", "pay-sent", "pay-sent"])
        {
            assert_eq!(amount_at(f, pay), 12_000);
            assert_eq!(amount_at(f, "balance-sent"), 38_000);
        }
        for (f, second) in [(utc_date_limit(), 10_000), (business_date_limit(), 55_000)] {
            assert_eq!(amount_at(&f, "early-pay-sent"), 45_000);
            assert_eq!(amount_at(&f, "balance-sent"), 55_000);
            assert_eq!(amount_at(&f, "second-balance-sent"), second);
        }
    }

    // ---- The messages ----

    /// The fields of the message with this marker, as text.
    fn body(f: &Finished<State>, marker: &str) -> Vec<String> {
        let all = f.run.trace.events().iter();
        let send = all
            .filter(|e| {
                e.annotations
                    .marker
                    .as_ref()
                    .is_some_and(|m| m.as_str() == marker)
            })
            .find_map(|e| match &e.payload {
                Payload::Send(p) => p.content.as_ref(),
                _ => None,
            })
            .unwrap();
        [Part::Line, Part::Body]
            .iter()
            .flat_map(|part| send.fields(*part))
            .map(|(name, value)| format!("{name} {}", show(value)))
            .collect()
    }

    #[test]
    fn the_answer_has_the_two_fields_of_the_order() {
        assert_eq!(
            body(&stored_date_skew(), "pay-sent"),
            [
                "method POST",
                "path /payments",
                "amount 120.00",
                "payment p-4"
            ]
        );
        assert_eq!(
            body(&stored_date_skew(), "done-sent"),
            [
                "status 201",
                "amount 120.00",
                "business_date 2027-06-15",
                "instant 2027-06-14T09:00:42Z",
                "payment p-4"
            ]
        );
        assert_eq!(
            body(&business_date_limit(), "refused-sent"),
            [
                "status 422",
                "amount 450.00",
                "payment p-2",
                "reason daily limit"
            ]
        );
    }

    // ---- The rules ----

    /// Who stores no date breaks the rule, and the payments are in no file.
    #[test]
    fn with_no_stored_date_no_file_has_the_payment() {
        let f = run(&[(DATE_FROM, word("none"))], &[]);
        assert_eq!(broken(&f), BTreeSet::from([ONE_BUSINESS_DATE]));
        assert_eq!(f.state.dates(), [None; 4]);
        assert_eq!(f.state.files()[0].1.minor(), 0);
    }

    #[test]
    fn the_cut_off_is_the_first_moment_of_the_next_day() {
        // A commit is 4 ms after the payment. The cut-off is at 300 ms.
        for date_from in ["own-clock", "calendar"] {
            for (pay_at, date) in [(295, 14), (296, 15), (297, 15)] {
                let f = run(&[(DATE_FROM, word(date_from)), (PAY_AT, ms(pay_at))], &[]);
                assert_eq!(f.state.dates()[3], Some(date), "{date_from} {pay_at}");
                assert_eq!(broken(&f), BTreeSet::new(), "{date_from} {pay_at}");
            }
        }
    }

    #[test]
    fn a_correct_clock_has_no_lost_payment() {
        let f = run(&[(DATE_FROM, word("own-clock"))], &[]);
        assert_eq!(f.state.dates()[3], Some(15));
        assert_eq!(broken(&f), BTreeSet::new());
    }

    /// A clock that is early gives the next day too soon. The payment waits one day, and no money
    /// is lost.
    #[test]
    fn an_early_clock_loses_no_payment() {
        let f = run(
            &[(DATE_FROM, word("own-clock")), (PAY_AT, ms(200))],
            &[skew("payments-2", 120)],
        );
        assert_eq!(f.state.dates()[3], Some(15));
        assert_eq!(broken(&f), BTreeSet::new());
    }

    /// The same failure from the other side: the job closes the day too soon.
    #[test]
    fn an_early_job_puts_a_payment_in_no_file() {
        let early = [skew("job", 90)];
        let params = [(DATE_FROM, word("own-clock")), (PAY_AT, ms(250))];
        let f = run(&params, &early);
        assert!(
            story(&f)
                .iter()
                .any(|l| l.starts_with("210 files insert file-14"))
        );
        assert_eq!(broken(&f), BTreeSet::from([CLOSED_DAY_IN_FILE]));
        // A late job takes the payment with it.
        let f = run(&params, &[skew("job", -90)]);
        assert!(
            story(&f)
                .iter()
                .any(|l| l.starts_with("390 files insert file-14"))
        );
        assert_eq!(broken(&f), BTreeSet::new());
        // With a calendar, the job uses the time of the database.
        let f = run(&[(PAY_AT, ms(250))], &early);
        assert!(
            story(&f)
                .iter()
                .any(|l| l.starts_with("300 files insert file-14"))
        );
        assert_eq!(broken(&f), BTreeSet::new());
    }

    #[test]
    fn a_skew_changes_no_row_of_the_stored_design() {
        let rows = |f: &Finished<State>| -> Vec<String> {
            let all = story(f).into_iter();
            all.filter(|l| !l.contains("skewed")).collect()
        };
        let clean = run(&[], &[]);
        for target in ["payments-1", "payments-2", "job"] {
            for by in [-86_400, -90, 90, 86_400] {
                assert_eq!(
                    rows(&run(&[], &[skew(target, by)])),
                    rows(&clean),
                    "{target} {by}"
                );
            }
        }
    }

    /// With no difference from UTC, the two days are the same day.
    #[test]
    fn the_second_failure_needs_a_zone_offset() {
        let f = two_payments("utc-clock", &[(ZONE_OFFSET, qty(0, "hours"))]);
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(f.state.app(), "failed");
        // 8 hours behind UTC, the UTC day changes at 16:00. The morning is safe.
        let f = two_payments("utc-clock", &[(ZONE_OFFSET, qty(-8, "hours"))]);
        assert_eq!(broken(&f), BTreeSet::new());
    }

    /// Before 08:00 local time, the UTC date is the date of the day before.
    #[test]
    fn a_utc_date_is_one_day_late_in_the_morning() {
        assert_eq!(utc_date_limit().state.dates(), [Some(14), Some(15)]);
    }

    #[test]
    fn a_payment_equal_to_the_limit_passes() {
        for (limit, state) in [(90_000, "done"), (89_999, "failed")] {
            let f = two_payments("calendar", &[(LIMIT, eur(limit))]);
            assert_eq!(f.state.app(), state, "{limit}");
            assert_eq!(broken(&f), BTreeSet::new(), "{limit}");
        }
    }

    #[test]
    fn a_low_balance_is_refused() {
        let f = run(&[(OPENING, eur(11_999))], &[]);
        assert_eq!(f.state.app(), "failed");
        assert_eq!(f.state.balance().minor(), 11_999);
        assert_eq!(body(&f, "refused-sent")[3], "reason low balance");
    }

    /// A run that starts after the cut-off has the next day open.
    #[test]
    fn a_start_after_the_cut_off_opens_the_next_day() {
        let f = run(&[(START_AT, qty(1_020, "minutes"))], &[]);
        assert_eq!(f.state.dates(), [Some(15); 4]);
        assert_eq!(f.state.files()[0].0, 15);
        let last = f.run.trace.events().last().unwrap();
        assert_eq!(last.t.as_millis(), 86_400);
    }

    /// The service has work until the last order is written.
    #[test]
    fn the_first_service_is_idle_after_its_last_order() {
        let f = run(&[("work", ms(100))], &[]);
        let all: Vec<String> = story(&f)
            .into_iter()
            .filter(|l| l.contains(" payments-1 "))
            .collect();
        assert_eq!(
            all,
            [
                "60 payments-1 idle to processing",
                "280 payments-1 processing to idle (order-3)"
            ]
        );
    }

    // ---- Parameters and faults ----

    #[test]
    fn a_fifth_payment_is_refused() {
        for more in [(OTHER_AFTER, word("yes")), (SECOND_PAY_AT, ms(400))] {
            assert_eq!(try_run(&[more], &[]).unwrap_err(), Error::TableFull);
        }
    }

    #[test]
    fn two_currencies_are_refused() {
        for name in [AMOUNT, OPENING, LIMIT] {
            let got = try_run(&[(name, cash(100, "PHP"))], &[]);
            assert_eq!(got.unwrap_err(), Error::CurrencyMismatch, "{name}");
        }
    }

    #[test]
    fn a_fault_that_the_model_does_not_declare_is_refused() {
        assert_eq!(BatchCutoff.supported_faults(), [FaultKind::ClockSkew]);
        let lost = fault("lost", "drop", "app-to-payments-2", &[]);
        assert!(matches!(try_run(&[], &[lost]), Err(Error::Fault(_))));
        assert!(matches!(
            try_run(&[(CUT_OFF, qty(0, "minutes"))], &[]),
            Err(Error::Param(_))
        ));
    }

    // ---- The contract with the lesson ----

    fn actors(f: &Finished<State>) -> Vec<&str> {
        f.run.trace.actors().iter().map(|a| a.id.as_str()).collect()
    }

    #[test]
    fn a_run_has_the_actors_that_it_uses() {
        let clock = ["app", "payments-1", "payments-2", "orders", "job"];
        let stored = [
            "app",
            "payments-1",
            "payments-2",
            "calendar",
            "orders",
            "job",
        ];
        assert_eq!(actors(&before_cut_off_quiet()), clock);
        assert_eq!(actors(&own_clock_skew()), clock);
        assert_eq!(actors(&stored_date_skew()), stored);
        assert_eq!(actors(&in_flight_at_cut_off()), stored);
        assert_eq!(actors(&utc_date_limit()), ["app", "payments-2", "orders"]);
        assert_eq!(
            actors(&business_date_limit()),
            ["app", "payments-2", "calendar", "orders"]
        );
    }

    #[test]
    fn each_marker_is_in_a_run_of_the_lesson() {
        let runs = six();
        let seen: BTreeSet<&str> = runs.iter().flat_map(markers).collect();
        assert_eq!(seen, MARKERS.iter().copied().collect());
    }

    #[test]
    fn the_same_request_gives_the_same_run() {
        for (one, two) in six().iter().zip(six().iter()) {
            assert_eq!(one, two);
        }
    }

    #[test]
    fn snapshot_before_cut_off_quiet() {
        insta::assert_snapshot!(story(&before_cut_off_quiet()).join("\n"));
    }

    #[test]
    fn snapshot_own_clock_skew() {
        insta::assert_snapshot!(story(&own_clock_skew()).join("\n"));
    }

    #[test]
    fn snapshot_stored_date_skew() {
        insta::assert_snapshot!(story(&stored_date_skew()).join("\n"));
    }

    #[test]
    fn snapshot_utc_date_limit() {
        insta::assert_snapshot!(story(&utc_date_limit()).join("\n"));
    }

    #[test]
    fn snapshot_business_date_limit() {
        insta::assert_snapshot!(story(&business_date_limit()).join("\n"));
    }

    #[test]
    fn snapshot_in_flight_at_cut_off() {
        insta::assert_snapshot!(story(&in_flight_at_cut_off()).join("\n"));
    }
}
