//! Dual write versus transactional outbox (P1-05, lesson D1): two ways to keep the ledger and
//! the event stream in agreement when a process stops at the wrong moment (MF-21).
//!
//! # The model
//!
//! The app sends `payments` payments, one every `gap`. For each one the payments service must
//! do two things: post the entry in its ledger, and publish an event so that other services
//! know. The notifications service consumes the event and sends the customer one message.
//!
//! The `variant` parameter picks the design:
//!
//! - **`dual-write`** (naive): the ledger commit and the publish are two separate steps. No
//!   transaction covers both, because the ledger and the broker are different systems. The
//!   `order` parameter picks which step is first.
//!   - `ledger-first`: a crash after the commit, or a lost publish, leaves a posting with no
//!     event. The customer paid and no other service learns of it.
//!   - `event-first`: a crash before the commit rolls the posting back, but the event is
//!     already out. Other services act on a payment that does not exist.
//! - **`outbox`** (the fix, default): the posting and a row in the `outbox` table commit in one
//!   database transaction, so there is one commit point. A relay tails the outbox in commit
//!   order and publishes each row.
//!
//! The dual write publishes once and waits for no acknowledgement. A retry in memory would
//! survive a lost publish, but not a crash: the crash loses the retry too.
//!
//! # The relay
//!
//! 1. The outbox sends the first row after the checkpoint to the relay (`row`), `relay-lag`
//!    after the commit or the last checkpoint. One row is in progress at a time.
//! 2. The relay publishes the event (`publish`) and waits for the broker (`acked`).
//! 3. The relay writes its checkpoint: the row's `status` changes to `published`. The write is
//!    the relay's commit point, for the crash faults.
//! 4. If the checkpoint does not move within `retry-after`, the outbox sends the same row
//!    again. The wait doubles each time, up to one day. While the relay is down, the outbox
//!    sends nothing and looks again at least once each minute, so publishing resumes soon after
//!    a long outage.
//!
//! The relay keeps nothing in memory that matters: after a restart it reads from the
//! checkpoint. A crash between the publish and the checkpoint thus publishes the event a second
//! time. **Delivery is at least once.** Consumers must accept a duplicate; lesson D4 shows how.
//!
//! The broker keeps every event it accepts, and does not look for duplicates. It delivers each
//! one until the notifications service acknowledges it, with the same `retry-after` rule. A
//! lost acknowledgement gives a second delivery (MF-04). This consumer is simple on purpose: it
//! sends one message for each delivery, and counts them.
//!
//! The payments service ignores a repeated `pay` for a payment its ledger already holds, and
//! answers `paid` again. Idempotency keys are lesson B1.
//!
//! # Actors and edges
//!
//! | Actor | Kind | Role |
//! | --- | --- | --- |
//! | `app` | `client` | The customer app: sends payments, waits for answers |
//! | `payments` | `service` | The payments service |
//! | `ledger` | `ledger` | The journal: Dr `wallet-a`, Cr `wallet-b` for each payment |
//! | `outbox` | `store` | The `outbox` table, in the same database as the ledger (`outbox` only) |
//! | `relay` | `service` | Tails the outbox and publishes (`outbox` only) |
//! | `broker` | `queue` | The message broker |
//! | `notifications` | `service` | The consumer; its `messages` table counts side effects |
//!
//! | Edge | From | To | Carries |
//! | --- | --- | --- | --- |
//! | `app-to-payments` | `app` | `payments` | `pay` |
//! | `payments-to-app` | `payments` | `app` | `paid` |
//! | `payments-to-broker` | `payments` | `broker` | `publish` (idle in `outbox`) |
//! | `outbox-to-relay` | `outbox` | `relay` | `row` (`outbox` only) |
//! | `relay-to-broker` | `relay` | `broker` | `publish` (`outbox` only) |
//! | `broker-to-relay` | `broker` | `relay` | `acked` (`outbox` only) |
//! | `broker-to-notifications` | `broker` | `notifications` | `event` |
//! | `notifications-to-broker` | `notifications` | `broker` | `acked` |
//!
//! The payments service writes the ledger and the outbox in place, so there is no edge to
//! them. A `dual-write` run does not declare the outbox, the relay and their three edges, so no
//! empty node is drawn. A fault that targets one of them is refused in that run.
//!
//! Payment `n` has the reference `pay-n`, and its event has the id `evt-n` (the `key` of every
//! message that carries it). A repeated `row` or `publish` has an `attempt` above 1. The broker
//! does not know that a republished event is a repeat: it delivers each copy that it accepted
//! as `attempt` 1. An `event` has an `attempt` above 1 only when the broker delivers the same
//! copy again, because no acknowledgement came.
//!
//! # State words and tables
//!
//! - `app`: `idle`, `waiting`, then `done` when every payment has an answer. It waits for good
//!   if the service crashed: this model has no app timeout (lesson A2).
//! - `outbox` rows: key the event id. `seq` is the **sequence stamp**: `1`, `2` and so on, in
//!   commit order. It is an ordinal and not a count, so it is text with no unit. `status` is
//!   `pending`, then `published` when the checkpoint passes the row.
//! - `messages` rows: key the event id. `sent` is the number of messages the customer got for
//!   that event: the side-effect counter. Above 1, a duplicate had an effect.
//!
//! # Parameters
//!
//! | Name | Kind | Default | Bounds |
//! | --- | --- | --- | --- |
//! | `variant` | choice | `outbox` | `dual-write`, `outbox` |
//! | `order` | choice | `ledger-first` | `ledger-first`, `event-first`; `dual-write` only |
//! | `payments` | quantity, `payments` | 2 | 1 to 4 |
//! | `gap` | quantity, `milliseconds` | 400 | 1 to 60,000 |
//! | `amount` | money | 120.00 EUR | 1 to 10^12 minor units; EUR, PHP, JPY or KWD |
//! | `latency` | quantity, `milliseconds` | 20 | 1 to 60,000; every edge but `outbox-to-relay` |
//! | `relay-lag` | quantity, `milliseconds` | 40 | 1 to 60,000; `outbox-to-relay` |
//! | `retry-after` | quantity, `milliseconds` | 200 | 1 to 60,000 |
//!
//! A `retry-after` shorter than `relay-lag` plus two times `latency` resends rows that are
//! still in progress. That is legal, and gives duplicates with no fault.
//!
//! # Faults
//!
//! `crash-before-commit`, `crash-after-commit`, `drop`, `duplicate` and `delay`. Crash faults
//! take effect on two actors:
//!
//! - `payments`: `nth` counts ledger commits.
//! - `relay`: `nth` counts checkpoints. `crash-before-commit` strikes after the broker accepted
//!   the event and before the checkpoint.
//!
//! The faults that teach:
//!
//! | Fault | `dual-write` | `outbox` |
//! | --- | --- | --- |
//! | `crash-after-commit` on `payments` | `ledger-first`: missing event | holds |
//! | `crash-before-commit` on `payments` | `event-first`: phantom event | holds |
//! | `drop` on `payments-to-broker` or `relay-to-broker` | missing event | holds, published again |
//! | `crash-before-commit` on `relay`, with `restart-after` | refused: no relay | holds, one duplicate |
//!
//! If the relay stays down, its rows stay `pending`. The events are late, not lost, and both
//! invariants hold. [`State::pending`] counts them.
//!
//! # Invariants
//!
//! Both read the journal and the places an event can be, not the design's own claims. An event
//! exists when it is at the broker, on the wire from a dual write, or in an outbox row after
//! the checkpoint (which the relay still publishes). A row that the checkpoint passed does not
//! count: only the broker's copy does.
//!
//! - `posting-has-event` ("Every committed posting has an event"): `measured` is the number of
//!   committed payments with no event; `expected` is 0.
//! - `event-has-posting` ("No event without a committed posting"): `measured` is the number of
//!   payments with an event and no committed posting; `expected` is 0.
//!
//! Neither says how often an event arrives. The `messages` table shows that.
//!
//! # Markers
//!
//! | Marker | On |
//! | --- | --- |
//! | `start` | the app's first `pay` |
//! | `posted` | the first line of the first entry; in `outbox` the row is in the same `concurrent` group |
//! | `row-read` | the first `row` sent to the relay |
//! | `published` | the first `publish`, in either design |
//! | `publish-lost` | a scene `marker` after the first `publish` that a fault drops |
//! | `checkpointed` | the first row to change to `published` |
//! | `service-crashed` | a scene `marker` after a crash of `payments` |
//! | `relay-crashed` | a scene `marker` after a crash of `relay` |
//! | `republished` | the first `publish` of an event the relay already published |
//! | `notified` | the first message for a committed payment |
//! | `phantom-notified` | the first message for a payment that is not in the ledger |
//! | `duplicate-notified` | the first second message for one event |
//! | `done` | the app's change to `done` |

