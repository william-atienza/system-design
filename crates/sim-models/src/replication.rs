//! Asynchronous and synchronous replication (P1-36, lesson C1): what a customer can lose when the
//! primary database fails, and what the protection costs.
//!
//! # The model
//!
//! The app sends `payments` payments, one every `gap`. The payments service writes each payment
//! to the primary database. The primary sends a copy of each row to one replica. If the primary
//! crashes, the replica takes its place.
//!
//! The `variant` parameter picks the time of the answer:
//!
//! - **`async`** (naive): the primary commits the row and answers at once. It sends the copy
//!   `copy-lag` later. A payment with an answer and no copy is lost if the primary crashes.
//! - **`sync`** (the fix, default): the primary writes the row as `pending` and sends the copy at
//!   once. It answers only after the replica has the row. If the replica does not answer, no
//!   payment gets an answer.
//!
//! The recovery point objective (RPO) is the most data that the business accepts to lose. In
//! `async`, the primary can lose each payment of the last `copy-lag` plus one `latency`. A copy
//! that a fault delays makes this time longer. In `sync`, it loses no payment with an answer.
//!
//! # The copies
//!
//! 1. The primary sends one `copy` at a time, in commit order. The replica writes the row and
//!    answers `ack`. Then the primary sends the next row.
//! 2. With no `ack`, the primary sends the copy again after `retry-after`. The wait doubles each
//!    time. After [`MAX_SENDS`] sends it stops, so that a run ends.
//! 3. The next payment, or the next `post` of a `pending` payment, starts the copies again. It
//!    starts with the oldest row that the replica does not have.
//!
//! # The failover
//!
//! The payments service looks at the primary `failover-after` after a crash:
//!
//! - The primary is up again: it stays the primary, and continues its copies.
//! - The primary is still down: the replica becomes the primary (`standby` to `primary`). The
//!   payments service sends each later `post` to it.
//! - The replica is down too: the service looks again, at most [`MAX_LOOKS`] times.
//!
//! After a failover, the old primary is fenced. It ignores each message, also after a restart, and
//! the new primary ignores a late copy. The new primary has no replica, so it answers after its
//! own commit in the two designs. Lesson G3 has the full failover.
//!
//! # The payment number
//!
//! Each row has a number, `seq`: the next number after the last row of that database. This is a
//! database counter. After a failover in `async`, the new primary can give the number of a lost
//! payment to a different payment. Do not use such a number as an external payment reference.
//!
//! # Actors and edges
//!
//! | Actor | Kind | Role |
//! | --- | --- | --- |
//! | `app` | `client` | The customer app |
//! | `payments` | `service` | The payments service. It also starts the failover |
//! | `primary` | `store` | The primary database; table `payments` |
//! | `replica` | `store` | The replica; table `payments` |
//!
//! | Edge | From | To | Carries |
//! | --- | --- | --- | --- |
//! | `app-to-payments` | `app` | `payments` | `pay` |
//! | `payments-to-app` | `payments` | `app` | `paid` |
//! | `payments-to-primary` | `payments` | `primary` | `post` |
//! | `primary-to-payments` | `primary` | `payments` | `ok` |
//! | `primary-to-replica` | `primary` | `replica` | `copy` |
//! | `replica-to-primary` | `replica` | `primary` | `ack` |
//! | `payments-to-replica` | `payments` | `replica` | `post`, after a failover |
//! | `replica-to-payments` | `replica` | `payments` | `ok`, after a failover |
//!
//! Payment `n` has the reference `pay-n`. A repeated `pay` or `copy` has an `attempt` above 1. A
//! repeated `post` writes nothing and gets the same answer. Each `payments` row stands for one
//! balanced journal entry (lesson B2). The model does not show the entry.
//!
//! # State words and tables
//!
//! - `app`: `idle`, `waiting`, then `done` when each payment has an answer. It changes to `unknown`
//!   when a payment has no answer at `answer-limit` (lesson A2). It can change to `done` later.
//! - `replica`: `standby`, then `primary` after a failover.
//! - `payments`: a `timeout` event when it stops waiting for a crashed primary, just before the
//!   failover. It is `up` again when it gets the next `pay`.
//! - `payments` rows: key the reference; `status`, `amount` and `seq`. `status` is `posted`. In
//!   `sync` it is `pending` on the primary until the replica has the row.
//!
//! # Parameters
//!
//! | Name | Kind | Default | Bounds |
//! | --- | --- | --- | --- |
//! | `variant` | choice | `sync` | `async`, `sync` |
//! | `payments` | quantity, `payments` | 2 | 1 to 4 |
//! | `gap` | quantity, `milliseconds` | 100 | 1 to 60,000 |
//! | `amount` | money | 120.00 EUR | 1 to 10^12 minor units; EUR, PHP, JPY or KWD |
//! | `latency` | quantity, `milliseconds` | 20 | 1 to 60,000; every edge |
//! | `copy-lag` | quantity, `milliseconds` | 150 | 1 to 60,000; `async` only |
//! | `retry-after` | quantity, `milliseconds` | 400 | 1 to 60,000; `pay` and `copy` |
//! | `failover-after` | quantity, `milliseconds` | 200 | 1 to 60,000 |
//! | `answer-limit` | quantity, `milliseconds` | 1,500 | 1 to 60,000 |
//!
//! The app sends a payment again after `retry-after`, and the wait doubles each time. It stops at
//! `answer-limit`, or after [`MAX_SENDS`] sends. A later answer still counts.
//!
//! # Faults
//!
//! `crash-before-commit`, `crash-after-commit`, `dependency-down`, `partition`, `drop`, `delay` and
//! `duplicate`. A crash fault takes effect on `primary` only. Its `nth` counts the new rows of the
//! primary. In `sync`, `crash-after-commit` occurs after the `pending` row and before its copy.
//!
//! The faults that teach:
//!
//! | Fault | `async` | `sync` |
//! | --- | --- | --- |
//! | `crash-after-commit` on `primary`, `nth` 2 | `pay-1` has an answer and is lost | no payment is lost |
//! | `dependency-down` on `replica` | each payment gets its answer | no payment gets an answer |
//!
//! # Invariants
//!
//! - `paid-payment-kept` ("Each payment with an answer is in the database"): `measured` is the
//!   money of the payments that have an answer in the app and a row in the current primary.
//!   `expected` is the money of all the payments that have an answer. A negative discrepancy is the
//!   lost money. A crashed primary still has its rows, so the violation occurs at the failover.
//! - `answer-on-time` ("Each payment has an answer on time"): `measured` is the number of payments
//!   with no answer at `answer-limit`; `expected` is 0.
//!
//! # Markers
//!
//! | Marker | On |
//! | --- | --- |
//! | `start` | the app's first `pay` |
//! | `posted` | the first row on the primary |
//! | `paid` | the first `paid` that the payments service sends |
//! | `copied` | the first row on the replica that comes from a `copy` |
//! | `copy-retried` | the first `copy` with an `attempt` above 1 |
//! | `primary-crashed` | a scene `marker` after a crash of `primary` |
//! | `primary-timeout` | the `timeout` of the payments service that starts the failover |
//! | `promoted` | the change of `replica` to `primary` |
//! | `payment-lost` | a scene `marker` when a payment with an answer is not in the current primary |
//! | `pay-retried` | the first `pay` with an `attempt` above 1 |
//! | `number-reused` | the first row that takes the number of a lost payment |
//! | `answer-late` | the app's first change to `unknown` |
//! | `done` | the app's change to `done` |

