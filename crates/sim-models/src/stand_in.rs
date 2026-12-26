//! Stand-in processing (P1-101 slice E5, lesson E5): core banking is down, and cards still pay.
//! The payments service can refuse each payment, approve each payment, or ask a stand-in service
//! that has an agreed limit. When core is back, it gets the approvals of the stand-in service.
//!
//! # The model
//!
//! One customer has one debit account with `opening`. The card terminal sends `payment-1` to
//! `payment-4` (`pay-1` to `pay-4`), the first at `first-at` and then one each `gap`. It sends
//! `live` (`live-1`) at `live-at`. An amount of zero is no payment. The idempotency keys are `p1`
//! to `p4` and `live`: a key tag shows the last four characters of a key, so it shows each key
//! whole. The messages `pay`, `debit`, `post` and `reverse` have the key. The `decide` and the
//! answers have the reference.
//!
//! **The good day:** the payments service sends a `debit` to core banking. Core compares the
//! amount with the balance, and posts the debit or refuses it.
//!
//! **Core is down:** the payments service has the circuit breaker of lesson E1
//! ([`crate::breaker::Breaker`]). One call with no answer after `call-timeout` opens it (in
//! E1, the default is two). The breaker of E1 uses a payment as its probe. Here the probe is a `ping`, sent `open-for` after
//! the breaker opens, because core must not get a payment before it has the approvals.
//!
//! The `design` parameter says what occurs to a payment that core cannot decide:
//!
//! - **`no-stand-in`**: the payments service refuses it. With the fault `policy-bypass` on
//!   `payments`, this rule fails open: the service approves each payment, with no limit and no log.
//! - **`stand-in-live-first`**: the stand-in service decides, with its limits. When core is back,
//!   the breaker closes at once. Core can get a live payment before the approvals.
//! - **`stand-in-replay-first`** (the fix, default): the breaker stays half open until core has
//!   posted each approval. A live payment waits for that.
//!
//! # The stand-in service
//!
//! It approves a payment only if the account stays in `account-limit` **and** all accounts
//! together stay in `total-limit`. It then takes the amount from the limits, writes the payment to
//! the log and answers, in this order. A refused payment changes no store. The two stores do not
//! fail with core.
//!
//! The stand-in service does not know the balance. So the largest loss for one account is
//! `account-limit`, for each period. The used amount does not go down when core posts an approval: a second outage
//! has only the rest of the limit. A bank sets the used amount back to zero for each new period,
//! for example each day. A run shows one period.
//!
//! **The replay:** `replay-after` after core is back, it sends each entry of the log to core, in
//! order, one at a time, with the idempotency key of the payment (lesson B1). Core posts it one
//! time, also when the balance is too low: the approval binds the bank. An entry with no answer
//! after `call-timeout` is sent again.
//!
//! # A refused payment with an unknown outcome
//!
//! A call that timed out can be posted later. If the payment is then refused, the payments
//! service sends a `reverse` when core is back. Core takes back the posting, if there is one, and
//! never posts this key again. An approved payment needs no `reverse`, because its key is posted
//! one time only.
//!
//! # Simplifications
//!
//! Card payments only: an instant credit transfer cannot be called back. One debit account with no
//! overdraft, one currency. The other accounts are one number, `others-used`. The limits are
//! amounts only: real rules also look at the card, the merchant and the number of payments. No
//! fraud check and no sanctions check. A refusal at the replay is not possible. The account and
//! the payments have one balance authority, core. The stand-in service writes its two stores in
//! place, so a store has no edge. Messages are lost only at an actor that is down. A sender stops
//! after [`MAX_TRIES`] tries. In `no-stand-in`, the approvals are only in the memory of the
//! payments service. Time is short: 1,500 ms show an outage of about 30 minutes.
//!
//! # Actors and edges
//!
//! | Actor | Kind | Role |
//! | --- | --- | --- |
//! | `terminal` | `client` | The card terminal |
//! | `payments` | `service` | The payments service, with the breaker |
//! | `stand-in` | `service` | The stand-in service |
//! | `limits` | `store` | The stand-in limits, table `limits` |
//! | `log` | `store` | The stand-in log, table `approvals` |
//! | `core-banking` | `external` | The core banking ledger, table `account` |
//!
//! `no-stand-in` does not have `stand-in`, `limits` and `log`.
//!
//! | Edge | From | To | Carries |
//! | --- | --- | --- | --- |
//! | `terminal-to-payments` | `terminal` | `payments` | `pay` |
//! | `payments-to-terminal` | `payments` | `terminal` | `approved`, `refused` |
//! | `payments-to-core` | `payments` | `core-banking` | `debit`, `ping`, `reverse`, `post` |
//! | `core-to-payments` | `core-banking` | `payments` | `approved`, `refused`, `pong`, `ok`, `posted` |
//! | `payments-to-stand-in` | `payments` | `stand-in` | `decide`, `replay` |
//! | `stand-in-to-payments` | `stand-in` | `payments` | `approved`, `refused`, `done` |
//! | `stand-in-to-core` | `stand-in` | `core-banking` | `post` |
//! | `core-to-stand-in` | `core-banking` | `stand-in` | `posted` |
//!
//! The answer to a `reverse` is `ok`, and the end of the replay is `done`. So no two packet labels
//! are the same (NEP-25).
//!
//! # State words and tables
//!
//! - `terminal`: `idle`, then `refused-1` to `refused-5`: the number of refused payments.
//! - `payments`: the state of the breaker, `closed`, `open` or `half-open`. While `policy-bypass`
//!   acts on `payments`, the word is `bypassed`, and the model shows no state of the breaker.
//! - `limits`: the rows `account` and `total`. Each has its `limit` and its `used` amount.
//! - `approvals`: one row for each approval. Its `status` is `pending`, then `posted`. A store
//!   shows four rows. If the live payment is a fifth approval, it is in the log with no row.
//! - `account`: the row `balance` (`posted`). Its amount is the sum of the journal.
//!
//! # Parameters
//!
//! | Name | Kind | Default | Bounds |
//! | --- | --- | --- | --- |
//! | `design` | choice | `stand-in-replay-first` | `no-stand-in`, `stand-in-live-first`, `stand-in-replay-first` |
//! | `opening` | money | 200.00 EUR | 0 to 10^12 minor units; EUR, PHP, JPY or KWD |
//! | `payment-1` to `payment-4` | money | 120.00, 120.00, 40.00, 30.00 EUR | 0 to 10^12 minor units |
//! | `live` | money | 0.00 EUR | 0 to 10^12 minor units |
//! | `account-limit` | money | 150.00 EUR | 0 to 10^12 minor units |
//! | `total-limit` | money | 1,000.00 EUR | 0 to 10^12 minor units |
//! | `others-used` | money | 0.00 EUR | 0 to 10^12 minor units |
//! | `first-at` | quantity, `milliseconds` | 100 | 1 to 60,000; from the start |
//! | `gap` | quantity, `milliseconds` | 250 | 1 to 60,000 |
//! | `live-at` | quantity, `milliseconds` | 1800 | 1 to 60,000; from the start |
//! | `call-timeout` | quantity, `milliseconds` | 100 | 1 to 60,000; never less than two times `latency` and 1 ms |
//! | `open-for` | quantity, `milliseconds` | 700 | 1 to 60,000 |
//! | `replay-after` | quantity, `milliseconds` | 200 | 1 to 60,000 |
//! | `latency` | quantity, `milliseconds` | 20 | 1 to 60,000; every edge |
//!
//! Each amount is in the currency of `opening`, or the run ends with
//! [`Error::CurrencyMismatch`]. A zero amount can be in any currency.
//!
//! # Faults
//!
//! `dependency-down`, `dependency-slow`, `policy-bypass`, `duplicate` and `delay`. The ones that
//! teach:
//!
//! - **`core-down`:** `dependency-down` on `core-banking`, `at` 50 and `for` 1,500 milliseconds.
//! - **`fail-open`:** `policy-bypass` on `payments`. The payments service approves each payment
//!   that core cannot decide.
//! - **`no-limit-check`:** `policy-bypass` on `stand-in`. The stand-in service approves each
//!   payment above the limits. It still counts and logs them.
//!
//! # Invariants
//!
//! - `exposure-within-limit` ("Stand-in exposure never exceeds the agreed limit"): `measured` is
//!   the money that is approved without core in this period. `expected` is the same, or the limit
//!   if that is less. The limit is `account-limit`, or what the other accounts leave of
//!   `total-limit` if that is less.
//! - `approvals-posted-once` ("Each stand-in approval is posted one time"): `measured` is the
//!   number of postings of these approvals. `expected` is the number of approvals that have one
//!   posting or more, or that the sender believes to be posted.
//! - `refused-moves-nothing` ("A refused payment moves no money"): `measured` is the money that
//!   core has posted for refused payments. `expected` is the part that waits for its `reverse`.
//!
//! # Markers
//!
//! `<ref>` is `pay-1`, `pay-2`, `pay-3`, `pay-4` or `live-1`.
//!
//! | Marker | On |
//! | --- | --- |
//! | `<ref>-sent` | the payment leaves the terminal |
//! | `<ref>-answered` | the answer leaves the payments service |
//! | `<ref>-posted` | the row `balance`, when core posts the payment |
//! | `core-timeout` | the first call of a payment to core that times out |
//! | `circuit-open` | the breaker opens |
//! | `half-open` | the breaker becomes half open, before its first `ping` |
//! | `probe-failed` | the breaker opens again after a `ping` with no answer |
//! | `core-back` | a `marker` event on `payments`: core answers a `ping` |
//! | `circuit-closed` | the breaker closes again |
//! | `limit-taken` | the first change of the used amount of the account |
//! | `approval-logged` | the first row of the log |
//! | `limit-reached` | the first refusal of the stand-in service |
//! | `limit-broken` | a `marker` event on the actor that approves: the exposure is above the limit |
//! | `payment-waits` | a `marker` event on `payments`: a payment waits for the end of the replay |
//! | `replay-started` | the first `post` of an approval |
//! | `replay-ended` | the `done` leaves the stand-in service |
//! | `stale-approval` | a `marker` event on `core-banking`: core approves a payment and does not have each stand-in approval |
//! | `overdrawn` | a `marker` event on `core-banking`: the balance is below zero |
//! | `reverse-sent` | the first `reverse` leaves the payments service |
//! | `reversed` | the row `balance`, when core takes back a posting |
//! | `done` | a scene `marker`: each payment has its answer, and core has each posting |
//!
//! While `policy-bypass` acts on `payments`, the markers of the breaker are `marker` events.

