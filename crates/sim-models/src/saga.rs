//! Transfer between two services (P1-06, lesson D3): no saga, and an orchestrated saga. A
//! partial transfer is the failure (MF-20, MF-22, MF-23).
//!
//! # The model
//!
//! The app asks for `transfers` transfers, one every `gap`. The sender's wallet and the
//! receiver's wallet are in two services. Each service commits alone, so no transaction covers
//! both. The transfers service calls the sender first and the receiver second:
//!
//! 1. `debit`: the sender posts Dr `wallet-a`, Cr `clearing`.
//! 2. `credit`: the receiver posts Dr `clearing`, Cr `wallet-b`.
//!
//! Between the two steps, the money is in the `clearing` account. Each entry balances, so no
//! step can create or lose money. Money can only stay in `clearing`.
//!
//! The `variant` parameter picks the design:
//!
//! - **`no-saga`** (naive): the transfers service keeps the transfer in memory only. It sends
//!   each step one time. A crash clears the memory. A refused credit, or no answer before
//!   `step-deadline`, ends the transfer with the answer `failed`. No one gives the money back.
//! - **`orchestrated`** (the fix, default): the transfers service is the coordinator. It writes
//!   the state of each saga to the saga log before it sends the command of that state.
//!
//! The choreographed form is slice 2. It will use the same actor ids and the same invariants.
//!
//! # The saga
//!
//! | State | Command | Answer that ends the state | At `step-deadline` |
//! | --- | --- | --- | --- |
//! | `debiting` | `debit` to `sender` | `debited`: go to `crediting` | go to `refunding` |
//! | `crediting` | `credit` to `receiver` | `credited`: `completed`. `refused`: go to `refunding` | go to `cancelling` |
//! | `cancelling` | `cancel` to `receiver` | `cancelled` or `refused`: go to `refunding`. `credited`: `completed` | stuck-saga alarm |
//! | `refunding` | `refund` to `sender` | `refunded`: `compensated` | stuck-saga alarm |
//! | `completed` | | The receiver has the money | |
//! | `compensated` | | The sender has the money | |
//! | `needs-repair` | | A person must look at the transfer | |
//!
//! - **Retry.** The command of a state goes out again after `retry-after`. The wait doubles
//!   each time, up to one day.
//! - **Cancel before refund.** After a timeout, the coordinator does not know if the credit
//!   is posted. It asks the receiver first, and refunds only when no credit is possible.
//! - **Tombstone.** `cancel` before `credit`, or `refund` before `debit`, posts nothing. It
//!   writes a row with the status `cancelled`. The service then rejects the late step.
//! - **Refund.** A refund is a new entry. It does not remove the debit.
//! - **Alarm.** The saga log looks for a saga that stays in one state for `step-deadline`. It
//!   records a `state` event to `stuck`. The alarm does not need the coordinator, so it also
//!   occurs when the coordinator is down. Retries continue.
//! - **Repair.** After [`REPAIR_AFTER`] in one state, the saga log changes the state to
//!   `needs-repair` and the retries stop. This is an end state of the model. The money stays
//!   in `clearing` if the journal shows no refund and no credit.
//!
//! The wallet services are the same in both designs. Each one keeps one row for each transfer,
//! written in the same commit as the entry. A repeated command posts nothing and gets the
//! answer that the row gives.
//!
//! # Actors and edges
//!
//! | Actor | Kind | Role |
//! | --- | --- | --- |
//! | `app` | `client` | The customer app |
//! | `transfers` | `service` | The transfers service; the coordinator in `orchestrated` |
//! | `saga-log` | `store` | The `sagas` table and its alarm (empty in `no-saga`) |
//! | `sender` | `service` | The wallet service of the sender; table `debits` |
//! | `receiver` | `service` | The wallet service of the receiver; table `credits` |
//! | `ledger` | `ledger` | The journal, with `wallet-a`, `clearing` and `wallet-b` |
//!
//! | Edge | From | To | Carries |
//! | --- | --- | --- | --- |
//! | `app-to-transfers` | `app` | `transfers` | `transfer` |
//! | `transfers-to-app` | `transfers` | `app` | `completed`, `failed` |
//! | `transfers-to-sender` | `transfers` | `sender` | `debit`, `refund` |
//! | `sender-to-transfers` | `sender` | `transfers` | `debited`, `refunded` |
//! | `transfers-to-receiver` | `transfers` | `receiver` | `credit`, `cancel` |
//! | `receiver-to-transfers` | `receiver` | `transfers` | `credited`, `refused`, `cancelled` |
//!
//! The services write to the ledger and to the saga log in place, so there is no edge to them.
//! One journal shows the entries of both wallet services. Each entry is a separate commit of
//! one service. Both designs declare the same actors and edges, so one fault plan runs on both
//! sides of compare mode.
//!
//! Transfer `n` has the reference `tr-n`. A repeated command has an `attempt` above 1.
//!
//! # State words and tables
//!
//! - `app`: `idle`, `waiting`, then `done` if every transfer completed, or `failed` if every
//!   transfer has an answer and one or more failed. It gets one answer for each transfer. If a
//!   crash or a fault loses that answer, the app stays in `waiting` (lesson A2).
//! - `saga-log`: a saga state, then `stuck`, with the transfer as `ref`. When a stuck saga goes
//!   on, a second event goes from `stuck` to the new saga state.
//! - `sagas` rows: `status` is the saga state.
//! - `debits` rows: `status` is `posted`, `refunded` or `cancelled`.
//! - `credits` rows: `status` is `posted`, `rejected` or `cancelled`.
//!
//! # Parameters
//!
//! | Name | Kind | Default | Bounds |
//! | --- | --- | --- | --- |
//! | `variant` | choice | `orchestrated` | `no-saga`, `orchestrated` |
//! | `receiver-account` | choice | `open` | `open`, `closed`; a closed account refuses each credit |
//! | `transfers` | quantity, `transfers` | 1 | 1 to 4 |
//! | `gap` | quantity, `milliseconds` | 400 | 1 to 60,000 |
//! | `amount` | money | 120.00 EUR | 1 to 10^12 minor units; EUR, PHP, JPY or KWD |
//! | `latency` | quantity, `milliseconds` | 20 | 1 to 60,000; every edge |
//! | `retry-after` | quantity, `milliseconds` | 200 | 1 to 60,000; `orchestrated` only |
//! | `step-deadline` | quantity, `milliseconds` | 1,000 | 1 to 60,000 |
//!
//! A `step-deadline` below two times `latency` ends each forward step too early. That is
//! legal. The saga then compensates, or completes if the credit is posted before the cancel.
//!
//! # Faults
//!
//! `crash-before-commit`, `crash-after-commit`, `drop`, `duplicate` and `delay`. Crash faults
//! take effect on three actors:
//!
//! - `transfers`: `nth` counts changes of saga state, the first `debiting` included. In
//!   `no-saga` the service commits nothing. The crash occurs at the same places: when it gets
//!   the request, and when it gets the answer that ends a step.
//! - `sender` and `receiver`: `nth` counts commits of a row, with or without an entry.
//!
//! The faults that teach:
//!
//! | Fault | `no-saga` | `orchestrated` |
//! | --- | --- | --- |
//! | `crash-after-commit` on `transfers`, `nth` 2 | partial transfer | continues after a restart |
//! | `drop` on `transfers-to-receiver` | partial transfer | sends the credit again |
//! | none, with `receiver-account` `closed` | partial transfer | compensates |
//! | `delay` of `credit` past the deadline | partial until the credit lands | tombstone rejects the credit |
//! | `drop` of `refund`, with `closed` | no refund | sends the refund again; alarm at the deadline |
//!
//! # Invariants
//!
//! All three read the journal. A transfer is **open** while something still works on it: the
//! memory of the transfers service in `no-saga`, or a saga that is not `completed` and not
//! `compensated`. A saga in `needs-repair` is open: it waits for a person.
//!
//! - `transfer-whole` ("Every transfer ends completed or fully compensated"): `measured` is the
//!   number of transfers that are not open and have money in `clearing`; `expected` is 0.
//! - `debits-equal-credits` ("Debits equal credits"): both sums of the journal.
//! - `clearing-returns-to-zero` ("Clearing account returns to zero"): `measured` is the balance
//!   of `clearing`; `expected` is the money of open transfers in it. The discrepancy is the
//!   missing amount: the sender paid it, and no one will deliver it or give it back.
//!
//! The invariants hold for a saga in `needs-repair`, because the transfer did not end. The
//! alarm and the state show that it needs work.
//!
//! # Markers
//!
//! | Marker | On |
//! | --- | --- |
//! | `start` | the app's first `transfer` |
//! | `saga-started` | the first row in `sagas` |
//! | `debited` | the first line of the first debit entry |
//! | `credited` | the first line of the first credit entry |
//! | `credit-refused` | the first `credits` row with the status `rejected` |
//! | `coordinator-crashed` | a scene `marker` after a crash of `transfers` |
//! | `wallet-crashed` | a scene `marker` after a crash of `sender` or `receiver` |
//! | `partial-transfer` | a scene `marker` when the naive design leaves money in `clearing` |
//! | `step-retried` | the first repeated `debit` or `credit` |
//! | `compensation-started` | the first saga that changes to `cancelling` or `refunding` |
//! | `credit-cancelled` | the first `credits` tombstone |
//! | `debit-cancelled` | the first `debits` tombstone |
//! | `compensation-retried` | the first repeated `cancel` or `refund` |
//! | `refunded` | the first line of the first refund entry |
//! | `late-step-rejected` | a scene `marker` when a tombstone or a refund rejects a late step |
//! | `saga-stuck` | the first change to `stuck` |
//! | `needs-repair` | the first saga that changes to `needs-repair` |
//! | `completed` | the first saga that changes to `completed` |
//! | `compensated` | the first saga that changes to `compensated` |
//! | `done` | the app's change to `done` |
//! | `failed` | the app's change to `failed` |

