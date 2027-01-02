//! Batch cut-off (P1-100 slice D6, lesson D6): each payment needs a business date, and one file
//! pays all the payments of a date. If each service takes the date from its own clock, a late
//! clock puts a payment in no file (MF-28). If the date comes from UTC, a customer pays two times
//! the daily limit in one morning (MF-29). One stored date corrects the two.
//!
//! # The model
//!
//! **1 ms of the run is 1 s of the day.** The days are in June 2027. 0 ms is `start-day` at
//! `start-at`, local time. Two payment services write payments to one table of orders. Other
//! customers use `payments-1`. Our customer uses `payments-2`. At `cut-off`, the end-of-day job
//! writes one row: the file with all the orders of the day that ends.
//!
//! The `date-from` parameter picks who gives the business date of an order:
//!
//! - **`own-clock`** (naive): the service, with its own clock. Before the cut-off it is the local
//!   date. At the cut-off and after it, it is the next day.
//! - **`utc-clock`**: the service, with the UTC date of its own clock. There is no cut-off rule.
//! - **`calendar`** (the fix, default): a row of the business calendar, which the service reads in
//!   the transaction of the order. The job changes that row in the transaction that writes the
//!   file. The instant is the time of the database.
//! - **`none`**: nobody. The order has the instant only, and it is in no file.
//!
//! The daily limit of our customer counts the orders with the same date field. A payment above it
//! gets `refused` and has no row.
//!
//! `payments-1` has the state `processing` from a payment to its order, and then `idle`.
//!
//! A transaction is one handler at one time. The close of a day is one `concurrent` group,
//! `close-14`. If a payment commits at the time of the close, the close is first.
//!
//! # Simplifications
//!
//! No weekend and no holiday. A zone has one offset, with no summer time. There is one date: no
//! booking date, value date or settlement date. The wallet ledger is not in the run: the service
//! keeps the balance. The file is one row of the job. The app has no timer, and no message is
//! lost. The job closes one day, and a run is shorter than a day.
//!
//! # Actors and edges
//!
//! | Actor | Kind | Role |
//! | --- | --- | --- |
//! | `app` | `client` | The app of our customer |
//! | `payments-1` | `service` | The payments of other customers; only if there is one |
//! | `payments-2` | `service` | The payments of our customer |
//! | `calendar` | `store` | Table `calendar`; only with `calendar` |
//! | `orders` | `store` | Table `orders` |
//! | `job` | `store` | Table `files`; only with `end-of-day` = `yes` |
//!
//! | Edge | Carries |
//! | --- | --- |
//! | `app-to-payments-2` | `pay` |
//! | `payments-2-to-app` | `done` or `refused`, then `balance` |
//!
//! The services and the job write the tables in place.
//!
//! # Parameters
//!
//! | Name | Kind | Default | Bounds |
//! | --- | --- | --- | --- |
//! | `date-from` | choice | `calendar` | `own-clock`, `utc-clock`, `calendar`, `none` |
//! | `start-day` | quantity, `day-of-june` | 14 | 3 to 27 |
//! | `start-at` | quantity, `minutes` after 00:00 | 1,015 (16:55) | 0 to 1,439 |
//! | `zone-offset` | quantity, `hours` | 8 | -12 to 14 |
//! | `cut-off` | quantity, `minutes` after 00:00 | 1,020 (17:00) | 1 to 1,439 |
//! | `opening` | money | 500.00 EUR | 1 to 10^12 minor units; EUR, PHP, JPY or KWD |
//! | `amount` | money | 120.00 EUR | 1 to 10^12 minor units; each payment |
//! | `limit` | money | 500.00 EUR | 1 to 10^12 minor units; our customer |
//! | `others-before` | quantity, `payments` | 3 | 0 to 3; at 60, 120 and 180 ms |
//! | `other-after` | choice | `no` | `yes`: one more payment at 480 ms |
//! | `pay-at` | quantity, `milliseconds` | 338 | 1 to 60,000 |
//! | `second-pay-at` | quantity, `milliseconds` | 0 | 0 to 60,000; 0 is no second payment |
//! | `end-of-day` | choice | `yes` | `no`: no job, and nobody changes the calendar |
//! | `latency` | quantity, `milliseconds` | 2 | 1 to 10,000; each edge |
//! | `work` | quantity, `milliseconds` | 2 | 1 to 10,000; from the payment to its commit |
//!
//! The amounts are in one currency, or the run ends with [`Error::CurrencyMismatch`]. A run with
//! more than 4 payments ends with [`Error::TableFull`].
//!
//! # Faults
//!
//! `clock-skew`, for the two services and the job. With `calendar` it changes no row: the date
//! and the instant come from the database, and the job waits for the time of the database.
//!
//! # Invariants
//!
//! - `one-business-date` ("Each payment has exactly one business date"): `measured` is the number
//!   of orders with no date. A row has one field for the date, so it cannot have two.
//! - `closed-day-in-file` ("Each payment of a closed day is in its file"): `measured` is the total
//!   of the files. `expected` is the sum of the orders with the date of a closed day.
//! - `limit-one-day` ("The daily limit counts one business day"): `measured` is the largest sum
//!   that our customer paid in one true business day. `expected` is that sum, or the limit if the
//!   sum is higher. The true day comes from the time of the run, and not from the row.

