//! Trace types that mirror trace contract v1.3 (`docs/trace-contract.md`,
//! `docs/contracts/trace-v1.schema.json`), and the recorder that builds them.
//!
//! The recorder checks the contract's rules as each event arrives, so a model cannot produce
//! a trace the checker (`tools/contracts/validate.mjs`) would refuse. A change to these types
//! is a contract change and needs the architecture gate.

use alloc::boxed::Box;
use alloc::collections::{BTreeMap, BTreeSet};
use alloc::string::String;
use alloc::vec::Vec;

use crate::clock::{Duration, Time};
use crate::content::Content;
use crate::error::Error;
use crate::ids::{ActorId, EdgeId, MsgId, Slug, Text};

/// The newest contract version this crate writes and reads (`major`, `minor`).
///
/// A trace carries the lowest version whose schema it meets ([`Trace::schema_version`]): 1.0
/// unless it uses a 1.1, 1.2 or 1.3 addition, so every trace an older reader could read still says
/// the older version.
pub const SCHEMA_VERSION: (u16, u16) = (1, 3);
/// The minor version that added quantity amounts to `invariant` events (issue #156).
pub const QUANTITY_AMOUNTS_MINOR: u16 = 1;
/// The minor version that added the `"at-most"` bound to `invariant` events (issue #156).
pub const AT_MOST_BOUND_MINOR: u16 = 2;
/// The minor version that added message content and links to `send` events (ADR-016).
pub const MESSAGE_CONTENT_MINOR: u16 = 3;
/// Most events in one trace.
pub const MAX_EVENTS: u32 = 100_000;
/// Most actors in one trace.
pub const MAX_ACTORS: usize = 64;
/// Most edges in one trace.
pub const MAX_EDGES: usize = 256;
/// Most faults in one trace.
pub const MAX_FAULTS: usize = 32;
/// Most fields in a row, a parameter map or a part of a message's content.
pub const MAX_FIELDS: usize = 32;
/// Most parameters on one fault.
pub const MAX_FAULT_PARAMS: usize = 16;
/// Most field changes in one `row-update`.
pub const MAX_CHANGES: usize = 32;
/// Longest rate string on the wire.
const RATE_MAX: usize = 40;
/// Most fractional digits in a rate.
const RATE_FRACTION_MAX: usize = 18;

/// ISO 4217 codes with no minor unit (precious metals, testing and fund codes). The contract
/// refuses them. This is the contract's rule (`validate.mjs`, `docs/trace-contract.md`); the
/// money types apply the stricter pinned table in `money::iso4217` on top of it. Moving the
/// contract to the table is a separate, architecture-gated change.
const NO_MINOR_UNIT: [&str; 13] = [
    "XAG", "XAU", "XBA", "XBB", "XBC", "XBD", "XDR", "XPD", "XPT", "XSU", "XTS", "XUA", "XXX",
];

/// An ISO 4217 alphabetic code: three upper-case letters, with a minor unit.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct CurrencyCode([u8; 3]);

impl CurrencyCode {
    /// Checks and wraps a code.
    ///
    /// # Errors
    /// [`Error::InvalidCurrency`] if `s` is not `^[A-Z]{3}$` or has no minor unit.
    pub fn new(s: &str) -> Result<Self, Error> {
        let bytes: [u8; 3] = s
            .as_bytes()
            .try_into()
            .map_err(|_| Error::InvalidCurrency)?;
        if !bytes.iter().all(u8::is_ascii_uppercase) || NO_MINOR_UNIT.contains(&s) {
            return Err(Error::InvalidCurrency);
        }
        Ok(Self(bytes))
    }

    /// The code as a string.
    #[must_use]
    pub fn as_str(&self) -> &str {
        core::str::from_utf8(&self.0).unwrap_or("")
    }
}

/// Money as the contract writes it: integer minor units and a currency code.
///
/// The engine's arithmetic type is `Money` (P0-12); this is only the wire shape.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct WireMoney {
    /// Amount in minor units of `currency`.
    pub minor: i128,
    /// The currency.
    pub currency: CurrencyCode,
}

impl WireMoney {
    /// An amount in minor units.
    #[must_use]
    pub const fn new(minor: i128, currency: CurrencyCode) -> Self {
        Self { minor, currency }
    }
}

/// A rate or ratio as a decimal string with at most 18 fractional digits (`"0.0025"`).
///
/// The arithmetic type is `Rate` (P0-12); this is only the wire shape.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct WireRate(String);

impl WireRate {
    /// Checks and wraps a decimal string (`^-?(0|[1-9][0-9]*)(\.[0-9]{1,18})?$`).
    ///
    /// # Errors
    /// [`Error::InvalidRate`] if `s` has another shape or is longer than 40 characters.
    pub fn new(s: &str) -> Result<Self, Error> {
        if s.len() > RATE_MAX {
            return Err(Error::InvalidRate);
        }
        let unsigned = s.strip_prefix('-').unwrap_or(s);
        let (whole, fraction) = match unsigned.split_once('.') {
            Some((w, f)) => (w, Some(f)),
            None => (unsigned, None),
        };
        let whole_ok = whole == "0" || is_digits_no_leading_zero(whole);
        // A negative zero ("-0", "-0.00") is refused, as `Money` refuses "-0".
        let is_zero = whole == "0" && fraction.is_none_or(|f| f.bytes().all(|b| b == b'0'));
        if s.starts_with('-') && is_zero {
            return Err(Error::InvalidRate);
        }
        let fraction_ok = fraction.is_none_or(|f| {
            !f.is_empty() && f.len() <= RATE_FRACTION_MAX && f.bytes().all(|b| b.is_ascii_digit())
        });
        if whole_ok && fraction_ok {
            Ok(Self(String::from(s)))
        } else {
            Err(Error::InvalidRate)
        }
    }

