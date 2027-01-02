//! Partitions and a hot key (P1-38, lesson C3): all payments of one moment go to one merchant, so
//! one row does all the work (MF-17). More partitions do not help (BK-27). Sub-accounts do.
//!
//! The runs, the event order and the markers are in `docs/models/partitioning.md`.
//!
//! # The model
//!
//! The accounts of a wallet ledger are on partitions. The payments service calculates the
//! partition of an account from a hash of its key ([`hash`]). `payments` customers pay `amount`
//! each, one each `gap`. The last one is the customer with the phone, who has the account `c1`.
//! The payments of the other customers start in the service: their apps are not in the run.
//!
//! A partition works on many rows at one time, and on one write at a time for each row. A write
//! takes `row-work`, and the next write of the same row waits in line. A customer has the answer in
//! `answer-limit`, or the app shows `unknown` (lesson A2).
//!
//! The run draws from the seed the payment IDs, the order of the merchants, and the payments that
//! go to the hot merchant `m7`: each one with the chance `hot-share`.
//!
//! - **`design`** = `one-row`: each merchant has one row.
//! - **`design`** = `sub-accounts` (the fix, default): the hot merchant has [`PARTS`] more rows,
//!   `m7/1` to `m7/3`. A hash of the payment ID selects the row, so a second try of a payment
//!   goes to the same row (lesson B1). With `part-from` = `random` it does not, and the merchant
//!   can get the money two times.
//! - **`partitions`** = `six`: three more partitions. Two boxes show three partitions each.
//!
//! The `payout` parameter starts a different story: the payments are posted, and the merchant
//! asks for `payout-amount`. With `one-part`, the payout debits the first sub-account. With
//! `after-sweep`, a sweep moves each sub-account to the row `m7` first.
//!
//! # Double entry
//!
//! Each change of a balance is one posting of two entries, Dr = Cr. The ledger component of lesson
//! B2 ([`crate::ledger`]) checks it. The tables show the balances and not the entries: a box with
//! entries has no table of balances.
//!
//! | Posting | Dr | Cr |
//! | --- | --- | --- |
//! | Opening | `bank` | the customer |
//! | Payment | the customer | the merchant, or its sub-account |
//! | Sweep | the sub-account | `m7` |
//! | Payout | `m7`, or a sub-account | `payouts` |
//!
//! # Simplifications
//!
//! The two entries of a posting can be on two partitions, and the model posts them together. A
//! real system needs a saga for this (lesson D3). Only the row of the merchant has a line: the row
//! of a customer, and the row `m7` in a sweep, do not wait. The app closes its connection at its time limit, so the
//! service does not answer it later. A table shows four rows at most.
//!
//! # Parameters
//!
//! | Name | Kind | Default | Bounds |
//! | --- | --- | --- | --- |
//! | `design` | choice | `sub-accounts` | `one-row`, `sub-accounts` |
//! | `partitions` | choice | `three` | `three`, `six` |
//! | `payout` | choice | `none` | `none`, `one-part`, `after-sweep` |
//! | `part-from` | choice | `payment-id` | `payment-id`, `random` |
//! | `payments` | quantity, `payments` | 9 | 1 to 9 |
//! | `hot-share` | quantity, `percent` | 100 | 0 to 100; the chance of a payment to go to `m7` |
//! | `opening` | money | 500.00 EUR | 1 to 10^12 minor units; EUR, PHP, JPY or KWD |
//! | `amount` | money | 120.00 EUR | 1 to 10^12 minor units; the currency of `opening` |
//! | `payout-amount` | money | 900.00 EUR | 1 to 10^13 minor units; the currency of `opening` |
//! | `latency` | quantity, `milliseconds` | 4 | 1 to 60,000; every edge |
//! | `gap` | quantity, `milliseconds` | 4 | 1 to 60,000; from one payment to the next |
//! | `row-work` | quantity, `milliseconds` | 40 | 1 to 60,000; one write of one row |
//! | `answer-limit` | quantity, `milliseconds` | 300 | 1 to 60,000 |
//! | `retry-after` | quantity, `milliseconds` | 0 | 0 to 60,000; 0 is no second try of the app |
//!
//! # Faults
//!
//! `drop`, `delay` and `duplicate`. No run of the lesson has one: the traffic causes the failure.
//!
//! # Invariants
//!
//! - `answer-in-time` ("Each payment has its answer in its time limit"): `measured` is the number
//!   of payments with no answer in time; `expected` is 0.
//! - `merchant-total` ("The merchant total is its credits less its payouts"): `measured` is the sum
//!   of all merchant rows. `expected` is `amount` for each payment that is posted, less the payouts.
//! - `payout-covered` ("A payout is never more than the merchant total"): `measured` is the money
//!   paid out. `expected` is the same, or the sum of the credits if that is less.

use alloc::boxed::Box;
use alloc::collections::{BTreeMap, BTreeSet};
use alloc::format;
use alloc::string::String;
use alloc::vec;
use alloc::vec::Vec;

use sim_core::model::{
    Ctx, MAX_VISIBLE_ROWS, Message, Model, ParamKind, ParamSpec, Params, Status, Table, actor, edge,
};
use sim_core::trace::{Actor, Annotations, Edge, Fields, Value};
use sim_core::{
    ActorId, Duration, EdgeId, Error, FaultKind, Invariant, Money, MsgId, Next, Outcome, Slug,
    Text, Time,
};

use crate::ledger::{Account, AccountType, Chart, Ledger, Leg};

/// The model's id.
pub const ID: &str = "account-partitioning";

