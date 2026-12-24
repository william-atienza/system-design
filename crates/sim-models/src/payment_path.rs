//! The payment request path (P1-01, lessons A1 and A2): one payment crossing every hop, with
//! per-hop latency, timeouts, a retry policy and a status inquiry. It reproduces the unknown
//! outcome that causes a double charge, and the policy that avoids it.
//!
//! # The design
//!
//! The customer app sends `pay` (transfer `tr-1`, the amount) to the API gateway, which passes
//! it to the payments service. The payments service records the payment in its ledger store
//! (table `payments`, row `p-1`, status `pending`) and sends `debit` to the core banking
//! system with a core reference. Core banking debits the customer's account (one journal
//! entry: debit `customer`, credit `merchant`) and answers `ok`. The payments service
//! marks the row `captured` and answers `paid`, which the gateway passes back to the app.
//!
//! The payments service waits `core-timeout` for core banking. When the wait runs out, it does
//! not know whether the debit happened: the outcome is unknown. What it does next is the
//! `retry-policy` parameter:
//!
//! - **`blind`** (naive): a timeout is a failure. After `backoff` it sends a new `debit` with
//!   a new core reference (`p-1-r2`, `p-1-r3`). If the first debit did happen and only its
//!   answer was lost or late, core banking sees a new instruction and charges again.
//! - **`unknown-aware`** (the fix): a timeout is an unknown outcome. The row goes to
//!   `unknown`, and after `backoff` the service sends `inquire` with the same core reference.
//!   Core banking answers `found` (the debit happened: the row is captured, nothing is sent
//!   again) or `not-found` (it has not yet: the service sends `debit` again, with the same
//!   reference). In this model core banking refuses to charge a reference twice, so a late
//!   first `debit` that arrives after the retry is answered `ok` without a second
//!   charge. That is an assumption of the model, not a claim about every core: many legacy
//!   cores do not deduplicate on the instruction reference, which is why the inquiry exists
//!   (verify with the SME before a lesson states it).
//!
//! Reusing the core reference against core banking's check is idempotency on the
//! payments-to-core hop: the core reference acts as the key. Narration must not say that the
//! fix "has no idempotency".
//!
//! Each further call to core banking (a retried `debit` or an `inquire`) uses one of
//! `retries`, and the backoff doubles on each. A message's `attempt` counts calls of its own
//! op for the payment: the first `inquire` is attempt 1, and a `debit` sent after
//! `not-found` is attempt 2, the second `debit`. When none are left, `blind` marks the payment
//! `failed` and answers `failed`; `unknown-aware` keeps it `unknown` and answers `pending`,
//! because it still does not know. That includes a last `not-found`: an earlier `debit` may
//! still be travelling and land after it, so `not-found` is not final. A late `ok` or
//! `found` still captures an `unknown-aware` payment and sends `paid`.
//!
//! The app waits `app-timeout` for an answer and resends `pay` up to `app-retries` times.
//! Once it has given up (`timed-out`) it has told the customer the payment timed out: an
//! answer that arrives later changes nothing the app shows.
//! There is no idempotency key on the app-to-payments hop, so the payments service treats a
//! resent `pay` as a new payment (`p-2`) with a new core reference: that gap is the subject
//! of B1 and of the idempotency model (P1-02), which composes this one. `app-retries` is 0 by
//! default.
//!
//! The app also has a latency budget, `budget`, measured from its first `pay`. An answer
//! (`paid`, `failed` or `pending`) that reaches the app within it keeps the budget, even one
//! that comes after the app gave up; none by then breaks it, 1 ms after the budget.
//!
//! # Actors and edges
//!
//! Five actors and six edges, within the 9 nodes and 12 edges of a lesson scene.
//!
//! | Actor | Kind | Role |
//! | --- | --- | --- |
//! | `app` | `client` | The customer app: pays, waits, may resend |
//! | `gateway` | `service` | The API gateway: passes `pay` in and answers out |
//! | `payments` | `service` | The payments service: records, debits, times out, retries or inquires |
//! | `ledger` | `store` | The payments store: the payments service's operational table `payments` (one row per payment). Not the book of record; label it "Payments store" in a scene, never "Ledger" (#143) |
//! | `core-banking` | `external` | Holds the customer's account; posts the debit journal entry |
//!
//! | Edge | From | To | Carries |
//! | --- | --- | --- | --- |
//! | `app-to-gateway` | `app` | `gateway` | `pay` |
//! | `gateway-to-app` | `gateway` | `app` | `paid`, `failed`, `pending` |
//! | `gateway-to-payments` | `gateway` | `payments` | `pay` |
//! | `payments-to-gateway` | `payments` | `gateway` | `paid`, `failed`, `pending` |
//! | `payments-to-core` | `payments` | `core-banking` | `debit`, `inquire` |
//! | `core-to-payments` | `core-banking` | `payments` | `ok`, `found`, `not-found` |
//!
//! The payments store (actor `ledger`, the spec's "ledger store") is written in place by the
//! payments service, so it has no edges. Core banking is the book of record for the
//! customer's account and holds the journal.
//!
//! # State words
//!
//! - `app`: `idle`, `waiting`, then `done`, `failed`, `pending` or `timed-out`.
//! - `payments` (the service): no `state` event until a call to core banking times out. The
//!   `timeout` event shows that (the player's `timeout` chip). A `blind` retry under a new
//!   reference then moves it to `retrying`, with that reference (`p-1-r2`); and when it
//!   answers a payment that timed out, it moves to `captured`, `failed` or `unknown` (for
//!   `paid`, `failed` or `pending`), with the reference of its last call. So the chip of a
//!   timeout never outlives the answer. A composing model that sends the answers itself
//!   ([`State::hold_answers`]) owns the service's chip, and none of these is recorded.
//! - `payments` row `status`: `pending`, then `retrying` (`blind`) or `unknown`
//!   (`unknown-aware`), then `captured`; or `failed` (`blind` only), or `unknown` at the end
//!   (`unknown-aware` only).
//!
//! # Parameters
//!
//! | Name | Kind | Default | Bounds |
//! | --- | --- | --- | --- |
//! | `retry-policy` | choice | `unknown-aware` | `blind`, `unknown-aware` |
//! | `amount` | money | 120.00 EUR | 1 to 10^12 minor units; EUR, PHP, JPY or KWD |
//! | `app-latency` | quantity, `milliseconds` | 20 | 1 to 60,000; app to gateway, each way |
//! | `service-latency` | quantity, `milliseconds` | 5 | 1 to 60,000; gateway to payments, each way |
//! | `core-latency` | quantity, `milliseconds` | 30 | 1 to 60,000; payments to core banking, each way |
//! | `jitter` | quantity, `milliseconds` | 0 | 0 to 1,000; each message adds 0 to `jitter`, drawn from the seed |
//! | `core-timeout` | quantity, `milliseconds` | 200 | 1 to 600,000; how long payments waits for core banking |
//! | `backoff` | quantity, `milliseconds` | 50 | 0 to 60,000; wait before the first further call, doubling after |
//! | `retries` | quantity, `attempts` | 2 | 0 to 5; further calls to core banking after the first `debit` |
//! | `app-timeout` | quantity, `milliseconds` | 2,000 | 1 to 600,000; how long the app waits for an answer |
//! | `app-retries` | quantity, `attempts` | 0 | 0 to 3; how often the app resends `pay` |
//! | `budget` | quantity, `milliseconds` | 500 | 1 to 600,000; the app's latency budget |
//!
//! # Faults
//!
//! `drop`, `delay`, `dependency-slow` and `dependency-down`. The ones that teach:
//!
//! - **Drop response:** `drop` on `core-to-payments`. Core banking charged, its answer is
//!   lost. `blind` charges again under a new reference (240.00 EUR against 120.00 EUR);
//!   `unknown-aware` inquires, gets `found` and charges once.
//! - **Drop request:** `drop` on `payments-to-core`. The first `debit` never arrives. Both
//!   policies charge once: `blind` by its new `debit`, `unknown-aware` by `not-found` and
//!   then `debit` with the same reference.
//! - **Delay:** `delay` on `payments-to-core` by more than `core-timeout`. The first `debit`
//!   arrives late. `blind` charges twice; `unknown-aware` holds, because core banking
//!   refuses the reference it already charged.
//! - **Dependency slow:** `dependency-slow` on `core-banking` with `by` above
//!   `core-timeout`. Every answer from core banking is late. `blind` charges twice;
//!   `unknown-aware` holds. A large `by` also breaks the latency budget.
//! - **Dependency down:** `dependency-down` on `core-banking`. Everything sent to it is lost
//!   while it is down. `blind` gives up and answers `failed`; `unknown-aware` answers
//!   `pending`, or charges once if core banking comes back within its retries. Nobody is
//!   charged twice.
//! - **Late debit, no retries left:** `delay` on `payments-to-core` with `retries` 1.
//!   `unknown-aware` gets `not-found` before the late `debit` lands, answers `pending`, then
//!   captures the payment when the late `ok` arrives. It never answers `failed` for a
//!   payment that is then debited.
//!
//! `drop` and `delay` on the other edges, and the windowed faults on the other actors, also
//! work: they lose or slow the hop they target.
//!
//! # Invariants
//!
//! - `charged-once` ([`ChargedExactlyOnce`], "Customer charged exactly once", in the
//!   amount's currency): core banking never charges `tr-1` more than once. A double charge
//!   of 120.00 EUR shows measured 24000, expected 12000 and a discrepancy of 12000 minor
//!   units.
//! - `reply-in-budget` ([`ReplyInBudget`], "Reply within the latency budget", for A1): the app
//!   has an answer within `budget` of its first `pay`. A bound in milliseconds (trace
//!   contract 1.2, `"bound": "at-most"`, issue #156): `measured` is the app's wait, `expected`
//!   the budget, and the discrepancy the overrun. The wait is 0 until the first answer
//!   reaches the app, then the time it took (110 ms on the default path: holds, 0 over). If
//!   none has come when the budget runs out, the wait is the budget plus 1 ms (violated, 1 ms
//!   over), and a later answer gives its own, longer wait.
//!
//! # Message content
//!
//! Each message carries its content and its links (trace contract 1.3, ADR-016), as HTTP. A new
//! seed, a fault or a retry can bring any of them to a step that has the inspector, and the
//! change marks of a message need the message before it. Every value is made up.
//!
//! | Message | Line | Headers | Body |
//! | --- | --- | --- | --- |
//! | `pay`, from the app | `POST /payments` | `Authorization` (a placeholder), `Idempotency-Key` | `amount`, `creditor.account`, `reference` (`tr-1`) |
//! | `pay`, from the gateway | the same | `Idempotency-Key`, `X-Customer-Id` | the same |
//! | `debit` | `POST /debits` | none | `amount`, `creditor.account`, `debtor.account`, `reference` (the core reference) |
//! | `inquire` | `GET /debits/<core reference>` | none | none |
//! | `ok`, `found` | `200` | none | `reference`, `state` (`debited`) |
//! | `not-found` | `404` | none | `reference`, `state` |
//! | `paid`, `pending`, `failed` | `201`, `202`, `504` | `Idempotency-Key` | `amount`, `payment` (`p-1`), `reference` (`tr-1`), `state` (the op) |
//!
//! - The gateway checks the token of the app. It removes `Authorization` and adds
//!   `X-Customer-Id`, the customer that the token names.
//! - `Idempotency-Key` is there only when the app sends a key. This model has none; the
//!   idempotency model has one.
//! - `made_from`: the gateway's messages, each `debit` of a payment (from `pay`), and an answer
//!   that a message of core banking brought. An `inquire` has none: the service asks about its own
//!   `debit`. `reply_to` is on every answer.
//! - A late `paid` after `pending` answers the same request a second time. That is a limit of the
//!   model: over HTTP, the app would ask again or get a notification.
//!
//! # Markers
//!
//! Each names the first time something happens, so a lesson step can bind to it.
//!
//! | Marker | On |
//! | --- | --- |
//! | `start` | the app's first `pay` |
//! | `forwarded` | the gateway's first `pay` to the payments service |
//! | `recorded` | the first `payments` row, status `pending` |
//! | `debit-sent` | the payments service's first `debit` |
//! | `charged` | core banking's first journal line |
//! | `charged-again` | core banking's second journal entry: the double charge |
//! | `already-debited` | core banking's first `ok` for a reference it had already charged, without charging |
//! | `timeout` | the payments service's first timeout waiting on core banking |
//! | `held-unknown` | the first row update to `unknown` (`unknown-aware`) |
//! | `inquiry` | the first `inquire` (`unknown-aware`) |
//! | `found` | core banking's first `found` |
//! | `not-found` | core banking's first `not-found` |
//! | `retry` | the first retry: `blind`, the row update to the new reference, ahead of its `debit`; `unknown-aware`, the `debit` sent again after `not-found`, with the same reference |
//! | `captured` | the first row update to `captured` |
//! | `gave-up` | the first row update to `failed` (`blind` only) |
//! | `unresolved` | the first `pending` answer: retries spent (or a last `not-found`), outcome still unknown |
//! | `done` | the app's change to `done` |
//! | `failed` | the app's change to `failed` |
//! | `pending` | the app's change to `pending` |
//! | `app-timeout` | the app's first timeout |
//! | `app-retry` | the app's first resent `pay` |
//! | `app-gave-up` | the app's change to `timed-out` |
//! | `over-budget` | a `marker` event on the app when the budget runs out with no answer (1 ms after `budget`) |

