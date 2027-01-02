//! Backpressure and load shedding (P1-101 slice E3, lesson E3): payments arrive faster than a
//! slow core banking ledger can answer. A line with no limit makes each later answer late. A
//! line with a limit refuses at once what does not fit. A sender that the bank owns can wait
//! for room.
//!
//! The runs, their amounts and the markers are in `docs/models/backpressure.md`.
//!
//! # The model
//!
//! The payments service calls the ledger for one request at a time. Each other request waits in
//! a line, in the memory of the service, in arrival order. The app sends `payments` payments and
//! `reads` balance reads, one request each `gap`, the reads first. Each is from a different
//! customer. Our customer makes payment number `ours`, and the app view shows that customer.
//! The payroll job sends `jobs` postings.
//!
//! The app waits `answer-limit` for the answer to a payment. Then the outcome is unknown. The
//! app of our customer sends the payment one more time, with the same idempotency key (lesson
//! B1). When the service has no more work, our customer reads the balance.
//! The app is not in a run with no payment and no read. The payroll job is not in a run with no
//! posting.
//!
//! The `design` parameter picks how the service takes work:
//!
//! - **`no-limit`** (naive): each request goes into the line. The service does work for
//!   customers who do not wait now. The ledger posts each payment one time, by its key.
//! - **`shed`** (default): the line holds `line-limit` requests. The service refuses a request
//!   that does not fit, at once and before a debit, with `try-later` and a wait time. The
//!   payroll job sends each posting one `gap` after the last one.
//! - **`shed-payments-first`**: as `shed`, but a read never takes a place in the line. The
//!   service answers it with the balance that it keeps, and that value has an age (lesson C4).
//! - **`backpressure`**: as `shed`, but the payroll job has at most `line-limit` + 1 postings
//!   with no answer: one at the ledger and a full line. It sends the next posting when an
//!   answer comes. So nothing is refused, and the job takes longer.
//!
//! # Simplifications
//!
//! Only the app of our customer sends again. In a real system, the other late customers do it
//! too, and the line gets longer. No refused sender sends again: the wait time ends after the
//! run. The service has one call to the ledger at a time. The balances of the other customers
//! are one account, `others`. A read of another customer shows the opening balance. The kept
//! balance of the service changes with each debit that it makes, and it starts at `opening`.
//!
//! # Money
//!
//! The ledger is double entry (lesson B2, [`crate::ledger`]). A payment is Dr the wallet of the
//! customer, Cr `merchant`. A posting of the payroll job is Dr `employer`, Cr `staff`. The
//! opening balance of our customer is a posting too, with the transfer `opening`. The opening
//! balances of the other customers are not in the run, so `others` shows the changes only.
//!
//! # Actors and edges
//!
//! | Actor | Kind | Role |
//! | --- | --- | --- |
//! | `app` | `client` | The mobile app of the customers |
//! | `payments` | `service` | The payments service and its line |
//! | `payroll` | `service` | The payroll job, a sender that the bank owns |
//! | `ledger` | `ledger` | The core banking ledger |
//!
//! | Edge | From | To | Carries |
//! | --- | --- | --- | --- |
//! | `app-to-payments` | `app` | `payments` | `pay`, `look` |
//! | `payments-to-app` | `payments` | `app` | `done`, `try-later`, `balance`, `old-balance` |
//! | `payroll-to-payments` | `payroll` | `payments` | `post` |
//! | `payments-to-payroll` | `payments` | `payroll` | `done`, `try-later` |
//! | `payments-to-ledger` | `payments` | `ledger` | `debit`, `post`, `read-balance` |
//! | `ledger-to-payments` | `ledger` | `payments` | `ok`, `balance` |
//!
//! With a limit, the service keeps what it did for each idempotency key. A payment that it took
//! before takes no place in the line: it gets `done` if the ledger posted it, and no answer if it
//! is still in work. A payment that it refused before is refused again. No run of the lesson
//! needs this: it needs a fault `delay`.
//!
//! A `try-later` is an HTTP response with the status 503 and a `Retry-After` header.
//!
//! # State words
//!
//! - `app`, for our customer: `idle`, `waiting`, then `done`, `unknown` or `rejected`.
//! - `payments`: `in-line-1` to `in-line-9`, the requests that wait, or `idle`.
//! - `payroll`: `idle`, `waiting`, then `done` when each posting has its answer.
//! - `ledger`: `up` and `slow`, set by the fault.
//!
//! # Parameters
//!
//! | Name | Kind | Default | Bounds |
//! | --- | --- | --- | --- |
//! | `design` | choice | `shed` | `no-limit`, `shed`, `shed-payments-first`, `backpressure` |
//! | `payments` | quantity, `payments` | 9 | 0 to 9 |
//! | `reads` | quantity, `reads` | 0 | 0 to 9; `payments` + `reads` is 10 or less |
//! | `jobs` | quantity, `postings` | 0 | 0 to 9 |
//! | `ours` | quantity, `payments` | 5 | 1 to 9; more than `payments` is no customer |
//! | `line-limit` | quantity, `requests` | 2 | 1 to 8; not used in `no-limit` |
//! | `opening` | money | 500.00 EUR | 0 to 10^12 minor units; EUR, PHP, JPY or KWD |
//! | `amount` | money | 120.00 EUR | 1 to 10^12 minor units; the currency of `opening` |
//! | `gap` | quantity, `milliseconds` | 12 | 1 to 60,000; from one send to the next |
//! | `answer-limit` | quantity, `milliseconds` | 300 | 1 to 60,000; from the send to the answer |
//! | `retry-after` | quantity, `seconds` | 1 | 1 to 3,600; the wait time of a refusal |
//! | `look-after` | quantity, `milliseconds` | 40 | 0 to 60,000; from the end of the work; 0 is no read |
//! | `app-latency` | quantity, `milliseconds` | 5 | 1 to 60,000; app and job, each way |
//! | `latency` | quantity, `milliseconds` | 20 | 1 to 60,000; service and ledger, each way |
//!
//! # Faults
//!
//! `dependency-slow` on `ledger`, and `delay` on any edge.
//!
//! # Invariants
//!
//! - `refused-moves-nothing` ("A refused request moves no money"): `measured` is the number of
//!   refused requests with a posting; `expected` is 0.
//! - `answer-in-time` ("Each accepted payment has its answer in its time limit"): `measured` is
//!   the number of accepted payments with no answer in `answer-limit`; `expected` is 0.
//! - `line-bounded` ("The line has 2 requests or fewer", the default `line-limit`):
//!   `measured` is how many requests the largest line had above `line-limit`; `expected` is 0.
//!
//! # Markers
//!
//! Each marker is at most one time in a run. The list is in `docs/models/backpressure.md`.

