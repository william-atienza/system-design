//! Typed errors. The engine never panics; every failure is one of these.

use core::fmt;

use crate::fault::FaultError;
use crate::model::ParamError;
use crate::trace::Kind;

/// Everything that can go wrong while building or running a simulation.
///
/// Each variant names one broken rule, so a caller (and later the WASM error object,
/// P0-16) can map it to a contract error code without parsing text.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[non_exhaustive]
pub enum Error {
    /// A slug is empty, too long or not `^[a-z][a-z0-9]*(-[a-z0-9]+)*$`.
    InvalidSlug,
    /// Free text is longer than 256 characters, or has a control, bidirectional, invisible or
    /// noncharacter code point.
    InvalidText,
    /// A wire currency code is not three upper-case letters, or is one of the codes the
    /// contract refuses for having no minor unit. A code can be valid on the wire and still
    /// be [`Error::UnknownCurrency`] to the money types.
    InvalidCurrency,
    /// A rate string is not a decimal with at most 18 fractional digits.
    InvalidRate,
    /// An integer string is outside the contract's 40-character limit.
    InvalidInteger,
    /// A simulated time or duration is above 2^53 - 1 milliseconds.
    TimeOverflow,
    /// The clock was asked to move backwards.
    TimeWentBackwards,
    /// The run recorded as many events as its limit allows.
    EventLimit,
    /// The run processed as many queue items as its limit allows.
    StepLimit,
    /// The configured event limit is above the contract's 100,000.
    LimitTooHigh,
    /// An internal counter would overflow.
    CounterOverflow,
    /// More than 64 actors, 256 edges, 32 faults, 32 fields or 100,000 pending timers.
    TooMany,
    /// An actor or edge id is declared twice, or an edge reuses an actor id.
    DuplicateId,
    /// An event names an actor that was never declared.
    UnknownActor,
    /// An event names an edge that was never declared.
    UnknownEdge,
    /// A fault targets something that is neither a declared actor nor a declared edge.
    UnknownTarget,
    /// A `send` does not start at the edge's `from` actor.
    WrongSender,
    /// A `receive` does not end at the edge's `to` actor.
    WrongReceiver,
    /// A message id is sent twice. A copy a fault sends gets its own id and `duplicate_of`.
    DuplicateMessage,
    /// A message id was never sent, or `duplicate_of` names one that was never sent.
    UnknownMessage,
    /// A `receive` or `drop` names a message sent on a different edge.
    WrongEdge,
    /// A message is received a second time without the `duplicate` flag.
    AlreadyReceived,
    /// A first `receive` carries `duplicate: true`, but its message is not a copy (its
    /// `send` had no `duplicate_of`).
    DuplicateFlagOnOriginal,
    /// A message has no scheduled delivery to drop.
    NotInFlight,
    /// A marker slug is used twice.
    DuplicateMarker,
    /// A `concurrent` group has fewer than two events.
    LoneConcurrent,
    /// An event has an `actor`, `edge` or `marker` its kind does not allow, or lacks one it needs.
    Shape(Kind),
    /// Send, receive and drop go through the engine's message primitives, not `record`.
    UsePrimitive(Kind),
    /// The name of a content field is not 1 to 64 ASCII letters, digits, `_`, `-` and dots
    /// between levels, or does not start with a letter.
    InvalidFieldName,
    /// A part of a message's content has a field twice, or a body field is both a value and a
    /// level.
    DuplicateField,
    /// `key` or `amount` of a message differs from the same field in its content.
    ContentMismatch,
    /// `reply_to` or `made_from` names a message that the sender did not receive, or a reply
    /// does not go back to the actor that sent the request.
    WrongLink,
    /// Invariant amounts are in different currencies.
    CurrencyMismatch,
    /// Invariant amounts mix money and quantities, or quantities in different units.
    UnitMismatch,
    /// Invariant `discrepancy` is not `measured` minus `expected`, or `status` disagrees with it.
    InvariantArithmetic,
    /// An invariant on money carries an `"at-most"` bound, which applies to quantities only.
    BoundOnMoney,
    /// A random range was empty.
    EmptyRange,
    /// A timer id is unknown or already fired.
    UnknownTimer,
    /// The run ended with no actor declared; the contract needs at least one.
    NoActors,
    /// A currency code is not in the pinned ISO 4217 table, so the engine cannot do
    /// arithmetic in it ([`crate::money::Currency`]).
    UnknownCurrency,
    /// Money or rate arithmetic would overflow.
    AmountOverflow,
    /// Division by zero, or an allocation whose weights sum to zero.
    DivideByZero,
    /// A minor-unit string is not `^(0|-?[1-9][0-9]*)$` or is longer than 40 characters.
    InvalidAmount,
    /// A fault in the plan is invalid; the inner error names which one and why.
    Fault(FaultError),
    /// A fault plan was installed after the run started, or twice.
    FaultPlanTooLate,
    /// A crashed actor tried to send.
    ActorCrashed,
    /// A model used a message id in the engine's reserved `inj-` range.
    ReservedMessageId,
    /// A model declared no invariant, or more than four.
    InvariantCount,
    /// A model parameter is invalid; the inner error names which one and why.
    Param(ParamError),
    /// A model read a parameter it does not declare, or as the wrong kind.
    UndeclaredParam,
    /// A model recorded a marker it does not declare.
    UndeclaredMarker,
    /// A store table already has a row with this key.
    DuplicateRow,
    /// A store table has no row with this key.
    UnknownRow,
    /// A store table already shows its four rows.
    TableFull,
    /// A concurrent pair has a request with no step or more than six, or both requests
    /// share a reference.
    InvalidPair,
    /// A schedule is not one to twelve `a` and `b` letters, or does not fit its pair.
    InvalidSchedule,
    /// A rail fault matched a message without a reference and an amount.
    NotRailItem,
}

