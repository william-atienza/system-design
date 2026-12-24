//! Active-passive disaster recovery (P1-36, lesson G3): what a bank loses when a region fails, how
//! long the payments stop, and why the old primary must be fenced.
//!
//! # The model
//!
//! The app sends `payments` payments, one every `gap`. All of them debit one account. The payment
//! router is three actors:
//!
//! - The **forwarder** sends each payment to the region in its table `routes`: region A at the
//!   start. It never picks a new region. With no answer, it reports the failure to the controller.
//! - The **failover controller** does the failover.
//! - The **lease store** keeps the epoch: a number that goes up by 1 at each failover.
//!
//! Region A, the primary, writes a row and answers at once. It sends a copy of the row to region B
//! `copy-lag` later. Region B is the standby.
//!
//! The `variant` parameter picks what a failover does with region A:
//!
//! - **`unfenced`** (naive): the controller makes region B the primary. Region A is not told, so it
//!   still takes a write that arrives late. Then two primaries debit one balance.
//! - **`fenced`** (the fix, default): the controller first fences region A, then makes region B the
//!   primary. Region A refuses each write of the old epoch. When region A is up again, it sends
//!   region B the rows that region B does not have.
//!
//! # The two numbers
//!
//! - The recovery point objective (RPO) is the most data, as a time, that the bank accepts to
//!   lose. The copies are late by `copy-lag` plus one `region-latency`, so a failover can lose the
//!   payments of that time. The two designs are equal here: a fence does not prevent this loss.
//!   After the failover, only region A has these payments.
//! - The recovery time objective (RTO) is the longest time that the bank accepts with no payments.
//!   It includes the wait of the forwarder (`failover-after`) and the next send of the app.
//!
//! # The failover
//!
//! 1. The forwarder waits `failover-after` for the answer to each `post`. It cannot see why there is
//!    no answer: region A can be down, or only slow.
//! 2. With no answer, it records a `timeout` and sends `fail` to the controller. If region B is
//!    down, no failover can start: the forwarder waits again, at most [`MAX_LOOKS`] times.
//! 3. The controller sets epoch 2 in the lease store. In `fenced`, it sends `deny` to region A.
//! 4. The controller sends `lead` to region B when region A cannot write: region A has `deny`, or its
//!    lease ended. Region B is the primary, and the forwarder has the new row in `routes`.
//! 5. The controller looks at the two regions each `failover-after`, at most [`MAX_LOOKS`] times.
//!    It sends a lost `lead` again, and a lost `deny` when region A is up. Then region A sends each
//!    row with no `ack` as a `late` copy. Region B has one row for each reference, so a second copy
//!    changes nothing.
//!
//! The control messages take 0 ms, so with no fault the failover is complete at the time of the
//! timeout. The fence is an epoch check in region A: a late `post` has the old epoch, and the late
//! reply is `no`. The fenced forwarder ignores an `ok` that comes from region A after the failover,
//! and the app sends that payment again.
//!
//! The lease is the right of region A to be the primary. Region A renews it all the time while it is
//! up. It ends [`LEASE_MS`] after region A goes down, and the lease store gives no new lease for
//! epoch 1 after the failover starts. So a region A that is up again with no lease takes no write.
//! In `fenced`, a `lead` with no `deny` waits for that end. In the scenarios of the lesson, the lease
//! ends before the timeout, so the wait is 0.
//!
//! What the model leaves out: a real controller waits for the reply to `deny`. The new route, the
//! renewals and the write to the lease store are network calls. The model shows no message for them.
//!
//! There is one failover in a run. Region A does not become the primary again.
//!
//! # The copies
//!
//! Region A sends a `copy` again after `retry-after` with no `ack`. The wait doubles each time.
//! After [`MAX_SENDS`] sends it stops. The next new row on region A starts it again. After the
//! failover, region B refuses each `copy`, and region A sends no more of them.
//!
//! # Actors and edges
//!
//! | Actor | Kind | Role |
//! | --- | --- | --- |
//! | `app` | `client` | The customer app |
//! | `forwarder` | `service` | Sends each payment to one region; table `routes` |
//! | `controller` | `service` | Does the failover |
//! | `lease-store` | `service` | Keeps the epoch. It has no table, so it draws as a node |
//! | `region-a` | `store` | The first primary; table `payments` |
//! | `region-b` | `store` | The standby; table `payments` |
//!
//! | Edge | From | To | Carries |
//! | --- | --- | --- | --- |
//! | `app-to-forwarder` | `app` | `forwarder` | `pay` |
//! | `forwarder-to-app` | `forwarder` | `app` | `paid` |
//! | `forwarder-to-region-a` | `forwarder` | `region-a` | `post` |
//! | `region-a-to-forwarder` | `region-a` | `forwarder` | `ok`, or `no` from a fenced region |
//! | `forwarder-to-region-b` | `forwarder` | `region-b` | `post`, after the failover |
//! | `region-b-to-forwarder` | `region-b` | `forwarder` | `ok`, after the failover |
//! | `region-a-to-region-b` | `region-a` | `region-b` | `copy`, `late` |
//! | `region-b-to-region-a` | `region-b` | `region-a` | `ack` |
//! | `forwarder-to-controller` | `forwarder` | `controller` | `fail` |
//! | `controller-to-region-a` | `controller` | `region-a` | `deny`, in the fix |
//! | `controller-to-region-b` | `controller` | `region-b` | `lead` |
//!
//! Payment `n` has the reference `pay-n`. When a `pay`, `copy` or `late` goes out again, its
//! `attempt` is above 1. The control messages have ids of their own (`c1`, `c2`). A repeated `post` writes nothing and gets the same answer. Each `payments`
//! row stands for one balanced journal entry (lesson B2). The model does not show the entry.
//!
//! # State words and tables
//!
//! - `app`: `idle`, `waiting`, then `done` when each payment has an answer. It changes to `unknown`
//!   when a payment has no answer at `answer-limit` (lesson A2). It can change to `done` later.
//! - `forwarder`: a `timeout` event just before the failover. It is `up` again at the next `pay`.
//! - `lease-store`: `epoch-1`, then `epoch-2` at the failover.
//! - `region-a`: `fenced` in the fix. A region that is down shows it when it is up again.
//! - `region-b`: `standby`, then `primary` after the failover.
//! - `routes` rows, on the forwarder: one row, key `all`; `region` and `epoch`.
//! - `payments` rows: key the reference; `status` (`posted`), `amount` and `balance`. `balance` is
//!   the balance of the account in that region after the row. The regions do not refuse a payment
//!   for a low balance: lesson G4 has that check.
//!
//! # Parameters
//!
//! | Name | Kind | Default | Bounds |
//! | --- | --- | --- | --- |
//! | `variant` | choice | `fenced` | `unfenced`, `fenced` |
//! | `payments` | quantity, `payments` | 3 | 1 to 4 |
//! | `gap` | quantity, `milliseconds` | 250 | 1 to 60,000 |
//! | `opening` | money | 500.00 EUR | 1 to 10^12 minor units; EUR, PHP, JPY or KWD |
//! | `amount` | money | 120.00 EUR | 1 to 10^12 minor units; the currency of `opening` |
//! | `latency` | quantity, `milliseconds` | 20 | 1 to 60,000; each edge of the forwarder |
//! | `region-latency` | quantity, `milliseconds` | 40 | 1 to 60,000; between the regions |
//! | `copy-lag` | quantity, `milliseconds` | 300 | 1 to 60,000 |
//! | `retry-after` | quantity, `milliseconds` | 400 | 1 to 60,000; `pay`, `copy` and `late` |
//! | `failover-after` | quantity, `milliseconds` | 200 | 1 to 60,000 |
//! | `answer-limit` | quantity, `milliseconds` | 1,500 | 1 to 60,000 |
//! | `rpo` | quantity, `milliseconds` | 400 | 1 to 60,000 |
//! | `rto` | quantity, `milliseconds` | 500 | 1 to 60,000 |
//!
//! The app sends a payment again after `retry-after`, and the wait doubles each time. It stops at
//! `answer-limit`, or after [`MAX_SENDS`] sends. A later answer still counts.
//!
//! # Faults
//!
//! `crash-before-commit`, `crash-after-commit`, `dependency-slow`, `dependency-down`, `partition`,
//! `drop`, `delay` and `duplicate`. A crash fault takes effect on `region-a` only. Its `nth` counts
//! the new rows of region A.
//!
//! The faults that teach:
//!
//! | Fault | `unfenced` | `fenced` |
//! | --- | --- | --- |
//! | `crash-before-commit` on `region-a`, `nth` 3 | `pay-2` has an answer and is lost | the same, until region A is up again |
//! | `delay` on `forwarder-to-region-a`, `nth` 2, by 300 ms | the two regions debit the balance | region A refuses the write |
//!
//! # Invariants
//!
//! - `paid-payment-kept` ("Each payment with an answer is in the primary"): `measured` is the money
//!   of the payments that have an answer in the app and a row in the current primary. `expected` is
//!   the money of all the payments that have an answer. A negative discrepancy is the lost money.
//! - `loss-within-rpo` ("The lost data is within the RPO"): `measured` is the time from the row of
//!   the oldest lost payment to the failure, or 0; it must be at most `rpo`. A payment that region
//!   A takes after the failure counts as 0: the RPO does not measure a second primary.
//! - `back-within-rto` ("The payments start again within the RTO"): `measured` is the time from the
//!   failure to the first new row on region B; it must be at most `rto`. Before that row, the model
//!   measures it at the failover and at each `answer-limit`.
//!
//! The failure is the crash of region A. With no crash, it is the `post` that got no answer. It
//! ends when region A answers again before a failover.
//!
//! # Markers
//!
//! | Marker | On |
//! | --- | --- |
//! | `start` | the app's first `pay` |
//! | `posted` | the first row on region A |
//! | `paid` | the first `paid` that the forwarder sends |
//! | `copied` | the first row on region B that comes from a `copy` |
//! | `region-crashed` | a scene `marker` after the crash of region A |
//! | `router-timeout` | the `timeout` of the forwarder that starts the failover |
//! | `fenced` | the change of region A to `fenced` |
//! | `lead-sent` | the first `lead` |
//! | `promoted` | the change of region B to `primary` |
//! | `payment-lost` | a scene `marker` when a payment with an answer is not in the current primary |
//! | `pay-retried` | the first `pay` with an `attempt` above 1 |
//! | `service-back` | the first new payment on region B |
//! | `old-primary-wrote` | the first row on region A after the failover |
//! | `write-refused` | the first `no` of the fenced region A |
//! | `late-sent` | the first `late` |
//! | `recovered` | the first row on region B that comes from a `late` |
//! | `answer-late` | the app's first change to `unknown` |
//! | `done` | the app's change to `done` |