use alloc::boxed::Box;
use alloc::collections::VecDeque;
use alloc::format;
use alloc::string::String;
use alloc::vec::Vec;

use sim_core::content::{Content, Format, Part};
use sim_core::engine::TimerId;
use sim_core::model::{Ctx, Message, Model, ParamKind, ParamSpec, Params, Status, actor, edge};
use sim_core::trace::{Actor, Annotations, Edge};
use sim_core::{
    ActorId, Duration, EdgeId, Error, FaultKind, Invariant, Money, MsgId, Next, Outcome, Slug, Text,
};

use crate::ledger::{AccountSpec, AccountType, Chart, Ledger, Leg};

/// The model's id.
pub const ID: &str = "backpressure";

/// `no-limit`, `shed`, `shed-payments-first` or `backpressure`.
pub const DESIGN: &str = "design";
/// Payments that the app sends.
pub const PAYMENTS: &str = "payments";
/// Balance reads that the app sends, before the payments.
pub const READS: &str = "reads";
/// Postings of the payroll job.
pub const JOBS: &str = "jobs";
/// The number of the payment of our customer.
pub const OURS: &str = "ours";
/// The most requests that wait, in a design with a limit.
pub const LINE_LIMIT: &str = "line-limit";
/// The balance of each wallet at the start.
pub const OPENING: &str = "opening";
/// The amount of each payment and posting.
pub const AMOUNT: &str = "amount";
/// Time from one send to the next.
pub const GAP: &str = "gap";
/// How long the app waits for the answer to a payment.
pub const ANSWER_LIMIT: &str = "answer-limit";
/// The wait time of a refusal, in seconds.
pub const RETRY_AFTER: &str = "retry-after";
/// Time from the end of the work to the last read of our customer.
pub const LOOK_AFTER: &str = "look-after";
/// One-way latency between a sender and the payments service.
pub const APP_LATENCY: &str = "app-latency";
/// One-way latency between the payments service and the ledger.
pub const LATENCY: &str = "latency";

/// The id of the "A refused request moves no money" invariant.
pub const REFUSED_MOVES_NOTHING: &str = "refused-moves-nothing";
/// The id of the "Each accepted payment has its answer in its time limit" invariant.
pub const ANSWER_IN_TIME: &str = "answer-in-time";
/// The id of the "The line has 2 requests or fewer" invariant.
pub const LINE_BOUNDED: &str = "line-bounded";

/// Every marker the model records, each at most once per run.
pub const MARKERS: &[&str] = &[
    "start",
    "our-sent",
    "waits",
    "line-full",
    "refused",
    "read-refused",
    "payment-refused",
    "our-refused",
    "our-refused-shown",
    "old-served",
    "first-answered",
    "our-debit",
    "our-posted",
    "our-answered",
    "our-done",
    "our-timeout",
    "sent-again",
    "gave-up",
    "late-answer",
    "repeated-work",
    "job-waits",
    "job-next",
    "job-done",
    "look-sent",
    "balance-shown",
];

const APP: &str = "app";
const SERVICE: &str = "payments";
const PAYROLL: &str = "payroll";
const LEDGER: &str = "ledger";

const APP_TO_PAYMENTS: &str = "app-to-payments";
const PAYMENTS_TO_APP: &str = "payments-to-app";
const PAYROLL_TO_PAYMENTS: &str = "payroll-to-payments";
const PAYMENTS_TO_PAYROLL: &str = "payments-to-payroll";
const PAYMENTS_TO_LEDGER: &str = "payments-to-ledger";
const LEDGER_TO_PAYMENTS: &str = "ledger-to-payments";

/// Each edge, from and to.
const EDGES: [(&str, &str, &str); 6] = [
    (APP_TO_PAYMENTS, APP, SERVICE),
    (PAYMENTS_TO_APP, SERVICE, APP),
    (PAYROLL_TO_PAYMENTS, PAYROLL, SERVICE),
    (PAYMENTS_TO_PAYROLL, SERVICE, PAYROLL),
    (PAYMENTS_TO_LEDGER, SERVICE, LEDGER),
    (LEDGER_TO_PAYMENTS, LEDGER, SERVICE),
];

const WALLET: &str = "wallet";
const OTHERS: &str = "others";
const EMPLOYER: &str = "employer";
const STAFF: &str = "staff";
const MERCHANT: &str = "merchant";
const BANK_CASH: &str = "bank-cash";
const CHART: &[AccountSpec] = &[
    AccountSpec {
        id: BANK_CASH,
        kind: AccountType::Asset,
    },
    AccountSpec {
        id: WALLET,
        kind: AccountType::Liability,
    },
    AccountSpec {
        id: OTHERS,
        kind: AccountType::Liability,
    },
    AccountSpec {
        id: EMPLOYER,
        kind: AccountType::Liability,
    },
    AccountSpec {
        id: STAFF,
        kind: AccountType::Liability,
    },
    AccountSpec {
        id: MERCHANT,
        kind: AccountType::Liability,
    },
];

const UNIT: &str = "requests";

const fn quantity(
    name: &'static str,
    unit: &'static str,
    min: i128,
    max: i128,
    default: i128,
) -> ParamSpec {
    ParamSpec {
        name,
        kind: ParamKind::Quantity {
            unit,
            min,
            max,
            default,
        },
    }
}