use alloc::boxed::Box;
use alloc::collections::{BTreeMap, BTreeSet};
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
    ActorId, Duration, EdgeId, Error, FaultKind, Invariant, Money, Next, Outcome, Slug, Text, Time,
};

use crate::ledger::{AccountSpec, AccountType, Chart, Ledger, Leg};

/// The model's id.
pub const ID: &str = "transactional-outbox";

/// `dual-write` or `outbox`.
pub const VARIANT: &str = "variant";
/// `ledger-first` or `event-first`: which step of the dual write is first.
pub const ORDER: &str = "order";
/// How many payments the app sends.
pub const PAYMENTS: &str = "payments";
/// Time between two payments.
pub const GAP: &str = "gap";
/// The amount of each payment.
pub const AMOUNT: &str = "amount";
/// One-way latency of every edge except the relay's read.
pub const LATENCY: &str = "latency";
/// Time from a commit, or the last checkpoint, to the relay's read of the next row.
pub const RELAY_LAG: &str = "relay-lag";
/// First wait before an outbox row or a broker delivery is sent again.
pub const RETRY_AFTER: &str = "retry-after";

/// The id of the "Every committed posting has an event" invariant.
pub const POSTING_HAS_EVENT: &str = "posting-has-event";
/// The id of the "No event without a committed posting" invariant.
pub const EVENT_HAS_POSTING: &str = "event-has-posting";