use alloc::boxed::Box;
use alloc::collections::BTreeSet;
use alloc::format;
use alloc::string::String;
use alloc::vec;
use alloc::vec::Vec;

use sim_core::fault::CrashPoint;
use sim_core::model::{
    Ctx, Message, Model, ParamKind, ParamSpec, Params, Status, Table, actor, edge,
};
use sim_core::trace::{Actor, Annotations, Edge, Fields, Value};
use sim_core::{
    ActorId, Duration, EdgeId, Error, FaultKind, Invariant, Money, MsgId, Next, Outcome, Slug,
    Text, Time,
};

/// The model's id.
pub const ID: &str = "dr-active-passive";

/// `unfenced` or `fenced`.
pub const VARIANT: &str = "variant";
/// How many payments the app sends.
pub const PAYMENTS: &str = "payments";
/// Time between two payments.
pub const GAP: &str = "gap";
/// The balance of the account at the start.
pub const OPENING: &str = "opening";
/// The amount of each payment.
pub const AMOUNT: &str = "amount";
/// One-way latency of each edge between the forwarder and the app or a region.
pub const LATENCY: &str = "latency";
/// One-way latency between the two regions.
pub const REGION_LATENCY: &str = "region-latency";
/// Time from a row on region A to its copy.
pub const COPY_LAG: &str = "copy-lag";
/// First wait before a `pay` or a copy goes out again.
pub const RETRY_AFTER: &str = "retry-after";
/// How long the forwarder waits for the answer to a `post` before it does the failover.
pub const FAILOVER_AFTER: &str = "failover-after";
/// The longest time that a customer waits for an answer.
pub const ANSWER_LIMIT: &str = "answer-limit";
/// The recovery point objective.
pub const RPO: &str = "rpo";
/// The recovery time objective.
pub const RTO: &str = "rto";

