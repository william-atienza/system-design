//! Invariants: the outcome arithmetic, the evaluator's rules, the two built-ins on their
//! holds and violated paths, a double charge caught in a real run, and a test-only latency
//! rule whose quantity outcome reaches a real run's trace (contract 1.1).
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::arithmetic_side_effects,
    clippy::indexing_slicing,
    clippy::too_many_lines,
    reason = "test code: a failure should stop the test"
)]

use std::boxed::Box;
use std::format;
use std::time::Instant;
use std::vec;
use std::vec::Vec;

use sim_core::invariant::{
    ChargedExactlyOnce, DebitsEqualCredits, Ledger, MAX_INVARIANTS, Payment, Payments, Posting,
};
use sim_core::trace::{
    Amount, Annotations, FaultEcho, Fields, InvariantPayload, InvariantStatus, Payload,
    PostEntryPayload, Quantity, SendPayload, Side, Value,
};
use sim_core::{
    ActorId, Config, Currency, Duration, EdgeId, Engine, Error, Evaluator, FaultKind, FaultPlan,
    Invariant, Money, MsgId, Next, Outcome, Slug, Text, Trace,
};

fn slug(s: &str) -> Slug {
    Slug::new(s).unwrap()
}
fn eur() -> Currency {
    Currency::from_code("EUR").unwrap()
}
fn jpy() -> Currency {
    Currency::from_code("JPY").unwrap()
}
/// `m` as an invariant amount, for comparing with an outcome's.
fn w(m: Money) -> Amount {
    Amount::Money(m.to_wire())
}
fn money(minor: i128) -> Money {
    Money::from_minor(minor, eur())
}
fn pay(transfer: &str, minor: i128) -> Payment {
    Payment {
        transfer: Text::new(transfer).unwrap(),
        amount: money(minor),
    }
}

#[derive(Clone, Debug, Default)]
struct Books {
    postings: Vec<Posting>,
    requested: Vec<Payment>,
    charged: Vec<Payment>,
}

impl Ledger for Books {
    fn postings(&self) -> &[Posting] {
        &self.postings
    }
}

impl Payments for Books {
    fn requested(&self) -> &[Payment] {
        &self.requested
    }
    fn charged(&self) -> &[Payment] {
        &self.charged
    }
}

impl Books {
    fn post(&mut self, minor: i128) {
        for side in [Side::Dr, Side::Cr] {
            self.postings.push(Posting {
                side,
                amount: money(minor),
            });
        }
    }
}

fn builtins() -> Vec<Box<dyn Invariant<Books>>> {
    vec![
        Box::new(DebitsEqualCredits::new(eur()).unwrap()),
        Box::new(ChargedExactlyOnce::new(eur()).unwrap()),
    ]
}

fn outcome<I: Invariant<Books>>(inv: &I, books: &Books) -> Outcome {
    inv.check(books).unwrap()
}

// ---------------------------------------------------------------- outcome

#[test]
fn outcome_derives_discrepancy_and_status() {
    let o = Outcome::new(money(24_000), money(12_000)).unwrap();
    assert_eq!(o.discrepancy(), &w(money(12_000)));
    assert_eq!(o.status(), InvariantStatus::Violated);
    assert!(!o.holds());
    let o = Outcome::new(money(12_000), money(12_000)).unwrap();
    assert_eq!(o.status(), InvariantStatus::Holds);
    let o = Outcome::new(money(5_000), money(12_000)).unwrap();
    assert_eq!(o.discrepancy(), &w(money(-7_000)));
    assert_eq!(o.status(), InvariantStatus::Violated);
    assert_eq!(
        Outcome::new(money(1), Money::from_minor(1, jpy())),
        Err(Error::CurrencyMismatch)
    );
    assert_eq!(
        Outcome::new(money(i128::MIN), money(1)),
        Err(Error::AmountOverflow)
    );
    // The payload matches the contract's own check of the same amounts.
    let o = Outcome::new(money(24_000), money(12_000)).unwrap();
    assert_eq!(
        o.to_payload(slug("charged-once")),
        InvariantPayload::check(
            slug("charged-once"),
            money(24_000).to_wire(),
            money(12_000).to_wire()
        )
        .unwrap()
    );
}

