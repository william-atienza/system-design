//! The circuit breaker and bulkhead (P1-07, lesson E1): a slow core banking system stalls
//! payments that never call it, because all payments share one pool of call slots. One
//! bounded pool per dependency and a circuit breaker contain the failure.
//!
//! # The model
//!
//! The app sends two request classes to the payments service. An **account payment**
//! (`core-1`, `core-2`, ...) needs core banking. A **wallet payment** (`wallet-1`, ...) needs
//! only the wallet. To call a dependency, the payments service first takes a slot from a
//! pool. It gives the slot back when the dependency answers, or when it stops waiting after
//! `call-timeout`. A dependency that receives a `debit` posts one journal entry and answers
//! `ok`.
//!
//! The `variant` parameter picks the design:
//!
//! - **`shared-pool`** (naive): one pool of `shared-slots` for both classes. A payment that
//!   finds no free slot waits in line, and the line is served in arrival order. Slow account
//!   payments hold the slots, so wallet payments wait behind them.
//! - **`breaker-bulkhead`** (default): a pool of `core-slots` for core banking and a pool of
//!   `wallet-slots` for the wallet. A full pool refuses the payment at once. A circuit
//!   breaker guards the calls to core banking.
//!
//! At the defaults both designs have three slots in total.
//!
//! # The breaker
//!
//! - **`closed`:** calls go through. `failures` timeouts in a row open the breaker. A reply
//!   in time sets the count back to zero.
//! - **`open`:** every account payment is refused. No slot is taken and core banking is not
//!   called. After `open-for`, the breaker is half open.
//! - **`half-open`:** the first `probes` account payments go through as probes, and the rest
//!   are refused. When `probes` probes are answered in time, the breaker closes. One probe
//!   timeout opens it again.
//!
//! The breaker judges only the calls it admitted in its current state. A late outcome of an
//! older call changes nothing.
//!
//! # Answers
//!
//! | Answer | Meaning |
//! | --- | --- |
//! | `paid` | The dependency posted the payment and answered in time |
//! | `rejected` | A definite reject: the payment was never sent to a dependency, so no money moves |
//! | `pending` | The dependency did not answer in time. The outcome is unknown |
//!
//! A call that times out is never answered `rejected`: the dependency can still post it. The
//! payments service ignores a reply that comes after the timeout. Resolving an unknown
//! outcome is the subject of the payment path model (P1-01).
//!
//! # Actors and edges
//!
//! | Actor | Kind | Role | Variant |
//! | --- | --- | --- | --- |
//! | `app` | `client` | Sends both classes of payment | both |
//! | `payments` | `service` | The payments service | both |
//! | `breaker` | `service` | The circuit breaker's state | `breaker-bulkhead` |
//! | `shared-pool` | `service` | The one pool's occupancy | `shared-pool` |
//! | `core-pool` | `service` | The core banking pool's occupancy | `breaker-bulkhead` |
//! | `wallet-pool` | `service` | The wallet pool's occupancy | `breaker-bulkhead` |
//! | `core-banking` | `external` | Posts account payments | both |
//! | `wallet` | `service` | Posts wallet payments | both |
//!
//! | Edge | From | To | Carries |
//! | --- | --- | --- | --- |
//! | `app-to-payments` | `app` | `payments` | `pay` |
//! | `payments-to-app` | `payments` | `app` | `paid`, `rejected`, `pending` |
//! | `payments-to-core` | `payments` | `core-banking` | `debit` |
//! | `core-to-payments` | `core-banking` | `payments` | `ok` |
//! | `payments-to-wallet` | `payments` | `wallet` | `debit` |
//! | `wallet-to-payments` | `wallet` | `payments` | `ok` |
//!
//! # State words
//!
//! - The breaker: `closed`, `open`, `half-open`. The first event of a run with a breaker is its
//!   change from `idle` to `closed`, so a viewer sees the word before the breaker opens.
//! - The payments service: `up`, after a call timed out. The `timeout` event itself is the state
//!   before it. The service is `up` again after its next `paid` or `rejected` answer, or when a
//!   late reply arrives.
//! - A pool: `in-use-0` to `in-use-8`, the number of slots taken. Every change is one
//!   `state` event.
//!
//! # Parameters
//!
//! | Name | Kind | Default | Bounds |
//! | --- | --- | --- | --- |
//! | `variant` | choice | `breaker-bulkhead` | `shared-pool`, `breaker-bulkhead` |
//! | `core-payments` | quantity, `payments` | 10 | 0 to 20 |
//! | `core-gap` | quantity, `milliseconds` | 100 | 1 to 60,000; the first is sent at 0 |
//! | `wallet-payments` | quantity, `payments` | 3 | 0 to 10 |
//! | `wallet-at` | quantity, `milliseconds` | 300 | 0 to 60,000; when the first is sent |
//! | `wallet-gap` | quantity, `milliseconds` | 200 | 1 to 60,000 |
//! | `shared-slots` | quantity, `slots` | 3 | 1 to 8 |
//! | `core-slots` | quantity, `slots` | 2 | 1 to 8 |
//! | `wallet-slots` | quantity, `slots` | 1 | 1 to 8 |
//! | `call-timeout` | quantity, `milliseconds` | 320 | 1 to 600,000 |
//! | `deadline` | quantity, `milliseconds` | 150 | 1 to 600,000; app send to `paid` |
//! | `failures` | quantity, `failures` | 2 | 1 to 10; timeouts in a row that open the breaker |
//! | `open-for` | quantity, `milliseconds` | 200 | 1 to 600,000 |
//! | `probes` | quantity, `payments` | 1 | 1 to 5 |
//! | `app-latency` | quantity, `milliseconds` | 10 | 1 to 60,000; each way |
//! | `dependency-latency` | quantity, `milliseconds` | 20 | 1 to 60,000; each way |
//! | `amount` | money | 25.00 EUR | 1 to 10^12 minor units; EUR, PHP, JPY or KWD |
//!
//! # Faults
//!
//! - `dependency-slow` and `dependency-down` on `core-banking`. The lesson's scenario is
//!   `dependency-slow` with `at` 100, `for` 500 and `by` 2,000 milliseconds.
//! - `delay` on any edge.
//! - `policy-bypass` on `payments`: the breaker check fails open, so an open or half-open
//!   breaker lets calls through. The pools still apply. A bypassed call is not a probe and
//!   does not count for the breaker.
//!
//! # Invariants
//!
//! - `wallet-in-deadline` ("Payments that do not need core banking meet their deadline"):
//!   `measured` is the number of wallet payments not answered `paid` within `deadline`;
//!   `expected` is 0.
//! - `rejected-not-posted` ("No rejected payment is posted"): `measured` is the number of
//!   payments answered `rejected` that have a journal entry; `expected` is 0.
//!
//! # Markers
//!
//! | Marker | On |
//! | --- | --- |
//! | `start` | the first account payment sent |
//! | `wallet-start` | the first wallet payment sent |
//! | `pool-full` | the first time the shared pool or the core pool has no free slot |
//! | `wallet-queued` | a `marker` event on the shared pool: a wallet payment first waits for a slot |
//! | `wallet-paid` | the first `paid` reply for a wallet payment |
//! | `timeout` | the first call that times out |
//! | `deadline-missed` | a `marker` event on the app: a wallet payment first misses its deadline |
//! | `rejected-full` | the first reject because a pool is full |
//! | `breaker-open` | the breaker first opens |
//! | `rejected-open` | the first reject by the breaker |
//! | `half-open` | the breaker first becomes half open |
//! | `probe` | the first probe `debit` |
//! | `probe-failed` | the breaker opens again after a probe timeout |
//! | `breaker-closed` | the breaker closes again |
//! | `bypassed` | a `marker` event on the breaker: a call first passes because the check failed open |

