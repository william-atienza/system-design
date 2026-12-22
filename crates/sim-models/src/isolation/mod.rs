//! Isolation behaviours (P1-04, lesson B3): two transactions use one wallet balance at the same
//! time. Read committed loses one of the two debits. Four other behaviours prevent the loss.
//!
//! This is slice 1: the store, the version store ([`versions`]), the lock manager ([`locks`])
//! and the lost-update scenario (MF-09). Write skew comes with slice 2. The expected result of
//! each behaviour, with sources, is in `docs/models/isolation-matrix.md`.
//!
//! # The model
//!
//! A wallet holds `opening`. Two withdrawals, `w-1` and `w-2`, each run as one database
//! transaction (`tx-1` and `tx-2`). With `update` = `read-then-write` a transaction has three
//! atomic steps:
//!
//! 1. **Read** the balance.
//! 2. **Write** the balance that it read minus its amount. If the balance is too low, it rejects
//!    the withdrawal.
//! 3. **Commit.** The new balance becomes the last committed version, and the ledger gets one
//!    entry, Dr `wallet` and Cr `settlement-bank`.
//!
//! If both transactions read 500.00 before one commits, the second commit replaces the first
//! result. The ledger has two debits and the balance shows one. No error occurs.
//!
//! # Schedule
//!
//! With no fault, `tx-2` starts after `tx-1` ends, so every behaviour is correct. The
//! `concurrent-pair` fault on `accounts` makes the steps interleave. The seed of the run picks
//! one of the 20 schedules (6 with `conditional`), or the fault's `schedule` names one, such as
//! `abbaab`. Lane `a` is `tx-1`. This is the P0-57 hook, so the race explorer (P0-59) can run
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
//! behaviours differ in the read and in a check before the write.
//!
//! | `isolation` | Read | Check before the write |
//! | --- | --- | --- |
//! | `read-committed` | last committed version, no lock | none |
//! | `repeatable-read-locking` | last committed version, shared lock until the end | none |
//! | `snapshot` | version at the first step, no lock | abort if the row has a newer version |
//! | `serializable-locking` | as `repeatable-read-locking` | none |
//! | `serializable-snapshot` | as `snapshot` | as `snapshot` |
//!
//! In this scenario both transactions read and write one row by its key. Thus the two locking
//! behaviours give the same events, and so do the two snapshot behaviours. The difference is in
//! write skew. Slice 2 adds it with the scenarios that show it: locks on predicates for
//! `serializable-locking`, and read-write dependencies for `serializable-snapshot`.
//!
//! # Deadlock
//!
//! After each wait, the lock manager looks for a cycle in its wait-for graph. **The victim is the
//! transaction in the cycle that started last.** A retry counts as a new start, so an older
//! transaction always completes. The victim aborts, its locks are released, and it retries.
//!
//! # Actors and edges
//!
//! | Actor | Kind | Role |
//! | --- | --- | --- |
//! | `app` | `client` | Receives the result of each withdrawal |
//! | `tx-1`, `tx-2` | `service` | The two transactions |
//! | `accounts` | `store` | The tables `accounts` and `transactions` |
//! | `ledger` | `store` | The journal (P1-03) |
//!
//! | Edge | From | To | Carries |
//! | --- | --- | --- | --- |
//! | `tx-1-to-app` | `tx-1` | `app` | `done`, `rejected`, `failed` |
//! | `tx-2-to-app` | `tx-2` | `app` | `done`, `rejected`, `failed` |
//!
//! # State words and rows
//!
//! - A transaction: `idle`, `processing`, `blocked` (waits for a lock), `aborted`, `retrying`,
//!   and at the end `committed`, `rejected` (the balance is too low) or `failed` (it aborted
//!   `max-attempts` times). Only `committed` moves money.
//! - `accounts`, row `wallet`: `balance` and `version` (`v1`, `v2`, ...).
//! - `transactions`, rows `w-1` and `w-2`: `read` and `version` (what it read), `write` (its new
//!   balance, not committed), `attempt`, and `error` (`deadlock` or `write-conflict`) from an
//!   abort to the retry.
//!
//! # Parameters
//!
//! | Name | Kind | Default | Bounds |
//! | --- | --- | --- | --- |
//! | `isolation` | choice | `serializable-snapshot` | the five behaviours |
//! | `opening` | money | 500.00 EUR | 1 to 10^13 minor units; EUR, PHP, JPY or KWD |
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
//! lock, so a transaction has two steps. It is safe with `read-committed` too.
//!
//! `lock-order` and `limit-counter` are for the scenarios of P1-59. This scenario locks one row
//! and has no limit, so they change nothing here.
//!
//! Another currency in `amount-1` or `amount-2` ends the run with [`Error::CurrencyMismatch`].
//!
//! # Invariants
//!
//! - `balance-matches-ledger` ("The wallet balance equals its ledger balance"): `measured` is
//!   the last committed balance, `expected` is the balance from the postings. A lost debit of
//!   120.00 EUR shows a discrepancy of +120.00 EUR.
//! - `debits-equal-credits` ([`DebitsEqualCredits`]): it holds in every run. The books balance
//!   while the stored balance is wrong.
//!
//! # Markers
//!
//! | Marker | On |
//! | --- | --- |
//! | `opening` | the `row-insert` of the wallet |
//! | `first-read`, `second-read` | the row of the first and the second transaction that reads |
//! | `first-write` | the first new balance, not committed |
//! | `lock-wait` | the first change to `blocked` |
//! | `lock-granted` | the first change from `blocked` to `processing` |
//! | `deadlock` | the first change to `aborted` because of a deadlock |
//! | `write-conflict` | the first change to `aborted` because of a newer version |
//! | `retry` | the first change to `retrying` |
//! | `first-commit`, `second-commit` | the `row-update` of the wallet |
//! | `lost-update` | a `marker` event on `accounts`: the balance first differs from the ledger |
//! | `rejected` | the first change to `rejected` |
//! | `failed` | the first change to `failed` |
//! | `done` | a `marker` event on `app`: it has the result of both withdrawals |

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
use sim_core::trace::{Actor, Annotations, Edge, Fields, Quantity, Value};
use sim_core::{
    ActorId, Duration, EdgeId, Error, FaultKind, Invariant, Lane, Money, Next, Outcome, Slug, Text,
};