// ---------------------------------------------------------------- built-ins

/// Contract 1.1 (issue #156): an outcome in counts of a unit, such as a latency.
#[test]
fn a_quantity_outcome_derives_discrepancy_and_status() {
    let unit = slug("milliseconds");
    let ms = |n: i128| Amount::Quantity(Quantity::new(n, unit.clone()));
    let o = Outcome::quantity(500, 0, unit.clone()).unwrap();
    assert_eq!(o.status(), InvariantStatus::Violated);
    assert!(!o.holds());
    assert_eq!((o.measured(), o.expected()), (&ms(500), &ms(0)));
    assert_eq!(o.discrepancy(), &ms(500));
    let o = Outcome::quantity(0, 0, unit.clone()).unwrap();
    assert!(o.holds());
    assert_eq!(
        Outcome::quantity(i128::MIN, 1, unit.clone()),
        Err(Error::AmountOverflow)
    );
    let p = Outcome::quantity(110, 500, unit.clone())
        .unwrap()
        .to_payload(slug("answer-latency"));
    assert_eq!(p.discrepancy, ms(-390));
    assert_eq!(
        p,
        InvariantPayload::check(
            slug("answer-latency"),
            Quantity::new(110, unit.clone()),
            Quantity::new(500, unit)
        )
        .unwrap()
    );
}

#[test]
fn debits_equal_credits_holds_and_violates() {
    let inv = DebitsEqualCredits::new(eur()).unwrap();
    assert_eq!(
        <DebitsEqualCredits as Invariant<Books>>::id(&inv).as_str(),
        "debits-equal-credits"
    );
    let mut books = Books::default();
    assert!(outcome(&inv, &books).holds(), "an empty ledger balances");
    books.post(12_000);
    let o = outcome(&inv, &books);
    assert!(o.holds());
    assert_eq!(o.measured(), &w(money(12_000)));
    // A debit with no matching credit.
    books.postings.push(Posting {
        side: Side::Dr,
        amount: money(500),
    });
    let o = outcome(&inv, &books);
    assert_eq!(o.status(), InvariantStatus::Violated);
    assert_eq!(
        (o.measured(), o.expected()),
        (&w(money(12_500)), &w(money(12_000)))
    );
    assert_eq!(o.discrepancy(), &w(money(500)));
    // Lines in another currency belong to that currency's invariant.
    books.postings.push(Posting {
        side: Side::Cr,
        amount: Money::from_minor(500, jpy()),
    });
    assert_eq!(outcome(&inv, &books).discrepancy(), &w(money(500)));
    let yen = DebitsEqualCredits::with_id(slug("debits-equal-credits-jpy"), jpy());
    assert_eq!(
        outcome(&yen, &books).discrepancy(),
        &w(Money::from_minor(-500, jpy()))
    );
}

#[test]
fn charged_exactly_once_holds_and_violates() {
    let inv = ChargedExactlyOnce::new(eur()).unwrap();
    assert_eq!(
        <ChargedExactlyOnce as Invariant<Books>>::id(&inv).as_str(),
        "charged-once"
    );
    let mut books = Books::default();
    books.requested.push(pay("tr-1", 12_000));
    // Requested but not yet charged: pending, not a double charge.
    let o = outcome(&inv, &books);
    assert!(o.holds());
    assert_eq!((o.measured(), o.expected()), (&w(money(0)), &w(money(0))));
    books.charged.push(pay("tr-1", 12_000));
    let o = outcome(&inv, &books);
    assert!(o.holds());
    assert_eq!(
        (o.measured(), o.expected()),
        (&w(money(12_000)), &w(money(12_000)))
    );
    // Charged twice.
    books.charged.push(pay("tr-1", 12_000));
    let o = outcome(&inv, &books);
    assert_eq!(o.status(), InvariantStatus::Violated);
    assert_eq!(o.measured().value(), 24_000);
    assert_eq!(o.expected().value(), 12_000);
    assert_eq!(o.discrepancy().value(), 12_000);
    assert_eq!(o.measured(), &w(money(24_000)));
}

