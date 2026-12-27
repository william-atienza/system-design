//! Inbox, the idempotent consumer (P1-100 slice D4, lesson D4): a broker delivers one deposit
//! event more than one time. With no inbox, the wallet service credits it again (MF-03) and the
//! customer gets a second message (MF-05). With an inbox row in the same transaction as the
//! credit, the second delivery changes nothing.
//!
//! # The model
//!
//! The wallet `wallet-a` opens with `opening`. The broker has one deposit of `amount`, the event
//! `evt-41`. It delivers the event at `deliver-at`. The wallet service works for `work`, and then
//! commits. After its last commit it sends the message for the customer, and then the ACK.
//!
//! The `design` parameter picks what the service commits:
//!
//! - **`no-inbox`** (naive): the credit. Each delivery is a credit.
//! - **`inbox`** (the fix, default): the inbox row and the credit, in one transaction. The key of
//!   the row is the id of the event. If the inbox has the key, the insert fails: the service
//!   writes nothing, and sends the ACK.
//! - **`inbox-two-tx`**: the inbox row in one transaction, then the credit in a second one. A stop
//!   between the two loses the deposit: the next delivery finds the row.
//!
//! The service sends the message after the commit, and only after a credit. If it stops between
//! the commit and the message, no message goes out. Lesson D1 (the outbox) closes that gap.
//!
//! # The broker
//!
//! This is a small broker of its own, with the delivery contract of the outbox model (P1-05): **at
//! least once, with a stable event id**. It keeps the event until an ACK comes. With no ACK
//! `redeliver-after` after a delivery, it delivers again, with the next `attempt`. It stops after
//! [`MAX_DELIVERIES`] deliveries, so each run ends. With `replay-at`, it delivers the event again
//! at that time, also after the ACK.
//!
//! # The time that a row stays
//!
//! With `keep-for`, the inbox removes the row that long after its commit. The trace contract has
//! no row delete, so a removed row has the `status` `removed`. The service reads it as no row. A
//! replay after that time is a credit again (BK-34). The row that comes back then stays: a run has
//! one removal at most.
//!
//! # Simplifications
//!
//! One wallet, one deposit, one currency. The inbox and the ledger are in one database. The
//! service does its commits in place, in no time. The app asks one time for each read. The
//! message of the customer has no fix of its own: Notifications sends each message that it gets.
//!
//! # Actors and edges
//!
//! | Actor | Kind | Role |
//! | --- | --- | --- |
//! | `app` | `client` | Reads the balance |
//! | `broker` | `queue` | Table `events`. Delivers at least once |
//! | `wallet` | `service` | The consumer: writes the inbox and the ledger in place |
//! | `inbox` | `store` | Table `inbox`; not in `no-inbox` |
//! | `ledger` | `store` | Table `accounts` |
//! | `notifications` | `service` | Table `messages`: what the customer got |
//!
//! | Edge | From | To | Carries |
//! | --- | --- | --- | --- |
//! | `app-to-wallet` | `app` | `wallet` | `read` |
//! | `wallet-to-app` | `wallet` | `app` | `balance`, with the balance at that time as `amount` |
//! | `broker-to-wallet` | `broker` | `wallet` | `evt` |
//! | `wallet-to-broker` | `wallet` | `broker` | `ack` |
//! | `wallet-to-notifications` | `wallet` | `notifications` | `msg` |
//!
//! # State words and tables
//!
//! Only `wallet` has state events. A crash fault gives `up` to `crashed`, and then `crashed` to
//! `up`. `up` to `duplicate`, with the `key` of the event, says that the insert failed on the key.
//! It stays until the service commits again.
//!
//! - `events`: `amount` and `sent`, the number of deliveries. A real broker keeps no status for an
//!   event, so the row has none. An ACK changes no field. The row stays, for the replay.
//! - `inbox`: `status` (`done`, `removed`).
//! - `accounts`: `balance` and `credits`, the number of credits for the event.
//! - `messages`: `sent`, the number of messages for the event.
//!
//! The rows of one transaction are one `concurrent` group: `tx-evt-41`, then `tx-evt-41-2`. The
//! journal has two legs for each credit and uses the check of the ledger component (P1-03). It is
//! not in the trace: a node with `post-entry` events shows its postings and not its rows.
//!
//! # Parameters
//!
//! | Name | Kind | Default | Bounds |
//! | --- | --- | --- | --- |
//! | `design` | choice | `inbox` | `no-inbox`, `inbox`, `inbox-two-tx` |
//! | `first-read` | choice | `no` | `yes`: the app reads the balance at 0 ms too |
//! | `amount` | money | 100.00 EUR | 1 to 10^12 minor units; EUR, PHP, JPY or KWD |
//! | `opening` | money | 20.00 EUR | 0 to 10^12 minor units |
//! | `latency` | quantity, `milliseconds` | 20 | 1 to 60,000; every edge |
//! | `work` | quantity, `milliseconds` | 20 | 1 to 60,000; from the `evt` to the commit |
//! | `deliver-at` | quantity, `milliseconds` | 100 | 1 to 60,000 |
//! | `redeliver-after` | quantity, `milliseconds` | 300 | 1 to 60,000 |
//! | `keep-for` | quantity, `milliseconds` | 0 | 0 to 60,000; 0 is no removal |
//! | `replay-at` | quantity, `milliseconds` | 0 | 0 to 60,000; 0 is no replay |
//! | `read-at` | quantity, `milliseconds` | 520 | 1 to 60,000; the last `read` |
//!
//! `opening` is in the currency of `amount`, or the run ends with [`Error::CurrencyMismatch`]. A
//! zero `opening` can be in any currency. A `replay-at` before the first delivery does nothing.
//!
//! # Faults
//!
//! `drop`, `crash-before-commit` and `crash-after-commit`. A crash counts the commits of `wallet`.
//! No other actor has a commit point, so a crash of another actor takes no effect. The fault
//! report says so, and `sdc build` then refuses the lesson.
//!
//! - **The lost ACK:** `drop` on `wallet-to-broker`, `nth` 1.
//! - **The stop between two transactions:** `crash-after-commit` on `wallet`, `nth` 1, with
//!   `inbox-two-tx`.
//!
//! # Invariants
//!
//! - `credited-once` ("No deposit is credited more than one time"): `measured` is the sum of the credits in
//!   the journal. `expected` is the amount of the deposit if it has one credit or more.
//! - `acked-in-ledger` ("Each confirmed deposit is in the ledger"): `expected` is the amount of the
//!   deposit if the broker got its ACK. `measured` is that amount if the deposit has a credit too.
//! - `one-message` ("The customer gets no more than one message for each deposit"): `measured` is the number of
//!   messages. `expected` is the number of deposits with one message or more.
//!
//! # Markers
//!
//! | Marker | On |
//! | --- | --- |
//! | `first-read` | the `read` at 0 ms |
//! | `balance-opened` | the answer to it |
//! | `delivered` | the first `evt` |
//! | `inbox-written` | the first inbox row |
//! | `credited` | the ledger row, at the first credit |
//! | `message-sent` | the first `msg` |
//! | `ack-lost` | a scene `marker` directly after the first `ack` that a fault drops |
//! | `service-stopped` | a scene `marker` directly after the first crash |
//! | `row-removed` | the inbox row, when it is removed |
//! | `redelivered` | the first `evt` that goes out because no ACK came |
//! | `replayed` | the `evt` of the replay |
//! | `duplicate-found` | the first change to `duplicate` |
//! | `credited-again` | the ledger row, at the second credit |
//! | `message-again` | the second `msg` |
//! | `acked` | a `marker` event on `wallet` directly after the first `ack` that is not dropped |
//! | `balance-asked` | the `read` at `read-at` |
//! | `balance-read` | the answer to it |