const fn ms(name: &'static str, default: i128) -> ParamSpec {
    quantity(name, "milliseconds", 1, 60_000, default)
}

const fn money(name: &'static str, min: i128, default: i128) -> ParamSpec {
    ParamSpec {
        name,
        kind: ParamKind::Money {
            currencies: &["EUR", "PHP", "JPY", "KWD"],
            min,
            max: 1_000_000_000_000,
            default,
        },
    }
}

const PARAMS: &[ParamSpec] = &[
    ParamSpec {
        name: DESIGN,
        kind: ParamKind::Choice {
            options: &["no-limit", "shed", "shed-payments-first", "backpressure"],
            default: "shed",
        },
    },
    quantity(PAYMENTS, "payments", 0, 9, 9),
    quantity(READS, "reads", 0, 9, 0),
    quantity(JOBS, "postings", 0, 9, 0),
    quantity(OURS, "payments", 1, 9, 5),
    quantity(LINE_LIMIT, UNIT, 1, 8, 2),
    money(OPENING, 0, 50_000),
    money(AMOUNT, 1, 12_000),
    ms(GAP, 12),
    ms(ANSWER_LIMIT, 300),
    quantity(RETRY_AFTER, "seconds", 1, 3_600, 1),
    quantity(LOOK_AFTER, "milliseconds", 0, 60_000, 40),
    ms(APP_LATENCY, 5),
    ms(LATENCY, 20),
];

const FAULTS: &[FaultKind] = &[FaultKind::DependencySlow, FaultKind::Delay];

/// The backpressure and load shedding model (lesson E3).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Backpressure;

/// How the payments service takes work.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Design {
    /// A line with no limit (naive).
    NoLimit,
    /// A line with a limit: refuse what does not fit.
    Shed,
    /// A line with a limit, and no read takes a place in it.
    PaymentsFirst,
    /// A line with a limit, and the payroll job waits for room.
    Backpressure,
}

/// What a request asks for.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    /// A payment of a customer.
    Payment,
    /// A balance read of a customer.
    Read,
    /// A posting of the payroll job.
    Posting,
}

/// What the service did with a request, which it keeps by the idempotency key.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Intake {
    /// The request did not arrive.
    None,
    /// The service works on it, keeps it in line or did its work.
    Accepted,
    /// The service refused it.
    Refused,
}

/// One request. A payment that is sent again is the same request.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Item {
    kind: Kind,
    reference: Text,
    intake: Intake,
    answered: bool,
    posted: bool,
    /// The time limit ended with no answer.
    late: bool,
    /// The attempt that the app of our customer waits for, from 1.
    attempt: u16,
    /// The message of that attempt.
    msg: Option<MsgId>,
    timer: Option<TimerId>,
}

impl Item {
    fn new(kind: Kind, reference: &str) -> Result<Self, Error> {
        Ok(Self {
            kind,
            reference: Text::new(reference)?,
            intake: Intake::None,
            answered: false,
            posted: false,
            late: false,
            attempt: 1,
            msg: None,
            timer: None,
        })
    }

    /// The reference (`pay-5`, `read-1`, `job-1`).
    #[must_use]
    pub fn reference(&self) -> &str {
        self.reference.as_str()
    }

    /// What it asks for.
    #[must_use]
    pub const fn kind(&self) -> Kind {
        self.kind
    }

    /// `true` if the service refused it.
    #[must_use]
    pub fn refused(&self) -> bool {
        self.intake == Intake::Refused
    }

    /// `true` if the ledger posted it.
    #[must_use]
    pub const fn posted(&self) -> bool {
        self.posted
    }

    /// `true` if its time limit ended with no answer.
    #[must_use]
    pub const fn late(&self) -> bool {
        self.late
    }
}

/// A request as it travels: its place in the list and the attempt.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Ticket {
    item: usize,
    attempt: u16,
}

/// What travels on messages and timers.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Msg {
    /// A sender's timer: time to send the request.
    Due(usize),
    /// The request on its way to the payments service.
    Ask(Ticket),
    /// The call to the ledger.
    Call(Ticket),
    /// The answer of the ledger.
    Done(Ticket),
    /// The answer of the service to the sender.
    Reply(Ticket),
    /// The app's time limit for an attempt.
    Deadline(Ticket),
    /// Our customer reads the balance.
    Look,
    /// The read of our customer on its way.
    LookAsk,
    /// The call to the ledger for that read.
    LookCall,
    /// The answer of the ledger for that read.
    LookDone(Money),
    /// The balance on its way to the app.
    Balance,
}

/// One request that the service works on or keeps in line.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Work {
    Request(Ticket),
    Look,
}

/// Everything the actors know.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    design: Design,
    items: Vec<Item>,
    /// The place of the payment of our customer in `items`.
    ours: Option<usize>,
    line_limit: u32,
    amount: Money,
    opening: Money,
    /// The balance of our customer that the service keeps.
    kept: Money,
    answer_limit: Duration,
    retry_after: u64,
    look_after: Duration,
    gap: Duration,
    app_latency: Duration,
    latency: Duration,
    busy: Option<Work>,
    line: VecDeque<Work>,
    largest_line: u32,
    app: Status,
    queue: Status,
    payroll: Status,
    /// The next posting of the job that waits for room.
    next_job: usize,
    books: Ledger,
    look_set: bool,
    late_answers: u32,
    repeated: u32,
}

impl State {
    /// The design this run used.
    #[must_use]
    pub const fn design(&self) -> Design {
        self.design
    }

    /// Every request: the reads, then the payments, then the postings of the job.
    #[must_use]
    pub fn items(&self) -> &[Item] {
        &self.items
    }

    /// The largest number of requests that waited at one time.
    #[must_use]
    pub const fn largest_line(&self) -> u32 {
        self.largest_line
    }

    /// Answers that came to a sender after its time limit.
    #[must_use]
    pub const fn late_answers(&self) -> u32 {
        self.late_answers
    }