/// Every marker the model records, each at most once per run.
pub const MARKERS: &[&str] = &[
    "start",
    "posted",
    "row-read",
    "published",
    "publish-lost",
    "checkpointed",
    "service-crashed",
    "relay-crashed",
    "republished",
    "notified",
    "phantom-notified",
    "duplicate-notified",
    "done",
];

const APP: &str = "app";
const SERVICE: &str = "payments";
const LEDGER: &str = "ledger";
const OUTBOX: &str = "outbox";
const RELAY: &str = "relay";
const BROKER: &str = "broker";
const NOTIFICATIONS: &str = "notifications";
const MESSAGES: &str = "messages";

/// Every edge: its id, `from` and `to`.
const EDGES: [(&str, &str, &str); 8] = [
    (APP_TO_PAYMENTS, APP, SERVICE),
    (PAYMENTS_TO_APP, SERVICE, APP),
    (PAYMENTS_TO_BROKER, SERVICE, BROKER),
    (OUTBOX_TO_RELAY, OUTBOX, RELAY),
    (RELAY_TO_BROKER, RELAY, BROKER),
    (BROKER_TO_RELAY, BROKER, RELAY),
    (BROKER_TO_NOTIFICATIONS, BROKER, NOTIFICATIONS),
    (NOTIFICATIONS_TO_BROKER, NOTIFICATIONS, BROKER),
];
const APP_TO_PAYMENTS: &str = "app-to-payments";
const PAYMENTS_TO_APP: &str = "payments-to-app";
const PAYMENTS_TO_BROKER: &str = "payments-to-broker";
const OUTBOX_TO_RELAY: &str = "outbox-to-relay";
const RELAY_TO_BROKER: &str = "relay-to-broker";
const BROKER_TO_RELAY: &str = "broker-to-relay";
const BROKER_TO_NOTIFICATIONS: &str = "broker-to-notifications";
const NOTIFICATIONS_TO_BROKER: &str = "notifications-to-broker";

const WALLET_A: &str = "wallet-a";
const WALLET_B: &str = "wallet-b";
/// Both wallets are money the provider owes its customers.
const ACCOUNTS: &[AccountSpec] = &[
    AccountSpec {
        id: WALLET_A,
        kind: AccountType::Liability,
    },
    AccountSpec {
        id: WALLET_B,
        kind: AccountType::Liability,
    },
];

/// Longest wait between two looks at a relay that is down.
const MAX_DOWN_WAIT_MILLIS: u64 = 60_000;

/// Highest `attempt` the trace contract allows. Later attempts repeat it.
const MAX_ATTEMPT: u16 = 1000;

const fn milliseconds(name: &'static str, default: i128) -> ParamSpec {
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
            options: &["dual-write", "outbox"],
            default: "outbox",
        },
    },
    ParamSpec {
        name: ORDER,
        kind: ParamKind::Choice {
            options: &["ledger-first", "event-first"],
            default: "ledger-first",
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
    milliseconds(GAP, 400),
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
    milliseconds(RELAY_LAG, 40),
    milliseconds(RETRY_AFTER, 200),
];

const FAULTS: &[FaultKind] = &[
    FaultKind::CrashBeforeCommit,
    FaultKind::CrashAfterCommit,
    FaultKind::Drop,
    FaultKind::Duplicate,
    FaultKind::Delay,
];

/// The dual write and outbox model (lesson D1).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct TransactionalOutbox;

/// Which design publishes the events.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Variant {
    /// Two separate steps: the ledger commit, then the publish (naive).
    LedgerFirst,
    /// Two separate steps: the publish, then the ledger commit (naive).
    EventFirst,
    /// One transaction for the posting and its outbox row; a relay publishes (the fix).
    Outbox,
}