use alloc::boxed::Box;
use alloc::format;
use alloc::vec;
use alloc::vec::Vec;

use sim_core::fault::CrashPoint;
use sim_core::model::{Ctx, Message, Model, ParamKind, ParamSpec, Params, Table, actor, edge};
use sim_core::trace::{
    Actor, Annotations, Edge, Fields, Payload, Quantity, Side, StatePayload, Value,
};
use sim_core::{
    ActorId, Duration, EdgeId, Error, FaultKind, Invariant, Money, MsgId, Next, Outcome, Slug, Text,
};

use crate::ledger::{AccountSpec, AccountType, Chart, Ledger, Leg};

/// The model's id.
pub const ID: &str = "inbox";

/// `no-inbox`, `inbox` or `inbox-two-tx`.
pub const DESIGN: &str = "design";
/// `yes` or `no`: the app reads the balance at 0 ms too.
pub const FIRST_READ: &str = "first-read";
/// The amount of the deposit.
pub const AMOUNT: &str = "amount";
/// The opening balance of the wallet.
pub const OPENING: &str = "opening";
/// One-way latency of every edge.
pub const LATENCY: &str = "latency";
/// Time from the receipt of the event to the commit.
pub const WORK: &str = "work";
/// The time of the first delivery.
pub const DELIVER_AT: &str = "deliver-at";
/// Time from a delivery with no ACK to the next delivery.
pub const REDELIVER_AFTER: &str = "redeliver-after";
/// Time from the commit of an inbox row to its removal. Zero is no removal.
pub const KEEP_FOR: &str = "keep-for";
/// The time of the replay. Zero is no replay.
pub const REPLAY_AT: &str = "replay-at";
/// The time of the last read of the app.
pub const READ_AT: &str = "read-at";

