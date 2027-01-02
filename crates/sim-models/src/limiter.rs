//! The rate limiter (P1-08, lesson E2): per-client quotas on an open-banking API, with a
//! token bucket, a sliding window or a fixed-period quota, against a naive design with one
//! limit shared by every client.
//!
//! # The model
//!
//! Two clients call the same API: a third-party provider (`third-party`) and the bank's own
//! channel (`bank-app`). The same rules apply to both. One of them is noisy (the `noisy`
//! parameter): at `burst-at` it sends `burst` requests at once, then `follow-ups` more, one
//! every `follow-up-gap`. The other sends `normal` requests, one every `normal-gap` from
//! `normal-at`, always within its quota at the defaults.
//!
//! The API decides each request the moment it arrives, so checking and counting it is one
//! step: two requests can never both take the last place (the atomic limit counter of lesson
//! B3 is out of scope here). Every decision goes back to the client. The `limits` table keeps
//! only what a limiter stores: a limit and what remains of it.
//!
//! The `variant` parameter picks the design:
//!
//! - **`shared-limit`** (naive): one sliding window for all clients, sized at `limit` times
//!   the number of clients. It is big enough for every quota, but no client has its own
//!   share, so the noisy client takes all of it and the other is refused.
//! - **`token-bucket`** (default): each client has a bucket of `limit` tokens, refilled
//!   evenly at `limit` tokens per `window`. A burst can spend the whole bucket at once, and
//!   then one request is admitted each `window / limit`.
//! - **`sliding-window`**: each client may have `limit` requests admitted in any `window`.
//!   After a burst, nothing more is admitted until the burst is a full `window` old.
//! - **`fixed-quota`**: each client may have `limit` requests admitted in each calendar
//!   period of `window`, counted from the start of the run. The count starts again at each
//!   boundary, so a burst on either side of one gets up to twice `limit` in a short time.
//!
//! The three per-client designs take the same parameters, so compare mode can run any pair.
//!
//! All times are integers of milliseconds on the simulated clock. The token bucket counts in
//! units of one token per `window` milliseconds, so refill is exact integer arithmetic.
//!
//! # Response values
//!
//! Each decision ([`Decision`]) carries four values. Their header names are data, set by the
//! lesson. In the trace, `limit` and `remaining` are the fields of a row in the `limits` table,
//! updated in the same handler call that sends the reply. `reset` and `retry-after` are values of
//! the reply only: the limiter works them out and does not store them. So no row has them.
//! Each of the two counts has the unit `requests`.
//!
//! | Field | Unit | Meaning |
//! | --- | --- | --- |
//! | `limit` | requests | The limit the decision used (in `shared-limit`, the shared one) |
//! | `remaining` | requests | How many more the client may send now |
//! | `reset` | milliseconds | Until the bucket is full (`token-bucket`), the oldest admitted request leaves the window (`sliding-window`, `shared-limit`), or the period ends (`fixed-quota`) |
//! | `retry-after` | milliseconds | For a rejection, the soonest a new request can be admitted; 0 when admitted |
//!
//! # Actors and edges
//!
//! | Actor | Kind | Role |
//! | --- | --- | --- |
//! | `third-party` | `client` | A third-party provider calling the API |
//! | `bank-app` | `client` | The bank's own channel calling the same API |
//! | `api` | `service` | The API with its limiter |
//! | `limits` | `store` | The limiter's table: one row per client, or the one row `all-clients` in `shared-limit` |
//!
//! | Edge | From | To | Carries |
//! | --- | --- | --- | --- |
//! | `third-party-to-api` | `third-party` | `api` | `request` |
//! | `api-to-third-party` | `api` | `third-party` | `ok`, `rejected` |
//! | `bank-app-to-api` | `bank-app` | `api` | `request` |
//! | `api-to-bank-app` | `api` | `bank-app` | `ok`, `rejected` |
//!
//! # State words
//!
//! - A client: `idle`, `waiting` from its first request, then, when every reply is in,
//!   `done` if the last reply admitted its request or `rejected` if it refused it.
//! - A `limits` row has no status: "allowed" and "rejected" are replies, and no limiter stores
//!   them (<https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-request-throttling.html>).
//!
//! # Parameters
//!
//! | Name | Kind | Default | Bounds |
//! | --- | --- | --- | --- |
//! | `variant` | choice | `token-bucket` | `shared-limit`, `token-bucket`, `sliding-window`, `fixed-quota` |
//! | `noisy` | choice | `third-party` | `third-party`, `bank-app` |
//! | `limit` | quantity, `requests` | 5 | 1 to 20; per client, per `window` |
//! | `window` | quantity, `milliseconds` | 1000 | 10 to 60,000 |
//! | `burst` | quantity, `requests` | 12 | 0 to 20 |
//! | `burst-at` | quantity, `milliseconds` | 900 | 0 to 60,000 |
//! | `follow-ups` | quantity, `requests` | 4 | 0 to 10 |
//! | `follow-up-gap` | quantity, `milliseconds` | 200 | 1 to 60,000 |
//! | `normal` | quantity, `requests` | 4 | 0 to 10 |
//! | `normal-at` | quantity, `milliseconds` | 1000 | 0 to 60,000 |
//! | `normal-gap` | quantity, `milliseconds` | 200 | 1 to 60,000 |
//! | `latency` | quantity, `milliseconds` | 20 | 1 to 60,000; client to API, each way |
//!
//! # Faults
//!
//! `drop` and `delay` on any edge. A dropped or delayed request reaches the limiter late or
//! never, and is counted when it arrives.
//!
//! # Invariants
//!
//! Both are read from the log of admitted requests and the variant's stated quota, not from
//! the limiter's own counters. The quota is: in any interval, at most `limit` plus the refill
//! for that interval (`token-bucket`); at most `limit` in any `window` (`sliding-window`, and
//! `shared-limit`, which promises each client that much); at most `limit` in each period
//! (`fixed-quota`).
//!
//! - `within-quota` ("No client exceeds its quota"): `measured` is the most requests any
//!   client has had admitted beyond its quota; `expected` is 0.
//! - `quota-not-reduced` ("One client's burst never reduces another client's quota"):
//!   `measured` is the number of requests refused although the client's own quota still had
//!   room for them; `expected` is 0.
//!
//! # Markers
//!
//! | Marker | On |
//! | --- | --- |
//! | `normal-start` | the other client's first request |
//! | `burst` | the noisy client's first request of the burst |
//! | `first-rejected` | a `marker` event on `api`: the first refusal |
//! | `normal-rejected` | the reply refusing the other client for the first time |
//! | `follow-up-allowed` | the reply admitting the noisy client's first admitted follow-up |
//! | `follow-up-rejected` | the reply refusing the noisy client's first refused follow-up |

