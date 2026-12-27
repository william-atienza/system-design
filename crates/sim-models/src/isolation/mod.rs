//! Isolation behaviours (P1-04, lesson B3): two transactions use the balance of one customer at
//! the same time. The model shows which of five behaviours allow a lost update (MF-09) and which
//! allow a write skew on row reads (MF-11).
//!
//! The parts are the version store ([`versions`]), the lock manager ([`locks`]) and the
//! read-write dependencies ([`dependencies`]). The expected result of each behaviour, with
//! sources, is in `docs/models/isolation-matrix.md`. Write skew through a predicate read comes
//! with slice 3.
//!
//! # The model
//!
//! One customer uses two channels. The mobile app sends withdrawal `w-1` and online banking sends
//! `w-2`. The payments service runs each withdrawal as one database transaction and sends the
//! result to the channel that asked. With `update` = `read-then-write` a transaction has three atomic steps:
//!
//! 1. **Read** the balance.
//! 2. **Write** the new balance of its wallet, which is the balance that it read minus its
//!    amount. If the balance that it checks is too low, it rejects the withdrawal.
//! 3. **Commit.** The new balance becomes the last committed version, and the ledger gets one
//!    entry, Dr the wallet and Cr `bank`.
//!
//! `workload` selects the rows:
//!
//! - **`one-wallet`.** The wallet holds `opening`. Both transactions read and write its row. If
//!   both read 500.00 before one commits, the second commit replaces the first result: a lost
//!   update. The ledger has two debits and the balance shows one. No error occurs.
//! - **`two-wallets`.** One customer has `wallet-1` with `opening` and `wallet-2` with
//!   `opening-2`. The rule of the bank is a combined limit: one wallet can go below zero, but the
//!   sum of the two cannot. Each transaction reads both rows in one statement and checks the sum.
//!   Then `w-1` writes `wallet-1` and `w-2` writes `wallet-2`. If both read before one commits,
//!   each check is correct and the sum can still go below zero: a write skew. No row is written
//!   two times, and the balances agree with the ledger.
//!
//! # Schedule
//!
//! The app sends `w-1` at 0 ms. With no fault, online banking sends `w-2` when the app has its
//! reply, so one transaction ends before the other starts and every behaviour is correct. The
//! `concurrent-pair` fault on `accounts` makes online banking send `w-2` when the fault starts.
//! The steps of the pair wait until the service has the two requests, and then they interleave in
//! the order of the schedule. The seed of the run picks
//! one of the 20 schedules (6 with `conditional`), or the fault's `schedule` names one, such as
//! `abbaab`. Lane `a` is `w-1`. This is the P0-57 hook, so the race explorer (P0-59) can run
//! every schedule. Set the fault's `at` to 0. If the pair starts later, its steps continue the
//! transactions that already run, and a transaction that is complete ignores them.
//!
//! A step that comes while its transaction waits for a lock is not lost. The transaction does it
//! `step-gap` after it gets the lock. A transaction that aborts ignores the rest of the schedule:
//! it starts again after `retry-after` and does one step each `step-gap`.
//!
//! # Behaviours
//!
//! Every write takes an exclusive lock on the row and keeps it until the transaction ends. The
//! behaviours differ in the read and in the checks before the write and before the commit.
//!
//! | `isolation` | Read | Before the write | Before the commit |
//! | --- | --- | --- | --- |
//! | `read-committed` | last committed version, no lock | none | none |
//! | `repeatable-read-locking` | last committed version, shared lock until the end | none | none |
//! | `snapshot` | version at the first step, no lock | abort if the row has a newer version | none |
//! | `serializable-locking` | as `repeatable-read-locking` | none | none |
//! | `serializable-snapshot` | as `snapshot` | as `snapshot` | abort if the dependencies are dangerous |
//!
//! With one wallet, the two snapshot behaviours give the same events: the check before the write
//! finds each conflict. With two wallets it finds none, because no row is written two times. Only
//! the dependencies show the conflict: each transaction read a row that the other changed.
//!
//! All reads here are by key. Thus the two locking behaviours give the same events in both
//! workloads. They differ when a read has a predicate, and slice 3 adds that read.
//!
//! # Deadlock
//!
//! After each wait, the lock manager looks for a cycle in its wait-for graph. **The victim is the
//! transaction in the cycle that started last.** A retry counts as a new start, so an older
//! transaction always completes. The victim aborts, its locks are released, and it retries. The
//! victim can be the transaction that waits first or the one that closes the cycle: only the
//! order of the starts counts.
//!
//! # Actors and edges
//!
//! | Actor | Kind | Role |
//! | --- | --- | --- |
//! | `app` | `client` | The mobile app: sends `w-1` and gets its result |
//! | `online-banking` | `client` | The browser: sends `w-2` and gets its result |
//! | `payments` | `service` | Runs the two transactions: the tables `withdrawals` (their state) and `transactions` |
//! | `accounts` | `store` | The table `accounts` (the wallets) |
//! | `ledger` | `store` | The journal (P1-03) |
//!
//! | Edge | From | To | Carries |
//! | --- | --- | --- | --- |
//! | `app-to-payments` | `app` | `payments` | `withdraw` |
//! | `payments-to-app` | `payments` | `app` | `done`, `rejected`, `failed` |
//! | `online-banking-to-payments` | `online-banking` | `payments` | `withdraw` |
//! | `payments-to-online-banking` | `payments` | `online-banking` | `done`, `rejected`, `failed` |
//!
//! The service writes the two stores in place: a statement is not a message.
//!
//! # State words and rows
//!
//! - `app` and `online-banking`: `idle`, `waiting` (for the reply), then the reply: `done`,
//!   `rejected` or `failed`. A channel does not wait for a lock. Its transaction does.
//! - `withdrawals`, a table of `payments` with the rows `w-1` and `w-2`: `state` is the state of the
//!   transaction. It is `processing`, `blocked` (waits for a lock), `aborted`, `retrying`, and at
//!   the end `committed`, `rejected` (the balance is too low) or `failed` (it aborted `max-attempts`
//!   times). Only `committed` moves money. The other fields are `attempt`, and `error` (`deadlock`,
//!   `write-conflict` or `serialization-failure`) from an abort to the retry.
//! - `accounts` is `processing` from the start of the fault until both
//!   channels have their replies.
//! - `accounts`, row `wallet`, or rows `wallet-1` and `wallet-2`: `balance` and `version` (`v1`,
//!   `v2`, ...). The number is the number of the commit, so a wallet can go from `v1` to `v3`.
//! - `transactions`, a table of `payments` with the rows `w-1` and `w-2`: `read` (the balance that it checks; with two wallets,
//!   the sum), `version` (the newest version that it read) and `write` (the new balance of its
//!   wallet, not committed). The row starts with the first read. It is what the service knows of
//!   its own transactions: a database has no table with these rows.
//!
//! # Parameters
//!
//! | Name | Kind | Default | Bounds |
//! | --- | --- | --- | --- |
//! | `isolation` | choice | `serializable-snapshot` | the five behaviours |
//! | `workload` | choice | `one-wallet` | `one-wallet`, `two-wallets` |
//! | `opening` | money | 500.00 EUR | 1 to 10^13 minor units; EUR, PHP, JPY or KWD |
//! | `opening-2` | money | 200.00 EUR | as `opening`; the currency of `opening` with two wallets |
//! | `amount-1` | money | 120.00 EUR | 1 to 10^12 minor units; the currency of `opening` |
//! | `amount-2` | money | 80.00 EUR | as `amount-1` |
//! | `update` | choice | `read-then-write` | `read-then-write`, `conditional` |
//! | `lock-order` | choice | `as-requested` | `as-requested`, `by-account` |
//! | `limit-counter` | choice | `separate` | `separate`, `atomic` |
//! | `max-attempts` | quantity, `attempts` | 3 | 1 to 5 |
//! | `step-gap` | quantity, `milliseconds` | 10 | 1 to 60,000 |
//! | `retry-after` | quantity, `milliseconds` | 40 | 1 to 60,000 |
//! | `latency` | quantity, `milliseconds` | 20 | 1 to 60,000 |
//!
//! With `conditional`, one statement does the read, the check and the write under the exclusive
//! lock on the row that it writes, so a transaction has two steps. With one wallet it is safe with
//! `read-committed` too. With two wallets it is not: with `read-committed` and `snapshot` the
//! statement does not lock the other wallet, so they still allow the write skew.
//!
//! `lock-order` and `limit-counter` are for the scenarios of P1-59. They change nothing here.
//!
//! Another currency in `amount-1` or `amount-2` ends the run with [`Error::CurrencyMismatch`]. So
//! does another currency in `opening-2` with two wallets. With one wallet, `opening-2` is not used.
//!
//! # Invariants
//!
//! - `balance-matches-ledger` ("The wallet balance equals its ledger balance"): `measured` is
//!   the last committed balance, `expected` is the balance from the postings. With two wallets,
//!   both are sums. A lost debit of 120.00 EUR shows a discrepancy of +120.00 EUR. A write skew
//!   does not break it.
//! - `debits-equal-credits` ([`DebitsEqualCredits`]): it holds in every run. The books balance
//!   while the stored balance is wrong.
//! - `combined-balance-not-negative` ("The combined balance is not below zero"), only with
//!   `two-wallets`: `measured` is the sum of the two balances. `expected` is the same sum, or zero
//!   if the sum is below zero. An overdraft of 100.00 EUR shows a discrepancy of -100.00 EUR.
//!
//! # Markers
//!
//! | Marker | On |
//! | --- | --- |
//! | `opening` | the `row-insert` of the first wallet |
//! | `first-request`, `second-request` | the `send` of the first and the second withdrawal |
//! | `first-read`, `second-read` | the row of the first and the second transaction that reads |
//! | `first-write` | the first new balance, not committed |
//! | `lock-wait` | the first `state` `blocked` of a transaction |
//! | `lock-granted` | the first `state` that goes from `blocked` to `processing` |
//! | `deadlock` | the first `state` `aborted` of a transaction because of a deadlock |
//! | `write-conflict` | the first `state` `aborted` of a transaction because of a newer version |
//! | `serialization-failure` | the first `state` `aborted` of a transaction because of dangerous dependencies |
//! | `retry` | the first `state` `retrying` of a transaction |
//! | `first-commit`, `second-commit` | the `row-update` of the wallet |
//! | `lost-update` | a `marker` event on `accounts`: the balance first differs from the ledger |
//! | `write-skew` | a `marker` event on `accounts`: the combined balance is first below zero |
//! | `rejected` | the first `state` `rejected` of a transaction |
//! | `failed` | the first `state` `failed` of a transaction |
//! | `done` | a `marker` event with no actor: each channel has its result |