use alloc::boxed::Box;
use alloc::format;
use alloc::string::String;
use alloc::vec;
use alloc::vec::Vec;

use sim_core::content::{Format, Part};
use sim_core::model::{Ctx, Message, Model, ParamKind, ParamSpec, Params, Table, actor, edge};
use sim_core::trace::{Actor, Annotations, Edge, Fields, Quantity, Value};
use sim_core::{
    ActorId, Content, Duration, EdgeId, Error, FaultKind, Invariant, Money, MsgId, Next, Outcome,
    Slug, Text,
};

/// The model's id.
pub const ID: &str = "batch-cutoff";

/// `own-clock`, `utc-clock`, `calendar` or `none`.
pub const DATE_FROM: &str = "date-from";
/// The day of June 2027 at 0 ms, local time.
pub const START_DAY: &str = "start-day";
/// The local time of day at 0 ms, in minutes after midnight.
pub const START_AT: &str = "start-at";
/// Local time minus UTC, in hours.
pub const ZONE_OFFSET: &str = "zone-offset";
/// The local time of day at which a business date ends, in minutes after midnight.
pub const CUT_OFF: &str = "cut-off";
/// The opening balance of our customer.
pub const OPENING: &str = "opening";
/// The amount of each payment.
pub const AMOUNT: &str = "amount";
/// The daily limit of our customer.
pub const LIMIT: &str = "limit";
/// How many other customers pay before the cut-off.
pub const OTHERS_BEFORE: &str = "others-before";
/// `yes` or `no`: one more customer pays after the cut-off.
pub const OTHER_AFTER: &str = "other-after";
/// The time of the first payment of our customer.
pub const PAY_AT: &str = "pay-at";
/// The time of the second payment of our customer. Zero is no second payment.
pub const SECOND_PAY_AT: &str = "second-pay-at";
/// `yes` or `no`: the end-of-day job is in the run.
pub const END_OF_DAY: &str = "end-of-day";
/// One-way latency of each edge.
pub const LATENCY: &str = "latency";
/// Time from the payment to its commit.
pub const WORK: &str = "work";

/// The id of the "Each payment has exactly one business date" invariant.
pub const ONE_BUSINESS_DATE: &str = "one-business-date";
/// The id of the "Each payment of a closed day is in its file" invariant.
pub const CLOSED_DAY_IN_FILE: &str = "closed-day-in-file";
/// The id of the "The daily limit counts one business day" invariant.
pub const LIMIT_ONE_DAY: &str = "limit-one-day";

/// Every marker the model records, each at most once per run.
pub const MARKERS: &[&str] = &[
    "ready",
    "date-stored",
    "others-paid",
    "day-closed",
    "date-changed",
    "early-pay-sent",
    "pay-sent",
    "order-written",
    "not-in-file",
    "done-sent",
    "refused-sent",
    "balance-sent",
    "second-pay-sent",
    "second-order-written",
    "second-done-sent",
    "second-balance-sent",
    "after-cut-off",
];

const APP: &str = "app";
const PAYMENTS_1: &str = "payments-1";
const PAYMENTS_2: &str = "payments-2";
const CALENDAR: &str = "calendar";
const ORDERS: &str = "orders";
const JOB: &str = "job";

/// Each actor and its kind.
const ACTORS: [(&str, &str); 6] = [
    (APP, "client"),
    (PAYMENTS_1, "service"),
    (PAYMENTS_2, "service"),
    (CALENDAR, "store"),
    (ORDERS, "store"),
    (JOB, "store"),
];

const APP_TO_PAYMENTS: &str = "app-to-payments-2";
const PAYMENTS_TO_APP: &str = "payments-2-to-app";