/// `one-row` or `sub-accounts`.
pub const DESIGN: &str = "design";
/// `three` or `six`.
pub const PARTITIONS: &str = "partitions";
/// `none`, `one-part` or `after-sweep`.
pub const PAYOUT: &str = "payout";
/// `payment-id` or `random`.
pub const PART_FROM: &str = "part-from";
/// How many customers pay.
pub const PAYMENTS: &str = "payments";
/// The chance, in percent, that a payment goes to the hot merchant.
pub const HOT_SHARE: &str = "hot-share";
/// The balance of each customer at the start.
pub const OPENING: &str = "opening";
/// Each payment.
pub const AMOUNT: &str = "amount";
/// What the merchant asks for.
pub const PAYOUT_AMOUNT: &str = "payout-amount";
/// One-way latency of every edge.
pub const LATENCY: &str = "latency";
/// Time from one payment to the next.
pub const GAP: &str = "gap";
/// How long one write of one row takes.
pub const ROW_WORK: &str = "row-work";
/// The longest time that an app waits for an answer.
pub const ANSWER_LIMIT: &str = "answer-limit";
/// Time from the payment of the app to its second try. Zero is no second try.
pub const RETRY_AFTER: &str = "retry-after";

/// The id of the "Each payment has its answer in its time limit" invariant.
pub const ANSWER_IN_TIME: &str = "answer-in-time";
/// The id of the "The merchant total is its credits less its payouts" invariant.
pub const MERCHANT_TOTAL: &str = "merchant-total";
/// The id of the "A payout is never more than the merchant total" invariant.
pub const PAYOUT_COVERED: &str = "payout-covered";

/// How many sub-accounts the hot merchant has.
pub const PARTS: u8 = 3;
/// When the payout, or its sweep, starts.
const PAYOUT_AT: u64 = 20;
/// The number of the hot merchant. The other merchants are `m1` to `m6`.
const HOT: u8 = 7;
/// The posting with the marker `...-half`: the middle of 9.
const HALF: usize = 5;

/// Every marker the model records, each at most once per run.
pub const MARKERS: &[&str] = &[
    "quiet-ready",
    "quiet-sent",
    "quiet-pay",
    "quiet-posted",
    "quiet-half",
    "quiet-debited",
    "quiet-late",
    "quiet-unknown",
    "quiet-paid",
    "quiet-balance",
    "hot-ready",
    "hot-sent",
    "hot-pay",
    "hot-posted",
    "hot-half",
    "hot-debited",
    "hot-late",
    "hot-unknown",
    "hot-paid",
    "hot-balance",
    "six-ready",
    "six-sent",
    "six-pay",
    "six-posted",
    "six-half",
    "six-debited",
    "six-late",
    "six-unknown",
    "six-paid",
    "six-balance",
    "payout-ready",
    "sweep-sent",
    "sweep-posted",
    "sweep-done",
    "payout-sent",
    "payout-posted",
    "payout-refused",
    "payout-done",
];

const APP: &str = "app";
const SERVICE: &str = "payments";
const APP_TO_PAYMENTS: &str = "app-to-payments";
const PAYMENTS_TO_APP: &str = "payments-to-app";

/// The box of one or more partitions: actor, edge to it, edge from it.
type Site = (&'static str, &'static str, &'static str);

/// The boxes of a run with three partitions.
const THREE: [Site; 3] = [
    (
        "partition-1",
        "payments-to-partition-1",
        "partition-1-to-payments",
    ),
    (
        "partition-2",
        "payments-to-partition-2",
        "partition-2-to-payments",
    ),
    (
        "partition-3",
        "payments-to-partition-3",
        "partition-3-to-payments",
    ),
];

/// The boxes of a run with six partitions. Each one shows three of them. The service has one side
/// for each pair of rails, and the app uses one of the four.
const SIX: [Site; 2] = [
    (
        "partitions-1-to-3",
        "payments-to-partitions-1-to-3",
        "partitions-1-to-3-to-payments",
    ),
    (
        "partitions-4-to-6",
        "payments-to-partitions-4-to-6",
        "partitions-4-to-6-to-payments",
    ),
];

const TABLE: &str = "accounts";
const BALANCE: &str = "balance";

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

const fn milliseconds(name: &'static str, min: i128, default: i128) -> ParamSpec {
    quantity(name, "milliseconds", (min, 60_000), default)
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
    choice(DESIGN, &["one-row", "sub-accounts"], "sub-accounts"),
    choice(PARTITIONS, &["three", "six"], "three"),
    choice(PAYOUT, &["none", "one-part", "after-sweep"], "none"),
    choice(PART_FROM, &["payment-id", "random"], "payment-id"),
    quantity(PAYMENTS, "payments", (1, 9), 9),
    quantity(HOT_SHARE, "percent", (0, 100), 100),
    money(OPENING, 1_000_000_000_000, 50_000),
    money(AMOUNT, 1_000_000_000_000, 12_000),
    money(PAYOUT_AMOUNT, 10_000_000_000_000, 90_000),
    milliseconds(LATENCY, 1, 4),
    milliseconds(GAP, 1, 4),
    milliseconds(ROW_WORK, 1, 40),
    milliseconds(ANSWER_LIMIT, 1, 300),
    milliseconds(RETRY_AFTER, 0, 0),
];

const FAULTS: &[FaultKind] = &[FaultKind::Drop, FaultKind::Delay, FaultKind::Duplicate];

/// The model of accounts on partitions (lesson C3).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct AccountPartitioning;

/// The hash of a key: for each byte, 31 times the hash plus the byte, in 32 bits. This is the
/// `hashCode` of a Java string, as an unsigned number. The remainder after a division by the
/// number of partitions gives the partition.
#[must_use]
pub fn hash(key: &str) -> u32 {
    key.bytes().fold(0, |sum: u32, byte| {
        sum.wrapping_mul(31).wrapping_add(u32::from(byte))
    })
}

/// A whole number from 0 to `of - 1` from the hash of `key`.
fn slot(key: &str, of: u8) -> u8 {
    let rest = hash(key).checked_rem(u32::from(of)).unwrap_or(0);
    u8::try_from(rest).unwrap_or(0)
}

/// An account. Each one is a row on a partition, but the two of the bank are not in the picture.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Row {
    /// A customer, from 1: `c1`.
    Customer(u8),
    /// A merchant, from 1: `m7`.
    Merchant(u8),
    /// A sub-account of the hot merchant, from 1: `m7/1`.
    Part(u8),
    /// The money of the bank: the other side of the opening balances.
    Bank,
    /// What the bank owes for the payouts.
    Payouts,
}

