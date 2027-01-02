//! Queue versus log (P1-100 slice D2, lesson D2): two workers read the events of the payments
//! service. A queue loses the order of two postings of one account (MF-27). A log with the
//! account as its key keeps it. A message that no worker can read goes to a dead-letter store,
//! and its money stays counted (MF-26).
//!
//! # The model
//!
//! The payments service publishes one event for each payment, and one for the reversal of
//! payment 1. A worker reads an event, works for `work`, posts it in the ledger and confirms it.
//!
//! - **`queue`**: the workers compete. The broker gives the oldest waiting message to a worker
//!   that is free. A message that a worker holds is not visible to the other worker. With no
//!   confirmation in `redeliver-after` (the **visibility timeout**), the message is visible
//!   again and the broker counts one more delivery. Each worker holds one message at a time.
//! - **`log`** (default): the topic has two partitions. The workers are one **consumer group**:
//!   each partition has one owner, `worker-1` for partition 0 and `worker-2` for partition 1. The
//!   owner reads a partition in offset order and commits its offset after each record. So the
//!   next record waits for the one before it. An event stays in the log after it is read.
//!
//! The `key` parameter picks the partition of an event: its `account`, or the `event` itself.
//! With the event as the key, the payment and its reversal are in different partitions. A real
//! log takes a hash of the key. This model gives accounts, or events, to the partitions in turn.
//!
//! # Too early
//!
//! A worker that gets the reversal finds no payment to reverse, if the payment is not posted.
//! `early-reversal` picks what it does:
//!
//! - `ignore` (naive, default): it confirms the event and posts nothing. The payment posts later
//!   and nothing reverses it.
//! - `retry`: it does not confirm the event. The broker delivers it again after
//!   `redeliver-after`. The order does not matter then, but the reversal is late.
//!
//! # A message that no worker can read
//!
//! With `poison` = `first`, no worker can read the event of payment 1. It is not confirmed, so it
//! comes back. After `max-deliveries` deliveries, `at-limit` picks the end:
//!
//! - `dead-letter` (default): it moves to the dead-letter store, with its amount.
//! - `discard`: it is gone. The payment never posts, and no error remains.
//!
//! In a queue the broker counts the deliveries and moves the message. In a log the broker counts
//! nothing: the worker writes the record to a dead-letter topic (`dead`), or goes past it
//! (`skip`). Until then, each later record of that partition waits. Other partitions go on.
//!
//! The limit is in use only if a worker can refuse an event: `poison` = `first` or
//! `early-reversal` = `retry`. Any other run has no limit and no dead-letter store.
//!
//! # Delivery and crashes
//!
//! Delivery is at least once in both designs. The ledger holds each event one time: a worker
//! that gets a posted event again only confirms it (lesson D4).
//!
//! A worker that crashes confirms nothing. In a queue its message is visible again after
//! `redeliver-after`. In a log, the partition goes to the other worker after the same time (the
//! session timeout of the group), which starts at the last committed offset.
//!
//! The payments service sends one event at a time and sends it again until the broker has it. The
//! broker ignores a repeated publish. A log does this for a producer with sequence numbers; many
//! queues do not. Lesson D1 is about a lost event.
//!
//! Simplifications: the broker sends events, and a real worker asks for them. A real log worker
//! tries a record again by itself. The group has no rebalance when a worker comes back.
//!
//! # Actors and edges
//!
//! | Actor | Kind | Role |
//! | --- | --- | --- |
//! | `payments` | `service` | Publishes the events |
//! | `broker` | `queue` | The queue, table `messages`, or the log, table `records` |
//! | `worker-1`, `worker-2` | `service` | Read the events and post them |
//! | `ledger` | `ledger` | Dr the wallet of the payer, Cr `merchant`; a reversal is the opposite |
//! | `dead-letters` | `store` | Table `dead-letters`; only if a limit is in use with `dead-letter` |
//!
//! | Edge | From | To | Carries |
//! | --- | --- | --- | --- |
//! | `payments-to-broker` | `payments` | `broker` | `pay`, `reverse` |
//! | `broker-to-payments` | `broker` | `payments` | `ack` |
//! | `broker-to-worker-1` | `broker` | `worker-1` | `pay`, `reverse` |
//! | `worker-1-to-broker` | `worker-1` | `broker` | `ack` (queue); `commit`, `dead`, `skip` (log) |
//! | `broker-to-worker-2` | `broker` | `worker-2` | `pay`, `reverse` |
//! | `worker-2-to-broker` | `worker-2` | `broker` | as `worker-1-to-broker` |
//! | `broker-to-dead-letters` | `broker` | `dead-letters` | `dead` |
//!
//! The workers write the ledger in place, so it has no edge.
//!
//! The event of payment 1 is `p1` with the reference `pay-1`, and its reversal is `r1` with
//! `rev-1`. The `key` of a message is the event ID. In a log with `key` = `account` it is the
//! account, because that is the key of the record: `w-a` for `wallet-a`. A packet shows four
//! characters of its key.
//!
//! # Tables
//!
//! - `messages` (a queue) or `records` (a log): key the event ID. It has only what a real broker keeps, so it has no status.
//!   A queue shows `sent`, how many times the broker sent the event to a worker. `sent` changes to
//!   `deleted` when the queue deletes the message: a worker confirmed it, it is in the dead-letter
//!   store, or it is discarded. The trace contract has no row delete.
//!   A log shows `partition` and `offset`. Both numbers start at 0 and are text,
//!   not counts. A record does not change: no delivery and no commit changes its row.
//! - `dead-letters`: key the event ID, with `amount` and `sent`.
//!
//! # Parameters
//!
//! | Name | Kind | Default | Bounds |
//! | --- | --- | --- | --- |
//! | `design` | choice | `log` | `queue`, `log` |
//! | `key` | choice | `account` | `account`, `event`; `log` only |
//! | `payments` | quantity, `payments` | 1 | 1 to 3; each from its own account |
//! | `reversal` | choice | `yes` | `yes`, `no`: publish the reversal of payment 1 after it |
//! | `early-reversal` | choice | `ignore` | `ignore`, `retry` |
//! | `poison` | choice | `none` | `none`, `first` |
//! | `at-limit` | choice | `dead-letter` | `dead-letter`, `discard` |
//! | `max-deliveries` | quantity, `deliveries` | 3 | 1 to 8 |
//! | `gap` | quantity, `milliseconds` | 60 | 1 to 60,000; between two events |
//! | `amount` | money | 120.00 EUR | 1 to 10^12 minor units; EUR, PHP, JPY or KWD |
//! | `latency` | quantity, `milliseconds` | 20 | 1 to 60,000; every edge |
//! | `work` | quantity, `milliseconds` | 40 | 1 to 60,000; from the receipt to the posting |
//! | `redeliver-after` | quantity, `milliseconds` | 500 | 1 to 60,000 |
//!
//! A `redeliver-after` shorter than `work` plus two times `latency` delivers events that are
//! still in progress. That is legal, and gives a second delivery with no fault.
//!
//! # Faults
//!
//! `drop`, `duplicate`, `delay`, `crash-before-commit` and `crash-after-commit`. A crash fault
//! takes effect on a worker: `nth` counts the events that the worker applies.
//!
//! The fault that teaches is `delay` on `broker-to-worker-1`: the payment is late at one worker,
//! and the reversal is on time at the other.
//!
//! # Invariants
//!
//! - `account-order` ("Postings of one account in the wrong order"): `measured` is the number of
//!   events that a worker finished before an earlier event of the same account; `expected` is 0.
//! - `event-money-counted` ("Each published amount is posted, waiting or in dead letters"):
//!   `measured` is the sum of those events; `expected` is the sum of every event that the broker
//!   accepted. An ignored reversal and a discarded message are missing from `measured`.
//!
//! # Markers
//!
//! | Marker | On |
//! | --- | --- |
//! | `published` | the first event to the broker |
//! | `delivered` | the first event to a worker |
//! | `waits-behind` | the first log row that must wait for an earlier record of its partition |
//! | `payment-posted` | the first line of the first payment |
//! | `reversal-posted` | the first line of the reversal |
//! | `reversal-ignored` | a scene `marker`: a worker drops the reversal of an unknown payment |
//! | `reversal-early` | the worker, when it changes to `failed` because the reversal is too early |
//! | `read-failed` | the worker, when it first changes to `failed` because it cannot read |
//! | `redelivered` | the first event that the broker delivers again |
//! | `worker-crashed` | a scene `marker` after a worker crashes |
//! | `partition-moved` | a scene `marker`: the other worker gets the partition |
//! | `dead-lettered` | the first row of the dead-letter store |
//! | `discarded` | the first event that is gone at its limit: its row in a queue, the `skip` in a log |
//! | `done` | a scene `marker` after the last event is finished |

