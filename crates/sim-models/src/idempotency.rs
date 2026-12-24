//! The idempotency store (P1-02, lesson B1): the payment path of P1-01 with a key table in
//! front of it, so that a retried payment charges exactly once. Its naive variants reproduce
//! the B1 catalogue failures (MF-01, MF-07, MF-08, MF-13), and two alternative designs
//! (`unique-reference`, `dedupe-window`) stand beside the fix for compare mode.
//!
//! # The design
//!
//! The model composes [`crate::payment_path`]: the gateway, the payments service, its
//! payments store (`ledger`) and core banking behave exactly as there, with the same
//! parameters. This model replaces the app and the front door of the payments service.
//!
//! The customer taps "Pay" once. The app sends `pay` (transfer `tr-1`, the amount), waits
//! `app-timeout` for an answer and resends the same request up to `app-retries` times. What
//! the payments service does with each `pay` before any money moves is the `design`
//! parameter:
//!
//! - **`naive`** (no key): every `pay` is a new payment. A resent `pay` after a lost reply is
//!   recorded and debited again: the customer pays twice (MF-01).
//! - **`keyed`** (the fix): when the payment screen opens, the app draws one random key
//!   (`k-` and four hex digits, from the run's seed) and sends it with the request and with
//!   every resend. The payments service looks the key up in its key table (actor `keys`,
//!   table `idempotency-keys`), scoped to the client (`c-1`) plus the key; a key is never
//!   global.
//!   - No row: it inserts the row first, under a unique rule on client and key, with status
//!     `in-progress`, an empty `reply`, a fingerprint of the request (`request-hash`) and the
//!     client (`scope`). Then it runs the payment path. When the payment path has its
//!     answer (`paid` or `failed`), the service stores it on the row (status `completed`,
//!     `reply`) and only then sends it. A `pending` answer (outcome unknown) is sent but not
//!     stored: the row stays `in-progress`, so a resend is told the payment still runs.
//!   - A `completed` row: it replays the stored reply, under the first request's reference
//!     and amount. Core banking is not called.
//!   - An `in-progress` row: it answers `in-progress`, a definite "still running". The app
//!     keeps waiting and resends after its timeout.
//!   - A row written for another request (another reference or amount, compared exactly;
//!     the short `request-hash` is for display only): it answers `mismatch` and moves no
//!     money.
//!   - A row whose `key-ttl` has run out (the request arrives at or after insert time plus
//!     `key-ttl`): the row is marked `expired`, and the request is treated as new (the row
//!     is reused for it).
//! - **`unique-reference`** (alternative): the app's own payment reference (`tr-1`) is unique
//!   in the payments store. A second `pay` with the same reference is refused with
//!   `duplicate`: no money moves, but the app gets an error, not `paid`, and must ask for
//!   the result.
//! - **`dedupe-window`** (alternative): no client key. The service refuses with `duplicate`
//!   a `pay` that matches one it accepted within `dedupe-window` (same customer, payee and
//!   amount). It stops a quick retry, blocks a genuine second purchase of the same amount,
//!   and misses a retry that comes after the window.
//!
//! Three more parameters make the naive variants of the keyed design (P1-58 combines them
//! with no model change):
//!
//! - `key-write = check-then-insert`: the service first looks the key up, then inserts it in
//!   a separate step, with no unique rule (a second insert overwrites the row). Alone, a
//!   request runs both steps back to back and behaves as `insert-first`. Under the
//!   `concurrent-pair` fault two requests with one key interleave: both find no key, both
//!   insert, both charge (MF-13). `insert-first` inserts in one atomic step, so the second
//!   request finds the first's row and gets `in-progress`.
//! - `fingerprint = unchecked`: the request is not compared. A client bug that reuses a key
//!   for a new amount gets the first payment's stored result back (`paid`, `tr-1`,
//!   120.00 EUR). The app matches the answer by key and accepts it for the new payment: it
//!   shows success and no money moves (MF-07).
//! - `key-ttl` shorter than the retry horizon: the key expires before a late resend, which
//!   is then charged again (MF-08). The default `key-ttl` equals the largest allowed
//!   `app-timeout`, so a resend at that bound charges again even with the defaults: MF-08 by
//!   design.
//!
//! The app can make a second payment, `second-payment`, at `second-at` from the start:
//! `repeat` is a genuine second purchase of the same amount (transfer `tr-2`, a new key);
//! `reuse-key` is the MF-07 client bug (transfer `tr-2` for `second-amount`, with the first
//! payment's key). The default is `none`.
//!
//! MF-02 (double tap) needs no model change either: `second-payment = repeat` gives the
//! second tap a new key, and a `duplicate` fault on `app-to-gateway` sends the same key
//! twice.
//!
//! # Actors and edges
//!
//! The five actors and six edges of the payment path, plus the key table: six actors and
//! six edges, within the 9 nodes and 12 edges of a lesson scene.
//!
//! | Actor | Kind | Role |
//! | --- | --- | --- |
//! | `app` | `client` | The customer app: draws the key, pays, waits, resends |
//! | `gateway` | `service` | The API gateway (as in the payment path), passing the key on |
//! | `payments` | `service` | The payments service: checks the key, then runs the payment path |
//! | `ledger` | `store` | The payments store, table `payments` (as in the payment path) |
//! | `core-banking` | `external` | Holds the customer's account (as in the payment path) |
//! | `keys` | `store` | The idempotency key table, `idempotency-keys`: at most two rows |
//!
//! The key table is written in place by the payments service, so it has no edges. It is not
//! the ledger: it holds keys and stored replies, never money postings.
//!
//! Every `pay` and every answer the gateway passes on carries the key in the trace's `key`
//! field, and the key row's table key is the same text, so the player tags the row and the
//! packets with the same key. The row holds `status`, `reply`, `request-hash` and `scope`,
//! and no money field.
//!
//! The app's resend is a new message, not a fault copy, so it never carries `duplicate_of`.
//! A player tells it by `attempt: 2` with the same `key` and `ref` as the first `pay`.
//!
//! Core banking's answer to `debit` is `ok`, as in the payment path, so that the two packet
//! labels differ (NEP-25).
//!
//! # Message content
//!
//! Each message carries its content and its links, as in the payment path. The rows here are the
//! additions of this model.
//!
//! - Under `keyed`, each `pay` has the header `Idempotency-Key`, and so has each answer: the app
//!   matches an answer by its key. A resend is made again with the same key, so its content is
//!   that of the first `pay`.
//! - `X-Customer-Id` is the client that scopes the key (`c-1`).
//! - `in-progress` and `duplicate` answer `409`, and `mismatch` answers `422`.
//! - A replayed answer has the content of the first one, with its `payment` (`p-1`). It has no
//!   `made_from`: no message brought it. Under `naive`, the resend gets a second payment, `p-2`.
//! - The requests of `concurrent-pair` come with no message, so their answers have no `reply_to`.
//!
//! # State words
//!
//! - `app`: `idle`, `waiting`, then `done`, `failed`, `pending`, `rejected` (`duplicate` or
//!   `mismatch`) or `timed-out`. An `in-progress` answer leaves it `waiting`.
//! - `payments`: `idle`, then `rejected` just before it answers `duplicate` or `mismatch`,
//!   so the refusal shows on the service that made it; back to `idle` when it takes a later
//!   request. A replayed `paid` or an `in-progress` answer records no state (#158).
//! - `idempotency-keys` row `status`: `in-progress`, then `completed`; `expired` once older
//!   than `key-ttl` (struck through by the player), then `in-progress` again if reused.
//! - `payments` row `status`: as in the payment path.
//!
//! # Parameters
//!
//! | Name | Kind | Default | Bounds |
//! | --- | --- | --- | --- |
//! | `design` | choice | `keyed` | `naive`, `keyed`, `unique-reference`, `dedupe-window` |
//! | `key-write` | choice | `insert-first` | `insert-first`, `check-then-insert` (`keyed` only) |
//! | `fingerprint` | choice | `checked` | `checked`, `unchecked` (`keyed` only) |
//! | `key-ttl` | quantity, `milliseconds` | 86,400,000 (24 hours; a teaching default) | 1 to 604,800,000 (7 days) |
//! | `dedupe-window` | quantity, `milliseconds` | 300,000 (5 minutes) | 1 to 86,400,000 |
//! | `second-payment` | choice | `none` | `none`, `repeat`, `reuse-key` |
//! | `second-amount` | money | 95.00 EUR | 1 to 10^12 minor units; the currency of `amount` |
//! | `second-at` | quantity, `milliseconds` | 5,000 | 1 to 86,400,000; from the start |
//! | `amount` | money | 120.00 EUR | as in the payment path |
//! | `app-timeout` | quantity, `milliseconds` | 2,000 | 1 to 86,400,000; a long one is a queued retry |
//! | `app-retries` | quantity, `attempts` | 1 | 0 to 2; resends of each payment |
//! | `retry-policy`, `app-latency`, `service-latency`, `core-latency`, `jitter`, `core-timeout`, `backoff`, `retries` | | | as in the payment path |
//!
//! The payment path's `budget` and its "Reply within the latency budget" invariant are not
//! part of this model.
//!
//! The payments store shows at most four rows, and so does this model: a run that would
//! record a fifth payment (`naive` with `concurrent-pair`, a second payment and every
//! resend) ends with [`Error::TableFull`] rather than hide a row.
//!
//! # Faults
//!
//! `drop`, `delay`, `duplicate`, `dependency-slow`, `dependency-down` and `concurrent-pair`.
//! The ones that teach:
//!
//! - **Reply lost:** `drop` on `gateway-to-app` (the lesson's story) or on
//!   `payments-to-gateway`. Core banking charged and the answer is lost; the app resends.
//!   `naive` charges again (240.00 EUR against 120.00 EUR); `keyed` replays the stored
//!   `paid`; `unique-reference` and `dedupe-window` answer `duplicate`.
//! - **Duplicate:** `duplicate` on `app-to-gateway` or `gateway-to-payments` (a double
//!   submit). `naive` charges twice; `keyed` answers the copy `in-progress`.
//! - **Concurrent pair:** `concurrent-pair` on `payments`. Two copies of the first payment's
//!   `pay` (references `req-a` and `req-b`, the same key and payload) reach the service at
//!   the fault's `at` time, each in two atomic steps: look up (or claim) the key, then run
//!   the payment. The app's own `pay` still travels. With `check-then-insert` and a schedule
//!   that looks up twice before either inserts (`abab`, `abba`, `baab`, `baba`), both copies
//!   charge (MF-13); `insert-first` charges once under every schedule. `naive` charges for
//!   each copy, and `dedupe-window` races the same way as `check-then-insert`.
//! - **Slow or late:** `delay`, `dependency-slow` and `dependency-down` act on the payment
//!   path as there. A resend that arrives while the first `pay` is still running gets
//!   `in-progress` under `keyed`.
//!
//! # Invariants
//!
//! - `charged-once` ([`ChargedExactlyOnce`], "Customer charged exactly once"): core banking
//!   never charges a transfer more than its amount. A double charge of 120.00 EUR shows
//!   measured 24000, expected 12000 and a discrepancy of 12000 minor units.
//! - `paid-means-charged` ([`PaidMeansCharged`], "Paid only when charged"): every payment
//!   the app shows as paid was charged. A replayed `paid` for a payment that never moved
//!   money (MF-07) shows the amount the app believes it paid, expected 0.
//!
//! # Accepted limit: a reused key and a late answer
//!
//! The app matches an answer by its key only. It does not compare the reference of the answer.
//! With `second-payment = reuse-key`, `tr-1` and `tr-2` have one key. If the `paid` for `tr-1`
//! arrives after the app sent `tr-2`, the app shows `tr-2` as paid. Core banking did not charge
//! it, so `paid-means-charged` is violated, also with `fingerprint = checked`.
//!
//! This is an accepted limit and not a defect of the model (issue #320). The payments service
//! compares fingerprints, and it does so correctly here. The error is in the client: one key
//! for two payments. No check in the service can correct an answer that is already on its way.
//! A client that uses a new key for each payment does not have this problem.
//!
//! # Markers
//!
//! Each names the first time something happens, so a lesson step can bind to it. The payment
//! path's markers keep their meaning, apart from `over-budget`, which this model never
//! records.
//!
//! | Marker | On |
//! | --- | --- |
//! | `start` | the app's first `pay` |
//! | `forwarded`, `recorded`, `debit-sent`, `charged`, `charged-again`, `already-debited`, `timeout`, `held-unknown`, `inquiry`, `found`, `not-found`, `retry`, `captured`, `gave-up`, `unresolved` | as in the payment path |
//! | `key-checked` | the first key lookup that finds no live key, as its own step (`check-then-insert` under `concurrent-pair`) |
//! | `key-inserted` | the first key row written as `in-progress` |
//! | `key-overwritten` | the first insert that overwrites a live row (`check-then-insert` race) |
//! | `key-completed` | the first key row updated to `completed`, with the stored reply |
//! | `replayed` | the first stored reply sent again, without calling core banking |
//! | `in-progress` | the first `in-progress` answer |
//! | `key-mismatch` | the first `mismatch` answer (the request differs from the row's) |
//! | `key-expired` | the first key row updated to `expired` |
//! | `duplicate-refused` | the first `duplicate` answer of `unique-reference` |
//! | `deduped` | the first `duplicate` answer of `dedupe-window` |
//! | `done` | the app's first change to `done` |
//! | `failed` | the app's first change to `failed` |
//! | `pending` | the app's first change to `pending` |
//! | `rejected` | the app's first change to `rejected` |
//! | `app-timeout` | the app's first timeout |
//! | `app-retry` | the app's first resent `pay` |
//! | `app-gave-up` | the app's first change to `timed-out` |
//! | `second-payment` | the app's first `pay` of the second payment |