impl Row {
    /// The key of the account.
    #[must_use]
    pub fn key(self) -> String {
        match self {
            Self::Customer(n) => format!("c{n}"),
            Self::Merchant(n) => format!("m{n}"),
            Self::Part(n) => format!("m{HOT}/{n}"),
            Self::Bank => String::from("bank"),
            Self::Payouts => String::from("payouts"),
        }
    }

    /// The id in the chart of accounts. An id has no `/`.
    fn id(self) -> String {
        self.key().replace('/', "-")
    }
}

/// A write of one row on a partition.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Work {
    /// The payment with this place, to this row of its merchant.
    Credit(u8, Row),
    /// The sweep of a sub-account.
    Sweep(Row),
    /// The payout from a row.
    Payout(Row),
}

impl Work {
    const fn row(self) -> Row {
        match self {
            Self::Credit(_, row) | Self::Sweep(row) | Self::Payout(row) => row,
        }
    }
}

/// What travels on messages and timers.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Msg {
    /// The app's timer: pay. `true` is the second try.
    PayDue(bool),
    /// The service's timer: the payment of a customer who is not in the picture.
    OtherDue(u8),
    /// The time limit of a payment ends.
    LimitDue(u8),
    /// The app pays.
    Pay,
    /// A write arrives at a partition.
    Write(Work),
    /// The partition's timer: a write is done.
    WriteDone(Work),
    /// The answer of a partition: done or refused.
    Answer(Work, bool),
    /// The app gets the answer of its payment: paid or refused.
    Paid(bool),
    /// The service's timer: send the new balance to the app.
    BalanceDue,
    /// The app gets its new balance.
    Balance,
    /// The service's timer: the merchant asked for a payout.
    PayoutDue,
    /// The service's timer: the sweep of the next sub-account.
    SweepDue(u8),
}

/// How the sub-account of a payment is selected.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum PartFrom {
    /// Each merchant has one row.
    None,
    PaymentId,
    Random,
}

/// What a run does after the start.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Story {
    /// The payments come.
    Payments,
    /// A payout from the first sub-account.
    OnePart,
    /// A sweep, then a payout from the main row.
    AfterSweep,
}

/// One payment of a customer.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Payment {
    /// The payment ID.
    pub id: String,
    /// The number of the merchant.
    pub merchant: u8,
    /// When its time limit ends.
    deadline: Time,
    /// The app has the answer.
    answered: bool,
    /// The time limit ended with no answer.
    late: bool,
}

/// Everything the actors know.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    part_from: PartFrom,
    story: Story,
    /// How many partitions there are.
    partitions: u8,
    /// The first word of the marker names.
    prefix: &'static str,
    amount: Money,
    payout: Money,
    latency: Duration,
    gap: Duration,
    row_work: Duration,
    answer_limit: Duration,
    retry_after: Duration,
    app: Status,
    /// The last message of the app.
    sent: Option<MsgId>,
    payments: Vec<Payment>,
    books: Ledger,
    balances: BTreeMap<Row, Money>,
    /// How many postings there are. Each one has two entries.
    postings: u32,
    sites: &'static [Site],
    /// The merchants that have a row in a table.
    shown: Vec<u8>,
    /// The table and the chip of each box.
    boxes: Vec<(Table, Status)>,
    /// The rows that a partition writes now.
    busy: BTreeSet<Row>,
    /// The writes that wait, in the order of their arrival.
    line: Vec<Work>,
    /// The result of each payment on each row. So a second copy is not posted again.
    results: BTreeMap<(u8, Row), bool>,
    swept: BTreeSet<Row>,
    payout_result: Option<bool>,
    paid_out: Money,
}

impl State {
    /// The app's state word.
    #[must_use]
    pub fn app_state(&self) -> &str {
        self.app.get()
    }

    /// The balance of an account.
    #[must_use]
    pub fn balance(&self, row: Row) -> Money {
        let zero = Money::zero(self.amount.currency());
        self.balances.get(&row).copied().unwrap_or(zero)
    }

    /// The payments, in the order in which the customers pay.
    #[must_use]
    pub fn payments(&self) -> &[Payment] {
        &self.payments
    }

    /// How many postings there are.
    #[must_use]
    pub const fn postings(&self) -> u32 {
        self.postings
    }

    /// The payments with no answer in their time limit.
    #[must_use]
    pub fn late(&self) -> usize {
        self.payments.iter().filter(|p| p.late).count()
    }

    /// The sum of all merchant rows.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`].
    pub fn merchant_total(&self) -> Result<Money, Error> {
        let mut sum = Money::zero(self.amount.currency());
        for (row, balance) in &self.balances {
            if matches!(row, Row::Merchant(_) | Row::Part(_)) {
                sum = sum.checked_add(*balance)?;
            }
        }
        Ok(sum)
    }

    /// `amount` for each payment that is posted, one time.
    fn credits(&self) -> Result<Money, Error> {
        let posted: BTreeSet<u8> = self
            .results
            .iter()
            .filter_map(|((place, _), done)| done.then_some(*place))
            .collect();
        posted
            .iter()
            .try_fold(Money::zero(self.amount.currency()), |sum, _| {
                sum.checked_add(self.amount)
            })
    }

    /// The place of the customer with the phone: the last one.
    fn own(&self) -> u8 {
        u8::try_from(self.payments.len().saturating_sub(1)).unwrap_or(0)
    }