/// The row of the calendar: the payments in euros.
const CALENDAR_ROW: &str = "EUR";
const BUSINESS_DATE: &str = "business-date";
const INSTANT: &str = "instant";
const PAYMENTS: &str = "payments";

const MINUTE: i64 = 60;
const HOUR: i64 = 3_600;
const DAY: i64 = 86_400;
/// When the other customers pay: before the cut-off, and the one after it.
const OTHERS_AT: [u64; 3] = [60, 120, 180];
const OTHER_AFTER_AT: u64 = 480;

const fn money(name: &'static str, default: i128) -> ParamSpec {
    ParamSpec {
        name,
        kind: ParamKind::Money {
            currencies: &["EUR", "PHP", "JPY", "KWD"],
            min: 1,
            max: 1_000_000_000_000,
            default,
        },
    }
}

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

const fn choice(
    name: &'static str,
    options: &'static [&'static str],
    default: &'static str,
) -> ParamSpec {
    ParamSpec {
        name,
        kind: ParamKind::Choice { options, default },
    }
}

const MS: &str = "milliseconds";

const PARAMS: &[ParamSpec] = &[
    choice(
        DATE_FROM,
        &["own-clock", "utc-clock", "calendar", "none"],
        "calendar",
    ),
    quantity(START_DAY, "day-of-june", 3, 27, 14),
    quantity(START_AT, "minutes", 0, 1_439, 1_015),
    quantity(ZONE_OFFSET, "hours", -12, 14, 8),
    quantity(CUT_OFF, "minutes", 1, 1_439, 1_020),
    money(OPENING, 50_000),
    money(AMOUNT, 12_000),
    money(LIMIT, 50_000),
    quantity(OTHERS_BEFORE, PAYMENTS, 0, 3, 3),
    choice(OTHER_AFTER, &["no", "yes"], "no"),
    quantity(PAY_AT, MS, 1, 60_000, 338),
    quantity(SECOND_PAY_AT, MS, 0, 60_000, 0),
    choice(END_OF_DAY, &["yes", "no"], "yes"),
    quantity(LATENCY, MS, 1, 10_000, 2),
    quantity(WORK, MS, 1, 10_000, 2),
];

/// The model of the batch cut-off (lesson D6).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct BatchCutoff;

/// Who gives the business date of an order.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum DateFrom {
    OwnClock,
    UtcClock,
    Calendar,
    Nobody,
}

/// Whose payment it is.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Payer {
    /// Another customer, before the cut-off.
    Other,
    /// Another customer, after the cut-off.
    Late,
    /// Our customer, the first payment.
    First,
    /// Our customer, the second payment.
    Second,
}

impl Payer {
    const fn is_ours(self) -> bool {
        matches!(self, Self::First | Self::Second)
    }
}

/// One payment: its number, its payer, and the `pay` message if the app sent one.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Payment {
    number: u32,
    payer: Payer,
    request: Option<MsgId>,
}

/// What travels on messages and timers.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Msg {
    /// A timer: this customer pays.
    PayDue(Payer),
    /// `pay` arrives at the service.
    Pay(Payment),
    /// The service's timer: the payment is ready to commit.
    Commit(Payment),
    /// The service answers, directly after the commit.
    Answer(Payment, Box<Answer>),
    /// The answer arrives at the app.
    Answered(bool),
    /// The service's timer: send the balance.
    BalanceDue(Payer),
    /// The balance arrives at the app.
    Balance,
    /// The job's timer.
    CloseDue,
}

/// What the service tells the app about one payment.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Answer {
    /// The order, with its business date and its instant.
    Done(Option<i64>, i64),
    /// The reason.
    Refused(&'static str),
}

/// One order, as the invariants see it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Order {
    ours: bool,
    /// The date in the row: the day of June.
    date: Option<i64>,
    /// The business date from the true time of the commit.
    true_date: i64,
}

/// Everything the actors know. Local times are seconds after 2027-06-01T00:00:00.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    date_from: DateFrom,
    start: i64,
    offset: i64,
    cut_off: i64,
    amount: Money,
    limit: Money,
    balance: Money,
    latency: Duration,
    work: Duration,
    /// The time of the next close, if the job is in the run.
    close_at: i64,
    /// The payments that started.
    started: u32,
    /// The payments of other customers that wait for their commit.
    pending: u32,
    app: &'static str,
    /// The date in the calendar.
    today: i64,
    rows: Vec<Order>,
    /// The day and the total of each file.
    files: Vec<(i64, Money)>,
    orders: Table,
    calendar: Table,
    job: Table,
}