/// The id of the "No deposit is credited more than one time" invariant.
pub const CREDITED_ONCE: &str = "credited-once";
/// The id of the "Each confirmed deposit is in the ledger" invariant.
pub const ACKED_IN_LEDGER: &str = "acked-in-ledger";
/// The id of the "The customer gets no more than one message for each deposit" invariant.
pub const ONE_MESSAGE: &str = "one-message";

/// The broker does not deliver again after this number of deliveries.
pub const MAX_DELIVERIES: u16 = 10;

/// Every marker the model records, each at most once per run.
pub const MARKERS: &[&str] = &[
    "first-read",
    "balance-opened",
    "delivered",
    "inbox-written",
    "credited",
    "message-sent",
    "ack-lost",
    "service-stopped",
    "row-removed",
    "redelivered",
    "replayed",
    "duplicate-found",
    "credited-again",
    "message-again",
    "acked",
    "balance-asked",
    "balance-read",
];

const APP: &str = "app";
const BROKER: &str = "broker";
const WALLET: &str = "wallet";
const INBOX: &str = "inbox";
const LEDGER: &str = "ledger";
const NOTIFICATIONS: &str = "notifications";

/// Each actor and its kind.
const ACTORS: [(&str, &str); 6] = [
    (APP, "client"),
    (BROKER, "queue"),
    (WALLET, "service"),
    (INBOX, "store"),
    (LEDGER, "store"),
    (NOTIFICATIONS, "service"),
];

const APP_TO_WALLET: &str = "app-to-wallet";
const WALLET_TO_APP: &str = "wallet-to-app";
const BROKER_TO_WALLET: &str = "broker-to-wallet";
const WALLET_TO_BROKER: &str = "wallet-to-broker";
const WALLET_TO_NOTIFICATIONS: &str = "wallet-to-notifications";

/// Each edge, from and to.
const EDGES: [(&str, &str, &str); 5] = [
    (APP_TO_WALLET, APP, WALLET),
    (WALLET_TO_APP, WALLET, APP),
    (BROKER_TO_WALLET, BROKER, WALLET),
    (WALLET_TO_BROKER, WALLET, BROKER),
    (WALLET_TO_NOTIFICATIONS, WALLET, NOTIFICATIONS),
];

/// The id of the event: the key of its messages, its inbox row and its message row.
const EVENT: &str = "evt-41";
/// The reference of the deposit.
const DEPOSIT: &str = "dep-41";
/// The row of the wallet in the table `accounts`, and its account in the chart.
const ACCOUNT: &str = "wallet-a";
const SETTLEMENT_BANK: &str = "settlement-bank";

const STATUS: &str = "status";
const BALANCE: &str = "balance";
const CREDITS: &str = "credits";
const SENT: &str = "sent";
const MESSAGES: &str = "messages";
const TIMES: &str = "times";
const DONE: &str = "done";
const UP: &str = "up";
const DUPLICATE: &str = "duplicate";