use alloc::boxed::Box;
use alloc::collections::BTreeMap;
use alloc::format;
use alloc::string::String;
use alloc::vec;
use alloc::vec::Vec;

use sim_core::fault::{CrashPoint, MAX_FAULT_MILLIS};
use sim_core::invariant::Posting;
use sim_core::invariant::builtin::DebitsEqualCredits;
use sim_core::model::{
    Ctx, Message, Model, ParamKind, ParamSpec, Params, Status, Table, actor, edge,
};
use sim_core::trace::{Actor, Annotations, Edge, Fields, Payload, Side, StatePayload, Value};
use sim_core::{
    ActorId, Duration, EdgeId, Error, FaultKind, Invariant, Money, Next, Outcome, Slug, Text, Time,
};

use crate::ledger::{AccountSpec, AccountType, Chart, Ledger, Leg};

/// The model's id.
pub const ID: &str = "transfer-saga";

/// `no-saga` or `orchestrated`.
pub const VARIANT: &str = "variant";
/// `open` or `closed`: a closed account refuses each credit.
pub const RECEIVER_ACCOUNT: &str = "receiver-account";
/// How many transfers the app asks for.
pub const TRANSFERS: &str = "transfers";
/// Time between two transfers.
pub const GAP: &str = "gap";
/// The amount of each transfer.
pub const AMOUNT: &str = "amount";
/// One-way latency of every edge.
pub const LATENCY: &str = "latency";
/// First wait before the coordinator sends a command again.
pub const RETRY_AFTER: &str = "retry-after";
/// Longest time in one step before the design reacts.
pub const STEP_DEADLINE: &str = "step-deadline";