#[test]
fn an_overcharge_is_never_hidden_by_a_missing_charge() {
    let inv = ChargedExactlyOnce::new(eur()).unwrap();
    let books = Books {
        postings: vec![],
        requested: vec![pay("tr-1", 12_000), pay("tr-2", 12_000)],
        // tr-1 twice, tr-2 never: the totals match, but tr-1 is overcharged.
        charged: vec![pay("tr-1", 12_000), pay("tr-1", 12_000)],
    };
    let o = outcome(&inv, &books);
    assert_eq!(
        (o.measured(), o.expected()),
        (&w(money(24_000)), &w(money(12_000)))
    );
    assert_eq!(o.status(), InvariantStatus::Violated);
}

#[test]
fn a_charge_nobody_asked_for_is_all_overcharge() {
    let inv = ChargedExactlyOnce::new(eur()).unwrap();
    let books = Books {
        postings: vec![],
        requested: vec![],
        charged: vec![pay("tr-9", 700)],
    };
    let o = outcome(&inv, &books);
    assert_eq!((o.measured(), o.expected()), (&w(money(700)), &w(money(0))));
}

// ---------------------------------------------------------------- evaluator

struct Fixed(Slug);

impl Invariant<Books> for Fixed {
    fn id(&self) -> &Slug {
        &self.0
    }
    fn check(&self, _: &Books) -> Result<Outcome, Error> {
        Outcome::new(money(0), money(0))
    }
}

fn fixed(id: &str) -> Box<dyn Invariant<Books>> {
    Box::new(Fixed(slug(id)))
}

#[test]
fn a_model_declares_one_to_four_invariants() {
    assert_eq!(MAX_INVARIANTS, 4);
    assert!(matches!(
        Evaluator::<Books>::new(vec![]),
        Err(Error::InvariantCount)
    ));
    let five: Vec<_> = (0..5).map(|n| fixed(&format!("i{n}"))).collect();
    assert!(matches!(Evaluator::new(five), Err(Error::InvariantCount)));
    let four: Vec<_> = (0..4).map(|n| fixed(&format!("i{n}"))).collect();
    assert_eq!(Evaluator::new(four).unwrap().ids().count(), 4);
    assert!(Evaluator::new(vec![fixed("one")]).is_ok());
    assert!(matches!(
        Evaluator::new(vec![fixed("same"), fixed("other"), fixed("same")]),
        Err(Error::DuplicateId)
    ));
}