    /// The customer of the payment at `place`.
    fn customer(&self, place: u8) -> Row {
        if place == self.own() {
            Row::Customer(1)
        } else {
            Row::Customer(place.saturating_add(2))
        }
    }

    fn payment(&self, place: u8) -> Result<&Payment, Error> {
        self.payments
            .get(usize::from(place))
            .ok_or(Error::UnknownRow)
    }

    fn payment_mut(&mut self, place: u8) -> Result<&mut Payment, Error> {
        self.payments
            .get_mut(usize::from(place))
            .ok_or(Error::UnknownRow)
    }

    /// The box that has `row`. With six partitions, a box has three of them.
    fn place_of(&self, row: Row) -> usize {
        let partition = usize::from(slot(&row.key(), self.partitions));
        if self.partitions == 6 {
            usize::from(partition >= 3)
        } else {
            partition
        }
    }

    /// The actor and the edges of the box that has `row`.
    fn site(&self, row: Row) -> Option<&'static Site> {
        self.sites.get(self.place_of(row))
    }
}

/// "Each payment has its answer in its time limit".
struct AnswerInTime {
    id: Slug,
    unit: Slug,
}

impl Invariant<State> for AnswerInTime {
    fn id(&self) -> &Slug {
        &self.id
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let late = i128::try_from(state.late()).map_err(|_| Error::AmountOverflow)?;
        Outcome::quantity(late, 0, self.unit.clone())
    }
}

/// "The merchant total is its credits less its payouts".
struct MerchantTotal(Slug);

impl Invariant<State> for MerchantTotal {
    fn id(&self) -> &Slug {
        &self.0
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let expected = state.credits()?.checked_sub(state.paid_out)?;
        Outcome::new(state.merchant_total()?, expected)
    }
}

/// "A payout is never more than the merchant total".
struct PayoutCovered(Slug);

impl Invariant<State> for PayoutCovered {
    fn id(&self) -> &Slug {
        &self.0
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let credits = state.credits()?;
        let paid = state.paid_out;
        let more = credits.checked_sub(paid)?.is_negative();
        Outcome::new(paid, if more { credits } else { paid })
    }
}

fn has_six(params: &Params) -> Result<bool, Error> {
    Ok(params.choice(PARTITIONS)? == "six")
}

/// The boxes of a run.
fn boxes(params: &Params) -> Result<&'static [Site], Error> {
    Ok(if has_six(params)? { &SIX } else { &THREE })
}

/// The accounts that a run can post to.
fn accounts(has_parts: bool) -> Vec<Row> {
    let parts = if has_parts { PARTS } else { 0 };
    let mut rows = vec![Row::Bank, Row::Payouts];
    rows.extend((1..=9).map(Row::Customer));
    rows.extend((1..=HOT).map(Row::Merchant));
    rows.extend((1..=parts).map(Row::Part));
    rows
}

/// The merchants that the tables show. A good day has the 6 merchants that get a payment. A run with
/// the hot merchant has it, and one or two others on each partition. So the tables are short. A
/// payout with sub-accounts has the hot merchant only: each row that the picture marks is of `m7`.
fn shown(params: &Params) -> Result<Vec<u8>, Error> {
    Ok(if count(params, HOT_SHARE)? == 0 {
        (1..HOT).collect()
    } else if has_six(params)? {
        (1..=HOT).collect()
    } else if params.choice(DESIGN)? == "sub-accounts" && params.choice(PAYOUT)? != "none" {
        vec![HOT]
    } else {
        vec![2, 3, 4, 6, HOT]
    })
}

/// A count from a quantity parameter.
fn count(params: &Params, name: &str) -> Result<u8, Error> {
    u8::try_from(params.quantity(name)?).map_err(|_| Error::AmountOverflow)
}

/// Draws the payments: first the IDs, then the order of the merchants, then the hot ones.
fn draw(params: &Params, ctx: &mut Ctx<Msg>) -> Result<Vec<Payment>, Error> {
    let mut payments: Vec<Payment> = Vec::new();
    while payments.len() < usize::from(count(params, PAYMENTS)?) {
        let id = format!("p-{:04x}", ctx.rng().below(0x1_0000)?);
        if payments.iter().all(|p| p.id != id) {
            payments.push(Payment {
                id,
                merchant: HOT,
                deadline: Time::ZERO,
                answered: false,
                late: false,
            });
        }
    }
    let mut merchants: Vec<u8> = Vec::new();
    while merchants.len() < usize::from(HOT.saturating_sub(1)) {
        let next = ctx.rng().between(1, u64::from(HOT.saturating_sub(1)))?;
        let next = u8::try_from(next).map_err(|_| Error::AmountOverflow)?;
        if !merchants.contains(&next) {
            merchants.push(next);
        }
    }
    let share = u64::from(count(params, HOT_SHARE)?);
    for (payment, merchant) in payments.iter_mut().zip(merchants.iter().cycle()) {
        if !ctx.rng().chance(share, 100)? {
            payment.merchant = *merchant;
        }
    }
    Ok(payments)
}

/// Sets a timer of `actor`.
fn timer(ctx: &mut Ctx<Msg>, actor: &str, after: Duration, data: Msg) -> Result<(), Error> {
    ctx.set_timer(ActorId::new(actor)?, after, data).map(|_| ())
}

/// `gap` times `count`.
fn times(gap: Duration, count: usize) -> Result<Duration, Error> {
    let count = u64::try_from(count).map_err(|_| Error::TimeOverflow)?;
    let all = gap.as_millis().checked_mul(count);
    Duration::from_millis(all.ok_or(Error::TimeOverflow)?)
}