use alloc::boxed::Box;
use alloc::format;
use alloc::string::String;
use alloc::vec;
use alloc::vec::Vec;

use sim_core::fault::{CrashPoint, MAX_FAULT_MILLIS};
use sim_core::model::{
    Ctx, Message, Model, ParamKind, ParamSpec, Params, Status, Table, actor, edge,
};
use sim_core::trace::{Actor, Annotations, Edge, Fields, Quantity, Value};
use sim_core::{
    ActorId, Duration, EdgeId, Error, FaultKind, Invariant, Money, Next, Outcome, Slug, Text,
};

use crate::ledger::{AccountSpec, AccountType, Chart, Ledger, Leg};

/// The model's id.
pub const ID: &str = "queue-log";

/// `queue` or `log`.
pub const DESIGN: &str = "design";
/// `account` or `event`: what picks the partition in a log.
pub const KEY: &str = "key";
/// How many payments there are, each from its own account.
pub const PAYMENTS: &str = "payments";
/// `yes` or `no`: whether payment 1 is reversed.
pub const REVERSAL: &str = "reversal";
/// `ignore` or `retry`: what a worker does with a reversal of an unknown payment.
pub const EARLY_REVERSAL: &str = "early-reversal";
/// `none` or `first`: whether no worker can read the event of payment 1.
pub const POISON: &str = "poison";
/// `dead-letter` or `discard`: the end of an event that reaches the limit.
pub const AT_LIMIT: &str = "at-limit";
/// How many times an event is delivered before `at-limit` applies.
pub const MAX_DELIVERIES: &str = "max-deliveries";
/// Time between two events.
pub const GAP: &str = "gap";
/// The amount of each payment.
pub const AMOUNT: &str = "amount";
/// One-way latency of every edge.
pub const LATENCY: &str = "latency";
/// Time from the receipt of an event to its posting.
pub const WORK: &str = "work";
/// The visibility timeout of the queue, and the session timeout of the consumer group.
pub const REDELIVER_AFTER: &str = "redeliver-after";

/// The id of the "Postings of one account in the wrong order" invariant.
pub const ACCOUNT_ORDER: &str = "account-order";
/// The id of the "Each published amount is posted, waiting or in dead letters" invariant.
pub const MONEY_COUNTED: &str = "event-money-counted";