/// The id of the "Every transfer ends completed or fully compensated" invariant.
pub const TRANSFER_WHOLE: &str = "transfer-whole";
/// The id of the "Clearing account returns to zero" invariant.
pub const CLEARING_ZERO: &str = "clearing-returns-to-zero";

/// Milliseconds in one state before a saga goes to `needs-repair`: two days. A crash fault
/// restarts its actor within one day, or never.
pub const REPAIR_AFTER: u64 = MAX_FAULT_MILLIS.saturating_mul(2);

/// Every marker the model records, each at most once per run.
pub const MARKERS: &[&str] = &[
    "start",
    "saga-started",
    "debited",
    "credited",
    "credit-refused",
    "coordinator-crashed",
    "wallet-crashed",
    "partial-transfer",
    "step-retried",
    "compensation-started",
    "credit-cancelled",
    "debit-cancelled",
    "compensation-retried",
    "refunded",
    "late-step-rejected",
    "saga-stuck",
    "needs-repair",
    "completed",
    "compensated",
    "done",
    "failed",
];

const APP: &str = "app";
const COORDINATOR: &str = "transfers";
const SAGA_LOG: &str = "saga-log";
const SENDER: &str = "sender";
const RECEIVER: &str = "receiver";
const LEDGER: &str = "ledger";

const APP_TO_TRANSFERS: &str = "app-to-transfers";
const TRANSFERS_TO_APP: &str = "transfers-to-app";
const TRANSFERS_TO_SENDER: &str = "transfers-to-sender";
const SENDER_TO_TRANSFERS: &str = "sender-to-transfers";
const TRANSFERS_TO_RECEIVER: &str = "transfers-to-receiver";
const RECEIVER_TO_TRANSFERS: &str = "receiver-to-transfers";

/// Every edge: its id, `from` and `to`.
const EDGES: [(&str, &str, &str); 6] = [
    (APP_TO_TRANSFERS, APP, COORDINATOR),
    (TRANSFERS_TO_APP, COORDINATOR, APP),
    (TRANSFERS_TO_SENDER, COORDINATOR, SENDER),
    (SENDER_TO_TRANSFERS, SENDER, COORDINATOR),
    (TRANSFERS_TO_RECEIVER, COORDINATOR, RECEIVER),
    (RECEIVER_TO_TRANSFERS, RECEIVER, COORDINATOR),
];

const WALLET_A: &str = "wallet-a";
const CLEARING: &str = "clearing";
const WALLET_B: &str = "wallet-b";
/// All three are money the provider owes to customers.
const ACCOUNTS: &[AccountSpec] = &[
    AccountSpec {
        id: WALLET_A,
        kind: AccountType::Liability,
    },
    AccountSpec {
        id: CLEARING,
        kind: AccountType::Liability,
    },
    AccountSpec {
        id: WALLET_B,
        kind: AccountType::Liability,
    },
];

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
            options: &["no-saga", "orchestrated"],
            default: "orchestrated",
        },
    },
    ParamSpec {
        name: RECEIVER_ACCOUNT,
        kind: ParamKind::Choice {
            options: &["open", "closed"],
            default: "open",
        },
    },
    ParamSpec {
        name: TRANSFERS,
        // At most four, because a table shows four rows.
        kind: ParamKind::Quantity {
            unit: "transfers",
            min: 1,
            max: 4,
            default: 1,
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
    milliseconds(RETRY_AFTER, 200),
    milliseconds(STEP_DEADLINE, 1_000),
];

const FAULTS: &[FaultKind] = &[
    FaultKind::CrashBeforeCommit,
    FaultKind::CrashAfterCommit,
    FaultKind::Drop,
    FaultKind::Duplicate,
    FaultKind::Delay,
];

/// The transfer saga model (lesson D3).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct TransferSaga;

/// Which design moves the money.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Variant {
    /// Two calls, with the transfer in memory only (naive).
    NoSaga,
    /// A coordinator with durable saga state (the fix).
    Orchestrated,
}

/// The state of one saga (see [The saga](self#the-saga)).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SagaState {
    /// The coordinator asks the sender to debit.
    Debiting,
    /// The coordinator asks the receiver to credit.
    Crediting,
    /// The coordinator asks the receiver to make a credit impossible.
    Cancelling,
    /// The coordinator asks the sender to give the money back.
    Refunding,
    /// End: the receiver has the money.
    Completed,
    /// End: the sender has the money.
    Compensated,
    /// End of the automatic work: a person must look at the transfer.
    NeedsRepair,
}

impl SagaState {
    /// The word in the `sagas` table.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Debiting => "debiting",
            Self::Crediting => "crediting",
            Self::Cancelling => "cancelling",
            Self::Refunding => "refunding",
            Self::Completed => "completed",
            Self::Compensated => "compensated",
            Self::NeedsRepair => "needs-repair",
        }
    }

    /// `true` for `completed` and `compensated`: the transfer is over.
    #[must_use]
    pub const fn is_ended(self) -> bool {
        matches!(self, Self::Completed | Self::Compensated)
    }

    /// The command of the state, or `None` if the coordinator has no more work.
    const fn command(self) -> Option<Command> {
        match self {
            Self::Debiting => Some(Command::Debit),
            Self::Crediting => Some(Command::Credit),
            Self::Cancelling => Some(Command::Cancel),
            Self::Refunding => Some(Command::Refund),
            Self::Completed | Self::Compensated | Self::NeedsRepair => None,
        }
    }

    /// Where a forward state goes at its deadline.
    const fn at_deadline(self) -> Option<Self> {
        match self {
            Self::Debiting => Some(Self::Refunding),
            Self::Crediting => Some(Self::Cancelling),
            _ => None,
        }
    }

    /// Where `answer` takes the saga. `None`: a late or repeated answer changes nothing.
    const fn after(self, answer: Answer) -> Option<Self> {
        match (self, answer) {
            (Self::Debiting, Answer::Debited) => Some(Self::Crediting),
            (Self::Crediting | Self::Cancelling, Answer::Credited) => Some(Self::Completed),
            (Self::Crediting | Self::Cancelling, Answer::Refused | Answer::Cancelled) => {
                Some(Self::Refunding)
            }
            (Self::Refunding, Answer::Refunded) => Some(Self::Compensated),
            _ => None,
        }
    }

    /// The marker on the first saga that changes to this state.
    const fn marker(self) -> Option<&'static str> {
        match self {
            Self::Debiting | Self::Crediting => None,
            Self::Cancelling | Self::Refunding => Some("compensation-started"),
            Self::Completed => Some("completed"),
            Self::Compensated => Some("compensated"),
            Self::NeedsRepair => Some("needs-repair"),
        }
    }
}