#[test]
fn events_on_first_evaluation_and_on_every_change() {
    let mut ev = Evaluator::new(builtins()).unwrap();
    let mut books = Books::default();
    books.requested.push(pay("tr-1", 12_000));
    let ids = |v: &[InvariantPayload]| {
        v.iter()
            .map(|p| p.id.as_str().to_owned())
            .collect::<Vec<_>>()
    };

    // First evaluation: both, holding.
    let first = ev.evaluate(&books).unwrap();
    assert_eq!(first.len(), 2);
    assert!(first.iter().all(|p| p.status == InvariantStatus::Holds));
    assert!(ev.latest().all(|(_, o)| o.is_some()));

    // Nothing changed: nothing to record.
    assert_eq!(ev.evaluate(&books).unwrap(), vec![]);

    // Amounts move while both hold: both are recorded with the new totals.
    books.post(12_000);
    books.charged.push(pay("tr-1", 12_000));
    let moved = ev.evaluate(&books).unwrap();
    assert_eq!(ids(&moved), ["debits-equal-credits", "charged-once"]);
    assert!(moved.iter().all(|p| p.status == InvariantStatus::Holds));
    assert!(
        moved
            .iter()
            .all(|p| p.measured.value() == 12_000 && p.expected.value() == 12_000)
    );

    // Double charge: charged-once turns violated (the ledger moves too, still balanced).
    books.post(12_000);
    books.charged.push(pay("tr-1", 12_000));
    let changed = ev.evaluate(&books).unwrap();
    assert_eq!(ids(&changed), ["debits-equal-credits", "charged-once"]);
    assert_eq!(changed[0].status, InvariantStatus::Holds);
    assert_eq!(changed[1].status, InvariantStatus::Violated);
    assert_eq!(changed[1].discrepancy.value(), 12_000);

    // Still violated, by more: the trace gets the new amounts.
    books.charged.push(pay("tr-1", 12_000));
    let worse = ev.evaluate(&books).unwrap();
    assert_eq!(ids(&worse), ["charged-once"]);
    assert_eq!(worse[0].measured.value(), 36_000);
    assert_eq!(worse[0].discrepancy.value(), 24_000);

    // A second transfer charged once: measured and expected move, the discrepancy does not.
    // The event still carries the current reconciliation pair.
    books.requested.push(pay("tr-2", 5_000));
    books.charged.push(pay("tr-2", 5_000));
    let same_gap = ev.evaluate(&books).unwrap();
    assert_eq!(ids(&same_gap), ["charged-once"]);
    assert_eq!(same_gap[0].status, InvariantStatus::Violated);
    assert_eq!(same_gap[0].measured.value(), 41_000);
    assert_eq!(same_gap[0].expected.value(), 17_000);
    assert_eq!(same_gap[0].discrepancy.value(), 24_000);

    // Refunded back to one charge each, as reversing lines (nothing is deleted): holds again.
    books.charged.push(pay("tr-1", -12_000));
    books.charged.push(pay("tr-1", -12_000));
    let back = ev.evaluate(&books).unwrap();
    assert_eq!(ids(&back), ["charged-once"]);
    assert_eq!(back[0].status, InvariantStatus::Holds);
    assert_eq!(back[0].measured.value(), 17_000);
    assert_eq!(back[0].expected.value(), 17_000);
}

struct Broken(Slug);

impl Invariant<Books> for Broken {
    fn id(&self) -> &Slug {
        &self.0
    }
    fn check(&self, books: &Books) -> Result<Outcome, Error> {
        // Mixes currencies once a yen charge appears: a model defect.
        let total = books
            .charged
            .iter()
            .try_fold(money(0), |acc, p| acc.checked_add(p.amount))?;
        Outcome::new(total, total)
    }
}

#[test]
fn a_failing_check_changes_nothing() {
    let mut ev = Evaluator::new(vec![
        Box::new(DebitsEqualCredits::new(eur()).unwrap()) as Box<dyn Invariant<Books>>,
        Box::new(Broken(slug("custom"))),
    ])
    .unwrap();
    let mut books = Books::default();
    assert_eq!(ev.evaluate(&books).unwrap().len(), 2);
    books.postings.push(Posting {
        side: Side::Dr,
        amount: money(5),
    });
    books.charged.push(Payment {
        transfer: Text::new("tr-1").unwrap(),
        amount: Money::from_minor(5, jpy()),
    });
    assert_eq!(ev.evaluate(&books), Err(Error::CurrencyMismatch));
    // The debits rule still compares against its last recorded outcome.
    books.charged.clear();
    let after = ev.evaluate(&books).unwrap();
    assert_eq!(after.len(), 1);
    assert_eq!(after[0].id.as_str(), "debits-equal-credits");
}

// ---------------------------------------------------------------- in a run

#[derive(Clone, Debug, PartialEq, Eq)]
enum Msg {
    Pay(u32),
}

fn actor(s: &str) -> ActorId {
    ActorId::new(s).unwrap()
}
fn edge(s: &str) -> EdgeId {
    EdgeId::new(s).unwrap()
}

