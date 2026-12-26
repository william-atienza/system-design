//! Caching a balance (P1-38, lesson C4): a payment is checked against an old cached balance
//! (MF-31), and many cached balances expire at one time (the thundering herd, BK-28).
//!
//! The runs, the event order and the markers are in `docs/models/caching.md`.
//!
//! # The model
//!
//! The payments service reads balances through a cache (cache-aside): it asks the cache, and on a
//! miss it reads the ledger and writes the value to the cache. The standing order job posts the
//! rent to the ledger. It does not know the cache. The ledger takes the rent only if the balance
//! is enough.
//!
//! The `variant` parameter says how a debit is decided:
//!
//! - **`cache-check`** (naive): the service compares the amount with the balance from the cache.
//!   Then it debits the ledger with no condition.
//! - **`ledger-check`** (the fix, default): the debit is one conditional write in the ledger
//!   (lesson B3). The cache is for display only.
//!
//! The app can show the age of a balance: the time from the event where the service read it from
//! the ledger to the event of the `bal`. The markers of the two events are in the document.
//!
//! The `herd` parameter starts a payday morning in place of the two looks and the rent:
//!
//! - **`same-expiry`**: `keys` cached balances expire at one time, and `keys` reads miss together.
//! - **`spread-expiry`**: each expiry time has a random part from the seed, up to `spread`. The
//!   first key is hot: it is due now, and `hot-reads` more reads ask for it. One request fills it,
//!   and the others get the old value with its age.
//!
//! The ledger works on [`LEDGER_WORKERS`] requests at one time. Each request takes `ledger-work`,
//! and the others wait in line. So many reads make a payment late (lesson A2).
//!
//! # Simplifications
//!
//! A look needs the cache: with no answer from it, the service reads no balance. A payment of the
//! fix does not need it. One payments service, so the single fill is a mark in its memory. A real system puts it in the
//! cache, with a time limit. A fill that reads the ledger before a debit can write its old value
//! after the delete: one more reason why the cache is for display only. No message is sent again.
//! The ledger posts one payment one time, also when a message arrives two times. A table shows the
//! first four keys only.
//!
//! # Money
//!
//! The ledger checks each posting with the ledger component of lesson B2 ([`crate::ledger`]). The
//! rows show the balances.
//!
//! # Parameters
//!
//! | Name | Kind | Default | Bounds |
//! | --- | --- | --- | --- |
//! | `variant` | choice | `ledger-check` | `cache-check`, `ledger-check` |
//! | `herd` | choice | `none` | `none`, `same-expiry`, `spread-expiry` |
//! | `opening` | money | 500.00 EUR | 1 to 10^12 minor units; EUR, PHP, JPY or KWD |
//! | `amount` | money | 120.00 EUR | 1 to 10^12 minor units; the currency of `opening` |
//! | `rent` | money | 450.00 EUR | 0 to 10^12 minor units; 0 is no rent; not used in a herd |
//! | `rent-at` | quantity, `milliseconds` | 200 | 1 to 60,000 |
//! | `look-at` | quantity, `milliseconds` | 300 | 1 to 60,000; the look after the rent |
//! | `pay-at` | quantity, `milliseconds` | 420 | 1 to 60,000 |
//! | `look-after` | quantity, `milliseconds` | 40 | 1 to 60,000; from the answer to the last look |
//! | `latency` | quantity, `milliseconds` | 20 | 1 to 60,000; every edge |
//! | `ledger-work` | quantity, `milliseconds` | 60 | 1 to 60,000 |
//! | `answer-limit` | quantity, `milliseconds` | 280 | 1 to 60,000 |
//! | `ttl` | quantity, `milliseconds` | 1000 | 1 to 60,000; the life of a new cache value |
//! | `keys` | quantity, `keys` | 12 | 1 to 26; herd only |
//! | `hot-reads` | quantity, `reads` | 3 | 0 to 12; `spread-expiry` only |
//! | `herd-expiry` | quantity, `milliseconds` | 150 | 1 to 60,000; when the values expire |
//! | `herd-at` | quantity, `milliseconds` | 150 | 1 to 60,000; when the reads start |
//! | `herd-pay-after` | quantity, `milliseconds` | 50 | 1 to 60,000; from the reads to the payment |
//! | `spread` | quantity, `milliseconds` | 1000 | 1 to 60,000; the largest random part |
//!
//! # Faults
//!
//! `drop`, `delay`, `duplicate`, `partition`, `dependency-down` and `dependency-slow`. The two
//! failures of the lesson need no fault: the design causes them. A `drop` of the `del` also leaves
//! an old balance in the cache (MF-31).
//!
//! # Invariants
//!
//! - `no-cached-decision` ("No debit decision uses a cached balance"): `measured` is the number
//!   of decisions from a cached balance; `expected` is 0.
//! - `balance-not-negative` ("The balance is never below 0.00 EUR"): `measured` is the ledger
//!   balance of the wallet. `expected` is the same, or zero if that is more.
//! - `ledger-reads-bounded` ("The ledger gets 4 reads or fewer at one time"): `measured` is the
//!   number of reads at the ledger, in work or in line; `expected` is at most 4.

use alloc::boxed::Box;
use alloc::format;
use alloc::string::String;
use alloc::vec;
use alloc::vec::Vec;

use sim_core::model::{
    Ctx, MAX_VISIBLE_ROWS, Message, Model, ParamKind, ParamSpec, Params, Status, Table, actor, edge,
};
use sim_core::trace::{Actor, Annotations, Edge, Fields, Quantity, Value};
use sim_core::{
    ActorId, Duration, EdgeId, Error, FaultKind, Invariant, Money, Next, Outcome, Slug, Text, Time,
};