use alloc::boxed::Box;
use alloc::format;
use alloc::vec;
use alloc::vec::Vec;

use sim_core::model::{
    Ctx, Message, Model, ParamKind, ParamSpec, Params, Status, Table, actor, edge,
};
use sim_core::trace::{Actor, Annotations, Edge, Fields, Quantity, Value};
use sim_core::{
    ActorId, Duration, EdgeId, Error, FaultKind, Invariant, Next, Outcome, Slug, Text, Time,
};

/// The model's id.
pub const ID: &str = "rate-limiter";

/// `shared-limit`, `token-bucket`, `sliding-window` or `fixed-quota`.
pub const VARIANT: &str = "variant";
/// Which client is the noisy one.
pub const NOISY: &str = "noisy";
/// Requests each client may have per window.
pub const LIMIT: &str = "limit";
/// The window the limit is counted over.
pub const WINDOW: &str = "window";
/// Requests the noisy client sends at once.
pub const BURST: &str = "burst";
/// When the noisy client sends its burst.
pub const BURST_AT: &str = "burst-at";
/// Requests the noisy client sends after its burst.
pub const FOLLOW_UPS: &str = "follow-ups";
/// Time between the noisy client's follow-ups.
pub const FOLLOW_UP_GAP: &str = "follow-up-gap";
/// Requests the other client sends.
pub const NORMAL: &str = "normal";
/// When the other client sends its first request.
pub const NORMAL_AT: &str = "normal-at";
/// Time between the other client's requests.
pub const NORMAL_GAP: &str = "normal-gap";
/// One-way latency between a client and the API.
pub const LATENCY: &str = "latency";