/// Every marker the model records, each at most once per run.
pub const MARKERS: &[&str] = &[
    "published",
    "delivered",
    "waits-behind",
    "payment-posted",
    "reversal-posted",
    "reversal-ignored",
    "reversal-early",
    "read-failed",
    "redelivered",
    "worker-crashed",
    "partition-moved",
    "dead-lettered",
    "discarded",
    "done",
];

const SERVICE: &str = "payments";
const BROKER: &str = "broker";
const LEDGER: &str = "ledger";
const DEAD_LETTERS: &str = "dead-letters";
/// How many times the broker sent an event, in a row. The name and the unit fit a table column.
const SENT: &str = "sent";

const PAYMENTS_TO_BROKER: &str = "payments-to-broker";
const BROKER_TO_PAYMENTS: &str = "broker-to-payments";
const BROKER_TO_DEAD_LETTERS: &str = "broker-to-dead-letters";

/// A worker: its id, its edge from the broker and its edge to the broker.
const WORKERS: [(&str, &str, &str); 2] = [
    ("worker-1", "broker-to-worker-1", "worker-1-to-broker"),
    ("worker-2", "broker-to-worker-2", "worker-2-to-broker"),
];

/// Each actor and its kind.
const ACTORS: [(&str, &str); 6] = [
    (SERVICE, "service"),
    (BROKER, "queue"),
    (WORKERS[0].0, "service"),
    (WORKERS[1].0, "service"),
    (LEDGER, "ledger"),
    (DEAD_LETTERS, "store"),
];

/// Each edge, from and to.
const EDGES: [(&str, &str, &str); 7] = [
    (PAYMENTS_TO_BROKER, SERVICE, BROKER),
    (BROKER_TO_PAYMENTS, BROKER, SERVICE),
    (WORKERS[0].1, BROKER, WORKERS[0].0),
    (WORKERS[0].2, WORKERS[0].0, BROKER),
    (WORKERS[1].1, BROKER, WORKERS[1].0),
    (WORKERS[1].2, WORKERS[1].0, BROKER),
    (BROKER_TO_DEAD_LETTERS, BROKER, DEAD_LETTERS),
];

const MERCHANT: &str = "merchant";
/// The wallet of each payer, in payment order.
const WALLETS: [&str; 3] = ["wallet-a", "wallet-b", "wallet-c"];
/// The key of a record for each wallet.
const WALLET_KEYS: [&str; 3] = ["w-a", "w-b", "w-c"];
const fn owed(id: &'static str) -> AccountSpec {
    AccountSpec {
        id,
        kind: AccountType::Liability,
    }
}
/// Each account is money that the provider owes.
const ACCOUNTS: &[AccountSpec] = &[
    owed(WALLETS[0]),
    owed(WALLETS[1]),
    owed(WALLETS[2]),
    owed(MERCHANT),
];

/// Highest `attempt` the trace contract allows. Later attempts repeat it.
const MAX_ATTEMPT: u16 = 1000;

const fn quantity(name: &'static str, unit: &'static str, max: i128, default: i128) -> ParamSpec {
    ParamSpec {
        name,
        kind: ParamKind::Quantity {
            unit,
            min: 1,
            max,
            default,
        },
    }
}

const fn milliseconds(name: &'static str, default: i128) -> ParamSpec {
    quantity(name, "milliseconds", 60_000, default)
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

const PARAMS: &[ParamSpec] = &[
    choice(DESIGN, &["queue", "log"], "log"),
    choice(KEY, &["account", "event"], "account"),
    // At most three and one reversal, because a table shows four rows.
    quantity(PAYMENTS, PAYMENTS, 3, 1),
    choice(REVERSAL, &["yes", "no"], "yes"),
    choice(EARLY_REVERSAL, &["ignore", "retry"], "ignore"),
    choice(POISON, &["none", "first"], "none"),
    choice(AT_LIMIT, &["dead-letter", "discard"], "dead-letter"),
    quantity(MAX_DELIVERIES, "deliveries", 8, 3),
    milliseconds(GAP, 60),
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
    milliseconds(WORK, 40),
    milliseconds(REDELIVER_AFTER, 500),
];

const FAULTS: &[FaultKind] = &[
    FaultKind::Drop,
    FaultKind::Duplicate,
    FaultKind::Delay,
    FaultKind::CrashBeforeCommit,
    FaultKind::CrashAfterCommit,
];

/// The queue and log model (lesson D2).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct QueueLog;

/// How the broker keeps and gives out the events.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Design {
    /// A queue: the workers compete for each message.
    Queue,
    /// A log with the account as the key of each record.
    AccountKey,
    /// A log with the event ID as the key of each record.
    EventKey,
}

/// How a worker ends its work on an event.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum End {
    /// The worker is finished with the event.
    Done,
    /// The worker cannot apply the event and writes it to the dead-letter topic (`log` only).
    Dead,
    /// The worker cannot apply the event and goes past it (`log` only).
    Skip,
}