impl State {
    /// The balance of our customer.
    #[must_use]
    pub const fn balance(&self) -> Money {
        self.balance
    }

    /// The business date of each order, as the day of June, in the order of the commits.
    #[must_use]
    pub fn dates(&self) -> Vec<Option<i64>> {
        self.rows.iter().map(|o| o.date).collect()
    }

    /// The state word of the app.
    #[must_use]
    pub const fn app(&self) -> &str {
        self.app
    }

    /// The day and the total of each file.
    #[must_use]
    pub fn files(&self) -> &[(i64, Money)] {
        &self.files
    }

    /// The sum of the orders that `counts` selects.
    fn sum(&self, counts: impl Fn(&Order) -> bool) -> Result<Money, Error> {
        let mut sum = Money::zero(self.amount.currency());
        for _ in self.rows.iter().filter(|o| counts(o)) {
            sum = sum.checked_add(self.amount)?;
        }
        Ok(sum)
    }

    /// The true business date of a local time: the next day from the cut-off on.
    fn business_date(&self, local: i64) -> Result<i64, Error> {
        let today = day(local)?;
        if local.rem_euclid(DAY) >= self.cut_off {
            add(today, 1)
        } else {
            Ok(today)
        }
    }

    /// The true local time.
    fn now(&self, ctx: &Ctx<Msg>) -> Result<i64, Error> {
        let t = i64::try_from(ctx.now().as_millis()).map_err(|_| Error::TimeOverflow)?;
        add(self.start, t)
    }

    /// The local time on the clock of `actor`.
    fn clock(&self, ctx: &Ctx<Msg>, actor: &str) -> Result<i64, Error> {
        add(self.start, ctx.local_millis(&ActorId::new(actor)?)?)
    }

    /// The UTC time of a local time.
    fn utc(&self, local: i64) -> Result<i64, Error> {
        add(local, self.offset.checked_neg().ok_or(Error::TimeOverflow)?)
    }
}

/// "Each payment has exactly one business date".
struct OneBusinessDate(Slug, Slug);

impl Invariant<State> for OneBusinessDate {
    fn id(&self) -> &Slug {
        &self.0
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let none = state.rows.iter().filter(|o| o.date.is_none()).count();
        let none = i128::try_from(none).map_err(|_| Error::CounterOverflow)?;
        Outcome::quantity(none, 0, self.1.clone())
    }
}

/// "Each payment of a closed day is in its file". The discrepancy is the money in no file.
struct ClosedDayInFile(Slug);

impl Invariant<State> for ClosedDayInFile {
    fn id(&self) -> &Slug {
        &self.0
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let closed = |day| state.files.iter().any(|(d, _)| *d == day);
        let mut total = Money::zero(state.amount.currency());
        for (_, file) in &state.files {
            total = total.checked_add(*file)?;
        }
        Outcome::new(total, state.sum(|o| o.date.is_some_and(closed))?)
    }
}

/// "The daily limit counts one business day". The discrepancy is the money above the limit.
struct LimitOneDay(Slug);

impl Invariant<State> for LimitOneDay {
    fn id(&self) -> &Slug {
        &self.0
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let mut most = Money::zero(state.amount.currency());
        for day in state.rows.iter().map(|o| o.true_date) {
            let paid = state.sum(|o| o.ours && o.true_date == day)?;
            if paid.minor() > most.minor() {
                most = paid;
            }
        }
        let allowed = if most.minor() > state.limit.minor() {
            state.limit
        } else {
            most
        };
        Outcome::new(most, allowed)
    }
}

fn add(a: i64, b: i64) -> Result<i64, Error> {
    a.checked_add(b).ok_or(Error::TimeOverflow)
}

/// The day of June of a time.
fn day(t: i64) -> Result<i64, Error> {
    add(t.div_euclid(DAY), 1)
}

/// The parts of a time after midnight: hours, minutes and seconds.
const fn time_of_day(t: i64) -> (i64, i64, i64) {
    let t = t.rem_euclid(DAY);
    (
        t.div_euclid(HOUR),
        t.rem_euclid(HOUR).div_euclid(MINUTE),
        t.rem_euclid(MINUTE),
    )
}

fn text(s: &str) -> Result<Value, Error> {
    Ok(Value::Text(Text::new(s)?))
}

fn date_text(day: i64) -> String {
    format!("2027-06-{day:02}")
}