/// The chart of accounts.
const CHART: &[AccountSpec] = &[
    AccountSpec {
        id: SETTLEMENT_BANK,
        kind: AccountType::Asset,
    },
    AccountSpec {
        id: ACCOUNT,
        kind: AccountType::Liability,
    },
];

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

const fn milliseconds(name: &'static str, min: i128, default: i128) -> ParamSpec {
    ParamSpec {
        name,
        kind: ParamKind::Quantity {
            unit: "milliseconds",
            min,
            max: 60_000,
            default,
        },
    }
}

const PARAMS: &[ParamSpec] = &[
    ParamSpec {
        name: DESIGN,
        kind: ParamKind::Choice {
            options: &["no-inbox", "inbox", "inbox-two-tx"],
            default: "inbox",
        },
    },
    ParamSpec {
        name: FIRST_READ,
        kind: ParamKind::Choice {
            options: &["no", "yes"],
            default: "no",
        },
    },
    money(AMOUNT, 1, 10_000),
    money(OPENING, 0, 2_000),
    milliseconds(LATENCY, 1, 20),
    milliseconds(WORK, 1, 20),
    milliseconds(DELIVER_AT, 1, 100),
    milliseconds(REDELIVER_AFTER, 1, 300),
    milliseconds(KEEP_FOR, 0, 0),
    milliseconds(REPLAY_AT, 0, 0),
    milliseconds(READ_AT, 1, 520),
];

const FAULTS: &[FaultKind] = &[
    FaultKind::Drop,
    FaultKind::CrashBeforeCommit,
    FaultKind::CrashAfterCommit,
];

/// The model of the inbox (lesson D4).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Inbox;

/// What one commit point of the service writes.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Commit {
    InboxRow,
    Credit,
    Both,
}

/// What travels on messages and timers.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Msg {
    /// The broker's timer: the first delivery.
    DeliverDue,
    /// The broker's timer: no ACK came for the delivery with this `attempt`.
    RedeliverDue(u16),
    /// The broker's timer: the replay.
    ReplayDue,
    /// The event.
    Event,
    /// The service's timer: its work on one delivery is ready to commit.
    WorkDone,
    /// The credit of one delivery is committed. The message and the ACK come next.
    Committed,
    /// The service processed the event.
    Ack,
    /// The message for the customer.
    Notice,
    /// The inbox's timer: remove the row.
    RemoveDue,
    /// The app's timer: the last read.
    ReadDue,
    /// The app asks for the balance. `true` is the read at 0 ms.
    Read(bool),
    /// The answer.
    Balance,
}

/// Everything the actors know.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    /// What the service commits for one delivery, in order.
    commits: &'static [Commit],
    amount: Money,
    opening: Money,
    latency: Duration,
    work: Duration,
    redeliver_after: Duration,
    keep_for: Duration,
    events: Table,
    inbox: Table,
    accounts: Table,
    messages: Table,
    /// How many times the broker sent the event.
    deliveries: u16,
    /// The broker got an ACK at some time.
    acked: bool,
    /// The broker waits for the ACK of the last delivery.
    unconfirmed: bool,
    /// The state word of the service is `duplicate`.
    duplicate: bool,
    /// Checks each posting set. The lines are in `journal`.
    books: Ledger,
    journal: Vec<Leg>,
    /// Credits of the event.
    credits: u32,
    /// Messages that left the service, and messages that the customer got.
    told: u32,
    got: u32,
}

impl State {
    /// The balance of the wallet from the journal lines.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`].
    pub fn balance(&self) -> Result<Money, Error> {
        self.posted(ACCOUNT)
    }

    /// The balance of `account` from the journal lines: credits minus debits.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`].
    pub fn posted(&self, account: &str) -> Result<Money, Error> {
        let mut sum = Money::zero(self.amount.currency());
        for leg in self
            .journal
            .iter()
            .filter(|l| l.account.as_str() == account)
        {
            sum = match leg.side {
                Side::Cr => sum.checked_add(leg.amount)?,
                Side::Dr => sum.checked_sub(leg.amount)?,
            };
        }
        Ok(sum)
    }

    /// The number of credits of the event.
    #[must_use]
    pub const fn credits(&self) -> u32 {
        self.credits
    }