/// What travels on messages and timers. `event` and `worker` count from 0, `attempt` from 1.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Msg {
    /// The payments service's timer: the next event is ready.
    Due,
    /// The payments service's timer: publish again if the broker did not answer.
    PublishDue {
        /// Which event.
        event: usize,
        /// Which send is next.
        attempt: u16,
    },
    /// An event on its way to the broker.
    Publish {
        /// Which event.
        event: usize,
    },
    /// The broker has an event.
    Accepted {
        /// Which event.
        event: usize,
    },
    /// An event on its way to a worker.
    Deliver {
        /// Which event.
        event: usize,
        /// Which worker.
        worker: usize,
        /// Which delivery.
        attempt: u16,
    },
    /// The worker's timer: its work on an event ends.
    Worked {
        /// Which event.
        event: usize,
        /// Which worker.
        worker: usize,
        /// Which delivery.
        attempt: u16,
    },
    /// A worker's answer to the broker.
    Settled {
        /// Which event.
        event: usize,
        /// How the work ended.
        end: End,
    },
    /// The broker's timer: a delivery has no answer.
    Timeout {
        /// Which event.
        event: usize,
        /// Which delivery.
        attempt: u16,
    },
    /// The broker's timer: look for a worker that is up.
    Look {
        /// How long the broker waited.
        wait: Duration,
    },
    /// The broker's timer: move an event to the dead-letter store again.
    BuryDue {
        /// Which event.
        event: usize,
    },
    /// An event on its way to the dead-letter store.
    Bury {
        /// Which event.
        event: usize,
    },
}

/// Where an event is, for the broker.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Phase {
    /// The broker does not have it.
    Unpublished,
    /// No worker has it.
    Waiting,
    /// The worker with this number has it.
    Sent(usize),
    /// It is on its way to the dead-letter store.
    Burying,
    /// A worker confirmed it.
    Done,
    /// It is in the dead-letter store.
    Dead,
    /// It reached the limit, and nothing keeps it.
    Discarded,
}

/// One event.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Event {
    /// From 1.
    payment: u32,
    reversal: bool,
    /// 0 for each event of a queue.
    partition: usize,
    phase: Phase,
    deliveries: u16,
    /// A worker dropped it.
    ignored: bool,
}

impl Event {
    const fn finished(&self) -> bool {
        matches!(self.phase, Phase::Done | Phase::Dead | Phase::Discarded)
    }

    /// `p1` or `r1`.
    fn id(&self) -> String {
        format!("{}{}", if self.reversal { 'r' } else { 'p' }, self.payment)
    }

    /// `pay-1` or `rev-1`: the reference of its entry.
    fn reference(&self) -> String {
        let kind = if self.reversal { "rev" } else { "pay" };
        format!("{kind}-{}", self.payment)
    }

    /// The name in `names` that is for the payer of this event.
    fn of_payer(&self, names: [&'static str; 3]) -> &'static str {
        usize::try_from(self.payment)
            .ok()
            .and_then(|p| names.get(p.saturating_sub(1)).copied())
            .unwrap_or(names[0])
    }

    fn wallet(&self) -> &'static str {
        self.of_payer(WALLETS)
    }
}

/// Everything the actors know.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    design: Design,
    retry_early: bool,
    poison: bool,
    /// What happens at the limit: [`End::Dead`] or [`End::Skip`].
    at_limit: End,
    /// The most deliveries, if a limit is in use.
    limit: Option<u16>,
    amount: Money,
    latency: Duration,
    work: Duration,
    redeliver_after: Duration,
    events: Vec<Event>,
    /// How many events are ready to publish.
    due: usize,
    /// How many events the payments service knows are at the broker.
    accepted: usize,
    messages: Table,
    dead_letters: Table,
    ledger: Ledger,
    workers: [Status; 2],
    /// The owner of each partition.
    owners: [usize; 2],
    /// The broker's `Look` timer is set.
    looking: bool,
    out_of_order: u32,
}

impl State {
    /// The design of this run.
    #[must_use]
    pub const fn design(&self) -> Design {
        self.design
    }

    const fn is_log(&self) -> bool {
        !matches!(self.design, Design::Queue)
    }

    /// The journal.
    #[must_use]
    pub const fn ledger(&self) -> &Ledger {
        &self.ledger
    }

    /// The table of the broker: `messages` of a queue, `records` of a log.
    #[must_use]
    pub const fn messages(&self) -> &Table {
        &self.messages
    }

    /// The `dead-letters` table.
    #[must_use]
    pub const fn dead_letters(&self) -> &Table {
        &self.dead_letters
    }

    /// Where each event is, in publish order: its id and its phase.
    pub fn phases(&self) -> impl Iterator<Item = (String, Phase)> {
        self.events.iter().map(|e| (e.id(), e.phase))
    }

    /// How many events a worker finished before an earlier event of the same account.
    #[must_use]
    pub const fn out_of_order(&self) -> u32 {
        self.out_of_order
    }

    /// The money that the dead-letter store holds.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`].
    pub fn dead_lettered(&self) -> Result<Money, Error> {
        self.sum(|e| self.is_dead(e))
    }

    fn event(&self, event: usize) -> Result<&Event, Error> {
        self.events.get(event).ok_or(Error::UnknownRow)
    }

    fn event_mut(&mut self, event: usize) -> Result<&mut Event, Error> {
        self.events.get_mut(event).ok_or(Error::UnknownRow)
    }

    /// `true` if the ledger holds an entry for the event.
    fn is_posted(&self, event: &Event) -> bool {
        let reference = event.reference();
        self.ledger
            .lines()
            .iter()
            .any(|l| l.transfer.as_str() == reference)
    }

    fn is_dead(&self, event: &Event) -> bool {
        self.dead_letters.get(&event.id()).is_some()
    }

    /// The sum of the amounts of the events that `of` picks.
    fn sum(&self, of: impl Fn(&Event) -> bool) -> Result<Money, Error> {
        let count = self.events.iter().filter(|e| of(e)).count();
        self.amount
            .checked_mul_int(i128::try_from(count).map_err(|_| Error::AmountOverflow)?)
    }

    fn is_up(&self, ctx: &Ctx<Msg>, worker: usize) -> bool {
        self.workers
            .get(worker)
            .is_some_and(|w| !ctx.is_crashed(w.actor()))
    }