impl AccountPartitioning {
    fn state(params: &Params, ctx: &mut Ctx<Msg>) -> Result<State, Error> {
        let currency = params.money(OPENING)?.currency();
        let same = |name: &str| {
            let amount = params.money(name)?;
            if amount.currency() == currency {
                Ok(amount)
            } else {
                Err(Error::CurrencyMismatch)
            }
        };
        let has_parts = params.choice(DESIGN)? == "sub-accounts";
        let story = match params.choice(PAYOUT)? {
            "one-part" => Story::OnePart,
            "after-sweep" => Story::AfterSweep,
            _ => Story::Payments,
        };
        let chart = accounts(has_parts)
            .into_iter()
            .map(|row| {
                let kind = if row == Row::Bank {
                    AccountType::Asset
                } else {
                    AccountType::Liability
                };
                Account::new(&row.id(), kind, currency)
            })
            .collect::<Result<Vec<_>, _>>()?;
        let sites = boxes(params)?;
        let boxes = sites
            .iter()
            .map(|(id, _, _)| {
                let table = Table::new(ActorId::new(id)?, TABLE)?;
                Ok((table, Status::new(ActorId::new(id)?, "idle")?))
            })
            .collect::<Result<Vec<_>, Error>>()?;
        Ok(State {
            part_from: match params.choice(PART_FROM)? {
                _ if !has_parts => PartFrom::None,
                "random" => PartFrom::Random,
                _ => PartFrom::PaymentId,
            },
            story,
            partitions: if has_six(params)? { 6 } else { 3 },
            // The good day, the two hot runs and the run with six partitions have marker names of
            // their own: compare mode plays one run through all the steps of a lesson.
            prefix: if has_six(params)? {
                "six"
            } else if count(params, HOT_SHARE)? == 0 {
                "quiet"
            } else {
                "hot"
            },
            amount: same(AMOUNT)?,
            payout: same(PAYOUT_AMOUNT)?,
            latency: params.duration(LATENCY)?,
            gap: params.duration(GAP)?,
            row_work: params.duration(ROW_WORK)?,
            answer_limit: params.duration(ANSWER_LIMIT)?,
            retry_after: params.duration(RETRY_AFTER)?,
            app: Status::new(ActorId::new(APP)?, "idle")?,
            sent: None,
            payments: draw(params, ctx)?,
            books: Ledger::new(ActorId::new(SERVICE)?, Chart::from_accounts(chart)?),
            balances: BTreeMap::new(),
            postings: 0,
            sites,
            shown: shown(params)?,
            boxes,
            busy: BTreeSet::new(),
            line: Vec::new(),
            results: BTreeMap::new(),
            swept: BTreeSet::new(),
            payout_result: None,
            paid_out: Money::zero(currency),
        })
    }

    /// The marker `name` of this story, such as `hot-sent`.
    fn mark(state: &State, ctx: &mut Ctx<Msg>, name: &str) -> Result<Annotations, Error> {
        ctx.marker(&format!("{}-{name}", state.prefix))
    }

    // ---- The postings ----

    /// One posting: Dr `from`, Cr `to`. It changes the two balances.
    fn post(state: &mut State, from: Row, to: Row, amount: Money) -> Result<(), Error> {
        let legs = [
            Leg::debit(&from.id(), amount)?,
            Leg::credit(&to.id(), amount)?,
        ];
        // One positive amount and two accounts of the chart in its currency: it balances.
        state
            .books
            .check(&legs)
            .map_err(|_| Error::AmountOverflow)?;
        // Only the account of the bank grows with a debit.
        let left = if from == Row::Bank {
            state.balance(from).checked_add(amount)?
        } else {
            state.balance(from).checked_sub(amount)?
        };
        state.balances.insert(from, left);
        let right = state.balance(to).checked_add(amount)?;
        state.balances.insert(to, right);
        state.postings = state
            .postings
            .checked_add(1)
            .ok_or(Error::CounterOverflow)?;
        Ok(())
    }

    /// Posts, and shows the new balance of each row that a table has. The debit is the first, but a
    /// sweep shows the main row first: the picture of a phone goes to the first row that changes.
    /// Gives the `concurrent` group of the rows: the answer and the new line are in it too.
    fn post_and_show(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        (from, to): (Row, Row),
        amount: Money,
        mut note: Annotations,
    ) -> Result<Option<Slug>, Error> {
        Self::post(state, from, to, amount)?;
        let mut shown: Vec<(usize, Row)> = Vec::new();
        let rows = match from {
            Row::Part(_) if to == Row::Merchant(HOT) => [to, from],
            _ => [from, to],
        };
        for row in rows {
            let at = state.place_of(row);
            let has = |(table, _): &(Table, Status)| table.get(&row.key()).is_some();
            if state.boxes.get(at).is_some_and(has) {
                shown.push((at, row));
            }
        }
        let group = (!shown.is_empty())
            .then(|| Slug::new(&format!("posting-{}", state.postings)))
            .transpose()?;
        for (at, row) in shown {
            note.concurrent.clone_from(&group);
            let cell = [(BALANCE, Value::Money(state.balance(row).to_wire()))];
            if let Some((table, _)) = state.boxes.get_mut(at) {
                table.update(ctx, &row.key(), &cell, note)?;
            }
            note = Annotations::NONE;
        }
        Ok(group)
    }