/// The id of the "Each payment with an answer is in the primary" invariant.
pub const PAID_PAYMENT_KEPT: &str = "paid-payment-kept";
/// The id of the "The lost data is within the RPO" invariant.
pub const LOSS_WITHIN_RPO: &str = "loss-within-rpo";
/// The id of the "The payments start again within the RTO" invariant.
pub const BACK_WITHIN_RTO: &str = "back-within-rto";

/// The most sends of one `pay`, and of one copy without a new reason to send it.
pub const MAX_SENDS: u16 = 4;
/// How long the lease of region A continues after its last renewal, in ms. It is shorter than the
/// default `failover-after`.
pub const LEASE_MS: u64 = 150;
/// How often the forwarder or the controller looks at a region that is down.
pub const MAX_LOOKS: u16 = 10;

/// Every marker the model records, each at most once per run.
pub const MARKERS: &[&str] = &[
    "start",
    "posted",
    "paid",
    "copied",
    "region-crashed",
    "router-timeout",
    "fenced",
    "lead-sent",
    "promoted",
    "payment-lost",
    "pay-retried",
    "service-back",
    "old-primary-wrote",
    "write-refused",
    "late-sent",
    "recovered",
    "answer-late",
    "done",
];

pub(crate) const APP: &str = "app";
pub(crate) const FORWARDER: &str = "forwarder";
const CONTROLLER: &str = "controller";
const LEASE_STORE: &str = "lease-store";
pub(crate) const REGION_A: &str = "region-a";
pub(crate) const REGION_B: &str = "region-b";

pub(crate) const APP_TO_FORWARDER: &str = "app-to-forwarder";
pub(crate) const FORWARDER_TO_APP: &str = "forwarder-to-app";
pub(crate) const FORWARDER_TO_REGION_A: &str = "forwarder-to-region-a";
pub(crate) const REGION_A_TO_FORWARDER: &str = "region-a-to-forwarder";
pub(crate) const FORWARDER_TO_REGION_B: &str = "forwarder-to-region-b";
pub(crate) const REGION_B_TO_FORWARDER: &str = "region-b-to-forwarder";
pub(crate) const REGION_A_TO_REGION_B: &str = "region-a-to-region-b";
pub(crate) const REGION_B_TO_REGION_A: &str = "region-b-to-region-a";

const FORWARDER_TO_CONTROLLER: &str = "forwarder-to-controller";
const CONTROLLER_TO_REGION_A: &str = "controller-to-region-a";
const CONTROLLER_TO_REGION_B: &str = "controller-to-region-b";

const EPOCH_1: &str = "epoch-1";
const EPOCH_2: &str = "epoch-2";

/// The table of the forwarder.
pub(crate) const ROUTES: &str = "routes";
/// The key of its one row, when all the accounts have one route.
pub(crate) const ALL: &str = "all";

/// The edges of the request path: the id, `from` and `to`.
const REQUEST_EDGES: [(&str, &str, &str); 8] = [
    (APP_TO_FORWARDER, APP, FORWARDER),
    (FORWARDER_TO_APP, FORWARDER, APP),
    (FORWARDER_TO_REGION_A, FORWARDER, REGION_A),
    (REGION_A_TO_FORWARDER, REGION_A, FORWARDER),
    (FORWARDER_TO_REGION_B, FORWARDER, REGION_B),
    (REGION_B_TO_FORWARDER, REGION_B, FORWARDER),
    (REGION_A_TO_REGION_B, REGION_A, REGION_B),
    (REGION_B_TO_REGION_A, REGION_B, REGION_A),
];

/// The edges of the control path.
const CONTROL_EDGES: [(&str, &str, &str); 3] = [
    (FORWARDER_TO_CONTROLLER, FORWARDER, CONTROLLER),
    (CONTROLLER_TO_REGION_A, CONTROLLER, REGION_A),
    (CONTROLLER_TO_REGION_B, CONTROLLER, REGION_B),
];

/// The edges of the request path. The two disaster recovery models have them.
pub(crate) fn request_edges() -> Result<Vec<Edge>, Error> {
    REQUEST_EDGES
        .iter()
        .map(|(id, from, to)| edge(id, from, to))
        .collect()
}

pub(crate) const fn milliseconds(name: &'static str, default: i128) -> ParamSpec {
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

pub(crate) const fn money(name: &'static str, default: i128) -> ParamSpec {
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

/// The number of payments: at most four, because a table shows four rows.
pub(crate) const fn payments(default: i128) -> ParamSpec {
    ParamSpec {
        name: PAYMENTS,
        kind: ParamKind::Quantity {
            unit: "payments",
            min: 1,
            max: 4,
            default,
        },
    }
}

const PARAMS: &[ParamSpec] = &[
    ParamSpec {
        name: VARIANT,
        kind: ParamKind::Choice {
            options: &["unfenced", "fenced"],
            default: "fenced",
        },
    },
    payments(3),
    milliseconds(GAP, 250),
    money(OPENING, 50_000),
    money(AMOUNT, 12_000),
    milliseconds(LATENCY, 20),
    milliseconds(REGION_LATENCY, 40),
    milliseconds(COPY_LAG, 300),
    milliseconds(RETRY_AFTER, 400),
    milliseconds(FAILOVER_AFTER, 200),
    milliseconds(ANSWER_LIMIT, 1_500),
    milliseconds(RPO, 400),
    milliseconds(RTO, 500),
];

const FAULTS: &[FaultKind] = &[
    FaultKind::CrashBeforeCommit,
    FaultKind::CrashAfterCommit,
    FaultKind::DependencySlow,
    FaultKind::DependencyDown,
    FaultKind::Partition,
    FaultKind::Drop,
    FaultKind::Delay,
    FaultKind::Duplicate,
];

/// The active-passive model (lesson G3).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct DrActivePassive;

/// What a failover does with the old primary.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Variant {
    /// Nothing (naive).
    Unfenced,
    /// It fences the old primary first (the fix).
    Fenced,
}

/// One of the two regions.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Region {
    /// The region that is the primary at the start of the run in lesson G3.
    A,
    /// The other region.
    B,
}