    /// The first record of `partition` that has no committed offset.
    fn head(&self, partition: usize) -> Option<usize> {
        self.events
            .iter()
            .position(|e| e.partition == partition && !e.finished())
    }
}

/// "Postings of one account in the wrong order", as a count that should be zero.
struct AccountOrder(Slug);

impl Invariant<State> for AccountOrder {
    fn id(&self) -> &Slug {
        &self.0
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        Outcome::quantity(i128::from(state.out_of_order), 0, Slug::new("postings")?)
    }
}

/// "Each published amount is posted, waiting or in dead letters". It reads the journal and the
/// dead-letter store, not the broker's word for them.
struct MoneyCounted(Slug);

impl Invariant<State> for MoneyCounted {
    fn id(&self) -> &Slug {
        &self.0
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let published = |e: &Event| e.phase != Phase::Unpublished;
        let counted = |e: &Event| {
            let waits = !e.finished() && !e.ignored;
            published(e) && (waits || state.is_posted(e) || state.is_dead(e))
        };
        Outcome::new(state.sum(counted)?, state.sum(published)?)
    }
}

fn word(text: &str) -> Result<Value, Error> {
    Ok(Value::Text(Text::new(text)?))
}

fn times(count: u16) -> Result<Value, Error> {
    Ok(Value::Quantity(Quantity::new(
        i128::from(count),
        Slug::new("times")?,
    )))
}

fn row(cells: &[(&str, Value)]) -> Result<Fields, Error> {
    let mut row = Fields::new();
    for (name, value) in cells {
        row.insert(Slug::new(name)?, value.clone())?;
    }
    Ok(row)
}

/// Sets a timer of `actor`.
fn timer(ctx: &mut Ctx<Msg>, actor: &str, after: Duration, data: Msg) -> Result<(), Error> {
    ctx.set_timer(ActorId::new(actor)?, after, data).map(|_| ())
}

fn next_attempt(attempt: u16) -> u16 {
    attempt.saturating_add(1).min(MAX_ATTEMPT)
}

/// `true` if a worker can refuse an event, so that a limit is in use.
fn has_limit(params: &Params) -> Result<bool, Error> {
    Ok(params.choice(POISON)? == "first"
        || (params.choice(REVERSAL)? == "yes" && params.choice(EARLY_REVERSAL)? == "retry"))
}

/// `true` if the run has a dead-letter store.
fn has_store(params: &Params) -> Result<bool, Error> {
    Ok(has_limit(params)? && params.choice(AT_LIMIT)? == "dead-letter")
}

/// The id of a worker.
fn worker_id(worker: usize) -> Result<ActorId, Error> {
    ActorId::new(WORKERS.get(worker).ok_or(Error::UnknownActor)?.0)
}

impl QueueLog {
    fn state(params: &Params) -> Result<State, Error> {
        let amount = params.money(AMOUNT)?;
        let design = match (params.choice(DESIGN)?, params.choice(KEY)?) {
            ("queue", _) => Design::Queue,
            (_, "event") => Design::EventKey,
            _ => Design::AccountKey,
        };
        let payments =
            u32::try_from(params.quantity(PAYMENTS)?).map_err(|_| Error::AmountOverflow)?;
        let reversed = params.choice(REVERSAL)? == "yes";
        let mut events = Vec::new();
        for payment in 1..=payments {
            for reversal in [false, true] {
                if reversal && !(reversed && payment == 1) {
                    continue;
                }
                // In turn: accounts 1 and 3, or events 1 and 3, share partition 0.
                let partition = match design {
                    Design::Queue => 0,
                    Design::AccountKey => usize::from(payment.is_multiple_of(2)),
                    Design::EventKey => usize::from(!events.len().is_multiple_of(2)),
                };
                events.push(Event {
                    payment,
                    reversal,
                    partition,
                    phase: Phase::Unpublished,
                    deliveries: 0,
                    ignored: false,
                });
            }
        }
        let limit =
            u16::try_from(params.quantity(MAX_DELIVERIES)?).map_err(|_| Error::AmountOverflow)?;
        Ok(State {
            design,
            retry_early: params.choice(EARLY_REVERSAL)? == "retry",
            poison: params.choice(POISON)? == "first",
            at_limit: if params.choice(AT_LIMIT)? == "discard" {
                End::Skip
            } else {
                End::Dead
            },
            limit: has_limit(params)?.then_some(limit),
            amount,
            latency: params.duration(LATENCY)?,
            work: params.duration(WORK)?,
            redeliver_after: params.duration(REDELIVER_AFTER)?,
            events,
            due: 0,
            accepted: 0,
            messages: Table::new(
                ActorId::new(BROKER)?,
                if matches!(design, Design::Queue) {
                    "messages"
                } else {
                    "records"
                },
            )?,
            dead_letters: Table::new(ActorId::new(DEAD_LETTERS)?, DEAD_LETTERS)?,
            ledger: Ledger::new(
                ActorId::new(LEDGER)?,
                Chart::new(ACCOUNTS, amount.currency())?,
            ),
            workers: [
                Status::new(worker_id(0)?, "idle")?,
                Status::new(worker_id(1)?, "idle")?,
            ],
            owners: [0, 1],
            looking: false,
            out_of_order: 0,
        })
    }

    /// A message about `event` on `edge`, with its reference and its key.
    fn message(
        state: &State,
        edge: &str,
        op: &str,
        event: usize,
        data: Msg,
    ) -> Result<Message<Msg>, Error> {
        let e = state.event(event)?;
        let key = if state.design == Design::AccountKey {
            Text::new(e.of_payer(WALLET_KEYS))?
        } else {
            Text::new(&e.id())?
        };
        Ok(Message::new(EdgeId::new(edge)?, Slug::new(op)?, data)
            .latency(state.latency)
            .reference(Text::new(&e.reference())?)
            .key(key))
    }