    /// The rate as a string.
    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

fn is_digits_no_leading_zero(s: &str) -> bool {
    let mut bytes = s.bytes();
    matches!(bytes.next(), Some(b'1'..=b'9')) && bytes.all(|b| b.is_ascii_digit())
}

/// A counted quantity with a unit (`{"qty": "1000", "unit": "milliseconds"}`).
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Quantity {
    /// The count.
    pub qty: i128,
    /// The unit slug.
    pub unit: Slug,
}

impl Quantity {
    /// A count in `unit`.
    #[must_use]
    pub const fn new(qty: i128, unit: Slug) -> Self {
        Self { qty, unit }
    }
}

/// An `invariant` amount (`measured`, `expected` or `discrepancy`): money, or, since contract
/// 1.1, a quantity with a unit (`{"qty": "110", "unit": "milliseconds"}`).
///
/// The three amounts of one event are all money in one currency or all quantities in one unit.
///
/// `Debug` shows the inner value only, so a money amount prints as it did before 1.1 and
/// digests of a trace's debug text (`tests/determinism.rs`) stay pinned.
#[derive(Clone, PartialEq, Eq, Hash)]
pub enum Amount {
    /// Money in minor units.
    Money(WireMoney),
    /// A count with a unit (contract 1.1).
    Quantity(Quantity),
}

impl Amount {
    /// The integer the amount carries: minor units of money, or the count of a quantity.
    #[must_use]
    pub const fn value(&self) -> i128 {
        match self {
            Self::Money(m) => m.minor,
            Self::Quantity(q) => q.qty,
        }
    }

    /// `true` when [`Amount::value`] is zero.
    #[must_use]
    pub const fn is_zero(&self) -> bool {
        self.value() == 0
    }

    /// The money, if this is money.
    #[must_use]
    pub const fn as_money(&self) -> Option<&WireMoney> {
        match self {
            Self::Money(m) => Some(m),
            Self::Quantity(_) => None,
        }
    }

    /// The quantity, if this is a quantity.
    #[must_use]
    pub const fn as_quantity(&self) -> Option<&Quantity> {
        match self {
            Self::Money(_) => None,
            Self::Quantity(q) => Some(q),
        }
    }

    /// `true` when `self` and `other` are the same kind in the same currency or unit, so one
    /// can be subtracted from the other.
    #[must_use]
    pub fn same_scale(&self, other: &Self) -> bool {
        match (self, other) {
            (Self::Money(a), Self::Money(b)) => a.currency == b.currency,
            (Self::Quantity(a), Self::Quantity(b)) => a.unit == b.unit,
            _ => false,
        }
    }

    /// The same kind, currency or unit as `self`, carrying `value`.
    #[must_use]
    pub fn with_value(&self, value: i128) -> Self {
        match self {
            Self::Money(m) => Self::Money(WireMoney::new(value, m.currency)),
            Self::Quantity(q) => Self::Quantity(Quantity::new(value, q.unit.clone())),
        }
    }
}

impl core::fmt::Debug for Amount {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        match self {
            Self::Money(m) => m.fmt(f),
            Self::Quantity(q) => q.fmt(f),
        }
    }
}

impl From<WireMoney> for Amount {
    fn from(m: WireMoney) -> Self {
        Self::Money(m)
    }
}

impl From<Quantity> for Amount {
    fn from(q: Quantity) -> Self {
        Self::Quantity(q)
    }
}

impl PartialEq<WireMoney> for Amount {
    fn eq(&self, other: &WireMoney) -> bool {
        self.as_money() == Some(other)
    }
}

/// A value in a store row, a parameter map or a row change.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Value {
    /// Free text.
    Text(Text),
    /// A boolean.
    Bool(bool),
    /// No value.
    Null,
    /// Money.
    Money(WireMoney),
    /// A rate.
    Rate(WireRate),
    /// A quantity.
    Quantity(Quantity),
}

/// A map of field slug to value, at most 32 entries. Keys are kept sorted, so iteration
/// order never depends on insertion order.
#[derive(Clone, Debug, Default, PartialEq, Eq, Hash)]
pub struct Fields(BTreeMap<Slug, Value>);

impl Fields {
    /// An empty map.
    #[must_use]
    pub const fn new() -> Self {
        Self(BTreeMap::new())
    }

    /// Sets `key` to `value`.
    ///
    /// # Errors
    /// [`Error::TooMany`] if this would make more than [`MAX_FIELDS`] entries.
    pub fn insert(&mut self, key: Slug, value: Value) -> Result<(), Error> {
        if !self.0.contains_key(&key) && self.0.len() >= MAX_FIELDS {
            return Err(Error::TooMany);
        }
        self.0.insert(key, value);
        Ok(())
    }