use alloc::boxed::Box;
use alloc::collections::VecDeque;
use alloc::format;
use alloc::vec;
use alloc::vec::Vec;

use sim_core::engine::TimerId;
use sim_core::model::{
    Ctx, Leg, MAX_VISIBLE_ROWS, Message, Model, ParamKind, ParamSpec, Params, Status, Table, actor,
    edge,
};
use sim_core::trace::{Actor, Annotations, Edge, Fields, Side, Value};
use sim_core::{
    ActorId, Duration, EdgeId, Error, FaultKind, Invariant, Money, MsgId, Next, Outcome, Slug, Text,
};

use crate::breaker::Breaker;

/// The model's id.
pub const ID: &str = "stand-in";

/// `no-stand-in`, `stand-in-live-first` or `stand-in-replay-first`.
pub const DESIGN: &str = "design";
/// The opening balance of the customer.
pub const OPENING: &str = "opening";
/// The amounts of the four payments, in the order sent. Zero is no payment.
pub const PAYMENTS: [&str; 4] = ["payment-1", "payment-2", "payment-3", "payment-4"];
/// The amount of the payment that comes when core is back. Zero is no payment.
pub const LIVE: &str = "live";
/// The largest stand-in amount for one account.
pub const ACCOUNT_LIMIT: &str = "account-limit";
/// The largest stand-in amount for all accounts together.
pub const TOTAL_LIMIT: &str = "total-limit";
/// What the other accounts use of the total limit.
pub const OTHERS_USED: &str = "others-used";
/// When the first payment is sent.
pub const FIRST_AT: &str = "first-at";
/// Time between two payments.
pub const GAP: &str = "gap";
/// When the live payment is sent.
pub const LIVE_AT: &str = "live-at";
/// How long a sender waits for core.
pub const CALL_TIMEOUT: &str = "call-timeout";
/// How long the breaker stays open.
pub const OPEN_FOR: &str = "open-for";
/// Time from the return of core to the start of the replay.
pub const REPLAY_AFTER: &str = "replay-after";
/// One-way latency of every edge.
pub const LATENCY: &str = "latency";

/// The id of the "Stand-in exposure never exceeds the agreed limit" invariant.
pub const EXPOSURE_WITHIN_LIMIT: &str = "exposure-within-limit";
/// The id of the "Each stand-in approval is posted one time" invariant.
pub const APPROVALS_POSTED_ONCE: &str = "approvals-posted-once";
/// The id of the "A refused payment moves no money" invariant.
pub const REFUSED_MOVES_NOTHING: &str = "refused-moves-nothing";

/// Most times that one `ping`, `post` or `reverse` is sent. A core that never comes back must
/// not keep a run going.
pub const MAX_TRIES: u16 = 200;

/// Every marker the model records, each at most once per run.
pub const MARKERS: &[&str] = &[
    "pay-1-sent",
    "pay-2-sent",
    "pay-3-sent",
    "pay-4-sent",
    "live-1-sent",
    "pay-1-answered",
    "pay-2-answered",
    "pay-3-answered",
    "pay-4-answered",
    "live-1-answered",
    "pay-1-posted",
    "pay-2-posted",
    "pay-3-posted",
    "pay-4-posted",
    "live-1-posted",
    "core-timeout",
    "circuit-open",
    "half-open",
    "probe-failed",
    "core-back",
    "circuit-closed",
    "limit-taken",
    "approval-logged",
    "limit-reached",
    "limit-broken",
    "payment-waits",
    "replay-started",
    "replay-ended",
    "stale-approval",
    "overdrawn",
    "reverse-sent",
    "reversed",
    "done",
];

const TERMINAL: &str = "terminal";
const PAYMENTS_SERVICE: &str = "payments";
const STAND_IN: &str = "stand-in";
const LIMITS: &str = "limits";
const LOG: &str = "log";
const CORE: &str = "core-banking";

/// Each actor, its kind, and `true` if only a design with a stand-in service has it.
const ACTORS: [(&str, &str, bool); 6] = [
    (TERMINAL, "client", false),
    (PAYMENTS_SERVICE, "service", false),
    (STAND_IN, "service", true),
    (LIMITS, "store", true),
    (LOG, "store", true),
    (CORE, "external", false),
];