    /// The rows of the tables at the start. A table has room for four.
    fn open(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let mut note = if state.story == Story::Payments {
            Self::mark(state, ctx, "ready")?
        } else {
            ctx.marker("payout-ready")?
        };
        // All the rows are there at the same moment.
        let group = Some(Slug::new("opening")?);
        // The partition of the hot merchant is the first: the picture of a phone goes to it.
        let mut rows = accounts(state.part_from != PartFrom::None);
        if state.shown.contains(&HOT) {
            let hot = state.place_of(Row::Merchant(HOT));
            rows.sort_by_key(|row| state.place_of(*row) != hot);
        }
        for row in rows {
            let shows = match row {
                // A payout changes the rows of the merchant only.
                Row::Customer(1) => state.story == Story::Payments,
                Row::Part(_) => true,
                Row::Merchant(n) => state.shown.contains(&n),
                _ => false,
            };
            let balance = Value::Money(state.balance(row).to_wire());
            let at = state.place_of(row);
            if let Some((table, _)) = state.boxes.get_mut(at)
                && shows
                && table.len() < MAX_VISIBLE_ROWS
            {
                let mut cells = Fields::new();
                cells.insert(Slug::new(BALANCE)?, balance)?;
                note.concurrent.clone_from(&group);
                table.insert(ctx, &row.key(), cells, note)?;
                note = Annotations::NONE;
            }
        }
        Ok(())
    }

    // ---- The mobile app ----

    fn app_pay(state: &mut State, ctx: &mut Ctx<Msg>, again: bool) -> Result<(), Error> {
        let own = state.own();
        if again && state.payment(own)?.answered {
            return Ok(());
        }
        let limit = state.answer_limit;
        let deadline = ctx.now().checked_add(limit)?;
        state.payment_mut(own)?.deadline = deadline;
        let note = Self::mark(state, ctx, "pay")?;
        let message = Message::new(EdgeId::new(APP_TO_PAYMENTS)?, Slug::new("pay")?, Msg::Pay)
            .latency(state.latency)
            .reference(Text::new(&state.payment(own)?.id)?)
            .amount(state.amount)
            .attempt(if again { 2 } else { 1 })
            .on_send(note);
        state.sent = Some(ctx.send(message)?);
        state.app.set(ctx, "waiting", Annotations::NONE)?;
        timer(ctx, APP, limit, Msg::LimitDue(own))?;
        if !again && state.retry_after > Duration::ZERO {
            timer(ctx, APP, state.retry_after, Msg::PayDue(true))?;
        }
        Ok(())
    }

    /// The time limit of a payment ends. The limit of a first try has no effect after a second try.
    fn limit(state: &mut State, ctx: &mut Ctx<Msg>, place: u8) -> Result<(), Error> {
        let now = ctx.now();
        let payment = state.payment_mut(place)?;
        if payment.answered || now < payment.deadline {
            return Ok(());
        }
        payment.late = true;
        if place != state.own() {
            let name = format!("{}-late", state.prefix);
            ctx.record_marker(Some(ActorId::new(SERVICE)?), &name)?;
            return Ok(());
        }
        let note = Self::mark(state, ctx, "unknown")?;
        if let Some(sent) = &state.sent {
            ctx.timeout(&ActorId::new(APP)?, sent, state.answer_limit, note)?;
        }
        state.app.set(ctx, "unknown", Annotations::NONE).map(|_| ())
    }

    fn app_answer(state: &mut State, ctx: &mut Ctx<Msg>, paid: bool) -> Result<(), Error> {
        if !state.app.is("waiting") {
            return Ok(());
        }
        let own = state.own();
        state.payment_mut(own)?.answered = true;
        let word = if paid { "done" } else { "failed" };
        state.app.set(ctx, word, Annotations::NONE).map(|_| ())
    }

    // ---- The payments service ----

    /// Selects the row of the merchant, and sends the payment to its partition.
    fn route(state: &State, ctx: &mut Ctx<Msg>, place: u8) -> Result<(), Error> {
        let payment = state.payment(place)?;
        let row = match state.part_from {
            _ if payment.merchant != HOT => Row::Merchant(payment.merchant),
            PartFrom::None => Row::Merchant(HOT),
            PartFrom::PaymentId => Row::Part(slot(&payment.id, PARTS).saturating_add(1)),
            PartFrom::Random => {
                let part = ctx.rng().between(1, u64::from(PARTS))?;
                Row::Part(u8::try_from(part).map_err(|_| Error::AmountOverflow)?)
            }
        };
        let note = Self::mark(state, ctx, "sent")?;
        Self::write(state, ctx, Work::Credit(place, row), note)
    }

    /// Sends a write to the partition of its row. The key of the message is the partition key.
    fn write(
        state: &State,
        ctx: &mut Ctx<Msg>,
        work: Work,
        note: Annotations,
    ) -> Result<(), Error> {
        let row = work.row();
        let (op, amount) = match work {
            // The picture shows the key. The amount is that of `pay`.
            Work::Credit(..) => ("post", None),
            Work::Sweep(_) => ("sweep", None),
            Work::Payout(_) => ("payout", Some(state.payout)),
        };
        let (_, edge, _) = state.site(row).ok_or(Error::UnknownEdge)?;
        let message = Self::message(state, (edge, op, work), amount, Msg::Write(work))?;
        ctx.send(message.key(Text::new(&row.key())?).on_send(note))
            .map(|_| ())
    }

    /// A message about `work`, with its reference.
    fn message(
        state: &State,
        (edge, op, work): (&str, &str, Work),
        amount: Option<Money>,
        data: Msg,
    ) -> Result<Message<Msg>, Error> {
        let reference = match work {
            Work::Credit(place, _) => state.payment(place)?.id.clone(),
            Work::Sweep(Row::Part(n)) => format!("sweep-{n}"),
            Work::Sweep(_) | Work::Payout(_) => String::from("payout-1"),
        };
        let message = Message::new(EdgeId::new(edge)?, Slug::new(op)?, data)
            .latency(state.latency)
            .reference(Text::new(&reference)?);
        Ok(match amount {
            Some(amount) => message.amount(amount),
            None => message,
        })
    }