use alloc::boxed::Box;
use alloc::collections::VecDeque;
use alloc::format;
use alloc::vec;
use alloc::vec::Vec;

use sim_core::engine::TimerId;
use sim_core::model::{Ctx, Message, Model, ParamKind, ParamSpec, Params, Status, actor, edge};
use sim_core::trace::{Actor, Annotations, Edge, Payload, PostEntryPayload, Side};
use sim_core::{
    ActorId, Duration, EdgeId, Error, FaultKind, Invariant, Money, MsgId, Next, Outcome, Slug, Text,
};

/// The model's id.
pub const ID: &str = "circuit-breaker";

/// `shared-pool` or `breaker-bulkhead`.
pub const VARIANT: &str = "variant";
/// Account payments, which need core banking.
pub const CORE_PAYMENTS: &str = "core-payments";
/// Time between account payments.
pub const CORE_GAP: &str = "core-gap";
/// Wallet payments, which do not need core banking.
pub const WALLET_PAYMENTS: &str = "wallet-payments";
/// When the first wallet payment is sent.
pub const WALLET_AT: &str = "wallet-at";
/// Time between wallet payments.
pub const WALLET_GAP: &str = "wallet-gap";
/// Slots of the shared pool.
pub const SHARED_SLOTS: &str = "shared-slots";
/// Slots of the core banking pool.
pub const CORE_SLOTS: &str = "core-slots";
/// Slots of the wallet pool.
pub const WALLET_SLOTS: &str = "wallet-slots";
/// How long the payments service waits for a dependency.
pub const CALL_TIMEOUT: &str = "call-timeout";
/// How long a wallet payment may take.
pub const DEADLINE: &str = "deadline";
/// Timeouts in a row that open the breaker.
pub const FAILURES: &str = "failures";
/// How long the breaker stays open.
pub const OPEN_FOR: &str = "open-for";
/// Probes a half-open breaker admits, and needs to close.
pub const PROBES: &str = "probes";
/// One-way latency between the app and the payments service.
pub const APP_LATENCY: &str = "app-latency";
/// One-way latency between the payments service and a dependency.
pub const DEPENDENCY_LATENCY: &str = "dependency-latency";
/// The amount of each payment.
pub const AMOUNT: &str = "amount";