fn instant_text(utc: i64) -> Result<String, Error> {
    let (h, m, s) = time_of_day(utc);
    Ok(format!("{}T{h:02}:{m:02}:{s:02}Z", date_text(day(utc)?)))
}

fn cash(amount: Money) -> Value {
    Value::Money(amount.to_wire())
}

/// A row with these cells, in this order.
fn row<const N: usize>(cells: [(&str, Value); N]) -> Result<Fields, Error> {
    let mut row = Fields::new();
    for (name, value) in cells {
        row.insert(Slug::new(name)?, value)?;
    }
    Ok(row)
}

/// Sets a timer of `actor`.
fn timer(ctx: &mut Ctx<Msg>, actor: &str, after: Duration, data: Msg) -> Result<(), Error> {
    ctx.set_timer(ActorId::new(actor)?, after, data).map(|_| ())
}

/// `true` if `name` has the option `yes`.
fn yes(params: &Params, name: &str) -> Result<bool, Error> {
    Ok(params.choice(name)? == "yes")
}

fn whole(params: &Params, name: &str) -> Result<i64, Error> {
    i64::try_from(params.quantity(name)?).map_err(|_| Error::TimeOverflow)
}

/// A parameter in `unit`s of seconds.
fn seconds(params: &Params, name: &str, unit: i64) -> Result<i64, Error> {
    whole(params, name)?
        .checked_mul(unit)
        .ok_or(Error::TimeOverflow)
}

/// The marker of our customer's first or second payment.
const fn ours(payer: Payer, first: &'static str, second: &'static str) -> &'static str {
    if matches!(payer, Payer::Second) {
        second
    } else {
        first
    }
}

impl BatchCutoff {
    fn state(params: &Params) -> Result<State, Error> {
        let amount = params.money(AMOUNT)?;
        let (balance, limit) = (params.money(OPENING)?, params.money(LIMIT)?);
        let mut state = State {
            date_from: match params.choice(DATE_FROM)? {
                "own-clock" => DateFrom::OwnClock,
                "utc-clock" => DateFrom::UtcClock,
                "none" => DateFrom::Nobody,
                _ => DateFrom::Calendar,
            },
            start: add(
                add(seconds(params, START_DAY, DAY)?, -DAY)?,
                seconds(params, START_AT, MINUTE)?,
            )?,
            offset: seconds(params, ZONE_OFFSET, HOUR)?,
            cut_off: seconds(params, CUT_OFF, MINUTE)?,
            amount,
            limit,
            balance,
            latency: params.duration(LATENCY)?,
            work: params.duration(WORK)?,
            close_at: 0,
            started: 0,
            pending: 0,
            app: "idle",
            today: 0,
            rows: Vec::new(),
            files: Vec::new(),
            orders: Table::new(ActorId::new(ORDERS)?, ORDERS)?,
            calendar: Table::new(ActorId::new(CALENDAR)?, CALENDAR)?,
            job: Table::new(ActorId::new(JOB)?, "files")?,
        };
        if [balance, limit]
            .iter()
            .any(|m| m.currency() != amount.currency())
        {
            return Err(Error::CurrencyMismatch);
        }
        // The day that is open at 0 ms, and the time at which it ends.
        state.today = state.business_date(state.start)?;
        let before = state.today.checked_sub(1).ok_or(Error::TimeOverflow)?;
        let midnight = before.checked_mul(DAY).ok_or(Error::TimeOverflow)?;
        state.close_at = add(midnight, state.cut_off)?;
        Ok(state)
    }

    fn app_state(state: &mut State, ctx: &mut Ctx<Msg>, to: &'static str) -> Result<(), Error> {
        if state.app != to {
            ctx.state(&ActorId::new(APP)?, state.app, to, Annotations::NONE)?;
            state.app = to;
        }
        Ok(())
    }

    /// A message from the service to the app.
    fn reply(state: &State, op: &str, data: Msg, amount: Money) -> Result<Message<Msg>, Error> {
        Ok(
            Message::new(EdgeId::new(PAYMENTS_TO_APP)?, Slug::new(op)?, data)
                .latency(state.latency)
                .amount(amount),
        )
    }

    // ---- The customers ----