const TERMINAL_TO_PAYMENTS: &str = "terminal-to-payments";
const PAYMENTS_TO_TERMINAL: &str = "payments-to-terminal";
const PAYMENTS_TO_CORE: &str = "payments-to-core";
const CORE_TO_PAYMENTS: &str = "core-to-payments";
const PAYMENTS_TO_STAND_IN: &str = "payments-to-stand-in";
const STAND_IN_TO_PAYMENTS: &str = "stand-in-to-payments";
const STAND_IN_TO_CORE: &str = "stand-in-to-core";
const CORE_TO_STAND_IN: &str = "core-to-stand-in";

/// Each edge, from and to.
const EDGES: [(&str, &str, &str); 8] = [
    (TERMINAL_TO_PAYMENTS, TERMINAL, PAYMENTS_SERVICE),
    (PAYMENTS_TO_TERMINAL, PAYMENTS_SERVICE, TERMINAL),
    (PAYMENTS_TO_CORE, PAYMENTS_SERVICE, CORE),
    (CORE_TO_PAYMENTS, CORE, PAYMENTS_SERVICE),
    (PAYMENTS_TO_STAND_IN, PAYMENTS_SERVICE, STAND_IN),
    (STAND_IN_TO_PAYMENTS, STAND_IN, PAYMENTS_SERVICE),
    (STAND_IN_TO_CORE, STAND_IN, CORE),
    (CORE_TO_STAND_IN, CORE, STAND_IN),
];

const STATUS: &str = "status";
const AMOUNT: &str = "amount";
const BALANCE_ROW: &str = "balance";
const ACCOUNT_ROW: &str = "account";
const TOTAL_ROW: &str = "total";
const LIMIT: &str = "limit";
const USED: &str = "used";

const CUSTOMER: &str = "customer";
const SETTLEMENT_BANK: &str = "settlement-bank";
/// What the bank owes to the card scheme for the merchant.
const CARD_SCHEME: &str = "card-scheme";

const fn money(name: &'static str, default: i128) -> ParamSpec {
    ParamSpec {
        name,
        kind: ParamKind::Money {
            currencies: &["EUR", "PHP", "JPY", "KWD"],
            min: 0,
            max: 1_000_000_000_000,
            default,
        },
    }
}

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
        name: DESIGN,
        kind: ParamKind::Choice {
            options: &[
                "no-stand-in",
                "stand-in-live-first",
                "stand-in-replay-first",
            ],
            default: "stand-in-replay-first",
        },
    },
    money(OPENING, 20_000),
    money("payment-1", 12_000),
    money("payment-2", 12_000),
    money("payment-3", 4_000),
    money("payment-4", 3_000),
    money(LIVE, 0),
    money(ACCOUNT_LIMIT, 15_000),
    money(TOTAL_LIMIT, 100_000),
    money(OTHERS_USED, 0),
    milliseconds(FIRST_AT, 100),
    milliseconds(GAP, 250),
    milliseconds(LIVE_AT, 1_800),
    milliseconds(CALL_TIMEOUT, 100),
    milliseconds(OPEN_FOR, 700),
    milliseconds(REPLAY_AFTER, 200),
    milliseconds(LATENCY, 20),
];

const FAULTS: &[FaultKind] = &[
    FaultKind::DependencyDown,
    FaultKind::DependencySlow,
    FaultKind::PolicyBypass,
    FaultKind::Duplicate,
    FaultKind::Delay,
];

/// The model of stand-in processing (lesson E5).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct StandIn;

/// What occurs to a payment that core cannot decide.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Design {
    /// The payments service refuses it.
    NoStandIn,
    /// The stand-in service decides. Live payments go to core before the replay ends.
    LiveFirst,
    /// The stand-in service decides. Live payments wait for the end of the replay.
    ReplayFirst,
}

/// Who sends postings to core after its return.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Sender {
    /// The payments service.
    Payments,
    /// The stand-in service.
    StandIn,
}

/// What travels on messages and timers. A `usize` is the place of a payment in the list.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Msg {
    /// The terminal's timer: send the payment.
    Due(usize),
    /// The payment.
    Pay(usize),
    /// The answer to the terminal: approved or not.
    Answer(usize, bool),
    /// The payments service asks core to decide and post.
    Debit(usize),
    /// The decision of core.
    CoreDecision(usize, bool),
    /// The payments service stops waiting for the decision of core.
    CallTimeout(usize),
    /// The payments service asks the stand-in service.
    Decide(usize),
    /// The decision of the stand-in service.
    StandInDecision(usize, bool),
    /// The breaker's timer: send a `ping`.
    PingDue,
    /// Is core back? The number is the number of the `ping`.
    Ping(u16),
    /// Core is back.
    Pong(u16),
    /// No answer to the `ping`.
    PingTimeout,
    /// Core is back: send the log. The number is the number of the replay.
    Replay(u32),
    /// The stand-in service's timer: start the replay.
    ReplayDue(u32),
    /// Core has each entry of the log.
    Replayed(u32),
    /// An approval that core must post.
    Post(Sender, usize),
    /// A refused payment that core must not post, or must take back.
    Reverse(usize),
    /// Core did what the `post` or the `reverse` says.
    Ack(Sender, usize),
    /// No answer to the `post` or the `reverse`.
    AckTimeout(Sender),
}

/// Where a payment is in the payments service.
#[derive(Clone, Debug, PartialEq, Eq)]
enum Stage {
    /// Not here yet.
    New,
    /// It waits for the end of the replay.
    Waiting,
    /// Core has the question.
    Calling(MsgId, TimerId),
    /// The stand-in service has the question.
    Asking,
    /// Approved or refused.
    Answered(bool),
}

/// What core knows about an idempotency key.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Key {
    Posted,
    Refused,
    Reversed,
}

/// An approval that was made without core.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Approval {
    /// Core must still post it.
    Pending,
    /// Core said that it is posted.
    Acknowledged,
}

/// One payment.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Payment {
    reference: Text,
    idempotency_key: Text,
    amount: Money,
    stage: Stage,
    /// A call to core timed out, so core can still post this payment.
    unknown: bool,
    /// The payments service refused it and must still send a `reverse`.
    reverse_owed: bool,
    /// The stand-in service has decided.
    decided: bool,
    /// Set if it was approved without core.
    approval: Option<Approval>,
    /// The answer that the terminal has.
    received: Option<bool>,
    /// What core knows.
    key: Option<Key>,
    /// How many times core posted it.
    postings: u32,
}

impl Payment {
    /// The reference: `pay-1`, `live-1`.
    #[must_use]
    pub fn reference(&self) -> &str {
        self.reference.as_str()
    }

    /// The answer that the terminal has: approved or not.
    #[must_use]
    pub const fn answer(&self) -> Option<bool> {
        self.received
    }

    /// `true` if it was approved without core.
    #[must_use]
    pub const fn stood_in(&self) -> bool {
        self.approval.is_some()
    }

    /// `true` if core has posted it and has not taken it back.
    #[must_use]
    pub fn posted(&self) -> bool {
        self.key == Some(Key::Posted)
    }
}

/// Sends the items to core in order, one at a time, until core answers.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
struct Courier {
    items: VecDeque<usize>,
    in_flight: Option<(MsgId, TimerId)>,
    tries: u16,
}