use alloc::boxed::Box;
use alloc::format;
use alloc::vec;
use alloc::vec::Vec;

use sim_core::engine::TimerId;
use sim_core::fault::{LaneSpec, PairShape};
use sim_core::invariant::{ChargedExactlyOnce, Payment, Payments};
use sim_core::model::{Ctx, Model, ParamKind, ParamSpec, Params, Status, Table, actor};
use sim_core::trace::{Actor, Annotations, Edge, Fields, Payload, Value};
use sim_core::{
    ActorId, Duration, Error, FaultKind, Invariant, Lane, Money, MsgId, Next, Outcome, Slug, Step,
    Text, Time,
};

use crate::payment_path::{
    self, Answer, CUSTOMER as CLIENT, Msg, Pay, PaymentPath, Reply, Route, send_pay, send_reply,
};

pub use crate::payment_path::{
    AMOUNT, APP_LATENCY, APP_RETRIES, APP_TIMEOUT, BACKOFF, CORE_LATENCY, CORE_TIMEOUT, JITTER,
    RETRIES, RETRY_POLICY, SERVICE_LATENCY,
};

/// The model's id.
pub const ID: &str = "idempotency";

/// `naive`, `keyed`, `unique-reference` or `dedupe-window`.
pub const DESIGN: &str = "design";
/// `insert-first` or `check-then-insert`.
pub const KEY_WRITE: &str = "key-write";
/// `checked` or `unchecked`.
pub const FINGERPRINT: &str = "fingerprint";
/// How long a key row lives, from its insert.
pub const KEY_TTL: &str = "key-ttl";
/// How far back `dedupe-window` looks for a matching payment.
pub const DEDUPE_WINDOW: &str = "dedupe-window";
/// `none`, `repeat` or `reuse-key`.
pub const SECOND_PAYMENT: &str = "second-payment";
/// The amount of a `reuse-key` second payment.
pub const SECOND_AMOUNT: &str = "second-amount";
/// When the app starts the second payment, from the start of the run.
pub const SECOND_AT: &str = "second-at";