/// The id of the "Payments that do not need core banking meet their deadline" invariant.
pub const WALLET_IN_DEADLINE: &str = "wallet-in-deadline";
/// The id of the "No rejected payment is posted" invariant.
pub const REJECTED_NOT_POSTED: &str = "rejected-not-posted";

/// Every marker the model records, each at most once per run.
pub const MARKERS: &[&str] = &[
    "start",
    "wallet-start",
    "pool-full",
    "wallet-queued",
    "wallet-paid",
    "timeout",
    "deadline-missed",
    "rejected-full",
    "breaker-open",
    "rejected-open",
    "half-open",
    "probe",
    "probe-failed",
    "breaker-closed",
    "bypassed",
];

const APP: &str = "app";
const PAYMENTS: &str = "payments";
const BREAKER: &str = "breaker";
const SHARED_POOL: &str = "shared-pool";
const CORE_POOL: &str = "core-pool";
const WALLET_POOL: &str = "wallet-pool";
const CORE: &str = "core-banking";
const WALLET: &str = "wallet";
const APP_TO_PAYMENTS: &str = "app-to-payments";
const PAYMENTS_TO_APP: &str = "payments-to-app";
const PAYMENTS_TO_CORE: &str = "payments-to-core";
const CORE_TO_PAYMENTS: &str = "core-to-payments";
const PAYMENTS_TO_WALLET: &str = "payments-to-wallet";
const WALLET_TO_PAYMENTS: &str = "wallet-to-payments";

const UNIT: &str = "payments";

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

const fn ms(name: &'static str, min: i128, max: i128, default: i128) -> ParamSpec {
    quantity(name, "milliseconds", min, max, default)
}

const PARAMS: &[ParamSpec] = &[
    ParamSpec {
        name: VARIANT,
        kind: ParamKind::Choice {
            options: &["shared-pool", "breaker-bulkhead"],
            default: "breaker-bulkhead",
        },
    },
    quantity(CORE_PAYMENTS, UNIT, 0, 20, 10),
    ms(CORE_GAP, 1, 60_000, 100),
    quantity(WALLET_PAYMENTS, UNIT, 0, 10, 3),
    ms(WALLET_AT, 0, 60_000, 300),
    ms(WALLET_GAP, 1, 60_000, 200),
    quantity(SHARED_SLOTS, "slots", 1, 8, 3),
    quantity(CORE_SLOTS, "slots", 1, 8, 2),
    quantity(WALLET_SLOTS, "slots", 1, 8, 1),
    ms(CALL_TIMEOUT, 1, 600_000, 320),
    ms(DEADLINE, 1, 600_000, 150),
    quantity(FAILURES, "failures", 1, 10, 2),
    ms(OPEN_FOR, 1, 600_000, 200),
    quantity(PROBES, UNIT, 1, 5, 1),
    ms(APP_LATENCY, 1, 60_000, 10),
    ms(DEPENDENCY_LATENCY, 1, 60_000, 20),
    ParamSpec {
        name: AMOUNT,
        kind: ParamKind::Money {
            currencies: &["EUR", "PHP", "JPY", "KWD"],
            min: 1,
            max: 1_000_000_000_000,
            default: 2_500,
        },
    },
];

const FAULTS: &[FaultKind] = &[
    FaultKind::DependencySlow,
    FaultKind::DependencyDown,
    FaultKind::Delay,
    FaultKind::PolicyBypass,
];

/// The circuit breaker and bulkhead model (lesson E1).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct CircuitBreaker;

/// Which design serves the payments.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Variant {
    /// One pool of slots for every payment (naive).
    SharedPool,
    /// One pool per dependency, and a breaker on core banking.
    BreakerBulkhead,
}

/// Which dependency a payment needs.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Class {
    /// An account payment: it needs core banking.
    Core,
    /// A wallet payment: it does not need core banking.
    Wallet,
}

/// What the payments service tells the app.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Answer {
    /// The dependency posted the payment.
    Paid,
    /// A definite reject: nothing was sent to a dependency.
    Rejected,
    /// The dependency did not answer in time: the outcome is unknown.
    Pending,
}

impl Answer {
    const fn op(self) -> &'static str {
        match self {
            Self::Paid => "paid",
            Self::Rejected => "rejected",
            Self::Pending => "pending",
        }
    }
}

/// The breaker's state.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Breaker {
    /// Calls go through.
    Closed,
    /// Account payments are refused.
    Open,
    /// Only probes go through.
    HalfOpen,
}

impl Breaker {
    const fn word(self) -> &'static str {
        match self {
            Self::Closed => "closed",
            Self::Open => "open",
            Self::HalfOpen => "half-open",
        }
    }
}