impl Region {
    /// The actor.
    pub(crate) const fn actor(self) -> &'static str {
        match self {
            Self::A => REGION_A,
            Self::B => REGION_B,
        }
    }

    /// The edge from the forwarder.
    pub(crate) const fn post_edge(self) -> &'static str {
        match self {
            Self::A => FORWARDER_TO_REGION_A,
            Self::B => FORWARDER_TO_REGION_B,
        }
    }

    /// The edge to the forwarder.
    pub(crate) const fn answer_edge(self) -> &'static str {
        match self {
            Self::A => REGION_A_TO_FORWARDER,
            Self::B => REGION_B_TO_FORWARDER,
        }
    }
}

/// What travels on messages and timers. `payment` counts from 1.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Msg {
    /// The app's timer: send the payment.
    PayDue {
        /// Which payment.
        payment: u32,
        /// Which send is next, from 1.
        attempt: u16,
        /// How long to wait after that send.
        wait: Duration,
    },
    /// The app's timer: `answer-limit` after the first send.
    LimitDue {
        /// Which payment.
        payment: u32,
    },
    /// The app asks for a payment.
    Pay {
        /// Which payment.
        payment: u32,
    },
    /// The forwarder sends a payment to a region.
    Post {
        /// Which payment.
        payment: u32,
        /// The region.
        region: Region,
    },
    /// The region has the payment.
    Posted {
        /// Which payment.
        payment: u32,
        /// The region.
        region: Region,
    },
    /// The fenced region did not write the payment.
    Refused,
    /// The forwarder answers the app.
    Paid {
        /// Which payment.
        payment: u32,
    },
    /// The forwarder's timer: `failover-after` with no answer to a `post`.
    AnswerDue {
        /// Which `post`, from 1.
        ask: u32,
        /// Which look this is, from 1.
        look: u16,
    },
    /// The forwarder reports region A to the controller.
    Fail,
    /// The controller's timer: fence region A.
    DenyDue {
        /// Which look this is, from 1.
        look: u16,
    },
    /// The controller fences region A.
    Deny,
    /// The controller's timer: promote region B, after `deny`.
    LeadDue {
        /// Which look this is, from 1.
        look: u16,
    },
    /// The controller makes region B the primary.
    Lead,
    /// Region A's timer: send the copy of a row.
    CopyDue {
        /// The payment of the row.
        payment: u32,
        /// Which send is next, from 1.
        attempt: u16,
        /// How long to wait after that send.
        wait: Duration,
    },
    /// A row on its way to region B.
    Copy {
        /// The payment of the row.
        payment: u32,
        /// `true` after the failover.
        late: bool,
    },
    /// Region B has the row.
    Copied {
        /// The payment of the row.
        payment: u32,
    },
}

/// One row, in commit order.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Row {
    payment: u32,
    at: Time,
}

/// The rows of one region: the table on the scene, and the same rows in order.
#[derive(Clone, Debug, PartialEq, Eq)]
struct Books {
    table: Table,
    log: Vec<Row>,
    balance: Money,
}

impl Books {
    fn new(region: Region, opening: Money) -> Result<Self, Error> {
        Ok(Self {
            table: Table::new(ActorId::new(region.actor())?, "payments")?,
            log: Vec::new(),
            balance: opening,
        })
    }

    /// The time of the row for `payment`.
    fn at(&self, payment: u32) -> Option<Time> {
        self.log.iter().find(|r| r.payment == payment).map(|r| r.at)
    }

    /// Adds a row and changes the balance.
    fn write(
        &mut self,
        ctx: &mut Ctx<Msg>,
        payment: u32,
        amount: Money,
        marker: Annotations,
    ) -> Result<(), Error> {
        let balance = self.balance.checked_sub(amount)?;
        let mut row = Fields::new();
        row.insert(Slug::new("status")?, word("posted")?)?;
        row.insert(Slug::new("amount")?, Value::Money(amount.to_wire()))?;
        row.insert(Slug::new("balance")?, Value::Money(balance.to_wire()))?;
        let at = ctx.now();
        self.table.insert(ctx, &reference(payment), row, marker)?;
        self.log.push(Row { payment, at });
        self.balance = balance;
        Ok(())
    }
}

/// A `post` to region A with no answer.
#[derive(Clone, Debug, PartialEq, Eq)]
struct Asked {
    ask: u32,
    payment: u32,
    msg: MsgId,
    at: Time,
}

/// Why region A takes no write after the failover started.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Stop {
    /// Nothing stops it.
    Open,
    /// Its lease ended, and it gets no new one.
    NoLease,
    /// It has `deny`.
    Denied,
}