    /// The value for `key`, if set.
    #[must_use]
    pub fn get(&self, key: &Slug) -> Option<&Value> {
        self.0.get(key)
    }

    /// The entries in key order.
    pub fn iter(&self) -> impl Iterator<Item = (&Slug, &Value)> {
        self.0.iter()
    }

    /// Number of entries.
    #[must_use]
    pub fn len(&self) -> usize {
        self.0.len()
    }

    /// `true` when empty.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }
}

/// A declared participant. `kind` is a role slug the player maps to an icon.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Actor {
    /// Unique id.
    pub id: ActorId,
    /// Role slug (client, service, store, queue, ledger, rail, external).
    pub kind: Slug,
}

/// A declared directed channel between two actors.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Edge {
    /// Unique id, distinct from every actor id.
    pub id: EdgeId,
    /// Sending end.
    pub from: ActorId,
    /// Receiving end.
    pub to: ActorId,
}

/// The echo of one fault from the request's fault plan. Fault kinds are defined by P0-13.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct FaultEcho {
    /// Unique fault id.
    pub id: Slug,
    /// Fault kind slug.
    pub kind: Slug,
    /// The actor or edge it targets.
    pub target: Slug,
    /// Parameters, at most 16; `None` writes no `params` key.
    pub params: Option<Fields>,
}

/// The ten event kinds of contract v1.0.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Kind {
    /// `send`
    Send,
    /// `receive`
    Receive,
    /// `drop`
    Drop,
    /// `timeout`
    Timeout,
    /// `state`
    State,
    /// `row-insert`
    RowInsert,
    /// `row-update`
    RowUpdate,
    /// `post-entry`
    PostEntry,
    /// `invariant`
    Invariant,
    /// `marker`
    Marker,
}

impl Kind {
    /// The wire name.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Send => "send",
            Self::Receive => "receive",
            Self::Drop => "drop",
            Self::Timeout => "timeout",
            Self::State => "state",
            Self::RowInsert => "row-insert",
            Self::RowUpdate => "row-update",
            Self::PostEntry => "post-entry",
            Self::Invariant => "invariant",
            Self::Marker => "marker",
        }
    }
}

/// `send` payload.
#[derive(Clone, PartialEq, Eq, Hash)]
pub struct SendPayload {
    /// Message id, unique in the run.
    pub msg: MsgId,
    /// Operation slug.
    pub op: Slug,
    /// Business reference, such as a transfer id.
    pub reference: Option<Text>,
    /// Idempotency key.
    pub key: Option<Text>,
    /// Amount carried.
    pub amount: Option<WireMoney>,
    /// Attempt number, 1 to 1000.
    pub attempt: Option<u16>,
    /// `true` when a fault injected this message.
    pub injected: bool,
    /// The original message when a fault duplicated it.
    pub duplicate_of: Option<MsgId>,
    /// The request that this message answers (contract 1.3).
    pub reply_to: Option<MsgId>,
    /// The message that the sender received and made this one from (contract 1.3).
    pub made_from: Option<MsgId>,
    /// The message as it is on the wire (contract 1.3).
    pub content: Option<Box<Content>>,
}

/// `Debug` leaves out the fields of 1.3 when they are not set, so a payload prints as it did
/// before 1.3 and the digests of a trace's debug text (`tests/determinism.rs`) stay pinned.
impl core::fmt::Debug for SendPayload {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        let mut d = f.debug_struct("SendPayload");
        d.field("msg", &self.msg)
            .field("op", &self.op)
            .field("reference", &self.reference)
            .field("key", &self.key)
            .field("amount", &self.amount)
            .field("attempt", &self.attempt)
            .field("injected", &self.injected)
            .field("duplicate_of", &self.duplicate_of);
        if self.has_wire_view() {
            d.field("reply_to", &self.reply_to)
                .field("made_from", &self.made_from)
                .field("content", &self.content);
        }
        d.finish()
    }
}

impl SendPayload {
    /// A payload with only `msg` and `op`.
    #[must_use]
    pub const fn new(msg: MsgId, op: Slug) -> Self {
        Self {
            msg,
            op,
            reference: None,
            key: None,
            amount: None,
            attempt: None,
            injected: false,
            duplicate_of: None,
            reply_to: None,
            made_from: None,
            content: None,
        }
    }

    /// `true` when the payload carries content or a link, which needs contract 1.3.
    #[must_use]
    pub const fn has_wire_view(&self) -> bool {
        self.reply_to.is_some() || self.made_from.is_some() || self.content.is_some()
    }
}

/// `receive` payload.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct ReceivePayload {
    /// The message received.
    pub msg: MsgId,
    /// Extra milliseconds a delay fault added.
    pub delayed_by: Option<Duration>,
    /// `true` for a second or later delivery of the same message. On a first delivery it is
    /// allowed only when the message is a copy a fault made (sent with `duplicate_of`).
    pub duplicate: bool,
    /// `true` when a reorder fault delivered it out of send order.
    pub reordered: bool,
}