use alloc::boxed::Box;
use alloc::collections::BTreeSet;
use alloc::format;
use alloc::string::String;
use alloc::vec;
use alloc::vec::Vec;

use sim_core::fault::CrashPoint;
use sim_core::model::{
    Ctx, Message, Model, ParamKind, ParamSpec, Params, Status, Table, actor, edge,
};
use sim_core::trace::{Actor, Annotations, Edge, Fields, Value};
use sim_core::{
    ActorId, Duration, EdgeId, Error, FaultKind, Invariant, Money, MsgId, Next, Outcome, Slug,
    Text, Time,
};

/// The model's id.
pub const ID: &str = "ledger-replication";

/// `async` or `sync`.
pub const VARIANT: &str = "variant";
/// How many payments the app sends.
pub const PAYMENTS: &str = "payments";
/// Time between two payments.
pub const GAP: &str = "gap";
/// The amount of each payment.
pub const AMOUNT: &str = "amount";
/// One-way latency of every edge.
pub const LATENCY: &str = "latency";
/// Time from a commit to its copy in `async`.
pub const COPY_LAG: &str = "copy-lag";
/// First wait before a `pay` or a `copy` goes out again.
pub const RETRY_AFTER: &str = "retry-after";
/// Time from a crash of the primary to the check that starts the failover.
pub const FAILOVER_AFTER: &str = "failover-after";
/// The longest time that a customer waits for an answer.
pub const ANSWER_LIMIT: &str = "answer-limit";