    /// Calls to the ledger for a payment that it had posted before.
    #[must_use]
    pub const fn repeated_work(&self) -> u32 {
        self.repeated
    }

    /// The ledger.
    #[must_use]
    pub const fn books(&self) -> &Ledger {
        &self.books
    }

    /// The state word of the app of our customer.
    #[must_use]
    pub fn app_state(&self) -> &str {
        self.app.get()
    }

    fn is_ours(&self, i: usize) -> bool {
        self.ours == Some(i)
    }

    fn item(&self, i: usize) -> Result<&Item, Error> {
        self.items.get(i).ok_or(Error::UnknownRow)
    }

    fn item_mut(&mut self, i: usize) -> Result<&mut Item, Error> {
        self.items.get_mut(i).ok_or(Error::UnknownRow)
    }

    fn count(&self, wanted: impl Fn(&Item) -> bool) -> Result<i128, Error> {
        i128::try_from(self.items.iter().filter(|i| wanted(i)).count())
            .map_err(|_| Error::AmountOverflow)
    }
}

/// One of the three invariants, as a count that must be 0.
struct Promise {
    id: Slug,
    which: Which,
}

#[derive(Clone, Copy)]
enum Which {
    Refused,
    Late,
    Line,
}

impl Invariant<State> for Promise {
    fn id(&self) -> &Slug {
        &self.id
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let measured = match self.which {
            Which::Refused => state.count(|i| i.refused() && i.posted)?,
            Which::Late => state.count(|i| i.late && i.kind == Kind::Payment)?,
            Which::Line => i128::from(state.largest_line.saturating_sub(state.line_limit)),
        };
        Outcome::quantity(measured, 0, Slug::new(UNIT)?)
    }
}

/// Events of one moment at one actor: the player starts them together (MOT-5).
fn together(what: &str, reference: &str, attempt: u16) -> Result<Annotations, Error> {
    Ok(Annotations::concurrent(Slug::new(&format!(
        "{what}-{reference}-{attempt}"
    ))?))
}

/// `note` in the group of `group`.
fn joined(mut note: Annotations, group: &Annotations) -> Annotations {
    note.concurrent.clone_from(&group.concurrent);
    note
}

fn number(params: &Params, name: &str) -> Result<u32, Error> {
    u32::try_from(params.quantity(name)?).map_err(|_| Error::AmountOverflow)
}

fn send(
    ctx: &mut Ctx<Msg>,
    (edge, op, reference): (&str, &str, &Text),
    latency: Duration,
    amount: Option<Money>,
    data: Msg,
    (on_send, on_receive): (Annotations, Annotations),
) -> Result<MsgId, Error> {
    let mut message = Message::new(EdgeId::new(edge)?, Slug::new(op)?, data)
        .latency(latency)
        .reference(reference.clone())
        .on_send(on_send)
        .on_receive(on_receive);
    if let Some(amount) = amount {
        message = message.amount(amount);
    }
    ctx.send(message)
}

impl Backpressure {
    /// The state before anything happens, from the parameters.
    fn state(params: &Params) -> Result<State, Error> {
        let opening = params.money(OPENING)?;
        let amount = params.money(AMOUNT)?;
        if amount.currency() != opening.currency() {
            return Err(Error::CurrencyMismatch);
        }
        let reads = number(params, READS)?;
        let payments = number(params, PAYMENTS)?;
        // The line has room for a one-digit count only.
        if reads.saturating_add(payments) > 10 {
            return Err(Error::TooMany);
        }
        // The reads come first, so the payments of the customers start after them.
        let ours = number(params, OURS)?;
        let ours = (ours <= payments)
            .then(|| reads.saturating_add(ours).checked_sub(1))
            .flatten()
            .and_then(|i| usize::try_from(i).ok());
        let mut items = Vec::new();
        for n in 1..=reads {
            items.push(Item::new(Kind::Read, &format!("read-{n}"))?);
        }
        for n in 1..=payments {
            items.push(Item::new(Kind::Payment, &format!("pay-{n}"))?);
        }
        for n in 1..=number(params, JOBS)? {
            items.push(Item::new(Kind::Posting, &format!("job-{n}"))?);
        }
        Ok(State {
            design: match params.choice(DESIGN)? {
                "no-limit" => Design::NoLimit,
                "shed-payments-first" => Design::PaymentsFirst,
                "backpressure" => Design::Backpressure,
                _ => Design::Shed,
            },
            items,
            ours,
            line_limit: number(params, LINE_LIMIT)?,
            amount,
            opening,
            kept: opening,
            answer_limit: params.duration(ANSWER_LIMIT)?,
            retry_after: u64::from(number(params, RETRY_AFTER)?),
            look_after: params.duration(LOOK_AFTER)?,
            gap: params.duration(GAP)?,
            app_latency: params.duration(APP_LATENCY)?,
            latency: params.duration(LATENCY)?,
            busy: None,
            line: VecDeque::new(),
            largest_line: 0,
            app: Status::new(ActorId::new(APP)?, "idle")?,
            queue: Status::new(ActorId::new(SERVICE)?, "idle")?,
            payroll: Status::new(ActorId::new(PAYROLL)?, "idle")?,
            next_job: 0,
            books: Ledger::new(
                ActorId::new(LEDGER)?,
                Chart::new(CHART, opening.currency())?,
            ),
            look_set: false,
            late_answers: 0,
            repeated: 0,
        })
    }

    /// Posts the opening balance of our customer, and what the employer pays in. The opening
    /// balances of the other customers are not postings of the run: the table shows the changes.
    fn open(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let zero = Money::zero(state.opening.currency());
        let wallet = if state.ours.is_some() {
            state.opening
        } else {
            zero
        };
        let payroll = state
            .items
            .iter()
            .filter(|i| i.kind == Kind::Posting)
            .try_fold(zero, |sum, _| sum.checked_add(state.amount))?;
        for (account, amount) in [(WALLET, wallet), (EMPLOYER, payroll)] {
            if !amount.is_zero() {
                let legs = [
                    Leg::debit(BANK_CASH, amount)?,
                    Leg::credit(account, amount)?,
                ];
                Self::commit(state, ctx, "opening", &legs, Annotations::NONE)?;
            }
        }
        Ok(())
    }