/// Why a message was lost.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum DropReason {
    /// A fault dropped it.
    Fault,
    /// A network partition.
    Partition,
    /// The receiver crashed.
    Crash,
    /// A queue or buffer was full.
    Overflow,
}

impl DropReason {
    /// The wire name.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Fault => "fault",
            Self::Partition => "partition",
            Self::Crash => "crash",
            Self::Overflow => "overflow",
        }
    }
}

/// `drop` payload.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct DropPayload {
    /// The message lost.
    pub msg: MsgId,
    /// Why.
    pub reason: DropReason,
}

/// `timeout` payload.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct TimeoutPayload {
    /// The message whose reply the actor stopped waiting for.
    pub msg: MsgId,
    /// How long it waited, in milliseconds.
    pub after: Duration,
}

/// `state` payload.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct StatePayload {
    /// State before.
    pub from: Slug,
    /// State after.
    pub to: Slug,
    /// `true` when a fault caused the transition (writes `"cause": "fault"`).
    pub caused_by_fault: bool,
    /// The entity's business reference.
    pub reference: Option<Text>,
    /// The entity's key.
    pub key: Option<Text>,
}

/// `row-insert` payload.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct RowInsertPayload {
    /// Table slug.
    pub table: Slug,
    /// Row key.
    pub key: Text,
    /// The row.
    pub row: Fields,
}

/// One field change in a `row-update`.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Change {
    /// Field slug.
    pub field: Slug,
    /// Value before.
    pub from: Value,
    /// Value after.
    pub to: Value,
}

/// `row-update` payload.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct RowUpdatePayload {
    /// Table slug.
    pub table: Slug,
    /// Row key.
    pub key: Text,
    /// One to 32 changes.
    pub changes: Vec<Change>,
}

/// Debit or credit.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Side {
    /// Debit (`Dr`).
    Dr,
    /// Credit (`Cr`).
    Cr,
}

/// `post-entry` payload.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct PostEntryPayload {
    /// Journal entry slug.
    pub entry: Slug,
    /// Transfer reference.
    pub transfer: Text,
    /// Account slug.
    pub account: Slug,
    /// Debit or credit.
    pub side: Side,
    /// Amount posted.
    pub amount: WireMoney,
}

/// Whether an invariant held.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum InvariantStatus {
    /// The discrepancy is zero.
    Holds,
    /// The discrepancy is not zero.
    Violated,
}

/// How `measured` is compared with `expected` (contract 1.2, issue #156).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
pub enum Bound {
    /// `measured` must equal `expected`: the discrepancy is `measured - expected`. The
    /// default, and the only rule before 1.2; the wire omits it.
    #[default]
    Exact,
    /// `measured` must be at most `expected`: the discrepancy is the overrun,
    /// `max(0, measured - expected)`. Quantities only; the wire says `"bound": "at-most"`.
    AtMost,
}

impl Bound {
    /// The discrepancy for `measured - expected = diff` under this bound.
    #[must_use]
    pub const fn discrepancy(self, diff: i128) -> i128 {
        match self {
            Self::Exact => diff,
            Self::AtMost => {
                if diff > 0 {
                    diff
                } else {
                    0
                }
            }
        }
    }

    /// The wire word, or `None` for the default, which the wire omits.
    #[must_use]
    pub const fn wire(self) -> Option<&'static str> {
        match self {
            Self::Exact => None,
            Self::AtMost => Some("at-most"),
        }
    }
}

/// `invariant` payload.
#[derive(Clone, PartialEq, Eq, Hash)]
pub struct InvariantPayload {
    /// Invariant slug.
    pub id: Slug,
    /// Derived from `discrepancy`.
    pub status: InvariantStatus,
    /// How `measured` is compared with `expected`; [`Bound::Exact`] unless the invariant is a
    /// bound on a quantity (contract 1.2).
    pub bound: Bound,
    /// What the system shows.
    pub measured: Amount,
    /// What it should show.
    pub expected: Amount,
    /// `measured - expected`, or under [`Bound::AtMost`] the overrun.
    pub discrepancy: Amount,
}

/// `Debug` leaves out an exact bound, so a payload prints as it did before 1.2 and the digests
/// of a trace's debug text (`tests/determinism.rs`) stay pinned.
impl core::fmt::Debug for InvariantPayload {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        let mut d = f.debug_struct("InvariantPayload");
        d.field("id", &self.id).field("status", &self.status);
        if self.bound != Bound::Exact {
            d.field("bound", &self.bound);
        }
        d.field("measured", &self.measured)
            .field("expected", &self.expected)
            .field("discrepancy", &self.discrepancy)
            .finish()
    }
}

impl InvariantPayload {
    /// Builds the payload, computing `discrepancy` and `status`. The amounts are both money
    /// or both quantities (contract 1.1).
    ///
    /// # Errors
    /// [`Error::CurrencyMismatch`] if two money amounts are in different currencies,
    /// [`Error::UnitMismatch`] if a quantity meets money or a quantity in another unit, or
    /// [`Error::InvariantArithmetic`] if the subtraction overflows.
    pub fn check(
        id: Slug,
        measured: impl Into<Amount>,
        expected: impl Into<Amount>,
    ) -> Result<Self, Error> {
        Self::check_bound(id, Bound::Exact, measured, expected)
    }