/// The limits, and what is used of them.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Limits {
    account: Money,
    total: Money,
    others: Money,
    /// What this account uses.
    used: Money,
}

impl Limits {
    fn total_used(&self) -> Result<Money, Error> {
        self.others.checked_add(self.used)
    }

    /// `true` if `amount` more is inside both limits.
    fn have_room(&self, amount: Money) -> Result<bool, Error> {
        let account = self.account.checked_sub(self.used)?;
        let total = self.total.checked_sub(self.total_used()?)?;
        Ok(
            !account.checked_sub(amount)?.is_negative()
                && !total.checked_sub(amount)?.is_negative(),
        )
    }

    /// The most that this account can use.
    fn agreed(&self) -> Result<Money, Error> {
        let left = self.total.checked_sub(self.others)?;
        let zero = Money::zero(left.currency());
        smaller(self.account, if left.is_negative() { zero } else { left })
    }
}

/// Everything the actors know.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    design: Design,
    call_timeout: Duration,
    open_for: Duration,
    replay_after: Duration,
    latency: Duration,
    payments: Vec<Payment>,
    terminal: Status,
    refused: u32,
    /// The breaker, and the word that shows it on the payments service.
    breaker: Breaker,
    chip: Status,
    /// Core answered since the breaker opened.
    core_back: bool,
    pings: u16,
    ping: Option<(MsgId, TimerId)>,
    /// The stand-in service has approvals that no `replay` asked for.
    log_open: bool,
    replaying: bool,
    replays: u32,
    /// The replay that the stand-in service does.
    replay: Option<u32>,
    from_payments: Courier,
    from_stand_in: Courier,
    limits: Limits,
    /// How many times the used amounts changed.
    limit_changes: u32,
    limits_table: Table,
    log_table: Table,
    account_table: Table,
    journal: Vec<Leg>,
}

impl State {
    /// Each payment, in the order of its reference: `pay-1` to `pay-4`, then `live-1`.
    #[must_use]
    pub fn payments(&self) -> &[Payment] {
        &self.payments
    }

    /// Every journal line of core, in posting order: two for each entry.
    #[must_use]
    pub fn journal(&self) -> &[Leg] {
        &self.journal
    }

    /// The balance of the customer in core: credits minus debits.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`].
    pub fn balance(&self) -> Result<Money, Error> {
        let mut sum = self.zero();
        for leg in self
            .journal
            .iter()
            .filter(|l| l.account.as_str() == CUSTOMER)
        {
            sum = match leg.side {
                Side::Cr => sum.checked_add(leg.amount)?,
                Side::Dr => sum.checked_sub(leg.amount)?,
            };
        }
        Ok(sum)
    }

    /// The money that is approved without core.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`].
    pub fn exposure(&self) -> Result<Money, Error> {
        self.sum(Payment::stood_in)
    }

    /// The part of the exposure that core has not posted.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`].
    pub fn unposted(&self) -> Result<Money, Error> {
        self.sum(|p| p.stood_in() && !p.posted())
    }

    /// The money of the payments that the customer saw refused.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`].
    pub fn refused(&self) -> Result<Money, Error> {
        self.sum(|p| p.received == Some(false))
    }

    const fn zero(&self) -> Money {
        Money::zero(self.limits.account.currency())
    }

    fn sum(&self, pick: impl Fn(&Payment) -> bool) -> Result<Money, Error> {
        self.payments
            .iter()
            .filter(|p| pick(p))
            .try_fold(self.zero(), |sum, p| sum.checked_add(p.amount))
    }

    fn payment(&self, i: usize) -> Result<&Payment, Error> {
        self.payments.get(i).ok_or(Error::UnknownRow)
    }

    fn payment_mut(&mut self, i: usize) -> Result<&mut Payment, Error> {
        self.payments.get_mut(i).ok_or(Error::UnknownRow)
    }

    const fn courier(&mut self, sender: Sender) -> &mut Courier {
        match sender {
            Sender::Payments => &mut self.from_payments,
            Sender::StandIn => &mut self.from_stand_in,
        }
    }
}

/// "Stand-in exposure never exceeds the agreed limit". The discrepancy is the money above it.
struct ExposureWithinLimit(Slug);

impl Invariant<State> for ExposureWithinLimit {
    fn id(&self) -> &Slug {
        &self.0
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let measured = state.exposure()?;
        Outcome::new(measured, smaller(measured, state.limits.agreed()?)?)
    }
}

/// "Each stand-in approval is posted one time". The discrepancy is the number of postings that
/// are too many, or that are missing (below zero).
struct ApprovalsPostedOnce(Slug);

impl Invariant<State> for ApprovalsPostedOnce {
    fn id(&self) -> &Slug {
        &self.0
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let (mut measured, mut expected) = (0_i128, 0_i128);
        for p in state.payments.iter().filter(|p| p.stood_in()) {
            let due = p.approval == Some(Approval::Acknowledged) || p.postings > 0;
            measured = measured
                .checked_add(i128::from(p.postings))
                .ok_or(Error::AmountOverflow)?;
            expected = expected
                .checked_add(i128::from(due))
                .ok_or(Error::AmountOverflow)?;
        }
        Outcome::quantity(measured, expected, Slug::new("postings")?)
    }
}

/// "A refused payment moves no money". The discrepancy is the money that no `reverse` takes back.
struct RefusedMovesNothing(Slug);

impl Invariant<State> for RefusedMovesNothing {
    fn id(&self) -> &Slug {
        &self.0
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let moved = |p: &Payment| p.stage == Stage::Answered(false) && p.posted();
        Outcome::new(
            state.sum(moved)?,
            state.sum(|p| moved(p) && p.reverse_owed)?,
        )
    }
}

/// The smaller of two amounts in one currency.
fn smaller(a: Money, b: Money) -> Result<Money, Error> {
    Ok(if a.checked_sub(b)?.is_negative() {
        a
    } else {
        b
    })
}

const fn cell(name: &'static str, amount: Money) -> [(&'static str, Value); 1] {
    [(name, Value::Money(amount.to_wire()))]
}

/// A row with a status and an amount.
fn row(status: &str, amount: Money) -> Result<Fields, Error> {
    let mut row = Fields::new();
    row.insert(Slug::new(STATUS)?, Value::Text(Text::new(status)?))?;
    row.insert(Slug::new(AMOUNT)?, Value::Money(amount.to_wire()))?;
    Ok(row)
}

/// Sets a timer of `actor`.
fn timer(ctx: &mut Ctx<Msg>, actor: &str, after: Duration, data: Msg) -> Result<TimerId, Error> {
    ctx.set_timer(ActorId::new(actor)?, after, data)
}

fn bypassed(ctx: &Ctx<Msg>, actor: &str) -> Result<bool, Error> {
    Ok(ctx.policy_bypassed(&ActorId::new(actor)?))
}

fn mark(ctx: &mut Ctx<Msg>, actor: &str, marker: &str) -> Result<(), Error> {
    ctx.record_marker(Some(ActorId::new(actor)?), marker)
        .map(|_| ())
}

const fn word(approved: bool) -> &'static str {
    if approved { "approved" } else { "refused" }
}

fn design(params: &Params) -> Result<Design, Error> {
    Ok(match params.choice(DESIGN)? {
        "no-stand-in" => Design::NoStandIn,
        "stand-in-live-first" => Design::LiveFirst,
        _ => Design::ReplayFirst,
    })
}