    fn pay(state: &mut State, ctx: &mut Ctx<Msg>, payer: Payer) -> Result<(), Error> {
        let number = state.started.checked_add(1).ok_or(Error::CounterOverflow)?;
        state.started = number;
        let payment = Payment {
            number,
            payer,
            request: None,
        };
        if !payer.is_ours() {
            // The app of another customer is not in the run. The state shows who writes the order.
            if state.pending == 0 {
                let service = ActorId::new(PAYMENTS_1)?;
                ctx.state(&service, "idle", "processing", Annotations::NONE)?;
            }
            state.pending = state.pending.checked_add(1).ok_or(Error::CounterOverflow)?;
            return timer(ctx, PAYMENTS_1, state.work, Msg::Commit(payment));
        }
        // The good day has its own marker, so a comparison of two late payments starts at theirs.
        let wait = state
            .latency
            .as_millis()
            .saturating_add(state.work.as_millis());
        let commit = add(state.now(ctx)?, i64::try_from(wait).unwrap_or(i64::MAX))?;
        let first = if commit < state.close_at {
            "early-pay-sent"
        } else {
            "pay-sent"
        };
        let note = ctx.marker(ours(payer, first, "second-pay-sent"))?;
        let reference = format!("p-{number}");
        let content = Content::new(Format::HttpRequest)
            .with(Part::Line, "method", text("POST")?)?
            .with(Part::Line, "path", text("/payments")?)?
            .with(Part::Body, "amount", cash(state.amount))?
            .with(Part::Body, "payment", text(&reference)?)?;
        let pay = Message::new(
            EdgeId::new(APP_TO_PAYMENTS)?,
            Slug::new("pay")?,
            Msg::Pay(payment),
        )
        .latency(state.latency)
        .reference(Text::new(&reference)?)
        .amount(state.amount)
        .content(content)
        .on_send(note);
        ctx.send(pay)?;
        Self::app_state(state, ctx, "waiting")
    }

    // ---- The payment services ----

    /// Writes the order in one transaction, or refuses it.
    fn commit(state: &mut State, ctx: &mut Ctx<Msg>, payment: Payment) -> Result<(), Error> {
        let payer = payment.payer;
        let now = state.now(ctx)?;
        let service = if payer.is_ours() {
            PAYMENTS_2
        } else {
            PAYMENTS_1
        };
        let clock = match state.date_from {
            DateFrom::Calendar => now,
            _ => state.clock(ctx, service)?,
        };
        let utc = state.utc(clock)?;
        let date = match state.date_from {
            DateFrom::OwnClock => Some(state.business_date(clock)?),
            DateFrom::UtcClock => Some(day(utc)?),
            DateFrom::Calendar => Some(state.today),
            DateFrom::Nobody => None,
        };
        if payer.is_ours() {
            let counted = state.sum(|o| o.ours && o.date == date)?;
            let reason = if counted.checked_add(state.amount)?.minor() > state.limit.minor() {
                Some("daily limit")
            } else if state.amount.minor() > state.balance.minor() {
                Some("low balance")
            } else {
                None
            };
            if let Some(reason) = reason {
                return Self::answer(state, ctx, &payment, &Answer::Refused(reason));
            }
            state.balance = state.balance.checked_sub(state.amount)?;
        }
        let mut note = ctx.marker(match payer {
            Payer::Other => "others-paid",
            Payer::Late => "after-cut-off",
            Payer::First => "order-written",
            Payer::Second => "second-order-written",
        })?;
        let mut cells = row([("amount", cash(state.amount))])?;
        if let Some(date) = date {
            cells.insert(Slug::new(BUSINESS_DATE)?, text(&date_text(date))?)?;
        }
        cells.insert(Slug::new(INSTANT)?, text(&instant_text(utc)?)?)?;
        let key = format!("p-{}", payment.number);
        if !payer.is_ours() {
            state.pending = state.pending.checked_sub(1).ok_or(Error::CounterOverflow)?;
        }
        // The last payment of the service: the row and the state change together.
        let is_last = !payer.is_ours() && state.pending == 0;
        if is_last {
            note.concurrent = Some(Slug::new(&format!("order-{}", payment.number))?);
        }
        let group = note.concurrent.clone();
        state.orders.insert(ctx, &key, cells, note)?;
        if is_last {
            let mut note = Annotations::NONE;
            note.concurrent = group;
            ctx.state(&ActorId::new(service)?, "processing", "idle", note)?;
        }
        let true_date = state.business_date(now)?;
        state.rows.push(Order {
            ours: payer.is_ours(),
            date,
            true_date,
        });
        // A new event at the same time. The engine checks the invariants after each event, so the
        // trace has the result of the commit before the answer.
        let done = Msg::Answer(payment, Box::new(Answer::Done(date, utc)));
        timer(ctx, service, Duration::ZERO, done)
    }