/// The id of the "Each payment with an answer is in the database" invariant.
pub const PAID_PAYMENT_KEPT: &str = "paid-payment-kept";
/// The id of the "Each payment has an answer on time" invariant.
pub const ANSWER_ON_TIME: &str = "answer-on-time";

/// The most sends of one `pay`, and of one `copy` without a new reason to send it.
pub const MAX_SENDS: u16 = 4;
/// How often the payments service looks for a database that can be the primary after one crash.
pub const MAX_LOOKS: u16 = 10;

/// Every marker the model records, each at most once per run.
pub const MARKERS: &[&str] = &[
    "start",
    "posted",
    "paid",
    "copied",
    "copy-retried",
    "primary-crashed",
    "primary-timeout",
    "promoted",
    "payment-lost",
    "pay-retried",
    "number-reused",
    "answer-late",
    "done",
];

pub(crate) const APP: &str = "app";
pub(crate) const SERVICE: &str = "payments";
pub(crate) const PRIMARY: &str = "primary";
pub(crate) const REPLICA: &str = "replica";

pub(crate) const APP_TO_PAYMENTS: &str = "app-to-payments";
pub(crate) const PAYMENTS_TO_APP: &str = "payments-to-app";
pub(crate) const PAYMENTS_TO_PRIMARY: &str = "payments-to-primary";
pub(crate) const PRIMARY_TO_PAYMENTS: &str = "primary-to-payments";
pub(crate) const PRIMARY_TO_REPLICA: &str = "primary-to-replica";
pub(crate) const REPLICA_TO_PRIMARY: &str = "replica-to-primary";
pub(crate) const PAYMENTS_TO_REPLICA: &str = "payments-to-replica";
pub(crate) const REPLICA_TO_PAYMENTS: &str = "replica-to-payments";

/// Every edge: its id, `from` and `to`. The consistency model has the same layout.
pub(crate) const EDGES: [(&str, &str, &str); 8] = [
    (APP_TO_PAYMENTS, APP, SERVICE),
    (PAYMENTS_TO_APP, SERVICE, APP),
    (PAYMENTS_TO_PRIMARY, SERVICE, PRIMARY),
    (PRIMARY_TO_PAYMENTS, PRIMARY, SERVICE),
    (PRIMARY_TO_REPLICA, PRIMARY, REPLICA),
    (REPLICA_TO_PRIMARY, REPLICA, PRIMARY),
    (PAYMENTS_TO_REPLICA, SERVICE, REPLICA),
    (REPLICA_TO_PAYMENTS, REPLICA, SERVICE),
];

pub(crate) const fn milliseconds(name: &'static str, default: i128) -> ParamSpec {
    ParamSpec {
        name,
        kind: ParamKind::Quantity {
            unit: "milliseconds",
            min: 1,
            max: 60_000,
            default,
        },
    }
}

const PARAMS: &[ParamSpec] = &[
    ParamSpec {
        name: VARIANT,
        kind: ParamKind::Choice {
            options: &["async", "sync"],
            default: "sync",
        },
    },
    ParamSpec {
        name: PAYMENTS,
        // At most four, because a table shows four rows.
        kind: ParamKind::Quantity {
            unit: "payments",
            min: 1,
            max: 4,
            default: 2,
        },
    },
    milliseconds(GAP, 100),
    ParamSpec {
        name: AMOUNT,
        kind: ParamKind::Money {
            currencies: &["EUR", "PHP", "JPY", "KWD"],
            min: 1,
            max: 1_000_000_000_000,
            default: 12_000,
        },
    },
    milliseconds(LATENCY, 20),
    milliseconds(COPY_LAG, 150),
    milliseconds(RETRY_AFTER, 400),
    milliseconds(FAILOVER_AFTER, 200),
    milliseconds(ANSWER_LIMIT, 1_500),
];

const FAULTS: &[FaultKind] = &[
    FaultKind::CrashBeforeCommit,
    FaultKind::CrashAfterCommit,
    FaultKind::DependencyDown,
    FaultKind::Partition,
    FaultKind::Drop,
    FaultKind::Delay,
    FaultKind::Duplicate,
];

/// The replication model (lesson C1).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct LedgerReplication;

/// When the primary answers.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Variant {
    /// After its own commit (naive).
    Async,
    /// After the replica has the row (the fix).
    Sync,
}

/// One of the two databases.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Node {
    /// The primary at the start of the run.
    Primary,
    /// The replica.
    Replica,
}