/// The model's id.
pub const ID: &str = "payment-path";

/// `blind` or `unknown-aware`.
pub const RETRY_POLICY: &str = "retry-policy";
/// The amount to pay.
pub const AMOUNT: &str = "amount";
/// One-way latency between the app and the gateway.
pub const APP_LATENCY: &str = "app-latency";
/// One-way latency between the gateway and the payments service.
pub const SERVICE_LATENCY: &str = "service-latency";
/// One-way latency between the payments service and core banking.
pub const CORE_LATENCY: &str = "core-latency";
/// Most extra latency per message, drawn from the run's seed.
pub const JITTER: &str = "jitter";
/// How long the payments service waits for core banking.
pub const CORE_TIMEOUT: &str = "core-timeout";
/// Wait before the first further call to core banking; doubles on each.
pub const BACKOFF: &str = "backoff";
/// Further calls to core banking after the first `debit`.
pub const RETRIES: &str = "retries";
/// How long the app waits for an answer.
pub const APP_TIMEOUT: &str = "app-timeout";
/// How often the app resends `pay`.
pub const APP_RETRIES: &str = "app-retries";
/// The app's latency budget, from its first `pay`.
pub const BUDGET: &str = "budget";

/// Every marker the model records, each at most once per run.
pub const MARKERS: &[&str] = &[
    "start",
    "forwarded",
    "recorded",
    "debit-sent",
    "charged",
    "charged-again",
    "already-debited",
    "timeout",
    "held-unknown",
    "inquiry",
    "found",
    "not-found",
    "retry",
    "captured",
    "gave-up",
    "unresolved",
    "done",
    "failed",
    "pending",
    "app-timeout",
    "app-retry",
    "app-gave-up",
    "over-budget",
];

use alloc::boxed::Box;
use alloc::format;
use alloc::vec;
use alloc::vec::Vec;