impl StandIn {
    fn state(params: &Params) -> Result<State, Error> {
        let currency = params.money(OPENING)?.currency();
        let amount = |name: &str| {
            let amount = params.money(name)?;
            if amount.is_zero() {
                Ok(Money::zero(currency))
            } else if amount.currency() == currency {
                Ok(amount)
            } else {
                Err(Error::CurrencyMismatch)
            }
        };
        let mut payments = Vec::new();
        for (name, (reference, key)) in PAYMENTS
            .into_iter()
            .zip([
                ("pay-1", "p1"),
                ("pay-2", "p2"),
                ("pay-3", "p3"),
                ("pay-4", "p4"),
            ])
            .chain([(LIVE, ("live-1", "live"))])
        {
            payments.push(Payment {
                reference: Text::new(reference)?,
                idempotency_key: Text::new(key)?,
                amount: amount(name)?,
                stage: Stage::New,
                unknown: false,
                reverse_owed: false,
                decided: false,
                approval: None,
                received: None,
                key: None,
                postings: 0,
            });
        }
        let latency = params.duration(LATENCY)?;
        // An answer in time takes two times the latency.
        let round_trip = latency.as_millis().saturating_mul(2).saturating_add(1);
        let call_timeout = params.duration(CALL_TIMEOUT)?.as_millis().max(round_trip);
        Ok(State {
            design: design(params)?,
            call_timeout: Duration::from_millis(call_timeout)?,
            open_for: params.duration(OPEN_FOR)?,
            replay_after: params.duration(REPLAY_AFTER)?,
            latency,
            payments,
            terminal: Status::new(ActorId::new(TERMINAL)?, "idle")?,
            refused: 0,
            breaker: Breaker::Closed,
            chip: Status::new(ActorId::new(PAYMENTS_SERVICE)?, "idle")?,
            core_back: true,
            pings: 0,
            ping: None,
            log_open: false,
            replaying: false,
            replays: 0,
            replay: None,
            from_payments: Courier::default(),
            from_stand_in: Courier::default(),
            limits: Limits {
                account: amount(ACCOUNT_LIMIT)?,
                total: amount(TOTAL_LIMIT)?,
                others: amount(OTHERS_USED)?,
                used: Money::zero(currency),
            },
            limit_changes: 0,
            limits_table: Table::new(ActorId::new(LIMITS)?, "limits")?,
            log_table: Table::new(ActorId::new(LOG)?, "approvals")?,
            account_table: Table::new(ActorId::new(CORE)?, "account")?,
            journal: Vec::new(),
        })
    }

    /// A message with no payment.
    fn signal(state: &State, edge: &str, op: &str, data: Msg) -> Result<Message<Msg>, Error> {
        Ok(Message::new(EdgeId::new(edge)?, Slug::new(op)?, data).latency(state.latency))
    }

    /// A message about payment `i` that has its idempotency key too.
    fn with_key(
        state: &State,
        i: usize,
        edge: &str,
        op: &str,
        data: Msg,
    ) -> Result<Message<Msg>, Error> {
        let key = state.payment(i)?.idempotency_key.clone();
        Ok(Self::about(state, i, edge, op, data)?.key(key))
    }

    /// A message about payment `i`: its reference and its amount.
    fn about(
        state: &State,
        i: usize,
        edge: &str,
        op: &str,
        data: Msg,
    ) -> Result<Message<Msg>, Error> {
        let payment = state.payment(i)?;
        Ok(Self::signal(state, edge, op, data)?
            .reference(payment.reference.clone())
            .amount(payment.amount))
    }

    /// The marker `<ref>-<what>` of payment `i`.
    fn marker_of(
        state: &State,
        ctx: &mut Ctx<Msg>,
        i: usize,
        what: &str,
    ) -> Result<Annotations, Error> {
        ctx.marker(&format!("{}-{what}", state.payment(i)?.reference()))
    }

    // ---- The card terminal ----

    fn at_terminal(state: &mut State, ctx: &mut Ctx<Msg>, data: Msg) -> Result<(), Error> {
        match data {
            Msg::Due(i) => {
                let note = Self::marker_of(state, ctx, i, "sent")?;
                let pay = Self::with_key(state, i, TERMINAL_TO_PAYMENTS, "pay", Msg::Pay(i))?;
                ctx.send(pay.on_send(note)).map(|_| ())
            }
            Msg::Answer(i, approved) if state.payment(i)?.received.is_none() => {
                state.payment_mut(i)?.received = Some(approved);
                if approved {
                    return Ok(());
                }
                state.refused = state.refused.checked_add(1).ok_or(Error::CounterOverflow)?;
                let count = format!("refused-{}", state.refused);
                state
                    .terminal
                    .set(ctx, &count, Annotations::NONE)
                    .map(|_| ())
            }
            _ => Ok(()),
        }
    }

    // ---- The payments service ----

    fn at_payments(state: &mut State, ctx: &mut Ctx<Msg>, data: Msg) -> Result<(), Error> {
        match data {
            Msg::Pay(i) if state.payment(i)?.stage == Stage::New => match state.breaker {
                Breaker::Closed => Self::call(state, ctx, i)?,
                Breaker::HalfOpen if state.core_back => {
                    state.payment_mut(i)?.stage = Stage::Waiting;
                    mark(ctx, PAYMENTS_SERVICE, "payment-waits")?;
                }
                _ => Self::without_core(state, ctx, i)?,
            },
            Msg::CoreDecision(i, approved) => {
                if let Stage::Calling(_, timer) = state.payment(i)?.stage {
                    ctx.cancel_timer(timer)?;
                    Self::answer(state, ctx, i, approved)?;
                }
            }
            Msg::CallTimeout(i) => Self::call_timed_out(state, ctx, i)?,
            Msg::StandInDecision(i, approved) if state.payment(i)?.stage == Stage::Asking => {
                state.log_open |= approved;
                Self::answer(state, ctx, i, approved)?;
            }
            Msg::PingDue => Self::probe(state, ctx)?,
            Msg::Pong(n) if n == state.pings => Self::core_answered(state, ctx)?,
            Msg::PingTimeout => {
                if let Some((msg, _)) = state.ping.take() {
                    let service = ActorId::new(PAYMENTS_SERVICE)?;
                    ctx.timeout(&service, &msg, state.call_timeout, Annotations::NONE)?;
                    Self::open(state, ctx, "probe-failed")?;
                }
            }
            Msg::Replayed(n) if n == state.replays => state.replaying = false,
            Msg::Ack(..) | Msg::AckTimeout(_) => {
                Self::courier(state, ctx, Sender::Payments, data)?;
            }
            _ => {}
        }
        Self::settle(state, ctx)
    }

    /// Asks core to decide payment `i` and to post it.
    fn call(state: &mut State, ctx: &mut Ctx<Msg>, i: usize) -> Result<(), Error> {
        let debit = Self::with_key(state, i, PAYMENTS_TO_CORE, "debit", Msg::Debit(i))?;
        let msg = ctx.send(debit)?;
        let wait = state.call_timeout;
        let timer = timer(ctx, PAYMENTS_SERVICE, wait, Msg::CallTimeout(i))?;
        state.payment_mut(i)?.stage = Stage::Calling(msg, timer);
        Ok(())
    }