    /// Builds the payload under `bound`, computing `discrepancy` and `status`. An
    /// [`Bound::AtMost`] bound holds while `measured <= expected`; it applies to quantities
    /// only (contract 1.2).
    ///
    /// # Errors
    /// As [`InvariantPayload::check`], and [`Error::BoundOnMoney`] for an at-most bound on
    /// money.
    pub fn check_bound(
        id: Slug,
        bound: Bound,
        measured: impl Into<Amount>,
        expected: impl Into<Amount>,
    ) -> Result<Self, Error> {
        let (measured, expected) = (measured.into(), expected.into());
        if !measured.same_scale(&expected) {
            return Err(match (&measured, &expected) {
                (Amount::Money(_), Amount::Money(_)) => Error::CurrencyMismatch,
                _ => Error::UnitMismatch,
            });
        }
        if bound != Bound::Exact && measured.as_money().is_some() {
            return Err(Error::BoundOnMoney);
        }
        let diff = measured
            .value()
            .checked_sub(expected.value())
            .ok_or(Error::InvariantArithmetic)?;
        let gap = bound.discrepancy(diff);
        let discrepancy = measured.with_value(gap);
        Ok(Self {
            id,
            status: if gap == 0 {
                InvariantStatus::Holds
            } else {
                InvariantStatus::Violated
            },
            bound,
            measured,
            expected,
            discrepancy,
        })
    }

    /// `true` when the amounts are quantities, which needs contract 1.1.
    #[must_use]
    pub const fn is_quantity(&self) -> bool {
        matches!(self.measured, Amount::Quantity(_))
    }

    /// `true` when the payload carries a bound other than the default, which needs contract
    /// 1.2.
    #[must_use]
    pub const fn has_bound(&self) -> bool {
        !matches!(self.bound, Bound::Exact)
    }
}

/// What happened, by kind.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Payload {
    /// An actor sends a message on an edge.
    Send(SendPayload),
    /// An actor receives a message.
    Receive(ReceivePayload),
    /// A message is lost on an edge.
    Drop(DropPayload),
    /// An actor stops waiting for a reply.
    Timeout(TimeoutPayload),
    /// An actor or entity changes state.
    State(StatePayload),
    /// A store inserts a row.
    RowInsert(RowInsertPayload),
    /// A store changes a row.
    RowUpdate(RowUpdatePayload),
    /// A ledger posts one side of an entry.
    PostEntry(PostEntryPayload),
    /// A rule is checked.
    Invariant(InvariantPayload),
    /// A narration point.
    Marker,
}

impl Payload {
    /// The event kind.
    #[must_use]
    pub const fn kind(&self) -> Kind {
        match self {
            Self::Send(_) => Kind::Send,
            Self::Receive(_) => Kind::Receive,
            Self::Drop(_) => Kind::Drop,
            Self::Timeout(_) => Kind::Timeout,
            Self::State(_) => Kind::State,
            Self::RowInsert(_) => Kind::RowInsert,
            Self::RowUpdate(_) => Kind::RowUpdate,
            Self::PostEntry(_) => Kind::PostEntry,
            Self::Invariant(_) => Kind::Invariant,
            Self::Marker => Kind::Marker,
        }
    }
}

/// Optional narration fields on any event.
#[derive(Clone, Debug, Default, PartialEq, Eq, Hash)]
pub struct Annotations {
    /// Events sharing this slug are drawn in one bracket. A group needs two or more.
    pub concurrent: Option<Slug>,
    /// A narration marker a lesson step binds to; unique in the run.
    pub marker: Option<Slug>,
}

impl Annotations {
    /// No annotations.
    pub const NONE: Self = Self {
        concurrent: None,
        marker: None,
    };

    /// Only a marker.
    #[must_use]
    pub const fn marker(marker: Slug) -> Self {
        Self {
            concurrent: None,
            marker: Some(marker),
        }
    }

    /// Only a concurrent group.
    #[must_use]
    pub const fn concurrent(group: Slug) -> Self {
        Self {
            concurrent: Some(group),
            marker: None,
        }
    }
}

/// One recorded event.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Event {
    /// Position in the trace, from 0.
    pub seq: u32,
    /// Simulated time.
    pub t: Time,
    /// The acting actor, where the kind has one.
    pub actor: Option<ActorId>,
    /// The edge, for `send`, `receive` and `drop`.
    pub edge: Option<EdgeId>,
    /// Narration fields.
    pub annotations: Annotations,
    /// What happened.
    pub payload: Payload,
}

/// The run's header: what was run, with which seed and faults.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Header {
    /// Model slug.
    pub model: Slug,
    /// Scenario slug.
    pub scenario: Slug,
    /// The seed.
    pub seed: u64,
}

/// A complete, valid trace. Only the [`Recorder`] makes one.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Trace {
    header: Header,
    faults: Vec<FaultEcho>,
    actors: Vec<Actor>,
    edges: Vec<Edge>,
    events: Vec<Event>,
}