    fn commit(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        reference: &str,
        legs: &[Leg],
        note: Annotations,
    ) -> Result<Slug, Error> {
        // One positive amount and two accounts of the chart in its currency: it balances.
        let balanced = state.books.check(legs).map_err(|_| Error::AmountOverflow)?;
        state.books.commit(ctx, reference, balanced, note)
    }

    /// Sets the timer of each send that does not wait for an answer.
    fn schedule(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let gap = state.gap.as_millis();
        let window = usize::try_from(state.line_limit)
            .map_err(|_| Error::AmountOverflow)?
            .saturating_add(1);
        let (mut asked, mut posted) = (0_u64, 0_u64);
        for (i, item) in state.items.iter().enumerate() {
            let (actor, sent) = match item.kind {
                Kind::Posting => {
                    let waits = state.design == Design::Backpressure
                        && usize::try_from(posted).map_err(|_| Error::AmountOverflow)? >= window;
                    if waits {
                        break;
                    }
                    (PAYROLL, &mut posted)
                }
                _ => (APP, &mut asked),
            };
            let after = gap.checked_mul(*sent).ok_or(Error::TimeOverflow)?;
            *sent = sent.checked_add(1).ok_or(Error::CounterOverflow)?;
            ctx.set_timer(
                ActorId::new(actor)?,
                Duration::from_millis(after)?,
                Msg::Due(i),
            )?;
        }
        // The postings that wait are the last items.
        let jobs = state
            .items
            .iter()
            .filter(|i| i.kind == Kind::Posting)
            .count();
        let waiting =
            jobs.saturating_sub(usize::try_from(posted).map_err(|_| Error::AmountOverflow)?);
        state.next_job = state.items.len().saturating_sub(waiting);
        Ok(())
    }

    /// A sender sends attempt `attempt` of request `i`.
    fn ask(state: &mut State, ctx: &mut Ctx<Msg>, i: usize, attempt: u16) -> Result<(), Error> {
        let item = state.item(i)?;
        let (kind, ours, reference) = (item.kind, state.is_ours(i), item.reference.clone());
        let ticket = Ticket { item: i, attempt };
        let (edge, op, amount) = match kind {
            Kind::Payment => (APP_TO_PAYMENTS, "pay", Some(state.amount)),
            Kind::Read => (APP_TO_PAYMENTS, "look", None),
            Kind::Posting => (PAYROLL_TO_PAYMENTS, "post", Some(state.amount)),
        };
        // The last posting that the job sends before it waits for room.
        let holds = kind == Kind::Posting
            && state.design == Design::Backpressure
            && state.next_job < state.items.len()
            && i.checked_add(1) == Some(state.next_job);
        let note = if attempt > 1 {
            ctx.marker("sent-again")?
        } else if holds {
            ctx.marker("job-waits")?
        } else if ours {
            ctx.marker("our-sent")?
        } else {
            ctx.marker("start")?
        };
        // The app waits from the moment of the send.
        let note = if ours && attempt == 1 {
            let group = together("ask", reference.as_str(), attempt)?;
            state.app.set(ctx, "waiting", joined(note, &group))?;
            group
        } else {
            note
        };
        if kind == Kind::Posting {
            state.payroll.set(ctx, "waiting", Annotations::NONE)?;
        }
        // The service does one thing at the moment of arrival. With a limit, the arrival of our
        // customer plays alone: a payment that it took before can have no reply (`again`).
        let arrives = if ours && state.design != Design::NoLimit {
            Annotations::NONE
        } else {
            together("take", reference.as_str(), attempt)?
        };
        let mut message = Message::new(EdgeId::new(edge)?, Slug::new(op)?, Msg::Ask(ticket))
            .latency(state.app_latency)
            .reference(reference.clone())
            .on_send(note)
            .on_receive(arrives);
        if let Some(amount) = amount {
            message = message.amount(amount);
        }
        if kind == Kind::Payment {
            message = message.key(reference).attempt(attempt);
        }
        let msg = ctx.send(message)?;
        let limit = state.answer_limit;
        let timer = if kind == Kind::Payment {
            Some(ctx.set_timer(ActorId::new(APP)?, limit, Msg::Deadline(ticket))?)
        } else {
            None
        };
        let item = state.item_mut(i)?;
        item.attempt = attempt;
        item.msg = Some(msg);
        item.timer = timer;
        Ok(())
    }

    /// The time limit of an attempt ends with no answer.
    fn deadline(state: &mut State, ctx: &mut Ctx<Msg>, ticket: Ticket) -> Result<(), Error> {
        let item = state.item_mut(ticket.item)?;
        item.late = true;
        item.timer = None;
        let msg = item.msg.clone();
        let ours = state.is_ours(ticket.item);
        if !ours {
            return Ok(());
        }
        let note = ctx.marker(if ticket.attempt == 1 {
            "our-timeout"
        } else {
            "gave-up"
        })?;
        if let Some(msg) = msg {
            ctx.timeout(&ActorId::new(APP)?, &msg, state.answer_limit, note)?;
        }
        state.app.set(ctx, "unknown", Annotations::NONE)?;
        if ticket.attempt == 1 {
            return Self::ask(state, ctx, ticket.item, 2);
        }
        Ok(())
    }