use crate::ledger::{AccountSpec, AccountType, Chart, Ledger, Leg};

/// The model's id.
pub const ID: &str = "balance-caching";

/// `cache-check` or `ledger-check`.
pub const VARIANT: &str = "variant";
/// `none`, `same-expiry` or `spread-expiry`.
pub const HERD: &str = "herd";
/// The balance of each wallet at the start.
pub const OPENING: &str = "opening";
/// The payment of the customer.
pub const AMOUNT: &str = "amount";
/// The standing order. Zero is none.
pub const RENT: &str = "rent";
/// When the standing order job posts the rent.
pub const RENT_AT: &str = "rent-at";
/// When the app looks at the balance after the rent.
pub const LOOK_AT: &str = "look-at";
/// When the customer pays.
pub const PAY_AT: &str = "pay-at";
/// Time from the answer of the payment to the last look.
pub const LOOK_AFTER: &str = "look-after";
/// One-way latency of every edge.
pub const LATENCY: &str = "latency";
/// How long one request takes at the ledger.
pub const LEDGER_WORK: &str = "ledger-work";
/// The longest time that the app waits for an answer.
pub const ANSWER_LIMIT: &str = "answer-limit";
/// How long a new value stays in the cache.
pub const TTL: &str = "ttl";
/// The number of cached balances in a herd.
pub const KEYS: &str = "keys";
/// More reads of the hot key.
pub const HOT_READS: &str = "hot-reads";
/// When the values of a herd expire, before the random part.
pub const HERD_EXPIRY: &str = "herd-expiry";
/// When the reads of a herd start.
pub const HERD_AT: &str = "herd-at";
/// Time from the reads of a herd to the payment.
pub const HERD_PAY_AFTER: &str = "herd-pay-after";
/// The largest random part of an expiry time.
pub const SPREAD: &str = "spread";

/// The id of the "No debit decision uses a cached balance" invariant.
pub const NO_CACHED_DECISION: &str = "no-cached-decision";
/// The id of the "The balance is never below 0.00 EUR" invariant.
pub const BALANCE_NOT_NEGATIVE: &str = "balance-not-negative";
/// The id of the "The ledger gets 4 reads or fewer at one time" invariant.
pub const LEDGER_READS_BOUNDED: &str = "ledger-reads-bounded";

/// How many requests the ledger works on at one time, and the bound on its reads.
pub const LEDGER_WORKERS: usize = 4;

/// Every marker the model records, each at most once per run.
pub const MARKERS: &[&str] = &[
    "start",
    "cache-filled",
    "balance-first",
    "first-shown",
    "rent-sent",
    "rent-posted",
    "balance-cached",
    "cached-shown",
    "pay-sent",
    "cache-used",
    "posted",
    "overdrawn",
    "ledger-refused",
    "key-deleted",
    "paid",
    "paid-shown",
    "refused",
    "refused-shown",
    "balance-after",
    "after-shown",
    "herd-ready",
    "herd-sent",
    "key-expired",
    "ledger-read",
    "herd-at-ledger",
    "pay-waits",
    "one-fill",
    "old-served",
    "answer-late",
];

const APP: &str = "app";
const SERVICE: &str = "payments";
const CACHE: &str = "cache";
const LEDGER: &str = "ledger";
const ORDERS: &str = "standing-orders";

const APP_TO_PAYMENTS: &str = "app-to-payments";
const PAYMENTS_TO_APP: &str = "payments-to-app";
const PAYMENTS_TO_CACHE: &str = "payments-to-cache";
const CACHE_TO_PAYMENTS: &str = "cache-to-payments";
const PAYMENTS_TO_LEDGER: &str = "payments-to-ledger";
const LEDGER_TO_PAYMENTS: &str = "ledger-to-payments";
const ORDERS_TO_LEDGER: &str = "orders-to-ledger";
const LEDGER_TO_ORDERS: &str = "ledger-to-orders";

/// Each edge, from and to.
const EDGES: [(&str, &str, &str); 8] = [
    (APP_TO_PAYMENTS, APP, SERVICE),
    (PAYMENTS_TO_APP, SERVICE, APP),
    (PAYMENTS_TO_CACHE, SERVICE, CACHE),
    (CACHE_TO_PAYMENTS, CACHE, SERVICE),
    (PAYMENTS_TO_LEDGER, SERVICE, LEDGER),
    (LEDGER_TO_PAYMENTS, LEDGER, SERVICE),
    (ORDERS_TO_LEDGER, ORDERS, LEDGER),
    (LEDGER_TO_ORDERS, LEDGER, ORDERS),
];

const BALANCE: &str = "balance";
const STATUS: &str = "status";
const EXPIRY: &str = "expiry";

const CUSTOMER: &str = "wallet-a";
const SETTLEMENT_BANK: &str = "settlement-bank";
const CHART: &[AccountSpec] = &[
    AccountSpec {
        id: SETTLEMENT_BANK,
        kind: AccountType::Asset,
    },
    AccountSpec {
        id: CUSTOMER,
        kind: AccountType::Liability,
    },
];

const fn money(name: &'static str, min: i128, default: i128) -> ParamSpec {
    ParamSpec {
        name,
        kind: ParamKind::Money {
            currencies: &["EUR", "PHP", "JPY", "KWD"],
            min,
            max: 1_000_000_000_000,
            default,
        },
    }
}