pub mod dependencies;
pub mod locks;
pub mod versions;

use alloc::boxed::Box;
use alloc::format;
use alloc::vec;
use alloc::vec::Vec;

use sim_core::engine::TimerId;
use sim_core::fault::{LaneSpec, PairShape};
use sim_core::invariant::{DebitsEqualCredits, Posting};
use sim_core::model::{
    Ctx, Message, Model, ParamKind, ParamSpec, Params, Status, Table, actor, edge,
};
use sim_core::trace::{Actor, Annotations, Edge, Fields, Value};
use sim_core::{
    ActorId, Currency, Duration, EdgeId, Error, FaultKind, Invariant, Lane, Money, Next, Outcome,
    Slug, Text,
};

use crate::ledger::{AccountSpec, AccountType, Chart, Ledger, Leg};
use dependencies::Dependencies;
use locks::{Grant, Locks, Mode, Row, TxId};
use versions::Versions;

/// The model's id.
pub const ID: &str = "balance-isolation";

/// The isolation behaviour of both transactions.
pub const ISOLATION: &str = "isolation";
/// `one-wallet` or `two-wallets`: which rows the transactions read and write.
pub const WORKLOAD: &str = "workload";
/// The opening balance of `wallet`, or of `wallet-1` with `two-wallets`.
pub const OPENING: &str = "opening";
/// The opening balance of `wallet-2`. Only `two-wallets` uses it.
pub const OPENING_2: &str = "opening-2";
/// The amount of withdrawal `w-1`.
pub const AMOUNT_1: &str = "amount-1";
/// The amount of withdrawal `w-2`.
pub const AMOUNT_2: &str = "amount-2";
/// `read-then-write` or `conditional`: how a transaction changes the balance.
pub const UPDATE: &str = "update";
/// The order in which a transaction locks its rows (P1-59).
pub const LOCK_ORDER: &str = "lock-order";
/// How a transaction changes a limit counter (P1-59).
pub const LIMIT_COUNTER: &str = "limit-counter";
/// How many times a transaction may start before it is `failed`.
pub const MAX_ATTEMPTS: &str = "max-attempts";
/// Time between two steps that the schedule does not place.
pub const STEP_GAP: &str = "step-gap";
/// Time from an abort to the retry.
pub const RETRY_AFTER: &str = "retry-after";
/// One-way latency between a channel and the payments service.
pub const LATENCY: &str = "latency";