use sim_core::content::{Content, Format, Part};
use sim_core::engine::TimerId;
use sim_core::invariant::{ChargedExactlyOnce, Payment, Payments};
use sim_core::model::{
    Ctx, Journal, Leg, Message, Model, ParamKind, ParamSpec, Params, Status, Table, actor, edge,
};
use sim_core::trace::{Actor, Annotations, Edge, Fields, Payload, StatePayload, Value};
use sim_core::{
    ActorId, Currency, Duration, EdgeId, Error, FaultKind, Invariant, Money, MsgId, Next, Outcome,
    Slug, Text,
};

const APP: &str = "app";
const GATEWAY: &str = "gateway";
const PAYMENTS: &str = "payments";
const LEDGER: &str = "ledger";
const CORE: &str = "core-banking";
const APP_TO_GATEWAY: &str = "app-to-gateway";
const GATEWAY_TO_APP: &str = "gateway-to-app";
const GATEWAY_TO_PAYMENTS: &str = "gateway-to-payments";
const PAYMENTS_TO_GATEWAY: &str = "payments-to-gateway";
const PAYMENTS_TO_CORE: &str = "payments-to-core";
const CORE_TO_PAYMENTS: &str = "core-to-payments";

const TRANSFER: &str = "tr-1";
const PAYMENTS_TABLE: &str = "payments";
/// The customer that the app's token names, and the scope of a key in the idempotency model.
pub(crate) const CUSTOMER: &str = "c-1";
/// The two accounts of core banking's journal entry.
const CUSTOMER_ACCOUNT: &str = "customer";
const MERCHANT: &str = "merchant";
const KEY_HEADER: &str = "Idempotency-Key";

const fn ms(name: &'static str, min: i128, max: i128, default: i128) -> ParamSpec {
    ParamSpec {
        name,
        kind: ParamKind::Quantity {
            unit: "milliseconds",
            min,
            max,
            default,
        },
    }
}

const fn attempts(name: &'static str, max: i128, default: i128) -> ParamSpec {
    ParamSpec {
        name,
        kind: ParamKind::Quantity {
            unit: "attempts",
            min: 0,
            max,
            default,
        },
    }
}

const PARAMS: &[ParamSpec] = &[
    ParamSpec {
        name: RETRY_POLICY,
        kind: ParamKind::Choice {
            options: &["blind", "unknown-aware"],
            default: "unknown-aware",
        },
    },
    ParamSpec {
        name: AMOUNT,
        kind: ParamKind::Money {
            currencies: &["EUR", "PHP", "JPY", "KWD"],
            min: 1,
            max: 1_000_000_000_000,
            default: 12_000,
        },
    },
    ms(APP_LATENCY, 1, 60_000, 20),
    ms(SERVICE_LATENCY, 1, 60_000, 5),
    ms(CORE_LATENCY, 1, 60_000, 30),
    ms(JITTER, 0, 1_000, 0),
    ms(CORE_TIMEOUT, 1, 600_000, 200),
    ms(BACKOFF, 0, 60_000, 50),
    attempts(RETRIES, 5, 2),
    ms(APP_TIMEOUT, 1, 600_000, 2_000),
    attempts(APP_RETRIES, 3, 0),
    ms(BUDGET, 1, 600_000, 500),
];

const FAULTS: &[FaultKind] = &[
    FaultKind::Drop,
    FaultKind::Delay,
    FaultKind::DependencySlow,
    FaultKind::DependencyDown,
];

/// The payment request path model.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct PaymentPath;

/// What the payments service does when core banking does not answer in time.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RetryPolicy {
    /// A timeout is a failure: send a new `debit` with a new reference.
    Blind,
    /// A timeout is an unknown outcome: inquire, and retry only with the same reference.
    UnknownAware,
}

/// How the payments service answers the app.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Answer {
    /// Core banking debited the customer.
    Paid,
    /// The payments service gave up (`blind` only; `unknown-aware` never answers it).
    Failed,
    /// The outcome is still unknown and no retries are left (`unknown-aware`).
    Pending,
    /// A request with this idempotency key is still running (sent only by models that
    /// compose this one, such as the idempotency model).
    InProgress,
    /// The request repeats one already taken; nothing was charged for it (sent only by
    /// composing models).
    Duplicate,
    /// The idempotency key was used before with another request; nothing was charged (sent
    /// only by composing models).
    Mismatch,
}

impl Answer {
    pub(crate) const fn op(self) -> &'static str {
        match self {
            Self::Paid => "paid",
            Self::Failed => "failed",
            Self::Pending => "pending",
            Self::InProgress => "in-progress",
            Self::Duplicate => "duplicate",
            Self::Mismatch => "mismatch",
        }
    }

    /// The HTTP status of the answer. `409` and `422` are those of the IETF draft for the
    /// `Idempotency-Key` header: a request that still runs, and a key used for another request.
    const fn http_status(self) -> &'static str {
        match self {
            Self::Paid => "201",
            Self::Pending => "202",
            Self::Failed => "504",
            Self::InProgress | Self::Duplicate => "409",
            Self::Mismatch => "422",
        }
    }
}

/// What travels on messages and timers.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Msg {
    /// The app asks to pay (app to gateway, gateway to payments).
    Pay {
        /// The transfer's business reference.
        transfer: Text,
        /// The amount.
        amount: Money,
        /// The idempotency key, if the app sends one (never in this model).
        key: Option<Text>,
        /// On the gateway's `pay`: the app's `pay` that it passes on.
        origin: Option<MsgId>,
    },
    /// The payments service's answer (payments to gateway, gateway to app).
    Reply {
        /// The transfer it answers.
        transfer: Text,
        /// What it says.
        answer: Answer,
        /// The idempotency key of the request it answers, if any.
        key: Option<Text>,
        /// The payment, if the service has one for the request.
        payment: Option<Text>,
        /// On the payments service's answer: the app's `pay` that the gateway answers with it.
        origin: Option<MsgId>,
    },
    /// Debit the customer (payments to core banking).
    Debit {
        /// The customer's transfer, for the charge.
        transfer: Text,
        /// The core reference: core banking charges each one at most once.
        core_ref: Text,
        /// The amount.
        amount: Money,
    },
    /// Ask whether a core reference was debited (payments to core banking).
    Inquire {
        /// The core reference.
        core_ref: Text,
    },
    /// Core banking has debited the reference (the answer to `debit`, op `ok`, and to `inquire`).
    Debited {
        /// The core reference.
        core_ref: Text,
    },
    /// Core banking has no debit with the reference.
    NotFound {
        /// The core reference.
        core_ref: Text,
    },
    /// The app's answer timer for one attempt.
    AppTimeout {
        /// The attempt it guards, from 1.
        attempt: u16,
    },
    /// The app's latency budget.
    Budget,
    /// The app starts payment `payment`, from 1 (used only by composing models).
    AppPay {
        /// Which payment.
        payment: u16,
    },
    /// The payments service's timer for one call to core banking.
    CoreTimeout {
        /// The payment.
        payment: Text,
        /// The call it guards, from 1.
        call: u16,
    },
    /// The payments service's backoff before the next call to core banking.
    Backoff {
        /// The payment.
        payment: Text,
        /// The call it follows.
        call: u16,
    },
}

/// The two requests that an answer of the payments service goes back along. Both are `None` for
/// a request that no message brought (a composing model's `concurrent-pair`).
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub(crate) struct Route {
    /// The `pay` that reached the service.
    pub(crate) request: Option<MsgId>,
    /// The app's `pay` that the gateway made it from.
    pub(crate) origin: Option<MsgId>,
}

/// A `pay` to send.
pub(crate) struct Pay {
    pub(crate) transfer: Text,
    pub(crate) amount: Money,
    pub(crate) key: Option<Text>,
    pub(crate) attempt: Option<u16>,
    /// The app's `pay`, when the gateway passes it on.
    pub(crate) made_from: Option<MsgId>,
    pub(crate) annotations: Annotations,
}