/// A client pays 120.00 EUR once; an API with no idempotency key charges on every
/// delivery. With `duplicate`, the network delivers the request twice.
fn shop(seed: u64, duplicate: bool) -> (Trace, Books) {
    let mut e: Engine<Msg> =
        Engine::new(Config::new(slug("naive-pay"), slug("duplicate"), seed)).unwrap();
    e.declare_actor(actor("client"), slug("client")).unwrap();
    e.declare_actor(actor("api"), slug("service")).unwrap();
    e.declare_actor(actor("ledger"), slug("ledger")).unwrap();
    e.declare_edge(edge("c2a"), actor("client"), actor("api"))
        .unwrap();
    let mut plan = FaultPlan::new();
    if duplicate {
        let mut params = Fields::new();
        params
            .insert(
                slug("after"),
                Value::Quantity(Quantity {
                    qty: 30,
                    unit: slug("milliseconds"),
                }),
            )
            .unwrap();
        plan.push(FaultEcho {
            id: slug("redeliver"),
            kind: slug("duplicate"),
            target: slug("c2a"),
            params: Some(params),
        })
        .unwrap();
    }
    e.install_faults(&plan, &[FaultKind::Duplicate]).unwrap();

    let mut books = Books::default();
    let mut ev = Evaluator::new(builtins()).unwrap();
    books.requested.push(pay("tr-1", 12_000));
    let mut payload = SendPayload::new(MsgId::new("m1").unwrap(), slug("pay"));
    payload.reference = Some(Text::new("tr-1").unwrap());
    payload.amount = Some(money(12_000).to_wire());
    e.send(sim_core::Outgoing {
        actor: actor("client"),
        edge: edge("c2a"),
        payload,
        latency: Duration::from_millis(30).unwrap(),
        on_send: Annotations::NONE,
        on_receive: Annotations::NONE,
        data: Msg::Pay(1),
    })
    .unwrap();
    ev.evaluate_into(&books, &mut e).unwrap();
    while let Some(next) = e.step().unwrap() {
        if let Next::Delivered(d) = next {
            let Msg::Pay(n) = d.data;
            let entry = slug(&format!("e{}", books.charged.len() + 1));
            let group = slug(&format!("post-{entry}"));
            for (side, account) in [(Side::Dr, "customer"), (Side::Cr, "merchant")] {
                e.record(
                    Some(actor("ledger")),
                    Annotations::concurrent(group.clone()),
                    Payload::PostEntry(PostEntryPayload {
                        entry: entry.clone(),
                        transfer: Text::new(&format!("tr-{n}")).unwrap(),
                        account: slug(account),
                        side,
                        amount: money(12_000).to_wire(),
                    }),
                )
                .unwrap();
            }
            books.post(12_000);
            books.charged.push(pay(&format!("tr-{n}"), 12_000));
        }
        ev.evaluate_into(&books, &mut e).unwrap();
    }
    (e.finish().unwrap(), books)
}

fn invariant_events(t: &Trace) -> Vec<(u64, &InvariantPayload)> {
    t.events()
        .iter()
        .filter_map(|e| match &e.payload {
            Payload::Invariant(p) => Some((e.t.as_millis(), p)),
            _ => None,
        })
        .collect()
}

#[test]
fn happy_path_holds_throughout() {
    let (t, _) = shop(7, false);
    let checks = invariant_events(&t);
    // The first evaluation at 0 (nothing charged yet), then the charge at 30 moves both.
    assert_eq!(checks.len(), 4);
    assert!(
        checks
            .iter()
            .all(|(_, p)| p.status == InvariantStatus::Holds)
    );
    assert!(
        checks[..2]
            .iter()
            .all(|(at, p)| *at == 0 && p.measured.value() == 0)
    );
    assert!(
        checks[2..].iter().all(|(at, p)| *at == 30
            && p.measured.value() == 12_000
            && p.expected.value() == 12_000)
    );
}

#[test]
fn a_double_charge_reports_24000_against_12000_minor_eur() {
    let (t, books) = shop(7, true);
    assert_eq!(books.charged.len(), 2);
    let checks = invariant_events(&t);
    // First evaluation at 0, the first charge at 30, the redelivered charge at 60.
    assert_eq!(checks.len(), 6);
    let (at, p) = checks[5];
    assert_eq!(at, 60);
    assert_eq!(p.id.as_str(), "charged-once");
    assert_eq!(p.status, InvariantStatus::Violated);
    assert_eq!(p.measured.value(), 24_000);
    assert_eq!(p.expected.value(), 12_000);
    assert_eq!(p.discrepancy.value(), 12_000);
    assert_eq!(
        p.measured.as_money().map(|m| m.currency.as_str()),
        Some("EUR")
    );
    assert_eq!(
        p.expected.as_money().map(|m| m.currency.as_str()),
        Some("EUR")
    );
    // Both sides were posted twice, so the ledger itself still balances.
    assert!(
        checks
            .iter()
            .filter(|(_, p)| p.id.as_str() == "debits-equal-credits")
            .all(|(_, p)| p.status == InvariantStatus::Holds)
    );
    // The invariant event follows the redelivered receive and its postings.
    let last = t.events().last().unwrap();
    assert!(matches!(last.payload, Payload::Invariant(_)));
}