/// Everything the actors know.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    variant: Variant,
    payments: u32,
    amount: Money,
    latency: Duration,
    region_latency: Duration,
    copy_lag: Duration,
    retry_after: Duration,
    failover_after: Duration,
    answer_limit: Duration,
    rpo: Duration,
    rto: Duration,
    app: Status,
    /// The payments with an answer in the app.
    answered: BTreeSet<u32>,
    /// The payments that had no answer at the limit.
    late: BTreeSet<u32>,
    /// The region that the forwarder sends the payments to: the one in `routes`.
    current: Region,
    routes: Table,
    /// The epoch in the lease store.
    lease: Status,
    /// Why region A takes no write, if it takes none.
    stop: Stop,
    /// The controller found region A down at this time, and it was not up since then.
    down_since: Option<Time>,
    role: Status,
    /// Each `post` to region A with no answer, in order. Empty after the failover.
    asked: Vec<Asked>,
    /// Counts the `post`s to region A.
    asks: u32,
    /// The forwarder stopped waiting, and got no `pay` since then.
    timed_out: bool,
    a: Books,
    b: Books,
    /// The rows that region B has, as far as region A knows.
    acked: BTreeSet<u32>,
    /// The rows with a copy in progress.
    copying: BTreeSet<u32>,
    crashed_at: Option<Time>,
    /// The time of the failure, from the first look that finds one.
    failed_at: Option<Time>,
    /// Region B took a new payment.
    is_back: bool,
    outage: Duration,
    /// The payments that region A took after the failover.
    second: Vec<u32>,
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

    /// The region that the forwarder sends the payments to now.
    #[must_use]
    pub const fn current(&self) -> Region {
        self.current
    }

    /// `true` if the app has the answer `paid` for `payment`.
    #[must_use]
    pub fn is_answered(&self, payment: u32) -> bool {
        self.answered.contains(&payment)
    }

    /// The payments of a region, in the order of its rows.
    pub fn rows(&self, region: Region) -> impl Iterator<Item = u32> + '_ {
        self.books(region).log.iter().map(|r| r.payment)
    }

    /// The balance of the account in a region.
    #[must_use]
    pub const fn balance(&self, region: Region) -> Money {
        self.books(region).balance
    }

    /// The payments with an answer in the app and no row in the current primary.
    pub fn lost(&self) -> impl Iterator<Item = u32> + '_ {
        self.answered
            .iter()
            .copied()
            .filter(|&p| self.books(self.current).at(p).is_none())
    }

    /// The payments that region A took after the failover.
    #[must_use]
    pub fn second_primary_rows(&self) -> &[u32] {
        &self.second
    }

    /// The time from the failure to the first new payment on region B, as far as it is measured.
    #[must_use]
    pub const fn outage(&self) -> Duration {
        self.outage
    }

    /// The time from the row of the oldest lost payment to the failure.
    ///
    /// # Errors
    /// None in practice: the row is not after the failure.
    pub fn loss_window(&self) -> Result<Duration, Error> {
        let oldest = self.lost().filter_map(|p| self.a.at(p)).min();
        match (oldest, self.failed_at) {
            (Some(at), Some(failed)) if at < failed => failed.since(at),
            _ => Ok(Duration::ZERO),
        }
    }

    const fn books(&self, region: Region) -> &Books {
        match region {
            Region::A => &self.a,
            Region::B => &self.b,
        }
    }

    const fn is_failed_over(&self) -> bool {
        matches!(self.current, Region::B)
    }

    /// The failover started: the epoch is 2.
    fn is_failing_over(&self) -> bool {
        self.lease.is(EPOCH_2)
    }

    /// Region A takes no write: it has `deny`, or it has no lease.
    const fn is_fenced(&self) -> bool {
        !matches!(self.stop, Stop::Open)
    }

    /// Measures the time with no payments, up to now.
    fn measure(&mut self, now: Time) -> Result<(), Error> {
        if let Some(failed) = self.failed_at
            && !self.is_back
        {
            self.outage = now.since(failed)?;
        }
        Ok(())
    }
}

/// "Each payment with an answer is in the primary".
struct PaidPaymentKept {
    id: Slug,
}

impl Invariant<State> for PaidPaymentKept {
    fn id(&self) -> &Slug {
        &self.id
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let mut measured = Money::zero(state.amount.currency());
        let mut expected = measured;
        for &payment in &state.answered {
            expected = expected.checked_add(state.amount)?;
            if state.books(state.current).at(payment).is_some() {
                measured = measured.checked_add(state.amount)?;
            }
        }
        Outcome::new(measured, expected)
    }
}

fn at_most(measured: Duration, limit: Duration, unit: &Slug) -> Result<Outcome, Error> {
    Outcome::at_most(
        i128::from(measured.as_millis()),
        i128::from(limit.as_millis()),
        unit.clone(),
    )
}

/// "The lost data is within the RPO".
struct LossWithinRpo {
    id: Slug,
    unit: Slug,
}

impl Invariant<State> for LossWithinRpo {
    fn id(&self) -> &Slug {
        &self.id
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        at_most(state.loss_window()?, state.rpo, &self.unit)
    }
}

/// "The payments start again within the RTO".
struct BackWithinRto {
    id: Slug,
    unit: Slug,
}

impl Invariant<State> for BackWithinRto {
    fn id(&self) -> &Slug {
        &self.id
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        at_most(state.outage, state.rto, &self.unit)
    }
}

pub(crate) fn reference(payment: u32) -> String {
    format!("pay-{payment}")
}

pub(crate) fn word(text: &str) -> Result<Value, Error> {
    Ok(Value::Text(Text::new(text)?))
}

/// The wait after `wait`: two times as long.
pub(crate) fn longer(wait: Duration) -> Result<Duration, Error> {
    Duration::from_millis(wait.as_millis().saturating_mul(2))
}

/// When payment `payment` leaves the app for the first time.
pub(crate) fn first_send(gap: Duration, payment: u32) -> Result<Duration, Error> {
    let after = gap
        .as_millis()
        .checked_mul(u64::from(payment.saturating_sub(1)))
        .ok_or(Error::TimeOverflow)?;
    Duration::from_millis(after)
}

impl DrActivePassive {
    /// The state before anything happens, from the parameters.
    fn state(params: &Params) -> Result<State, Error> {
        let (opening, amount) = (params.money(OPENING)?, params.money(AMOUNT)?);
        if opening.currency() != amount.currency() {
            return Err(Error::CurrencyMismatch);
        }
        Ok(State {
            variant: if params.choice(VARIANT)? == "unfenced" {
                Variant::Unfenced
            } else {
                Variant::Fenced
            },
            payments: u32::try_from(params.quantity(PAYMENTS)?)
                .map_err(|_| Error::AmountOverflow)?,
            amount,
            latency: params.duration(LATENCY)?,
            region_latency: params.duration(REGION_LATENCY)?,
            copy_lag: params.duration(COPY_LAG)?,
            retry_after: params.duration(RETRY_AFTER)?,
            failover_after: params.duration(FAILOVER_AFTER)?,
            answer_limit: params.duration(ANSWER_LIMIT)?,
            rpo: params.duration(RPO)?,
            rto: params.duration(RTO)?,
            app: Status::new(ActorId::new(APP)?, "idle")?,
            answered: BTreeSet::new(),
            late: BTreeSet::new(),
            current: Region::A,
            routes: Table::new(ActorId::new(FORWARDER)?, ROUTES)?,
            lease: Status::new(ActorId::new(LEASE_STORE)?, "empty")?,
            stop: Stop::Open,
            down_since: None,
            role: Status::new(ActorId::new(REGION_B)?, "standby")?,
            asked: Vec::new(),
            asks: 0,
            timed_out: false,
            a: Books::new(Region::A, opening)?,
            b: Books::new(Region::B, opening)?,
            acked: BTreeSet::new(),
            copying: BTreeSet::new(),
            crashed_at: None,
            failed_at: None,
            is_back: false,
            outage: Duration::ZERO,
            second: Vec::new(),
        })
    }