/// The third-party provider's actor id.
pub const THIRD_PARTY: &str = "third-party";
/// The bank's own channel's actor id.
pub const BANK_APP: &str = "bank-app";

/// The id of the "No client exceeds its quota" invariant.
pub const WITHIN_QUOTA: &str = "within-quota";
/// The id of the "One client's burst never reduces another client's quota" invariant.
pub const QUOTA_NOT_REDUCED: &str = "quota-not-reduced";

/// Every marker the model records, each at most once per run.
pub const MARKERS: &[&str] = &[
    "normal-start",
    "burst",
    "first-rejected",
    "normal-rejected",
    "follow-up-allowed",
    "follow-up-rejected",
];

const API: &str = "api";
const LIMITS: &str = "limits";
/// The one row of `shared-limit`: all clients use one count.
pub const ALL_CLIENTS: &str = "all-clients";
const CLIENTS: [&str; 2] = [THIRD_PARTY, BANK_APP];
const REQUESTS: &str = "requests";
const MILLISECONDS: &str = "milliseconds";

const fn quantity(
    name: &'static str,
    unit: &'static str,
    min: i128,
    max: i128,
    default: i128,
) -> ParamSpec {
    ParamSpec {
        name,
        kind: ParamKind::Quantity {
            unit,
            min,
            max,
            default,
        },
    }
}

const PARAMS: &[ParamSpec] = &[
    ParamSpec {
        name: VARIANT,
        kind: ParamKind::Choice {
            options: &[
                "shared-limit",
                "token-bucket",
                "sliding-window",
                "fixed-quota",
            ],
            default: "token-bucket",
        },
    },
    ParamSpec {
        name: NOISY,
        kind: ParamKind::Choice {
            options: &CLIENTS,
            default: THIRD_PARTY,
        },
    },
    quantity(LIMIT, REQUESTS, 1, 20, 5),
    quantity(WINDOW, MILLISECONDS, 10, 60_000, 1_000),
    quantity(BURST, REQUESTS, 0, 20, 12),
    quantity(BURST_AT, MILLISECONDS, 0, 60_000, 900),
    quantity(FOLLOW_UPS, REQUESTS, 0, 10, 4),
    quantity(FOLLOW_UP_GAP, MILLISECONDS, 1, 60_000, 200),
    quantity(NORMAL, REQUESTS, 0, 10, 4),
    quantity(NORMAL_AT, MILLISECONDS, 0, 60_000, 1_000),
    quantity(NORMAL_GAP, MILLISECONDS, 1, 60_000, 200),
    quantity(LATENCY, MILLISECONDS, 1, 60_000, 20),
];

const FAULTS: &[FaultKind] = &[FaultKind::Drop, FaultKind::Delay];

/// The rate limiter model (lesson E2).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct RateLimiter;

/// Which design limits the requests.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Variant {
    /// One sliding window shared by every client (naive).
    SharedLimit,
    /// A token bucket per client.
    TokenBucket,
    /// A sliding window per client.
    SlidingWindow,
    /// A fixed-period quota per client.
    FixedQuota,
}