/// What travels on messages and timers. `payment` counts from 1.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Msg {
    /// The app's timer: time to send a payment.
    Due {
        /// Which payment.
        payment: u32,
    },
    /// The app asks for a payment.
    Pay {
        /// Which payment.
        payment: u32,
    },
    /// The payments service answers.
    Paid {
        /// Which payment.
        payment: u32,
    },
    /// The outbox's timer: send the row again if the checkpoint did not pass it.
    RowDue {
        /// The row's sequence stamp.
        seq: u32,
        /// Which send of the row is next, from 1.
        attempt: u16,
        /// How long to wait after that send.
        wait: Duration,
    },
    /// An outbox row on its way to the relay.
    Row {
        /// The row's sequence stamp.
        seq: u32,
        /// The payment the row is for.
        payment: u32,
    },
    /// An event on its way to the broker.
    Publish {
        /// The payment the event is about.
        payment: u32,
        /// The outbox row it came from; `None` from a dual write.
        seq: Option<u32>,
    },
    /// The broker accepted the event of this outbox row.
    Accepted {
        /// The row's sequence stamp.
        seq: u32,
    },
    /// The broker's timer: deliver again if the consumer did not acknowledge.
    DeliveryDue {
        /// The event's place in the broker's log.
        offset: usize,
        /// Which delivery is next, from 1.
        attempt: u16,
        /// How long to wait after that delivery.
        wait: Duration,
    },
    /// An event on its way to the consumer.
    Event {
        /// The payment the event is about.
        payment: u32,
        /// The event's place in the broker's log.
        offset: usize,
    },
    /// The consumer processed the event at this place in the broker's log.
    Consumed {
        /// The event's place in the broker's log.
        offset: usize,
    },
}

/// One event the broker accepted.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Accepted {
    payment: u32,
    consumed: bool,
}

/// Everything the actors know.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    variant: Variant,
    payments: u32,
    amount: Money,
    latency: Duration,
    relay_lag: Duration,
    retry_after: Duration,
    app: Status,
    answered: BTreeSet<u32>,
    ledger: Ledger,
    outbox: Table,
    /// The payment of each outbox row, in commit order: row `seq` is at `seq - 1`.
    rows: Vec<u32>,
    /// The last sequence stamp the relay finished; 0 before the first.
    checkpoint: u32,
    /// How often the relay published each row, by sequence stamp.
    publishes: BTreeMap<u32, u16>,
    relay_crashed_at: Option<Time>,
    /// Dual-write events sent, not lost, and not yet at the broker.
    on_the_wire: BTreeSet<u32>,
    broker: Vec<Accepted>,
    messages: Table,
    sent: BTreeMap<u32, u32>,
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

    /// The journal.
    #[must_use]
    pub const fn ledger(&self) -> &Ledger {
        &self.ledger
    }

    /// The `outbox` table.
    #[must_use]
    pub const fn outbox(&self) -> &Table {
        &self.outbox
    }

    /// The last sequence stamp the relay finished; 0 before the first.
    #[must_use]
    pub const fn checkpoint(&self) -> u32 {
        self.checkpoint
    }

    /// The payments whose outbox row the relay did not finish yet, in commit order.
    #[must_use]
    pub fn pending(&self) -> &[u32] {
        usize::try_from(self.checkpoint)
            .ok()
            .and_then(|done| self.rows.get(done..))
            .unwrap_or_default()
    }

    /// The payment of each event the broker accepted, in arrival order, duplicates too.
    pub fn accepted(&self) -> impl Iterator<Item = u32> {
        self.broker.iter().map(|a| a.payment)
    }

    /// The side-effect counter: messages the customer got about `payment`.
    #[must_use]
    pub fn messages_sent(&self, payment: u32) -> u32 {
        self.sent.get(&payment).copied().unwrap_or(0)
    }

    /// `true` if the ledger holds an entry for `payment`.
    #[must_use]
    pub fn is_posted(&self, payment: u32) -> bool {
        let reference = reference(payment);
        self.ledger
            .lines()
            .iter()
            .any(|l| l.transfer.as_str() == reference)
    }

    /// `true` if an event for `payment` exists (see [Invariants](self#invariants)).
    #[must_use]
    pub fn has_event(&self, payment: u32) -> bool {
        self.on_the_wire.contains(&payment)
            || self.pending().contains(&payment)
            || self.accepted().any(|p| p == payment)
    }

    /// Payments for which exactly one of the posting and the event exists: with `posted`,
    /// those with no event; without it, those with no posting.
    fn one_sided(&self, posted: bool) -> usize {
        (1..=self.payments)
            .filter(|&p| self.is_posted(p) == posted && self.has_event(p) != posted)
            .count()
    }
}