/// What travels on messages and timers. Each number is a payment's place in the list.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Msg {
    /// The app's timer: time to send the payment.
    Due(usize),
    /// The payment on its way to the payments service.
    Pay(usize),
    /// The call to the dependency.
    Debit(usize),
    /// The dependency's answer.
    Ok(usize),
    /// The payments service's answer to the app.
    Reply(usize, Answer),
    /// The payments service stops waiting for the dependency.
    CallTimeout(usize),
    /// The app's deadline for a wallet payment.
    Deadline(usize),
    /// The breaker's `open-for` ends; the number is the state it was set in.
    HalfOpen(u32),
}

/// One payment.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Payment {
    reference: Text,
    class: Class,
    answer: Option<Answer>,
    received: Option<Answer>,
    posted: bool,
    missed: bool,
    deadline_timer: Option<TimerId>,
    /// The call in progress: its message and its timeout.
    call: Option<(MsgId, TimerId)>,
    /// The breaker state the call was admitted in, if the breaker judges its outcome.
    judged: Option<u32>,
}

impl Payment {
    /// The payment's reference (`core-1`, `wallet-1`).
    #[must_use]
    pub fn reference(&self) -> &str {
        self.reference.as_str()
    }

    /// Which dependency it needs.
    #[must_use]
    pub const fn class(&self) -> Class {
        self.class
    }

    /// What the payments service answered, if it has.
    #[must_use]
    pub const fn answer(&self) -> Option<Answer> {
        self.answer
    }

    /// `true` once a dependency posted it.
    #[must_use]
    pub const fn posted(&self) -> bool {
        self.posted
    }

    /// `true` once it missed its deadline (wallet payments only).
    #[must_use]
    pub const fn missed_deadline(&self) -> bool {
        self.missed
    }
}

/// A pool of call slots.
#[derive(Clone, Debug, PartialEq, Eq)]
struct Pool {
    chip: Status,
    slots: u32,
    taken: u32,
    /// Payments waiting for a slot (`shared-pool` only).
    line: VecDeque<usize>,
}

impl Pool {
    fn new(id: &str, slots: u32) -> Result<Self, Error> {
        Ok(Self {
            chip: Status::new(ActorId::new(id)?, "in-use-0")?,
            slots,
            taken: 0,
            line: VecDeque::new(),
        })
    }

    fn set(
        &mut self,
        ctx: &mut Ctx<Msg>,
        taken: u32,
        annotations: Annotations,
    ) -> Result<(), Error> {
        self.taken = taken;
        self.chip
            .set(ctx, &format!("in-use-{taken}"), annotations)
            .map(|_| ())
    }
}

/// Everything the actors know.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    variant: Variant,
    amount: Money,
    app_latency: Duration,
    dependency_latency: Duration,
    call_timeout: Duration,
    deadline: Duration,
    open_for: Duration,
    failures: u32,
    probes: u32,
    payments: Vec<Payment>,
    /// The shared pool alone, or the core pool and the wallet pool.
    pools: Vec<Pool>,
    chip: Status,
    /// The last thing the payments service showed is a timeout.
    timed_out: bool,
    breaker: Breaker,
    /// Counts the breaker's state changes.
    generation: u32,
    failed: u32,
    probes_sent: u32,
    probes_ok: u32,
    entries: u32,
}

impl State {
    /// The design this run used.
    #[must_use]
    pub const fn variant(&self) -> Variant {
        self.variant
    }

    /// Every payment: the account payments first, each class in the order sent.
    #[must_use]
    pub fn payments(&self) -> &[Payment] {
        &self.payments
    }

    /// The breaker's state. It stays `Closed` in `shared-pool`.
    #[must_use]
    pub const fn breaker(&self) -> Breaker {
        self.breaker
    }

    /// Wallet payments not answered `paid` within their deadline.
    #[must_use]
    pub fn missed_deadlines(&self) -> usize {
        self.payments.iter().filter(|p| p.missed).count()
    }

    /// Payments answered `rejected` that a dependency posted.
    #[must_use]
    pub fn rejected_and_posted(&self) -> usize {
        self.payments
            .iter()
            .filter(|p| p.posted && p.answer == Some(Answer::Rejected))
            .count()
    }

    fn payment(&self, i: usize) -> Result<&Payment, Error> {
        self.payments.get(i).ok_or(Error::UnknownRow)
    }

    fn payment_mut(&mut self, i: usize) -> Result<&mut Payment, Error> {
        self.payments.get_mut(i).ok_or(Error::UnknownRow)
    }

    /// The pool that serves `class`.
    fn pool_of(&self, class: Class) -> usize {
        usize::from(self.variant == Variant::BreakerBulkhead && class == Class::Wallet)
    }

    fn pool_mut(&mut self, n: usize) -> Result<&mut Pool, Error> {
        self.pools.get_mut(n).ok_or(Error::UnknownActor)
    }
}