    fn service_answer(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        work: Work,
        done: bool,
    ) -> Result<(), Error> {
        match work {
            Work::Credit(place, _) if place == state.own() => {
                // The app closed its connection at the time limit.
                if ctx.now() >= state.payment(place)?.deadline {
                    return Ok(());
                }
                let note = Self::mark(state, ctx, "paid")?;
                let op = if done { "paid" } else { "refused" };
                let to = (PAYMENTS_TO_APP, op, work);
                let amount = Some(state.amount);
                let message = Self::message(state, to, amount, Msg::Paid(done))?;
                ctx.send(message.on_send(note))?;
                timer(ctx, SERVICE, state.latency, Msg::BalanceDue)
            }
            Work::Credit(place, _) => {
                // The app of this customer gets the answer after one more latency.
                let arrives = ctx.now().checked_add(state.latency)?;
                let payment = state.payment_mut(place)?;
                payment.answered |= arrives <= payment.deadline;
                Ok(())
            }
            Work::Sweep(row) => {
                let all = state.swept.len() >= usize::from(PARTS);
                state.swept.insert(row);
                // The last answer starts the payout, one time.
                if !all && state.swept.len() >= usize::from(PARTS) {
                    return Self::payout(state, ctx, Row::Merchant(HOT));
                }
                Ok(())
            }
            Work::Payout(_) => Ok(()),
        }
    }

    fn payout(state: &State, ctx: &mut Ctx<Msg>, row: Row) -> Result<(), Error> {
        let note = ctx.marker("payout-sent")?;
        Self::write(state, ctx, Work::Payout(row), note)
    }

    /// Sends the sweep of the sub-account `part`. The next one follows in `gap`.
    fn sweep(state: &State, ctx: &mut Ctx<Msg>, part: u8) -> Result<(), Error> {
        let note = ctx.marker("sweep-sent")?;
        Self::write(state, ctx, Work::Sweep(Row::Part(part)), note)?;
        if part < PARTS {
            let next = Msg::SweepDue(part.saturating_add(1));
            timer(ctx, SERVICE, state.gap, next)?;
        }
        Ok(())
    }

    // ---- A partition ----

    /// A write arrives: the partition starts it, or puts it in the line of its row.
    fn take(state: &mut State, ctx: &mut Ctx<Msg>, work: Work) -> Result<(), Error> {
        if state.busy.contains(&work.row()) {
            state.line.push(work);
            return Self::show_line(state, ctx, work.row(), None);
        }
        Self::start(state, ctx, work)
    }

    fn start(state: &mut State, ctx: &mut Ctx<Msg>, work: Work) -> Result<(), Error> {
        state.busy.insert(work.row());
        let (id, _, _) = state.site(work.row()).ok_or(Error::UnknownRow)?;
        timer(ctx, id, state.row_work, Msg::WriteDone(work))
    }

    fn done(state: &mut State, ctx: &mut Ctx<Msg>, work: Work) -> Result<(), Error> {
        let row = work.row();
        let (done, op, amount, mut note, group) = match work {
            Work::Credit(place, _) => {
                let (done, group) = Self::credit(state, ctx, place, row)?;
                let op = if done { "posted" } else { "refused" };
                (done, op, None, Annotations::NONE, group)
            }
            Work::Sweep(_) => {
                let amount = state.balance(row);
                let group = if amount.is_zero() {
                    None
                } else {
                    let note = ctx.marker("sweep-posted")?;
                    Self::post_and_show(state, ctx, (row, Row::Merchant(HOT)), amount, note)?
                };
                // When no part has money, the sweep is at its end. That reply is not in the group of
                // its rows, so a step can start with it.
                if (1..=PARTS).all(|n| state.balance(Row::Part(n)).is_zero()) {
                    (true, "swept", None, ctx.marker("sweep-done")?, None)
                } else {
                    (true, "swept", None, Annotations::NONE, group)
                }
            }
            Work::Payout(_) => {
                if let (true, group) = Self::pay_out(state, ctx, row)? {
                    let note = ctx.marker("payout-done")?;
                    (true, "paid-out", Some(state.payout), note, group)
                } else {
                    // The refusal gives the balance of the row.
                    let note = ctx.marker("payout-refused")?;
                    (false, "refused", Some(state.balance(row)), note, None)
                }
            }
        };
        note.concurrent.clone_from(&group);
        let (_, _, edge) = state.site(row).ok_or(Error::UnknownEdge)?;
        let answer = Self::message(state, (edge, op, work), amount, Msg::Answer(work, done))?;
        ctx.send(answer.on_send(note))?;
        state.busy.remove(&row);
        if let Some(next) = state.line.iter().position(|w| w.row() == row) {
            let next = state.line.remove(next);
            Self::start(state, ctx, next)?;
            return Self::show_line(state, ctx, row, group);
        }
        Ok(())
    }

    /// Posts a payment, one time for each row. `false` if the customer has too little money.
    fn credit(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        place: u8,
        row: Row,
    ) -> Result<(bool, Option<Slug>), Error> {
        if let Some(done) = state.results.get(&(place, row)) {
            return Ok((*done, None));
        }
        let customer = state.customer(place);
        let amount = state.amount;
        let done = !state.balance(customer).checked_sub(amount)?.is_negative();
        state.results.insert((place, row), done);
        let mut group = None;
        if done {
            let posted = state.results.values().filter(|done| **done).count();
            let note = if place == state.own() {
                Self::mark(state, ctx, "debited")?
            } else if posted == HALF {
                Self::mark(state, ctx, "half")?
            } else {
                Self::mark(state, ctx, "posted")?
            };
            group = Self::post_and_show(state, ctx, (customer, row), amount, note)?;
        }
        Ok((done, group))
    }

    /// Pays the merchant from `row`, one time, if the row has sufficient money.
    fn pay_out(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        row: Row,
    ) -> Result<(bool, Option<Slug>), Error> {
        if let Some(done) = state.payout_result {
            return Ok((done, None));
        }
        let amount = state.payout;
        let mut group = None;
        let done = !state.balance(row).checked_sub(amount)?.is_negative();
        state.payout_result = Some(done);
        if done {
            state.paid_out = amount;
            let note = ctx.marker("payout-posted")?;
            group = Self::post_and_show(state, ctx, (row, Row::Payouts), amount, note)?;
        }
        Ok((done, group))
    }