    /// The same, for a message that carries the event with its amount.
    fn event_message(
        state: &State,
        edge: &str,
        event: usize,
        data: Msg,
    ) -> Result<Message<Msg>, Error> {
        let op = if state.event(event)?.reversal {
            "reverse"
        } else {
            "pay"
        };
        Ok(Self::message(state, edge, op, event, data)?.amount(state.amount))
    }

    // ---- The payments service ----

    /// Publishes `event`, unless the broker has it, and sets the timer that does so again.
    fn publish(state: &State, ctx: &mut Ctx<Msg>, event: usize, attempt: u16) -> Result<(), Error> {
        if event < state.accepted || event >= state.due {
            return Ok(());
        }
        let marker = ctx.marker("published")?;
        ctx.send(
            Self::event_message(state, PAYMENTS_TO_BROKER, event, Msg::Publish { event })?
                .attempt(attempt)
                .on_send(marker),
        )?;
        timer(
            ctx,
            SERVICE,
            state.redeliver_after,
            Msg::PublishDue {
                event,
                attempt: next_attempt(attempt),
            },
        )?;
        Ok(())
    }

    // ---- The broker ----

    fn set_phase(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        event: usize,
        phase: Phase,
        annotations: Annotations,
    ) -> Result<(), Error> {
        let e = state.event_mut(event)?;
        e.phase = phase;
        let e = *e;
        // A record of a log does not change. A queue counts each delivery, and deletes a message
        // that is finished.
        if !state.is_log() {
            let sent = if e.finished() {
                word("deleted")?
            } else {
                times(e.deliveries)?
            };
            let cells = [(SENT, sent)];
            state.messages.update(ctx, &e.id(), &cells, annotations)?;
        }
        if state.events.iter().all(Event::finished) {
            ctx.record_marker(None, "done")?;
        }
        Ok(())
    }

    /// The broker stores an event that it does not have, and answers each publish.
    fn accept(state: &mut State, ctx: &mut Ctx<Msg>, event: usize) -> Result<(), Error> {
        let e = *state.event(event)?;
        if e.phase == Phase::Unpublished {
            let (cells, marker) = if state.is_log() {
                let offset = state
                    .events
                    .iter()
                    .take(event)
                    .filter(|x| x.partition == e.partition)
                    .count();
                let marker = if state.head(e.partition) == Some(event) {
                    Annotations::NONE
                } else {
                    ctx.marker("waits-behind")?
                };
                let cells = row(&[
                    ("partition", word(&format!("{}", e.partition))?),
                    ("offset", word(&format!("{offset}"))?),
                ])?;
                (cells, marker)
            } else {
                let cells = row(&[(SENT, times(0)?)])?;
                (cells, Annotations::NONE)
            };
            state.messages.insert(ctx, &e.id(), cells, marker)?;
            state.event_mut(event)?.phase = Phase::Waiting;
        }
        let ack = Self::message(
            state,
            BROKER_TO_PAYMENTS,
            "ack",
            event,
            Msg::Accepted { event },
        )?;
        ctx.send(ack)?;
        Self::dispatch(state, ctx, state.redeliver_after)
    }

    /// Gives waiting events to workers. If no worker can take one because it crashed, the
    /// broker looks again after `wait`.
    fn dispatch(state: &mut State, ctx: &mut Ctx<Msg>, wait: Duration) -> Result<(), Error> {
        let up = [0, 1].map(|w| state.is_up(ctx, w));
        let mut blocked = false;
        for event in 0..state.events.len() {
            let e = *state.event(event)?;
            if e.phase != Phase::Waiting {
                continue;
            }
            let worker = if state.is_log() {
                if state.head(e.partition) != Some(event) {
                    continue;
                }
                let owner = state.owners.get(e.partition).copied().unwrap_or_default();
                up.get(owner).copied().unwrap_or(false).then_some(owner)
            } else {
                (0..WORKERS.len()).find(|&w| {
                    up.get(w) == Some(&true)
                        && state.events.iter().all(|e| e.phase != Phase::Sent(w))
                })
            };
            match worker {
                Some(worker) => Self::deliver(state, ctx, event, worker)?,
                // A free worker of a queue takes it later. An owner that is down does not.
                None => blocked |= state.is_log() || up == [false; 2],
            }
        }
        // A crash fault restarts its actor within a day, or never. After that, stop, so that
        // the run ends; the event stays at the broker.
        if blocked && !state.looking && wait.as_millis() < MAX_FAULT_MILLIS.saturating_mul(2) {
            state.looking = true;
            timer(ctx, BROKER, wait, Msg::Look { wait })?;
        }
        Ok(())
    }

    fn deliver(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        event: usize,
        worker: usize,
    ) -> Result<(), Error> {
        let e = state.event_mut(event)?;
        e.deliveries = next_attempt(e.deliveries);
        let attempt = e.deliveries;
        Self::set_phase(state, ctx, event, Phase::Sent(worker), Annotations::NONE)?;
        let marker = ctx.marker(if attempt > 1 {
            "redelivered"
        } else {
            "delivered"
        })?;
        let edge = WORKERS.get(worker).ok_or(Error::UnknownActor)?.1;
        let data = Msg::Deliver {
            event,
            worker,
            attempt,
        };
        ctx.send(
            Self::event_message(state, edge, event, data)?
                .attempt(attempt)
                .on_send(marker),
        )?;
        timer(
            ctx,
            BROKER,
            state.redeliver_after,
            Msg::Timeout { event, attempt },
        )?;
        Ok(())
    }