/// What the transfers service asks a wallet service to do.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Command {
    /// Take the money from the sender.
    Debit,
    /// Give the money to the receiver.
    Credit,
    /// Make a credit impossible.
    Cancel,
    /// Give the money back to the sender, or make a debit impossible.
    Refund,
}

impl Command {
    /// Its `op`, and the edge it travels on.
    const fn route(self) -> (&'static str, &'static str) {
        match self {
            Self::Debit => ("debit", TRANSFERS_TO_SENDER),
            Self::Refund => ("refund", TRANSFERS_TO_SENDER),
            Self::Credit => ("credit", TRANSFERS_TO_RECEIVER),
            Self::Cancel => ("cancel", TRANSFERS_TO_RECEIVER),
        }
    }

    const fn retry_marker(self) -> &'static str {
        match self {
            Self::Debit | Self::Credit => "step-retried",
            Self::Cancel | Self::Refund => "compensation-retried",
        }
    }
}

/// What a wallet service answers: what its row for the transfer says.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Answer {
    /// The debit is posted.
    Debited,
    /// The debit is given back, or can never be posted.
    Refunded,
    /// The credit is posted.
    Credited,
    /// The receiver's account is closed: no credit.
    Refused,
    /// The credit can never be posted.
    Cancelled,
}

impl Answer {
    /// Its `op`, and the edge it travels on.
    const fn route(self) -> (&'static str, &'static str) {
        match self {
            Self::Debited => ("debited", SENDER_TO_TRANSFERS),
            Self::Refunded => ("refunded", SENDER_TO_TRANSFERS),
            Self::Credited => ("credited", RECEIVER_TO_TRANSFERS),
            Self::Refused => ("refused", RECEIVER_TO_TRANSFERS),
            Self::Cancelled => ("cancelled", RECEIVER_TO_TRANSFERS),
        }
    }
}

/// What travels on messages and timers. `transfer` counts from 1.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Msg {
    /// The app's timer: time to ask for a transfer.
    Due {
        /// Which transfer.
        transfer: u32,
    },
    /// The app asks for a transfer.
    Transfer {
        /// Which transfer.
        transfer: u32,
    },
    /// The transfers service asks a wallet service for a step.
    Do {
        /// Which transfer.
        transfer: u32,
        /// The step.
        command: Command,
    },
    /// A wallet service answers.
    Did {
        /// Which transfer.
        transfer: u32,
        /// The answer.
        answer: Answer,
    },
    /// The transfers service answers the app.
    Ended {
        /// Which transfer.
        transfer: u32,
        /// `true` if the receiver has the money.
        completed: bool,
    },
    /// The saga log's timer: send the command of the state again.
    RetryDue {
        /// Which transfer.
        transfer: u32,
        /// The state change that set the timer. A later change makes it stale.
        change: u32,
        /// How long to wait after the next send.
        wait: Duration,
    },
    /// The saga log's timer: `step-deadline` in one state.
    DeadlineDue {
        /// Which transfer.
        transfer: u32,
        /// The state change that set the timer.
        change: u32,
    },
    /// The saga log's timer: [`REPAIR_AFTER`] in one state.
    RepairDue {
        /// Which transfer.
        transfer: u32,
        /// The state change that set the timer.
        change: u32,
    },
    /// The naive service's timer: it waited `step-deadline` for the answer to a step.
    GiveUp {
        /// Which transfer.
        transfer: u32,
        /// The step it waited for.
        command: Command,
    },
}

/// One row of the saga log, with what its timers need.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Saga {
    state: SagaState,
    /// Counts the state changes, from 1.
    change: u32,
    entered: Time,
    /// How often the command of the state went out.
    sends: u16,
    stuck: bool,
}

/// What a wallet service knows about one transfer.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Step {
    Posted,
    Refunded,
    Rejected,
    /// The tombstone.
    Cancelled,
}

impl Step {
    const fn as_str(self) -> &'static str {
        match self {
            Self::Posted => "posted",
            Self::Refunded => "refunded",
            Self::Rejected => "rejected",
            Self::Cancelled => "cancelled",
        }
    }
}

/// One wallet service: its table, and the same facts by transfer.
#[derive(Clone, Debug, PartialEq, Eq)]
struct Wallet {
    table: Table,
    steps: BTreeMap<u32, Step>,
}

impl Wallet {
    fn new(actor: &str, table: &str) -> Result<Self, Error> {
        Ok(Self {
            table: Table::new(ActorId::new(actor)?, table)?,
            steps: BTreeMap::new(),
        })
    }
}