    /// A message about `payment`, with its reference and the amount.
    fn message(
        state: &State,
        (op, edge): (&str, &str),
        payment: u32,
        data: Msg,
    ) -> Result<Message<Msg>, Error> {
        let latency = if edge == REGION_A_TO_REGION_B || edge == REGION_B_TO_REGION_A {
            state.region_latency
        } else {
            state.latency
        };
        Ok(Message::new(EdgeId::new(edge)?, Slug::new(op)?, data)
            .latency(latency)
            .reference(Text::new(&reference(payment))?)
            .amount(state.amount))
    }

    // ---- The app ----

    fn app_pay(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        payment: u32,
        attempt: u16,
        wait: Duration,
    ) -> Result<(), Error> {
        if state.answered.contains(&payment) || state.late.contains(&payment) {
            return Ok(());
        }
        let app = ActorId::new(APP)?;
        let marker = if attempt == 1 {
            if state.late.is_empty() {
                state.app.set(ctx, "waiting", Annotations::NONE)?;
            }
            ctx.set_timer(app.clone(), state.answer_limit, Msg::LimitDue { payment })?;
            ctx.marker("start")?
        } else {
            ctx.marker("pay-retried")?
        };
        let pay = Self::message(
            state,
            ("pay", APP_TO_FORWARDER),
            payment,
            Msg::Pay { payment },
        )?;
        ctx.send(pay.attempt(attempt).on_send(marker))?;
        if attempt < MAX_SENDS {
            let data = Msg::PayDue {
                payment,
                attempt: attempt.saturating_add(1),
                wait: longer(wait)?,
            };
            ctx.set_timer(app, wait, data)?;
        }
        Ok(())
    }

    fn app_limit(state: &mut State, ctx: &mut Ctx<Msg>, payment: u32) -> Result<(), Error> {
        state.measure(ctx.now())?;
        if state.answered.contains(&payment) {
            return Ok(());
        }
        state.late.insert(payment);
        let marker = ctx.marker("answer-late")?;
        state.app.set(ctx, "unknown", marker)?;
        Ok(())
    }

    fn app_paid(state: &mut State, ctx: &mut Ctx<Msg>, payment: u32) -> Result<(), Error> {
        if !state.answered.insert(payment) {
            return Ok(());
        }
        if (1..=state.payments).all(|p| state.answered.contains(&p)) {
            let marker = ctx.marker("done")?;
            state.app.set(ctx, "done", marker)?;
        }
        Self::mark_lost(state, ctx)
    }

    fn mark_lost(state: &State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        if state.lost().next().is_some() {
            ctx.record_marker(None, "payment-lost")?;
        }
        Ok(())
    }

    // ---- The forwarder ----

    fn forwarder_pay(state: &mut State, ctx: &mut Ctx<Msg>, payment: u32) -> Result<(), Error> {
        let forwarder = ActorId::new(FORWARDER)?;
        if state.timed_out {
            state.timed_out = false;
            ctx.state(&forwarder, "timeout", "up", Annotations::NONE)?;
        }
        let region = state.current;
        let data = Msg::Post { payment, region };
        let post = Self::message(state, ("post", region.post_edge()), payment, data)?;
        let msg = ctx.send(post)?;
        if region == Region::A {
            let ask = state.asks.checked_add(1).ok_or(Error::CounterOverflow)?;
            state.asks = ask;
            state.asked.push(Asked {
                ask,
                payment,
                msg,
                at: ctx.now(),
            });
            let data = Msg::AnswerDue { ask, look: 1 };
            ctx.set_timer(forwarder, state.failover_after, data)?;
        }
        Ok(())
    }

    fn forwarder_posted(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        payment: u32,
        region: Region,
    ) -> Result<(), Error> {
        state.asked.retain(|a| a.payment != payment);
        // The answer has the old epoch.
        if region == Region::A && state.is_failed_over() && state.variant == Variant::Fenced {
            return Ok(());
        }
        // Region A answers before a failover, so the failure is over. An `ok` that left region A
        // before it stopped does not end it.
        if !state.is_failing_over() && region == Region::A && ctx.is_up(&ActorId::new(REGION_A)?) {
            state.measure(ctx.now())?;
            state.failed_at = None;
        }
        let marker = ctx.marker("paid")?;
        let paid = Self::message(
            state,
            ("paid", FORWARDER_TO_APP),
            payment,
            Msg::Paid { payment },
        )?;
        ctx.send(paid.on_send(marker)).map(|_| ())
    }

    /// Region A did not answer a `post` in `failover-after`.
    fn answer_due(state: &mut State, ctx: &mut Ctx<Msg>, ask: u32, look: u16) -> Result<(), Error> {
        let Some(asked) = state.asked.iter().find(|a| a.ask == ask).cloned() else {
            return Ok(());
        };
        let now = ctx.now();
        if state.failed_at.is_none() {
            state.failed_at = state.crashed_at.max(Some(asked.at));
        }
        let forwarder = ActorId::new(FORWARDER)?;
        if !ctx.is_up(&ActorId::new(REGION_B)?) {
            state.measure(now)?;
            if look < MAX_LOOKS {
                let data = Msg::AnswerDue {
                    ask,
                    look: look.saturating_add(1),
                };
                ctx.set_timer(forwarder, state.failover_after, data)?;
            }
            return Ok(());
        }
        let marker = ctx.marker("router-timeout")?;
        ctx.timeout(&forwarder, &asked.msg, now.since(asked.at)?, marker)?;
        state.timed_out = true;
        state.asked.clear();
        let fail = Self::control(("fail", FORWARDER_TO_CONTROLLER), REGION_A, Msg::Fail)?;
        ctx.send(fail).map(|_| ())
    }

    // ---- The failover controller ----