/// One of the two invariants, as a count of payments that should be zero.
struct Promise {
    id: Slug,
    deadline: bool,
}

impl Invariant<State> for Promise {
    fn id(&self) -> &Slug {
        &self.id
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let measured = if self.deadline {
            state.missed_deadlines()
        } else {
            state.rejected_and_posted()
        };
        let measured = i128::try_from(measured).map_err(|_| Error::AmountOverflow)?;
        Outcome::quantity(measured, 0, Slug::new(UNIT)?)
    }
}

fn number(params: &Params, name: &str) -> Result<u32, Error> {
    u32::try_from(params.quantity(name)?).map_err(|_| Error::AmountOverflow)
}

fn variant_of(params: &Params) -> Result<Variant, Error> {
    Ok(match params.choice(VARIANT)? {
        "shared-pool" => Variant::SharedPool,
        _ => Variant::BreakerBulkhead,
    })
}

fn message(edge: &str, op: &str, data: Msg, reference: Text) -> Result<Message<Msg>, Error> {
    Ok(Message::new(EdgeId::new(edge)?, Slug::new(op)?, data).reference(reference))
}

impl CircuitBreaker {
    /// The state before anything happens, from the parameters.
    fn state(params: &Params) -> Result<State, Error> {
        let variant = variant_of(params)?;
        let mut payments = Vec::new();
        for (class, prefix, name) in [
            (Class::Core, "core", CORE_PAYMENTS),
            (Class::Wallet, "wallet", WALLET_PAYMENTS),
        ] {
            for n in 1..=number(params, name)? {
                payments.push(Payment {
                    reference: Text::new(&format!("{prefix}-{n}"))?,
                    class,
                    answer: None,
                    received: None,
                    posted: false,
                    missed: false,
                    deadline_timer: None,
                    call: None,
                    judged: None,
                });
            }
        }
        let pools = match variant {
            Variant::SharedPool => vec![Pool::new(SHARED_POOL, number(params, SHARED_SLOTS)?)?],
            Variant::BreakerBulkhead => vec![
                Pool::new(CORE_POOL, number(params, CORE_SLOTS)?)?,
                Pool::new(WALLET_POOL, number(params, WALLET_SLOTS)?)?,
            ],
        };
        Ok(State {
            variant,
            amount: params.money(AMOUNT)?,
            app_latency: params.duration(APP_LATENCY)?,
            dependency_latency: params.duration(DEPENDENCY_LATENCY)?,
            call_timeout: params.duration(CALL_TIMEOUT)?,
            deadline: params.duration(DEADLINE)?,
            open_for: params.duration(OPEN_FOR)?,
            failures: number(params, FAILURES)?,
            probes: number(params, PROBES)?,
            payments,
            pools,
            chip: Status::new(ActorId::new(BREAKER)?, "idle")?,
            timed_out: false,
            breaker: Breaker::Closed,
            generation: 0,
            failed: 0,
            probes_sent: 0,
            probes_ok: 0,
            entries: 0,
        })
    }

    /// Sets one timer for every payment the app will send.
    fn schedule(state: &State, params: &Params, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let core_gap = params.duration(CORE_GAP)?.as_millis();
        let wallet_at = params.duration(WALLET_AT)?.as_millis();
        let wallet_gap = params.duration(WALLET_GAP)?.as_millis();
        let (mut core, mut wallet) = (0_u64, 0_u64);
        for (i, payment) in state.payments.iter().enumerate() {
            let (start, gap, sent) = match payment.class {
                Class::Core => (0, core_gap, &mut core),
                Class::Wallet => (wallet_at, wallet_gap, &mut wallet),
            };
            let after = gap
                .checked_mul(*sent)
                .and_then(|d| d.checked_add(start))
                .ok_or(Error::TimeOverflow)?;
            *sent = sent.checked_add(1).ok_or(Error::CounterOverflow)?;
            ctx.set_timer(
                ActorId::new(APP)?,
                Duration::from_millis(after)?,
                Msg::Due(i),
            )?;
        }
        Ok(())
    }

    /// The app sends payment `i`, and starts the deadline of a wallet payment.
    fn send(state: &mut State, ctx: &mut Ctx<Msg>, i: usize) -> Result<(), Error> {
        let payment = state.payment(i)?;
        let (class, reference) = (payment.class, payment.reference.clone());
        let marker = ctx.marker(match class {
            Class::Core => "start",
            Class::Wallet => "wallet-start",
        })?;
        ctx.send(
            message(APP_TO_PAYMENTS, "pay", Msg::Pay(i), reference)?
                .latency(state.app_latency)
                .amount(state.amount)
                .on_send(marker),
        )?;
        if class == Class::Wallet {
            let timer = ctx.set_timer(ActorId::new(APP)?, state.deadline, Msg::Deadline(i))?;
            state.payment_mut(i)?.deadline_timer = Some(timer);
        }
        Ok(())
    }