/// The id of the "The wallet balance equals its ledger balance" invariant.
pub const BALANCE_MATCHES_LEDGER: &str = "balance-matches-ledger";
/// The id of the "The combined balance is not below zero" invariant, for `two-wallets`.
pub const COMBINED_NOT_NEGATIVE: &str = "combined-balance-not-negative";

/// Every marker the model records, each at most once per run.
pub const MARKERS: &[&str] = &[
    "opening",
    "first-request",
    "second-request",
    "first-read",
    "second-read",
    "first-write",
    "lock-wait",
    "lock-granted",
    "deadlock",
    "write-conflict",
    "serialization-failure",
    "retry",
    "first-commit",
    "second-commit",
    "lost-update",
    "write-skew",
    "rejected",
    "failed",
    "done",
];

const PAYMENTS: &str = "payments";
const ACCOUNTS: &str = "accounts";
const LEDGER: &str = "ledger";

/// A channel of the customer, and the withdrawal that it sends.
#[derive(Clone, Copy)]
struct Channel {
    actor: &'static str,
    request: &'static str,
    reply: &'static str,
    /// The withdrawal, which is also the row of its transaction.
    reference: &'static str,
}

const CHANNELS: [Channel; 2] = [
    Channel {
        actor: "app",
        request: "app-to-payments",
        reply: "payments-to-app",
        reference: "w-1",
    },
    Channel {
        actor: "online-banking",
        request: "online-banking-to-payments",
        reply: "payments-to-online-banking",
        reference: "w-2",
    },
];

/// The rows of `one-wallet`: both transactions read and write this one.
const ONE_WALLET: &[Row] = &["wallet"];
/// The rows of `two-wallets`: both transactions read both. `w-1` writes the first and `w-2`
/// writes the second.
const TWO_WALLETS: &[Row] = &["wallet-1", "wallet-2"];
const SETTLEMENT_BANK: &str = "bank";

const fn account(id: &'static str, kind: AccountType) -> AccountSpec {
    AccountSpec { id, kind }
}

const CHART: &[AccountSpec] = &[
    account(SETTLEMENT_BANK, AccountType::Asset),
    account("wallet", AccountType::Liability),
    account("wallet-1", AccountType::Liability),
    account("wallet-2", AccountType::Liability),
];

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

const fn money(name: &'static str, max: i128, default: i128) -> ParamSpec {
    ParamSpec {
        name,
        kind: ParamKind::Money {
            currencies: &["EUR", "PHP", "JPY", "KWD"],
            min: 1,
            max,
            default,
        },
    }
}

const PARAMS: &[ParamSpec] = &[
    choice(
        ISOLATION,
        &[
            "read-committed",
            "repeatable-read-locking",
            "snapshot",
            "serializable-locking",
            "serializable-snapshot",
        ],
        "serializable-snapshot",
    ),
    choice(WORKLOAD, &["one-wallet", "two-wallets"], "one-wallet"),
    money(OPENING, 10_000_000_000_000, 50_000),
    money(OPENING_2, 10_000_000_000_000, 20_000),
    money(AMOUNT_1, 1_000_000_000_000, 12_000),
    money(AMOUNT_2, 1_000_000_000_000, 8_000),
    choice(
        UPDATE,
        &["read-then-write", "conditional"],
        "read-then-write",
    ),
    choice(LOCK_ORDER, &["as-requested", "by-account"], "as-requested"),
    choice(LIMIT_COUNTER, &["separate", "atomic"], "separate"),
    quantity(MAX_ATTEMPTS, "attempts", 5, 3),
    quantity(STEP_GAP, "milliseconds", 60_000, 10),
    quantity(RETRY_AFTER, "milliseconds", 60_000, 40),
    quantity(LATENCY, "milliseconds", 60_000, 20),
];

/// The isolation model (lesson B3).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct BalanceIsolation;

/// The five isolation behaviours.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Isolation {
    /// Reads the last committed version and takes no read lock.
    ReadCommitted,
    /// Keeps a shared lock on each row it reads.
    RepeatableReadLocking,
    /// Reads from one snapshot. The first of two writers of a row wins.
    Snapshot,
    /// Keeps a shared lock on each row and each predicate it reads.
    SerializableLocking,
    /// Snapshot, and aborts on dangerous read-write dependencies.
    SerializableSnapshot,
}

impl Isolation {
    /// `true` if a read takes a shared lock and keeps it until the transaction ends.
    #[must_use]
    pub const fn locks_reads(self) -> bool {
        matches!(
            self,
            Self::RepeatableReadLocking | Self::SerializableLocking
        )
    }

    /// `true` if every read of a transaction uses the snapshot of its first step.
    #[must_use]
    pub const fn uses_snapshot(self) -> bool {
        matches!(self, Self::Snapshot | Self::SerializableSnapshot)
    }
}

/// Why the store aborted a transaction.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AbortReason {
    /// It is the victim of a deadlock.
    Deadlock,
    /// The row it writes has a version newer than its snapshot.
    WriteConflict,
    /// Its commit would complete a dangerous set of read-write dependencies.
    SerializationFailure,
}

impl AbortReason {
    /// The word in the trace, for the marker and for the `error` field.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Deadlock => "deadlock",
            Self::WriteConflict => "write-conflict",
            Self::SerializationFailure => "serialization-failure",
        }
    }
}

/// Where a transaction is.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Phase {
    /// It has not started.
    Idle,
    /// It can do its next step.
    Active,
    /// It waits for a lock to complete a step.
    Blocked,
    /// It aborted and waits to retry.
    BackingOff,
    /// It committed: the money moved.
    Committed,
    /// The balance was too low. No money moved.
    Rejected,
    /// It aborted on its last attempt. No money moved.
    Failed,
}