    /// A request arrives: the service starts it, puts it in line or refuses it.
    fn take(state: &mut State, ctx: &mut Ctx<Msg>, work: Work) -> Result<(), Error> {
        let (kind, group) = match work {
            Work::Request(t) if state.is_ours(t.item) && state.design != Design::NoLimit => {
                (Kind::Payment, Annotations::NONE)
            }
            Work::Request(t) => {
                let item = state.item(t.item)?;
                let group = together("take", item.reference.as_str(), t.attempt)?;
                (item.kind, group)
            }
            Work::Look => (Kind::Read, together("take", "balance", 1)?),
        };
        if state.design == Design::PaymentsFirst && kind == Kind::Read {
            return Self::serve_kept(state, ctx, work, &group);
        }
        // With a limit, the service keeps what it did for each key (lesson B1). So it never
        // refuses a payment that it took before, and it never takes one that it refused.
        if state.design != Design::NoLimit
            && let Work::Request(ticket) = work
        {
            let item = state.item(ticket.item)?;
            if item.intake == Intake::Refused {
                return Self::refuse(state, ctx, work, &group);
            }
            if item.intake == Intake::Accepted {
                return Self::again(state, ctx, ticket);
            }
        }
        if state.busy.is_none() {
            Self::accept(state, work)?;
            return Self::start(state, ctx, work, group);
        }
        let waiting = u32::try_from(state.line.len()).map_err(|_| Error::AmountOverflow)?;
        if state.design != Design::NoLimit && waiting >= state.line_limit {
            return Self::refuse(state, ctx, work, &group);
        }
        Self::accept(state, work)?;
        state.line.push_back(work);
        let waiting = waiting.checked_add(1).ok_or(Error::CounterOverflow)?;
        state.largest_line = state.largest_line.max(waiting);
        let note = if waiting == state.line_limit && state.design != Design::NoLimit {
            ctx.marker("line-full")?
        } else {
            ctx.marker("waits")?
        };
        state
            .queue
            .set(ctx, &format!("in-line-{waiting}"), joined(note, &group))
            .map(|_| ())
    }

    fn accept(state: &mut State, work: Work) -> Result<(), Error> {
        if let Work::Request(ticket) = work {
            state.item_mut(ticket.item)?.intake = Intake::Accepted;
        }
        Ok(())
    }

    /// A payment that the service took before comes again. If the ledger posted it, the answer is
    /// `done` again. If not, the first one is still in work, and this one gets no answer.
    fn again(state: &State, ctx: &mut Ctx<Msg>, ticket: Ticket) -> Result<(), Error> {
        let item = state.item(ticket.item)?;
        if !item.posted {
            return Ok(());
        }
        send(
            ctx,
            (PAYMENTS_TO_APP, "done", &item.reference),
            state.app_latency,
            Some(state.amount),
            Msg::Reply(ticket),
            (Annotations::NONE, Annotations::NONE),
        )
        .map(|_| ())
    }

    /// Calls the ledger for `work`, in the group of what made room for it.
    fn start(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        work: Work,
        group: Annotations,
    ) -> Result<(), Error> {
        state.busy = Some(work);
        // The ledger posts at the moment of arrival. It has one call at a time, so the next
        // entry is the one of this call.
        let posts = match work {
            Work::Request(t) => {
                let item = state.item(t.item)?;
                item.kind != Kind::Read && !item.posted
            }
            Work::Look => false,
        };
        let on_receive = if posts {
            let entry = state
                .books
                .entries()
                .checked_add(1)
                .ok_or(Error::CounterOverflow)?;
            Annotations::concurrent(Slug::new(&format!("entry-e{entry}"))?)
        } else {
            Annotations::NONE
        };
        let (op, reference, amount, data) = match work {
            Work::Look => ("read-balance", Text::new("balance")?, None, Msg::LookCall),
            Work::Request(t) => {
                let item = state.item(t.item)?;
                let (op, amount) = match item.kind {
                    Kind::Payment => ("debit", Some(state.amount)),
                    Kind::Posting => ("post", Some(state.amount)),
                    Kind::Read => ("read-balance", None),
                };
                (op, item.reference.clone(), amount, Msg::Call(t))
            }
        };
        let note = match work {
            Work::Request(t) if state.is_ours(t.item) => joined(ctx.marker("our-debit")?, &group),
            _ => group,
        };
        let mut message = Message::new(EdgeId::new(PAYMENTS_TO_LEDGER)?, Slug::new(op)?, data)
            .latency(state.latency)
            .reference(reference.clone())
            .on_send(note)
            .on_receive(on_receive);
        if let Some(amount) = amount {
            message = message.amount(amount);
        }
        if op == "debit" {
            message = message.key(reference);
        }
        ctx.send(message).map(|_| ())
    }

    /// The service refuses a request that does not fit, before a call to the ledger.
    fn refuse(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        work: Work,
        group: &Annotations,
    ) -> Result<(), Error> {
        // The last read of our customer comes when the line is empty, so it is never refused.
        let Work::Request(ticket) = work else {
            return Ok(());
        };
        let ours = state.is_ours(ticket.item);
        let item = state.item_mut(ticket.item)?;
        item.intake = Intake::Refused;
        let (kind, reference) = (item.kind, item.reference.clone());
        let label = match (ours, kind) {
            (true, _) => "our-refused",
            (false, Kind::Read) => "read-refused",
            (false, Kind::Payment) => "payment-refused",
            (false, Kind::Posting) => "refused",
        };
        let note = joined(ctx.marker(label)?, group);
        ctx.record_marker(Some(ActorId::new(SERVICE)?), "refused")?;
        let (edge, amount) = match kind {
            Kind::Posting => (PAYMENTS_TO_PAYROLL, Some(state.amount)),
            Kind::Payment => (PAYMENTS_TO_APP, Some(state.amount)),
            Kind::Read => (PAYMENTS_TO_APP, None),
        };
        let content = Content::new(Format::HttpResponse)
            .with(Part::Line, "status", text("503")?)?
            .with(
                Part::Headers,
                "Retry-After",
                text(&format!("{}", state.retry_after))?,
            )?
            .with(
                Part::Body,
                "reference",
                sim_core::trace::Value::Text(reference.clone()),
            )?;
        let mut message = Message::new(
            EdgeId::new(edge)?,
            Slug::new("try-later")?,
            Msg::Reply(ticket),
        )
        .latency(state.app_latency)
        .reference(reference)
        .content(content)
        .on_send(note);
        if let Some(amount) = amount {
            message = message.amount(amount);
        }
        ctx.send(message).map(|_| ())
    }