impl Trace {
    /// `(major, minor)` of the contract this trace follows: the lowest version whose schema
    /// it meets. 1.3 when a `send` event carries content or a link, 1.2 when an `invariant` event carries an `"at-most"` bound, 1.1 when one
    /// carries quantity amounts, otherwise 1.0, so a trace with no later addition is
    /// byte-identical to what an older writer made.
    #[must_use]
    pub fn schema_version(&self) -> (u16, u16) {
        let mut minor = 0;
        for e in &self.events {
            let needs = match &e.payload {
                Payload::Send(p) if p.has_wire_view() => MESSAGE_CONTENT_MINOR,
                Payload::Invariant(p) if p.has_bound() => AT_MOST_BOUND_MINOR,
                Payload::Invariant(p) if p.is_quantity() => QUANTITY_AMOUNTS_MINOR,
                _ => 0,
            };
            minor = minor.max(needs);
        }
        (SCHEMA_VERSION.0, minor)
    }

    /// Model, scenario and seed.
    #[must_use]
    pub const fn header(&self) -> &Header {
        &self.header
    }

    /// Faults in declaration order.
    #[must_use]
    pub fn faults(&self) -> &[FaultEcho] {
        &self.faults
    }

    /// Actors in declaration order.
    #[must_use]
    pub fn actors(&self) -> &[Actor] {
        &self.actors
    }

    /// Edges in declaration order.
    #[must_use]
    pub fn edges(&self) -> &[Edge] {
        &self.edges
    }

    /// Events in `seq` order.
    #[must_use]
    pub fn events(&self) -> &[Event] {
        &self.events
    }
}

/// What the recorder keeps about each `send`: the edge it went on, and the original message
/// when it is a fault-made copy.
#[derive(Clone, Debug, PartialEq, Eq)]
struct Sent {
    edge: EdgeId,
    duplicate_of: Option<MsgId>,
}

/// Builds a [`Trace`], checking every contract rule as events arrive.
#[derive(Clone, Debug)]
pub struct Recorder {
    trace: Trace,
    max_events: u32,
    last_t: Time,
    actors: BTreeMap<ActorId, usize>,
    edges: BTreeMap<EdgeId, usize>,
    sent: BTreeMap<MsgId, Sent>,
    received: BTreeSet<MsgId>,
    markers: BTreeSet<Slug>,
    groups: BTreeMap<Slug, u32>,
}

impl Recorder {
    /// A recorder for one run, holding at most `max_events` events.
    ///
    /// # Errors
    /// [`Error::LimitTooHigh`] if `max_events` is above [`MAX_EVENTS`].
    pub fn new(header: Header, max_events: u32) -> Result<Self, Error> {
        if max_events > MAX_EVENTS {
            return Err(Error::LimitTooHigh);
        }
        Ok(Self {
            trace: Trace {
                header,
                faults: Vec::new(),
                actors: Vec::new(),
                edges: Vec::new(),
                events: Vec::new(),
            },
            max_events,
            last_t: Time::ZERO,
            actors: BTreeMap::new(),
            edges: BTreeMap::new(),
            sent: BTreeMap::new(),
            received: BTreeSet::new(),
            markers: BTreeSet::new(),
            groups: BTreeMap::new(),
        })
    }

    fn id_taken(&self, s: &Slug) -> bool {
        self.actors.contains_key(&ActorId::from(s.clone()))
            || self.edges.contains_key(&EdgeId::from(s.clone()))
    }

    /// Declares an actor.
    ///
    /// # Errors
    /// [`Error::DuplicateId`] or [`Error::TooMany`].
    pub fn declare_actor(&mut self, actor: Actor) -> Result<(), Error> {
        if self.id_taken(actor.id.slug()) {
            return Err(Error::DuplicateId);
        }
        if self.trace.actors.len() >= MAX_ACTORS {
            return Err(Error::TooMany);
        }
        self.actors
            .insert(actor.id.clone(), self.trace.actors.len());
        self.trace.actors.push(actor);
        Ok(())
    }

    /// Declares an edge between two declared actors.
    ///
    /// # Errors
    /// [`Error::DuplicateId`], [`Error::UnknownActor`] or [`Error::TooMany`].
    pub fn declare_edge(&mut self, edge: Edge) -> Result<(), Error> {
        if self.id_taken(edge.id.slug()) {
            return Err(Error::DuplicateId);
        }
        if !self.actors.contains_key(&edge.from) || !self.actors.contains_key(&edge.to) {
            return Err(Error::UnknownActor);
        }
        if self.trace.edges.len() >= MAX_EDGES {
            return Err(Error::TooMany);
        }
        self.edges.insert(edge.id.clone(), self.trace.edges.len());
        self.trace.edges.push(edge);
        Ok(())
    }

    /// Records the echo of a fault whose target is a declared actor or edge.
    ///
    /// # Errors
    /// [`Error::UnknownTarget`], [`Error::DuplicateId`] or [`Error::TooMany`].
    pub fn declare_fault(&mut self, fault: FaultEcho) -> Result<(), Error> {
        if !self.id_taken(&fault.target) {
            return Err(Error::UnknownTarget);
        }
        if self.trace.faults.iter().any(|f| f.id == fault.id) {
            return Err(Error::DuplicateId);
        }
        if self.trace.faults.len() >= MAX_FAULTS
            || fault
                .params
                .as_ref()
                .is_some_and(|p| p.len() > MAX_FAULT_PARAMS)
        {
            return Err(Error::TooMany);
        }
        self.trace.faults.push(fault);
        Ok(())
    }