    /// Core did not answer in time. It can still post the payment.
    fn call_timed_out(state: &mut State, ctx: &mut Ctx<Msg>, i: usize) -> Result<(), Error> {
        let Stage::Calling(msg, _) = state.payment(i)?.stage.clone() else {
            return Ok(());
        };
        let note = ctx.marker("core-timeout")?;
        let service = ActorId::new(PAYMENTS_SERVICE)?;
        ctx.timeout(&service, &msg, state.call_timeout, note)?;
        state.payment_mut(i)?.unknown = true;
        if state.breaker == Breaker::Closed {
            state.core_back = false;
            Self::open(state, ctx, "circuit-open")?;
        }
        Self::without_core(state, ctx, i)
    }

    /// The decision when core cannot decide.
    fn without_core(state: &mut State, ctx: &mut Ctx<Msg>, i: usize) -> Result<(), Error> {
        if bypassed(ctx, PAYMENTS_SERVICE)? {
            Self::approve(state, ctx, i, Sender::Payments)?;
            return Self::answer(state, ctx, i, true);
        }
        if state.design == Design::NoStandIn {
            return Self::answer(state, ctx, i, false);
        }
        state.payment_mut(i)?.stage = Stage::Asking;
        let ask = Self::about(state, i, PAYMENTS_TO_STAND_IN, "decide", Msg::Decide(i))?;
        ctx.send(ask).map(|_| ())
    }

    /// `sender` approves payment `i` without core, and must send it to core later.
    fn approve(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        i: usize,
        sender: Sender,
    ) -> Result<(), Error> {
        state.payment_mut(i)?.approval = Some(Approval::Pending);
        state.courier(sender).items.push_back(i);
        let agreed = state.limits.agreed()?;
        if agreed.checked_sub(state.exposure()?)?.is_negative() {
            let at = match sender {
                Sender::Payments => PAYMENTS_SERVICE,
                Sender::StandIn => STAND_IN,
            };
            mark(ctx, at, "limit-broken")?;
        }
        Ok(())
    }

    /// Answers the terminal. A refused payment with an unknown outcome gets a `reverse` later.
    fn answer(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        i: usize,
        approved: bool,
    ) -> Result<(), Error> {
        let payment = state.payment_mut(i)?;
        payment.stage = Stage::Answered(approved);
        if !approved && payment.unknown {
            payment.reverse_owed = true;
            state.from_payments.items.push_back(i);
        }
        let note = Self::marker_of(state, ctx, i, "answered")?;
        let data = Msg::Answer(i, approved);
        let answer = Self::about(state, i, PAYMENTS_TO_TERMINAL, word(approved), data)?;
        ctx.send(answer.on_send(note)).map(|_| ())
    }

    /// Moves the breaker, and shows it if the policy of the service is not bypassed.
    fn turn(state: &mut State, ctx: &mut Ctx<Msg>, to: Breaker, marker: &str) -> Result<(), Error> {
        state.breaker = to;
        if bypassed(ctx, PAYMENTS_SERVICE)? {
            return mark(ctx, PAYMENTS_SERVICE, marker);
        }
        let note = ctx.marker(marker)?;
        state.chip.set(ctx, to.word(), note).map(|_| ())
    }

    fn open(state: &mut State, ctx: &mut Ctx<Msg>, marker: &str) -> Result<(), Error> {
        Self::turn(state, ctx, Breaker::Open, marker)?;
        timer(ctx, PAYMENTS_SERVICE, state.open_for, Msg::PingDue).map(|_| ())
    }

    /// The breaker is half open: one `ping` asks if core is back.
    fn probe(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        if state.pings >= MAX_TRIES {
            return Ok(());
        }
        state.pings = state.pings.checked_add(1).ok_or(Error::CounterOverflow)?;
        Self::turn(state, ctx, Breaker::HalfOpen, "half-open")?;
        let ping = Msg::Ping(state.pings);
        let msg = ctx.send(Self::signal(state, PAYMENTS_TO_CORE, "ping", ping)?)?;
        let wait = state.call_timeout;
        state.ping = Some((msg, timer(ctx, PAYMENTS_SERVICE, wait, Msg::PingTimeout)?));
        Ok(())
    }

    fn core_answered(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let Some((_, timer)) = state.ping.take() else {
            return Ok(());
        };
        ctx.cancel_timer(timer)?;
        state.core_back = true;
        mark(ctx, PAYMENTS_SERVICE, "core-back")?;
        if state.design == Design::ReplayFirst {
            return Ok(());
        }
        Self::close(state, ctx)
    }

    /// After the return of core: sends what core does not have, then closes the breaker.
    fn settle(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let asking = state.payments.iter().any(|p| p.stage == Stage::Asking);
        if !state.core_back || asking {
            return Ok(());
        }
        if state.log_open && !state.replaying {
            state.log_open = false;
            state.replaying = true;
            state.replays = state.replays.checked_add(1).ok_or(Error::CounterOverflow)?;
            let data = Msg::Replay(state.replays);
            ctx.send(Self::signal(state, PAYMENTS_TO_STAND_IN, "replay", data)?)?;
        }
        Self::deliver(state, ctx, Sender::Payments)?;
        if state.replaying || !state.from_payments.items.is_empty() {
            return Ok(());
        }
        Self::close(state, ctx)
    }

    /// Closes the breaker. The payments that wait go to core, in the order of arrival.
    fn close(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        if state.breaker != Breaker::HalfOpen {
            return Ok(());
        }
        Self::turn(state, ctx, Breaker::Closed, "circuit-closed")?;
        for i in 0..state.payments.len() {
            if state.payment(i)?.stage == Stage::Waiting {
                Self::call(state, ctx, i)?;
            }
        }
        Ok(())
    }

    // ---- The way back to core, for the payments service and for the stand-in service ----

    /// Sends the first item to core, if no item is on its way.
    fn deliver(state: &mut State, ctx: &mut Ctx<Msg>, sender: Sender) -> Result<(), Error> {
        let courier = state.courier(sender);
        let (Some(&i), None) = (courier.items.front(), &courier.in_flight) else {
            return Ok(());
        };
        if courier.tries >= MAX_TRIES {
            return Ok(());
        }
        courier.tries = courier.tries.checked_add(1).ok_or(Error::CounterOverflow)?;
        let attempt = courier.tries;
        let (edge, at) = match sender {
            Sender::Payments => (PAYMENTS_TO_CORE, PAYMENTS_SERVICE),
            Sender::StandIn => (STAND_IN_TO_CORE, STAND_IN),
        };
        let (op, data, marker) = if state.payment(i)?.stood_in() {
            ("post", Msg::Post(sender, i), "replay-started")
        } else {
            ("reverse", Msg::Reverse(i), "reverse-sent")
        };
        let note = ctx.marker(marker)?;
        let message = Self::with_key(state, i, edge, op, data)?;
        let msg = ctx.send(message.attempt(attempt).on_send(note))?;
        let timer = timer(ctx, at, state.call_timeout, Msg::AckTimeout(sender))?;
        state.courier(sender).in_flight = Some((msg, timer));
        Ok(())
    }