/// What the API decided about one request, and what it told the client.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Decision {
    /// The client that asked (`third-party` or `bank-app`).
    pub client: &'static str,
    /// Which of its requests this was, from 1.
    pub number: u32,
    /// When the request reached the API.
    pub at: Time,
    /// `true` when admitted.
    pub allowed: bool,
    /// The limit the decision used.
    pub limit: u64,
    /// How many more the client may send now.
    pub remaining: u64,
    /// Milliseconds until the limit resets (see [the table](self#response-values)).
    pub reset: u64,
    /// For a rejection, milliseconds until a request can be admitted; 0 when admitted.
    pub retry_after: u64,
}

/// What travels on messages and timers.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Msg {
    /// A client's timer: time to send request `number`.
    Due {
        /// The client's place in the client list.
        client: usize,
        /// Which request, from 1.
        number: u32,
    },
    /// A request on its way to the API.
    Request {
        /// The client's place in the client list.
        client: usize,
        /// Which request, from 1.
        number: u32,
    },
    /// The API's answer.
    Reply(Decision),
}

/// One client: its state word and what it has sent and had admitted.
#[derive(Clone, Debug, PartialEq, Eq)]
struct Client {
    status: Status,
    planned: u32,
    replies: u32,
    /// When each admitted request reached the API: the log the invariants read.
    admitted: Vec<u64>,
    /// `token-bucket`: credit in units of one token per window millisecond, and when it was
    /// last refilled.
    credit: u64,
    refilled: u64,
    /// `fixed-quota`: the period counted and its count.
    period: u64,
    count: u64,
}

/// Everything the actors know.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    variant: Variant,
    noisy: usize,
    limit: u64,
    window: u64,
    burst: u32,
    latency: Duration,
    api: ActorId,
    clients: Vec<Client>,
    /// `shared-limit`: the admitted times of every client. Empty in the other designs.
    shared: Vec<u64>,
    table: Table,
    decisions: Vec<Decision>,
    /// Requests refused although the client's own quota had room.
    unfair: u64,
}

impl State {
    /// The design this run used.
    #[must_use]
    pub const fn variant(&self) -> Variant {
        self.variant
    }

    /// Every decision, in the order the API made them.
    #[must_use]
    pub fn decisions(&self) -> &[Decision] {
        &self.decisions
    }

    /// The `limits` table.
    #[must_use]
    pub const fn limits(&self) -> &Table {
        &self.table
    }

    /// The state word of `client`, if it is one of the two.
    #[must_use]
    pub fn client_state(&self, client: &str) -> Option<&str> {
        let n = CLIENTS.iter().position(|c| *c == client)?;
        self.clients.get(n).map(|c| c.status.get())
    }

    /// The most requests any client has had admitted beyond its quota.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`] if a sum does not fit.
    pub fn over_quota(&self) -> Result<u64, Error> {
        let mut worst = 0;
        for client in &self.clients {
            for (last, &end) in client.admitted.iter().enumerate() {
                let log = client.admitted.get(..=last).unwrap_or_default();
                worst = worst.max(self.excess_ending_at(log, end)?);
            }
        }
        Ok(worst)
    }

    /// Requests refused although the client's own quota had room for them.
    #[must_use]
    pub const fn refused_within_quota(&self) -> u64 {
        self.unfair
    }

    /// The most that the requests of `log`, over every interval ending at `end`, exceed the
    /// variant's stated quota for one client. `log` is in time order and ends at or before
    /// `end`.
    fn excess_ending_at(&self, log: &[u64], end: u64) -> Result<u64, Error> {
        let mut worst = 0;
        let mut count: u64 = 0;
        for &start in log.iter().rev() {
            count = count.checked_add(1).ok_or(Error::AmountOverflow)?;
            let span = end.checked_sub(start).ok_or(Error::TimeWentBackwards)?;
            let allowed = match self.variant {
                Variant::TokenBucket => span
                    .checked_mul(self.limit)
                    .and_then(|units| units.checked_div(self.window))
                    .and_then(|refill| refill.checked_add(self.limit))
                    .ok_or(Error::AmountOverflow)?,
                Variant::SharedLimit | Variant::SlidingWindow => {
                    if span >= self.window {
                        break;
                    }
                    self.limit
                }
                Variant::FixedQuota => {
                    if start.checked_div(self.window) != end.checked_div(self.window) {
                        break;
                    }
                    self.limit
                }
            };
            worst = worst.max(count.saturating_sub(allowed));
        }
        Ok(worst)
    }