/// An answer to send to the gateway or the app. A composing model that stores an answer before
/// it sends it holds this ([`State::hold_answers`]).
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Reply {
    /// The payment it answers, if the service has one for the request.
    pub(crate) payment: Option<Text>,
    /// The customer's transfer.
    pub(crate) transfer: Text,
    /// The answer.
    pub(crate) answer: Answer,
    /// The idempotency key of the request, if any.
    pub(crate) key: Option<Text>,
    /// The message that brought the answer to the sender, if one did.
    pub(crate) made_from: Option<MsgId>,
    /// Where the answer goes.
    pub(crate) route: Route,
    /// The narration of the send.
    pub(crate) annotations: Annotations,
}

/// Where one payment stands at the payments service.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Phase {
    /// A `debit` is out.
    Debiting,
    /// An `inquire` is out.
    Inquiring,
    /// Waiting out the backoff before the next call.
    BackingOff,
    /// Core banking debited it; `paid` was sent.
    Captured,
    /// The service gave up; `failed` was sent.
    Failed,
    /// Retries are spent and the outcome is unknown; `pending` was sent.
    Unknown,
}

/// One payment at the payments service.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PaymentRun {
    id: Text,
    transfer: Text,
    amount: Money,
    phase: Phase,
    /// Calls made to core banking, the first `debit` included.
    calls: u16,
    /// `debit` messages sent: the `attempt` of the latest one.
    debits: u16,
    /// `inquire` messages sent: the `attempt` of the latest one.
    inquiries: u16,
    /// The reference of the latest call.
    core_ref: Text,
    /// Every core reference used for this payment.
    refs: Vec<Text>,
    timer: Option<TimerId>,
    waiting_on: Option<MsgId>,
    /// The request it answers.
    route: Route,
}

impl PaymentRun {
    /// The payment id (`p-1`).
    #[must_use]
    pub fn id(&self) -> &str {
        self.id.as_str()
    }

    /// The customer's transfer it pays.
    #[must_use]
    pub fn transfer(&self) -> &str {
        self.transfer.as_str()
    }

    /// Where it stands.
    #[must_use]
    pub const fn phase(&self) -> Phase {
        self.phase
    }

    /// Calls made to core banking, the first `debit` included.
    #[must_use]
    pub const fn calls(&self) -> u16 {
        self.calls
    }

    /// Every core reference used, in order.
    #[must_use]
    pub fn refs(&self) -> &[Text] {
        &self.refs
    }
}

/// Everything the five actors know.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    policy: RetryPolicy,
    amount: Money,
    app_latency: Duration,
    service_latency: Duration,
    core_latency: Duration,
    jitter: u64,
    core_timeout: Duration,
    backoff: Duration,
    retries: u16,
    app_timeout: Duration,
    app_retries: u16,
    // App.
    app: Status,
    app_attempt: u16,
    app_request: Option<MsgId>,
    app_timer: Option<TimerId>,
    budget_timer: Option<TimerId>,
    answered: bool,
    late: bool,
    /// When the app sent its first `pay`, in ms.
    started: u64,
    /// The app's wait for its first answer, in ms: 0 until the answer or the end of the
    /// budget, then the time it took (`reply-in-budget`'s `measured`).
    waited: u64,
    // Payments service and its ledger store.
    /// The service's state word, once a call to core banking timed out (`idle` before).
    service: &'static str,
    pub(crate) payments: Vec<PaymentRun>,
    rows: Table,
    /// `true` when a composing model sends the payments service's answers itself: they are
    /// queued in `held` instead of sent (false in this model).
    pub(crate) hold_answers: bool,
    pub(crate) held: Vec<Reply>,
    // Core banking.
    journal: Journal,
    debited: Vec<Text>,
    // Facts for the invariants.
    pub(crate) requested: Vec<Payment>,
    charged: Vec<Payment>,
}

impl State {
    /// The retry policy this run used.
    #[must_use]
    pub const fn policy(&self) -> RetryPolicy {
        self.policy
    }

    /// The app's state word.
    #[must_use]
    pub fn app_state(&self) -> &str {
        self.app.get()
    }

    /// How many `pay` attempts the app made.
    #[must_use]
    pub const fn app_attempts(&self) -> u16 {
        self.app_attempt
    }

    /// `true` once the app's latency budget ran out with no answer.
    #[must_use]
    pub const fn over_budget(&self) -> bool {
        self.late
    }

    /// The app's wait for its first answer, in ms: 0 until it came or the budget ran out.
    #[must_use]
    pub const fn waited(&self) -> u64 {
        self.waited
    }

    /// The payments service's state word: `idle` until a call to core banking times out.
    #[must_use]
    pub const fn service_state(&self) -> &str {
        self.service
    }

    /// The payments the payments service handled, in order.
    #[must_use]
    pub fn payments(&self) -> &[PaymentRun] {
        &self.payments
    }

    /// The ledger store's `payments` table.
    #[must_use]
    pub const fn rows(&self) -> &Table {
        &self.rows
    }

    /// Core banking's journal.
    #[must_use]
    pub const fn journal(&self) -> &Journal {
        &self.journal
    }
}

impl State {
    /// The amount the customer asked to pay for `transfer`; the run's amount if there is no
    /// such request.
    pub(crate) fn amount_of(&self, transfer: &Text) -> Money {
        self.requested
            .iter()
            .find(|p| p.transfer == *transfer)
            .map_or(self.amount, |p| p.amount)
    }
}

impl Payments for State {
    fn requested(&self) -> &[Payment] {
        &self.requested
    }

    fn charged(&self) -> &[Payment] {
        &self.charged
    }
}

/// "Reply within the latency budget": the app has an answer within `budget` of its first
/// `pay`. An at-most bound in milliseconds (trace contract 1.2): `measured` is the app's wait
/// ([`State::waited`]), `expected` the budget, and the discrepancy the overrun.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct ReplyInBudget {
    id: Slug,
    unit: Slug,
    budget: u64,
}

impl ReplyInBudget {
    /// The invariant's id.
    pub const ID: &'static str = "reply-in-budget";

    /// The invariant for a budget of `budget`.
    ///
    /// # Errors
    /// None in practice; the id and the unit are valid slugs.
    pub fn new(budget: Duration) -> Result<Self, Error> {
        Ok(Self {
            id: Slug::new(Self::ID)?,
            unit: Slug::new("milliseconds")?,
            budget: budget.as_millis(),
        })
    }
}

impl Invariant<State> for ReplyInBudget {
    fn id(&self) -> &Slug {
        &self.id
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        Outcome::at_most(
            i128::from(state.waited),
            i128::from(self.budget),
            self.unit.clone(),
        )
    }
}

fn id(s: &str) -> Result<ActorId, Error> {
    ActorId::new(s)
}

fn slug(s: &str) -> Result<Slug, Error> {
    Slug::new(s)
}

fn text(s: &str) -> Result<Text, Error> {
    Text::new(s)
}