/// One of the two agreement invariants, as a count that should be zero.
struct Agreement {
    id: Slug,
    posted: bool,
    unit: Slug,
}

impl Invariant<State> for Agreement {
    fn id(&self) -> &Slug {
        &self.id
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let measured =
            i128::try_from(state.one_sided(self.posted)).map_err(|_| Error::AmountOverflow)?;
        Outcome::quantity(measured, 0, self.unit.clone())
    }
}

fn reference(payment: u32) -> String {
    format!("pay-{payment}")
}

fn event_id(payment: u32) -> String {
    format!("evt-{payment}")
}

fn word(text: &str) -> Result<Value, Error> {
    Ok(Value::Text(Text::new(text)?))
}

/// The wait after `wait`: two times as long, up to one day.
fn longer(wait: Duration) -> Result<Duration, Error> {
    Duration::from_millis(wait.as_millis().saturating_mul(2).min(MAX_FAULT_MILLIS))
}

/// `true` for the design with an outbox and a relay.
fn has_outbox(params: &Params) -> Result<bool, Error> {
    Ok(params.choice(VARIANT)? == "outbox")
}

fn next_attempt(attempt: u16) -> u16 {
    attempt.saturating_add(1).min(MAX_ATTEMPT)
}

impl TransactionalOutbox {
    /// The state before anything happens, from the parameters.
    fn state(params: &Params) -> Result<State, Error> {
        let variant = match (params.choice(VARIANT)?, params.choice(ORDER)?) {
            ("dual-write", "event-first") => Variant::EventFirst,
            ("dual-write", _) => Variant::LedgerFirst,
            _ => Variant::Outbox,
        };
        let amount = params.money(AMOUNT)?;
        Ok(State {
            variant,
            payments: u32::try_from(params.quantity(PAYMENTS)?)
                .map_err(|_| Error::AmountOverflow)?,
            amount,
            latency: params.duration(LATENCY)?,
            relay_lag: params.duration(RELAY_LAG)?,
            retry_after: params.duration(RETRY_AFTER)?,
            app: Status::new(ActorId::new(APP)?, "idle")?,
            answered: BTreeSet::new(),
            ledger: Ledger::new(
                ActorId::new(LEDGER)?,
                Chart::new(ACCOUNTS, amount.currency())?,
            ),
            outbox: Table::new(ActorId::new(OUTBOX)?, OUTBOX)?,
            rows: Vec::new(),
            checkpoint: 0,
            publishes: BTreeMap::new(),
            relay_crashed_at: None,
            on_the_wire: BTreeSet::new(),
            broker: Vec::new(),
            messages: Table::new(ActorId::new(NOTIFICATIONS)?, MESSAGES)?,
            sent: BTreeMap::new(),
        })
    }

    /// A message about `payment` on `edge`, with its reference and the amount.
    fn message(
        state: &State,
        edge: &str,
        op: &str,
        payment: u32,
        data: Msg,
    ) -> Result<Message<Msg>, Error> {
        Ok(Message::new(EdgeId::new(edge)?, Slug::new(op)?, data)
            .latency(state.latency)
            .reference(Text::new(&reference(payment))?)
            .amount(state.amount))
    }

    /// The same, for a message that carries the event.
    fn event_message(
        state: &State,
        edge: &str,
        op: &str,
        payment: u32,
        data: Msg,
    ) -> Result<Message<Msg>, Error> {
        Ok(Self::message(state, edge, op, payment, data)?.key(Text::new(&event_id(payment))?))
    }

    /// A commit point of `actor`. `true` means it crashed; the first time, `marker` says so.
    fn crashed(
        ctx: &mut Ctx<Msg>,
        actor: &str,
        point: CrashPoint,
        marker: &str,
    ) -> Result<bool, Error> {
        let crashed = ctx.crash_point(&ActorId::new(actor)?, point)?;
        if crashed {
            ctx.record_marker(None, marker)?;
        }
        Ok(crashed)
    }

    // ---- The app and the payments service ----