    /// The limit the design enforces: `limit` for a per-client design, and `limit` times the
    /// number of clients for the one shared window.
    fn enforced_limit(&self) -> Result<u64, Error> {
        if self.variant != Variant::SharedLimit {
            return Ok(self.limit);
        }
        u64::try_from(self.clients.len())
            .ok()
            .and_then(|clients| self.limit.checked_mul(clients))
            .ok_or(Error::AmountOverflow)
    }

    /// Decides request `number` of client `n` arriving at `now`, and counts it if admitted.
    fn decide(&mut self, n: usize, number: u32, now: Time) -> Result<Decision, Error> {
        let at = now.as_millis();
        let name = CLIENTS.get(n).copied().ok_or(Error::UnknownActor)?;
        let mut log = self
            .clients
            .get(n)
            .ok_or(Error::UnknownActor)?
            .admitted
            .clone();
        log.push(at);
        let fits = self.excess_ending_at(&log, at)? == 0;

        let (limit, window) = (self.limit, self.window);
        let (allowed, limit, remaining, reset, retry_after) = match self.variant {
            Variant::TokenBucket => {
                let client = self.clients.get_mut(n).ok_or(Error::UnknownActor)?;
                token_bucket(client, at, limit, window)?
            }
            Variant::SlidingWindow => {
                let client = self.clients.get(n).ok_or(Error::UnknownActor)?;
                sliding_window(&client.admitted, at, limit, window)?
            }
            Variant::SharedLimit => {
                let shared = self.enforced_limit()?;
                let decided = sliding_window(&self.shared, at, shared, window)?;
                if decided.0 {
                    self.shared.push(at);
                }
                decided
            }
            Variant::FixedQuota => {
                let client = self.clients.get_mut(n).ok_or(Error::UnknownActor)?;
                fixed_quota(client, at, limit, window)?
            }
        };
        if allowed {
            self.clients
                .get_mut(n)
                .ok_or(Error::UnknownActor)?
                .admitted
                .push(at);
        } else if fits {
            self.unfair = self.unfair.checked_add(1).ok_or(Error::CounterOverflow)?;
        }
        let decision = Decision {
            client: name,
            number,
            at: now,
            allowed,
            limit,
            remaining,
            reset,
            retry_after,
        };
        self.decisions.push(decision);
        Ok(decision)
    }
}

/// `(allowed, limit, remaining, reset, retry_after)`.
type Verdict = (bool, u64, u64, u64, u64);

/// Milliseconds to refill `units` at `limit` units a millisecond, rounded up.
fn refill_time(units: u64, limit: u64) -> Result<u64, Error> {
    units
        .checked_add(limit.saturating_sub(1))
        .and_then(|u| u.checked_div(limit))
        .ok_or(Error::AmountOverflow)
}

/// A token costs `window` units and each millisecond refills `limit` units, up to `limit`
/// tokens.
fn token_bucket(client: &mut Client, at: u64, limit: u64, window: u64) -> Result<Verdict, Error> {
    let full = limit.checked_mul(window).ok_or(Error::AmountOverflow)?;
    let elapsed = at
        .checked_sub(client.refilled)
        .ok_or(Error::TimeWentBackwards)?;
    client.credit = client
        .credit
        .saturating_add(elapsed.saturating_mul(limit))
        .min(full);
    client.refilled = at;
    let allowed = client.credit >= window;
    if allowed {
        client.credit = client.credit.saturating_sub(window);
    }
    let remaining = client
        .credit
        .checked_div(window)
        .ok_or(Error::AmountOverflow)?;
    let reset = refill_time(full.saturating_sub(client.credit), limit)?;
    let retry = if allowed {
        0
    } else {
        refill_time(window.saturating_sub(client.credit), limit)?
    };
    Ok((allowed, limit, remaining, reset, retry))
}