/// One atomic step of a transaction.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Op {
    Read,
    Write,
    /// The conditional update: read, check and write in one statement.
    Update,
    Commit,
}

const READ_THEN_WRITE: &[Op] = &[Op::Read, Op::Write, Op::Commit];
const CONDITIONAL: &[Op] = &[Op::Update, Op::Commit];

fn rows(params: &Params) -> Result<&'static [Row], Error> {
    Ok(match params.choice(WORKLOAD)? {
        "two-wallets" => TWO_WALLETS,
        _ => ONE_WALLET,
    })
}

fn ops(params: &Params) -> Result<&'static [Op], Error> {
    Ok(match params.choice(UPDATE)? {
        "conditional" => CONDITIONAL,
        _ => READ_THEN_WRITE,
    })
}

/// What travels on messages and timers.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Msg {
    /// Timer: the channel of the transaction sends its withdrawal.
    Send(TxId),
    /// Timer: the transaction does the next step it is due.
    Continue(TxId),
    /// Timer: the transaction does a step of the schedule that waited for the requests.
    Scheduled(TxId),
    /// Timer: the transaction starts again after an abort.
    Retry(TxId),
    /// A withdrawal, on its way to the payments service.
    Request(TxId),
    /// The result of a withdrawal, on its way to its channel.
    Result(TxId),
}

/// One of the two withdrawals: its channel and its transaction.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Tx {
    amount: Money,
    /// The wallet it writes.
    row: Row,
    /// The state of its channel.
    channel: Status,
    /// `true` once its channel sent the request.
    sent: bool,
    /// `true` once the payments service has the request.
    arrived: bool,
    phase: Phase,
    attempt: u32,
    /// The next step, as a place in the list of steps.
    next: usize,
    /// Steps that are due and not done, because the transaction waited.
    owed: usize,
    timer: Option<TimerId>,
    /// When it started, as a count of starts in the run.
    started: u32,
    /// The last commit it can see, for the snapshot behaviours.
    snapshot: u32,
    /// The balance it checks: the sum of the rows that it read.
    read: Option<Money>,
    /// The balance of its own wallet, from the same read.
    own: Option<Money>,
    write: Option<Money>,
    reported: bool,
}

impl Tx {
    /// Where the transaction is.
    #[must_use]
    pub const fn phase(&self) -> Phase {
        self.phase
    }

    /// The current attempt, from 1.
    #[must_use]
    pub const fn attempt(&self) -> u32 {
        self.attempt
    }

    /// The balance it read in its current attempt. With two wallets it is the combined balance.
    #[must_use]
    pub const fn read(&self) -> Option<Money> {
        self.read
    }

    /// The new balance of its wallet, or `None` if the balance that it read is too low.
    fn result(&self) -> Result<Option<Money>, Error> {
        let read = self.read.ok_or(Error::UnknownRow)?;
        if read.checked_sub(self.amount)?.is_negative() {
            return Ok(None);
        }
        let own = self.own.ok_or(Error::UnknownRow)?;
        own.checked_sub(self.amount).map(Some)
    }
}

/// Everything the actors know.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    currency: Currency,
    isolation: Isolation,
    rows: &'static [Row],
    ops: &'static [Op],
    max_attempts: u32,
    step_gap: Duration,
    retry_after: Duration,
    latency: Duration,
    txs: Vec<Tx>,
    locks: Locks,
    versions: Versions,
    dependencies: Dependencies,
    accounts: Table,
    transactions: Table,
    withdrawals: Table,
    /// The state that the fault gives the database.
    database: Status,
    ledger: Ledger,
    starts: u32,
    first_reader: Option<TxId>,
    /// `true` once a `concurrent-pair` fault sets the schedule.
    paired: bool,
    /// Steps of the schedule that came before the service had both requests, in order.
    early: Vec<TxId>,
}

impl State {
    /// The isolation behaviour of this run.
    #[must_use]
    pub const fn isolation(&self) -> Isolation {
        self.isolation
    }

    /// The two transactions, that of `w-1` first.
    #[must_use]
    pub fn txs(&self) -> &[Tx] {
        &self.txs
    }

    /// The last committed balance: of the wallet, or of the two wallets together.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`] if the sum does not fit. The bounds of the parameters prevent it.
    pub fn balance(&self) -> Result<Money, Error> {
        self.total(|row| Ok(self.versions.latest(row)?.balance))
    }

    /// The same balance from the ledger's postings.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`] if the sum does not fit.
    pub fn ledger_balance(&self) -> Result<Money, Error> {
        self.total(|row| self.ledger.balance(row)?.ok_or(Error::UnknownRow))
    }

    /// The sum of `balance` over the wallets.
    fn total(&self, balance: impl Fn(Row) -> Result<Money, Error>) -> Result<Money, Error> {
        let mut total = Money::zero(self.currency);
        for row in self.rows {
            total = total.checked_add(balance(row)?)?;
        }
        Ok(total)
    }

    fn tx(&self, i: TxId) -> Result<&Tx, Error> {
        self.txs.get(i).ok_or(Error::UnknownRow)
    }

    fn tx_mut(&mut self, i: TxId) -> Result<&mut Tx, Error> {
        self.txs.get_mut(i).ok_or(Error::UnknownRow)
    }
}

impl sim_core::invariant::Ledger for State {
    fn postings(&self) -> &[Posting] {
        sim_core::invariant::Ledger::postings(&self.ledger)
    }
}

/// "The wallet balance equals its ledger balance".
struct BalanceMatchesLedger(Slug);

impl Invariant<State> for BalanceMatchesLedger {
    fn id(&self) -> &Slug {
        &self.0
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        Outcome::new(state.balance()?, state.ledger_balance()?)
    }
}

/// "The combined balance is not below zero". `expected` is the measured balance, or zero if the
/// measured balance is below zero. Thus the discrepancy is the overdraft.
struct CombinedNotNegative(Slug);

impl Invariant<State> for CombinedNotNegative {
    fn id(&self) -> &Slug {
        &self.0
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let measured = state.balance()?;
        let expected = if measured.is_negative() {
            Money::zero(state.currency)
        } else {
            measured
        };
        Outcome::new(measured, expected)
    }
}