/// What travels on messages and timers. `payment` and `number` count from 1.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Msg {
    /// The app's timer: send the payment.
    PayDue {
        /// Which payment.
        payment: u32,
        /// Which send is next, from 1.
        attempt: u16,
        /// How long to wait after that send.
        wait: Duration,
    },
    /// The app's timer: `answer-limit` after the first send.
    LimitDue {
        /// Which payment.
        payment: u32,
    },
    /// The app asks for a payment.
    Pay {
        /// Which payment.
        payment: u32,
    },
    /// The payments service writes a payment to a database.
    Post {
        /// Which payment.
        payment: u32,
        /// The database.
        node: Node,
    },
    /// The database has the payment.
    Posted {
        /// Which payment.
        payment: u32,
    },
    /// The payments service answers the app.
    Paid {
        /// Which payment.
        payment: u32,
    },
    /// The primary's timer: send the copy of a row.
    CopyDue {
        /// The number of the row.
        number: u32,
        /// The run of copies that set the timer. A later run makes it stale.
        run: u32,
        /// Which send is next, from 1.
        attempt: u16,
        /// How long to wait after that send.
        wait: Duration,
    },
    /// A row on its way to the replica.
    Copy {
        /// The number of the row.
        number: u32,
        /// Its payment.
        payment: u32,
    },
    /// The replica has the row.
    Copied {
        /// The number of the row.
        number: u32,
    },
    /// The payments service's timer: look at the crashed primary.
    LookDue {
        /// Which look this is, from 1.
        look: u16,
    },
}

/// One row, in commit order. Its number is its place in the log, from 1.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Row {
    payment: u32,
    at: Time,
}

/// One database: the table on the scene, and the same rows in order.
#[derive(Clone, Debug, PartialEq, Eq)]
struct Database {
    table: Table,
    log: Vec<Row>,
}

impl Database {
    fn new(actor: &str) -> Result<Self, Error> {
        Ok(Self {
            table: Table::new(ActorId::new(actor)?, "payments")?,
            log: Vec::new(),
        })
    }

    /// The number of the last row.
    fn last(&self) -> Result<u32, Error> {
        u32::try_from(self.log.len()).map_err(|_| Error::CounterOverflow)
    }

    /// The number of the row for `payment`.
    fn number(&self, payment: u32) -> Option<u32> {
        let index = self.log.iter().position(|r| r.payment == payment)?;
        u32::try_from(index).ok()?.checked_add(1)
    }

    /// The row with `number`.
    fn row(&self, number: u32) -> Option<Row> {
        let index = usize::try_from(number.checked_sub(1)?).ok()?;
        self.log.get(index).copied()
    }
}

/// Everything the actors know.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    variant: Variant,
    payments: u32,
    amount: Money,
    latency: Duration,
    copy_lag: Duration,
    retry_after: Duration,
    failover_after: Duration,
    answer_limit: Duration,
    app: Status,
    /// The payments with an answer in the app.
    answered: BTreeSet<u32>,
    /// The payments that had no answer at the limit.
    late: BTreeSet<u32>,
    /// The database that takes the payments.
    current: Node,
    role: Status,
    /// The payment, the message and the time of each `post` to the primary with no `ok`, in order.
    /// Empty from the time when the payments service stops waiting.
    asked: Vec<(u32, MsgId, Time)>,
    /// The payments service stopped waiting, and got no `pay` since then.
    timed_out: bool,
    primary: Database,
    replica: Database,
    /// How many rows the replica has, as far as the primary knows. Copies go in order.
    acked: u32,
    /// The run of copies that is in progress, if there is one.
    copying: Option<u32>,
    /// Counts the runs of copies.
    runs: u32,
}

impl State {
    /// The design this run used.
    #[must_use]
    pub const fn variant(&self) -> Variant {
        self.variant
    }

    /// The app's state word.
    #[must_use]
    pub fn app_state(&self) -> &str {
        self.app.get()
    }

    /// The database that takes the payments now.
    #[must_use]
    pub const fn current(&self) -> Node {
        self.current
    }