    /// A message of the control path. It takes 0 ms.
    fn control(
        (op, edge): (&str, &str),
        reference: &str,
        data: Msg,
    ) -> Result<Message<Msg>, Error> {
        Ok(Message::new(EdgeId::new(edge)?, Slug::new(op)?, data)
            .reference(Text::new(reference)?)
            .control())
    }

    /// Starts the failover: one change of the epoch, so a second report starts nothing.
    fn fail(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        if state.is_failing_over() {
            return Ok(());
        }
        state.lease.set(ctx, EPOCH_2, Annotations::NONE)?;
        Self::deny_due(state, ctx, 1)
    }

    /// Fences region A, if it is not fenced. Then `lead` can go out.
    fn deny_due(state: &State, ctx: &mut Ctx<Msg>, look: u16) -> Result<(), Error> {
        let is_open = state.variant == Variant::Fenced && state.stop != Stop::Denied;
        if state.is_failed_over() && !is_open {
            return Ok(());
        }
        // The first `deny` goes out also to a region that is down, and is lost.
        if is_open && (look == 1 || ctx.is_up(&ActorId::new(REGION_A)?)) {
            let deny = Self::control(("deny", CONTROLLER_TO_REGION_A), EPOCH_2, Msg::Deny)?;
            ctx.send(deny)?;
        }
        // After the delivery of `deny`, which is in the queue first.
        let data = Msg::LeadDue { look };
        ctx.set_timer(ActorId::new(CONTROLLER)?, Duration::ZERO, data)
            .map(|_| ())
    }

    /// How long the lease of region A continues. `None` while region A is up: it renews the lease.
    fn lease_left(state: &mut State, ctx: &Ctx<Msg>) -> Result<Option<Duration>, Error> {
        let region = ActorId::new(REGION_A)?;
        if ctx.is_up(&region) {
            state.down_since = None;
            return Ok(None);
        }
        // The time of a crash is known. For another fault, the first look that finds it counts.
        let crash = state.crashed_at.filter(|_| ctx.is_crashed(&region));
        let since = crash.or(state.down_since).unwrap_or(ctx.now());
        state.down_since = Some(since);
        let gone = ctx.now().since(since)?.as_millis();
        Duration::from_millis(LEASE_MS.saturating_sub(gone)).map(Some)
    }

    /// Promotes region B when region A cannot write: it has `deny`, or its lease ended.
    fn lead_due(state: &mut State, ctx: &mut Ctx<Msg>, look: u16) -> Result<(), Error> {
        if state.variant == Variant::Fenced
            && !state.is_fenced()
            && let Some(left) = Self::lease_left(state, ctx)?
        {
            if left > Duration::ZERO {
                let data = Msg::LeadDue { look };
                ctx.set_timer(ActorId::new(CONTROLLER)?, left, data)?;
                return Ok(());
            }
            state.stop = Stop::NoLease;
        }
        let is_safe = state.variant == Variant::Unfenced || state.is_fenced();
        if is_safe && !state.is_failed_over() {
            let marker = ctx.marker("lead-sent")?;
            let lead = Self::control(("lead", CONTROLLER_TO_REGION_B), EPOCH_2, Msg::Lead)?;
            ctx.send(lead.on_send(marker))?;
        }
        if look < MAX_LOOKS {
            let data = Msg::DenyDue {
                look: look.saturating_add(1),
            };
            ctx.set_timer(ActorId::new(CONTROLLER)?, state.failover_after, data)?;
        }
        Ok(())
    }

    /// Region A gets `deny`. It refuses each write from now on, and sends its last rows.
    fn deny(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        if state.stop == Stop::Denied {
            return Ok(());
        }
        state.stop = Stop::Denied;
        let marker = ctx.marker("fenced")?;
        ctx.state(&ActorId::new(REGION_A)?, "up", "fenced", marker)?;
        Self::start_copies(state, ctx, Duration::ZERO)
    }

    /// Region B gets `lead`: it is the primary, and the forwarder has the new route.
    fn lead(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        if state.is_failed_over() {
            return Ok(());
        }
        state.measure(ctx.now())?;
        state.asked.clear();
        state.current = Region::B;
        let marker = ctx.marker("promoted")?;
        state.role.set(ctx, "primary", marker)?;
        let route = [("region", word(REGION_B)?), ("epoch", word("2")?)];
        state.routes.update(ctx, ALL, &route, Annotations::NONE)?;
        Self::mark_lost(state, ctx)
    }

    // ---- The regions ----

    /// A commit point of region A. `true` means it is down.
    fn crashed(state: &mut State, ctx: &mut Ctx<Msg>, point: CrashPoint) -> Result<bool, Error> {
        if !ctx.crash_point(&ActorId::new(REGION_A)?, point)? {
            return Ok(false);
        }
        ctx.record_marker(None, "region-crashed")?;
        state.crashed_at = Some(ctx.now());
        // The crash clears the timers of the copies.
        state.copying.clear();
        Ok(true)
    }

    fn region_answer(
        state: &State,
        ctx: &mut Ctx<Msg>,
        payment: u32,
        region: Region,
    ) -> Result<(), Error> {
        let data = Msg::Posted { payment, region };
        ctx.send(Self::message(
            state,
            ("ok", region.answer_edge()),
            payment,
            data,
        )?)
        .map(|_| ())
    }

    fn post_a(state: &mut State, ctx: &mut Ctx<Msg>, payment: u32) -> Result<(), Error> {
        if state.is_fenced() {
            let marker = ctx.marker("write-refused")?;
            let no = Self::message(state, ("no", REGION_A_TO_FORWARDER), payment, Msg::Refused)?;
            return ctx.send(no.on_send(marker)).map(|_| ());
        }
        if state.a.at(payment).is_none() {
            if Self::crashed(state, ctx, CrashPoint::BeforeCommit)? {
                return Ok(());
            }
            let marker = if state.is_failed_over() {
                state.second.push(payment);
                ctx.marker("old-primary-wrote")?
            } else {
                ctx.marker("posted")?
            };
            state.a.write(ctx, payment, state.amount, marker)?;
            if Self::crashed(state, ctx, CrashPoint::AfterCommit)? {
                return Ok(());
            }
            if !state.is_failed_over() {
                Self::start_copies(state, ctx, state.copy_lag)?;
            }
        }
        Self::region_answer(state, ctx, payment, Region::A)
    }