    /// Sends `done` or `refused` to our customer. Each other app is not in the run.
    fn answer(
        state: &State,
        ctx: &mut Ctx<Msg>,
        payment: &Payment,
        answer: &Answer,
    ) -> Result<(), Error> {
        let payer = payment.payer;
        if let Answer::Done(Some(date), _) = answer
            && state.files.iter().any(|(day, _)| day == date)
        {
            ctx.record_marker(Some(ActorId::new(JOB)?), "not-in-file")?;
        }
        if !payer.is_ours() {
            return Ok(());
        }
        let reference = format!("p-{}", payment.number);
        let body = Content::new(Format::HttpResponse)
            .with(Part::Body, "amount", cash(state.amount))?
            .with(Part::Body, "payment", text(&reference)?)?;
        let (op, marker, body) = match answer {
            Answer::Done(date, utc) => {
                let mut body = body.with(Part::Line, "status", text("201")?)?.with(
                    Part::Body,
                    INSTANT,
                    text(&instant_text(*utc)?)?,
                )?;
                if let Some(date) = date {
                    body = body.with(Part::Body, "business_date", text(&date_text(*date))?)?;
                }
                ("done", ours(payer, "done-sent", "second-done-sent"), body)
            }
            Answer::Refused(reason) => (
                "refused",
                "refused-sent",
                body.with(Part::Line, "status", text("422")?)?.with(
                    Part::Body,
                    "reason",
                    text(reason)?,
                )?,
            ),
        };
        let data = Msg::Answered(matches!(answer, Answer::Done(..)));
        let note = ctx.marker(marker)?;
        let mut reply = Self::reply(state, op, data, state.amount)?
            .reference(Text::new(&reference)?)
            .content(body)
            .on_send(note);
        if let Some(request) = &payment.request {
            reply = reply.reply_to(request.clone());
        }
        ctx.send(reply)?;
        timer(ctx, PAYMENTS_2, state.latency, Msg::BalanceDue(payer))
    }

    fn send_balance(state: &State, ctx: &mut Ctx<Msg>, payer: Payer) -> Result<(), Error> {
        let note = ctx.marker(ours(payer, "balance-sent", "second-balance-sent"))?;
        let balance = Self::reply(state, "balance", Msg::Balance, state.balance)?.on_send(note);
        ctx.send(balance).map(|_| ())
    }

    // ---- The end-of-day job ----

    /// The time until the close, on the clock that the job reads.
    fn wait(state: &State, ctx: &Ctx<Msg>) -> Result<Duration, Error> {
        let clock = match state.date_from {
            DateFrom::Calendar => state.now(ctx)?,
            _ => state.clock(ctx, JOB)?,
        };
        let left = state.close_at.saturating_sub(clock).max(0);
        Duration::from_millis(u64::try_from(left).map_err(|_| Error::TimeOverflow)?)
    }

    /// Writes the file of the day that ends. With a calendar, the same transaction changes the
    /// date.
    fn close(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let left = Self::wait(state, ctx)?;
        if left.as_millis() > 0 {
            return timer(ctx, JOB, left, Msg::CloseDue);
        }
        let closed = state.today;
        let group = Slug::new(&format!("close-{closed}"))?;
        let in_group = |mut note: Annotations| {
            note.concurrent = Some(group.clone());
            note
        };
        let total = state.sum(|o| o.date == Some(closed))?;
        let count = state.rows.iter().filter(|o| o.date == Some(closed)).count();
        let count = i128::try_from(count).map_err(|_| Error::CounterOverflow)?;
        let file = row([
            (
                PAYMENTS,
                Value::Quantity(Quantity::new(count, Slug::new(PAYMENTS)?)),
            ),
            ("total", cash(total)),
            (BUSINESS_DATE, text(&date_text(closed))?),
        ])?;
        let note = in_group(ctx.marker("day-closed")?);
        let key = format!("file-{closed}");
        state.job.insert(ctx, &key, file, note)?;
        state.files.push((closed, total));
        state.today = add(closed, 1)?;
        if state.date_from == DateFrom::Calendar {
            let cells = [(BUSINESS_DATE, text(&date_text(state.today))?)];
            let note = in_group(ctx.marker("date-changed")?);
            state.calendar.update(ctx, CALENDAR_ROW, &cells, note)?;
        }
        let job = ActorId::new(JOB)?;
        ctx.state(&job, "waiting", "closed", in_group(Annotations::NONE))
    }
}