#[test]
fn evaluation_does_not_touch_time_randomness_or_the_queue() {
    let mut e: Engine<u8> = Engine::new(Config::new(slug("toy"), slug("pure"), 99)).unwrap();
    e.declare_actor(actor("api"), slug("service")).unwrap();
    e.set_timer(actor("api"), Duration::from_millis(5).unwrap(), 0)
        .unwrap();
    let mut ev = Evaluator::new(builtins()).unwrap();
    let mut books = Books::default();
    books.post(10);
    let mut before = e.rng().clone();
    let (now, pending) = (e.now(), e.pending());
    let snapshot = books.clone();
    for _ in 0..3 {
        ev.evaluate_into(&books, &mut e).unwrap();
    }
    assert_eq!((e.now(), e.pending()), (now, pending));
    assert_eq!(e.rng().next_u64(), before.next_u64());
    assert_eq!(books.postings, snapshot.postings);
}

#[test]
fn evaluation_fits_the_run_budget() {
    // A lesson-sized run is tens of events; check a run a few times that, evaluated after
    // every step, against the 50 ms budget (debug build, so the real margin is larger).
    let start = Instant::now();
    let mut ev = Evaluator::new(builtins()).unwrap();
    let mut books = Books::default();
    for n in 0..100 {
        books.requested.push(pay(&format!("tr-{n}"), 1_000));
        books.post(1_000);
        books.charged.push(pay(&format!("tr-{n}"), 1_000));
        ev.evaluate(&books).unwrap();
    }
    assert!(
        start.elapsed().as_millis() < 50,
        "took {:?}",
        start.elapsed()
    );
}

// ---------------------------------------------------------------- a quantity in a run

/// What a test-only latency rule reads: when the request left, when the answer came, and
/// the run's clock, all in milliseconds.
#[derive(Default)]
struct Waiting {
    sent: u64,
    answered: Option<u64>,
    now: u64,
}

/// A test-only invariant (no model declares it): the wait beyond a budget, in milliseconds.
/// It holds while the overrun is zero.
struct WithinBudget {
    id: Slug,
    budget: u64,
    /// Contract 1.2: measure the answer's wait against the budget as an at-most bound,
    /// instead of the overrun against zero.
    at_most: bool,
}

impl Invariant<Waiting> for WithinBudget {
    fn id(&self) -> &Slug {
        &self.id
    }
    fn check(&self, w: &Waiting) -> Result<Outcome, Error> {
        if self.at_most {
            let waited = w.answered.map_or(0, |a| a - w.sent);
            return Outcome::at_most(
                i128::from(waited),
                i128::from(self.budget),
                slug("milliseconds"),
            );
        }
        let waited = w.answered.unwrap_or(w.now) - w.sent;
        let overrun = i128::from(waited.saturating_sub(self.budget));
        Outcome::quantity(overrun, 0, slug("milliseconds"))
    }
}

/// One request whose answer takes `latency` ms, checked against a 100 ms budget after every
/// step of a real engine run.
fn wait_for_answer(latency: u64) -> Trace {
    wait_under(latency, false)
}