    /// The state word of the partition of `row`: `in-line-5` when 5 writes wait, or `idle`.
    fn show_line(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        row: Row,
        group: Option<Slug>,
    ) -> Result<(), Error> {
        let at = state.place_of(row);
        let here = |work: &&Work| state.place_of(work.row()) == at;
        let word = match state.line.iter().filter(here).count() {
            0 => String::from("idle"),
            waiting => format!("in-line-{waiting}"),
        };
        if let Some((_, chip)) = state.boxes.get_mut(at) {
            let mut note = Annotations::NONE;
            note.concurrent = group;
            chip.set(ctx, &word, note)?;
        }
        Ok(())
    }

    // ---- The start ----

    /// The payments come, one each `gap`.
    fn start_payments(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let own = state.own();
        let (gap, limit, latency) = (state.gap, state.answer_limit, state.latency);
        for (n, payment) in state.payments.iter_mut().enumerate() {
            let at = times(gap, n)?;
            let place = u8::try_from(n).map_err(|_| Error::AmountOverflow)?;
            if place == own {
                timer(ctx, APP, at, Msg::PayDue(false))?;
                continue;
            }
            let end = at.checked_add(limit)?;
            payment.deadline = Time::ZERO.checked_add(end)?;
            timer(ctx, SERVICE, at.checked_add(latency)?, Msg::OtherDue(place))?;
            timer(ctx, SERVICE, end, Msg::LimitDue(place))?;
        }
        Ok(())
    }

    /// The payments are posted before the run starts. Each part has the sum of its payments.
    fn post_all(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        for n in 0..state.payments.len() {
            let place = u8::try_from(n).map_err(|_| Error::AmountOverflow)?;
            let payment = state.payment(place)?;
            let row = match state.part_from {
                _ if payment.merchant != HOT => Row::Merchant(payment.merchant),
                PartFrom::None => Row::Merchant(HOT),
                _ => Row::Part(slot(&payment.id, PARTS).saturating_add(1)),
            };
            let (customer, amount) = (state.customer(place), state.amount);
            if !state.balance(customer).checked_sub(amount)?.is_negative() {
                Self::post(state, customer, row, amount)?;
                state.results.insert((place, row), true);
            }
        }
        let at = Duration::from_millis(PAYOUT_AT)?;
        timer(ctx, SERVICE, at, Msg::PayoutDue)
    }
}

impl Model for AccountPartitioning {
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
        let mut actors = vec![actor(APP, "client")?, actor(SERVICE, "service")?];
        for (id, _, _) in boxes(params)? {
            actors.push(actor(id, "store")?);
        }
        Ok(actors)
    }

    fn edges(&self, params: &Params) -> Result<Vec<Edge>, Error> {
        let mut edges = vec![
            edge(APP_TO_PAYMENTS, APP, SERVICE)?,
            edge(PAYMENTS_TO_APP, SERVICE, APP)?,
        ];
        for (id, to, from) in boxes(params)? {
            edges.push(edge(to, SERVICE, id)?);
            edges.push(edge(from, id, SERVICE)?);
        }
        Ok(edges)
    }

    fn invariants(&self, _: &Params) -> Result<Vec<Box<dyn Invariant<State>>>, Error> {
        Ok(vec![
            Box::new(AnswerInTime {
                id: Slug::new(ANSWER_IN_TIME)?,
                unit: Slug::new("payments")?,
            }),
            Box::new(MerchantTotal(Slug::new(MERCHANT_TOTAL)?)),
            Box::new(PayoutCovered(Slug::new(PAYOUT_COVERED)?)),
        ])
    }

    fn init(&self, params: &Params, ctx: &mut Ctx<Msg>) -> Result<State, Error> {
        let mut state = Self::state(params, ctx)?;
        let opening = params.money(OPENING)?;
        for n in 1..=9 {
            Self::post(&mut state, Row::Bank, Row::Customer(n), opening)?;
        }
        if state.story == Story::Payments {
            Self::start_payments(&mut state, ctx)?;
        } else {
            Self::post_all(&mut state, ctx)?;
        }
        Self::open(&mut state, ctx)?;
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
            Msg::PayDue(again) => Self::app_pay(state, ctx, again),
            Msg::OtherDue(place) => Self::route(state, ctx, place),
            Msg::LimitDue(place) => Self::limit(state, ctx, place),
            Msg::Pay => Self::route(state, ctx, state.own()),
            Msg::Write(work) => Self::take(state, ctx, work),
            Msg::WriteDone(work) => Self::done(state, ctx, work),
            Msg::Answer(work, done) => Self::service_answer(state, ctx, work, done),
            Msg::Paid(paid) => Self::app_answer(state, ctx, paid),
            Msg::BalanceDue => {
                let note = Self::mark(state, ctx, "balance")?;
                let own = Work::Credit(state.own(), Row::Customer(1));
                let balance = Some(state.balance(Row::Customer(1)));
                let to = (PAYMENTS_TO_APP, "balance", own);
                let message = Self::message(state, to, balance, Msg::Balance)?;
                ctx.send(message.on_send(note)).map(|_| ())
            }
            Msg::Balance => Ok(()),
            Msg::PayoutDue => match (state.story, state.part_from) {
                (_, PartFrom::None) => Self::payout(state, ctx, Row::Merchant(HOT)),
                (Story::AfterSweep, _) => Self::sweep(state, ctx, 1),
                _ => Self::payout(state, ctx, Row::Part(1)),
            },
            Msg::SweepDue(part) => Self::sweep(state, ctx, part),
        }
    }
}