impl Model for BatchCutoff {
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
        &[FaultKind::ClockSkew]
    }

    fn actors(&self, params: &Params) -> Result<Vec<Actor>, Error> {
        let others = params.quantity(OTHERS_BEFORE)? > 0 || yes(params, OTHER_AFTER)?;
        let calendar = params.choice(DATE_FROM)? == CALENDAR;
        let job = yes(params, END_OF_DAY)?;
        ACTORS
            .iter()
            .filter(|(id, _)| match *id {
                PAYMENTS_1 => others,
                CALENDAR => calendar,
                JOB => job,
                _ => true,
            })
            .map(|(id, kind)| actor(id, kind))
            .collect()
    }

    fn edges(&self, _: &Params) -> Result<Vec<Edge>, Error> {
        Ok(vec![
            edge(APP_TO_PAYMENTS, APP, PAYMENTS_2)?,
            edge(PAYMENTS_TO_APP, PAYMENTS_2, APP)?,
        ])
    }

    fn invariants(&self, _: &Params) -> Result<Vec<Box<dyn Invariant<State>>>, Error> {
        Ok(vec![
            Box::new(OneBusinessDate(
                Slug::new(ONE_BUSINESS_DATE)?,
                Slug::new(PAYMENTS)?,
            )),
            Box::new(ClosedDayInFile(Slug::new(CLOSED_DAY_IN_FILE)?)),
            Box::new(LimitOneDay(Slug::new(LIMIT_ONE_DAY)?)),
        ])
    }

    fn init(&self, params: &Params, ctx: &mut Ctx<Msg>) -> Result<State, Error> {
        let mut state = Self::state(params)?;
        ctx.record_marker(Some(ActorId::new(APP)?), "ready")?;
        if state.date_from == DateFrom::Calendar {
            let (h, m, _) = time_of_day(state.cut_off);
            let cells = row([
                (BUSINESS_DATE, text(&date_text(state.today))?),
                (CUT_OFF, text(&format!("{h:02}:{m:02}"))?),
            ])?;
            let note = ctx.marker("date-stored")?;
            state.calendar.insert(ctx, CALENDAR_ROW, cells, note)?;
        }
        // The timer of the job is the first one. So at the time of the close, the close is first.
        if yes(params, END_OF_DAY)? {
            let left = Self::wait(&state, ctx)?;
            timer(ctx, JOB, left, Msg::CloseDue)?;
        }
        let others =
            usize::try_from(params.quantity(OTHERS_BEFORE)?).map_err(|_| Error::CounterOverflow)?;
        let mut payers = vec![(params.duration(PAY_AT)?, Payer::First)];
        let second = params.duration(SECOND_PAY_AT)?;
        if second.as_millis() > 0 {
            payers.push((second, Payer::Second));
        }
        for at in OTHERS_AT.into_iter().take(others) {
            payers.push((Duration::from_millis(at)?, Payer::Other));
        }
        if yes(params, OTHER_AFTER)? {
            payers.push((Duration::from_millis(OTHER_AFTER_AT)?, Payer::Late));
        }
        if payers.len() > sim_core::model::MAX_VISIBLE_ROWS {
            return Err(Error::TableFull);
        }
        for (at, payer) in payers {
            let actor = if payer.is_ours() { APP } else { PAYMENTS_1 };
            timer(ctx, actor, at, Msg::PayDue(payer))?;
        }
        Ok(state)
    }

    fn handle(&self, state: &mut State, next: Next<Msg>, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let (data, msg) = match next {
            Next::Woke(w) => (w.data, None),
            Next::Delivered(d) => (d.data, Some(d.msg)),
            // The model declares no fault that makes a message or a step.
            _ => return Ok(()),
        };
        match data {
            Msg::PayDue(payer) => Self::pay(state, ctx, payer),
            Msg::Pay(mut payment) => {
                payment.request = msg;
                timer(ctx, PAYMENTS_2, state.work, Msg::Commit(payment))
            }
            Msg::Commit(payment) => Self::commit(state, ctx, payment),
            Msg::Answer(payment, answer) => Self::answer(state, ctx, &payment, &answer),
            Msg::Answered(done) => {
                Self::app_state(state, ctx, if done { "done" } else { "failed" })
            }
            Msg::BalanceDue(payer) => Self::send_balance(state, ctx, payer),
            Msg::Balance => Ok(()),
            Msg::CloseDue => Self::close(state, ctx),
        }
    }
}