    /// The number of messages that the customer got.
    #[must_use]
    pub const fn messages(&self) -> u32 {
        self.got
    }

    /// `true` if the broker got an ACK for the event.
    #[must_use]
    pub const fn acked(&self) -> bool {
        self.acked
    }

    /// The number of times that the broker sent the event.
    #[must_use]
    pub const fn deliveries(&self) -> u16 {
        self.deliveries
    }

    /// The amount of the deposit if `counts`, or zero.
    const fn deposit_if(&self, counts: bool) -> Money {
        if counts {
            self.amount
        } else {
            Money::zero(self.amount.currency())
        }
    }
}

/// "No deposit is credited more than one time". The discrepancy is the money that is created.
struct CreditedOnce(Slug);

impl Invariant<State> for CreditedOnce {
    fn id(&self) -> &Slug {
        &self.0
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let measured = state.balance()?.checked_sub(state.opening)?;
        Outcome::new(measured, state.deposit_if(state.credits > 0))
    }
}

/// "Each confirmed deposit is in the ledger". The discrepancy is the money that is lost.
struct AckedInLedger(Slug);

impl Invariant<State> for AckedInLedger {
    fn id(&self) -> &Slug {
        &self.0
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        Outcome::new(
            state.deposit_if(state.acked && state.credits > 0),
            state.deposit_if(state.acked),
        )
    }
}

/// "The customer gets no more than one message for each deposit".
struct OneMessage(Slug, Slug);

impl Invariant<State> for OneMessage {
    fn id(&self) -> &Slug {
        &self.0
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        Outcome::quantity(
            i128::from(state.got),
            i128::from(state.got.min(1)),
            self.1.clone(),
        )
    }
}

fn word(text: &str) -> Result<Value, Error> {
    Ok(Value::Text(Text::new(text)?))
}

fn count(n: u32, unit: &str) -> Result<Value, Error> {
    Ok(Value::Quantity(Quantity::new(
        i128::from(n),
        Slug::new(unit)?,
    )))
}

/// A row with these cells, in this order.
fn row<const N: usize>(cells: [(&str, Value); N]) -> Result<Fields, Error> {
    let mut row = Fields::new();
    for (name, value) in cells {
        row.insert(Slug::new(name)?, value)?;
    }
    Ok(row)
}

/// `true` if the row of the event has the status `done`: the inbox has the key.
fn is_done(table: &Table) -> bool {
    table.get(EVENT).is_some_and(|row| {
        row.iter()
            .any(|(_, v)| matches!(v, Value::Text(t) if t.as_str() == DONE))
    })
}

fn add_one(n: u32) -> Result<u32, Error> {
    n.checked_add(1).ok_or(Error::CounterOverflow)
}

/// Sets a timer of `actor`.
fn timer(ctx: &mut Ctx<Msg>, actor: &str, after: Duration, data: Msg) -> Result<(), Error> {
    ctx.set_timer(ActorId::new(actor)?, after, data).map(|_| ())
}

/// Records a state change of the service about the event.
fn wallet_state(ctx: &mut Ctx<Msg>, from: &str, to: &str, note: Annotations) -> Result<(), Error> {
    let payload = Payload::State(StatePayload {
        from: Slug::new(from)?,
        to: Slug::new(to)?,
        caused_by_fault: false,
        reference: None,
        key: Some(Text::new(EVENT)?),
    });
    ctx.record(Some(ActorId::new(WALLET)?), note, payload)
        .map(|_| ())
}

fn has_inbox(params: &Params) -> Result<bool, Error> {
    Ok(params.choice(DESIGN)? != "no-inbox")
}