    fn app_pay(state: &mut State, ctx: &mut Ctx<Msg>, payment: u32) -> Result<(), Error> {
        state.app.set(ctx, "waiting", Annotations::NONE)?;
        let start = ctx.marker("start")?;
        let pay = Self::message(state, APP_TO_PAYMENTS, "pay", payment, Msg::Pay { payment })?;
        ctx.send(pay.on_send(start)).map(|_| ())
    }

    fn app_paid(state: &mut State, ctx: &mut Ctx<Msg>, payment: u32) -> Result<(), Error> {
        state.answered.insert(payment);
        if (1..=state.payments).all(|p| state.answered.contains(&p)) && !state.app.is("done") {
            let done = ctx.marker("done")?;
            state.app.set(ctx, "done", done)?;
        }
        Ok(())
    }

    /// The payments service handles `pay` with its design.
    fn pay(state: &mut State, ctx: &mut Ctx<Msg>, payment: u32) -> Result<(), Error> {
        if state.is_posted(payment) {
            return Self::reply(state, ctx, payment);
        }
        if state.variant == Variant::EventFirst {
            Self::dual_publish(state, ctx, payment)?;
        }
        // A crash here rolls the open transaction back, so nothing of it is recorded.
        if Self::crashed(ctx, SERVICE, CrashPoint::BeforeCommit, "service-crashed")? {
            return Ok(());
        }
        Self::commit(state, ctx, payment)?;
        let crashed = Self::crashed(ctx, SERVICE, CrashPoint::AfterCommit, "service-crashed")?;
        // The outbox and the relay do not need the payments service: they go on without it.
        if state.pending().len() == 1 {
            Self::send_next_row(state, ctx)?;
        }
        if crashed {
            return Ok(());
        }
        if state.variant == Variant::LedgerFirst {
            Self::dual_publish(state, ctx, payment)?;
        }
        Self::reply(state, ctx, payment)
    }

    /// The database transaction: the entry and, in `outbox`, the outbox row with it. All of
    /// its writes share the entry's `concurrent` group.
    fn commit(state: &mut State, ctx: &mut Ctx<Msg>, payment: u32) -> Result<(), Error> {
        let legs = [
            Leg::debit(WALLET_A, state.amount)?,
            Leg::credit(WALLET_B, state.amount)?,
        ];
        // The set is the model's own: one positive amount, both accounts in the chart and in
        // its currency, so it always balances. Nothing can refuse it.
        let balanced = state
            .ledger
            .check(&legs)
            .map_err(|_| Error::AmountOverflow)?;
        let posted = ctx.marker("posted")?;
        let entry = state
            .ledger
            .commit(ctx, &reference(payment), balanced, posted)?;
        if state.variant == Variant::Outbox {
            state.rows.push(payment);
            let mut row = Fields::new();
            row.insert(Slug::new("seq")?, word(&format!("{}", state.rows.len()))?)?;
            row.insert(Slug::new("status")?, word("pending")?)?;
            let group = Annotations::concurrent(Slug::new(&format!("entry-{entry}"))?);
            state.outbox.insert(ctx, &event_id(payment), row, group)?;
        }
        Ok(())
    }

    /// The second step of the dual write: publish once, wait for nothing.
    fn dual_publish(state: &mut State, ctx: &mut Ctx<Msg>, payment: u32) -> Result<(), Error> {
        let data = Msg::Publish { payment, seq: None };
        if Self::publish(state, ctx, PAYMENTS_TO_BROKER, payment, 1, data)? {
            state.on_the_wire.insert(payment);
        }
        Ok(())
    }

    /// Sends an event to the broker. Returns `false` if a fault dropped it.
    fn publish(
        state: &State,
        ctx: &mut Ctx<Msg>,
        edge: &str,
        payment: u32,
        attempt: u16,
        data: Msg,
    ) -> Result<bool, Error> {
        let marker = ctx.marker(if attempt > 1 {
            "republished"
        } else {
            "published"
        })?;
        let msg = ctx.send(
            Self::event_message(state, edge, "publish", payment, data)?
                .attempt(attempt)
                .on_send(marker),
        )?;
        let on_the_way = ctx.is_in_flight(&msg);
        if !on_the_way {
            ctx.record_marker(None, "publish-lost")?;
        }
        Ok(on_the_way)
    }

    fn reply(state: &State, ctx: &mut Ctx<Msg>, payment: u32) -> Result<(), Error> {
        let paid = Self::message(
            state,
            PAYMENTS_TO_APP,
            "paid",
            payment,
            Msg::Paid { payment },
        )?;
        ctx.send(paid).map(|_| ())
    }