    /// The payments for which the payments service waits for an `ok` of the primary, in order.
    pub fn waits_for(&self) -> impl Iterator<Item = u32> + '_ {
        self.asked.iter().map(|&(payment, _, _)| payment)
    }

    /// `true` if the app has the answer `paid` for `payment`.
    #[must_use]
    pub fn is_answered(&self, payment: u32) -> bool {
        self.answered.contains(&payment)
    }

    /// The number of the row for `payment` in `node`, if it has the row.
    #[must_use]
    pub fn number(&self, node: Node, payment: u32) -> Option<u32> {
        self.database(node).number(payment)
    }

    /// The payments with an answer in the app and no row in the current primary.
    pub fn lost(&self) -> impl Iterator<Item = u32> + '_ {
        self.answered
            .iter()
            .copied()
            .filter(|&p| self.number(self.current, p).is_none())
    }

    const fn database(&self, node: Node) -> &Database {
        match node {
            Node::Primary => &self.primary,
            Node::Replica => &self.replica,
        }
    }

    /// `true` if the current primary can answer for the row with `number`.
    fn is_safe(&self, number: u32) -> bool {
        self.variant == Variant::Async || self.current == Node::Replica || number <= self.acked
    }
}

/// "Each payment with an answer is in the database".
struct PaidPaymentKept {
    id: Slug,
}

impl Invariant<State> for PaidPaymentKept {
    fn id(&self) -> &Slug {
        &self.id
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let mut measured = Money::zero(state.amount.currency());
        let mut expected = measured;
        for &payment in &state.answered {
            expected = expected.checked_add(state.amount)?;
            if state.number(state.current, payment).is_some() {
                measured = measured.checked_add(state.amount)?;
            }
        }
        Outcome::new(measured, expected)
    }
}

/// "Each payment has an answer on time".
struct AnswerOnTime {
    id: Slug,
    unit: Slug,
}

impl Invariant<State> for AnswerOnTime {
    fn id(&self) -> &Slug {
        &self.id
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let late = i128::try_from(state.late.len()).map_err(|_| Error::AmountOverflow)?;
        Outcome::quantity(late, 0, self.unit.clone())
    }
}

fn reference(payment: u32) -> String {
    format!("pay-{payment}")
}

pub(crate) fn word(text: &str) -> Result<Value, Error> {
    Ok(Value::Text(Text::new(text)?))
}

/// The wait after `wait`: two times as long.
pub(crate) fn longer(wait: Duration) -> Result<Duration, Error> {
    Duration::from_millis(wait.as_millis().saturating_mul(2))
}

impl LedgerReplication {
    /// The state before anything happens, from the parameters.
    fn state(params: &Params) -> Result<State, Error> {
        Ok(State {
            variant: if params.choice(VARIANT)? == "async" {
                Variant::Async
            } else {
                Variant::Sync
            },
            payments: u32::try_from(params.quantity(PAYMENTS)?)
                .map_err(|_| Error::AmountOverflow)?,
            amount: params.money(AMOUNT)?,
            latency: params.duration(LATENCY)?,
            copy_lag: params.duration(COPY_LAG)?,
            retry_after: params.duration(RETRY_AFTER)?,
            failover_after: params.duration(FAILOVER_AFTER)?,
            answer_limit: params.duration(ANSWER_LIMIT)?,
            app: Status::new(ActorId::new(APP)?, "idle")?,
            answered: BTreeSet::new(),
            late: BTreeSet::new(),
            current: Node::Primary,
            role: Status::new(ActorId::new(REPLICA)?, "standby")?,
            asked: Vec::new(),
            timed_out: false,
            primary: Database::new(PRIMARY)?,
            replica: Database::new(REPLICA)?,
            acked: 0,
            copying: None,
            runs: 0,
        })
    }

    /// A message about `payment`, with its reference and the amount.
    fn message(
        state: &State,
        (op, edge): (&str, &str),
        payment: u32,
        data: Msg,
    ) -> Result<Message<Msg>, Error> {
        Ok(Message::new(EdgeId::new(edge)?, Slug::new(op)?, data)
            .latency(state.latency)
            .reference(Text::new(&reference(payment))?)
            .amount(state.amount))
    }

    // ---- The app ----

    fn app_pay(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        payment: u32,
        attempt: u16,
        wait: Duration,
    ) -> Result<(), Error> {
        if state.answered.contains(&payment) || state.late.contains(&payment) {
            return Ok(());
        }
        let app = ActorId::new(APP)?;
        let marker = if attempt == 1 {
            if state.late.is_empty() {
                state.app.set(ctx, "waiting", Annotations::NONE)?;
            }
            ctx.set_timer(app.clone(), state.answer_limit, Msg::LimitDue { payment })?;
            ctx.marker("start")?
        } else {
            ctx.marker("pay-retried")?
        };
        let pay = Self::message(
            state,
            ("pay", APP_TO_PAYMENTS),
            payment,
            Msg::Pay { payment },
        )?;
        ctx.send(pay.attempt(attempt).on_send(marker))?;
        if attempt < MAX_SENDS {
            let data = Msg::PayDue {
                payment,
                attempt: attempt.saturating_add(1),
                wait: longer(wait)?,
            };
            ctx.set_timer(app, wait, data)?;
        }
        Ok(())
    }