impl Error {
    /// A short, stable description, safe to show a learner.
    #[must_use]
    pub const fn message(self) -> &'static str {
        match self {
            Self::InvalidSlug => "invalid slug",
            Self::InvalidText => "text too long, or with a control or invisible character",
            Self::InvalidCurrency => "invalid currency code",
            Self::InvalidRate => "invalid rate",
            Self::InvalidInteger => "invalid integer string",
            Self::TimeOverflow => "simulated time out of range",
            Self::TimeWentBackwards => "simulated time went backwards",
            Self::EventLimit => "event limit reached",
            Self::StepLimit => "step limit reached",
            Self::LimitTooHigh => "configured limit above the contract maximum",
            Self::CounterOverflow => "counter overflow",
            Self::TooMany => "too many actors, edges, faults or fields",
            Self::DuplicateId => "duplicate id",
            Self::UnknownActor => "unknown actor",
            Self::UnknownEdge => "unknown edge",
            Self::UnknownTarget => "unknown fault target",
            Self::WrongSender => "send does not start at the edge's from actor",
            Self::WrongReceiver => "receive does not end at the edge's to actor",
            Self::DuplicateMessage => "message id sent twice",
            Self::UnknownMessage => "message was never sent",
            Self::WrongEdge => "message was sent on a different edge",
            Self::AlreadyReceived => "message received twice without the duplicate flag",
            Self::DuplicateFlagOnOriginal => {
                "first delivery of an original message marked as a duplicate"
            }
            Self::NotInFlight => "message is not in flight",
            Self::DuplicateMarker => "marker used twice",
            Self::LoneConcurrent => "concurrent group has fewer than two events",
            Self::Shape(_) => "event fields do not fit its kind",
            Self::UsePrimitive(_) => "use the engine's message primitives for this kind",
            Self::InvalidFieldName => "invalid content field name",
            Self::DuplicateField => "content field used twice",
            Self::ContentMismatch => "key or amount differs from the content",
            Self::WrongLink => "a reply or a forwarded message names the wrong message",
            Self::CurrencyMismatch => "currencies differ",
            Self::UnitMismatch => "invariant amounts differ in kind or unit",
            Self::InvariantArithmetic => "invariant arithmetic does not add up",
            Self::BoundOnMoney => "an at-most bound applies to quantity amounts only",
            Self::EmptyRange => "empty random range",
            Self::UnknownTimer => "unknown timer",
            Self::NoActors => "no actor declared",
            Self::UnknownCurrency => "currency not in the ISO 4217 table",
            Self::AmountOverflow => "amount out of range",
            Self::DivideByZero => "division by zero",
            Self::InvalidAmount => "invalid minor-unit amount",
            Self::Fault(e) => e.problem.message(),
            Self::FaultPlanTooLate => "fault plan installed after the run started",
            Self::ActorCrashed => "a crashed actor cannot send",
            Self::ReservedMessageId => "message ids starting with inj- are reserved for faults",
            Self::InvariantCount => "a model declares one to four invariants",
            Self::Param(e) => e.problem.message(),
            Self::UndeclaredParam => "the model reads a parameter it does not declare",
            Self::UndeclaredMarker => "the model records a marker it does not declare",
            Self::DuplicateRow => "row key already in the table",
            Self::UnknownRow => "no row with this key in the table",
            Self::TableFull => "a store table shows at most four rows",
            Self::InvalidPair => "a concurrent pair has one to six steps per request",
            Self::InvalidSchedule => "a schedule is a and b letters that fit the pair",
            Self::NotRailItem => "a rail fault needs a message with a reference and an amount",
        }
    }
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Shape(kind) | Self::UsePrimitive(kind) => {
                write!(f, "{}: {}", self.message(), kind.as_str())
            }
            Self::Fault(e) => fmt::Display::fmt(e, f),
            Self::Param(e) => fmt::Display::fmt(e, f),
            _ => f.write_str(self.message()),
        }
    }
}

impl core::error::Error for Error {}