impl Inbox {
    fn state(params: &Params) -> Result<State, Error> {
        let amount = params.money(AMOUNT)?;
        let mut opening = params.money(OPENING)?;
        if opening.is_zero() {
            opening = Money::zero(amount.currency());
        } else if opening.currency() != amount.currency() {
            return Err(Error::CurrencyMismatch);
        }
        Ok(State {
            commits: match params.choice(DESIGN)? {
                "no-inbox" => &[Commit::Credit],
                "inbox-two-tx" => &[Commit::InboxRow, Commit::Credit],
                _ => &[Commit::Both],
            },
            amount,
            opening,
            latency: params.duration(LATENCY)?,
            work: params.duration(WORK)?,
            redeliver_after: params.duration(REDELIVER_AFTER)?,
            keep_for: params.duration(KEEP_FOR)?,
            events: Table::new(ActorId::new(BROKER)?, "events")?,
            inbox: Table::new(ActorId::new(INBOX)?, INBOX)?,
            accounts: Table::new(ActorId::new(LEDGER)?, "accounts")?,
            messages: Table::new(ActorId::new(NOTIFICATIONS)?, MESSAGES)?,
            deliveries: 0,
            acked: false,
            unconfirmed: false,
            duplicate: false,
            books: Ledger::new(ActorId::new(LEDGER)?, Chart::new(CHART, amount.currency())?),
            journal: Vec::new(),
            credits: 0,
            told: 0,
            got: 0,
        })
    }

    /// A message on `edge`. `note` is on its `send`.
    fn message(
        state: &State,
        edge: &str,
        op: &str,
        data: Msg,
        note: Annotations,
    ) -> Result<Message<Msg>, Error> {
        Ok(Message::new(EdgeId::new(edge)?, Slug::new(op)?, data)
            .latency(state.latency)
            .on_send(note))
    }

    // ---- The broker ----

    /// Sends the event, and sets the timer for the next delivery.
    fn deliver(state: &mut State, ctx: &mut Ctx<Msg>, marker: &str) -> Result<(), Error> {
        state.deliveries = state
            .deliveries
            .checked_add(1)
            .ok_or(Error::CounterOverflow)?;
        let note = ctx.marker(marker)?;
        ctx.send(
            Self::message(state, BROKER_TO_WALLET, "evt", Msg::Event, note)?
                .key(Text::new(EVENT)?)
                .reference(Text::new(DEPOSIT)?)
                .amount(state.amount)
                .attempt(state.deliveries),
        )?;
        state.unconfirmed = true;
        let cells = [(SENT, count(u32::from(state.deliveries), TIMES)?)];
        state.events.update(ctx, EVENT, &cells, Annotations::NONE)?;
        let next = Msg::RedeliverDue(state.deliveries);
        timer(ctx, BROKER, state.redeliver_after, next)
    }

    // ---- The wallet service ----

    /// The service is ready to commit one delivery.
    fn process(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        // With no inbox, the table is empty.
        if is_done(&state.inbox) {
            if !state.duplicate {
                state.duplicate = true;
                let note = ctx.marker("duplicate-found")?;
                wallet_state(ctx, UP, DUPLICATE, note)?;
            }
            return Self::ack(state, ctx);
        }
        if state.duplicate {
            state.duplicate = false;
            wallet_state(ctx, DUPLICATE, UP, Annotations::NONE)?;
        }
        for &commit in state.commits {
            if Self::stopped(ctx, CrashPoint::BeforeCommit)? {
                return Ok(());
            }
            Self::commit(state, ctx, commit)?;
            if Self::stopped(ctx, CrashPoint::AfterCommit)? {
                return Ok(());
            }
        }
        // A new event at the same time. The engine checks the invariants after each event, so the
        // trace has the result of the commit before the first message.
        timer(ctx, WALLET, Duration::ZERO, Msg::Committed)
    }

    /// `true` if a crash fault struck at this commit point.
    fn stopped(ctx: &mut Ctx<Msg>, point: CrashPoint) -> Result<bool, Error> {
        let crashed = ctx.crash_point(&ActorId::new(WALLET)?, point)?;
        if crashed {
            ctx.record_marker(None, "service-stopped")?;
        }
        Ok(crashed)
    }

    /// One database transaction.
    fn commit(state: &mut State, ctx: &mut Ctx<Msg>, commit: Commit) -> Result<(), Error> {
        let group = if commit == Commit::Both {
            // The first transaction has the id of the event, a later one has its number too.
            Some(Slug::new(&if state.credits == 0 {
                format!("tx-{EVENT}")
            } else {
                format!("tx-{EVENT}-{}", add_one(state.credits)?)
            })?)
        } else {
            None
        };
        if commit != Commit::Credit {
            let mut note = ctx.marker("inbox-written")?;
            note.concurrent.clone_from(&group);
            Self::write_inbox(state, ctx, note)?;
        }
        if commit != Commit::InboxRow {
            let mut note = ctx.marker(if state.credits == 0 {
                "credited"
            } else {
                "credited-again"
            })?;
            note.concurrent = group;
            Self::credit(state, ctx, note)?;
        }
        Ok(())
    }