fn id(s: &str) -> Result<ActorId, Error> {
    ActorId::new(s)
}

fn word(s: &str) -> Result<Value, Error> {
    Ok(Value::Text(Text::new(s)?))
}

fn stamp(version: u32) -> Result<Value, Error> {
    word(&format!("v{version}"))
}

fn channel(i: TxId) -> Result<Channel, Error> {
    CHANNELS.get(i).copied().ok_or(Error::UnknownRow)
}

/// The number alone: with a unit, the row's name says "attempt 1 attempt".
fn attempts(tx: &Tx) -> Result<Value, Error> {
    word(&format!("{}", tx.attempt))
}

fn number(params: &Params, name: &str) -> Result<u32, Error> {
    u32::try_from(params.quantity(name)?).map_err(|_| Error::AmountOverflow)
}

fn isolation_of(params: &Params) -> Result<Isolation, Error> {
    Ok(match params.choice(ISOLATION)? {
        "read-committed" => Isolation::ReadCommitted,
        "repeatable-read-locking" => Isolation::RepeatableReadLocking,
        "snapshot" => Isolation::Snapshot,
        "serializable-locking" => Isolation::SerializableLocking,
        _ => Isolation::SerializableSnapshot,
    })
}

/// What the service replies to a channel, and what the channel then shows.
const fn reply_word(phase: Phase) -> &'static str {
    match phase {
        Phase::Rejected => "rejected",
        Phase::Failed => "failed",
        _ => "done",
    }
}

impl BalanceIsolation {
    /// The state before anything happens, from the parameters.
    fn state(params: &Params) -> Result<State, Error> {
        let currency = params.money(OPENING)?.currency();
        let rows = rows(params)?;
        let mut txs = Vec::new();
        // `cycle`: with one wallet, both transactions write it.
        let own = rows.iter().cycle();
        for ((from, amount), row) in CHANNELS.into_iter().zip([AMOUNT_1, AMOUNT_2]).zip(own) {
            let amount = params.money(amount)?;
            if amount.currency() != currency {
                return Err(Error::CurrencyMismatch);
            }
            txs.push(Tx {
                amount,
                row,
                channel: Status::new(id(from.actor)?, "idle")?,
                sent: false,
                arrived: false,
                phase: Phase::Idle,
                attempt: 1,
                next: 0,
                owed: 0,
                timer: None,
                started: 0,
                snapshot: 0,
                read: None,
                own: None,
                write: None,
                reported: false,
            });
        }
        Ok(State {
            currency,
            isolation: isolation_of(params)?,
            rows,
            ops: ops(params)?,
            max_attempts: number(params, MAX_ATTEMPTS)?,
            step_gap: params.duration(STEP_GAP)?,
            retry_after: params.duration(RETRY_AFTER)?,
            latency: params.duration(LATENCY)?,
            txs,
            locks: Locks::default(),
            versions: Versions::default(),
            dependencies: Dependencies::default(),
            accounts: Table::new(id(ACCOUNTS)?, "accounts")?,
            transactions: Table::new(id(PAYMENTS)?, "transactions")?,
            withdrawals: Table::new(id(PAYMENTS)?, "withdrawals")?,
            database: Status::new(id(ACCOUNTS)?, "processing")?,
            ledger: Ledger::new(id(LEDGER)?, Chart::new(CHART, currency)?),
            starts: 0,
            first_reader: None,
            paired: false,
            early: Vec::new(),
        })
    }

    /// Setup: one transaction commits the row of each wallet and the opening entry.
    fn open(state: &mut State, ctx: &mut Ctx<Msg>, params: &Params) -> Result<(), Error> {
        let mut wallets = Vec::new();
        for (row, opening) in state.rows.iter().zip([OPENING, OPENING_2]) {
            wallets.push((*row, params.money(opening)?));
        }
        let version = state.versions.commit(&wallets)?;
        let mut total = Money::zero(state.currency);
        let mut credits = Vec::new();
        for (wallet, opening) in wallets {
            // An opening balance in another currency stops the run here.
            total = total.checked_add(opening)?;
            credits.push(Leg::credit(wallet, opening)?);
            let mut row = Fields::new();
            row.insert(Slug::new("balance")?, Value::Money(opening.to_wire()))?;
            row.insert(Slug::new("version")?, stamp(version)?)?;
            let marker = ctx.marker("opening")?;
            state.accounts.insert(ctx, wallet, row, marker)?;
        }
        let mut legs = vec![Leg::debit(SETTLEMENT_BANK, total)?];
        legs.append(&mut credits);
        Self::post(state, ctx, "opening", &legs)
    }

    /// Posts one entry. The model builds each set from one positive amount and two accounts of
    /// the chart, so the ledger never refuses it.
    fn post(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        reference: &str,
        legs: &[Leg],
    ) -> Result<(), Error> {
        let balanced = state
            .ledger
            .check(legs)
            .map_err(|_| Error::AmountOverflow)?;
        state
            .ledger
            .commit(ctx, reference, balanced, Annotations::NONE)
            .map(|_| ())
    }

    /// The channel of withdrawal `i` sends it, once, and waits for the reply.
    fn send(state: &mut State, ctx: &mut Ctx<Msg>, i: TxId) -> Result<(), Error> {
        let latency = state.latency;
        let tx = state.tx_mut(i)?;
        if tx.sent {
            return Ok(());
        }
        let from = channel(i)?;
        let marker = ctx.marker(if i == 0 {
            "first-request"
        } else {
            "second-request"
        })?;
        let request = Message::new(
            EdgeId::new(from.request)?,
            Slug::new("withdraw")?,
            Msg::Request(i),
        )
        .latency(latency)
        .reference(Text::new(from.reference)?)
        .amount(tx.amount)
        .on_send(marker);
        ctx.send(request)?;
        tx.sent = true;
        tx.channel.set(ctx, "waiting", Annotations::NONE)?;
        Ok(())
    }

    /// The payments service has withdrawal `i`. With a pair, the schedule starts when it has both.
    fn arrived(state: &mut State, ctx: &mut Ctx<Msg>, i: TxId) -> Result<(), Error> {
        state.tx_mut(i)?.arrived = true;
        if !state.paired {
            return Self::alone(state, ctx, i);
        }
        if state.txs.iter().all(|t| t.arrived) {
            // One timer for each step, so that the invariants are checked after each one.
            for step in core::mem::take(&mut state.early) {
                ctx.set_timer(id(PAYMENTS)?, Duration::ZERO, Msg::Scheduled(step))?;
            }
        }
        Ok(())
    }

