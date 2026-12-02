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
//! entry: debit `customer`, credit `merchant`) and answers `debited`. The payments service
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
//!   again) or `not-found` (it did not: the service sends `debit` again, with the same
//!   reference). Core banking refuses to charge a reference twice, so a late first `debit`
//!   that arrives after the retry is answered `debited` without a second charge.
//!
//! Each further call to core banking (a retried `debit` or an `inquire`) uses one of
//! `retries`, and the backoff doubles on each. When none are left, `blind` marks the payment
//! `failed` and answers `failed`; `unknown-aware` keeps it `unknown` and answers `pending`,
//! because it still does not know. A late `debited` or `found` still captures an
//! `unknown-aware` payment and sends `paid`.
//!
//! The app waits `app-timeout` for an answer and resends `pay` up to `app-retries` times.
//! There is no idempotency key in this model, so the payments service treats a resent `pay`
//! as a new payment (`p-2`): that gap is the subject of B1 and of the idempotency model
//! (P1-02), which composes this one. `app-retries` is 0 by default.
//!
//! The app also has a latency budget, `budget`, measured from its first `pay`. An answer
//! (`paid`, `failed` or `pending`) that arrives within it keeps the budget; none by then
//! breaks it.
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
//! | `ledger` | `store` | The payments service's ledger store, table `payments` (one row per payment) |
//! | `core-banking` | `external` | Holds the customer's account; posts the debit journal entry |
//!
//! | Edge | From | To | Carries |
//! | --- | --- | --- | --- |
//! | `app-to-gateway` | `app` | `gateway` | `pay` |
//! | `gateway-to-app` | `gateway` | `app` | `paid`, `failed`, `pending` |
//! | `gateway-to-payments` | `gateway` | `payments` | `pay` |
//! | `payments-to-gateway` | `payments` | `gateway` | `paid`, `failed`, `pending` |
//! | `payments-to-core` | `payments` | `core-banking` | `debit`, `inquire` |
//! | `core-to-payments` | `core-banking` | `payments` | `debited`, `found`, `not-found` |
//!
//! The ledger store is written in place by the payments service, so it has no edges.
//!
//! # State words
//!
//! - `app`: `idle`, `waiting`, then `done`, `failed`, `pending` or `timed-out`.
//! - `payments` row `status`: `pending`, then `retrying` (`blind`) or `unknown`
//!   (`unknown-aware`), then `captured` or `failed`, or `unknown` at the end.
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
//!
//! `drop` and `delay` on the other edges, and the windowed faults on the other actors, also
//! work: they lose or slow the hop they target.
//!
//! # Invariants
//!
//! - `charged-once` (`ChargedExactlyOnce`, "Customer charged exactly once", in the
//!   amount's currency): core banking never charges `tr-1` more than once. A double charge
//!   of 120.00 EUR shows measured 24000, expected 12000 and a discrepancy of 12000 minor
//!   units.
//! - `reply-in-budget` (`ReplyInBudget`, "Reply within the latency budget", for A1): the app
//!   has an answer within `budget` of its first `pay`. The trace contract measures every
//!   invariant in money, so this one measures the payment the customer is still waiting on
//!   past the budget: 0 while the budget holds, the amount (expected 0) once it is broken.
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
//! | `already-debited` | core banking's first `debited` for a reference it had already charged, without charging |
//! | `timeout` | the payments service's first timeout waiting on core banking |
//! | `held-unknown` | the first row update to `unknown` (`unknown-aware`) |
//! | `inquiry` | the first `inquire` (`unknown-aware`) |
//! | `found` | core banking's first `found` |
//! | `not-found` | core banking's first `not-found` |
//! | `retry` | the first retried `debit` (`blind`: new reference; `unknown-aware`: same reference) |
//! | `captured` | the first row update to `captured` |
//! | `gave-up` | the first row update to `failed` |
//! | `unresolved` | the first `pending` answer: retries spent, outcome still unknown |
//! | `done` | the app's change to `done` |
//! | `failed` | the app's change to `failed` |
//! | `pending` | the app's change to `pending` |
//! | `app-timeout` | the app's first timeout |
//! | `app-retry` | the app's first resent `pay` |
//! | `app-gave-up` | the app's change to `timed-out` |
//! | `over-budget` | a `marker` event on the app when the budget runs out with no answer |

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