/// The message as it is on the wire: `fields` in `format`.
fn wire(format: Format, fields: Vec<(Part, &'static str, Value)>) -> Result<Content, Error> {
    let mut content = Content::new(format);
    for (part, name, value) in fields {
        content = content.with(part, name, value)?;
    }
    Ok(content)
}

/// Sends `pay` on `edge`, from the app or, with `made_from`, from the gateway.
///
/// The gateway checks the token of the app, so its own request has no `Authorization`. It has
/// `X-Customer-Id` in its place: the customer that the token names.
pub(crate) fn send_pay(
    ctx: &mut Ctx<Msg>,
    edge: &str,
    latency: Duration,
    pay: Pay,
) -> Result<MsgId, Error> {
    let caller = if pay.made_from.is_some() {
        ("X-Customer-Id", CUSTOMER)
    } else {
        ("Authorization", "Bearer (token)")
    };
    let mut fields = vec![
        (Part::Line, "method", status("POST")?),
        (Part::Line, "path", status("/payments")?),
        (Part::Headers, caller.0, status(caller.1)?),
        (Part::Body, "amount", Value::Money(pay.amount.to_wire())),
        (Part::Body, "creditor.account", status(MERCHANT)?),
        (Part::Body, "reference", Value::Text(pay.transfer.clone())),
    ];
    if let Some(key) = &pay.key {
        fields.push((Part::Headers, KEY_HEADER, Value::Text(key.clone())));
    }
    let mut message = Message::new(
        EdgeId::new(edge)?,
        slug("pay")?,
        Msg::Pay {
            transfer: pay.transfer.clone(),
            amount: pay.amount,
            key: pay.key.clone(),
            origin: pay.made_from.clone(),
        },
    )
    .latency(latency)
    .reference(pay.transfer)
    .amount(pay.amount)
    .content(wire(Format::HttpRequest, fields)?)
    .on_send(pay.annotations);
    if let Some(key) = pay.key {
        message = message.key(key);
    }
    if let Some(attempt) = pay.attempt {
        message = message.attempt(attempt);
    }
    if let Some(source) = pay.made_from {
        message = message.made_from(source);
    }
    ctx.send(message)
}

/// Sends an answer for `amount` on `edge`, from the payments service or the gateway.
pub(crate) fn send_reply(
    ctx: &mut Ctx<Msg>,
    edge: &str,
    latency: Duration,
    amount: Money,
    reply: Reply,
) -> Result<(), Error> {
    let word = reply.answer.op();
    let mut fields = vec![
        (Part::Line, "status", status(reply.answer.http_status())?),
        (Part::Body, "amount", Value::Money(amount.to_wire())),
        (Part::Body, "reference", Value::Text(reply.transfer.clone())),
        (Part::Body, "state", status(word)?),
    ];
    if let Some(key) = &reply.key {
        fields.push((Part::Headers, KEY_HEADER, Value::Text(key.clone())));
    }
    if let Some(payment) = &reply.payment {
        fields.push((Part::Body, "payment", Value::Text(payment.clone())));
    }
    let mut message = Message::new(
        EdgeId::new(edge)?,
        slug(word)?,
        Msg::Reply {
            transfer: reply.transfer.clone(),
            answer: reply.answer,
            key: reply.key.clone(),
            payment: reply.payment,
            origin: reply.route.origin,
        },
    )
    .latency(latency)
    .reference(reply.transfer)
    .amount(amount)
    .content(wire(Format::HttpResponse, fields)?)
    .on_send(reply.annotations);
    if let Some(key) = reply.key {
        message = message.key(key);
    }
    if let Some(request) = reply.route.request {
        message = message.reply_to(request);
    }
    if let Some(source) = reply.made_from {
        message = message.made_from(source);
    }
    ctx.send(message)?;
    Ok(())
}

fn status(word: &str) -> Result<Value, Error> {
    Ok(Value::Text(text(word)?))
}

/// `base` doubled `times` times, saturating at the largest duration a run allows.
fn doubled(base: Duration, times: u16) -> Result<Duration, Error> {
    let mut ms = base.as_millis();
    for _ in 0..times {
        ms = ms.saturating_mul(2).min(600_000);
    }
    Duration::from_millis(ms)
}

impl PaymentPath {
    /// The latency of one message on a hop: the base, plus 0 to `jitter` from the seed.
    pub(crate) fn latency(
        state: &State,
        ctx: &mut Ctx<Msg>,
        base: Duration,
    ) -> Result<Duration, Error> {
        if state.jitter == 0 {
            return Ok(base);
        }
        let bound = state.jitter.checked_add(1).ok_or(Error::CounterOverflow)?;
        let extra = ctx.rng().below(bound)?;
        base.checked_add(Duration::from_millis(extra)?)
    }

    fn payment_mut<'a>(state: &'a mut State, payment: &str) -> Option<&'a mut PaymentRun> {
        state.payments.iter_mut().find(|p| p.id.as_str() == payment)
    }

    // ---- App ------------------------------------------------------------------------------

    /// The app sends attempt `attempt` of `pay` and arms its answer timer.
    fn app_pay(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        annotations: Annotations,
    ) -> Result<(), Error> {
        let attempt = state
            .app_attempt
            .checked_add(1)
            .ok_or(Error::CounterOverflow)?;
        let transfer = text(TRANSFER)?;
        let latency = Self::latency(state, ctx, state.app_latency)?;
        let pay = Pay {
            transfer,
            amount: state.amount,
            key: None,
            attempt: Some(attempt),
            made_from: None,
            annotations,
        };
        let msg = send_pay(ctx, APP_TO_GATEWAY, latency, pay)?;
        state.app_attempt = attempt;
        state.app_request = Some(msg);
        state.app_timer =
            Some(ctx.set_timer(id(APP)?, state.app_timeout, Msg::AppTimeout { attempt })?);
        Ok(())
    }

    /// The app receives an answer.
    fn app_answer(state: &mut State, ctx: &mut Ctx<Msg>, answer: Answer) -> Result<(), Error> {
        if state.app.is("done") || state.app.is("failed") {
            return Ok(());
        }
        if !state.answered {
            state.answered = true;
            state.waited = ctx.now().as_millis().saturating_sub(state.started);
            if let Some(timer) = state.budget_timer.take() {
                ctx.cancel_timer(timer)?;
            }
        }
        if let Some(timer) = state.app_timer.take() {
            ctx.cancel_timer(timer)?;
        }
        // The app gave up and told the customer the payment timed out: a late answer changes
        // nothing it shows (#187).
        if state.app.is("timed-out") {
            return Ok(());
        }
        let word = match answer {
            Answer::Paid => "done",
            Answer::Failed => "failed",
            Answer::Pending => "pending",
            // Only composing models send these, and they bring their own app.
            Answer::InProgress | Answer::Duplicate | Answer::Mismatch => return Ok(()),
        };
        if state.app.is(word) {
            return Ok(());
        }
        let marker = ctx.marker(word)?;
        state.app.set(ctx, word, marker).map(|_| ())
    }

    /// The app's answer timer fired: resend, or stop waiting.
    fn app_timeout(state: &mut State, ctx: &mut Ctx<Msg>, attempt: u16) -> Result<(), Error> {
        if !state.app.is("waiting") || attempt != state.app_attempt {
            return Ok(());
        }
        state.app_timer = None;
        let Some(msg) = state.app_request.clone() else {
            return Ok(());
        };
        let marker = ctx.marker("app-timeout")?;
        ctx.timeout(&id(APP)?, &msg, state.app_timeout, marker)?;
        if attempt <= state.app_retries {
            let retry = ctx.marker("app-retry")?;
            Self::app_pay(state, ctx, retry)
        } else {
            let gave_up = ctx.marker("app-gave-up")?;
            state.app.set(ctx, "timed-out", gave_up).map(|_| ())
        }
    }

    /// The latency budget ran out.
    fn budget(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        state.budget_timer = None;
        if state.answered {
            return Ok(());
        }
        state.late = true;
        state.waited = ctx.now().as_millis().saturating_sub(state.started);
        ctx.record_marker(Some(id(APP)?), "over-budget")?;
        Ok(())
    }

    // ---- Gateway --------------------------------------------------------------------------

    /// The gateway passes `pay` to the payments service, with its idempotency key if any.
    fn gateway_pay(
        state: &State,
        ctx: &mut Ctx<Msg>,
        transfer: Text,
        amount: Money,
        key: Option<Text>,
        received: MsgId,
    ) -> Result<(), Error> {
        let latency = Self::latency(state, ctx, state.service_latency)?;
        let pay = Pay {
            transfer,
            amount,
            key,
            attempt: None,
            made_from: Some(received),
            annotations: ctx.marker("forwarded")?,
        };
        send_pay(ctx, GATEWAY_TO_PAYMENTS, latency, pay).map(|_| ())
    }

    /// The gateway passes an answer back to the app.
    fn gateway_reply(state: &State, ctx: &mut Ctx<Msg>, reply: Reply) -> Result<(), Error> {
        let latency = Self::latency(state, ctx, state.app_latency)?;
        let amount = state.amount_of(&reply.transfer);
        send_reply(ctx, GATEWAY_TO_APP, latency, amount, reply)
    }

    // ---- Payments service -----------------------------------------------------------------

    /// A new payment: record it, then send the first `debit`.
    pub(crate) fn payments_pay(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        transfer: Text,
        amount: Money,
        route: Route,
    ) -> Result<(), Error> {
        let n = state
            .payments
            .len()
            .checked_add(1)
            .ok_or(Error::CounterOverflow)?;
        let payment = text(&format!("p-{n}"))?;
        let mut row = Fields::new();
        row.insert(slug("status")?, status("pending")?)?;
        row.insert(slug("amount")?, Value::Money(amount.to_wire()))?;
        row.insert(slug("ref")?, Value::Text(payment.clone()))?;
        let recorded = ctx.marker("recorded")?;
        state.rows.insert(ctx, payment.as_str(), row, recorded)?;
        state.payments.push(PaymentRun {
            id: payment.clone(),
            transfer,
            amount,
            phase: Phase::Debiting,
            calls: 0,
            debits: 0,
            inquiries: 0,
            core_ref: payment.clone(),
            refs: vec![payment.clone()],
            timer: None,
            waiting_on: None,
            route,
        });
        let sent = ctx.marker("debit-sent")?;
        Self::call_core(state, ctx, payment.as_str(), Phase::Debiting, sent)
    }

    /// One call to core banking for `payment` (a `debit` or an `inquire` with its current
    /// reference), guarded by the core timeout.
    fn call_core(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        payment: &str,
        phase: Phase,
        annotations: Annotations,
    ) -> Result<(), Error> {
        if !state.payments.iter().any(|p| p.id.as_str() == payment) {
            return Ok(());
        }
        let latency = Self::latency(state, ctx, state.core_latency)?;
        let timeout = state.core_timeout;
        let edge = EdgeId::new(PAYMENTS_TO_CORE)?;
        let Some(run) = Self::payment_mut(state, payment) else {
            return Ok(());
        };
        let call = run.calls.checked_add(1).ok_or(Error::CounterOverflow)?;
        // Each op counts its own attempts: an inquiry is not a second try of the debit (#187).
        let attempt = if phase == Phase::Inquiring {
            run.inquiries = run.inquiries.checked_add(1).ok_or(Error::CounterOverflow)?;
            run.inquiries
        } else {
            run.debits = run.debits.checked_add(1).ok_or(Error::CounterOverflow)?;
            run.debits
        };
        let core_ref = run.core_ref.clone();
        let mut message = if phase == Phase::Inquiring {
            let path = format!("/debits/{}", core_ref.as_str());
            let fields = vec![
                (Part::Line, "method", status("GET")?),
                (Part::Line, "path", status(&path)?),
            ];
            Message::new(
                edge,
                slug("inquire")?,
                Msg::Inquire {
                    core_ref: core_ref.clone(),
                },
            )
            .content(wire(Format::HttpRequest, fields)?)
        } else {
            let fields = vec![
                (Part::Line, "method", status("POST")?),
                (Part::Line, "path", status("/debits")?),
                (Part::Body, "amount", Value::Money(run.amount.to_wire())),
                (Part::Body, "creditor.account", status(MERCHANT)?),
                (Part::Body, "debtor.account", status(CUSTOMER_ACCOUNT)?),
                (Part::Body, "reference", Value::Text(core_ref.clone())),
            ];
            Message::new(
                edge,
                slug("debit")?,
                Msg::Debit {
                    transfer: run.transfer.clone(),
                    core_ref: core_ref.clone(),
                    amount: run.amount,
                },
            )
            .amount(run.amount)
            .content(wire(Format::HttpRequest, fields)?)
        };
        // Each debit comes from the request, a retry too. An inquiry is the service's own (ADR-016).
        if phase != Phase::Inquiring
            && let Some(request) = &run.route.request
        {
            message = message.made_from(request.clone());
        }
        let msg = ctx.send(
            message
                .latency(latency)
                .reference(core_ref)
                .attempt(attempt)
                .on_send(annotations),
        )?;
        let timer = ctx.set_timer(
            id(PAYMENTS)?,
            timeout,
            Msg::CoreTimeout {
                payment: run.id.clone(),
                call,
            },
        )?;
        run.calls = call;
        run.phase = phase;
        run.timer = Some(timer);
        run.waiting_on = Some(msg);
        Ok(())
    }

    /// Sets the payment's row status.
    fn set_row(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        payment: &str,
        word: &str,
        annotations: Annotations,
    ) -> Result<(), Error> {
        state
            .rows
            .update(ctx, payment, &[("status", status(word)?)], annotations)?;
        Ok(())
    }

    /// Moves the payments service to `to`, with the reference `reference`, recording a
    /// `state` event. Nothing is recorded while the service is already in `to`, or when a
    /// composing model owns the service's chip ([`State::hold_answers`]).
    fn service_state(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        to: &'static str,
        reference: Text,
    ) -> Result<(), Error> {
        if state.hold_answers || state.service == to {
            return Ok(());
        }
        let payload = StatePayload {
            from: slug(state.service)?,
            to: slug(to)?,
            caused_by_fault: false,
            reference: Some(reference),
            key: None,
        };
        ctx.record(
            Some(id(PAYMENTS)?),
            Annotations::NONE,
            Payload::State(payload),
        )?;
        state.service = to;
        Ok(())
    }

    /// The payments service answers the gateway, and the payment ends in `phase`.
    fn payments_answer(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        payment: &str,
        answer: Answer,
        made_from: Option<MsgId>,
        annotations: Annotations,
    ) -> Result<(), Error> {
        if !state.payments.iter().any(|p| p.id.as_str() == payment) {
            return Ok(());
        }
        let latency = Self::latency(state, ctx, state.service_latency)?;
        let hold = state.hold_answers;
        let Some(run) = Self::payment_mut(state, payment) else {
            return Ok(());
        };
        if let Some(timer) = run.timer.take() {
            ctx.cancel_timer(timer)?;
        }
        run.waiting_on = None;
        run.phase = match answer {
            Answer::Paid => Phase::Captured,
            Answer::Pending | Answer::InProgress => Phase::Unknown,
            Answer::Failed | Answer::Duplicate | Answer::Mismatch => Phase::Failed,
        };
        let reply = Reply {
            payment: Some(run.id.clone()),
            transfer: run.transfer.clone(),
            answer,
            key: None,
            made_from,
            route: run.route.clone(),
            annotations,
        };
        let amount = run.amount;
        let core_ref = run.core_ref.clone();
        // After a timeout, the answer ends the service's wait: its chip shows the outcome and
        // the reference of its last call, not the timeout (#187).
        if state.service != "idle" {
            let word = match answer {
                Answer::Paid => Some("captured"),
                Answer::Failed => Some("failed"),
                Answer::Pending => Some("unknown"),
                Answer::InProgress | Answer::Duplicate | Answer::Mismatch => None,
            };
            if let Some(word) = word {
                Self::service_state(state, ctx, word, core_ref)?;
            }
        }
        if hold {
            // A composing model stores the answer first, then sends it itself.
            state.held.push(reply);
            return Ok(());
        }
        send_reply(ctx, PAYMENTS_TO_GATEWAY, latency, amount, reply)
    }

    /// The payments service's timer for a call to core banking fired.
    fn payments_timeout(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        payment: &str,
        call: u16,
    ) -> Result<(), Error> {
        let policy = state.policy;
        let retries = state.retries;
        let timeout = state.core_timeout;
        let backoff = state.backoff;
        let Some(run) = Self::payment_mut(state, payment) else {
            return Ok(());
        };
        if run.calls != call || !matches!(run.phase, Phase::Debiting | Phase::Inquiring) {
            return Ok(());
        }
        run.timer = None;
        let msg = run.waiting_on.take();
        // Calls after the first are retries; none left once `calls` exceeds `retries`.
        let spent = run.calls > retries;
        if spent {
            // Phase is set by `payments_answer` below.
        } else {
            run.phase = Phase::BackingOff;
            let wait = doubled(backoff, call.saturating_sub(1))?;
            run.timer = Some(ctx.set_timer(
                id(PAYMENTS)?,
                wait,
                Msg::Backoff {
                    payment: run.id.clone(),
                    call,
                },
            )?);
        }
        if let Some(msg) = msg {
            let marker = ctx.marker("timeout")?;
            ctx.timeout(&id(PAYMENTS)?, &msg, timeout, marker)?;
            // The `timeout` event is the service's move to timed out; the player draws its
            // chip. The next `state` event starts from it.
            if !state.hold_answers {
                state.service = "timed-out";
            }
        }
        match (policy, spent) {
            (RetryPolicy::Blind, false) => {
                Self::set_row(state, ctx, payment, "retrying", Annotations::NONE)
            }
            (RetryPolicy::Blind, true) => {
                let gave_up = ctx.marker("gave-up")?;
                Self::set_row(state, ctx, payment, "failed", gave_up)?;
                Self::payments_answer(state, ctx, payment, Answer::Failed, None, Annotations::NONE)
            }
            (RetryPolicy::UnknownAware, _) => {
                let unknown = ctx.marker("held-unknown")?;
                Self::set_row(state, ctx, payment, "unknown", unknown)?;
                if spent {
                    let unresolved = ctx.marker("unresolved")?;
                    Self::payments_answer(state, ctx, payment, Answer::Pending, None, unresolved)
                } else {
                    Ok(())
                }
            }
        }
    }

    /// The backoff ran out: the next call to core banking.
    fn payments_backoff(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        payment: &str,
        call: u16,
    ) -> Result<(), Error> {
        let policy = state.policy;
        let Some(run) = Self::payment_mut(state, payment) else {
            return Ok(());
        };
        if run.calls != call || run.phase != Phase::BackingOff {
            return Ok(());
        }
        run.timer = None;
        match policy {
            RetryPolicy::Blind => {
                // A timeout was a failure, so this is a new instruction with a new reference.
                let n = run.calls.checked_add(1).ok_or(Error::CounterOverflow)?;
                let core_ref = text(&format!("{}-r{n}", run.id.as_str()))?;
                run.core_ref = core_ref.clone();
                run.refs.push(core_ref.clone());
                // The retry starts with the new reference: its row update carries the marker,
                // so a step bound to `retry` opens on it (#187). The service's chip shows it.
                let retry = ctx.marker("retry")?;
                state.rows.update(
                    ctx,
                    payment,
                    &[("ref", Value::Text(core_ref.clone()))],
                    retry,
                )?;
                Self::service_state(state, ctx, "retrying", core_ref)?;
                Self::call_core(state, ctx, payment, Phase::Debiting, Annotations::NONE)
            }
            RetryPolicy::UnknownAware => {
                let inquiry = ctx.marker("inquiry")?;
                Self::call_core(state, ctx, payment, Phase::Inquiring, inquiry)
            }
        }
    }

    /// Core banking says it debited `core_ref`.
    fn payments_debited(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        core_ref: &Text,
        received: MsgId,
    ) -> Result<(), Error> {
        let policy = state.policy;
        let Some(run) = state.payments.iter().find(|p| p.refs.contains(core_ref)) else {
            return Ok(());
        };
        let open = match run.phase {
            Phase::Debiting | Phase::Inquiring | Phase::BackingOff => true,
            // Only `unknown-aware` keeps an unknown payment open to a late answer.
            Phase::Unknown => policy == RetryPolicy::UnknownAware,
            Phase::Captured | Phase::Failed => false,
        };
        if !open {
            return Ok(());
        }
        let payment = run.id.clone();
        let captured = ctx.marker("captured")?;
        Self::set_row(state, ctx, payment.as_str(), "captured", captured)?;
        Self::payments_answer(
            state,
            ctx,
            payment.as_str(),
            Answer::Paid,
            Some(received),
            Annotations::NONE,
        )
    }

    /// Core banking says it has no debit with `core_ref`: safe to send it again.
    fn payments_not_found(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        core_ref: &Text,
        received: MsgId,
    ) -> Result<(), Error> {
        let retries = state.retries;
        let Some(run) = state
            .payments
            .iter_mut()
            .find(|p| p.phase == Phase::Inquiring && p.core_ref == *core_ref)
        else {
            return Ok(());
        };
        if let Some(timer) = run.timer.take() {
            ctx.cancel_timer(timer)?;
        }
        run.waiting_on = None;
        let payment = run.id.clone();
        if run.calls > retries {
            // `not-found` settles nothing while an earlier `debit` may still be travelling: it
            // can land after this answer. With no retries left the payment stays `unknown`,
            // answers `pending`, and stays open to a late `debited`.
            let unknown = ctx.marker("held-unknown")?;
            Self::set_row(state, ctx, payment.as_str(), "unknown", unknown)?;
            let unresolved = ctx.marker("unresolved")?;
            return Self::payments_answer(
                state,
                ctx,
                payment.as_str(),
                Answer::Pending,
                Some(received),
                unresolved,
            );
        }
        let retry = ctx.marker("retry")?;
        Self::call_core(state, ctx, payment.as_str(), Phase::Debiting, retry)
    }

    // ---- Core banking ---------------------------------------------------------------------

    /// Core banking answers `request` on `core-to-payments`.
    fn core_answer(
        state: &State,
        ctx: &mut Ctx<Msg>,
        op: &str,
        data: Msg,
        core_ref: Text,
        request: MsgId,
        annotations: Annotations,
    ) -> Result<(), Error> {
        let latency = Self::latency(state, ctx, state.core_latency)?;
        let (code, word) = match data {
            Msg::NotFound { .. } => ("404", "not-found"),
            _ => ("200", "debited"),
        };
        let fields = vec![
            (Part::Line, "status", status(code)?),
            (Part::Body, "reference", Value::Text(core_ref.clone())),
            (Part::Body, "state", status(word)?),
        ];
        ctx.send(
            Message::new(EdgeId::new(CORE_TO_PAYMENTS)?, slug(op)?, data)
                .latency(latency)
                .reference(core_ref)
                .reply_to(request)
                .content(wire(Format::HttpResponse, fields)?)
                .on_send(annotations),
        )?;
        Ok(())
    }

    /// Core banking receives `debit`: it charges each reference at most once.
    fn core_debit(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        transfer: Text,
        core_ref: Text,
        amount: Money,
        request: MsgId,
    ) -> Result<(), Error> {
        let data = Msg::Debited {
            core_ref: core_ref.clone(),
        };
        if state.debited.contains(&core_ref) {
            let already = ctx.marker("already-debited")?;
            return Self::core_answer(state, ctx, "ok", data, core_ref, request, already);
        }
        let legs = [
            Leg::debit(CUSTOMER_ACCOUNT, amount)?,
            Leg::credit(MERCHANT, amount)?,
        ];
        let first = if state.journal.entries() == 0 {
            ctx.marker("charged")?
        } else {
            ctx.marker("charged-again")?
        };
        state.journal.post(ctx, core_ref.as_str(), &legs, first)?;
        state.debited.push(core_ref.clone());
        state.charged.push(Payment { transfer, amount });
        Self::core_answer(state, ctx, "ok", data, core_ref, request, Annotations::NONE)
    }

    /// Core banking receives `inquire`.
    fn core_inquire(
        state: &State,
        ctx: &mut Ctx<Msg>,
        core_ref: Text,
        request: MsgId,
    ) -> Result<(), Error> {
        if state.debited.contains(&core_ref) {
            let found = ctx.marker("found")?;
            let data = Msg::Debited {
                core_ref: core_ref.clone(),
            };
            Self::core_answer(state, ctx, "found", data, core_ref, request, found)
        } else {
            let not_found = ctx.marker("not-found")?;
            let data = Msg::NotFound {
                core_ref: core_ref.clone(),
            };
            Self::core_answer(state, ctx, "not-found", data, core_ref, request, not_found)
        }
    }

    /// Hands a delivered message to the actor it reached.
    pub(crate) fn delivered(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        to: &str,
        msg: MsgId,
        data: Msg,
    ) -> Result<(), Error> {
        match (to, data) {
            (
                GATEWAY,
                Msg::Pay {
                    transfer,
                    amount,
                    key,
                    ..
                },
            ) => Self::gateway_pay(state, ctx, transfer, amount, key, msg),
            (
                GATEWAY,
                Msg::Reply {
                    transfer,
                    answer,
                    key,
                    payment,
                    origin,
                },
            ) => Self::gateway_reply(
                state,
                ctx,
                Reply {
                    payment,
                    transfer,
                    answer,
                    key,
                    made_from: Some(msg),
                    route: Route {
                        request: origin,
                        origin: None,
                    },
                    annotations: Annotations::NONE,
                },
            ),
            (
                PAYMENTS,
                Msg::Pay {
                    transfer,
                    amount,
                    origin,
                    ..
                },
            ) => {
                let route = Route {
                    request: Some(msg),
                    origin,
                };
                Self::payments_pay(state, ctx, transfer, amount, route)
            }
            (PAYMENTS, Msg::Debited { core_ref }) => {
                Self::payments_debited(state, ctx, &core_ref, msg)
            }
            (PAYMENTS, Msg::NotFound { core_ref }) => {
                Self::payments_not_found(state, ctx, &core_ref, msg)
            }
            (
                CORE,
                Msg::Debit {
                    transfer,
                    core_ref,
                    amount,
                },
            ) => Self::core_debit(state, ctx, transfer, core_ref, amount, msg),
            (CORE, Msg::Inquire { core_ref }) => Self::core_inquire(state, ctx, core_ref, msg),
            (APP, Msg::Reply { answer, .. }) => Self::app_answer(state, ctx, answer),
            _ => Ok(()),
        }
    }

    /// Hands a fired timer to the actor that set it.
    pub(crate) fn woke(state: &mut State, ctx: &mut Ctx<Msg>, data: Msg) -> Result<(), Error> {
        match data {
            Msg::AppTimeout { attempt } => Self::app_timeout(state, ctx, attempt),
            Msg::Budget => Self::budget(state, ctx),
            Msg::CoreTimeout { payment, call } => {
                Self::payments_timeout(state, ctx, payment.as_str(), call)
            }
            Msg::Backoff { payment, call } => {
                Self::payments_backoff(state, ctx, payment.as_str(), call)
            }
            _ => Ok(()),
        }
    }
}