    fn app_limit(state: &mut State, ctx: &mut Ctx<Msg>, payment: u32) -> Result<(), Error> {
        if state.answered.contains(&payment) {
            return Ok(());
        }
        state.late.insert(payment);
        let marker = ctx.marker("answer-late")?;
        state.app.set(ctx, "unknown", marker)?;
        Ok(())
    }

    fn app_paid(state: &mut State, ctx: &mut Ctx<Msg>, payment: u32) -> Result<(), Error> {
        if !state.answered.insert(payment) {
            return Ok(());
        }
        if (1..=state.payments).all(|p| state.answered.contains(&p)) {
            let marker = ctx.marker("done")?;
            state.app.set(ctx, "done", marker)?;
        }
        Self::mark_lost(state, ctx)
    }

    fn mark_lost(state: &State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        if state.lost().next().is_some() {
            ctx.record_marker(None, "payment-lost")?;
        }
        Ok(())
    }

    // ---- The payments service ----

    fn service_pay(state: &mut State, ctx: &mut Ctx<Msg>, payment: u32) -> Result<(), Error> {
        if state.timed_out {
            state.timed_out = false;
            ctx.state(&ActorId::new(SERVICE)?, "timeout", "up", Annotations::NONE)?;
        }
        let node = state.current;
        let edge = match node {
            Node::Primary => PAYMENTS_TO_PRIMARY,
            Node::Replica => PAYMENTS_TO_REPLICA,
        };
        let data = Msg::Post { payment, node };
        let msg = ctx.send(Self::message(state, ("post", edge), payment, data)?)?;
        if node == Node::Primary {
            state.asked.push((payment, msg, ctx.now()));
        }
        Ok(())
    }

    fn service_answer(state: &mut State, ctx: &mut Ctx<Msg>, payment: u32) -> Result<(), Error> {
        state.asked.retain(|&(p, _, _)| p != payment);
        let marker = ctx.marker("paid")?;
        let paid = Self::message(
            state,
            ("paid", PAYMENTS_TO_APP),
            payment,
            Msg::Paid { payment },
        )?;
        ctx.send(paid.on_send(marker)).map(|_| ())
    }

    /// Looks at the primary after a crash.
    fn look(state: &mut State, ctx: &mut Ctx<Msg>, look: u16) -> Result<(), Error> {
        if state.current == Node::Replica {
            return Ok(());
        }
        if !ctx.is_crashed(&ActorId::new(PRIMARY)?) {
            return Self::start_copies(state, ctx);
        }
        if ctx.is_up(&ActorId::new(REPLICA)?) {
            // The payments service stops waiting for the primary. That is why it changes to the replica.
            let last = state.asked.pop();
            state.asked.clear();
            if let Some((_, msg, at)) = last {
                let marker = ctx.marker("primary-timeout")?;
                let after = ctx.now().since(at)?;
                ctx.timeout(&ActorId::new(SERVICE)?, &msg, after, marker)?;
                state.timed_out = true;
            }
            state.current = Node::Replica;
            let marker = ctx.marker("promoted")?;
            state.role.set(ctx, "primary", marker)?;
            return Self::mark_lost(state, ctx);
        }
        if look < MAX_LOOKS {
            let data = Msg::LookDue {
                look: look.saturating_add(1),
            };
            ctx.set_timer(ActorId::new(SERVICE)?, state.failover_after, data)?;
        }
        Ok(())
    }

    // ---- The databases ----

    /// A commit point of the primary. `true` means it is down.
    fn crashed(state: &mut State, ctx: &mut Ctx<Msg>, point: CrashPoint) -> Result<bool, Error> {
        if !ctx.crash_point(&ActorId::new(PRIMARY)?, point)? {
            return Ok(false);
        }
        ctx.record_marker(None, "primary-crashed")?;
        // The crash clears the memory of the primary: the copies in progress.
        state.copying = None;
        let look = Msg::LookDue { look: 1 };
        ctx.set_timer(ActorId::new(SERVICE)?, state.failover_after, look)?;
        Ok(true)
    }