    /// The payments service takes payment `i`: the breaker, then the pool.
    fn admit(state: &mut State, ctx: &mut Ctx<Msg>, i: usize) -> Result<(), Error> {
        let class = state.payment(i)?.class;
        let guarded = state.variant == Variant::BreakerBulkhead && class == Class::Core;
        let bypassed = guarded && ctx.policy_bypassed(&ActorId::new(PAYMENTS)?);
        let refuses = match state.breaker {
            Breaker::Closed => false,
            Breaker::Open => true,
            Breaker::HalfOpen => state.probes_sent >= state.probes,
        };
        if guarded && refuses && !bypassed {
            let marker = ctx.marker("rejected-open")?;
            return Self::answer(state, ctx, i, Answer::Rejected, marker);
        }
        let n = state.pool_of(class);
        let bulkhead = state.variant == Variant::BreakerBulkhead;
        let pool = state.pool_mut(n)?;
        if pool.taken >= pool.slots {
            if bulkhead {
                let marker = ctx.marker("rejected-full")?;
                return Self::answer(state, ctx, i, Answer::Rejected, marker);
            }
            pool.line.push_back(i);
            if class == Class::Wallet {
                let actor = pool.chip.actor().clone();
                ctx.record_marker(Some(actor), "wallet-queued")?;
            }
            return Ok(());
        }
        if bypassed && state.breaker != Breaker::Closed {
            ctx.record_marker(Some(state.chip.actor().clone()), "bypassed")?;
        }
        Self::call(state, ctx, i, bypassed)
    }

    /// Takes a slot and calls the dependency of payment `i`.
    fn call(state: &mut State, ctx: &mut Ctx<Msg>, i: usize, bypassed: bool) -> Result<(), Error> {
        let payment = state.payment(i)?;
        let (class, reference) = (payment.class, payment.reference.clone());
        let guarded = state.variant == Variant::BreakerBulkhead && class == Class::Core;
        let probe = guarded && !bypassed && state.breaker == Breaker::HalfOpen;
        let judged = guarded && (probe || state.breaker == Breaker::Closed);
        let n = state.pool_of(class);
        let pool = state.pool_mut(n)?;
        let taken = pool.taken.checked_add(1).ok_or(Error::CounterOverflow)?;
        let full = if n == 0 && taken == pool.slots {
            ctx.marker("pool-full")?
        } else {
            Annotations::NONE
        };
        pool.set(ctx, taken, full)?;
        let marker = if probe {
            state.probes_sent = state
                .probes_sent
                .checked_add(1)
                .ok_or(Error::CounterOverflow)?;
            ctx.marker("probe")?
        } else {
            Annotations::NONE
        };
        let edge = match class {
            Class::Core => PAYMENTS_TO_CORE,
            Class::Wallet => PAYMENTS_TO_WALLET,
        };
        let msg = ctx.send(
            message(edge, "debit", Msg::Debit(i), reference)?
                .latency(state.dependency_latency)
                .amount(state.amount)
                .on_send(marker),
        )?;
        let timer = ctx.set_timer(
            ActorId::new(PAYMENTS)?,
            state.call_timeout,
            Msg::CallTimeout(i),
        )?;
        let generation = state.generation;
        let payment = state.payment_mut(i)?;
        payment.call = Some((msg, timer));
        payment.judged = judged.then_some(generation);
        Ok(())
    }

    /// A dependency posts payment `i` and answers.
    fn post(state: &mut State, ctx: &mut Ctx<Msg>, i: usize) -> Result<(), Error> {
        let payment = state.payment(i)?;
        let (class, reference) = (payment.class, payment.reference.clone());
        let (dependency, back, debit, credit) = match class {
            Class::Core => (CORE, CORE_TO_PAYMENTS, "customer", "merchant"),
            Class::Wallet => (WALLET, WALLET_TO_PAYMENTS, "wallet-payer", "wallet-payee"),
        };
        // One entry counter for both books, so no two entries of a run share an id.
        state.entries = state.entries.checked_add(1).ok_or(Error::CounterOverflow)?;
        let entry = Slug::new(&format!("e{}", state.entries))?;
        let group = Slug::new(&format!("entry-{entry}"))?;
        for (account, side) in [(debit, Side::Dr), (credit, Side::Cr)] {
            ctx.record(
                Some(ActorId::new(dependency)?),
                Annotations::concurrent(group.clone()),
                Payload::PostEntry(PostEntryPayload {
                    entry: entry.clone(),
                    transfer: reference.clone(),
                    account: Slug::new(account)?,
                    side,
                    amount: state.amount.to_wire(),
                }),
            )?;
        }
        state.payment_mut(i)?.posted = true;
        ctx.send(message(back, "ok", Msg::Ok(i), reference)?.latency(state.dependency_latency))?;
        Ok(())
    }