/// `admitted` is the log of earlier admitted times. A request at `t` leaves the window at
/// `t + window`.
fn sliding_window(admitted: &[u64], at: u64, limit: u64, window: u64) -> Result<Verdict, Error> {
    let inside = admitted.iter().filter(|&&t| at.saturating_sub(t) < window);
    let mut count = u64::try_from(inside.clone().count()).map_err(|_| Error::AmountOverflow)?;
    let oldest = inside.copied().next();
    let allowed = count < limit;
    if allowed {
        count = count.checked_add(1).ok_or(Error::AmountOverflow)?;
    }
    // With nothing earlier in the window, the request just admitted is the oldest.
    let reset = oldest
        .unwrap_or(at)
        .checked_add(window)
        .and_then(|leaves| leaves.checked_sub(at))
        .ok_or(Error::TimeOverflow)?;
    let retry = if allowed { 0 } else { reset };
    Ok((allowed, limit, limit.saturating_sub(count), reset, retry))
}

/// Counts in calendar periods of `window` from the start of the run.
fn fixed_quota(client: &mut Client, at: u64, limit: u64, window: u64) -> Result<Verdict, Error> {
    let period = at.checked_div(window).ok_or(Error::AmountOverflow)?;
    if period != client.period {
        client.period = period;
        client.count = 0;
    }
    let allowed = client.count < limit;
    if allowed {
        client.count = client.count.checked_add(1).ok_or(Error::AmountOverflow)?;
    }
    let reset = period
        .checked_add(1)
        .and_then(|p| p.checked_mul(window))
        .and_then(|end| end.checked_sub(at))
        .ok_or(Error::TimeOverflow)?;
    let retry = if allowed { 0 } else { reset };
    Ok((
        allowed,
        limit,
        limit.saturating_sub(client.count),
        reset,
        retry,
    ))
}

/// One of the two quota invariants, as a count of requests that should be zero.
struct Fairness {
    id: Slug,
    over: bool,
}

impl Invariant<State> for Fairness {
    fn id(&self) -> &Slug {
        &self.id
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let measured = if self.over {
            state.over_quota()?
        } else {
            state.refused_within_quota()
        };
        Outcome::quantity(i128::from(measured), 0, Slug::new(REQUESTS)?)
    }
}

fn count(params: &Params, name: &str) -> Result<u32, Error> {
    u32::try_from(params.quantity(name)?).map_err(|_| Error::AmountOverflow)
}

fn millis(params: &Params, name: &str) -> Result<u64, Error> {
    Ok(params.duration(name)?.as_millis())
}

fn requests(n: u64) -> Result<Value, Error> {
    Ok(Value::Quantity(Quantity::new(
        i128::from(n),
        Slug::new(REQUESTS)?,
    )))
}