    fn post_b(state: &mut State, ctx: &mut Ctx<Msg>, payment: u32) -> Result<(), Error> {
        if state.b.at(payment).is_none() {
            state.measure(ctx.now())?;
            state.is_back = true;
            let marker = ctx.marker("service-back")?;
            state.b.write(ctx, payment, state.amount, marker)?;
        }
        Self::region_answer(state, ctx, payment, Region::B)
    }

    // ---- The copies ----

    /// Starts the copy of each row that region B does not have, unless it is in progress.
    fn start_copies(state: &mut State, ctx: &mut Ctx<Msg>, after: Duration) -> Result<(), Error> {
        let rows: Vec<u32> = state.a.log.iter().map(|r| r.payment).collect();
        for payment in rows {
            if state.acked.contains(&payment) || !state.copying.insert(payment) {
                continue;
            }
            let data = Msg::CopyDue {
                payment,
                attempt: 1,
                wait: state.retry_after,
            };
            ctx.set_timer(ActorId::new(REGION_A)?, after, data)?;
        }
        Ok(())
    }

    fn send_copy(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        payment: u32,
        attempt: u16,
        wait: Duration,
    ) -> Result<(), Error> {
        let late = state.is_fenced();
        if state.acked.contains(&payment) || (state.is_failed_over() && !late) {
            return Ok(());
        }
        if attempt > MAX_SENDS {
            state.copying.remove(&payment);
            return Ok(());
        }
        let (op, marker) = if late {
            ("late", ctx.marker("late-sent")?)
        } else {
            ("copy", Annotations::NONE)
        };
        let data = Msg::Copy { payment, late };
        let copy = Self::message(state, (op, REGION_A_TO_REGION_B), payment, data)?;
        ctx.send(copy.attempt(attempt).on_send(marker))?;
        let data = Msg::CopyDue {
            payment,
            attempt: attempt.saturating_add(1),
            wait: longer(wait)?,
        };
        ctx.set_timer(ActorId::new(REGION_A)?, wait, data)
            .map(|_| ())
    }

    /// Region B gets a row.
    fn copy(state: &mut State, ctx: &mut Ctx<Msg>, payment: u32, late: bool) -> Result<(), Error> {
        // The new primary refuses a copy from before the failover. The fix sends it as `late`.
        if state.is_failed_over() && !late {
            return Ok(());
        }
        if state.b.at(payment).is_none() {
            let marker = ctx.marker(if late { "recovered" } else { "copied" })?;
            state.b.write(ctx, payment, state.amount, marker)?;
        }
        let ack = Self::message(
            state,
            ("ack", REGION_B_TO_REGION_A),
            payment,
            Msg::Copied { payment },
        )?;
        ctx.send(ack).map(|_| ())
    }
}

impl Model for DrActivePassive {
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
            actor(FORWARDER, "service")?,
            actor(CONTROLLER, "service")?,
            actor(LEASE_STORE, "service")?,
            actor(REGION_A, "store")?,
            actor(REGION_B, "store")?,
        ])
    }

    fn edges(&self, _: &Params) -> Result<Vec<Edge>, Error> {
        let mut edges = request_edges()?;
        for (id, from, to) in CONTROL_EDGES {
            edges.push(edge(id, from, to)?);
        }
        Ok(edges)
    }

    fn invariants(&self, _: &Params) -> Result<Vec<Box<dyn Invariant<State>>>, Error> {
        let unit = Slug::new("milliseconds")?;
        Ok(vec![
            Box::new(PaidPaymentKept {
                id: Slug::new(PAID_PAYMENT_KEPT)?,
            }),
            Box::new(LossWithinRpo {
                id: Slug::new(LOSS_WITHIN_RPO)?,
                unit: unit.clone(),
            }),
            Box::new(BackWithinRto {
                id: Slug::new(BACK_WITHIN_RTO)?,
                unit,
            }),
        ])
    }

    fn init(&self, params: &Params, ctx: &mut Ctx<Msg>) -> Result<State, Error> {
        let mut state = Self::state(params)?;
        let mut route = Fields::new();
        route.insert(Slug::new("region")?, word(REGION_A)?)?;
        route.insert(Slug::new("epoch")?, word("1")?)?;
        state.routes.insert(ctx, ALL, route, Annotations::NONE)?;
        state.lease.set(ctx, EPOCH_1, Annotations::NONE)?;
        let gap = params.duration(GAP)?;
        for payment in 1..=state.payments {
            ctx.set_timer(
                state.app.actor().clone(),
                first_send(gap, payment)?,
                Msg::PayDue {
                    payment,
                    attempt: 1,
                    wait: state.retry_after,
                },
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
            Msg::PayDue {
                payment,
                attempt,
                wait,
            } => Self::app_pay(state, ctx, payment, attempt, wait),
            Msg::LimitDue { payment } => Self::app_limit(state, ctx, payment),
            Msg::Pay { payment } => Self::forwarder_pay(state, ctx, payment),
            Msg::Post { payment, region } => match region {
                Region::A => Self::post_a(state, ctx, payment),
                Region::B => Self::post_b(state, ctx, payment),
            },
            Msg::Posted { payment, region } => Self::forwarder_posted(state, ctx, payment, region),
            // The app sends the payment again, and the forwarder sends it to the new primary.
            Msg::Refused => Ok(()),
            Msg::Paid { payment } => Self::app_paid(state, ctx, payment),
            Msg::AnswerDue { ask, look } => Self::answer_due(state, ctx, ask, look),
            Msg::Fail => Self::fail(state, ctx),
            Msg::DenyDue { look } => Self::deny_due(state, ctx, look),
            Msg::Deny => Self::deny(state, ctx),
            Msg::LeadDue { look } => Self::lead_due(state, ctx, look),
            Msg::Lead => Self::lead(state, ctx),
            Msg::CopyDue {
                payment,
                attempt,
                wait,
            } => Self::send_copy(state, ctx, payment, attempt, wait),
            Msg::Copy { payment, late } => Self::copy(state, ctx, payment, late),
            Msg::Copied { payment } => {
                state.acked.insert(payment);
                Ok(())
            }
        }
    }
}