    /// The edge declared under `id`.
    #[must_use]
    pub fn edge(&self, id: &EdgeId) -> Option<&Edge> {
        self.edges.get(id).and_then(|&n| self.trace.edges.get(n))
    }

    /// The declared actors, in order.
    #[must_use]
    pub fn actors(&self) -> &[Actor] {
        &self.trace.actors
    }

    /// The declared edges, in order.
    #[must_use]
    pub fn edges(&self) -> &[Edge] {
        &self.trace.edges
    }

    /// `true` if `id` is a declared actor.
    #[must_use]
    pub fn has_actor(&self, id: &ActorId) -> bool {
        self.actors.contains_key(id)
    }

    /// The edge a message was sent on, if it was sent.
    #[must_use]
    pub fn sent_on(&self, msg: &MsgId) -> Option<&EdgeId> {
        self.sent.get(msg).map(|s| &s.edge)
    }

    /// `true` if `msg` was sent with `duplicate_of`, as a copy a fault made.
    #[must_use]
    pub fn is_copy(&self, msg: &MsgId) -> bool {
        self.sent.get(msg).is_some_and(|s| s.duplicate_of.is_some())
    }

    /// `true` if `msg` has been received at least once.
    #[must_use]
    pub fn was_received(&self, msg: &MsgId) -> bool {
        self.received.contains(msg)
    }

    /// Number of events recorded so far.
    #[must_use]
    pub fn len(&self) -> usize {
        self.trace.events.len()
    }

    /// `true` when the trace holds as many events as its limit allows.
    #[must_use]
    pub fn is_full(&self) -> bool {
        u32::try_from(self.trace.events.len()).map_or(true, |n| n >= self.max_events)
    }