    /// The dependency answered. After a timeout the answer changes no payment.
    fn answered(state: &mut State, ctx: &mut Ctx<Msg>, i: usize) -> Result<(), Error> {
        let Some((_, timer)) = state.payment_mut(i)?.call.take() else {
            return Self::up(state, ctx);
        };
        ctx.cancel_timer(timer)?;
        Self::succeeded(state, ctx, i)?;
        let marker = match state.payment(i)?.class {
            Class::Wallet => ctx.marker("wallet-paid")?,
            Class::Core => Annotations::NONE,
        };
        Self::answer(state, ctx, i, Answer::Paid, marker)?;
        Self::release(state, ctx, i)
    }

    /// The payments service stops waiting: the outcome is unknown.
    fn timed_out(state: &mut State, ctx: &mut Ctx<Msg>, i: usize) -> Result<(), Error> {
        let Some((msg, _)) = state.payment_mut(i)?.call.take() else {
            return Ok(());
        };
        let marker = ctx.marker("timeout")?;
        ctx.timeout(&ActorId::new(PAYMENTS)?, &msg, state.call_timeout, marker)?;
        state.timed_out = true;
        Self::failed(state, ctx, i)?;
        Self::answer(state, ctx, i, Answer::Pending, Annotations::NONE)?;
        Self::release(state, ctx, i)
    }

    /// Gives back the slot of payment `i`, and starts the next payment in line.
    fn release(state: &mut State, ctx: &mut Ctx<Msg>, i: usize) -> Result<(), Error> {
        let n = state.pool_of(state.payment(i)?.class);
        let pool = state.pool_mut(n)?;
        let taken = pool.taken.checked_sub(1).ok_or(Error::CounterOverflow)?;
        pool.set(ctx, taken, Annotations::NONE)?;
        match pool.line.pop_front() {
            Some(next) => Self::call(state, ctx, next, false),
            None => Ok(()),
        }
    }

    /// `true` if the breaker judges the call of payment `i`: it was admitted in the state
    /// the breaker is still in.
    fn judges(state: &State, i: usize) -> Result<bool, Error> {
        Ok(state.payment(i)?.judged == Some(state.generation))
    }

    fn succeeded(state: &mut State, ctx: &mut Ctx<Msg>, i: usize) -> Result<(), Error> {
        if !Self::judges(state, i)? {
            return Ok(());
        }
        if state.breaker == Breaker::Closed {
            state.failed = 0;
            return Ok(());
        }
        state.probes_ok = state
            .probes_ok
            .checked_add(1)
            .ok_or(Error::CounterOverflow)?;
        if state.probes_ok >= state.probes {
            let marker = ctx.marker("breaker-closed")?;
            Self::turn(state, ctx, Breaker::Closed, marker)?;
        }
        Ok(())
    }

    fn failed(state: &mut State, ctx: &mut Ctx<Msg>, i: usize) -> Result<(), Error> {
        if !Self::judges(state, i)? {
            return Ok(());
        }
        let marker = if state.breaker == Breaker::Closed {
            state.failed = state.failed.checked_add(1).ok_or(Error::CounterOverflow)?;
            if state.failed < state.failures {
                return Ok(());
            }
            ctx.marker("breaker-open")?
        } else {
            ctx.marker("probe-failed")?
        };
        Self::turn(state, ctx, Breaker::Open, marker)?;
        ctx.set_timer(
            state.chip.actor().clone(),
            state.open_for,
            Msg::HalfOpen(state.generation),
        )?;
        Ok(())
    }

    /// Moves the breaker to `to` and clears its counts.
    fn turn(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        to: Breaker,
        annotations: Annotations,
    ) -> Result<(), Error> {
        state.breaker = to;
        state.generation = state
            .generation
            .checked_add(1)
            .ok_or(Error::CounterOverflow)?;
        state.failed = 0;
        state.probes_sent = 0;
        state.probes_ok = 0;
        state.chip.set(ctx, to.word(), annotations).map(|_| ())
    }

    /// The payments service answers the app.
    fn answer(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        i: usize,
        answer: Answer,
        annotations: Annotations,
    ) -> Result<(), Error> {
        let payment = state.payment_mut(i)?;
        payment.answer = Some(answer);
        let reference = payment.reference.clone();
        ctx.send(
            message(
                PAYMENTS_TO_APP,
                answer.op(),
                Msg::Reply(i, answer),
                reference,
            )?
            .latency(state.app_latency)
            .on_send(annotations),
        )?;
        match answer {
            Answer::Paid | Answer::Rejected => Self::up(state, ctx),
            Answer::Pending => Ok(()),
        }
    }

    /// The payments service leaves the `timeout` state, if it is in it.
    fn up(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        if core::mem::take(&mut state.timed_out) {
            ctx.state(&ActorId::new(PAYMENTS)?, "timeout", "up", Annotations::NONE)?;
        }
        Ok(())
    }