/// The values of `design`, in order: the naive design, the fix, then the two alternatives.
pub const DESIGNS: &[&str] = &["naive", "keyed", "unique-reference", "dedupe-window"];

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
    "key-checked",
    "key-inserted",
    "key-overwritten",
    "key-completed",
    "replayed",
    "in-progress",
    "key-mismatch",
    "key-expired",
    "duplicate-refused",
    "deduped",
    "done",
    "failed",
    "pending",
    "rejected",
    "app-timeout",
    "app-retry",
    "app-gave-up",
    "second-payment",
];

const APP: &str = "app";
const PAYMENTS: &str = "payments";
const KEYS: &str = "keys";
const KEY_TABLE: &str = "idempotency-keys";
const APP_TO_GATEWAY: &str = "app-to-gateway";
const PAYMENTS_TO_GATEWAY: &str = "payments-to-gateway";
/// The key row's field for the request fingerprint.
const REQUEST_HASH: &str = "request-hash";
const PAIR_A: &str = "req-a";
const PAIR_B: &str = "req-b";
const PAIR_STEPS: u8 = 2;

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
    choice(DESIGN, DESIGNS, "keyed"),
    choice(
        KEY_WRITE,
        &["insert-first", "check-then-insert"],
        "insert-first",
    ),
    choice(FINGERPRINT, &["checked", "unchecked"], "checked"),
    ms(KEY_TTL, 1, 604_800_000, 86_400_000),
    ms(DEDUPE_WINDOW, 1, 86_400_000, 300_000),
    choice(SECOND_PAYMENT, &["none", "repeat", "reuse-key"], "none"),
    money(SECOND_AMOUNT, 9_500),
    ms(SECOND_AT, 1, 86_400_000, 5_000),
    money(AMOUNT, 12_000),
    ms(APP_TIMEOUT, 1, 86_400_000, 2_000),
    attempts(APP_RETRIES, 2, 1),
    // The payment path's own parameters, with its bounds and defaults.
    choice(RETRY_POLICY, &["blind", "unknown-aware"], "unknown-aware"),
    ms(APP_LATENCY, 1, 60_000, 20),
    ms(SERVICE_LATENCY, 1, 60_000, 5),
    ms(CORE_LATENCY, 1, 60_000, 30),
    ms(JITTER, 0, 1_000, 0),
    ms(CORE_TIMEOUT, 1, 600_000, 200),
    ms(BACKOFF, 0, 60_000, 50),
    attempts(RETRIES, 5, 2),
];