use crate::ledger::{AccountSpec, AccountType, Chart, Ledger, Leg};
use locks::{Grant, Locks, Mode, TxId};
use versions::{Version, Versions};

/// The model's id.
pub const ID: &str = "balance-isolation";

/// The isolation behaviour of both transactions.
pub const ISOLATION: &str = "isolation";
/// The wallet's opening balance.
pub const OPENING: &str = "opening";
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
/// One-way latency from a transaction to the app.
pub const LATENCY: &str = "latency";

/// The id of the "The wallet balance equals its ledger balance" invariant.
pub const BALANCE_MATCHES_LEDGER: &str = "balance-matches-ledger";

/// Every marker the model records, each at most once per run.
pub const MARKERS: &[&str] = &[
    "opening",
    "first-read",
    "second-read",
    "first-write",
    "lock-wait",
    "lock-granted",
    "deadlock",
    "write-conflict",
    "retry",
    "first-commit",
    "second-commit",
    "lost-update",
    "rejected",
    "failed",
    "done",
];

const APP: &str = "app";
const ACCOUNTS: &str = "accounts";
const LEDGER: &str = "ledger";
/// Each transaction's actor, edge to the app and withdrawal reference.
const TXS: [(&str, &str, &str); 2] = [
    ("tx-1", "tx-1-to-app", "w-1"),
    ("tx-2", "tx-2-to-app", "w-2"),
];

const WALLET: &str = "wallet";
const SETTLEMENT_BANK: &str = "settlement-bank";

const CHART: &[AccountSpec] = &[
    AccountSpec {
        id: SETTLEMENT_BANK,
        kind: AccountType::Asset,
    },
    AccountSpec {
        id: WALLET,
        kind: AccountType::Liability,
    },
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
    money(OPENING, 10_000_000_000_000, 50_000),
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
}

impl AbortReason {
    /// The word in the trace, for the marker and for the `error` field.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Deadlock => "deadlock",
            Self::WriteConflict => "write-conflict",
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

fn ops(params: &Params) -> Result<&'static [Op], Error> {
    Ok(match params.choice(UPDATE)? {
        "conditional" => CONDITIONAL,
        _ => READ_THEN_WRITE,
    })
}