/// As `wait_for_answer`, with the rule as an at-most bound when `at_most` is set.
fn wait_under(latency: u64, at_most: bool) -> Trace {
    let mut e: Engine<u8> =
        Engine::new(Config::new(slug("test-latency"), slug("one-call"), 5)).unwrap();
    e.declare_actor(actor("client"), slug("client")).unwrap();
    e.declare_actor(actor("api"), slug("service")).unwrap();
    e.declare_edge(edge("c2a"), actor("client"), actor("api"))
        .unwrap();
    let rule: Box<dyn Invariant<Waiting>> = Box::new(WithinBudget {
        id: slug("test-latency"),
        budget: 100,
        at_most,
    });
    let mut ev = Evaluator::new(vec![rule]).unwrap();
    let mut w = Waiting::default();
    e.send(sim_core::Outgoing {
        actor: actor("client"),
        edge: edge("c2a"),
        payload: SendPayload::new(MsgId::new("m1").unwrap(), slug("get")),
        latency: Duration::from_millis(latency).unwrap(),
        on_send: Annotations::NONE,
        on_receive: Annotations::NONE,
        data: 0,
    })
    .unwrap();
    ev.evaluate_into(&w, &mut e).unwrap();
    while let Some(next) = e.step().unwrap() {
        w.now = e.now().as_millis();
        if matches!(next, Next::Delivered(_)) {
            w.answered = Some(w.now);
        }
        ev.evaluate_into(&w, &mut e).unwrap();
    }
    e.finish().unwrap()
}

/// Contract 1.1 (issue #156): a quantity outcome goes from an invariant's check, through
/// the evaluator and the engine's recorder, into the trace, which then says 1.1.
#[test]
fn a_run_records_a_quantity_invariant_and_says_1_1() {
    let ms = |n: i128| Amount::Quantity(Quantity::new(n, slug("milliseconds")));

    let on_time = wait_for_answer(30);
    assert_eq!(on_time.schema_version(), (1, 1));
    let checks = invariant_events(&on_time);
    assert_eq!(checks.len(), 1, "an unchanged outcome is not repeated");
    let (at, p) = checks[0];
    assert_eq!((at, p.id.as_str()), (0, "test-latency"));
    assert_eq!(p.status, InvariantStatus::Holds);
    assert!(p.is_quantity());
    assert_eq!((&p.measured, &p.expected), (&ms(0), &ms(0)));

    let late = wait_for_answer(130);
    assert_eq!(late.schema_version(), (1, 1));
    let checks = invariant_events(&late);
    assert_eq!(checks.len(), 2);
    let (at, p) = checks[1];
    assert_eq!(at, 130);
    assert_eq!(p.status, InvariantStatus::Violated);
    assert_eq!(
        (&p.measured, &p.expected, &p.discrepancy),
        (&ms(30), &ms(0), &ms(30))
    );
    // The violation follows the late answer's receive.
    let last = late.events().last().unwrap();
    assert!(matches!(last.payload, Payload::Invariant(_)));

    // A run whose invariants are all money still says 1.0.
    let (money_only, _) = shop(7, false);
    assert_eq!(money_only.schema_version(), (1, 0));
}

/// Contract 1.2 (issue #156): an at-most outcome goes through the evaluator and the
/// recorder into the trace, which then says 1.2. The wait is measured against the budget.
#[test]
fn a_run_records_an_at_most_invariant_and_says_1_2() {
    let ms = |n: i128| Amount::Quantity(Quantity::new(n, slug("milliseconds")));

    let on_time = wait_under(30, true);
    assert_eq!(on_time.schema_version(), (1, 2));
    let checks = invariant_events(&on_time);
    assert_eq!(checks.len(), 2);
    let (at, p) = checks[1];
    assert_eq!(at, 30);
    assert_eq!(p.status, InvariantStatus::Holds);
    assert_eq!(p.bound, sim_core::trace::Bound::AtMost);
    assert_eq!(
        (&p.measured, &p.expected, &p.discrepancy),
        (&ms(30), &ms(100), &ms(0))
    );

    let late = wait_under(130, true);
    let checks = invariant_events(&late);
    let (at, p) = checks[1];
    assert_eq!(at, 130);
    assert_eq!(p.status, InvariantStatus::Violated);
    assert_eq!(
        (&p.measured, &p.expected, &p.discrepancy),
        (&ms(130), &ms(100), &ms(30))
    );
}