const FAULTS: &[FaultKind] = &[
    FaultKind::Drop,
    FaultKind::Delay,
    FaultKind::Duplicate,
    FaultKind::DependencySlow,
    FaultKind::DependencyDown,
    FaultKind::ConcurrentPair,
];

/// The idempotency store model.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Idempotency;

/// What the payments service does with a `pay` before any money moves.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Design {
    /// No key: every `pay` is a new payment.
    Naive,
    /// An idempotency key table in front of the payment (the fix).
    Keyed,
    /// The app's payment reference is unique in the payments store.
    UniqueReference,
    /// A recent payment with the same customer, payee and amount is refused.
    DedupeWindow,
}

/// How the keyed design writes a new key.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum KeyWrite {
    /// One atomic insert under a unique rule on client and key.
    InsertFirst,
    /// A lookup, then an insert in a separate step, with no unique rule.
    CheckThenInsert,
}

/// The app's second payment.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Second {
    /// None.
    None,
    /// A genuine second purchase: same amount, new key.
    Repeat,
    /// A client bug: `second-amount` with the first payment's key.
    ReuseKey,
}

/// Where a key row stands.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum KeyStatus {
    /// Claimed; the payment is running.
    InProgress,
    /// The reply is stored.
    Completed(Answer),
    /// Older than `key-ttl`.
    Expired,
}

impl KeyStatus {
    const fn word(self) -> &'static str {
        match self {
            Self::InProgress => "in-progress",
            Self::Completed(_) => "completed",
            Self::Expired => "expired",
        }
    }
}

/// One row of the key table, with what the table does not show.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct KeyRow {
    client: Text,
    key: Text,
    /// The request the key was written for, kept whole: the mismatch check compares it
    /// exactly, never through the short `request-hash` the table shows.
    transfer: Text,
    amount: Money,
    status: KeyStatus,
    /// The payment the row stands for, once the payment path has one.
    payment: Option<Text>,
    expires: Time,
}

impl KeyRow {
    /// The key.
    #[must_use]
    pub fn key(&self) -> &str {
        self.key.as_str()
    }

    /// Where the row stands.
    #[must_use]
    pub const fn status(&self) -> KeyStatus {
        self.status
    }
}

/// A `pay` as the payments service sees it.
#[derive(Clone, Debug, PartialEq, Eq)]
struct Request {
    transfer: Text,
    amount: Money,
    key: Option<Text>,
    route: Route,
}

/// What the front door decided about a request that may go on to the payment path.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
struct Go {
    /// `check-then-insert`: the key is still to be written.
    insert_key: bool,
    /// `dedupe-window`: the payment is still to be remembered.
    remember: bool,
}

/// How an app payment ended.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AppOutcome {
    /// An answer came.
    Answered(Answer),
    /// Every resend timed out.
    TimedOut,
}

/// One payment the customer makes in the app.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct AppPayment {
    transfer: Text,
    amount: Money,
    key: Option<Text>,
    attempt: u16,
    request: Option<MsgId>,
    timer: Option<(TimerId, u16)>,
    outcome: Option<AppOutcome>,
}

impl AppPayment {
    /// The transfer reference (`tr-1`).
    #[must_use]
    pub fn transfer(&self) -> &str {
        self.transfer.as_str()
    }

    /// The key it sends, if the design has one.
    #[must_use]
    pub fn key(&self) -> Option<&str> {
        self.key.as_ref().map(Text::as_str)
    }

    /// How many `pay` attempts the app made for it.
    #[must_use]
    pub const fn attempts(&self) -> u16 {
        self.attempt
    }

    /// How it ended, if it has.
    #[must_use]
    pub const fn outcome(&self) -> Option<AppOutcome> {
        self.outcome
    }
}

/// Everything the six actors know.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    path: payment_path::State,
    design: Design,
    key_write: KeyWrite,
    fingerprint: bool,
    key_ttl: Duration,
    window: Duration,
    second: Second,
    second_amount: Money,
    app_latency: Duration,
    service_latency: Duration,
    app_timeout: Duration,
    app_retries: u16,
    // App.
    app: Status,
    app_payments: Vec<AppPayment>,
    timers: u16,
    // Payments service front door.
    /// The service's state word: `idle`, or `rejected` once it refuses a request.
    front: Status,
    keys: Table,
    key_rows: Vec<KeyRow>,
    /// The key each payment of the payment path was started under.
    payment_keys: Vec<(Text, Option<Text>)>,
    /// `unique-reference`: references taken.
    references: Vec<Text>,
    /// `dedupe-window`: amounts accepted, and when.
    recent: Vec<(Money, Time)>,
    /// `concurrent-pair`: what each request's first step decided.
    lanes: [Option<Go>; 2],
    // Facts for the invariants.
    shown_paid: Vec<Payment>,
}

impl State {
    /// The design this run used.
    #[must_use]
    pub const fn design(&self) -> Design {
        self.design
    }

    /// The composed payment path's state: payments, the payments store, core banking.
    #[must_use]
    pub const fn path(&self) -> &payment_path::State {
        &self.path
    }

    /// The app's state word.
    #[must_use]
    pub fn app_state(&self) -> &str {
        self.app.get()
    }

    /// The customer's payments, in order.
    #[must_use]
    pub fn app_payments(&self) -> &[AppPayment] {
        &self.app_payments
    }

    /// The payments service's state word: `idle`, or `rejected` after it refused a request.
    #[must_use]
    pub fn service_state(&self) -> &str {
        self.front.get()
    }

    /// The key table.
    #[must_use]
    pub const fn keys(&self) -> &Table {
        &self.keys
    }

    /// The key table's rows, with their state.
    #[must_use]
    pub fn key_rows(&self) -> &[KeyRow] {
        &self.key_rows
    }

    /// The payments the app showed as paid.
    #[must_use]
    pub fn shown_paid(&self) -> &[Payment] {
        &self.shown_paid
    }
}

impl Payments for State {
    fn requested(&self) -> &[Payment] {
        self.path.requested()
    }

    fn charged(&self) -> &[Payment] {
        self.path.charged()
    }
}

/// "Paid only when charged": every payment the app shows as paid was charged. `measured` is
/// the amount shown as paid with no charge behind it; `expected` is 0.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct PaidMeansCharged {
    id: Slug,
    currency: sim_core::Currency,
}