    /// Inserts the key of the event. A row that was removed comes back.
    fn write_inbox(state: &mut State, ctx: &mut Ctx<Msg>, note: Annotations) -> Result<(), Error> {
        let cells = [(STATUS, word(DONE)?)];
        if state.inbox.is_empty() {
            state.inbox.insert(ctx, EVENT, row(cells)?, note)?;
            // Only the first row is removed: a run ends after its last message.
            if state.keep_for.as_millis() > 0 {
                timer(ctx, INBOX, state.keep_for, Msg::RemoveDue)?;
            }
        } else {
            state.inbox.update(ctx, EVENT, &cells, note)?;
        }
        Ok(())
    }

    /// Credits the deposit to the wallet.
    fn credit(state: &mut State, ctx: &mut Ctx<Msg>, note: Annotations) -> Result<(), Error> {
        Self::post(state, state.amount)?;
        state.credits = add_one(state.credits)?;
        let cells = [
            (BALANCE, Value::Money(state.balance()?.to_wire())),
            (CREDITS, count(state.credits, CREDITS)?),
        ];
        state
            .accounts
            .update(ctx, ACCOUNT, &cells, note)
            .map(|_| ())
    }

    /// Posts one entry: Dr settlement bank, Cr wallet.
    fn post(state: &mut State, amount: Money) -> Result<(), Error> {
        let legs = [
            Leg::debit(SETTLEMENT_BANK, amount)?,
            Leg::credit(ACCOUNT, amount)?,
        ];
        // One positive amount, both accounts in the chart and in its currency, so it always
        // balances.
        let balanced = state
            .books
            .check(&legs)
            .map_err(|_| Error::AmountOverflow)?;
        state.journal.extend_from_slice(balanced.legs());
        Ok(())
    }

    /// Sends the message for the customer.
    fn tell(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let note = ctx.marker(if state.told == 0 {
            "message-sent"
        } else {
            "message-again"
        })?;
        state.told = add_one(state.told)?;
        let msg = Self::message(state, WALLET_TO_NOTIFICATIONS, "msg", Msg::Notice, note)?;
        ctx.send(msg.key(Text::new(EVENT)?)).map(|_| ())
    }

    /// Sends the ACK. A marker event says if a fault dropped it: the model knows that only after
    /// the `send`.
    fn ack(state: &State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let note = Annotations::NONE;
        let ack = Self::message(state, WALLET_TO_BROKER, "ack", Msg::Ack, note)?;
        let msg = ctx.send(ack.key(Text::new(EVENT)?))?;
        if ctx.is_in_flight(&msg) {
            ctx.record_marker(Some(ActorId::new(WALLET)?), "acked")?;
        } else {
            ctx.record_marker(None, "ack-lost")?;
        }
        Ok(())
    }

    // ---- The mobile app, and the answer of the service ----

    fn read(state: &State, ctx: &mut Ctx<Msg>, first: bool) -> Result<(), Error> {
        let note = ctx.marker(if first { "first-read" } else { "balance-asked" })?;
        let read = Self::message(state, APP_TO_WALLET, "read", Msg::Read(first), note)?;
        ctx.send(read).map(|_| ())
    }

    fn answer(
        state: &State,
        ctx: &mut Ctx<Msg>,
        first: bool,
        request: Option<MsgId>,
    ) -> Result<(), Error> {
        let note = ctx.marker(if first {
            "balance-opened"
        } else {
            "balance-read"
        })?;
        let mut balance = Self::message(state, WALLET_TO_APP, BALANCE, Msg::Balance, note)?
            .amount(state.balance()?);
        if let Some(request) = request {
            balance = balance.reply_to(request);
        }
        ctx.send(balance).map(|_| ())
    }

    // ---- The inbox and Notifications ----

    fn remove(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let note = ctx.marker("row-removed")?;
        let cells = [(STATUS, word("removed")?)];
        state.inbox.update(ctx, EVENT, &cells, note).map(|_| ())
    }