    /// Core answered the first item, or did not answer in time. The next `deliver` goes on.
    fn courier(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        sender: Sender,
        data: Msg,
    ) -> Result<(), Error> {
        let wait = state.call_timeout;
        let courier = state.courier(sender);
        match data {
            Msg::Ack(_, i) if courier.items.front() == Some(&i) => {
                if let Some((_, timer)) = courier.in_flight.take() {
                    ctx.cancel_timer(timer)?;
                }
                courier.items.pop_front();
                courier.tries = 0;
                let payment = state.payment_mut(i)?;
                payment.approval = payment.approval.map(|_| Approval::Acknowledged);
                payment.reverse_owed = false;
                if sender == Sender::StandIn {
                    Self::entry_posted(state, ctx, i)?;
                }
            }
            Msg::AckTimeout(_) => {
                if let Some((msg, _)) = courier.in_flight.take() {
                    let at = match sender {
                        Sender::Payments => PAYMENTS_SERVICE,
                        Sender::StandIn => STAND_IN,
                    };
                    ctx.timeout(&ActorId::new(at)?, &msg, wait, Annotations::NONE)?;
                }
            }
            _ => {}
        }
        Ok(())
    }

    // ---- The stand-in service ----

    fn at_stand_in(state: &mut State, ctx: &mut Ctx<Msg>, data: Msg) -> Result<(), Error> {
        match data {
            Msg::Decide(i) if !state.payment(i)?.decided => return Self::decide(state, ctx, i),
            Msg::Replay(n) => {
                return timer(ctx, STAND_IN, state.replay_after, Msg::ReplayDue(n)).map(|_| ());
            }
            // `None` is less than each number, and a late copy has an old number.
            Msg::ReplayDue(n) => state.replay = state.replay.max(Some(n)),
            Msg::Ack(..) | Msg::AckTimeout(_) => {
                Self::courier(state, ctx, Sender::StandIn, data)?;
            }
            _ => {}
        }
        let Some(n) = state.replay else {
            return Ok(());
        };
        Self::deliver(state, ctx, Sender::StandIn)?;
        if state.from_stand_in.items.is_empty() {
            state.replay = None;
            let note = ctx.marker("replay-ended")?;
            let edge = STAND_IN_TO_PAYMENTS;
            let ended = Self::signal(state, edge, "done", Msg::Replayed(n))?;
            ctx.send(ended.on_send(note))?;
        }
        Ok(())
    }

    /// The limits, then the log, then the answer.
    fn decide(state: &mut State, ctx: &mut Ctx<Msg>, i: usize) -> Result<(), Error> {
        let payment = state.payment_mut(i)?;
        payment.decided = true;
        let (amount, reference) = (payment.amount, payment.reference.clone());
        let approved = state.limits.have_room(amount)? || bypassed(ctx, STAND_IN)?;
        let note = if approved {
            state.limits.used = state.limits.used.checked_add(amount)?;
            let taken = ctx.marker("limit-taken")?;
            Self::show_limits(state, ctx, taken)?;
            let logged = ctx.marker("approval-logged")?;
            // The queue of the replay is the full log. The store on screen has room for four rows.
            if state.log_table.len() < MAX_VISIBLE_ROWS {
                let entry = row("pending", amount)?;
                let key = reference.as_str();
                state.log_table.insert(ctx, key, entry, logged)?;
            }
            Self::approve(state, ctx, i, Sender::StandIn)?;
            Annotations::NONE
        } else {
            ctx.marker("limit-reached")?
        };
        let data = Msg::StandInDecision(i, approved);
        // The `decide` has the amount. The answer has only the reference.
        let answer = Self::signal(state, STAND_IN_TO_PAYMENTS, word(approved), data)?;
        ctx.send(answer.reference(reference).on_send(note))
            .map(|_| ())
    }

    /// Core has approval `i`, and the log shows it.
    fn entry_posted(state: &mut State, ctx: &mut Ctx<Msg>, i: usize) -> Result<(), Error> {
        let reference = state.payment(i)?.reference.clone();
        let key = reference.as_str();
        if state.log_table.get(key).is_none() {
            return Ok(());
        }
        let posted = [(STATUS, Value::Text(Text::new("posted")?))];
        state
            .log_table
            .update(ctx, key, &posted, Annotations::NONE)
            .map(|_| ())
    }

    /// Writes what is used, for the account and in total. The two rows are one change.
    fn show_limits(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        mut note: Annotations,
    ) -> Result<(), Error> {
        state.limit_changes = state
            .limit_changes
            .checked_add(1)
            .ok_or(Error::CounterOverflow)?;
        let group = Slug::new(&format!("limits-{}", state.limit_changes))?;
        note.concurrent = Some(group.clone());
        let (used, total) = (state.limits.used, state.limits.total_used()?);
        let table = &mut state.limits_table;
        table.update(ctx, ACCOUNT_ROW, &cell(USED, used), note)?;
        let note = Annotations::concurrent(group);
        table
            .update(ctx, TOTAL_ROW, &cell(USED, total), note)
            .map(|_| ())
    }

    // ---- The core banking ledger ----

    fn at_core(state: &mut State, ctx: &mut Ctx<Msg>, data: Msg) -> Result<(), Error> {
        let reply = match data {
            Msg::Ping(n) => Self::signal(state, CORE_TO_PAYMENTS, "pong", Msg::Pong(n))?,
            Msg::Debit(i) => {
                let approved = Self::debit(state, ctx, i)?;
                let answer = Msg::CoreDecision(i, approved);
                Self::about(state, i, CORE_TO_PAYMENTS, word(approved), answer)?
            }
            // The approval binds the bank, so there is no check of the balance.
            Msg::Post(sender, i) => {
                if !state.payment(i)?.posted() {
                    Self::post(state, ctx, i)?;
                }
                let edge = match sender {
                    Sender::Payments => CORE_TO_PAYMENTS,
                    Sender::StandIn => CORE_TO_STAND_IN,
                };
                Self::about(state, i, edge, "posted", Msg::Ack(sender, i))?
            }
            Msg::Reverse(i) => {
                let amount = state.payment(i)?.amount;
                if state.payment(i)?.posted() {
                    Self::book(state, CARD_SCHEME, CUSTOMER, amount)?;
                    let note = ctx.marker("reversed")?;
                    Self::show_balance(state, ctx, note)?;
                }
                state.payment_mut(i)?.key = Some(Key::Reversed);
                let done = Msg::Ack(Sender::Payments, i);
                Self::about(state, i, CORE_TO_PAYMENTS, "ok", done)?
            }
            _ => return Ok(()),
        };
        ctx.send(reply).map(|_| ())
    }

    /// The check of the balance and the posting are one transaction. A key gets one decision.
    fn debit(state: &mut State, ctx: &mut Ctx<Msg>, i: usize) -> Result<bool, Error> {
        let payment = state.payment(i)?;
        if let Some(key) = payment.key {
            return Ok(key == Key::Posted);
        }
        let after = state.balance()?.checked_sub(payment.amount)?;
        if after.is_negative() {
            state.payment_mut(i)?.key = Some(Key::Refused);
            return Ok(false);
        }
        Self::post(state, ctx, i)?;
        if !state.unposted()?.is_zero() {
            mark(ctx, CORE, "stale-approval")?;
        }
        Ok(true)
    }