    /// The database `node` gets a `post`.
    fn post(state: &mut State, ctx: &mut Ctx<Msg>, payment: u32, node: Node) -> Result<(), Error> {
        // The old primary is fenced after a failover.
        if node != state.current {
            return Ok(());
        }
        let is_first = node == Node::Primary;
        let number = if let Some(number) = state.number(node, payment) {
            number
        } else {
            if is_first && Self::crashed(state, ctx, CrashPoint::BeforeCommit)? {
                return Ok(());
            }
            let number = Self::write(state, ctx, node, payment)?;
            if is_first && Self::crashed(state, ctx, CrashPoint::AfterCommit)? {
                return Ok(());
            }
            number
        };
        if state.is_safe(number) {
            Self::answer(state, ctx, payment)?;
        }
        if is_first {
            Self::start_copies(state, ctx)?;
        }
        Ok(())
    }

    /// Writes a new row in `node` and returns its number.
    fn write(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        node: Node,
        payment: u32,
    ) -> Result<u32, Error> {
        let number = state
            .database(node)
            .last()?
            .checked_add(1)
            .ok_or(Error::CounterOverflow)?;
        let marker = match node {
            Node::Primary => ctx.marker("posted")?,
            // The old primary gave this number to a payment that is now lost.
            Node::Replica
                if state
                    .lost()
                    .any(|p| state.number(Node::Primary, p) == Some(number)) =>
            {
                ctx.marker("number-reused")?
            }
            Node::Replica => Annotations::NONE,
        };
        Self::insert(state, ctx, node, payment, number, marker)?;
        Ok(number)
    }

    fn insert(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        node: Node,
        payment: u32,
        number: u32,
        marker: Annotations,
    ) -> Result<(), Error> {
        let status = if node == Node::Replica || state.is_safe(number) {
            "posted"
        } else {
            "pending"
        };
        let mut row = Fields::new();
        row.insert(Slug::new("status")?, word(status)?)?;
        row.insert(Slug::new(AMOUNT)?, Value::Money(state.amount.to_wire()))?;
        row.insert(Slug::new("seq")?, word(&format!("{number}"))?)?;
        let at = ctx.now();
        let database = match node {
            Node::Primary => &mut state.primary,
            Node::Replica => &mut state.replica,
        };
        database
            .table
            .insert(ctx, &reference(payment), row, marker)?;
        database.log.push(Row { payment, at });
        Ok(())
    }

    /// The current primary answers the payments service.
    fn answer(state: &State, ctx: &mut Ctx<Msg>, payment: u32) -> Result<(), Error> {
        let edge = match state.current {
            Node::Primary => PRIMARY_TO_PAYMENTS,
            Node::Replica => REPLICA_TO_PAYMENTS,
        };
        ctx.send(Self::message(
            state,
            ("ok", edge),
            payment,
            Msg::Posted { payment },
        )?)
        .map(|_| ())
    }

    // ---- The copies ----

    /// Starts to send the oldest row that the replica does not have, if no copy is in progress.
    fn start_copies(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        if state.copying.is_some() {
            return Ok(());
        }
        let number = state.acked.checked_add(1).ok_or(Error::CounterOverflow)?;
        let Some(row) = state.primary.row(number) else {
            return Ok(());
        };
        let run = state.runs.checked_add(1).ok_or(Error::CounterOverflow)?;
        state.runs = run;
        state.copying = Some(run);
        let wait = state.retry_after;
        if state.variant == Variant::Sync {
            return Self::send_copy(state, ctx, number, run, 1, wait);
        }
        let due = row.at.checked_add(state.copy_lag)?;
        let after = if due > ctx.now() {
            due.since(ctx.now())?
        } else {
            Duration::ZERO
        };
        let data = Msg::CopyDue {
            number,
            run,
            attempt: 1,
            wait,
        };
        ctx.set_timer(ActorId::new(PRIMARY)?, after, data)
            .map(|_| ())
    }

    fn send_copy(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        number: u32,
        run: u32,
        attempt: u16,
        wait: Duration,
    ) -> Result<(), Error> {
        if state.copying != Some(run) || state.current == Node::Replica {
            return Ok(());
        }
        let Some(Row { payment, .. }) = state.primary.row(number) else {
            return Ok(());
        };
        if attempt > MAX_SENDS {
            state.copying = None;
            return Ok(());
        }
        let marker = if attempt > 1 {
            ctx.marker("copy-retried")?
        } else {
            Annotations::NONE
        };
        let data = Msg::Copy { number, payment };
        let copy = Self::message(state, ("copy", PRIMARY_TO_REPLICA), payment, data)?;
        ctx.send(copy.attempt(attempt).on_send(marker))?;
        let data = Msg::CopyDue {
            number,
            run,
            attempt: attempt.saturating_add(1),
            wait: longer(wait)?,
        };
        ctx.set_timer(ActorId::new(PRIMARY)?, wait, data)
            .map(|_| ())
    }