const fn quantity(
    name: &'static str,
    unit: &'static str,
    (min, max): (i128, i128),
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

const fn milliseconds(name: &'static str, default: i128) -> ParamSpec {
    quantity(name, "milliseconds", (1, 60_000), default)
}

const PARAMS: &[ParamSpec] = &[
    ParamSpec {
        name: VARIANT,
        kind: ParamKind::Choice {
            options: &["cache-check", "ledger-check"],
            default: "ledger-check",
        },
    },
    ParamSpec {
        name: HERD,
        kind: ParamKind::Choice {
            options: &["none", "same-expiry", "spread-expiry"],
            default: "none",
        },
    },
    money(OPENING, 1, 50_000),
    money(AMOUNT, 1, 12_000),
    money(RENT, 0, 45_000),
    milliseconds(RENT_AT, 200),
    milliseconds(LOOK_AT, 300),
    milliseconds(PAY_AT, 420),
    milliseconds(LOOK_AFTER, 40),
    milliseconds(LATENCY, 20),
    milliseconds(LEDGER_WORK, 60),
    milliseconds(ANSWER_LIMIT, 280),
    milliseconds(TTL, 1_000),
    quantity(KEYS, "keys", (1, 26), 12),
    quantity(HOT_READS, "reads", (0, 12), 3),
    milliseconds(HERD_EXPIRY, 150),
    milliseconds(HERD_AT, 150),
    milliseconds(HERD_PAY_AFTER, 50),
    milliseconds(SPREAD, 1_000),
];

const FAULTS: &[FaultKind] = &[
    FaultKind::Drop,
    FaultKind::Delay,
    FaultKind::Duplicate,
    FaultKind::Partition,
    FaultKind::DependencyDown,
    FaultKind::DependencySlow,
];

/// The model of a cached balance (lesson C4).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct BalanceCaching;

/// What a debit is decided from.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Variant {
    /// The cached balance (naive).
    CacheCheck,
    /// The ledger, in one conditional write (the fix).
    LedgerCheck,
}

/// A request that the payments service works on.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Ask {
    /// A look of the customer at the balance: 1 is the first, 2 is after the rent, 3 is after
    /// the payment.
    Look(u8),
    /// The payment of the customer.
    Pay,
    /// A read of the herd, from 1.
    Read(u8),
}

impl Ask {
    /// Its own bit in a set of requests. A herd has at most 38 reads, so each fits in 64 bits.
    const fn bit(self) -> u64 {
        let place = match self {
            Self::Pay => 0,
            Self::Look(n) => n,
            Self::Read(n) => n.saturating_add(3),
        };
        1_u64.wrapping_shl(place as u32)
    }
}

/// A set of small numbers in the bits of one word.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
struct Set(u64);

impl Set {
    const fn contains(self, bit: u64) -> bool {
        self.0 & bit != 0
    }

    /// `false` if the set has the member already.
    const fn insert(&mut self, bit: u64) -> bool {
        let new = !self.contains(bit);
        self.0 |= bit;
        new
    }

    /// `false` if the set does not have the member.
    const fn remove(&mut self, bit: u64) -> bool {
        let had = self.contains(bit);
        self.0 &= !bit;
        had
    }
}

/// A value of the cache.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Cached {
    /// The balance.
    pub balance: Money,
    /// When it expires.
    pub expiry: Time,
}

/// What the cache says.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Found {
    /// A value that is not expired.
    Hit(Cached),
    /// An expired value, for the single fill.
    Old(Cached),
    /// No value.
    Miss,
}

/// A request at the ledger.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Work {
    /// A read of a balance.
    Load(Ask, u8),
    /// The debit of the payment; `true` if the ledger must check the balance.
    Debit(bool),
    /// The standing order.
    Rent,
}

/// What travels on messages and timers. A `u8` next to an [`Ask`] is the place of the key.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Msg {
    /// The app's timer: send the request.
    AskDue(Ask),
    /// The app's timer: the reads of the herd.
    HerdDue,
    /// The app's timer: `answer-limit` after a request of the customer.
    LimitDue(Ask),
    /// The job's timer: post the rent.
    RentDue,
    /// The app asks for a balance, or pays.
    Request(Ask, u8),
    /// The service asks the cache.
    Get(Ask, u8),
    /// The cache answers.
    Answer(Ask, u8, Found),
    /// The service writes a value to the cache.
    Set(u8, Cached),
    /// The service deletes the key of the wallet after a payment or a refusal.
    Delete,
    /// The cache has deleted the key.
    Deleted,
    /// The cache has written the value.
    Stored,
    /// A request arrives at the ledger.
    Ledger(Work),
    /// The ledger's timer: a request is done.
    LedgerDone(Work),
    /// The ledger gives a balance.
    Row(Ask, u8, Money),
    /// The ledger answers the debit: paid or refused.
    Debited(bool),
    /// The ledger answers the job.
    RentAnswer,
    /// The app gets a balance.
    Balance(Ask),
    /// The app gets the answer of the payment.
    Paid(bool),
    /// The service's timer: a fill took too long.
    FillDue(u8),
}