    /// No answer in time: the event is visible again, or it reached the limit of the queue.
    fn timeout(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        event: usize,
        attempt: u16,
    ) -> Result<(), Error> {
        let e = *state.event(event)?;
        if !matches!(e.phase, Phase::Sent(_)) || e.deliveries != attempt {
            return Ok(());
        }
        if !state.is_log() && state.limit.is_some_and(|most| attempt >= most) {
            return Self::give_up(state, ctx, event);
        }
        Self::set_phase(state, ctx, event, Phase::Waiting, Annotations::NONE)?;
        Self::look(state, ctx, state.redeliver_after)
    }

    /// The group gives the partitions of a crashed worker to the other one, if it is up.
    fn look(state: &mut State, ctx: &mut Ctx<Msg>, wait: Duration) -> Result<(), Error> {
        if state.is_log() {
            for partition in 0..state.owners.len() {
                let owner = state.owners.get(partition).copied().unwrap_or_default();
                let other = usize::from(owner == 0);
                if state.head(partition).is_some()
                    && !state.is_up(ctx, owner)
                    && state.is_up(ctx, other)
                {
                    if let Some(slot) = state.owners.get_mut(partition) {
                        *slot = other;
                    }
                    ctx.record_marker(None, "partition-moved")?;
                }
            }
        }
        Self::dispatch(state, ctx, wait)
    }

    /// The end of an event that reached the limit.
    fn give_up(state: &mut State, ctx: &mut Ctx<Msg>, event: usize) -> Result<(), Error> {
        if state.at_limit == End::Skip {
            // In a log, the `skip` of the worker has the marker.
            let marker = if state.is_log() {
                Annotations::NONE
            } else {
                ctx.marker("discarded")?
            };
            Self::set_phase(state, ctx, event, Phase::Discarded, marker)?;
        } else {
            state.event_mut(event)?.phase = Phase::Burying;
            Self::bury(state, ctx, event)?;
        }
        Self::dispatch(state, ctx, state.redeliver_after)
    }

    /// Moves an event to the dead-letter store, and again until it is there.
    fn bury(state: &State, ctx: &mut Ctx<Msg>, event: usize) -> Result<(), Error> {
        if state.event(event)?.phase != Phase::Burying {
            return Ok(());
        }
        let data = Msg::Bury { event };
        ctx.send(
            Self::message(state, BROKER_TO_DEAD_LETTERS, "dead", event, data)?.amount(state.amount),
        )?;
        timer(ctx, BROKER, state.redeliver_after, Msg::BuryDue { event })
    }

    /// The dead-letter store is part of the broker, so the two rows change together.
    fn buried(state: &mut State, ctx: &mut Ctx<Msg>, event: usize) -> Result<(), Error> {
        let e = *state.event(event)?;
        if e.phase != Phase::Burying {
            return Ok(());
        }
        let cells = [
            (AMOUNT, Value::Money(state.amount.to_wire())),
            (SENT, times(e.deliveries)?),
        ];
        let marker = ctx.marker("dead-lettered")?;
        state
            .dead_letters
            .insert(ctx, &e.id(), row(&cells)?, marker)?;
        Self::set_phase(state, ctx, event, Phase::Dead, Annotations::NONE)?;
        Self::dispatch(state, ctx, state.redeliver_after)
    }

    /// A worker's answer. The broker accepts a late one, if the event did not end before.
    fn settled(state: &mut State, ctx: &mut Ctx<Msg>, event: usize, end: End) -> Result<(), Error> {
        if !matches!(state.event(event)?.phase, Phase::Waiting | Phase::Sent(_)) {
            return Ok(());
        }
        if end != End::Done {
            return Self::give_up(state, ctx, event);
        }
        Self::set_phase(state, ctx, event, Phase::Done, Annotations::NONE)?;
        Self::dispatch(state, ctx, state.redeliver_after)
    }

    // ---- The workers ----

    fn set_worker(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        worker: usize,
        to: &str,
        annotations: Annotations,
    ) -> Result<(), Error> {
        let status = state.workers.get_mut(worker).ok_or(Error::UnknownActor)?;
        status.set(ctx, to, annotations).map(|_| ())
    }

    /// The work on an event ends: post it, or find that this is not possible.
    fn worked(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        event: usize,
        worker: usize,
        attempt: u16,
    ) -> Result<(), Error> {
        let e = *state.event(event)?;
        if state.poison && event == 0 {
            return Self::refuse(state, ctx, event, worker, attempt, "read-failed");
        }
        if !state.is_posted(&e) {
            // The payment that this event reverses, if the ledger does not have it.
            let missing = state
                .events
                .first()
                .filter(|first| e.reversal && !state.is_posted(first))
                .copied();
            if missing.is_some() && state.retry_early {
                return Self::refuse(state, ctx, event, worker, attempt, "reversal-early");
            }
            let actor = worker_id(worker)?;
            if Self::crashed(ctx, &actor, CrashPoint::BeforeCommit)? {
                return Ok(());
            }
            if let Some(payment) = missing {
                if !e.ignored && !payment.finished() {
                    state.out_of_order = state
                        .out_of_order
                        .checked_add(1)
                        .ok_or(Error::CounterOverflow)?;
                }
                state.event_mut(event)?.ignored = true;
                ctx.record_marker(None, "reversal-ignored")?;
            } else {
                Self::post(state, ctx, &e)?;
            }
            if Self::crashed(ctx, &actor, CrashPoint::AfterCommit)? {
                return Ok(());
            }
        }
        Self::set_worker(state, ctx, worker, "idle", Annotations::NONE)?;
        Self::answer(state, ctx, event, worker, End::Done)
    }