    /// The app receives an answer. Only `paid` in time keeps a wallet payment's deadline.
    fn receive(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        i: usize,
        answer: Answer,
    ) -> Result<(), Error> {
        let payment = state.payment_mut(i)?;
        payment.received = Some(answer);
        let timer = payment.deadline_timer.take();
        if let Some(timer) = timer {
            ctx.cancel_timer(timer)?;
            if answer != Answer::Paid {
                Self::miss(state, ctx, i)?;
            }
        }
        Ok(())
    }

    fn miss(state: &mut State, ctx: &mut Ctx<Msg>, i: usize) -> Result<(), Error> {
        state.payment_mut(i)?.missed = true;
        ctx.record_marker(Some(ActorId::new(APP)?), "deadline-missed")?;
        Ok(())
    }
}

impl Model for CircuitBreaker {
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
        let mut actors = vec![actor(APP, "client")?, actor(PAYMENTS, "service")?];
        match variant_of(params)? {
            Variant::SharedPool => actors.push(actor(SHARED_POOL, "service")?),
            Variant::BreakerBulkhead => {
                for id in [BREAKER, CORE_POOL, WALLET_POOL] {
                    actors.push(actor(id, "service")?);
                }
            }
        }
        actors.push(actor(CORE, "external")?);
        actors.push(actor(WALLET, "service")?);
        Ok(actors)
    }

    fn edges(&self, _: &Params) -> Result<Vec<Edge>, Error> {
        Ok(vec![
            edge(APP_TO_PAYMENTS, APP, PAYMENTS)?,
            edge(PAYMENTS_TO_APP, PAYMENTS, APP)?,
            edge(PAYMENTS_TO_CORE, PAYMENTS, CORE)?,
            edge(CORE_TO_PAYMENTS, CORE, PAYMENTS)?,
            edge(PAYMENTS_TO_WALLET, PAYMENTS, WALLET)?,
            edge(WALLET_TO_PAYMENTS, WALLET, PAYMENTS)?,
        ])
    }

    fn invariants(&self, _: &Params) -> Result<Vec<Box<dyn Invariant<State>>>, Error> {
        Ok(vec![
            Box::new(Promise {
                id: Slug::new(WALLET_IN_DEADLINE)?,
                deadline: true,
            }),
            Box::new(Promise {
                id: Slug::new(REJECTED_NOT_POSTED)?,
                deadline: false,
            }),
        ])
    }

    fn init(&self, params: &Params, ctx: &mut Ctx<Msg>) -> Result<State, Error> {
        let mut state = Self::state(params)?;
        if state.variant == Variant::BreakerBulkhead {
            let closed = state.breaker.word();
            state.chip.set(ctx, closed, Annotations::NONE)?;
        }
        Self::schedule(&state, params, ctx)?;
        Ok(state)
    }

    fn handle(&self, state: &mut State, next: Next<Msg>, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        match next {
            Next::Woke(w) => match w.data {
                Msg::Due(i) => Self::send(state, ctx, i),
                Msg::CallTimeout(i) => Self::timed_out(state, ctx, i),
                Msg::Deadline(i) => {
                    state.payment_mut(i)?.deadline_timer = None;
                    Self::miss(state, ctx, i)
                }
                Msg::HalfOpen(generation) if generation == state.generation => {
                    let marker = ctx.marker("half-open")?;
                    Self::turn(state, ctx, Breaker::HalfOpen, marker)
                }
                _ => Ok(()),
            },
            Next::Delivered(d) => match d.data {
                Msg::Pay(i) => Self::admit(state, ctx, i),
                Msg::Debit(i) => Self::post(state, ctx, i),
                Msg::Ok(i) => Self::answered(state, ctx, i),
                Msg::Reply(i, answer) => Self::receive(state, ctx, i, answer),
                _ => Ok(()),
            },
            // None of `inject-message`, `concurrent-pair` or the rail faults.
            _ => Ok(()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{Answer, CircuitBreaker, PARAMS, Promise, State};
    use sim_core::model::Params;
    use sim_core::trace::{Fields, InvariantStatus};
    use sim_core::{Error, Invariant, Slug};

    /// No run of the model can break "No rejected payment is posted", so the check itself is
    /// tested on a state made to break it.
    #[test]
    fn a_rejected_payment_with_an_entry_breaks_the_invariant() -> Result<(), Error> {
        let params = Params::resolve(PARAMS, &Fields::new()).map_err(|_| Error::UnknownRow)?;
        let mut state: State = CircuitBreaker::state(&params)?;
        let check = Promise {
            id: Slug::new(super::REJECTED_NOT_POSTED)?,
            deadline: false,
        };
        let payment = state.payment_mut(0)?;
        payment.answer = Some(Answer::Rejected);
        assert_eq!(check.check(&state)?.status(), InvariantStatus::Holds);
        state.payment_mut(0)?.posted = true;
        assert_eq!(check.check(&state)?.status(), InvariantStatus::Violated);
        Ok(())
    }
}