impl PaidMeansCharged {
    /// The invariant's id.
    pub const ID: &'static str = "paid-means-charged";

    /// The invariant in `currency`.
    ///
    /// # Errors
    /// None in practice; the id is a valid slug.
    pub fn new(currency: sim_core::Currency) -> Result<Self, Error> {
        Ok(Self {
            id: Slug::new(Self::ID)?,
            currency,
        })
    }
}

impl Invariant<State> for PaidMeansCharged {
    fn id(&self) -> &Slug {
        &self.id
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let zero = Money::zero(self.currency);
        let mut unbacked = zero;
        for shown in state
            .shown_paid
            .iter()
            .filter(|p| p.amount.currency() == self.currency)
        {
            let charged = state.charged().iter().any(|c| c.transfer == shown.transfer);
            if !charged {
                unbacked = unbacked.checked_add(shown.amount)?;
            }
        }
        Outcome::new(unbacked, zero)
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

fn word(s: &str) -> Result<Value, Error> {
    Ok(Value::Text(text(s)?))
}

fn count(params: &Params, name: &str) -> Result<u16, Error> {
    u16::try_from(params.quantity(name)?).map_err(|_| Error::UndeclaredParam)
}

/// A short, stable fingerprint of a request: FNV-1a over its transfer, amount and currency,
/// folded to four hex digits. The trace table shows this; the row keeps the request for the
/// exact check.
fn fingerprint(req: &Request) -> Result<Text, Error> {
    let wire = req.amount.to_wire();
    let body = format!(
        "{}|{}|{}",
        req.transfer.as_str(),
        wire.minor,
        wire.currency.as_str()
    );
    let mut h: u32 = 0x811c_9dc5;
    for b in body.bytes() {
        h ^= u32::from(b);
        h = h.wrapping_mul(0x0100_0193);
    }
    let folded = (h >> 16) ^ (h & 0xffff);
    text(&format!("fp-{folded:04x}"))
}

impl Idempotency {
    // ---- App ------------------------------------------------------------------------------

    /// A new random key for a payment screen, from the run's seed.
    fn new_key(ctx: &mut Ctx<Msg>) -> Result<Text, Error> {
        let n = ctx.rng().below(0x1_0000)?;
        text(&format!("k-{n:04x}"))
    }

    /// The app sends the next attempt of payment `index` and arms its answer timer.
    fn app_send(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        index: usize,
        annotations: Annotations,
    ) -> Result<(), Error> {
        let latency = PaymentPath::latency(&state.path, ctx, state.app_latency)?;
        let seq = state.timers.checked_add(1).ok_or(Error::CounterOverflow)?;
        let timeout = state.app_timeout;
        let Some(p) = state.app_payments.get_mut(index) else {
            return Ok(());
        };
        let attempt = p.attempt.checked_add(1).ok_or(Error::CounterOverflow)?;
        let pay = Pay {
            transfer: p.transfer.clone(),
            amount: p.amount,
            key: p.key.clone(),
            attempt: Some(attempt),
            made_from: None,
            annotations,
        };
        let msg = send_pay(ctx, APP_TO_GATEWAY, latency, pay)?;
        let timer = ctx.set_timer(id(APP)?, timeout, Msg::AppTimeout { attempt: seq })?;
        p.attempt = attempt;
        p.request = Some(msg);
        p.timer = Some((timer, seq));
        state.timers = seq;
        Ok(())
    }

    /// The customer starts a payment: it is requested, and the app sends it.
    fn app_start(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        payment: AppPayment,
        marker: &str,
    ) -> Result<(), Error> {
        state.path.requested.push(Payment {
            transfer: payment.transfer.clone(),
            amount: payment.amount,
        });
        state.app_payments.push(payment);
        if !state.app.is("waiting") {
            state.app.set(ctx, "waiting", Annotations::NONE)?;
        }
        let index = state.app_payments.len().saturating_sub(1);
        let annotations = ctx.marker(marker)?;
        Self::app_send(state, ctx, index, annotations)
    }

    /// The second payment's time came.
    fn app_second(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let first_key = state.app_payments.first().and_then(|p| p.key.clone());
        let (amount, key) = match state.second {
            Second::None => return Ok(()),
            Second::Repeat => {
                let key = if state.design == Design::Keyed {
                    Some(Self::new_key(ctx)?)
                } else {
                    None
                };
                (state.path.amount_of(&text("tr-1")?), key)
            }
            Second::ReuseKey => (state.second_amount, first_key),
        };
        let payment = AppPayment {
            transfer: text("tr-2")?,
            amount,
            key,
            attempt: 0,
            request: None,
            timer: None,
            outcome: None,
        };
        Self::app_start(state, ctx, payment, "second-payment")
    }

    /// The app receives an answer.
    ///
    /// An answer with a key goes to the unsettled payment with that key and its reference.
    /// When none matches both, it goes to the first unsettled payment with the key, whatever
    /// its reference: the app trusts the key. That is the client side of MF-07, where a reused
    /// key's replayed `paid` for `tr-1` settles `tr-2`. A late answer for an attempt the app
    /// timed out on, landing on a `reuse-key` payment this way, is part of MF-07 too: with a delay fault, a late `paid` can break paid-means-charged
    /// (about 10 runs in 1,000), which is accepted, so nothing may claim the fix never charges
    /// twice under delay. An answer without a key goes to its reference.
    fn app_answer(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        transfer: &Text,
        key: Option<&Text>,
        answer: Answer,
    ) -> Result<(), Error> {
        let found = match key {
            Some(key) => {
                let open = |p: &AppPayment| p.outcome.is_none() && p.key.as_ref() == Some(key);
                let index = state
                    .app_payments
                    .iter()
                    .position(|p| open(p) && p.transfer == *transfer)
                    .or_else(|| state.app_payments.iter().position(open));
                index.and_then(|i| state.app_payments.get_mut(i))
            }
            None => state
                .app_payments
                .iter_mut()
                .find(|p| p.transfer == *transfer),
        };
        let Some(p) = found else {
            return Ok(());
        };
        if p.outcome.is_some() || answer == Answer::InProgress {
            // Already settled, or a definite "still running": keep waiting; the timer resends.
            return Ok(());
        }
        p.outcome = Some(AppOutcome::Answered(answer));
        if let Some((timer, _)) = p.timer.take() {
            ctx.cancel_timer(timer)?;
        }
        if answer == Answer::Paid {
            state.shown_paid.push(Payment {
                transfer: p.transfer.clone(),
                amount: p.amount,
            });
        }
        let to = match answer {
            Answer::Paid => "done",
            Answer::Failed => "failed",
            Answer::Pending | Answer::InProgress => "pending",
            Answer::Duplicate | Answer::Mismatch => "rejected",
        };
        if state.app.is(to) {
            return Ok(());
        }
        let marker = ctx.marker(to)?;
        state.app.set(ctx, to, marker).map(|_| ())
    }

    /// An answer timer fired: resend, or stop waiting.
    fn app_timeout(state: &mut State, ctx: &mut Ctx<Msg>, seq: u16) -> Result<(), Error> {
        let retries = state.app_retries;
        let after = state.app_timeout;
        let Some(index) = state
            .app_payments
            .iter()
            .position(|p| p.outcome.is_none() && p.timer.is_some_and(|(_, s)| s == seq))
        else {
            return Ok(());
        };
        let Some(p) = state.app_payments.get_mut(index) else {
            return Ok(());
        };
        p.timer = None;
        let attempt = p.attempt;
        let Some(msg) = p.request.clone() else {
            return Ok(());
        };
        let marker = ctx.marker("app-timeout")?;
        ctx.timeout(&id(APP)?, &msg, after, marker)?;
        if attempt <= retries {
            let retry = ctx.marker("app-retry")?;
            Self::app_send(state, ctx, index, retry)
        } else {
            if let Some(p) = state.app_payments.get_mut(index) {
                p.outcome = Some(AppOutcome::TimedOut);
            }
            let gave_up = ctx.marker("app-gave-up")?;
            state.app.set(ctx, "timed-out", gave_up).map(|_| ())
        }
    }

    // ---- Payments service: the front door ---------------------------------------------------

    /// The payments service answers a request itself (a replay, `in-progress`, `duplicate`
    /// or `mismatch`), or sends an answer the payment path decided.
    fn reply(state: &mut State, ctx: &mut Ctx<Msg>, reply: Reply) -> Result<(), Error> {
        // A refusal shows on the service itself, so the frame says who rejected the request.
        if matches!(reply.answer, Answer::Duplicate | Answer::Mismatch) {
            state.front.set(ctx, "rejected", Annotations::NONE)?;
        }
        let latency = PaymentPath::latency(&state.path, ctx, state.service_latency)?;
        let amount = state.path.amount_of(&reply.transfer);
        send_reply(ctx, PAYMENTS_TO_GATEWAY, latency, amount, reply)
    }

    /// The refusal of `req` as a `duplicate`.
    fn duplicate(req: &Request, annotations: Annotations) -> Reply {
        Reply {
            payment: None,
            transfer: req.transfer.clone(),
            answer: Answer::Duplicate,
            key: req.key.clone(),
            made_from: None,
            route: req.route.clone(),
            annotations,
        }
    }

    fn row_index(state: &State, key: &Text) -> Option<usize> {
        state
            .key_rows
            .iter()
            .position(|r| r.client.as_str() == CLIENT && r.key == *key)
    }

    /// Marks the row `expired` if it has outlived `key-ttl`.
    fn expire_if_due(state: &mut State, ctx: &mut Ctx<Msg>, index: usize) -> Result<(), Error> {
        let now = ctx.now();
        let Some(row) = state.key_rows.get_mut(index) else {
            return Ok(());
        };
        if row.status == KeyStatus::Expired || now < row.expires {
            return Ok(());
        }
        row.status = KeyStatus::Expired;
        let key = row.key.clone();
        let marker = ctx.marker("key-expired")?;
        state.keys.update(
            ctx,
            key.as_str(),
            &[("status", word(KeyStatus::Expired.word())?)],
            marker,
        )?;
        Ok(())
    }

    /// Writes the key row as `in-progress` for `req`: a new row, or the reuse of an expired
    /// or (with no unique rule) a live one.
    fn write_key(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        req: &Request,
        key: &Text,
    ) -> Result<(), Error> {
        let fp = fingerprint(req)?;
        let expires = ctx.now().checked_add(state.key_ttl)?;
        let stored_fp = if state.fingerprint {
            Value::Text(fp.clone())
        } else {
            Value::Null
        };
        if let Some(index) = Self::row_index(state, key) {
            let live = state
                .key_rows
                .get(index)
                .is_some_and(|r| r.status != KeyStatus::Expired);
            let marker = if live {
                ctx.marker("key-overwritten")?
            } else {
                ctx.marker("key-inserted")?
            };
            let changed = state.keys.update(
                ctx,
                key.as_str(),
                &[
                    ("status", word(KeyStatus::InProgress.word())?),
                    ("reply", Value::Null),
                    (REQUEST_HASH, stored_fp),
                ],
                marker.clone(),
            )?;
            if !changed && marker.marker.is_some() {
                // A second writer with the same request changes no field; the marker still
                // shows the moment it wrote over the first.
                ctx.record(Some(id(KEYS)?), marker, Payload::Marker)?;
            }
            if let Some(row) = state.key_rows.get_mut(index) {
                row.transfer = req.transfer.clone();
                row.amount = req.amount;
                row.status = KeyStatus::InProgress;
                row.payment = None;
                row.expires = expires;
            }
            return Ok(());
        }
        // No money field: the row holds the key's state and its stored reply, not the payment.
        let mut fields = Fields::new();
        fields.insert(slug("status")?, word(KeyStatus::InProgress.word())?)?;
        fields.insert(slug("reply")?, Value::Null)?;
        if state.fingerprint {
            fields.insert(slug(REQUEST_HASH)?, Value::Text(fp.clone()))?;
        }
        fields.insert(slug("scope")?, word(CLIENT)?)?;
        let marker = ctx.marker("key-inserted")?;
        state.keys.insert(ctx, key.as_str(), fields, marker)?;
        state.key_rows.push(KeyRow {
            client: text(CLIENT)?,
            key: key.clone(),
            transfer: req.transfer.clone(),
            amount: req.amount,
            status: KeyStatus::InProgress,
            payment: None,
            expires,
        });
        Ok(())
    }

    /// The front door's first step for `req`: answer it now, or let it go on. `split` is a
    /// `concurrent-pair` step, where `check-then-insert` and `dedupe-window` only look.
    fn claim(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        req: &Request,
        split: bool,
    ) -> Result<Option<Go>, Error> {
        match state.design {
            Design::Naive => Ok(Some(Go::default())),
            Design::UniqueReference => {
                let taken = state.references.contains(&req.transfer)
                    || state
                        .path
                        .payments
                        .iter()
                        .any(|p| p.transfer() == req.transfer.as_str());
                if taken {
                    let marker = ctx.marker("duplicate-refused")?;
                    Self::reply(state, ctx, Self::duplicate(req, marker))?;
                    return Ok(None);
                }
                // The unique rule takes the reference atomically.
                state.references.push(req.transfer.clone());
                Ok(Some(Go::default()))
            }
            Design::DedupeWindow => {
                let now = ctx.now();
                let window = state.window;
                let mut seen = false;
                for (amount, at) in &state.recent {
                    if *amount == req.amount && now.since(*at)? < window {
                        seen = true;
                    }
                }
                if seen {
                    let marker = ctx.marker("deduped")?;
                    Self::reply(state, ctx, Self::duplicate(req, marker))?;
                    return Ok(None);
                }
                if split {
                    return Ok(Some(Go {
                        remember: true,
                        ..Go::default()
                    }));
                }
                state.recent.push((req.amount, now));
                Ok(Some(Go::default()))
            }
            Design::Keyed => Self::claim_key(state, ctx, req, split),
        }
    }

    fn claim_key(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        req: &Request,
        split: bool,
    ) -> Result<Option<Go>, Error> {
        let Some(key) = req.key.clone() else {
            return Ok(Some(Go::default()));
        };
        if let Some(index) = Self::row_index(state, &key) {
            Self::expire_if_due(state, ctx, index)?;
            if let Some(row) = state.key_rows.get(index).cloned()
                && row.status != KeyStatus::Expired
            {
                let same = row.transfer == req.transfer && row.amount == req.amount;
                // A replay returns the first request's stored result, under its reference and
                // amount, whatever the new request asked for.
                let (answer, marker, transfer, payment) = if state.fingerprint && !same {
                    (Answer::Mismatch, "key-mismatch", req.transfer.clone(), None)
                } else {
                    match row.status {
                        KeyStatus::Completed(stored) => {
                            (stored, "replayed", row.transfer, row.payment)
                        }
                        KeyStatus::InProgress | KeyStatus::Expired => (
                            Answer::InProgress,
                            "in-progress",
                            req.transfer.clone(),
                            row.payment,
                        ),
                    }
                };
                let reply = Reply {
                    payment,
                    transfer,
                    answer,
                    key: Some(key),
                    made_from: None,
                    route: req.route.clone(),
                    annotations: ctx.marker(marker)?,
                };
                Self::reply(state, ctx, reply)?;
                return Ok(None);
            }
        }
        if split && state.key_write == KeyWrite::CheckThenInsert {
            // Only looked: the insert is the next step, and another request may run between.
            ctx.record_marker(Some(id(KEYS)?), "key-checked")?;
            return Ok(Some(Go {
                insert_key: true,
                ..Go::default()
            }));
        }
        Self::write_key(state, ctx, req, &key)?;
        Ok(Some(Go::default()))
    }

    /// The front door's second step: finish what `claim` left, then run the payment path.
    fn act(state: &mut State, ctx: &mut Ctx<Msg>, req: Request, go: Go) -> Result<(), Error> {
        // A request the service takes clears an earlier refusal from its chip.
        state.front.set(ctx, "idle", Annotations::NONE)?;
        if go.insert_key
            && let Some(key) = &req.key
        {
            Self::write_key(state, ctx, &req, key)?;
        }
        if go.remember {
            state.recent.push((req.amount, ctx.now()));
        }
        PaymentPath::payments_pay(
            &mut state.path,
            ctx,
            req.transfer.clone(),
            req.amount,
            req.route,
        )?;
        let Some(payment) = state
            .path
            .payments
            .last()
            .map(|p| text(p.id()))
            .transpose()?
        else {
            return Ok(());
        };
        if let Some(key) = &req.key
            && let Some(index) = Self::row_index(state, key)
            && let Some(row) = state.key_rows.get_mut(index)
        {
            row.payment = Some(payment.clone());
        }
        state.payment_keys.push((payment, req.key));
        Ok(())
    }

    /// A `pay` reached the payments service.
    fn on_pay(state: &mut State, ctx: &mut Ctx<Msg>, req: Request) -> Result<(), Error> {
        if let Some(go) = Self::claim(state, ctx, &req, false)? {
            Self::act(state, ctx, req, go)?;
        }
        Ok(())
    }

    /// One atomic step of the `concurrent-pair` fault: two copies of the first payment's
    /// `pay`.
    fn on_step(state: &mut State, ctx: &mut Ctx<Msg>, step: &Step) -> Result<(), Error> {
        let Some(first) = state.app_payments.first() else {
            return Ok(());
        };
        let req = Request {
            transfer: first.transfer.clone(),
            amount: first.amount,
            key: first.key.clone(),
            // The fault puts the copies at the service: no message brought them.
            route: Route::default(),
        };
        let slot = match step.lane {
            Lane::A => 0,
            Lane::B => 1,
        };
        if step.index == 0 {
            let go = Self::claim(state, ctx, &req, true)?;
            if let Some(lane) = state.lanes.get_mut(slot) {
                *lane = go;
            }
            Ok(())
        } else {
            let go = state.lanes.get_mut(slot).and_then(Option::take);
            match go {
                Some(go) => Self::act(state, ctx, req, go),
                None => Ok(()),
            }
        }
    }

    /// Sends the answers the payment path decided, storing each on its key row first.
    fn send_held(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let held = core::mem::take(&mut state.path.held);
        for mut h in held {
            let key = state
                .payment_keys
                .iter()
                .find(|(p, _)| Some(p) == h.payment.as_ref())
                .and_then(|(_, k)| k.clone());
            let final_answer = matches!(h.answer, Answer::Paid | Answer::Failed);
            if final_answer
                && let Some(key) = &key
                && let Some(index) = Self::row_index(state, key)
                && let Some(row) = state.key_rows.get(index)
                && row.status == KeyStatus::InProgress
                && row.payment == h.payment
            {
                let status = KeyStatus::Completed(h.answer);
                let marker = ctx.marker("key-completed")?;
                state.keys.update(
                    ctx,
                    key.as_str(),
                    &[
                        ("status", word(status.word())?),
                        ("reply", word(h.answer.op())?),
                    ],
                    marker,
                )?;
                if let Some(row) = state.key_rows.get_mut(index) {
                    row.status = status;
                }
            }
            h.key = key;
            Self::reply(state, ctx, h)?;
        }
        Ok(())
    }
}

impl Model for Idempotency {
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

    fn concurrent_pair(&self, _: &Params) -> Result<Option<PairShape>, Error> {
        let lane = |r: &str| -> Result<LaneSpec, Error> {
            Ok(LaneSpec {
                reference: text(r)?,
                steps: PAIR_STEPS,
            })
        };
        PairShape::new(lane(PAIR_A)?, lane(PAIR_B)?).map(Some)
    }

    fn actors(&self, params: &Params) -> Result<Vec<Actor>, Error> {
        let mut actors = PaymentPath.actors(params)?;
        actors.push(actor(KEYS, "store")?);
        Ok(actors)
    }

    fn edges(&self, params: &Params) -> Result<Vec<Edge>, Error> {
        PaymentPath.edges(params)
    }

    fn invariants(&self, params: &Params) -> Result<Vec<Box<dyn Invariant<State>>>, Error> {
        let currency = params.money(AMOUNT)?.currency();
        Ok(vec![
            Box::new(ChargedExactlyOnce::new(currency)?),
            Box::new(PaidMeansCharged::new(currency)?),
        ])
    }

    fn init(&self, params: &Params, ctx: &mut Ctx<Msg>) -> Result<State, Error> {
        let design = match params.choice(DESIGN)? {
            "naive" => Design::Naive,
            "unique-reference" => Design::UniqueReference,
            "dedupe-window" => Design::DedupeWindow,
            _ => Design::Keyed,
        };
        let second = match params.choice(SECOND_PAYMENT)? {
            "repeat" => Second::Repeat,
            "reuse-key" => Second::ReuseKey,
            _ => Second::None,
        };
        let amount = params.money(AMOUNT)?;
        let second_amount = params.money(SECOND_AMOUNT)?;
        // Parameter validation checks each currency alone; this is the cross-parameter check.
        if second == Second::ReuseKey && second_amount.currency() != amount.currency() {
            return Err(Error::CurrencyMismatch);
        }
        let mut path = PaymentPath::state(params)?;
        // The payment path decided on the customer's single transfer; this model records
        // each payment as the customer makes it.
        path.requested.clear();
        path.hold_answers = true;
        let mut state = State {
            path,
            design,
            key_write: if params.choice(KEY_WRITE)? == "check-then-insert" {
                KeyWrite::CheckThenInsert
            } else {
                KeyWrite::InsertFirst
            },
            fingerprint: params.choice(FINGERPRINT)? == "checked",
            key_ttl: params.duration(KEY_TTL)?,
            window: params.duration(DEDUPE_WINDOW)?,
            second,
            second_amount,
            app_latency: params.duration(APP_LATENCY)?,
            service_latency: params.duration(SERVICE_LATENCY)?,
            app_timeout: params.duration(APP_TIMEOUT)?,
            app_retries: count(params, APP_RETRIES)?,
            app: Status::new(id(APP)?, "idle")?,
            app_payments: Vec::new(),
            timers: 0,
            front: Status::new(id(PAYMENTS)?, "idle")?,
            keys: Table::new(id(KEYS)?, KEY_TABLE)?,
            key_rows: Vec::new(),
            payment_keys: Vec::new(),
            references: Vec::new(),
            recent: Vec::new(),
            lanes: [None, None],
            shown_paid: Vec::new(),
        };
        if second != Second::None {
            ctx.set_timer(
                id(APP)?,
                params.duration(SECOND_AT)?,
                Msg::AppPay { payment: 2 },
            )?;
        }
        let key = if design == Design::Keyed {
            Some(Self::new_key(ctx)?)
        } else {
            None
        };
        let first = AppPayment {
            transfer: text("tr-1")?,
            amount,
            key,
            attempt: 0,
            request: None,
            timer: None,
            outcome: None,
        };
        Self::app_start(&mut state, ctx, first, "start")?;
        Ok(state)
    }

    fn handle(&self, state: &mut State, next: Next<Msg>, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        match next {
            Next::Delivered(d) => match (d.to.as_str(), d.data) {
                (
                    APP,
                    Msg::Reply {
                        transfer,
                        answer,
                        key,
                        ..
                    },
                ) => Self::app_answer(state, ctx, &transfer, key.as_ref(), answer)?,
                (
                    PAYMENTS,
                    Msg::Pay {
                        transfer,
                        amount,
                        key,
                        origin,
                    },
                ) => Self::on_pay(
                    state,
                    ctx,
                    Request {
                        transfer,
                        amount,
                        key,
                        route: Route {
                            request: Some(d.msg),
                            origin,
                        },
                    },
                )?,
                (to, data) => PaymentPath::delivered(&mut state.path, ctx, to, d.msg, data)?,
            },
            Next::Woke(w) => match w.data {
                Msg::AppTimeout { attempt } => Self::app_timeout(state, ctx, attempt)?,
                Msg::AppPay { .. } => Self::app_second(state, ctx)?,
                data => PaymentPath::woke(&mut state.path, ctx, data)?,
            },
            Next::Step(step) => Self::on_step(state, ctx, &step)?,
            // Nothing is forged and no rail event comes due: the model supports neither.
            _ => {}
        }
        Self::send_held(state, ctx)
    }
}