/// What travels on messages and timers.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Msg {
    /// Timer: the transaction does the next step it is due.
    Continue(TxId),
    /// Timer: the transaction starts again after an abort.
    Retry(TxId),
    /// The result of a withdrawal, on its way to the app.
    Result(TxId),
}

/// One of the two transactions.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Tx {
    amount: Money,
    chip: Status,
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
    read: Option<Money>,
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

    /// The balance it read in its current attempt.
    #[must_use]
    pub const fn read(&self) -> Option<Money> {
        self.read
    }

    /// The balance it read minus its amount, or `None` if that is below zero.
    fn result(&self) -> Result<Option<Money>, Error> {
        let read = self.read.ok_or(Error::UnknownRow)?;
        let new = read.checked_sub(self.amount)?;
        Ok((!new.is_negative()).then_some(new))
    }
}

/// Everything the actors know.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    isolation: Isolation,
    ops: &'static [Op],
    max_attempts: u32,
    step_gap: Duration,
    retry_after: Duration,
    latency: Duration,
    txs: Vec<Tx>,
    locks: Locks,
    versions: Versions,
    accounts: Table,
    transactions: Table,
    ledger: Ledger,
    starts: u32,
    first_reader: Option<TxId>,
    /// `true` once a `concurrent-pair` fault sets the schedule.
    paired: bool,
}

impl State {
    /// The isolation behaviour of this run.
    #[must_use]
    pub const fn isolation(&self) -> Isolation {
        self.isolation
    }

    /// The two transactions, `tx-1` first.
    #[must_use]
    pub fn txs(&self) -> &[Tx] {
        &self.txs
    }

    /// The wallet's last committed balance.
    ///
    /// # Errors
    /// None in practice: setup commits the opening balance.
    pub fn balance(&self) -> Result<Money, Error> {
        Ok(self.versions.latest(WALLET)?.balance)
    }