/// Everything the actors know.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    variant: Variant,
    account_open: bool,
    transfers: u32,
    amount: Money,
    latency: Duration,
    retry_after: Duration,
    step_deadline: Duration,
    app: Status,
    /// The transfers with an answer: `true` if it was `completed`.
    answered: BTreeMap<u32, bool>,
    /// Naive only: the step each transfer waits for, in memory.
    memory: BTreeMap<u32, Command>,
    log: Table,
    sagas: BTreeMap<u32, Saga>,
    sender: Wallet,
    receiver: Wallet,
    ledger: Ledger,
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

    /// The state of the saga for `transfer`, if the coordinator started one.
    #[must_use]
    pub fn saga(&self, transfer: u32) -> Option<SagaState> {
        self.sagas.get(&transfer).map(|s| s.state)
    }

    /// `true` if something still works on `transfer` (see [Invariants](self#invariants)).
    #[must_use]
    pub fn is_open(&self, transfer: u32) -> bool {
        self.memory.contains_key(&transfer) || self.saga(transfer).is_some_and(|s| !s.is_ended())
    }

    /// The money of `transfer` in `account`: its credits minus its debits.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`] if a sum does not fit.
    pub fn moved(&self, transfer: u32, account: &str) -> Result<Money, Error> {
        let reference = reference(transfer);
        let mut sum = Money::zero(self.amount.currency());
        for line in self
            .ledger
            .lines()
            .iter()
            .filter(|l| l.transfer.as_str() == reference && l.account.as_str() == account)
        {
            sum = match line.side {
                Side::Cr => sum.checked_add(line.amount)?,
                Side::Dr => sum.checked_sub(line.amount)?,
            };
        }
        Ok(sum)
    }
}

impl sim_core::invariant::Ledger for State {
    fn postings(&self) -> &[Posting] {
        self.ledger.postings()
    }
}

/// "Every transfer ends completed or fully compensated".
struct TransferWhole {
    id: Slug,
    unit: Slug,
}

impl Invariant<State> for TransferWhole {
    fn id(&self) -> &Slug {
        &self.id
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let mut partial: i128 = 0;
        for transfer in 1..=state.transfers {
            if !state.is_open(transfer) && !state.moved(transfer, CLEARING)?.is_zero() {
                partial = partial.checked_add(1).ok_or(Error::CounterOverflow)?;
            }
        }
        Outcome::quantity(partial, 0, self.unit.clone())
    }
}

/// "Clearing account returns to zero".
struct ClearingZero {
    id: Slug,
}

impl Invariant<State> for ClearingZero {
    fn id(&self) -> &Slug {
        &self.id
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let mut measured = Money::zero(state.amount.currency());
        let mut expected = measured;
        for transfer in 1..=state.transfers {
            let held = state.moved(transfer, CLEARING)?;
            measured = measured.checked_add(held)?;
            if state.is_open(transfer) && !held.is_negative() {
                expected = expected.checked_add(held)?;
            }
        }
        Outcome::new(measured, expected)
    }
}

fn reference(transfer: u32) -> String {
    format!("tr-{transfer}")
}

fn word(text: &str) -> Result<Value, Error> {
    Ok(Value::Text(Text::new(text)?))
}

/// The wait after `wait`: two times as long, up to one day.
fn longer(wait: Duration) -> Result<Duration, Error> {
    Duration::from_millis(wait.as_millis().saturating_mul(2).min(MAX_FAULT_MILLIS))
}

impl TransferSaga {
    /// The state before anything happens, from the parameters.
    fn state(params: &Params) -> Result<State, Error> {
        let amount = params.money(AMOUNT)?;
        Ok(State {
            variant: match params.choice(VARIANT)? {
                "no-saga" => Variant::NoSaga,
                _ => Variant::Orchestrated,
            },
            account_open: params.choice(RECEIVER_ACCOUNT)? == "open",
            transfers: u32::try_from(params.quantity(TRANSFERS)?)
                .map_err(|_| Error::AmountOverflow)?,
            amount,
            latency: params.duration(LATENCY)?,
            retry_after: params.duration(RETRY_AFTER)?,
            step_deadline: params.duration(STEP_DEADLINE)?,
            app: Status::new(ActorId::new(APP)?, "idle")?,
            answered: BTreeMap::new(),
            memory: BTreeMap::new(),
            log: Table::new(ActorId::new(SAGA_LOG)?, "sagas")?,
            sagas: BTreeMap::new(),
            sender: Wallet::new(SENDER, "debits")?,
            receiver: Wallet::new(RECEIVER, "credits")?,
            ledger: Ledger::new(
                ActorId::new(LEDGER)?,
                Chart::new(ACCOUNTS, amount.currency())?,
            ),
        })
    }

    /// A message about `transfer`, with its reference and the amount.
    fn message(
        state: &State,
        (op, edge): (&str, &str),
        transfer: u32,
        data: Msg,
    ) -> Result<Message<Msg>, Error> {
        Ok(Message::new(EdgeId::new(edge)?, Slug::new(op)?, data)
            .latency(state.latency)
            .reference(Text::new(&reference(transfer))?)
            .amount(state.amount))
    }

    /// A row: its status, then the amount.
    fn row(state: &State, status: &str) -> Result<Fields, Error> {
        let mut row = Fields::new();
        row.insert(Slug::new("status")?, word(status)?)?;
        row.insert(Slug::new(AMOUNT)?, Value::Money(state.amount.to_wire()))?;
        Ok(row)
    }

    /// A commit point of `actor`. `true` means it is down; the first crash gets a marker.
    fn crashed(ctx: &mut Ctx<Msg>, actor: &str, point: CrashPoint) -> Result<bool, Error> {
        let crashed = ctx.crash_point(&ActorId::new(actor)?, point)?;
        if crashed {
            ctx.record_marker(
                None,
                if actor == COORDINATOR {
                    "coordinator-crashed"
                } else {
                    "wallet-crashed"
                },
            )?;
        }
        Ok(crashed)
    }