    // ---- The outbox and the relay ----

    /// Starts on the first row after the checkpoint, if there is one.
    fn send_next_row(state: &State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let seq = state
            .checkpoint
            .checked_add(1)
            .ok_or(Error::CounterOverflow)?;
        Self::send_row(state, ctx, seq, 1, state.retry_after)
    }

    /// Sends row `seq` to the relay, unless the checkpoint passed it, and sets the timer that
    /// does so again. While the relay is down it only sets the timer.
    fn send_row(
        state: &State,
        ctx: &mut Ctx<Msg>,
        seq: u32,
        attempt: u16,
        wait: Duration,
    ) -> Result<(), Error> {
        let Some(&payment) = state.pending().first() else {
            return Ok(());
        };
        if seq <= state.checkpoint {
            return Ok(());
        }
        let (mut next, mut wait) = (attempt, wait);
        if ctx.is_crashed(&ActorId::new(RELAY)?) {
            // A crash fault restarts its actor within a day, or never. After that, stop, so
            // that the run ends; the row stays `pending`.
            if let Some(crashed_at) = state.relay_crashed_at
                && ctx.now().since(crashed_at)?.as_millis() > MAX_FAULT_MILLIS
            {
                return Ok(());
            }
            // A long outage must not become a long wait after the restart.
            wait = Duration::from_millis(wait.as_millis().min(MAX_DOWN_WAIT_MILLIS))?;
        } else {
            let marker = ctx.marker("row-read")?;
            ctx.send(
                Self::event_message(
                    state,
                    OUTBOX_TO_RELAY,
                    "row",
                    payment,
                    Msg::Row { seq, payment },
                )?
                .latency(state.relay_lag)
                .attempt(attempt)
                .on_send(marker),
            )?;
            next = next_attempt(attempt);
        }
        ctx.set_timer(
            ActorId::new(OUTBOX)?,
            wait,
            Msg::RowDue {
                seq,
                attempt: next,
                wait: longer(wait)?,
            },
        )?;
        Ok(())
    }

    /// The relay read a row: publish its event, unless the checkpoint passed the row.
    fn relay_row(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        seq: u32,
        payment: u32,
    ) -> Result<(), Error> {
        if seq <= state.checkpoint {
            return Ok(());
        }
        let attempt = next_attempt(state.publishes.get(&seq).copied().unwrap_or(0));
        state.publishes.insert(seq, attempt);
        let data = Msg::Publish {
            payment,
            seq: Some(seq),
        };
        Self::publish(state, ctx, RELAY_TO_BROKER, payment, attempt, data)?;
        Ok(())
    }

    /// The broker has the event of row `seq`: write the checkpoint. The relay's commit point.
    fn relay_checkpoint(state: &mut State, ctx: &mut Ctx<Msg>, seq: u32) -> Result<(), Error> {
        let Some(&payment) = state.pending().first() else {
            return Ok(());
        };
        // A late answer about a row that the checkpoint already passed.
        if seq <= state.checkpoint {
            return Ok(());
        }
        if Self::crashed(ctx, RELAY, CrashPoint::BeforeCommit, "relay-crashed")? {
            state.relay_crashed_at = Some(ctx.now());
            return Ok(());
        }
        state.checkpoint = seq;
        let marker = ctx.marker("checkpointed")?;
        let status = [("status", word("published")?)];
        state
            .outbox
            .update(ctx, &event_id(payment), &status, marker)?;
        if Self::crashed(ctx, RELAY, CrashPoint::AfterCommit, "relay-crashed")? {
            state.relay_crashed_at = Some(ctx.now());
        }
        Self::send_next_row(state, ctx)
    }

    // ---- The broker and the consumer ----

    /// The broker accepts an event, answers the relay, and delivers the event.
    fn broker_accept(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        payment: u32,
        seq: Option<u32>,
    ) -> Result<(), Error> {
        state.on_the_wire.remove(&payment);
        let offset = state.broker.len();
        state.broker.push(Accepted {
            payment,
            consumed: false,
        });
        if let Some(seq) = seq {
            let data = Msg::Accepted { seq };
            let acked = Self::acked(state, BROKER_TO_RELAY, payment, data)?;
            ctx.send(acked)?;
        }
        Self::deliver(state, ctx, offset, 1, state.retry_after)
    }