    /// Answers a read from the balance that the service keeps.
    fn serve_kept(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        work: Work,
        group: &Annotations,
    ) -> Result<(), Error> {
        let (reference, balance, data) = match work {
            Work::Look => (Text::new("balance")?, state.kept, Msg::Balance),
            Work::Request(t) => {
                let item = state.item(t.item)?;
                (item.reference.clone(), state.opening, Msg::Reply(t))
            }
        };
        let note = ctx.marker(if work == Work::Look {
            "balance-shown"
        } else {
            "old-served"
        })?;
        send(
            ctx,
            (PAYMENTS_TO_APP, "old-balance", &reference),
            state.app_latency,
            Some(balance),
            data,
            (joined(note, group), Annotations::NONE),
        )
        .map(|_| ())
    }

    /// The ledger does the work of a request and answers.
    fn post(state: &mut State, ctx: &mut Ctx<Msg>, ticket: Ticket) -> Result<(), Error> {
        let item = state.item(ticket.item)?;
        let (kind, ours, posted, reference) = (
            item.kind,
            state.is_ours(ticket.item),
            item.posted,
            item.reference.clone(),
        );
        // The reply leaves with the credit line of the entry.
        let mut with_entry = Annotations::NONE;
        let (op, amount) = if kind == Kind::Read {
            ("balance", Some(state.opening))
        } else {
            if posted {
                state.repeated = state
                    .repeated
                    .checked_add(1)
                    .ok_or(Error::CounterOverflow)?;
                ctx.record_marker(Some(ActorId::new(LEDGER)?), "repeated-work")?;
            } else {
                let (debit, credit) = match (kind, ours) {
                    (Kind::Posting, _) => (EMPLOYER, STAFF),
                    (_, true) => (WALLET, MERCHANT),
                    (_, false) => (OTHERS, MERCHANT),
                };
                let note = if ours {
                    ctx.marker("our-posted")?
                } else {
                    Annotations::NONE
                };
                let legs = [
                    Leg::debit(debit, state.amount)?,
                    Leg::credit(credit, state.amount)?,
                ];
                let entry = Self::commit(state, ctx, reference.as_str(), &legs, note)?;
                with_entry = Annotations::concurrent(Slug::new(&format!("entry-{entry}"))?);
                state.item_mut(ticket.item)?.posted = true;
            }
            ("ok", Some(state.amount))
        };
        send(
            ctx,
            (LEDGER_TO_PAYMENTS, op, &reference),
            state.latency,
            amount,
            Msg::Done(ticket),
            (
                with_entry,
                together("next", reference.as_str(), ticket.attempt)?,
            ),
        )
        .map(|_| ())
    }

    /// The ledger reads the balance of our customer for the last read.
    fn read(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let balance = state
            .books
            .balance(WALLET)?
            .unwrap_or_else(|| Money::zero(state.opening.currency()));
        send(
            ctx,
            (LEDGER_TO_PAYMENTS, "balance", &Text::new("balance")?),
            state.latency,
            Some(balance),
            Msg::LookDone(balance),
            (Annotations::NONE, together("next", "balance", 1)?),
        )
        .map(|_| ())
    }

    /// The ledger answered: the service answers the sender.
    fn finish(state: &mut State, ctx: &mut Ctx<Msg>, ticket: Ticket) -> Result<(), Error> {
        let item = state.item(ticket.item)?;
        let (kind, ours, reference) = (
            item.kind,
            state.is_ours(ticket.item),
            item.reference.clone(),
        );
        // The service knows the debit of the first attempt: a second one posts nothing.
        if ours && ticket.attempt == 1 {
            state.kept = state.kept.checked_sub(state.amount)?;
        }
        let (edge, op, amount) = match kind {
            Kind::Payment => (PAYMENTS_TO_APP, "done", state.amount),
            Kind::Read => (PAYMENTS_TO_APP, "balance", state.opening),
            Kind::Posting => (PAYMENTS_TO_PAYROLL, "done", state.amount),
        };
        let note = if ours {
            ctx.marker("our-answered")?
        } else {
            ctx.marker("first-answered")?
        };
        let group = together("next", reference.as_str(), ticket.attempt)?;
        send(
            ctx,
            (edge, op, &reference),
            state.app_latency,
            Some(amount),
            Msg::Reply(ticket),
            (joined(note, &group), Annotations::NONE),
        )?;
        Self::next(state, ctx, group)
    }

    /// The call to the ledger ended: starts the next request in line.
    fn next(state: &mut State, ctx: &mut Ctx<Msg>, group: Annotations) -> Result<(), Error> {
        state.busy = None;
        let Some(work) = state.line.pop_front() else {
            return Ok(());
        };
        let chip = match state.line.len() {
            0 => String::from("idle"),
            waiting => format!("in-line-{waiting}"),
        };
        state.queue.set(ctx, &chip, group.clone())?;
        Self::start(state, ctx, work, group)
    }

    /// An answer arrives at its sender.
    fn receive(state: &mut State, ctx: &mut Ctx<Msg>, ticket: Ticket) -> Result<(), Error> {
        let ours = state.is_ours(ticket.item);
        let item = state.item_mut(ticket.item)?;
        // The app stopped waiting for an attempt before the one that it waits for now, and for
        // each attempt whose time limit ended.
        let late =
            item.kind == Kind::Payment && (ticket.attempt < item.attempt || item.timer.is_none());
        let (kind, refused) = (item.kind, item.refused());
        if late {
            state.late_answers = state
                .late_answers
                .checked_add(1)
                .ok_or(Error::CounterOverflow)?;
            ctx.record_marker(Some(ActorId::new(APP)?), "late-answer")?;
            return Ok(());
        }
        item.answered = true;
        if let Some(timer) = item.timer.take() {
            ctx.cancel_timer(timer)?;
        }
        if ours {
            let (word, note) = if refused {
                ("rejected", ctx.marker("our-refused-shown")?)
            } else {
                ("done", ctx.marker("our-done")?)
            };
            state.app.set(ctx, word, note)?;
        }
        if kind == Kind::Posting {
            Self::room(state, ctx)?;
        }
        Ok(())
    }