    // ---- The app ----

    fn app_ask(state: &mut State, ctx: &mut Ctx<Msg>, transfer: u32) -> Result<(), Error> {
        state.app.set(ctx, "waiting", Annotations::NONE)?;
        let start = ctx.marker("start")?;
        let data = Msg::Transfer { transfer };
        let ask = Self::message(state, ("transfer", APP_TO_TRANSFERS), transfer, data)?;
        ctx.send(ask.on_send(start)).map(|_| ())
    }

    fn app_answer(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        transfer: u32,
        completed: bool,
    ) -> Result<(), Error> {
        // The first answer counts.
        if state.answered.contains_key(&transfer) {
            return Ok(());
        }
        state.answered.insert(transfer, completed);
        if (1..=state.transfers).all(|t| state.answered.contains_key(&t)) {
            let end = if state.answered.values().all(|&ok| ok) {
                "done"
            } else {
                "failed"
            };
            let marker = ctx.marker(end)?;
            state.app.set(ctx, end, marker)?;
        }
        Ok(())
    }

    /// The transfers service tells the app how the transfer ended.
    fn answer_app(
        state: &State,
        ctx: &mut Ctx<Msg>,
        transfer: u32,
        completed: bool,
    ) -> Result<(), Error> {
        let op = if completed { "completed" } else { "failed" };
        let data = Msg::Ended {
            transfer,
            completed,
        };
        ctx.send(Self::message(
            state,
            (op, TRANSFERS_TO_APP),
            transfer,
            data,
        )?)
        .map(|_| ())
    }

    // ---- The naive transfers service ----