/// Everything the actors know.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    variant: Variant,
    amount: Money,
    rent: Money,
    latency: Duration,
    look_after: Duration,
    ledger_work: Duration,
    answer_limit: Duration,
    ttl: Duration,
    /// `true` if one request fills a key and the others get the old value.
    single_fill: bool,
    /// The number of reads of a herd.
    herd_reads: u8,
    app: Status,
    /// The requests of the customer that have an answer.
    answered: Set,
    /// Where each request is in the service: the requests that wait for the cache or for the
    /// ledger, and the requests that are done.
    asked: Set,
    at_cache: Set,
    at_ledger: Set,
    /// The keys that one request fills now.
    filling: Set,
    /// The cache: one entry for each key.
    cache: Vec<Option<Cached>>,
    cache_table: Table,
    /// The ledger balance of each key.
    balances: Vec<Money>,
    ledger_table: Table,
    books: Ledger,
    in_work: usize,
    line: Vec<Work>,
    /// Reads in work or in line.
    reads: usize,
    /// The answer that the ledger gave for the payment, after it did the debit.
    debit: Option<bool>,
    /// The answer that the ledger gave for the standing order.
    rent_taken: Option<bool>,
    /// Debit decisions from a cached balance.
    cached_decisions: u32,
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

    /// The ledger balance of the wallet of the customer.
    #[must_use]
    pub fn balance(&self) -> Option<Money> {
        self.balances.first().copied()
    }

    /// Debit decisions from a cached balance.
    #[must_use]
    pub const fn cached_decisions(&self) -> u32 {
        self.cached_decisions
    }

    fn key_count(&self) -> usize {
        self.balances.len()
    }
}

/// "No debit decision uses a cached balance".
struct NoCachedDecision {
    id: Slug,
    unit: Slug,
}

impl Invariant<State> for NoCachedDecision {
    fn id(&self) -> &Slug {
        &self.id
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        Outcome::quantity(i128::from(state.cached_decisions), 0, self.unit.clone())
    }
}

/// "The balance is never below 0.00 EUR".
struct BalanceNotNegative {
    id: Slug,
}

impl Invariant<State> for BalanceNotNegative {
    fn id(&self) -> &Slug {
        &self.id
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let balance = state.balance().ok_or(Error::UnknownRow)?;
        let expected = if balance.is_negative() {
            Money::zero(balance.currency())
        } else {
            balance
        };
        Outcome::new(balance, expected)
    }
}

/// "The ledger gets 4 reads or fewer at one time".
struct LedgerReadsBounded {
    id: Slug,
    unit: Slug,
}

impl Invariant<State> for LedgerReadsBounded {
    fn id(&self) -> &Slug {
        &self.id
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let reads = i128::try_from(state.reads).map_err(|_| Error::AmountOverflow)?;
        let most = i128::try_from(LEDGER_WORKERS).map_err(|_| Error::AmountOverflow)?;
        Outcome::at_most(reads, most, self.unit.clone())
    }
}

/// The key of the wallet at `place`: `wallet-a`, `wallet-b`, and so on.
fn key_name(place: u8) -> String {
    format!("wallet-{}", char::from(b'a'.saturating_add(place % 26)))
}

/// A count from a quantity parameter.
fn count(params: &Params, name: &str) -> Result<u8, Error> {
    u8::try_from(params.quantity(name)?).map_err(|_| Error::AmountOverflow)
}