fn currency(params: &Params) -> Result<Currency, Error> {
    Ok(params.money(AMOUNT)?.currency())
}

fn attempts_param(params: &Params, name: &str) -> Result<u16, Error> {
    u16::try_from(params.quantity(name)?).map_err(|_| Error::UndeclaredParam)
}

impl Model for PaymentPath {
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
            actor(GATEWAY, "service")?,
            actor(PAYMENTS, "service")?,
            actor(LEDGER, "store")?,
            actor(CORE, "external")?,
        ])
    }

    fn edges(&self, _: &Params) -> Result<Vec<Edge>, Error> {
        Ok(vec![
            edge(APP_TO_GATEWAY, APP, GATEWAY)?,
            edge(GATEWAY_TO_APP, GATEWAY, APP)?,
            edge(GATEWAY_TO_PAYMENTS, GATEWAY, PAYMENTS)?,
            edge(PAYMENTS_TO_GATEWAY, PAYMENTS, GATEWAY)?,
            edge(PAYMENTS_TO_CORE, PAYMENTS, CORE)?,
            edge(CORE_TO_PAYMENTS, CORE, PAYMENTS)?,
        ])
    }

    fn invariants(&self, params: &Params) -> Result<Vec<Box<dyn Invariant<State>>>, Error> {
        Ok(vec![
            Box::new(ChargedExactlyOnce::new(currency(params)?)?),
            Box::new(ReplyInBudget::new(params.duration(BUDGET)?)?),
        ])
    }

    fn init(&self, params: &Params, ctx: &mut Ctx<Msg>) -> Result<State, Error> {
        let mut state = Self::state(params)?;
        state.app.set(ctx, "waiting", Annotations::NONE)?;
        state.started = ctx.now().as_millis();
        // The budget is broken 1 ms after it ends: an answer at exactly `budget` keeps it.
        let past_budget = params
            .duration(BUDGET)?
            .checked_add(Duration::from_millis(1)?)?;
        state.budget_timer = Some(ctx.set_timer(id(APP)?, past_budget, Msg::Budget)?);
        let start = ctx.marker("start")?;
        Self::app_pay(&mut state, ctx, start)?;
        Ok(state)
    }

    fn handle(&self, state: &mut State, next: Next<Msg>, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        match next {
            Next::Delivered(d) => Self::delivered(state, ctx, d.to.as_str(), d.msg, d.data),
            Next::Woke(w) => Self::woke(state, ctx, w.data),
            // The model supports none of `inject-message`, `concurrent-pair` or the rail
            // faults, so nothing is forged and no step or rail event comes due.
            _ => Ok(()),
        }
    }
}