    fn crashed(ctx: &mut Ctx<Msg>, actor: &ActorId, point: CrashPoint) -> Result<bool, Error> {
        let crashed = ctx.crash_point(actor, point)?;
        if crashed {
            ctx.record_marker(None, "worker-crashed")?;
        }
        Ok(crashed)
    }

    fn post(state: &mut State, ctx: &mut Ctx<Msg>, e: &Event) -> Result<(), Error> {
        let (from, to, marker) = if e.reversal {
            (MERCHANT, e.wallet(), "reversal-posted")
        } else {
            (e.wallet(), MERCHANT, "payment-posted")
        };
        let legs = [
            Leg::debit(from, state.amount)?,
            Leg::credit(to, state.amount)?,
        ];
        // One positive amount, both accounts in the chart and in its currency, so it always
        // balances.
        let balanced = state
            .ledger
            .check(&legs)
            .map_err(|_| Error::AmountOverflow)?;
        let marker = ctx.marker(marker)?;
        state
            .ledger
            .commit(ctx, &e.reference(), balanced, marker)
            .map(|_| ())
    }

    /// The worker cannot apply the event. It confirms nothing, so the event comes back. In a
    /// log, the worker counts: at the limit it ends the event itself.
    fn refuse(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        event: usize,
        worker: usize,
        attempt: u16,
        marker: &str,
    ) -> Result<(), Error> {
        let marker = ctx.marker(marker)?;
        Self::set_worker(state, ctx, worker, "failed", marker)?;
        if !state.is_log() || state.limit.is_none_or(|most| attempt < most) {
            return Ok(());
        }
        Self::answer(state, ctx, event, worker, state.at_limit)
    }

    fn answer(
        state: &State,
        ctx: &mut Ctx<Msg>,
        event: usize,
        worker: usize,
        end: End,
    ) -> Result<(), Error> {
        let op = match end {
            End::Done if state.is_log() => "commit",
            End::Done => "ack",
            End::Dead => "dead",
            End::Skip => "skip",
        };
        let edge = WORKERS.get(worker).ok_or(Error::UnknownActor)?.2;
        let data = Msg::Settled { event, end };
        let marker = if end == End::Skip {
            ctx.marker("discarded")?
        } else {
            Annotations::NONE
        };
        ctx.send(Self::message(state, edge, op, event, data)?.on_send(marker))
            .map(|_| ())
    }
}

impl Model for QueueLog {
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
        let mut actors = Vec::new();
        for (id, kind) in ACTORS {
            // Only a run with a limit and a store has the last actor.
            if id != DEAD_LETTERS || has_store(params)? {
                actors.push(actor(id, kind)?);
            }
        }
        Ok(actors)
    }

    fn edges(&self, params: &Params) -> Result<Vec<Edge>, Error> {
        let mut edges = Vec::new();
        for (id, from, to) in EDGES {
            if to != DEAD_LETTERS || has_store(params)? {
                edges.push(edge(id, from, to)?);
            }
        }
        Ok(edges)
    }

    fn invariants(&self, _: &Params) -> Result<Vec<Box<dyn Invariant<State>>>, Error> {
        Ok(vec![
            Box::new(AccountOrder(Slug::new(ACCOUNT_ORDER)?)),
            Box::new(MoneyCounted(Slug::new(MONEY_COUNTED)?)),
        ])
    }

    fn init(&self, params: &Params, ctx: &mut Ctx<Msg>) -> Result<State, Error> {
        let state = Self::state(params)?;
        let gap = params.duration(GAP)?.as_millis();
        let mut after = 0_u64;
        for _ in &state.events {
            timer(ctx, SERVICE, Duration::from_millis(after)?, Msg::Due)?;
            after = after.checked_add(gap).ok_or(Error::TimeOverflow)?;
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
            Msg::Due => {
                state.due = state.due.saturating_add(1);
                // One event at a time: the next one waits for the broker's answer.
                if state.due.saturating_sub(1) == state.accepted {
                    Self::publish(state, ctx, state.accepted, 1)?;
                }
                Ok(())
            }
            Msg::PublishDue { event, attempt } => Self::publish(state, ctx, event, attempt),
            Msg::Publish { event } => Self::accept(state, ctx, event),
            Msg::Accepted { event } => {
                if event == state.accepted {
                    state.accepted = state.accepted.saturating_add(1);
                    Self::publish(state, ctx, state.accepted, 1)?;
                }
                Ok(())
            }
            Msg::Deliver {
                event,
                worker,
                attempt,
            } => {
                Self::set_worker(state, ctx, worker, "working", Annotations::NONE)?;
                let data = Msg::Worked {
                    event,
                    worker,
                    attempt,
                };
                timer(
                    ctx,
                    WORKERS.get(worker).ok_or(Error::UnknownActor)?.0,
                    state.work,
                    data,
                )
            }
            Msg::Worked {
                event,
                worker,
                attempt,
            } => Self::worked(state, ctx, event, worker, attempt),
            Msg::Settled { event, end } => Self::settled(state, ctx, event, end),
            Msg::Timeout { event, attempt } => Self::timeout(state, ctx, event, attempt),
            Msg::Look { wait } => {
                state.looking = false;
                let wait = Duration::from_millis(wait.as_millis().saturating_mul(2))?;
                Self::look(state, ctx, wait)
            }
            Msg::BuryDue { event } => Self::bury(state, ctx, event),
            Msg::Bury { event } => Self::buried(state, ctx, event),
        }
    }
}