/// The fields of a cache row.
fn cache_row(status: &str, value: Cached) -> Result<[(&'static str, Value); 3], Error> {
    Ok([
        (STATUS, Value::Text(Text::new(status)?)),
        (BALANCE, Value::Money(value.balance.to_wire())),
        (
            EXPIRY,
            Value::Quantity(Quantity {
                qty: i128::from(value.expiry.as_millis()),
                unit: Slug::new("milliseconds")?,
            }),
        ),
    ])
}

fn insert_row(
    table: &mut Table,
    ctx: &mut Ctx<Msg>,
    key: &str,
    set: &[(&str, Value)],
    note: Annotations,
) -> Result<(), Error> {
    let mut row = Fields::new();
    for (field, value) in set {
        row.insert(Slug::new(field)?, value.clone())?;
    }
    table.insert(ctx, key, row, note)
}

/// Sends `op` on `edge` with the reference `reference`.
fn send(
    state: &State,
    ctx: &mut Ctx<Msg>,
    (edge, op, reference): (&str, &str, &str),
    amount: Option<Money>,
    data: Msg,
    (on_send, on_receive): (Annotations, Annotations),
) -> Result<(), Error> {
    let mut message = Message::new(EdgeId::new(edge)?, Slug::new(op)?, data)
        .latency(state.latency)
        .reference(Text::new(reference)?)
        .on_send(on_send)
        .on_receive(on_receive);
    if let Some(amount) = amount {
        message = message.amount(amount);
    }
    ctx.send(message).map(|_| ())
}

const PLAIN: (Annotations, Annotations) = (Annotations::NONE, Annotations::NONE);

/// The reference of a request.
fn reference(ask: Ask) -> String {
    match ask {
        Ask::Look(n) => format!("look-{n}"),
        Ask::Pay => String::from("pay-1"),
        Ask::Read(n) => format!("read-{n}"),
    }
}

impl BalanceCaching {
    fn state(params: &Params, ctx: &mut Ctx<Msg>) -> Result<State, Error> {
        let opening = params.money(OPENING)?;
        let amount = params.money(AMOUNT)?;
        let rent = params.money(RENT)?;
        // Refuse two currencies before the run starts.
        opening.checked_sub(amount)?;
        if !rent.is_zero() {
            opening.checked_sub(rent)?;
        }
        let herd = params.choice(HERD)?;
        let keys = if herd == "none" {
            1
        } else {
            count(params, KEYS)?
        };
        let single_fill = herd == "spread-expiry";
        let herd_reads = match herd {
            "none" => 0,
            "same-expiry" => keys,
            _ => keys.saturating_add(count(params, HOT_READS)?),
        };
        let mut state = State {
            variant: if params.choice(VARIANT)? == "cache-check" {
                Variant::CacheCheck
            } else {
                Variant::LedgerCheck
            },
            amount,
            rent,
            latency: params.duration(LATENCY)?,
            look_after: params.duration(LOOK_AFTER)?,
            ledger_work: params.duration(LEDGER_WORK)?,
            answer_limit: params.duration(ANSWER_LIMIT)?,
            ttl: params.duration(TTL)?,
            single_fill,
            herd_reads,
            app: Status::new(ActorId::new(APP)?, "idle")?,
            answered: Set::default(),
            asked: Set::default(),
            at_cache: Set::default(),
            at_ledger: Set::default(),
            filling: Set::default(),
            cache: vec![None; usize::from(keys)],
            cache_table: Table::new(ActorId::new(CACHE)?, "balances")?,
            balances: vec![opening; usize::from(keys)],
            ledger_table: Table::new(ActorId::new(LEDGER)?, "wallets")?,
            books: Ledger::new(
                ActorId::new(LEDGER)?,
                Chart::new(CHART, opening.currency())?,
            ),
            in_work: 0,
            line: Vec::new(),
            reads: 0,
            debit: None,
            rent_taken: None,
            cached_decisions: 0,
        };
        for place in 0..keys.min(u8::try_from(MAX_VISIBLE_ROWS).unwrap_or(u8::MAX)) {
            let row = [(BALANCE, Value::Money(opening.to_wire()))];
            insert_row(
                &mut state.ledger_table,
                ctx,
                &key_name(place),
                &row,
                Annotations::NONE,
            )?;
        }
        Ok(state)
    }

    /// A herd starts with each balance in the cache.
    fn warm(params: &Params, state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let expiry = ctx.now().checked_add(params.duration(HERD_EXPIRY)?)?;
        let spread = params.duration(SPREAD)?.as_millis();
        for (place, entry) in state.cache.iter_mut().enumerate() {
            let place = u8::try_from(place).map_err(|_| Error::AmountOverflow)?;
            // The first key is the hot one: it is due now.
            let part = if state.single_fill && place > 0 {
                ctx.rng().below(spread.saturating_add(1))?
            } else {
                0
            };
            let balance = *state
                .balances
                .get(usize::from(place))
                .ok_or(Error::UnknownRow)?;
            let value = Cached {
                balance,
                expiry: expiry.checked_add(Duration::from_millis(part)?)?,
            };
            *entry = Some(value);
            if usize::from(place) < MAX_VISIBLE_ROWS {
                let marker = ctx.marker("herd-ready")?;
                let row = cache_row("cached", value)?;
                insert_row(&mut state.cache_table, ctx, &key_name(place), &row, marker)?;
            }
        }
        Ok(())
    }

    // ---- The app ----

    fn app_ask(state: &mut State, ctx: &mut Ctx<Msg>, ask: Ask) -> Result<(), Error> {
        let (op, amount, marker) = match ask {
            Ask::Pay => {
                state.app.set(ctx, "waiting", Annotations::NONE)?;
                ("pay", Some(state.amount), ctx.marker("pay-sent")?)
            }
            Ask::Look(1) => ("read", None, ctx.marker("start")?),
            _ => ("read", None, Annotations::NONE),
        };
        let limit = state.answer_limit;
        ctx.set_timer(ActorId::new(APP)?, limit, Msg::LimitDue(ask))?;
        send(
            state,
            ctx,
            (APP_TO_PAYMENTS, op, &reference(ask)),
            amount,
            Msg::Request(ask, 0),
            (marker, Annotations::NONE),
        )
    }

    /// The reads of many customers, then of the hot key.
    fn app_herd(state: &State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let keys = u8::try_from(state.key_count()).map_err(|_| Error::AmountOverflow)?;
        for n in 0..state.herd_reads {
            let place = if n < keys { n } else { 0 };
            let ask = Ask::Read(n.saturating_add(1));
            let marker = ctx.marker("herd-sent")?;
            send(
                state,
                ctx,
                (APP_TO_PAYMENTS, "read", &reference(ask)),
                None,
                Msg::Request(ask, place),
                (marker, Annotations::NONE),
            )?;
        }
        Ok(())
    }

    fn app_limit(state: &mut State, ctx: &mut Ctx<Msg>, ask: Ask) -> Result<(), Error> {
        if state.answered.contains(ask.bit()) {
            return Ok(());
        }
        let marker = ctx.marker("answer-late")?;
        state.app.set(ctx, "unknown", marker)?;
        Ok(())
    }

    /// The app gets the answer of the payment, and then looks at the balance. An answer after
    /// the limit changes nothing.
    fn app_paid(state: &mut State, ctx: &mut Ctx<Msg>, paid: bool) -> Result<(), Error> {
        if !state.answered.insert(Ask::Pay.bit()) || state.app.is("unknown") {
            return Ok(());
        }
        state
            .app
            .set(ctx, if paid { "done" } else { "failed" }, Annotations::NONE)?;
        if state.herd_reads == 0 {
            let after = state.look_after;
            ctx.set_timer(ActorId::new(APP)?, after, Msg::AskDue(Ask::Look(3)))?;
        }
        Ok(())
    }

    // ---- The payments service ----

    fn service_request(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        ask: Ask,
        place: u8,
    ) -> Result<(), Error> {
        if !state.asked.insert(ask.bit()) {
            return Ok(());
        }
        // The fix never asks the cache about a payment.
        if ask == Ask::Pay && state.variant == Variant::LedgerCheck {
            return Self::debit(state, ctx, true, Annotations::NONE);
        }
        state.at_cache.insert(ask.bit());
        send(
            state,
            ctx,
            (PAYMENTS_TO_CACHE, "get", &reference(ask)),
            None,
            Msg::Get(ask, place),
            PLAIN,
        )
    }

    fn debit(
        state: &State,
        ctx: &mut Ctx<Msg>,
        check: bool,
        marker: Annotations,
    ) -> Result<(), Error> {
        send(
            state,
            ctx,
            (PAYMENTS_TO_LEDGER, "debit", "pay-1"),
            Some(state.amount),
            Msg::Ledger(Work::Debit(check)),
            (marker, Annotations::NONE),
        )
    }

    fn load(state: &mut State, ctx: &mut Ctx<Msg>, ask: Ask, place: u8) -> Result<(), Error> {
        state.at_ledger.insert(ask.bit());
        send(
            state,
            ctx,
            (PAYMENTS_TO_LEDGER, "load", &reference(ask)),
            None,
            Msg::Ledger(Work::Load(ask, place)),
            PLAIN,
        )
    }

    /// The naive design decides from a balance. `cached` if it came from the cache.
    fn decide(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        balance: Money,
        cached: bool,
    ) -> Result<(), Error> {
        let marker = if cached {
            state.cached_decisions = state.cached_decisions.saturating_add(1);
            ctx.marker("cache-used")?
        } else {
            Annotations::NONE
        };
        if balance.checked_sub(state.amount)?.is_negative() {
            return Self::answer_pay(state, ctx, false, marker);
        }
        Self::debit(state, ctx, false, marker)
    }

    fn answer_pay(
        state: &State,
        ctx: &mut Ctx<Msg>,
        paid: bool,
        first: Annotations,
    ) -> Result<(), Error> {
        let (op, sent, shown) = if paid {
            ("paid", "paid", "paid-shown")
        } else {
            ("no", "refused", "refused-shown")
        };
        // A refusal from the cache has the `cache-used` marker in place of `refused`.
        let marker = if first.marker.is_some() {
            first
        } else {
            ctx.marker(sent)?
        };
        let shown = ctx.marker(shown)?;
        send(
            state,
            ctx,
            (PAYMENTS_TO_APP, op, "pay-1"),
            Some(state.amount),
            Msg::Paid(paid),
            (marker, shown),
        )
    }

    /// Gives the app a balance.
    fn answer_balance(
        state: &State,
        ctx: &mut Ctx<Msg>,
        ask: Ask,
        value: Cached,
        old: bool,
    ) -> Result<(), Error> {
        let markers = match ask {
            Ask::Look(1) => Some(("balance-first", "first-shown")),
            Ask::Look(2) => Some(("balance-cached", "cached-shown")),
            Ask::Look(_) => Some(("balance-after", "after-shown")),
            Ask::Read(_) if old => Some(("old-served", "old-served")),
            _ => None,
        };
        let notes = match markers {
            Some((sent, shown)) if sent == shown => (ctx.marker(sent)?, Annotations::NONE),
            Some((sent, shown)) => (ctx.marker(sent)?, ctx.marker(shown)?),
            None => PLAIN,
        };
        send(
            state,
            ctx,
            (PAYMENTS_TO_APP, "bal", &reference(ask)),
            Some(value.balance),
            Msg::Balance(ask),
            notes,
        )
    }

    /// The service gets the answer of the cache.
    fn service_cache(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        ask: Ask,
        place: u8,
        found: Found,
    ) -> Result<(), Error> {
        if !state.at_cache.remove(ask.bit()) {
            return Ok(());
        }
        match found {
            Found::Hit(value) if ask == Ask::Pay => Self::decide(state, ctx, value.balance, true),
            Found::Hit(value) => Self::answer_balance(state, ctx, ask, value, false),
            Found::Old(value) if ask != Ask::Pay && state.filling.contains(1 << place) => {
                Self::answer_balance(state, ctx, ask, value, true)
            }
            Found::Old(_) | Found::Miss => {
                if state.single_fill && state.filling.insert(1 << place) {
                    let limit = state.answer_limit;
                    ctx.set_timer(ActorId::new(SERVICE)?, limit, Msg::FillDue(place))?;
                    ctx.record_marker(Some(ActorId::new(SERVICE)?), "one-fill")?;
                }
                Self::load(state, ctx, ask, place)
            }
        }
    }

    /// The service gets a balance from the ledger.
    fn service_row(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        ask: Ask,
        place: u8,
        balance: Money,
    ) -> Result<(), Error> {
        if !state.at_ledger.remove(ask.bit()) {
            return Ok(());
        }
        if ask == Ask::Pay {
            return Self::decide(state, ctx, balance, false);
        }
        state.filling.remove(1 << place);
        let now = ctx.now();
        let value = Cached {
            balance,
            expiry: now.checked_add(state.ttl)?,
        };
        send(
            state,
            ctx,
            (PAYMENTS_TO_CACHE, "set", &reference(ask)),
            Some(balance),
            Msg::Set(place, value),
            PLAIN,
        )?;
        Self::answer_balance(state, ctx, ask, value, false)
    }

    /// The ledger answered the debit: the service deletes the key and answers the app. It does
    /// not wait for the cache, so a cache that is down does not stop a payment.
    fn service_debited(state: &State, ctx: &mut Ctx<Msg>, paid: bool) -> Result<(), Error> {
        send(
            state,
            ctx,
            (PAYMENTS_TO_CACHE, "del", "pay-1"),
            None,
            Msg::Delete,
            PLAIN,
        )?;
        Self::answer_pay(state, ctx, paid, Annotations::NONE)
    }

    // ---- The cache ----

    fn cache_get(state: &mut State, ctx: &mut Ctx<Msg>, ask: Ask, place: u8) -> Result<(), Error> {
        let entry = state.cache.get(usize::from(place)).copied().flatten();
        let (op, found) = match entry {
            Some(value) if ctx.now() < value.expiry => ("hit", Found::Hit(value)),
            Some(value) => {
                let key = key_name(place);
                if state.cache_table.get(&key).is_some() {
                    let marker = ctx.marker("key-expired")?;
                    let set = [(STATUS, Value::Text(Text::new("expired")?))];
                    state.cache_table.update(ctx, &key, &set, marker)?;
                }
                if state.single_fill {
                    ("old", Found::Old(value))
                } else {
                    ("miss", Found::Miss)
                }
            }
            None => ("miss", Found::Miss),
        };
        let amount = match found {
            Found::Hit(value) | Found::Old(value) => Some(value.balance),
            Found::Miss => None,
        };
        send(
            state,
            ctx,
            (CACHE_TO_PAYMENTS, op, &reference(ask)),
            amount,
            Msg::Answer(ask, place, found),
            PLAIN,
        )
    }

    fn cache_set(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        place: u8,
        value: Cached,
    ) -> Result<(), Error> {
        *state
            .cache
            .get_mut(usize::from(place))
            .ok_or(Error::UnknownRow)? = Some(value);
        if usize::from(place) < MAX_VISIBLE_ROWS {
            let key = key_name(place);
            let row = cache_row("cached", value)?;
            let marker = ctx.marker("cache-filled")?;
            if state.cache_table.get(&key).is_some() {
                state.cache_table.update(ctx, &key, &row, marker)?;
            } else {
                insert_row(&mut state.cache_table, ctx, &key, &row, marker)?;
            }
        }
        send(
            state,
            ctx,
            (CACHE_TO_PAYMENTS, "stored", &key_name(place)),
            None,
            Msg::Stored,
            PLAIN,
        )
    }

    fn cache_delete(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        if let Some(entry) = state.cache.first_mut()
            && entry.take().is_some()
        {
            let marker = ctx.marker("key-deleted")?;
            let set = [(STATUS, Value::Text(Text::new("deleted")?))];
            state.cache_table.update(ctx, CUSTOMER, &set, marker)?;
        }
        send(
            state,
            ctx,
            (CACHE_TO_PAYMENTS, "deleted", "pay-1"),
            None,
            Msg::Deleted,
            PLAIN,
        )
    }

    // ---- The ledger ----

    /// A request arrives: the ledger starts it, or puts it in line.
    fn ledger_take(state: &mut State, ctx: &mut Ctx<Msg>, work: Work) -> Result<(), Error> {
        if let Work::Load(..) = work {
            state.reads = state.reads.saturating_add(1);
            ctx.record_marker(Some(ActorId::new(LEDGER)?), "ledger-read")?;
            if state.reads > LEDGER_WORKERS {
                ctx.record_marker(Some(ActorId::new(LEDGER)?), "herd-at-ledger")?;
            }
        }
        if state.in_work >= LEDGER_WORKERS {
            if matches!(work, Work::Debit(_)) {
                ctx.record_marker(Some(ActorId::new(LEDGER)?), "pay-waits")?;
            }
            state.line.push(work);
            return Ok(());
        }
        Self::ledger_start(state, ctx, work)
    }

    fn ledger_start(state: &mut State, ctx: &mut Ctx<Msg>, work: Work) -> Result<(), Error> {
        state.in_work = state.in_work.saturating_add(1);
        let after = state.ledger_work;
        ctx.set_timer(ActorId::new(LEDGER)?, after, Msg::LedgerDone(work))
            .map(|_| ())
    }

    /// Posts `amount` from the wallet of the customer and shows the new balance.
    fn post(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        amount: Money,
        marker: &str,
    ) -> Result<(), Error> {
        let legs = [
            Leg::debit(CUSTOMER, amount)?,
            Leg::credit(SETTLEMENT_BANK, amount)?,
        ];
        // One positive amount and two accounts of the chart in its currency: it balances.
        state
            .books
            .check(&legs)
            .map_err(|_| Error::AmountOverflow)?;
        let balance = state.balances.first_mut().ok_or(Error::UnknownRow)?;
        *balance = balance.checked_sub(amount)?;
        let now = *balance;
        let note = ctx.marker(marker)?;
        let set = [(BALANCE, Value::Money(now.to_wire()))];
        state.ledger_table.update(ctx, CUSTOMER, &set, note)?;
        if now.is_negative() {
            ctx.record_marker(Some(ActorId::new(LEDGER)?), "overdrawn")?;
        }
        Ok(())
    }

    fn ledger_done(state: &mut State, ctx: &mut Ctx<Msg>, work: Work) -> Result<(), Error> {
        state.in_work = state.in_work.saturating_sub(1);
        match work {
            Work::Load(ask, place) => {
                state.reads = state.reads.saturating_sub(1);
                let balance = *state
                    .balances
                    .get(usize::from(place))
                    .ok_or(Error::UnknownRow)?;
                send(
                    state,
                    ctx,
                    (LEDGER_TO_PAYMENTS, "row", &reference(ask)),
                    Some(balance),
                    Msg::Row(ask, place, balance),
                    PLAIN,
                )?;
            }
            Work::Debit(check) => {
                let paid = if let Some(paid) = state.debit {
                    paid
                } else {
                    let balance = state.balance().ok_or(Error::UnknownRow)?;
                    let paid = !check || !balance.checked_sub(state.amount)?.is_negative();
                    state.debit = Some(paid);
                    if paid {
                        Self::post(state, ctx, state.amount, "posted")?;
                    }
                    paid
                };
                let (op, amount, marker) = if paid {
                    ("ok", state.amount, Annotations::NONE)
                } else {
                    let balance = state.balance().ok_or(Error::UnknownRow)?;
                    ("no", balance, ctx.marker("ledger-refused")?)
                };
                send(
                    state,
                    ctx,
                    (LEDGER_TO_PAYMENTS, op, "pay-1"),
                    Some(amount),
                    Msg::Debited(paid),
                    (marker, Annotations::NONE),
                )?;
            }
            Work::Rent => {
                // The standing order is a debit too: the ledger takes it only if it can.
                let taken = if let Some(taken) = state.rent_taken {
                    taken
                } else {
                    let balance = state.balance().ok_or(Error::UnknownRow)?;
                    let taken = !balance.checked_sub(state.rent)?.is_negative();
                    state.rent_taken = Some(taken);
                    if taken {
                        Self::post(state, ctx, state.rent, "rent-posted")?;
                    }
                    taken
                };
                send(
                    state,
                    ctx,
                    (
                        LEDGER_TO_ORDERS,
                        if taken { "taken" } else { "not-taken" },
                        "rent-1",
                    ),
                    Some(state.rent),
                    Msg::RentAnswer,
                    PLAIN,
                )?;
            }
        }
        if state.line.is_empty() {
            return Ok(());
        }
        let next = state.line.remove(0);
        Self::ledger_start(state, ctx, next)
    }
}

impl Model for BalanceCaching {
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
            actor(SERVICE, "service")?,
            actor(CACHE, "store")?,
            actor(LEDGER, "store")?,
            actor(ORDERS, "service")?,
        ])
    }

    fn edges(&self, _: &Params) -> Result<Vec<Edge>, Error> {
        EDGES
            .iter()
            .map(|(id, from, to)| edge(id, from, to))
            .collect()
    }

    fn invariants(&self, _: &Params) -> Result<Vec<Box<dyn Invariant<State>>>, Error> {
        Ok(vec![
            Box::new(NoCachedDecision {
                id: Slug::new(NO_CACHED_DECISION)?,
                unit: Slug::new("decisions")?,
            }),
            Box::new(BalanceNotNegative {
                id: Slug::new(BALANCE_NOT_NEGATIVE)?,
            }),
            Box::new(LedgerReadsBounded {
                id: Slug::new(LEDGER_READS_BOUNDED)?,
                unit: Slug::new("reads")?,
            }),
        ])
    }

    fn init(&self, params: &Params, ctx: &mut Ctx<Msg>) -> Result<State, Error> {
        let mut state = Self::state(params, ctx)?;
        let app = ActorId::new(APP)?;
        if state.herd_reads > 0 {
            Self::warm(params, &mut state, ctx)?;
            let at = params.duration(HERD_AT)?;
            ctx.set_timer(app.clone(), at, Msg::HerdDue)?;
            let pay = at.checked_add(params.duration(HERD_PAY_AFTER)?)?;
            ctx.set_timer(app, pay, Msg::AskDue(Ask::Pay))?;
            return Ok(state);
        }
        ctx.set_timer(app.clone(), Duration::ZERO, Msg::AskDue(Ask::Look(1)))?;
        if !state.rent.is_zero() {
            let at = params.duration(RENT_AT)?;
            ctx.set_timer(ActorId::new(ORDERS)?, at, Msg::RentDue)?;
            ctx.set_timer(
                app.clone(),
                params.duration(LOOK_AT)?,
                Msg::AskDue(Ask::Look(2)),
            )?;
        }
        ctx.set_timer(app, params.duration(PAY_AT)?, Msg::AskDue(Ask::Pay))?;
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
            Msg::AskDue(ask) => Self::app_ask(state, ctx, ask),
            Msg::HerdDue => Self::app_herd(state, ctx),
            Msg::LimitDue(ask) => Self::app_limit(state, ctx, ask),
            Msg::RentDue => {
                let marker = ctx.marker("rent-sent")?;
                send(
                    state,
                    ctx,
                    (ORDERS_TO_LEDGER, "post", "rent-1"),
                    Some(state.rent),
                    Msg::Ledger(Work::Rent),
                    (marker, Annotations::NONE),
                )
            }
            Msg::Request(ask, place) => Self::service_request(state, ctx, ask, place),
            Msg::Get(ask, place) => Self::cache_get(state, ctx, ask, place),
            Msg::Answer(ask, place, found) => Self::service_cache(state, ctx, ask, place, found),
            Msg::Set(place, value) => Self::cache_set(state, ctx, place, value),
            Msg::Delete => Self::cache_delete(state, ctx),
            Msg::Ledger(work) => Self::ledger_take(state, ctx, work),
            Msg::LedgerDone(work) => Self::ledger_done(state, ctx, work),
            Msg::Row(ask, place, balance) => Self::service_row(state, ctx, ask, place, balance),
            Msg::Debited(paid) => Self::service_debited(state, ctx, paid),
            Msg::Balance(ask) => {
                state.answered.insert(ask.bit());
                Ok(())
            }
            Msg::Paid(paid) => Self::app_paid(state, ctx, paid),
            Msg::FillDue(place) => {
                state.filling.remove(1 << place);
                Ok(())
            }
            Msg::Deleted | Msg::Stored | Msg::RentAnswer => Ok(()),
        }
    }
}