    /// The payroll job has an answer: it sends the next posting that waits, or it is done.
    fn room(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        if state.next_job < state.items.len() {
            let i = state.next_job;
            state.next_job = i.checked_add(1).ok_or(Error::CounterOverflow)?;
            ctx.record_marker(Some(ActorId::new(PAYROLL)?), "job-next")?;
            return Self::ask(state, ctx, i, 1);
        }
        let open = state
            .items
            .iter()
            .any(|i| i.kind == Kind::Posting && !i.answered && !i.refused());
        if !open {
            let note = ctx.marker("job-done")?;
            state.payroll.set(ctx, "done", note)?;
        }
        Ok(())
    }

    /// Sets the last read of our customer, when each request is sent and the service has no
    /// more work.
    fn settle(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        if state.look_after == Duration::ZERO
            || state.look_set
            || state.busy.is_some()
            || state.ours.is_none()
            || !state
                .items
                .iter()
                .all(|i| i.answered || i.refused() || i.posted)
        {
            return Ok(());
        }
        state.look_set = true;
        ctx.set_timer(ActorId::new(APP)?, state.look_after, Msg::Look)
            .map(|_| ())
    }

    fn look(state: &State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let note = ctx.marker("look-sent")?;
        send(
            ctx,
            (APP_TO_PAYMENTS, "look", &Text::new("balance")?),
            state.app_latency,
            None,
            Msg::LookAsk,
            (note, together("take", "balance", 1)?),
        )
        .map(|_| ())
    }

    fn show_balance(state: &State, ctx: &mut Ctx<Msg>, balance: Money) -> Result<(), Error> {
        let group = together("next", "balance", 1)?;
        let note = joined(ctx.marker("balance-shown")?, &group);
        send(
            ctx,
            (PAYMENTS_TO_APP, "balance", &Text::new("balance")?),
            state.app_latency,
            Some(balance),
            Msg::Balance,
            (note, Annotations::NONE),
        )
        .map(|_| ())
    }
}

/// A sender with nothing to send is not in the run.
fn takes_part(params: &Params, id: &str) -> Result<bool, Error> {
    Ok(match id {
        APP => params.quantity(PAYMENTS)? > 0 || params.quantity(READS)? > 0,
        PAYROLL => params.quantity(JOBS)? > 0,
        _ => true,
    })
}

fn text(word: &str) -> Result<sim_core::trace::Value, Error> {
    Ok(sim_core::trace::Value::Text(Text::new(word)?))
}

impl Model for Backpressure {
    type State = State;
    type Msg = Msg;

    fn id(&self) -> &str {
        ID
    }

    fn params(&self) -> &[ParamSpec] {
        PARAMS
    }

    fn markers(&self) -> &[&str] {
        MARKERS
    }

    fn supported_faults(&self) -> &[FaultKind] {
        FAULTS
    }

    fn actors(&self, params: &Params) -> Result<Vec<Actor>, Error> {
        let mut all = Vec::new();
        for (id, kind) in [
            (APP, "client"),
            (SERVICE, "service"),
            (PAYROLL, "service"),
            (LEDGER, "ledger"),
        ] {
            if takes_part(params, id)? {
                all.push(actor(id, kind)?);
            }
        }
        Ok(all)
    }

    fn edges(&self, params: &Params) -> Result<Vec<Edge>, Error> {
        let (app, payroll) = (takes_part(params, APP)?, takes_part(params, PAYROLL)?);
        EDGES
            .iter()
            .filter(|(_, from, to)| {
                (app || (*from != APP && *to != APP))
                    && (payroll || (*from != PAYROLL && *to != PAYROLL))
            })
            .map(|(id, from, to)| edge(id, from, to))
            .collect()
    }

    fn invariants(&self, _: &Params) -> Result<Vec<Box<dyn Invariant<State>>>, Error> {
        [
            (REFUSED_MOVES_NOTHING, Which::Refused),
            (ANSWER_IN_TIME, Which::Late),
            (LINE_BOUNDED, Which::Line),
        ]
        .into_iter()
        .map(|(id, which)| {
            Ok(Box::new(Promise {
                id: Slug::new(id)?,
                which,
            }) as Box<dyn Invariant<State>>)
        })
        .collect()
    }

    fn init(&self, params: &Params, ctx: &mut Ctx<Msg>) -> Result<State, Error> {
        let mut state = Self::state(params)?;
        Self::open(&mut state, ctx)?;
        Self::schedule(&mut state, ctx)?;
        Ok(state)
    }

    fn handle(&self, state: &mut State, next: Next<Msg>, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        match next {
            Next::Woke(w) => match w.data {
                Msg::Due(i) => Self::ask(state, ctx, i, 1),
                Msg::Deadline(ticket) => Self::deadline(state, ctx, ticket),
                Msg::Look => Self::look(state, ctx),
                _ => Ok(()),
            },
            Next::Delivered(d) => match d.data {
                Msg::Ask(ticket) => Self::take(state, ctx, Work::Request(ticket)),
                Msg::LookAsk => Self::take(state, ctx, Work::Look),
                Msg::Call(ticket) => Self::post(state, ctx, ticket),
                Msg::LookCall => Self::read(state, ctx),
                Msg::Done(ticket) => {
                    Self::finish(state, ctx, ticket)?;
                    Self::settle(state, ctx)
                }
                Msg::LookDone(balance) => {
                    Self::show_balance(state, ctx, balance)?;
                    Self::next(state, ctx, together("next", "balance", 1)?)
                }
                Msg::Reply(ticket) => {
                    Self::receive(state, ctx, ticket)?;
                    Self::settle(state, ctx)
                }
                _ => Ok(()),
            },
            _ => Ok(()),
        }
    }
}