    /// The wallet's balance from the ledger's postings.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`] if the sum does not fit.
    pub fn ledger_balance(&self) -> Result<Money, Error> {
        self.ledger.balance(WALLET)?.ok_or(Error::UnknownRow)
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

fn id(s: &str) -> Result<ActorId, Error> {
    ActorId::new(s)
}

fn word(s: &str) -> Result<Value, Error> {
    Ok(Value::Text(Text::new(s)?))
}

fn stamp(version: u32) -> Result<Value, Error> {
    word(&format!("v{version}"))
}

fn names(i: TxId) -> Result<(&'static str, &'static str, &'static str), Error> {
    TXS.get(i).copied().ok_or(Error::UnknownRow)
}

fn attempts(tx: &Tx) -> Result<Value, Error> {
    let qty = i128::from(tx.attempt);
    Ok(Value::Quantity(Quantity::new(qty, Slug::new("attempts")?)))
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

impl BalanceIsolation {
    /// The state before anything happens, from the parameters.
    fn state(params: &Params) -> Result<State, Error> {
        let currency = params.money(OPENING)?.currency();
        let mut txs = Vec::new();
        for ((name, _, _), amount) in TXS.into_iter().zip([AMOUNT_1, AMOUNT_2]) {
            let amount = params.money(amount)?;
            if amount.currency() != currency {
                return Err(Error::CurrencyMismatch);
            }
            txs.push(Tx {
                amount,
                chip: Status::new(id(name)?, "idle")?,
                phase: Phase::Idle,
                attempt: 1,
                next: 0,
                owed: 0,
                timer: None,
                started: 0,
                snapshot: 0,
                read: None,
                write: None,
                reported: false,
            });
        }
        Ok(State {
            isolation: isolation_of(params)?,
            ops: ops(params)?,
            max_attempts: number(params, MAX_ATTEMPTS)?,
            step_gap: params.duration(STEP_GAP)?,
            retry_after: params.duration(RETRY_AFTER)?,
            latency: params.duration(LATENCY)?,
            txs,
            locks: Locks::default(),
            versions: Versions::default(),
            accounts: Table::new(id(ACCOUNTS)?, "accounts")?,
            transactions: Table::new(id(ACCOUNTS)?, "transactions")?,
            ledger: Ledger::new(id(LEDGER)?, Chart::new(CHART, currency)?),
            starts: 0,
            first_reader: None,
            paired: false,
        })
    }

    /// Setup: the wallet row and the opening entry.
    fn open(state: &mut State, ctx: &mut Ctx<Msg>, opening: Money) -> Result<(), Error> {
        let version = state.versions.commit(WALLET, opening)?;
        let mut row = Fields::new();
        row.insert(Slug::new("balance")?, Value::Money(opening.to_wire()))?;
        row.insert(Slug::new("version")?, stamp(version)?)?;
        let marker = ctx.marker("opening")?;
        state.accounts.insert(ctx, WALLET, row, marker)?;
        let legs = [
            Leg::debit(SETTLEMENT_BANK, opening)?,
            Leg::credit(WALLET, opening)?,
        ];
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

    /// Makes transaction `i` do all its steps on its own, the first one after `after`.
    fn start_alone(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        i: TxId,
        after: Duration,
    ) -> Result<(), Error> {
        let owed = state.ops.len();
        let timer = ctx.set_timer(id(names(i)?.0)?, after, Msg::Continue(i))?;
        let tx = state.tx_mut(i)?;
        tx.owed = owed;
        tx.timer = Some(timer);
        Ok(())
    }

    /// The schedule gives transaction `i` one step.
    fn scheduled(state: &mut State, ctx: &mut Ctx<Msg>, i: TxId) -> Result<(), Error> {
        if !state.paired {
            state.paired = true;
            // The schedule replaces the start that setup planned.
            for tx in state.txs.iter_mut().filter(|t| t.phase == Phase::Idle) {
                tx.owed = 0;
                if let Some(timer) = tx.timer.take() {
                    ctx.cancel_timer(timer)?;
                }
            }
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
            tx.timer = Some(ctx.set_timer(id(names(i)?.0)?, gap, Msg::Continue(i))?);
        }
        Ok(())
    }

    /// Transaction `i` starts again after an abort.
    fn retry(state: &mut State, ctx: &mut Ctx<Msg>, i: TxId) -> Result<(), Error> {
        let owed = state.ops.len();
        let marker = ctx.marker("retry")?;
        let tx = state.tx_mut(i)?;
        tx.attempt = tx.attempt.checked_add(1).ok_or(Error::CounterOverflow)?;
        tx.owed = owed;
        tx.phase = Phase::Idle;
        tx.chip.set(ctx, "retrying", marker)?;
        // A new attempt has no error yet, so the next abort shows its own.
        let fields = [("attempt", attempts(tx)?), ("error", Value::Null)];
        Self::note(state, ctx, i, &fields, Annotations::NONE)?;
        Self::continued(state, ctx, i)
    }

    /// Transaction `i` does its next step.
    fn step(state: &mut State, ctx: &mut Ctx<Msg>, i: TxId) -> Result<(), Error> {
        if state.tx(i)?.phase == Phase::Idle {
            Self::begin(state, ctx, i)?;
        }
        let tx = state.tx(i)?;
        let Some(op) = state.ops.get(tx.next).copied() else {
            return Ok(());
        };
        let mode = match op {
            Op::Commit => return Self::commit(state, ctx, i),
            Op::Read if state.isolation.locks_reads() => Mode::Shared,
            Op::Read => return Self::apply(state, ctx, i, op),
            Op::Write if tx.result()?.is_none() => return Self::reject(state, ctx, i),
            Op::Write | Op::Update => Mode::Exclusive,
        };
        match state.locks.request(i, WALLET, mode) {
            Grant::Granted => Self::apply(state, ctx, i, op),
            Grant::Waiting => Self::wait(state, ctx, i),
        }
    }

    /// The transaction starts: it gets its place in the order of starts, and its snapshot.
    fn begin(state: &mut State, ctx: &mut Ctx<Msg>, i: TxId) -> Result<(), Error> {
        state.starts = state.starts.checked_add(1).ok_or(Error::CounterOverflow)?;
        let (started, snapshot) = (state.starts, state.versions.snapshot());
        let tx = state.tx_mut(i)?;
        tx.started = started;
        tx.snapshot = snapshot;
        tx.phase = Phase::Active;
        if tx.chip.is("idle") {
            tx.chip.set(ctx, "processing", Annotations::NONE)?;
        }
        Ok(())
    }

    /// Transaction `i` waits for a lock. If that makes a deadlock, the victim aborts.
    fn wait(state: &mut State, ctx: &mut Ctx<Msg>, i: TxId) -> Result<(), Error> {
        let marker = ctx.marker("lock-wait")?;
        let tx = state.tx_mut(i)?;
        tx.phase = Phase::Blocked;
        tx.chip.set(ctx, "blocked", marker)?;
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

    /// Ends the locks of transaction `i`. Each transaction that waited for them completes the
    /// step it was in.
    fn release(state: &mut State, ctx: &mut Ctx<Msg>, i: TxId) -> Result<(), Error> {
        for next in state.locks.release(i) {
            if let Some(op) = state.ops.get(state.tx(next)?.next).copied() {
                Self::apply(state, ctx, next, op)?;
                Self::follow(state, ctx, next)?;
            }
        }
        Ok(())
    }

    /// Transaction `i` has the lock it needs, if any: it reads or writes the wallet.
    fn apply(state: &mut State, ctx: &mut Ctx<Msg>, i: TxId, op: Op) -> Result<(), Error> {
        let latest = state.versions.latest(WALLET)?;
        let snapshot = state.tx(i)?.snapshot;
        let writes = op != Op::Read;
        // First writer wins: a row that changed after the snapshot cannot be written.
        if writes && state.isolation.uses_snapshot() && latest.number > snapshot {
            return Self::abort(state, ctx, i, AbortReason::WriteConflict);
        }
        if state.tx(i)?.phase == Phase::Blocked {
            let marker = ctx.marker("lock-granted")?;
            let tx = state.tx_mut(i)?;
            tx.phase = Phase::Active;
            tx.chip.set(ctx, "processing", marker)?;
        }
        if op != Op::Write {
            let seen = if state.isolation.uses_snapshot() {
                state.versions.as_of(WALLET, snapshot)?
            } else {
                latest
            };
            Self::read(state, ctx, i, seen)?;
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
        }
        let tx = state.tx_mut(i)?;
        tx.next = tx.next.checked_add(1).ok_or(Error::CounterOverflow)?;
        Ok(())
    }

    /// Transaction `i` reads the version `seen` of the wallet.
    fn read(state: &mut State, ctx: &mut Ctx<Msg>, i: TxId, seen: Version) -> Result<(), Error> {
        let first = *state.first_reader.get_or_insert(i) == i;
        let marker = ctx.marker(if first { "first-read" } else { "second-read" })?;
        let tx = state.tx_mut(i)?;
        tx.read = Some(seen.balance);
        let fields = [
            ("read", Value::Money(seen.balance.to_wire())),
            ("version", stamp(seen.number)?),
            ("write", Value::Null),
        ];
        Self::note(state, ctx, i, &fields, marker)
    }

    /// Changes the row of transaction `i` in `transactions`, or inserts it.
    fn note(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        i: TxId,
        fields: &[(&str, Value)],
        annotations: Annotations,
    ) -> Result<(), Error> {
        let (_, _, key) = names(i)?;
        if state.transactions.get(key).is_some() {
            state
                .transactions
                .update(ctx, key, fields, annotations)
                .map(|_| ())
        } else {
            let mut row = Fields::new();
            row.insert(Slug::new("attempt")?, attempts(state.tx(i)?)?)?;
            for (name, value) in fields {
                row.insert(Slug::new(name)?, value.clone())?;
            }
            state.transactions.insert(ctx, key, row, annotations)
        }
    }

    /// Transaction `i` commits: the new version, the ledger entry, then the locks.
    fn commit(state: &mut State, ctx: &mut Ctx<Msg>, i: TxId) -> Result<(), Error> {
        let (_, _, reference) = names(i)?;
        let tx = state.tx(i)?;
        let (amount, new) = (tx.amount, tx.write.ok_or(Error::UnknownRow)?);
        let second = state.txs.iter().any(|t| t.phase == Phase::Committed);
        let version = state.versions.commit(WALLET, new)?;
        let marker = ctx.marker(if second {
            "second-commit"
        } else {
            "first-commit"
        })?;
        state.accounts.update(
            ctx,
            WALLET,
            &[
                ("balance", Value::Money(new.to_wire())),
                ("version", stamp(version)?),
            ],
            marker,
        )?;
        let legs = [
            Leg::debit(WALLET, amount)?,
            Leg::credit(SETTLEMENT_BANK, amount)?,
        ];
        Self::post(state, ctx, reference, &legs)?;
        if state.balance()? != state.ledger_balance()? {
            ctx.record_marker(Some(id(ACCOUNTS)?), "lost-update")?;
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
        let marker = ctx.marker(reason.as_str())?;
        state.tx_mut(i)?.chip.set(ctx, "aborted", marker)?;
        Self::note(
            state,
            ctx,
            i,
            &[("error", word(reason.as_str())?)],
            Annotations::NONE,
        )?;
        let (max, after) = (state.max_attempts, state.retry_after);
        let tx = state.tx_mut(i)?;
        tx.next = 0;
        tx.owed = 0;
        tx.read = None;
        tx.write = None;
        if tx.attempt >= max {
            let marker = ctx.marker("failed")?;
            return Self::end(state, ctx, i, Phase::Failed, marker);
        }
        tx.phase = Phase::BackingOff;
        ctx.set_timer(id(names(i)?.0)?, after, Msg::Retry(i))?;
        Self::release(state, ctx, i)
    }

    /// Transaction `i` ends. It tells the app, and its locks are released.
    fn end(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        i: TxId,
        phase: Phase,
        annotations: Annotations,
    ) -> Result<(), Error> {
        let (word, op) = match phase {
            Phase::Rejected => ("rejected", "rejected"),
            Phase::Failed => ("failed", "failed"),
            _ => ("committed", "done"),
        };
        let (_, edge, reference) = names(i)?;
        let latency = state.latency;
        let tx = state.tx_mut(i)?;
        tx.phase = phase;
        tx.owed = 0;
        tx.chip.set(ctx, word, annotations)?;
        ctx.send(
            Message::new(EdgeId::new(edge)?, Slug::new(op)?, Msg::Result(i))
                .latency(latency)
                .reference(Text::new(reference)?)
                .amount(tx.amount),
        )?;
        Self::release(state, ctx, i)?;
        // With no fault, the transactions run one after the other.
        let gap = state.step_gap;
        let waiting = state.txs.iter().position(|t| t.phase == Phase::Idle);
        match waiting {
            Some(next) if !state.paired => Self::start_alone(state, ctx, next, gap),
            _ => Ok(()),
        }
    }

    /// The app has the result of withdrawal `i`.
    fn reported(state: &mut State, ctx: &mut Ctx<Msg>, i: TxId) -> Result<(), Error> {
        state.tx_mut(i)?.reported = true;
        if state.txs.iter().all(|t| t.reported) {
            ctx.record_marker(Some(id(APP)?), "done")?;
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
                reference: Text::new(names(i)?.2)?,
                steps,
            })
        };
        PairShape::new(lane(0)?, lane(1)?).map(Some)
    }

    fn actors(&self, _: &Params) -> Result<Vec<Actor>, Error> {
        let mut actors = vec![actor(APP, "client")?];
        for (name, _, _) in TXS {
            actors.push(actor(name, "service")?);
        }
        actors.push(actor(ACCOUNTS, "store")?);
        actors.push(actor(LEDGER, "store")?);
        Ok(actors)
    }

    fn edges(&self, _: &Params) -> Result<Vec<Edge>, Error> {
        TXS.into_iter()
            .map(|(name, to_app, _)| edge(to_app, name, APP))
            .collect()
    }

    fn invariants(&self, params: &Params) -> Result<Vec<Box<dyn Invariant<State>>>, Error> {
        Ok(vec![
            Box::new(BalanceMatchesLedger(Slug::new(BALANCE_MATCHES_LEDGER)?)),
            Box::new(DebitsEqualCredits::new(params.money(OPENING)?.currency())?),
        ])
    }

    fn init(&self, params: &Params, ctx: &mut Ctx<Msg>) -> Result<State, Error> {
        let mut state = Self::state(params)?;
        Self::open(&mut state, ctx, params.money(OPENING)?)?;
        let gap = state.step_gap;
        Self::start_alone(&mut state, ctx, 0, gap)?;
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
                Msg::Continue(i) => Self::continued(state, ctx, i),
                Msg::Retry(i) => Self::retry(state, ctx, i),
                Msg::Result(_) => Ok(()),
            },
            Next::Delivered(d) => match d.data {
                Msg::Result(i) => Self::reported(state, ctx, i),
                Msg::Continue(_) | Msg::Retry(_) => Ok(()),
            },
            // No message is injected and there is no rail, so nothing else comes due.
            _ => Ok(()),
        }
    }
}