    /// Transaction `i` does all its steps on its own, the first one now.
    fn alone(state: &mut State, ctx: &mut Ctx<Msg>, i: TxId) -> Result<(), Error> {
        let owed = state.ops.len();
        state.tx_mut(i)?.owed = owed;
        Self::continued(state, ctx, i)
    }

    /// The schedule gives transaction `i` one step.
    fn scheduled(state: &mut State, ctx: &mut Ctx<Msg>, i: TxId) -> Result<(), Error> {
        if !state.paired {
            state.paired = true;
            for other in 0..state.txs.len() {
                Self::send(state, ctx, other)?;
            }
        }
        if state.txs.iter().any(|t| !t.arrived) {
            state.early.push(i);
            return Ok(());
        }
        let tx = state.tx_mut(i)?;
        match tx.phase {
            Phase::BackingOff | Phase::Committed | Phase::Rejected | Phase::Failed => Ok(()),
            // Behind a lock, or behind steps that a lock made late: keep the order.
            Phase::Blocked => Self::owe(tx),
            Phase::Idle | Phase::Active if tx.owed > 0 => Self::owe(tx),
            Phase::Idle | Phase::Active => Self::step(state, ctx, i),
        }
    }

    fn owe(tx: &mut Tx) -> Result<(), Error> {
        tx.owed = tx.owed.checked_add(1).ok_or(Error::CounterOverflow)?;
        Ok(())
    }

    /// The timer for a late step of transaction `i`.
    fn continued(state: &mut State, ctx: &mut Ctx<Msg>, i: TxId) -> Result<(), Error> {
        let tx = state.tx_mut(i)?;
        tx.timer = None;
        tx.owed = tx.owed.saturating_sub(1);
        Self::step(state, ctx, i)?;
        Self::follow(state, ctx, i)
    }

    /// Plans the next late step of transaction `i`, if it has one and can do it.
    fn follow(state: &mut State, ctx: &mut Ctx<Msg>, i: TxId) -> Result<(), Error> {
        let gap = state.step_gap;
        let tx = state.tx_mut(i)?;
        if tx.phase == Phase::Active && tx.owed > 0 && tx.timer.is_none() {
            tx.timer = Some(ctx.set_timer(id(PAYMENTS)?, gap, Msg::Continue(i))?);
        }
        Ok(())
    }

    /// Transaction `i` starts again after an abort.
    fn retry(state: &mut State, ctx: &mut Ctx<Msg>, i: TxId) -> Result<(), Error> {
        let marker = ctx.marker("retry")?;
        let tx = state.tx_mut(i)?;
        tx.attempt = tx.attempt.checked_add(1).ok_or(Error::CounterOverflow)?;
        tx.phase = Phase::Idle;
        // A new attempt has no error yet, so the next abort shows its own.
        let fields = [
            ("state", word("retrying")?),
            ("attempt", attempts(tx)?),
            ("error", Value::Null),
        ];
        Self::mark(state, ctx, i, &fields, marker)?;
        Self::alone(state, ctx, i)
    }

    /// Transaction `i` does its next step.
    fn step(state: &mut State, ctx: &mut Ctx<Msg>, i: TxId) -> Result<(), Error> {
        if state.tx(i)?.phase == Phase::Idle {
            Self::begin(state, i)?;
        }
        let tx = state.tx(i)?;
        let Some(op) = state.ops.get(tx.next).copied() else {
            return Ok(());
        };
        match op {
            Op::Commit => Self::commit(state, ctx, i),
            Op::Write if tx.result()?.is_none() => Self::reject(state, ctx, i),
            Op::Read | Op::Write | Op::Update => Self::access(state, ctx, i, op),
        }
    }

    /// Transaction `i` asks for the locks of `op`, one row at a time in the order of the rows.
    /// It waits for the first lock that it cannot have. When it has them all, it does `op`.
    fn access(state: &mut State, ctx: &mut Ctx<Msg>, i: TxId, op: Op) -> Result<(), Error> {
        let own = state.tx(i)?.row;
        let shares = op != Op::Write && state.isolation.locks_reads();
        for row in state.rows {
            let mode = if op != Op::Read && *row == own {
                Mode::Exclusive
            } else if shares {
                Mode::Shared
            } else {
                continue;
            };
            if state.locks.request(i, row, mode) == Grant::Waiting {
                return Self::wait(state, ctx, i);
            }
        }
        Self::apply(state, ctx, i, op)
    }

    /// The transaction starts: it gets its place in the order of starts, and its snapshot.
    fn begin(state: &mut State, i: TxId) -> Result<(), Error> {
        state.starts = state.starts.checked_add(1).ok_or(Error::CounterOverflow)?;
        let (started, snapshot) = (state.starts, state.versions.snapshot());
        let tx = state.tx_mut(i)?;
        tx.started = started;
        tx.snapshot = snapshot;
        tx.phase = Phase::Active;
        state.dependencies.begin(i, snapshot);
        Ok(())
    }

    /// Transaction `i` waits for a lock. If that makes a deadlock, the victim aborts.
    fn wait(state: &mut State, ctx: &mut Ctx<Msg>, i: TxId) -> Result<(), Error> {
        let marker = ctx.marker("lock-wait")?;
        state.tx_mut(i)?.phase = Phase::Blocked;
        Self::mark(state, ctx, i, &[("state", word("blocked")?)], marker)?;
        let cycle = state.locks.deadlock(i);
        let victim = cycle
            .into_iter()
            .filter_map(|t| Some((state.txs.get(t)?.started, t)))
            .max();
        match victim {
            Some((_, victim)) => Self::abort(state, ctx, victim, AbortReason::Deadlock),
            None => Ok(()),
        }
    }

    /// Ends the locks of transaction `i`. Each transaction that waited for them continues the
    /// step it was in.
    fn release(state: &mut State, ctx: &mut Ctx<Msg>, i: TxId) -> Result<(), Error> {
        for next in state.locks.release(i) {
            if let Some(op) = state.ops.get(state.tx(next)?.next).copied() {
                Self::access(state, ctx, next, op)?;
                Self::follow(state, ctx, next)?;
            }
        }
        Ok(())
    }