    /// An acknowledgement: it names the event and carries no amount.
    fn acked(state: &State, edge: &str, payment: u32, data: Msg) -> Result<Message<Msg>, Error> {
        Ok(Message::new(EdgeId::new(edge)?, Slug::new("acked")?, data)
            .latency(state.latency)
            .key(Text::new(&event_id(payment))?))
    }

    /// Delivers the event at `offset`, unless the consumer has acknowledged it, and sets the
    /// timer that does so again.
    fn deliver(
        state: &State,
        ctx: &mut Ctx<Msg>,
        offset: usize,
        attempt: u16,
        wait: Duration,
    ) -> Result<(), Error> {
        let payment = match state.broker.get(offset) {
            Some(a) if !a.consumed => a.payment,
            _ => return Ok(()),
        };
        let data = Msg::Event { payment, offset };
        ctx.send(
            Self::event_message(state, BROKER_TO_NOTIFICATIONS, "event", payment, data)?
                .attempt(attempt),
        )?;
        ctx.set_timer(
            ActorId::new(BROKER)?,
            wait,
            Msg::DeliveryDue {
                offset,
                attempt: next_attempt(attempt),
                wait: longer(wait)?,
            },
        )?;
        Ok(())
    }

    /// The consumer: one message for each delivery, with no check for a duplicate.
    fn notify(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        payment: u32,
        offset: usize,
    ) -> Result<(), Error> {
        let sent = state
            .messages_sent(payment)
            .checked_add(1)
            .ok_or(Error::CounterOverflow)?;
        state.sent.insert(payment, sent);
        let count = Value::Quantity(Quantity::new(i128::from(sent), Slug::new(MESSAGES)?));
        let key = event_id(payment);
        if sent == 1 {
            let marker = ctx.marker(if state.is_posted(payment) {
                "notified"
            } else {
                "phantom-notified"
            })?;
            let mut row = Fields::new();
            row.insert(Slug::new("sent")?, count)?;
            state.messages.insert(ctx, &key, row, marker)?;
        } else {
            let marker = ctx.marker("duplicate-notified")?;
            state
                .messages
                .update(ctx, &key, &[("sent", count)], marker)?;
        }
        let data = Msg::Consumed { offset };
        ctx.send(Self::acked(state, NOTIFICATIONS_TO_BROKER, payment, data)?)
            .map(|_| ())
    }
}

impl Model for TransactionalOutbox {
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
        let mut actors = vec![
            actor(APP, "client")?,
            actor(SERVICE, "service")?,
            actor(LEDGER, "ledger")?,
        ];
        if has_outbox(params)? {
            actors.push(actor(OUTBOX, "store")?);
            actors.push(actor(RELAY, "service")?);
        }
        actors.push(actor(BROKER, "queue")?);
        actors.push(actor(NOTIFICATIONS, "service")?);
        Ok(actors)
    }

    fn edges(&self, params: &Params) -> Result<Vec<Edge>, Error> {
        let outbox = has_outbox(params)?;
        EDGES
            .iter()
            .filter(|(_, from, to)| outbox || (*from != RELAY && *to != RELAY))
            .map(|(id, from, to)| edge(id, from, to))
            .collect()
    }

    fn invariants(&self, _: &Params) -> Result<Vec<Box<dyn Invariant<State>>>, Error> {
        Ok(vec![
            Box::new(Agreement {
                id: Slug::new(POSTING_HAS_EVENT)?,
                posted: true,
                unit: Slug::new("postings")?,
            }),
            Box::new(Agreement {
                id: Slug::new(EVENT_HAS_POSTING)?,
                posted: false,
                unit: Slug::new("events")?,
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
                Msg::Due { payment },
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
            Msg::Due { payment } => Self::app_pay(state, ctx, payment),
            Msg::Pay { payment } => Self::pay(state, ctx, payment),
            Msg::Paid { payment } => Self::app_paid(state, ctx, payment),
            Msg::RowDue { seq, attempt, wait } => Self::send_row(state, ctx, seq, attempt, wait),
            Msg::Row { seq, payment } => Self::relay_row(state, ctx, seq, payment),
            Msg::Publish { payment, seq } => Self::broker_accept(state, ctx, payment, seq),
            Msg::Accepted { seq } => Self::relay_checkpoint(state, ctx, seq),
            Msg::DeliveryDue {
                offset,
                attempt,
                wait,
            } => Self::deliver(state, ctx, offset, attempt, wait),
            Msg::Event { payment, offset } => Self::notify(state, ctx, payment, offset),
            Msg::Consumed { offset } => {
                if let Some(a) = state.broker.get_mut(offset) {
                    a.consumed = true;
                }
                Ok(())
            }
        }
    }
}