/// The fields of a row: what the limiter keeps. Each one is a count of requests. The picture of
/// the table shows the number only, and a screen reader also says the unit.
fn row_values(limit: u64, remaining: u64) -> Result<[(&'static str, Value); 2], Error> {
    Ok([
        ("limit", requests(limit)?),
        ("remaining", requests(remaining)?),
    ])
}

fn client_to_api(client: &str) -> Result<EdgeId, Error> {
    EdgeId::new(&format!("{client}-to-api"))
}

fn api_to_client(client: &str) -> Result<EdgeId, Error> {
    EdgeId::new(&format!("api-to-{client}"))
}

impl RateLimiter {
    /// The state before anything happens, from the parameters.
    fn state(params: &Params) -> Result<State, Error> {
        let variant = match params.choice(VARIANT)? {
            "shared-limit" => Variant::SharedLimit,
            "sliding-window" => Variant::SlidingWindow,
            "fixed-quota" => Variant::FixedQuota,
            _ => Variant::TokenBucket,
        };
        let noisy = usize::from(params.choice(NOISY)? == BANK_APP);
        let limit = u64::from(count(params, LIMIT)?);
        let window = millis(params, WINDOW)?;
        let burst = count(params, BURST)?;
        let noisy_total = burst
            .checked_add(count(params, FOLLOW_UPS)?)
            .ok_or(Error::CounterOverflow)?;
        let normal = count(params, NORMAL)?;
        let clients = CLIENTS
            .iter()
            .enumerate()
            .map(|(n, name)| {
                Ok(Client {
                    status: Status::new(ActorId::new(name)?, "idle")?,
                    planned: if n == noisy { noisy_total } else { normal },
                    replies: 0,
                    admitted: Vec::new(),
                    credit: limit.checked_mul(window).ok_or(Error::AmountOverflow)?,
                    refilled: 0,
                    period: 0,
                    count: 0,
                })
            })
            .collect::<Result<Vec<_>, Error>>()?;
        Ok(State {
            variant,
            noisy,
            limit,
            window,
            burst,
            latency: params.duration(LATENCY)?,
            api: ActorId::new(API)?,
            clients,
            shared: Vec::new(),
            table: Table::new(ActorId::new(LIMITS)?, LIMITS)?,
            decisions: Vec::new(),
            unfair: 0,
        })
    }

    /// Sets one timer for every request either client will send.
    fn schedule(state: &State, params: &Params, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let burst_at = millis(params, BURST_AT)?;
        let follow_up_gap = millis(params, FOLLOW_UP_GAP)?;
        let normal_at = millis(params, NORMAL_AT)?;
        let normal_gap = millis(params, NORMAL_GAP)?;
        for (n, client) in state.clients.iter().enumerate() {
            for number in 1..=client.planned {
                // Which gap, counted from the first send of its group.
                let (start, gap, steps) = if n == state.noisy {
                    (burst_at, follow_up_gap, number.saturating_sub(state.burst))
                } else {
                    (normal_at, normal_gap, number.saturating_sub(1))
                };
                let after = gap
                    .checked_mul(u64::from(steps))
                    .and_then(|d| d.checked_add(start))
                    .ok_or(Error::TimeOverflow)?;
                ctx.set_timer(
                    client.status.actor().clone(),
                    Duration::from_millis(after)?,
                    Msg::Due { client: n, number },
                )?;
            }
        }
        Ok(())
    }

    /// A client sends a request.
    fn send(state: &mut State, ctx: &mut Ctx<Msg>, n: usize, number: u32) -> Result<(), Error> {
        let name = CLIENTS.get(n).copied().ok_or(Error::UnknownActor)?;
        let marker = match (n == state.noisy, number) {
            (true, 1) if state.burst > 0 => ctx.marker("burst")?,
            (false, 1) => ctx.marker("normal-start")?,
            _ => Annotations::NONE,
        };
        let client = state.clients.get_mut(n).ok_or(Error::UnknownActor)?;
        if client.status.is("idle") {
            client.status.set(ctx, "waiting", Annotations::NONE)?;
        }
        ctx.send(
            Message::new(
                client_to_api(name)?,
                Slug::new("request")?,
                Msg::Request { client: n, number },
            )
            .latency(state.latency)
            .reference(Text::new(&format!("{name}-{number}"))?)
            .on_send(marker),
        )?;
        Ok(())
    }

    /// The API decides a request, records it and answers.
    fn answer(state: &mut State, ctx: &mut Ctx<Msg>, n: usize, number: u32) -> Result<(), Error> {
        let d = state.decide(n, number, ctx.now())?;
        let row = if state.variant == Variant::SharedLimit {
            ALL_CLIENTS
        } else {
            d.client
        };
        let values = row_values(d.limit, d.remaining)?;
        state.table.update(ctx, row, &values, Annotations::NONE)?;
        // A refusal takes nothing from the limit, so the row can stay as it is.
        if !d.allowed {
            ctx.record_marker(Some(state.api.clone()), "first-rejected")?;
        }
        let follow_up = n == state.noisy && number > state.burst;
        let reply_marker = match (d.allowed, follow_up) {
            (true, true) => ctx.marker("follow-up-allowed")?,
            (false, true) => ctx.marker("follow-up-rejected")?,
            (false, false) if n != state.noisy => ctx.marker("normal-rejected")?,
            _ => Annotations::NONE,
        };
        let op = if d.allowed { "ok" } else { "rejected" };
        ctx.send(
            Message::new(api_to_client(d.client)?, Slug::new(op)?, Msg::Reply(d))
                .latency(state.latency)
                .reference(Text::new(&format!("{}-{number}", d.client))?)
                .on_send(reply_marker),
        )?;
        Ok(())
    }

    /// A client receives an answer.
    fn receive(state: &mut State, ctx: &mut Ctx<Msg>, d: Decision) -> Result<(), Error> {
        let client = state
            .clients
            .iter_mut()
            .find(|c| c.status.actor().as_str() == d.client)
            .ok_or(Error::UnknownActor)?;
        client.replies = client.replies.saturating_add(1);
        if client.replies == client.planned {
            let word = if d.allowed { "done" } else { "rejected" };
            client.status.set(ctx, word, Annotations::NONE)?;
        }
        Ok(())
    }
}

impl Model for RateLimiter {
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
            actor(THIRD_PARTY, "client")?,
            actor(BANK_APP, "client")?,
            actor(API, "service")?,
            actor(LIMITS, "store")?,
        ])
    }

    fn edges(&self, _: &Params) -> Result<Vec<Edge>, Error> {
        let mut edges = Vec::new();
        for client in CLIENTS {
            edges.push(edge(client_to_api(client)?.as_str(), client, API)?);
            edges.push(edge(api_to_client(client)?.as_str(), API, client)?);
        }
        Ok(edges)
    }

    fn invariants(&self, _: &Params) -> Result<Vec<Box<dyn Invariant<State>>>, Error> {
        Ok(vec![
            Box::new(Fairness {
                id: Slug::new(WITHIN_QUOTA)?,
                over: true,
            }),
            Box::new(Fairness {
                id: Slug::new(QUOTA_NOT_REDUCED)?,
                over: false,
            }),
        ])
    }

    fn init(&self, params: &Params, ctx: &mut Ctx<Msg>) -> Result<State, Error> {
        let mut state = Self::state(params)?;
        let limit = state.enforced_limit()?;
        let rows: &[&str] = if state.variant == Variant::SharedLimit {
            &[ALL_CLIENTS]
        } else {
            &CLIENTS
        };
        for key in rows {
            let mut row = Fields::new();
            for (name, v) in row_values(limit, limit)? {
                row.insert(Slug::new(name)?, v)?;
            }
            state.table.insert(ctx, key, row, Annotations::NONE)?;
        }
        Self::schedule(&state, params, ctx)?;
        Ok(state)
    }

    fn handle(&self, state: &mut State, next: Next<Msg>, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        match next {
            Next::Woke(w) => match w.data {
                Msg::Due { client, number } => Self::send(state, ctx, client, number),
                _ => Ok(()),
            },
            Next::Delivered(d) => match d.data {
                Msg::Request { client, number } if d.to == state.api => {
                    Self::answer(state, ctx, client, number)
                }
                Msg::Reply(decision) => Self::receive(state, ctx, decision),
                _ => Ok(()),
            },
            // None of `inject-message`, `concurrent-pair` or the rail faults.
            _ => Ok(()),
        }
    }
}