    /// Transaction `i` has the locks it needs, if any: it reads the wallets or writes its own.
    fn apply(state: &mut State, ctx: &mut Ctx<Msg>, i: TxId, op: Op) -> Result<(), Error> {
        let (row, snapshot) = {
            let tx = state.tx(i)?;
            (tx.row, tx.snapshot)
        };
        let writes = op != Op::Read;
        // First writer wins: a row that changed after the snapshot cannot be written.
        let changed = state.versions.latest(row)?.number > snapshot;
        if writes && state.isolation.uses_snapshot() && changed {
            return Self::abort(state, ctx, i, AbortReason::WriteConflict);
        }
        if state.tx(i)?.phase == Phase::Blocked {
            let marker = ctx.marker("lock-granted")?;
            state.tx_mut(i)?.phase = Phase::Active;
            Self::mark(state, ctx, i, &[("state", word("processing")?)], marker)?;
        }
        if op != Op::Write {
            Self::read(state, ctx, i)?;
        }
        if writes {
            let Some(new) = state.tx(i)?.result()? else {
                return Self::reject(state, ctx, i);
            };
            let marker = ctx.marker("first-write")?;
            Self::note(
                state,
                ctx,
                i,
                &[("write", Value::Money(new.to_wire()))],
                marker,
            )?;
            state.tx_mut(i)?.write = Some(new);
            state.dependencies.write(i, row);
        }
        let tx = state.tx_mut(i)?;
        tx.next = tx.next.checked_add(1).ok_or(Error::CounterOverflow)?;
        Self::record(state, ctx, i)
    }

    /// Transaction `i` reads every wallet in one statement, all at one moment: at its snapshot,
    /// or now.
    fn read(state: &mut State, ctx: &mut Ctx<Msg>, i: TxId) -> Result<(), Error> {
        let at = if state.isolation.uses_snapshot() {
            state.tx(i)?.snapshot
        } else {
            state.versions.snapshot()
        };
        let mut total = Money::zero(state.currency);
        let mut newest = 0;
        for row in state.rows {
            let seen = state.versions.as_of(row, at)?;
            total = total.checked_add(seen.balance)?;
            newest = newest.max(seen.number);
            state.dependencies.read(i, row);
            let tx = state.tx_mut(i)?;
            if tx.row == *row {
                tx.own = Some(seen.balance);
            }
        }
        state.tx_mut(i)?.read = Some(total);
        let first = *state.first_reader.get_or_insert(i) == i;
        let marker = ctx.marker(if first { "first-read" } else { "second-read" })?;
        let fields = [
            ("read", Value::Money(total.to_wire())),
            ("version", stamp(newest)?),
            ("write", Value::Null),
        ];
        Self::note(state, ctx, i, &fields, marker)
    }

    /// The payments service records that transaction `i` started, once. It does so after the first
    /// read of the transaction, or before the first change of its state.
    fn record(state: &mut State, ctx: &mut Ctx<Msg>, i: TxId) -> Result<(), Error> {
        let key = channel(i)?.reference;
        if state.withdrawals.get(key).is_some() {
            return Ok(());
        }
        let mut row = Fields::new();
        row.insert(Slug::new("attempt")?, attempts(state.tx(i)?)?)?;
        row.insert(Slug::new("state")?, word("processing")?)?;
        state.withdrawals.insert(ctx, key, row, Annotations::NONE)
    }

    /// Changes the state of transaction `i` in the table of the payments service.
    fn mark(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        i: TxId,
        fields: &[(&str, Value)],
        annotations: Annotations,
    ) -> Result<(), Error> {
        Self::record(state, ctx, i)?;
        state
            .withdrawals
            .update(ctx, channel(i)?.reference, fields, annotations)
            .map(|_| ())
    }

    /// Changes the row of transaction `i` in `transactions`, or inserts it.
    fn note(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        i: TxId,
        fields: &[(&str, Value)],
        annotations: Annotations,
    ) -> Result<(), Error> {
        let key = channel(i)?.reference;
        if state.transactions.get(key).is_some() {
            state
                .transactions
                .update(ctx, key, fields, annotations)
                .map(|_| ())
        } else {
            let mut row = Fields::new();
            for (name, value) in fields {
                row.insert(Slug::new(name)?, value.clone())?;
            }
            state.transactions.insert(ctx, key, row, annotations)
        }
    }

    /// Transaction `i` commits: the new version, the ledger entry, then the locks. With
    /// `serializable-snapshot` it aborts instead if its dependencies are dangerous.
    fn commit(state: &mut State, ctx: &mut Ctx<Msg>, i: TxId) -> Result<(), Error> {
        if state.isolation == Isolation::SerializableSnapshot && state.dependencies.dangerous(i) {
            return Self::abort(state, ctx, i, AbortReason::SerializationFailure);
        }
        let tx = state.tx(i)?;
        let (row, amount, new) = (tx.row, tx.amount, tx.write.ok_or(Error::UnknownRow)?);
        let second = state.txs.iter().any(|t| t.phase == Phase::Committed);
        let version = state.versions.commit(&[(row, new)])?;
        state.dependencies.commit(i, version);
        let marker = ctx.marker(if second {
            "second-commit"
        } else {
            "first-commit"
        })?;
        state.accounts.update(
            ctx,
            row,
            &[
                ("balance", Value::Money(new.to_wire())),
                ("version", stamp(version)?),
            ],
            marker,
        )?;
        let legs = [
            Leg::debit(row, amount)?,
            Leg::credit(SETTLEMENT_BANK, amount)?,
        ];
        Self::post(state, ctx, channel(i)?.reference, &legs)?;
        if state.balance()? != state.ledger_balance()? {
            ctx.record_marker(Some(id(ACCOUNTS)?), "lost-update")?;
        }
        if state.balance()?.is_negative() {
            ctx.record_marker(Some(id(ACCOUNTS)?), "write-skew")?;
        }
        Self::end(state, ctx, i, Phase::Committed, Annotations::NONE)
    }

    /// The balance is too low for transaction `i`.
    fn reject(state: &mut State, ctx: &mut Ctx<Msg>, i: TxId) -> Result<(), Error> {
        let marker = ctx.marker("rejected")?;
        Self::end(state, ctx, i, Phase::Rejected, marker)
    }