    /// The replica gets a row.
    fn copy(state: &mut State, ctx: &mut Ctx<Msg>, number: u32, payment: u32) -> Result<(), Error> {
        // After a failover, a late copy from the old primary is refused.
        if state.current == Node::Replica {
            return Ok(());
        }
        if number > state.replica.last()? {
            let marker = ctx.marker("copied")?;
            Self::insert(state, ctx, Node::Replica, payment, number, marker)?;
        }
        let data = Msg::Copied { number };
        ctx.send(Self::message(
            state,
            ("ack", REPLICA_TO_PRIMARY),
            payment,
            data,
        )?)
        .map(|_| ())
    }

    /// The primary learns that the replica has the row with `number`.
    fn copied(state: &mut State, ctx: &mut Ctx<Msg>, number: u32) -> Result<(), Error> {
        if state.current == Node::Replica || state.acked.checked_add(1) != Some(number) {
            return Ok(());
        }
        let Some(Row { payment, .. }) = state.primary.row(number) else {
            return Ok(());
        };
        state.acked = number;
        state.copying = None;
        if state.variant == Variant::Sync {
            state.primary.table.update(
                ctx,
                &reference(payment),
                &[("status", word("posted")?)],
                Annotations::NONE,
            )?;
            Self::answer(state, ctx, payment)?;
        }
        Self::start_copies(state, ctx)
    }
}

impl Model for LedgerReplication {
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

    fn actors(&self, _: &Params) -> Result<Vec<Actor>, Error> {
        Ok(vec![
            actor(APP, "client")?,
            actor(SERVICE, "service")?,
            actor(PRIMARY, "store")?,
            actor(REPLICA, "store")?,
        ])
    }

    fn edges(&self, _: &Params) -> Result<Vec<Edge>, Error> {
        EDGES
            .iter()
            .map(|(id, from, to)| edge(id, from, to))
            .collect()
    }

    fn invariants(&self, _: &Params) -> Result<Vec<Box<dyn Invariant<State>>>, Error> {
        Ok(vec![
            Box::new(PaidPaymentKept {
                id: Slug::new(PAID_PAYMENT_KEPT)?,
            }),
            Box::new(AnswerOnTime {
                id: Slug::new(ANSWER_ON_TIME)?,
                unit: Slug::new("payments")?,
            }),
        ])
    }

    fn init(&self, params: &Params, ctx: &mut Ctx<Msg>) -> Result<State, Error> {
        let state = Self::state(params)?;
        let gap = params.duration(GAP)?.as_millis();
        for payment in 1..=state.payments {
            let after = gap
                .checked_mul(u64::from(payment.saturating_sub(1)))
                .ok_or(Error::TimeOverflow)?;
            ctx.set_timer(
                state.app.actor().clone(),
                Duration::from_millis(after)?,
                Msg::PayDue {
                    payment,
                    attempt: 1,
                    wait: state.retry_after,
                },
            )?;
        }
        Ok(state)
    }

    fn handle(&self, state: &mut State, next: Next<Msg>, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let data = match next {
            Next::Woke(w) => w.data,
            Next::Delivered(d) => d.data,
            // None of `inject-message`, `concurrent-pair` or the rail faults.
            _ => return Ok(()),
        };
        match data {
            Msg::PayDue {
                payment,
                attempt,
                wait,
            } => Self::app_pay(state, ctx, payment, attempt, wait),
            Msg::LimitDue { payment } => Self::app_limit(state, ctx, payment),
            Msg::Pay { payment } => Self::service_pay(state, ctx, payment),
            Msg::Post { payment, node } => Self::post(state, ctx, payment, node),
            Msg::Posted { payment } => Self::service_answer(state, ctx, payment),
            Msg::Paid { payment } => Self::app_paid(state, ctx, payment),
            Msg::CopyDue {
                number,
                run,
                attempt,
                wait,
            } => Self::send_copy(state, ctx, number, run, attempt, wait),
            Msg::Copy { number, payment } => Self::copy(state, ctx, number, payment),
            Msg::Copied { number } => Self::copied(state, ctx, number),
            Msg::LookDue { look } => Self::look(state, ctx, look),
        }
    }
}