    fn notify(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        state.got = add_one(state.got)?;
        let cells = [(SENT, count(state.got, MESSAGES)?)];
        let note = Annotations::NONE;
        if state.messages.is_empty() {
            state.messages.insert(ctx, EVENT, row(cells)?, note)
        } else {
            state.messages.update(ctx, EVENT, &cells, note).map(|_| ())
        }
    }
}

impl Model for Inbox {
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
        let inbox = has_inbox(params)?;
        ACTORS
            .iter()
            .filter(|(id, _)| inbox || *id != INBOX)
            .map(|(id, kind)| actor(id, kind))
            .collect()
    }

    fn edges(&self, _: &Params) -> Result<Vec<Edge>, Error> {
        EDGES
            .iter()
            .map(|(id, from, to)| edge(id, from, to))
            .collect()
    }

    fn invariants(&self, _: &Params) -> Result<Vec<Box<dyn Invariant<State>>>, Error> {
        Ok(vec![
            Box::new(CreditedOnce(Slug::new(CREDITED_ONCE)?)),
            Box::new(AckedInLedger(Slug::new(ACKED_IN_LEDGER)?)),
            Box::new(OneMessage(Slug::new(ONE_MESSAGE)?, Slug::new(MESSAGES)?)),
        ])
    }

    fn init(&self, params: &Params, ctx: &mut Ctx<Msg>) -> Result<State, Error> {
        let mut state = Self::state(params)?;
        let none = Annotations::NONE;
        let event = row([
            (AMOUNT, Value::Money(state.amount.to_wire())),
            (SENT, count(0, TIMES)?),
        ])?;
        state.events.insert(ctx, EVENT, event, none.clone())?;
        if !state.opening.is_zero() {
            let opening = state.opening;
            Self::post(&mut state, opening)?;
        }
        let account = row([
            (BALANCE, Value::Money(state.balance()?.to_wire())),
            (CREDITS, count(0, CREDITS)?),
        ])?;
        state.accounts.insert(ctx, ACCOUNT, account, none)?;
        if params.choice(FIRST_READ)? == "yes" {
            Self::read(&state, ctx, true)?;
        }
        timer(ctx, BROKER, params.duration(DELIVER_AT)?, Msg::DeliverDue)?;
        let replay_at = params.duration(REPLAY_AT)?;
        if replay_at.as_millis() > 0 {
            timer(ctx, BROKER, replay_at, Msg::ReplayDue)?;
        }
        timer(ctx, APP, params.duration(READ_AT)?, Msg::ReadDue)?;
        Ok(state)
    }

    fn handle(&self, state: &mut State, next: Next<Msg>, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let (data, msg) = match next {
            Next::Woke(w) => (w.data, None),
            Next::Delivered(d) => (d.data, Some(d.msg)),
            // None of `inject-message`, `concurrent-pair` or the rail faults.
            _ => return Ok(()),
        };
        match data {
            Msg::DeliverDue => Self::deliver(state, ctx, "delivered"),
            // Only the timer of the last delivery counts: a replay has its own.
            Msg::RedeliverDue(n)
                if state.unconfirmed && n == state.deliveries && n < MAX_DELIVERIES =>
            {
                Self::deliver(state, ctx, "redelivered")
            }
            // Before the first delivery there is nothing to replay.
            Msg::ReplayDue if state.deliveries > 0 => Self::deliver(state, ctx, "replayed"),
            Msg::Event => timer(ctx, WALLET, state.work, Msg::WorkDone),
            Msg::WorkDone => Self::process(state, ctx),
            Msg::Committed => {
                Self::tell(state, ctx)?;
                Self::ack(state, ctx)
            }
            Msg::Ack => {
                state.acked = true;
                state.unconfirmed = false;
                Ok(())
            }
            Msg::Notice => Self::notify(state, ctx),
            Msg::RemoveDue => Self::remove(state, ctx),
            Msg::ReadDue => Self::read(state, ctx, false),
            Msg::Read(first) => Self::answer(state, ctx, first, msg),
            Msg::RedeliverDue(_) | Msg::ReplayDue | Msg::Balance => Ok(()),
        }
    }
}