    /// `true` before the first event.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.trace.events.is_empty()
    }

    /// Checks and appends one event at time `t`, returning its `seq`.
    ///
    /// # Errors
    /// Any rule the contract states for this kind; see [`Error`]. On error nothing is
    /// recorded.
    pub fn record(
        &mut self,
        t: Time,
        actor: Option<ActorId>,
        edge: Option<EdgeId>,
        annotations: Annotations,
        payload: Payload,
    ) -> Result<u32, Error> {
        let seq = u32::try_from(self.trace.events.len()).map_err(|_| Error::EventLimit)?;
        if seq >= self.max_events {
            return Err(Error::EventLimit);
        }
        if t < self.last_t {
            return Err(Error::TimeWentBackwards);
        }
        Self::check_shape(payload.kind(), actor.as_ref(), edge.as_ref(), &annotations)?;
        if actor.as_ref().is_some_and(|a| !self.actors.contains_key(a)) {
            return Err(Error::UnknownActor);
        }
        let edge_decl = match &edge {
            Some(e) => Some(self.edge(e).ok_or(Error::UnknownEdge)?),
            None => None,
        };
        if annotations
            .marker
            .as_ref()
            .is_some_and(|m| self.markers.contains(m))
        {
            return Err(Error::DuplicateMarker);
        }
        self.check_payload(&payload, actor.as_ref(), edge_decl)?;

        // Every check passed: commit.
        match &payload {
            Payload::Send(p) => {
                if let Some(e) = &edge {
                    self.sent.insert(
                        p.msg.clone(),
                        Sent {
                            edge: e.clone(),
                            duplicate_of: p.duplicate_of.clone(),
                        },
                    );
                }
            }
            Payload::Receive(p) => {
                self.received.insert(p.msg.clone());
            }
            _ => {}
        }
        if let Some(m) = &annotations.marker {
            self.markers.insert(m.clone());
        }
        if let Some(g) = &annotations.concurrent {
            let count = self.groups.entry(g.clone()).or_insert(0);
            *count = count.checked_add(1).ok_or(Error::CounterOverflow)?;
        }
        self.last_t = t;
        self.trace.events.push(Event {
            seq,
            t,
            actor,
            edge,
            annotations,
            payload,
        });
        Ok(seq)
    }

    /// Which of `actor`, `edge` and `marker` each kind needs (N), allows (A) or forbids (F).
    fn check_shape(
        kind: Kind,
        actor: Option<&ActorId>,
        edge: Option<&EdgeId>,
        annotations: &Annotations,
    ) -> Result<(), Error> {
        #[derive(PartialEq)]
        enum Rule {
            Needs,
            Allows,
            Forbids,
        }
        use Rule::{Allows, Forbids, Needs};
        let (actor_rule, edge_rule, marker_rule) = match kind {
            Kind::Send | Kind::Receive => (Needs, Needs, Allows),
            Kind::Drop => (Forbids, Needs, Allows),
            Kind::Timeout | Kind::State | Kind::RowInsert | Kind::RowUpdate | Kind::PostEntry => {
                (Needs, Forbids, Allows)
            }
            Kind::Invariant => (Forbids, Forbids, Allows),
            Kind::Marker => (Allows, Forbids, Needs),
        };
        let fits = |rule: &Rule, present: bool| match rule {
            Needs => present,
            Allows => true,
            Forbids => !present,
        };
        if fits(&actor_rule, actor.is_some())
            && fits(&edge_rule, edge.is_some())
            && fits(&marker_rule, annotations.marker.is_some())
        {
            Ok(())
        } else {
            Err(Error::Shape(kind))
        }
    }

    fn check_payload(
        &self,
        payload: &Payload,
        actor: Option<&ActorId>,
        edge: Option<&Edge>,
    ) -> Result<(), Error> {
        match payload {
            Payload::Send(p) => {
                if edge.is_some_and(|e| Some(&e.from) != actor) {
                    return Err(Error::WrongSender);
                }
                if self.sent.contains_key(&p.msg) {
                    return Err(Error::DuplicateMessage);
                }
                if p.duplicate_of
                    .as_ref()
                    .is_some_and(|d| !self.sent.contains_key(d))
                {
                    return Err(Error::UnknownMessage);
                }
                if p.attempt.is_some_and(|a| !(1..=1000).contains(&a)) {
                    return Err(Error::Shape(Kind::Send));
                }
                for (link, is_reply) in [(&p.reply_to, true), (&p.made_from, false)] {
                    if let Some(msg) = link {
                        self.check_link(msg, is_reply, actor, edge)?;
                    }
                }
                if p.content
                    .as_ref()
                    .is_some_and(|c| !c.agrees(p.key.as_ref(), p.amount.as_ref()))
                {
                    return Err(Error::ContentMismatch);
                }
            }
            Payload::Receive(p) => {
                self.check_sent_on(&p.msg, edge)?;
                if edge.is_some_and(|e| Some(&e.to) != actor) {
                    return Err(Error::WrongReceiver);
                }
                let first = !self.received.contains(&p.msg);
                if !p.duplicate && !first {
                    return Err(Error::AlreadyReceived);
                }
                // On a first delivery the flag is allowed only for a copy a fault made.
                if p.duplicate && first && !self.is_copy(&p.msg) {
                    return Err(Error::DuplicateFlagOnOriginal);
                }
            }
            Payload::Drop(p) => self.check_sent_on(&p.msg, edge)?,
            Payload::Timeout(p) => {
                if !self.sent.contains_key(&p.msg) {
                    return Err(Error::UnknownMessage);
                }
            }
            Payload::RowUpdate(p) => {
                if p.changes.is_empty() || p.changes.len() > MAX_CHANGES {
                    return Err(Error::Shape(Kind::RowUpdate));
                }
            }
            Payload::Invariant(p) => {
                if !p.measured.same_scale(&p.expected) || !p.measured.same_scale(&p.discrepancy) {
                    let money = p.measured.as_money().is_some()
                        && p.expected.as_money().is_some()
                        && p.discrepancy.as_money().is_some();
                    return Err(if money {
                        Error::CurrencyMismatch
                    } else {
                        Error::UnitMismatch
                    });
                }
                if p.has_bound() && p.measured.as_money().is_some() {
                    return Err(Error::BoundOnMoney);
                }
                let gap = p
                    .measured
                    .value()
                    .checked_sub(p.expected.value())
                    .map(|diff| p.bound.discrepancy(diff));
                let holds = p.discrepancy.is_zero();
                if gap != Some(p.discrepancy.value())
                    || holds != (p.status == InvariantStatus::Holds)
                {
                    return Err(Error::InvariantArithmetic);
                }
            }
            Payload::State(_) | Payload::RowInsert(_) | Payload::PostEntry(_) | Payload::Marker => {
            }
        }
        Ok(())
    }

    fn check_sent_on(&self, msg: &MsgId, edge: Option<&Edge>) -> Result<(), Error> {
        let sent = self.sent.get(msg).ok_or(Error::UnknownMessage)?;
        if edge.is_some_and(|e| e.id != sent.edge) {
            return Err(Error::WrongEdge);
        }
        Ok(())
    }

    /// The sender of a message with a link received the message that the link names, and a reply
    /// goes back to the actor that sent the request.
    fn check_link(
        &self,
        msg: &MsgId,
        is_reply: bool,
        actor: Option<&ActorId>,
        edge: Option<&Edge>,
    ) -> Result<(), Error> {
        let sent = self.sent.get(msg).ok_or(Error::UnknownMessage)?;
        let route = self.edge(&sent.edge).ok_or(Error::UnknownEdge)?;
        if Some(&route.to) != actor
            || !self.received.contains(msg)
            || (is_reply && edge.is_some_and(|e| e.to != route.from))
        {
            return Err(Error::WrongLink);
        }
        Ok(())
    }

    /// Ends the run and returns the trace.
    ///
    /// # Errors
    /// [`Error::NoActors`] if no actor was declared (the contract needs at least one), or
    /// [`Error::LoneConcurrent`] if a `concurrent` group has only one event.
    pub fn finish(self) -> Result<Trace, Error> {
        if self.trace.actors.is_empty() {
            return Err(Error::NoActors);
        }
        if self.groups.values().any(|&n| n < 2) {
            return Err(Error::LoneConcurrent);
        }
        Ok(self.trace)
    }
}