    /// The place where the saga design commits. The naive service has nothing to commit, and a
    /// crash clears its memory.
    fn naive_crashed(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<bool, Error> {
        let crashed = Self::crashed(ctx, COORDINATOR, CrashPoint::BeforeCommit)?
            || Self::crashed(ctx, COORDINATOR, CrashPoint::AfterCommit)?;
        if crashed {
            state.memory.clear();
            Self::mark_partial(state, ctx)?;
        }
        Ok(crashed)
    }

    fn mark_partial(state: &State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        for transfer in 1..=state.transfers {
            if !state.is_open(transfer) && !state.moved(transfer, CLEARING)?.is_zero() {
                ctx.record_marker(None, "partial-transfer")?;
            }
        }
        Ok(())
    }

    /// Sends a step one time and waits for its answer, up to the deadline.
    fn naive_step(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        transfer: u32,
        command: Command,
    ) -> Result<(), Error> {
        state.memory.insert(transfer, command);
        let data = Msg::Do { transfer, command };
        ctx.send(Self::message(state, command.route(), transfer, data)?.attempt(1))?;
        ctx.set_timer(
            ActorId::new(COORDINATOR)?,
            state.step_deadline,
            Msg::GiveUp { transfer, command },
        )
        .map(|_| ())
    }

    /// The naive service answers the app and forgets the transfer.
    fn naive_end(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        transfer: u32,
        completed: bool,
    ) -> Result<(), Error> {
        state.memory.remove(&transfer);
        Self::mark_partial(state, ctx)?;
        Self::answer_app(state, ctx, transfer, completed)
    }

    fn naive_did(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        transfer: u32,
        answer: Answer,
    ) -> Result<(), Error> {
        match (state.memory.get(&transfer), answer) {
            (Some(Command::Debit), Answer::Debited) => {
                if Self::naive_crashed(state, ctx)? {
                    return Ok(());
                }
                Self::naive_step(state, ctx, transfer, Command::Credit)
            }
            (Some(Command::Credit), Answer::Credited | Answer::Refused) => {
                if Self::naive_crashed(state, ctx)? {
                    return Ok(());
                }
                Self::naive_end(state, ctx, transfer, answer == Answer::Credited)
            }
            // The service does not wait for this answer.
            _ => Ok(()),
        }
    }

    // ---- The coordinator and the saga log ----

    /// The transfers service gets a request from the app.
    fn request(state: &mut State, ctx: &mut Ctx<Msg>, transfer: u32) -> Result<(), Error> {
        if state.variant == Variant::NoSaga {
            if state.memory.contains_key(&transfer) || Self::naive_crashed(state, ctx)? {
                return Ok(());
            }
            return Self::naive_step(state, ctx, transfer, Command::Debit);
        }
        match state.saga(transfer) {
            None => Self::change(state, ctx, transfer, SagaState::Debiting),
            Some(saga) if saga.is_ended() => {
                Self::answer_app(state, ctx, transfer, saga == SagaState::Completed)
            }
            Some(_) => Ok(()),
        }
    }

    /// The coordinator's commit point: write the new state, and only then act on it.
    fn change(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        transfer: u32,
        to: SagaState,
    ) -> Result<(), Error> {
        if Self::crashed(ctx, COORDINATOR, CrashPoint::BeforeCommit)? {
            return Ok(());
        }
        Self::write(state, ctx, transfer, to)?;
        if Self::crashed(ctx, COORDINATOR, CrashPoint::AfterCommit)? {
            return Ok(());
        }
        if to.is_ended() {
            return Self::answer_app(state, ctx, transfer, to == SagaState::Completed);
        }
        Self::send_command(state, ctx, transfer)
    }

    /// Writes the saga's row and sets the log's timers for the new state. The timers belong to
    /// the log, so a crash of the coordinator does not stop them.
    fn write(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        transfer: u32,
        to: SagaState,
    ) -> Result<(), Error> {
        let key = reference(transfer);
        let old = state.sagas.get(&transfer).copied();
        if old.is_some() {
            let marker = match to.marker() {
                Some(name) => ctx.marker(name)?,
                None => Annotations::NONE,
            };
            state
                .log
                .update(ctx, &key, &[("status", word(to.as_str())?)], marker)?;
        } else {
            let marker = ctx.marker("saga-started")?;
            let row = Self::row(state, to.as_str())?;
            state.log.insert(ctx, &key, row, marker)?;
        }
        if old.is_some_and(|s| s.stuck) {
            Self::log_state(ctx, &key, "stuck", to.as_str(), Annotations::NONE)?;
        }
        let change = old
            .map_or(0, |s| s.change)
            .checked_add(1)
            .ok_or(Error::CounterOverflow)?;
        let saga = Saga {
            state: to,
            change,
            entered: ctx.now(),
            sends: 0,
            stuck: false,
        };
        state.sagas.insert(transfer, saga);
        if to.command().is_none() {
            return Ok(());
        }
        let log = ActorId::new(SAGA_LOG)?;
        let wait = longer(state.retry_after)?;
        for (after, data) in [
            (
                state.retry_after,
                Msg::RetryDue {
                    transfer,
                    change,
                    wait,
                },
            ),
            (state.step_deadline, Msg::DeadlineDue { transfer, change }),
            (
                Duration::from_millis(REPAIR_AFTER)?,
                Msg::RepairDue { transfer, change },
            ),
        ] {
            ctx.set_timer(log.clone(), after, data)?;
        }
        Ok(())
    }

    /// A `state` event of the saga log for one saga.
    fn log_state(
        ctx: &mut Ctx<Msg>,
        key: &str,
        from: &str,
        to: &str,
        marker: Annotations,
    ) -> Result<(), Error> {
        let payload = StatePayload {
            from: Slug::new(from)?,
            to: Slug::new(to)?,
            caused_by_fault: false,
            reference: Some(Text::new(key)?),
            key: None,
        };
        ctx.record(
            Some(ActorId::new(SAGA_LOG)?),
            marker,
            Payload::State(payload),
        )
        .map(|_| ())
    }

    /// Sends the command of the saga's state.
    fn send_command(state: &mut State, ctx: &mut Ctx<Msg>, transfer: u32) -> Result<(), Error> {
        let Some(saga) = state.sagas.get_mut(&transfer) else {
            return Ok(());
        };
        let Some(command) = saga.state.command() else {
            return Ok(());
        };
        saga.sends = saga.sends.saturating_add(1).min(MAX_ATTEMPT);
        let attempt = saga.sends;
        let marker = if attempt > 1 {
            ctx.marker(command.retry_marker())?
        } else {
            Annotations::NONE
        };
        let data = Msg::Do { transfer, command };
        ctx.send(
            Self::message(state, command.route(), transfer, data)?
                .attempt(attempt)
                .on_send(marker),
        )
        .map(|_| ())
    }

    /// The saga, if no state change made the timer stale.
    fn current(state: &State, transfer: u32, change: u32) -> Option<Saga> {
        state
            .sagas
            .get(&transfer)
            .copied()
            .filter(|s| s.change == change)
    }

    /// The coordinator reads an open saga from the log. It sends the command again, or starts
    /// the compensation if a forward state is past its deadline. While it is down, only the
    /// timer goes on.
    fn retry(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        transfer: u32,
        change: u32,
        wait: Duration,
    ) -> Result<(), Error> {
        let Some(saga) = Self::current(state, transfer, change) else {
            return Ok(());
        };
        if !ctx.is_crashed(&ActorId::new(COORDINATOR)?) {
            let late = ctx.now().since(saga.entered)? >= state.step_deadline;
            match saga.state.at_deadline() {
                Some(to) if late => Self::change(state, ctx, transfer, to)?,
                _ => Self::send_command(state, ctx, transfer)?,
            }
        }
        // `change` can write a new state, with timers of its own.
        if Self::current(state, transfer, change).is_some() {
            let data = Msg::RetryDue {
                transfer,
                change,
                wait: longer(wait)?,
            };
            ctx.set_timer(ActorId::new(SAGA_LOG)?, wait, data)?;
        }
        Ok(())
    }

    /// `step-deadline` in one state: a forward state goes to compensation. If the saga cannot
    /// go on, the log raises the stuck-saga alarm.
    fn deadline(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        transfer: u32,
        change: u32,
    ) -> Result<(), Error> {
        let Some(saga) = Self::current(state, transfer, change) else {
            return Ok(());
        };
        if let Some(to) = saga.state.at_deadline()
            && !ctx.is_crashed(&ActorId::new(COORDINATOR)?)
        {
            Self::change(state, ctx, transfer, to)?;
        }
        if Self::current(state, transfer, change).is_some() {
            let marker = ctx.marker("saga-stuck")?;
            let from = saga.state.as_str();
            Self::log_state(ctx, &reference(transfer), from, "stuck", marker)?;
            if let Some(saga) = state.sagas.get_mut(&transfer) {
                saga.stuck = true;
            }
        }
        Ok(())
    }

    // ---- The wallet services ----

    /// A wallet service gets a command: at most one commit, then the answer that its row gives.
    fn wallet(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        transfer: u32,
        command: Command,
    ) -> Result<(), Error> {
        let (wallet, name) = match command {
            Command::Debit | Command::Refund => (&state.sender, SENDER),
            Command::Credit | Command::Cancel => (&state.receiver, RECEIVER),
        };
        let known = wallet.steps.get(&transfer).copied();
        let next = match (command, known) {
            (Command::Credit, None) if !state.account_open => Some(Step::Rejected),
            (Command::Debit | Command::Credit, None) => Some(Step::Posted),
            (Command::Refund, Some(Step::Posted)) => Some(Step::Refunded),
            (Command::Refund | Command::Cancel, None) => Some(Step::Cancelled),
            _ => None,
        };
        if let Some(step) = next {
            // A crash here rolls the open transaction back, so nothing of it is recorded.
            if Self::crashed(ctx, name, CrashPoint::BeforeCommit)? {
                return Ok(());
            }
            Self::commit(state, ctx, transfer, command, step)?;
            if Self::crashed(ctx, name, CrashPoint::AfterCommit)? {
                return Ok(());
            }
        } else if matches!(command, Command::Debit | Command::Credit)
            && matches!(known, Some(Step::Cancelled | Step::Refunded))
        {
            ctx.record_marker(None, "late-step-rejected")?;
        }
        let answer = match (name, next.or(known)) {
            (SENDER, Some(Step::Posted)) => Answer::Debited,
            (SENDER, _) => Answer::Refunded,
            (_, Some(Step::Posted)) => Answer::Credited,
            (_, Some(Step::Rejected)) => Answer::Refused,
            _ => Answer::Cancelled,
        };
        let data = Msg::Did { transfer, answer };
        ctx.send(Self::message(state, answer.route(), transfer, data)?)
            .map(|_| ())
    }

    /// The transaction of a wallet service: the entry, if the step moves money, and the row
    /// with it in the same `concurrent` group.
    fn commit(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        transfer: u32,
        command: Command,
        step: Step,
    ) -> Result<(), Error> {
        let key = reference(transfer);
        let entry = match (command, step) {
            (_, Step::Rejected | Step::Cancelled) => None,
            (Command::Debit, _) => Some((WALLET_A, CLEARING, "debited")),
            (Command::Refund, _) => Some((CLEARING, WALLET_A, "refunded")),
            (Command::Credit | Command::Cancel, _) => Some((CLEARING, WALLET_B, "credited")),
        };
        let row_note = if let Some((from, to, marker)) = entry {
            let legs = [
                Leg::debit(from, state.amount)?,
                Leg::credit(to, state.amount)?,
            ];
            // The set is the model's own: one positive amount, both accounts in the chart and
            // in its currency, so it always balances. Nothing can refuse it.
            let balanced = state
                .ledger
                .check(&legs)
                .map_err(|_| Error::AmountOverflow)?;
            let marker = ctx.marker(marker)?;
            let entry = state.ledger.commit(ctx, &key, balanced, marker)?;
            Annotations::concurrent(Slug::new(&format!("entry-{entry}"))?)
        } else {
            ctx.marker(match (command, step) {
                (_, Step::Rejected) => "credit-refused",
                (Command::Cancel, _) => "credit-cancelled",
                _ => "debit-cancelled",
            })?
        };
        let row = Self::row(state, step.as_str())?;
        let wallet = match command {
            Command::Debit | Command::Refund => &mut state.sender,
            Command::Credit | Command::Cancel => &mut state.receiver,
        };
        if wallet.steps.insert(transfer, step).is_some() {
            let status = [("status", word(step.as_str())?)];
            wallet.table.update(ctx, &key, &status, row_note)?;
        } else {
            wallet.table.insert(ctx, &key, row, row_note)?;
        }
        Ok(())
    }
}

impl Model for TransferSaga {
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
            actor(COORDINATOR, "service")?,
            actor(SAGA_LOG, "store")?,
            actor(SENDER, "service")?,
            actor(RECEIVER, "service")?,
            actor(LEDGER, "ledger")?,
        ])
    }

    fn edges(&self, _: &Params) -> Result<Vec<Edge>, Error> {
        EDGES
            .iter()
            .map(|(id, from, to)| edge(id, from, to))
            .collect()
    }

    fn invariants(&self, params: &Params) -> Result<Vec<Box<dyn Invariant<State>>>, Error> {
        Ok(vec![
            Box::new(TransferWhole {
                id: Slug::new(TRANSFER_WHOLE)?,
                unit: Slug::new(TRANSFERS)?,
            }),
            Box::new(DebitsEqualCredits::new(params.money(AMOUNT)?.currency())?),
            Box::new(ClearingZero {
                id: Slug::new(CLEARING_ZERO)?,
            }),
        ])
    }

    fn init(&self, params: &Params, ctx: &mut Ctx<Msg>) -> Result<State, Error> {
        let state = Self::state(params)?;
        let gap = params.duration(GAP)?.as_millis();
        for transfer in 1..=state.transfers {
            let after = gap
                .checked_mul(u64::from(transfer.saturating_sub(1)))
                .ok_or(Error::TimeOverflow)?;
            ctx.set_timer(
                state.app.actor().clone(),
                Duration::from_millis(after)?,
                Msg::Due { transfer },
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
            Msg::Due { transfer } => Self::app_ask(state, ctx, transfer),
            Msg::Transfer { transfer } => Self::request(state, ctx, transfer),
            Msg::Do { transfer, command } => Self::wallet(state, ctx, transfer, command),
            Msg::Did { transfer, answer } => {
                if state.variant == Variant::NoSaga {
                    return Self::naive_did(state, ctx, transfer, answer);
                }
                match state.saga(transfer).and_then(|s| s.after(answer)) {
                    Some(to) => Self::change(state, ctx, transfer, to),
                    None => Ok(()),
                }
            }
            Msg::Ended {
                transfer,
                completed,
            } => Self::app_answer(state, ctx, transfer, completed),
            Msg::RetryDue {
                transfer,
                change,
                wait,
            } => Self::retry(state, ctx, transfer, change, wait),
            Msg::DeadlineDue { transfer, change } => Self::deadline(state, ctx, transfer, change),
            Msg::RepairDue { transfer, change } => {
                if Self::current(state, transfer, change).is_some() {
                    Self::write(state, ctx, transfer, SagaState::NeedsRepair)?;
                }
                Ok(())
            }
            Msg::GiveUp { transfer, command } => {
                if state.memory.get(&transfer) == Some(&command) {
                    Self::naive_end(state, ctx, transfer, false)?;
                }
                Ok(())
            }
        }
    }
}