impl PaymentPath {
    /// The state before anything happens: every actor idle, no timer set. Reads every
    /// parameter of this model except `budget`, so a composing model declares them all.
    ///
    /// # Errors
    /// [`Error::UndeclaredParam`] for a parameter the caller does not declare.
    pub(crate) fn state(params: &Params) -> Result<State, Error> {
        let policy = match params.choice(RETRY_POLICY)? {
            "blind" => RetryPolicy::Blind,
            _ => RetryPolicy::UnknownAware,
        };
        let amount = params.money(AMOUNT)?;
        let jitter = u64::try_from(params.quantity(JITTER)?).map_err(|_| Error::UndeclaredParam)?;
        Ok(State {
            policy,
            amount,
            app_latency: params.duration(APP_LATENCY)?,
            service_latency: params.duration(SERVICE_LATENCY)?,
            core_latency: params.duration(CORE_LATENCY)?,
            jitter,
            core_timeout: params.duration(CORE_TIMEOUT)?,
            backoff: params.duration(BACKOFF)?,
            retries: attempts_param(params, RETRIES)?,
            app_timeout: params.duration(APP_TIMEOUT)?,
            app_retries: attempts_param(params, APP_RETRIES)?,
            app: Status::new(id(APP)?, "idle")?,
            app_attempt: 0,
            app_request: None,
            app_timer: None,
            budget_timer: None,
            answered: false,
            late: false,
            started: 0,
            waited: 0,
            payments: Vec::new(),
            service: "idle",
            rows: Table::new(id(LEDGER)?, PAYMENTS_TABLE)?,
            hold_answers: false,
            held: Vec::new(),
            journal: Journal::new(id(CORE)?),
            debited: Vec::new(),
            requested: vec![Payment {
                transfer: text(TRANSFER)?,
                amount,
            }],
            charged: Vec::new(),
        })
    }
}