    /// The store aborts transaction `i`. It retries, or it is `failed` after its last attempt.
    fn abort(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        i: TxId,
        reason: AbortReason,
    ) -> Result<(), Error> {
        state.dependencies.forget(i);
        let marker = ctx.marker(reason.as_str())?;
        let fields = [
            ("state", word("aborted")?),
            ("error", word(reason.as_str())?),
        ];
        Self::mark(state, ctx, i, &fields, marker)?;
        let (max, after) = (state.max_attempts, state.retry_after);
        let tx = state.tx_mut(i)?;
        tx.next = 0;
        tx.owed = 0;
        tx.read = None;
        tx.own = None;
        tx.write = None;
        if tx.attempt >= max {
            let marker = ctx.marker("failed")?;
            return Self::end(state, ctx, i, Phase::Failed, marker);
        }
        tx.phase = Phase::BackingOff;
        ctx.set_timer(id(PAYMENTS)?, after, Msg::Retry(i))?;
        Self::release(state, ctx, i)
    }

    /// Transaction `i` ends. The service replies to its channel, and its locks are released.
    fn end(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        i: TxId,
        phase: Phase,
        annotations: Annotations,
    ) -> Result<(), Error> {
        let ended = match phase {
            Phase::Rejected => "rejected",
            Phase::Failed => "failed",
            _ => "committed",
        };
        Self::mark(state, ctx, i, &[("state", word(ended)?)], annotations)?;
        let latency = state.latency;
        let to = channel(i)?;
        let tx = state.tx_mut(i)?;
        tx.phase = phase;
        tx.owed = 0;
        ctx.send(
            Message::new(
                EdgeId::new(to.reply)?,
                Slug::new(reply_word(phase))?,
                Msg::Result(i),
            )
            .latency(latency)
            .reference(Text::new(to.reference)?)
            .amount(tx.amount),
        )?;
        Self::release(state, ctx, i)
    }

    /// The channel of withdrawal `i` has the result.
    fn reported(state: &mut State, ctx: &mut Ctx<Msg>, i: TxId) -> Result<(), Error> {
        state.tx_mut(i)?.reported = true;
        let all = state.txs.iter().all(|t| t.reported);
        // The fault gave the database the state `processing`. It ends when no channel waits, just
        // before the last channel shows its result: a phone then ends on the final balances.
        if all && state.paired {
            state.database.set(ctx, "idle", Annotations::NONE)?;
        }
        let tx = state.tx_mut(i)?;
        let told = reply_word(tx.phase);
        tx.channel.set(ctx, told, Annotations::NONE)?;
        // With no fault, the customer uses the other channel after this reply.
        for other in 0..state.txs.len() {
            Self::send(state, ctx, other)?;
        }
        if all {
            ctx.record_marker(None, "done")?;
        }
        Ok(())
    }
}

impl Model for BalanceIsolation {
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
        &[FaultKind::ConcurrentPair]
    }

    fn concurrent_pair(&self, params: &Params) -> Result<Option<PairShape>, Error> {
        let steps = u8::try_from(ops(params)?.len()).map_err(|_| Error::InvalidPair)?;
        let lane = |i| -> Result<LaneSpec, Error> {
            Ok(LaneSpec {
                reference: Text::new(channel(i)?.reference)?,
                steps,
            })
        };
        PairShape::new(lane(0)?, lane(1)?).map(Some)
    }

    fn actors(&self, _: &Params) -> Result<Vec<Actor>, Error> {
        let mut actors = Vec::new();
        for from in CHANNELS {
            actors.push(actor(from.actor, "client")?);
        }
        actors.push(actor(PAYMENTS, "service")?);
        actors.push(actor(ACCOUNTS, "store")?);
        actors.push(actor(LEDGER, "store")?);
        Ok(actors)
    }

    fn edges(&self, _: &Params) -> Result<Vec<Edge>, Error> {
        let mut edges = Vec::new();
        for c in CHANNELS {
            edges.push(edge(c.request, c.actor, PAYMENTS)?);
            edges.push(edge(c.reply, PAYMENTS, c.actor)?);
        }
        Ok(edges)
    }

    fn invariants(&self, params: &Params) -> Result<Vec<Box<dyn Invariant<State>>>, Error> {
        let mut all: Vec<Box<dyn Invariant<State>>> = vec![
            Box::new(BalanceMatchesLedger(Slug::new(BALANCE_MATCHES_LEDGER)?)),
            Box::new(DebitsEqualCredits::new(params.money(OPENING)?.currency())?),
        ];
        if rows(params)? == TWO_WALLETS {
            all.push(Box::new(CombinedNotNegative(Slug::new(
                COMBINED_NOT_NEGATIVE,
            )?)));
        }
        Ok(all)
    }

    fn init(&self, params: &Params, ctx: &mut Ctx<Msg>) -> Result<State, Error> {
        let mut state = Self::state(params)?;
        Self::open(&mut state, ctx, params)?;
        // A timer, so that the invariants are checked for the opening balances on their own.
        ctx.set_timer(id(CHANNELS[0].actor)?, Duration::ZERO, Msg::Send(0))?;
        Ok(state)
    }

    fn handle(&self, state: &mut State, next: Next<Msg>, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        match next {
            Next::Step(step) => {
                let i = match step.lane {
                    Lane::A => 0,
                    Lane::B => 1,
                };
                Self::scheduled(state, ctx, i)
            }
            Next::Woke(t) => match t.data {
                Msg::Send(i) => Self::send(state, ctx, i),
                Msg::Continue(i) => Self::continued(state, ctx, i),
                Msg::Scheduled(i) => Self::scheduled(state, ctx, i),
                Msg::Retry(i) => Self::retry(state, ctx, i),
                Msg::Request(_) | Msg::Result(_) => Ok(()),
            },
            Next::Delivered(d) => match d.data {
                Msg::Request(i) => Self::arrived(state, ctx, i),
                Msg::Result(i) => Self::reported(state, ctx, i),
                Msg::Send(_) | Msg::Continue(_) | Msg::Scheduled(_) | Msg::Retry(_) => Ok(()),
            },
            // No message is injected and there is no rail, so nothing else comes due.
            _ => Ok(()),
        }
    }
}