    fn post(state: &mut State, ctx: &mut Ctx<Msg>, i: usize) -> Result<(), Error> {
        let payment = state.payment_mut(i)?;
        payment.key = Some(Key::Posted);
        payment.postings = payment
            .postings
            .checked_add(1)
            .ok_or(Error::CounterOverflow)?;
        let amount = payment.amount;
        Self::book(state, CUSTOMER, CARD_SCHEME, amount)?;
        let note = Self::marker_of(state, ctx, i, "posted")?;
        Self::show_balance(state, ctx, note)?;
        if state.balance()?.is_negative() {
            mark(ctx, CORE, "overdrawn")?;
        }
        Ok(())
    }

    /// One entry with two legs: debit `from`, credit `to`.
    fn book(state: &mut State, from: &str, to: &str, amount: Money) -> Result<(), Error> {
        let legs = [Leg::debit(from, amount)?, Leg::credit(to, amount)?];
        state.journal.extend(legs);
        Ok(())
    }

    fn show_balance(state: &mut State, ctx: &mut Ctx<Msg>, note: Annotations) -> Result<(), Error> {
        let balance = cell(AMOUNT, state.balance()?);
        state
            .account_table
            .update(ctx, BALANCE_ROW, &balance, note)
            .map(|_| ())
    }

    /// Records `done` when nothing is open.
    fn finish(state: &State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let open = |p: &Payment| {
            let sent = !p.amount.is_zero();
            sent && (p.received.is_none()
                || p.reverse_owed
                || p.approval == Some(Approval::Pending))
        };
        if state.breaker == Breaker::Closed && !state.replaying && !state.payments.iter().any(open)
        {
            ctx.record_marker(None, "done")?;
        }
        Ok(())
    }
}

impl Model for StandIn {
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
        let all = design(params)? != Design::NoStandIn;
        ACTORS
            .iter()
            .filter(|(_, _, stand_in)| all || !stand_in)
            .map(|(id, kind, _)| actor(id, kind))
            .collect()
    }

    fn edges(&self, params: &Params) -> Result<Vec<Edge>, Error> {
        let all = design(params)? != Design::NoStandIn;
        EDGES
            .iter()
            .filter(|(_, from, to)| all || (*from != STAND_IN && *to != STAND_IN))
            .map(|(id, from, to)| edge(id, from, to))
            .collect()
    }

    fn invariants(&self, _: &Params) -> Result<Vec<Box<dyn Invariant<State>>>, Error> {
        Ok(vec![
            Box::new(ExposureWithinLimit(Slug::new(EXPOSURE_WITHIN_LIMIT)?)),
            Box::new(ApprovalsPostedOnce(Slug::new(APPROVALS_POSTED_ONCE)?)),
            Box::new(RefusedMovesNothing(Slug::new(REFUSED_MOVES_NOTHING)?)),
        ])
    }

    fn init(&self, params: &Params, ctx: &mut Ctx<Msg>) -> Result<State, Error> {
        let mut state = Self::state(params)?;
        let opening = params.money(OPENING)?;
        if !opening.is_zero() {
            Self::book(&mut state, SETTLEMENT_BANK, CUSTOMER, opening)?;
        }
        let balance = row("posted", opening)?;
        state
            .account_table
            .insert(ctx, BALANCE_ROW, balance, Annotations::NONE)?;
        if state.design != Design::NoStandIn {
            let limits = state.limits;
            for (key, limit, used) in [
                (ACCOUNT_ROW, limits.account, limits.used),
                (TOTAL_ROW, limits.total, limits.total_used()?),
            ] {
                let mut cells = Fields::new();
                cells.insert(Slug::new(LIMIT)?, Value::Money(limit.to_wire()))?;
                cells.insert(Slug::new(USED)?, Value::Money(used.to_wire()))?;
                let note = Annotations::NONE;
                state.limits_table.insert(ctx, key, cells, note)?;
            }
        }
        if !bypassed(ctx, PAYMENTS_SERVICE)? {
            let closed = state.breaker.word();
            state.chip.set(ctx, closed, Annotations::NONE)?;
        }
        let gap = params.duration(GAP)?.as_millis();
        let mut at = params.duration(FIRST_AT)?.as_millis();
        for (i, payment) in state.payments.iter().enumerate() {
            if payment.reference() == "live-1" {
                at = params.duration(LIVE_AT)?.as_millis();
            }
            if !payment.amount.is_zero() {
                timer(ctx, TERMINAL, Duration::from_millis(at)?, Msg::Due(i))?;
                at = at.checked_add(gap).ok_or(Error::TimeOverflow)?;
            }
        }
        Ok(state)
    }

    fn handle(&self, state: &mut State, next: Next<Msg>, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let (at, data) = match next {
            Next::Woke(w) => (w.actor, w.data),
            Next::Delivered(d) => (d.to, d.data),
            // None of `inject-message`, `concurrent-pair` or the rail faults.
            _ => return Ok(()),
        };
        match at.as_str() {
            TERMINAL => Self::at_terminal(state, ctx, data)?,
            PAYMENTS_SERVICE => Self::at_payments(state, ctx, data)?,
            STAND_IN => Self::at_stand_in(state, ctx, data)?,
            _ => Self::at_core(state, ctx, data)?,
        }
        Self::finish(state, ctx)
    }
}

#[cfg(test)]
mod tests {
    use super::{
        Approval, ApprovalsPostedOnce, Key, PARAMS, RefusedMovesNothing, Stage, StandIn, State,
    };
    use sim_core::model::Params;
    use sim_core::trace::{Fields, InvariantStatus};
    use sim_core::{Error, Invariant, Slug};

    fn fresh() -> Result<State, Error> {
        let params = Params::resolve(PARAMS, &Fields::new()).map_err(|_| Error::UnknownRow)?;
        StandIn::state(&params)
    }

    /// No run of the model can break this rule, so the check is tested on states made to break
    /// it: a second posting, and an approval that core says it has and does not have.
    #[test]
    fn an_approval_with_two_postings_or_none_breaks_the_invariant() -> Result<(), Error> {
        let check = ApprovalsPostedOnce(Slug::new(super::APPROVALS_POSTED_ONCE)?);
        for (approval, postings, expected) in [
            (Approval::Pending, 0, InvariantStatus::Holds),
            (Approval::Pending, 1, InvariantStatus::Holds),
            (Approval::Acknowledged, 1, InvariantStatus::Holds),
            (Approval::Pending, 2, InvariantStatus::Violated),
            (Approval::Acknowledged, 0, InvariantStatus::Violated),
        ] {
            let mut state = fresh()?;
            let payment = state.payment_mut(0)?;
            payment.approval = Some(approval);
            payment.postings = postings;
            assert_eq!(check.check(&state)?.status(), expected);
        }
        Ok(())
    }

    /// The same for a refused payment that core posted, with no `reverse` to come.
    #[test]
    fn a_refused_payment_with_a_posting_breaks_the_invariant() -> Result<(), Error> {
        let check = RefusedMovesNothing(Slug::new(super::REFUSED_MOVES_NOTHING)?);
        for (key, reverse_owed, expected) in [
            (Key::Refused, false, InvariantStatus::Holds),
            (Key::Reversed, false, InvariantStatus::Holds),
            (Key::Posted, true, InvariantStatus::Holds),
            (Key::Posted, false, InvariantStatus::Violated),
        ] {
            let mut state = fresh()?;
            let payment = state.payment_mut(0)?;
            payment.stage = Stage::Answered(false);
            payment.key = Some(key);
            payment.reverse_owed = reverse_owed;
            assert_eq!(check.check(&state)?.status(), expected);
        }
        Ok(())
    }
}
