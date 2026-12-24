//! One event in three formats (P1-270, lesson D7): JSON, Protobuf and Avro carry the same
//! payment event through the same schema change (MF-132, MF-133, MF-134).
//!
//! # The model
//!
//! Each payment has a fee. The payments service writes one event for each payment. The fee
//! service reads the event and posts the fee. The two services do not release at the same time,
//! so one of them has the old schema for some time. [`codec`] makes the bytes of each event, and
//! the fee service decodes those bytes with its own schema. No outcome is written in the model
//! by hand.
//!
//! 1. If `change` is not `none`, the payments service asks the registry to register the new
//!    schema (`reg`). The registry applies its check and answers `yes` or `no`.
//! 2. After `yes`, one service releases the change (`release`). After `no`, neither does.
//! 3. The payments service writes the events (`evt`) to the broker, one every `gap`. The broker
//!    keeps each event in its log and delivers it.
//! 4. The fee service decodes the event, posts the fee and answers `ack`. If it cannot read a
//!    value that it needs, it posts nothing and answers `hold`. The event stays in the log.
//!
//! The fee service posts a fee only one time for each payment ID that it reads.
//!
//! # The event
//!
//! | Field | Number | Holds |
//! | --- | --- | --- |
//! | `id` | 1 | The payment ID: 9007199254740992 (2^53) for payment 1, then one more each time |
//! | `amount` | 2 | Integer minor units |
//! | `currency` | 3 | The ISO 4217 code |
//! | `fee` | 4 | Integer minor units |
//!
//! | `change` | Version 2 | Version 3 |
//! | --- | --- | --- |
//! | `rename-fee` | `fee` becomes `fee_amount`, with the same number 4 | |
//! | `reuse-number` | `fee` moves to number 5, and 4 is free. No service releases it | `discount` gets number 4 |
//! | `add-field` | `discount` is added, with number 5 | |
//!
//! `reuse-number` starts with versions 1 and 2 in the registry. `discount` has the default null.
//! `fee_amount` has the default null, or zero if `fee-default` is `zero`.
//!
//! # The check
//!
//! `check` is `none`, `backward` (new reader, old event) or `both` (also old reader, new event).
//! `versions` picks the versions that it compares with: the `latest`, or `all`.
//!
//! - JSON and Avro find a field by its name. The check refuses a reader field that the writer
//!   does not have, if that field has no default.
//! - Protobuf finds a field by its number. The check refuses a number that has a second name.
//!   This rule is strict: it also refuses a rename, which is safe in the binary form.
//!
//! The check cannot see that a default of zero is wrong for a fee. It accepts the rename then.
//!
//! JSON and Protobuf have a registry only when `check` is not `none`. Avro always has one: the
//! fee service gets the schema of the writer from it (`get`, `def`), one time for each version.
//!
//! # Actors and edges
//!
//! | Actor | Kind | Role |
//! | --- | --- | --- |
//! | `payments` | `service` | Writes the events |
//! | `registry` | `store` | The `schemas` table; not declared if the run does not use it |
//! | `broker` | `queue` | The event log, table `log` |
//! | `fees` | `service` | Reads the events; its `event` table shows the last event field by field |
//! | `fee-records` | `store` | The `fees` table: one row for each fee that is posted |
//!
//! | Edge | From | To | Carries |
//! | --- | --- | --- | --- |
//! | `payments-to-registry` | `payments` | `registry` | `reg` |
//! | `registry-to-payments` | `registry` | `payments` | `yes`, `no` |
//! | `payments-to-broker` | `payments` | `broker` | `evt` |
//! | `broker-to-fees` | `broker` | `fees` | `evt` |
//! | `fees-to-broker` | `fees` | `broker` | `ack`, `hold` |
//! | `fees-to-registry` | `fees` | `registry` | `get` (Avro only) |
//! | `registry-to-fees` | `registry` | `fees` | `def` (Avro only) |
//!
//! With `reader` = `partner`, the reader is another company. It has no schema and no access to
//! the registry, so the last two edges are not declared.
//!
//! # Tables
//!
//! - `schemas`: key `v1`, `v2`, `v3`. `status` is `accepted` or `rejected`.
//! - `log`: key `p1` and so on. `version` is the schema of the writer, `size` is the number of
//!   bytes, and `status` is `pending`, `delivered` or `held`.
//! - `event`: key the field name, or the field number in Protobuf. `sent-as` and `read-as` are
//!   the names on the two sides. `sent` and `read` are the values. `status` is `delivered` (the
//!   value and its meaning are right), `failed` (a wrong value), `lost` (no value), `ignored`
//!   (the reader does not know the field) or `empty` (a new field that an old event does not
//!   have). `currency` has no row, because a table has four.
//! - `fees`: key `p1` and so on, with `fee` and `status` `posted`.
//!
//! # Parameters
//!
//! | Name | Kind | Default | Bounds |
//! | --- | --- | --- | --- |
//! | `format` | choice | `avro` | `json`, `protobuf`, `avro` |
//! | `change` | choice | `rename-fee` | `none`, `rename-fee`, `reuse-number`, `add-field` |
//! | `check` | choice | `both` | `none`, `backward`, `both` |
//! | `versions` | choice | `all` | `latest`, `all` |
//! | `release` | choice | `writer-first` | `writer-first`: old reader, new events. `reader-first`: new reader, old events (a replay) |
//! | `reader` | choice | `service` | `service`, `partner` |
//! | `fee-default` | choice | `none` | `none` (required), `null`, `zero`; the default of `fee` in version 1 |
//! | `id-type` | choice | `text` | `text`, `number` |
//! | `payments` | quantity, `payments` | 2 | 1 to 4 |
//! | `gap` | quantity, `milliseconds` | 400 | 1 to 60,000 |
//! | `amount` | money | 120.00 EUR | 1 to 10^12 minor units; EUR, PHP, JPY or KWD |
//! | `fee` | money | 1.50 EUR | 0 to 10^12 minor units; the currency of `amount` |
//! | `discount` | money | 5.00 EUR | 1 to 10^12 minor units; the currency of `amount` |
//! | `latency` | quantity, `milliseconds` | 20 | 1 to 60,000; every edge |
//! | `retry-after` | quantity, `milliseconds` | 200 | 1 to 60,000 |
//!
//! A non-zero `fee` in another currency than `amount` ends the run with
//! [`Error::CurrencyMismatch`]. So does the `discount`, if the change adds that field. The
//! defaults are in EUR, so a run in another currency gives each of these values.
//!
//! proto3 has no required field. In Protobuf, `none` and `null` both make the field `optional`,
//! and `zero` gives it implicit presence.
//!
//! A JSON reader converts a number to double precision ([`codec::double_precision`]). An amount
//! is a JSON string in each run.
//!
//! # Faults
//!
//! `dependency-down`, `delay` and `duplicate`. `dependency-down` on `registry` is the one that
//! teaches: the Avro reader waits, and the JSON and Protobuf readers do not need the registry.
//! The broker delivers an event again after `retry-after`, and the wait doubles. After
//! [`MAX_ATTEMPTS`] deliveries it stops. The event stays `pending` in the log.
//!
//! The payments service publishes an event one time. If the broker is down, the event is lost,
//! and the invariants do not count it. Lesson D1 is about that loss.
//!
//! # Invariants
//!
//! - `fee-posted-equals-fee-sent` ("The fee posted is the fee sent"): `measured` is the sum of
//!   the posted fees; `expected` is the sum of the fees that the payments service wrote for the
//!   same payments.
//! - `payment-posted-once` ("Each payment is posted once"): `measured` is the number of payments
//!   whose event the fee service finished with no posting; `expected` is 0. A second posting for
//!   one payment would also count. An event that is `pending` or `held` waits, and does not count.
//!
//! # Markers
//!
//! | Marker | On |
//! | --- | --- |
//! | `change-sent` | the first `reg` |
//! | `change-accepted` | the `schemas` row of the new version, if the check accepts it |
//! | `change-refused` | the same row, if the check refuses it |
//! | `published` | the first `evt` to the broker |
//! | `schema-asked` | the first `get` |
//! | `schema-read` | the first `def` |
//! | `event-read` | the first row of the `event` table |
//! | `fee-posted` | the first fee that is right |
//! | `wrong-fee` | the first fee that is wrong |
//! | `held` | the fee service, when it first changes to `stuck` |
//! | `payment-skipped` | a scene `marker`: the reader takes a new payment for a repeat |
//! | `redelivered` | the first `evt` that the broker sends again |
//! | `done` | a scene `marker` after the last event is `delivered` |

use alloc::boxed::Box;
use alloc::format;
use alloc::string::{String, ToString};
use alloc::vec;
use alloc::vec::Vec;

use sim_core::fault::MAX_FAULT_MILLIS;
use sim_core::model::{
    Ctx, Message, Model, ParamKind, ParamSpec, Params, Status, Table, actor, edge,
};
use sim_core::trace::{Actor, Annotations, Edge, Fields, Quantity, Value};
use sim_core::{
    ActorId, Currency, Duration, EdgeId, Error, FaultKind, Invariant, Money, Next, Outcome, Slug,
    Text,
};

pub mod codec;

use codec::{Default, Field, Format, FormatError, Kind, Record, Scalar, Schema};

/// The model's id.
pub const ID: &str = "event-formats";

/// `json`, `protobuf` or `avro`.
pub const FORMAT: &str = "format";
/// The schema change.
pub const CHANGE: &str = "change";
/// The directions that the check covers.
pub const CHECK: &str = "check";
/// The versions that the check compares with.
pub const VERSIONS: &str = "versions";
/// Which service releases the change first.
pub const RELEASE: &str = "release";
/// Your own fee service, or a partner with no schema.
pub const READER: &str = "reader";
/// The default of `fee` in version 1.
pub const FEE_DEFAULT: &str = "fee-default";
/// Whether the payment ID is a text or a number.
pub const ID_TYPE: &str = "id-type";
/// How many payments there are.
pub const PAYMENTS: &str = "payments";
/// Time between two events.
pub const GAP: &str = "gap";
/// The amount of each payment.
pub const AMOUNT: &str = "amount";
/// The fee of each payment.
pub const FEE: &str = "fee";
/// The discount of each payment, if the schema has the field.
pub const DISCOUNT: &str = "discount";
/// One-way latency of every edge.
pub const LATENCY: &str = "latency";
/// First wait before a message is sent again.
pub const RETRY_AFTER: &str = "retry-after";

/// The id of the "The fee posted is the fee sent" invariant.
pub const FEE_EQUAL: &str = "fee-posted-equals-fee-sent";
/// The id of the "Each payment is posted once" invariant.
pub const POSTED_ONCE: &str = "payment-posted-once";

/// Every marker the model records, each at most once per run.
pub const MARKERS: &[&str] = &[
    "change-sent",
    "change-accepted",
    "change-refused",
    "published",
    "schema-asked",
    "schema-read",
    "event-read",
    "fee-posted",
    "wrong-fee",
    "held",
    "payment-skipped",
    "redelivered",
    "done",
];

/// The ID of payment 1: 2^53, the first integer whose successor double precision cannot hold.
pub const FIRST_ID: i64 = 9_007_199_254_740_992;
/// Most times that one message is sent.
pub const MAX_ATTEMPTS: u16 = 8;

const SERVICE: &str = "payments";
const REGISTRY: &str = "registry";
const BROKER: &str = "broker";
const FEES: &str = "fees";
const RECORDS: &str = "fee-records";

const PAYMENTS_TO_REGISTRY: &str = "payments-to-registry";
const REGISTRY_TO_PAYMENTS: &str = "registry-to-payments";
const PAYMENTS_TO_BROKER: &str = "payments-to-broker";
const BROKER_TO_FEES: &str = "broker-to-fees";
const FEES_TO_BROKER: &str = "fees-to-broker";
const FEES_TO_REGISTRY: &str = "fees-to-registry";
const REGISTRY_TO_FEES: &str = "registry-to-fees";

const FEE_AMOUNT: &str = "fee_amount";
const ID_FIELD: &str = "id";
const CURRENCY: &str = "currency";

const fn milliseconds(name: &'static str, default: i128) -> ParamSpec {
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

const PARAMS: &[ParamSpec] = &[
    choice(FORMAT, &["json", "protobuf", "avro"], "avro"),
    choice(
        CHANGE,
        &["none", "rename-fee", "reuse-number", "add-field"],
        "rename-fee",
    ),
    choice(CHECK, &["none", "backward", "both"], "both"),
    choice(VERSIONS, &["latest", "all"], "all"),
    choice(RELEASE, &["writer-first", "reader-first"], "writer-first"),
    choice(READER, &["service", "partner"], "service"),
    choice(FEE_DEFAULT, &["none", "null", "zero"], "none"),
    choice(ID_TYPE, &["text", "number"], "text"),
    ParamSpec {
        name: PAYMENTS,
        // At most four, because a table shows four rows.
        kind: ParamKind::Quantity {
            unit: "payments",
            min: 1,
            max: 4,
            default: 2,
        },
    },
    milliseconds(GAP, 400),
    money(AMOUNT, 1, 12_000),
    money(FEE, 0, 150),
    money(DISCOUNT, 1, 500),
    milliseconds(LATENCY, 20),
    milliseconds(RETRY_AFTER, 200),
];

const FAULTS: &[FaultKind] = &[
    FaultKind::DependencyDown,
    FaultKind::Delay,
    FaultKind::Duplicate,
];

/// The model of one event in three formats (lesson D7).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct EventFormats;

/// Which directions a check covers.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Check {
    /// No check: each schema is accepted.
    None,
    /// The new schema reads the old events.
    Backward,
    /// Also, the old schemas read the new events.
    Both,
}

/// Why the fee service holds an event.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Hold {
    /// The reader has no schema for these bytes.
    NoSchema,
    /// The event has no value for a field that the reader needs.
    NoValue,
    /// The decoder refused the bytes.
    Refused(FormatError),
}

/// What travels on messages and timers. `payment` counts from 1.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Msg {
    /// The payments service's timer: send the new schema again if no answer came.
    RegisterDue {
        /// Which send is next, from 1.
        attempt: u16,
        /// How long to wait after that send.
        wait: Duration,
    },
    /// The payments service sends the new schema.
    Register,
    /// The registry's answer.
    Answer {
        /// `true` if the registry accepts the schema.
        accepted: bool,
    },
    /// The payments service's timer: time to write an event.
    Due {
        /// Which payment.
        payment: u32,
    },
    /// An event on its way to the broker.
    Publish {
        /// The payment the event is about.
        payment: u32,
        /// The bytes of the event.
        bytes: Vec<u8>,
    },
    /// The broker's timer: deliver again if the fee service did not answer.
    DeliveryDue {
        /// The payment the event is about.
        payment: u32,
        /// Which delivery is next, from 1.
        attempt: u16,
        /// How long to wait after that delivery.
        wait: Duration,
    },
    /// An event on its way to the fee service.
    Event {
        /// The payment the event is about.
        payment: u32,
    },
    /// The fee service's answer about an event.
    Settled {
        /// The payment the event is about.
        payment: u32,
        /// `true` if the fee service finished the event, `false` if it holds it.
        finished: bool,
    },
    /// The fee service asks for a schema.
    GetSchema {
        /// The version.
        version: u32,
    },
    /// The registry sends a schema.
    Definition {
        /// The version.
        version: u32,
    },
}

/// One event in the broker's log.
#[derive(Clone, Debug, PartialEq, Eq)]
struct Logged {
    payment: u32,
    bytes: Vec<u8>,
    /// The fee service answered `ack` or `hold`.
    settled: bool,
}

/// One posted fee.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Posted {
    payment: u32,
    fee: Money,
}

/// Everything the actors know.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    format: Format,
    check: Check,
    all_versions: bool,
    reader_first: bool,
    partner: bool,
    payments: u32,
    gap: Duration,
    amount: Money,
    fee: Money,
    discount: Money,
    latency: Duration,
    retry_after: Duration,
    /// Every schema version, version 1 first. If there is more than one, the last is the change.
    schemas: Vec<Schema>,
    /// The registry's answer, when the payments service has it (or gave up).
    decided: Option<bool>,
    service: Status,
    fees: Status,
    registry: Table,
    log_table: Table,
    log: Vec<Logged>,
    event: Table,
    records: Table,
    /// The versions whose schema the fee service has.
    known: Vec<u32>,
    /// The events that wait for a schema.
    waiting: Vec<u32>,
    /// The payment IDs that the fee service read.
    ids: Vec<Scalar>,
    posted: Vec<Posted>,
    finished: Vec<u32>,
    holds: Vec<(u32, Hold)>,
}

impl State {
    /// The bytes of the event of `payment` in the broker's log, with the registry prefix.
    #[must_use]
    pub fn bytes(&self, payment: u32) -> Option<&[u8]> {
        self.log
            .iter()
            .find(|l| l.payment == payment)
            .map(|l| l.bytes.as_slice())
    }

    /// `true` if the registry accepted the change, `false` if not, `None` with no answer.
    #[must_use]
    pub const fn accepted(&self) -> Option<bool> {
        self.decided
    }

    /// Each posted fee, with its payment.
    pub fn posted(&self) -> impl Iterator<Item = (u32, Money)> {
        self.posted.iter().map(|p| (p.payment, p.fee))
    }

    /// Each event that the fee service holds, with the reason.
    #[must_use]
    pub fn holds(&self) -> &[(u32, Hold)] {
        &self.holds
    }

    /// The payments whose event is in the log and is not finished: `pending` or `held`.
    pub fn unfinished(&self) -> impl Iterator<Item = u32> {
        self.log
            .iter()
            .map(|l| l.payment)
            .filter(|p| !self.finished.contains(p))
    }

    /// The `event` table: the last event that the fee service read, field by field.
    #[must_use]
    pub const fn event(&self) -> &Table {
        &self.event
    }

    /// The `schemas` table.
    #[must_use]
    pub const fn registry(&self) -> &Table {
        &self.registry
    }

    /// `true` if the run has a schema change.
    fn changes(&self) -> bool {
        self.schemas.len() > 1
    }

    /// The schema that writes the events.
    fn writer(&self) -> Result<&Schema, Error> {
        self.version(self.decided == Some(true) && !self.reader_first)
    }

    /// The schema of the fee service.
    fn reader(&self) -> Result<&Schema, Error> {
        self.version(self.decided == Some(true) && self.reader_first)
    }

    fn version(&self, new: bool) -> Result<&Schema, Error> {
        if new {
            self.schemas.last()
        } else {
            self.schemas.first()
        }
        .ok_or(Error::UnknownRow)
    }

    /// The event of `payment`, with every value that some version can carry.
    fn record(&self, payment: u32) -> Result<Record, Error> {
        let id = FIRST_ID
            .checked_add(i64::from(payment.saturating_sub(1)))
            .ok_or(Error::AmountOverflow)?;
        let int = |m: Money| {
            i64::try_from(m.minor())
                .map(Scalar::Int)
                .map_err(|_| Error::AmountOverflow)
        };
        let id = if self.version(false)?.by_name(ID_FIELD).map(|f| f.kind) == Some(Kind::Text) {
            Scalar::Text(id.to_string())
        } else {
            Scalar::Int(id)
        };
        Ok(vec![
            (ID_FIELD, id),
            (AMOUNT, int(self.amount)?),
            (
                CURRENCY,
                Scalar::Text(self.amount.currency().code().as_str().to_string()),
            ),
            (FEE, int(self.fee)?),
            (FEE_AMOUNT, int(self.fee)?),
            (DISCOUNT, int(self.discount)?),
        ])
    }
}

/// "The fee posted is the fee sent", over the payments that have a posting.
struct FeeEqual(Slug);

impl Invariant<State> for FeeEqual {
    fn id(&self) -> &Slug {
        &self.0
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let currency = state.fee.currency();
        let count = i128::try_from(state.posted.len()).map_err(|_| Error::AmountOverflow)?;
        let posted = Money::checked_sum(currency, state.posted.iter().map(|p| p.fee))?;
        Outcome::new(posted, state.fee.checked_mul_int(count)?)
    }
}

/// "Each payment is posted once", as a count that should be zero.
struct PostedOnce(Slug);

impl Invariant<State> for PostedOnce {
    fn id(&self) -> &Slug {
        &self.0
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let wrong = state
            .finished
            .iter()
            .filter(|p| state.posted.iter().filter(|x| x.payment == **p).count() != 1)
            .count();
        let wrong = i128::try_from(wrong).map_err(|_| Error::AmountOverflow)?;
        Outcome::quantity(wrong, 0, Slug::new(PAYMENTS)?)
    }
}

/// `true` if `reader` can read each event of `writer`, as far as a check can see.
#[must_use]
pub fn can_read(format: Format, reader: &Schema, writer: &Schema) -> bool {
    reader.fields.iter().all(|r| {
        if format == Format::Protobuf {
            return writer
                .by_number(r.number)
                .is_none_or(|w| w.name == r.name && w.kind == r.kind);
        }
        writer
            .by_name(r.name)
            .map_or(r.default != Default::None, |w| {
                w.kind == r.kind && (w.default != Default::Null || r.default == Default::Null)
            })
    })
}

/// The registry's check of `candidate` against the `kept` versions, oldest first.
#[must_use]
pub fn accepts(
    format: Format,
    check: Check,
    all_versions: bool,
    kept: &[Schema],
    candidate: &Schema,
) -> bool {
    let skip = if all_versions {
        0
    } else {
        kept.len().saturating_sub(1)
    };
    kept.iter().skip(skip).all(|old| {
        (check == Check::None || can_read(format, candidate, old))
            && (check != Check::Both || can_read(format, old, candidate))
    })
}

/// The schema versions of a run, oldest first.
#[must_use]
pub fn versions(change: &str, fee_default: Default, id_text: bool) -> Vec<Schema> {
    let field = |name, number, kind, default| Field {
        name,
        number,
        kind,
        default,
    };
    let id = if id_text { Kind::Text } else { Kind::Number };
    let schema = |version, more: &[Field]| {
        let mut fields = vec![
            field(ID_FIELD, 1, id, Default::None),
            field(AMOUNT, 2, Kind::Amount, Default::None),
            field(CURRENCY, 3, Kind::Text, Default::None),
        ];
        fields.extend_from_slice(more);
        Schema { version, fields }
    };
    let fee = |number| field(FEE, number, Kind::Amount, fee_default);
    let discount = |number| field(DISCOUNT, number, Kind::Amount, Default::Null);
    let new_default = if fee_default == Default::Zero {
        Default::Zero
    } else {
        Default::Null
    };
    let mut all = vec![schema(1, &[fee(4)])];
    match change {
        "rename-fee" => all.push(schema(
            2,
            &[field(FEE_AMOUNT, 4, Kind::Amount, new_default)],
        )),
        "reuse-number" => {
            all.push(schema(2, &[fee(5)]));
            all.push(schema(3, &[discount(4), fee(5)]));
        }
        "add-field" => all.push(schema(2, &[fee(4), discount(5)])),
        _ => {}
    }
    all
}

fn payment_key(payment: u32) -> String {
    format!("p{payment}")
}

fn word(text: &str) -> Result<Value, Error> {
    Ok(Value::Text(Text::new(text)?))
}

fn row(fields: &[(&str, Value)]) -> Result<Fields, Error> {
    let mut row = Fields::new();
    for (name, value) in fields {
        row.insert(Slug::new(name)?, value.clone())?;
    }
    Ok(row)
}

/// `true` for the two names of the fee.
fn is_fee(name: &str) -> bool {
    name == FEE || name == FEE_AMOUNT
}

fn longer(wait: Duration) -> Result<Duration, Error> {
    Duration::from_millis(wait.as_millis().saturating_mul(2).min(MAX_FAULT_MILLIS))
}

fn format_of(params: &Params) -> Result<Format, Error> {
    Ok(match params.choice(FORMAT)? {
        "json" => Format::Json,
        "protobuf" => Format::Protobuf,
        _ => Format::Avro,
    })
}

/// Whether the run has a registry, and whether the fee service asks it for schemas.
fn registry_use(params: &Params) -> Result<(bool, bool), Error> {
    let avro = format_of(params)? == Format::Avro;
    let checked = params.choice(CHANGE)? != "none" && params.choice(CHECK)? != "none";
    Ok((avro || checked, avro && params.choice(READER)? == "service"))
}

impl EventFormats {
    fn state(params: &Params) -> Result<State, Error> {
        let amount = params.money(AMOUNT)?;
        let change = params.choice(CHANGE)?;
        // The fee and the discount are in the currency of the amount. A zero has no currency to
        // lose, and a discount that the run does not send has none either.
        let same = |name, used: bool| {
            let m: Money = params.money(name)?;
            if used && m.minor() != 0 && m.currency() != amount.currency() {
                return Err(Error::CurrencyMismatch);
            }
            Ok(Money::from_minor(m.minor(), amount.currency()))
        };
        let id_text = params.choice(ID_TYPE)? == "text";
        let fee_default = match params.choice(FEE_DEFAULT)? {
            "zero" => Default::Zero,
            "null" => Default::Null,
            _ => Default::None,
        };
        Ok(State {
            format: format_of(params)?,
            check: match params.choice(CHECK)? {
                "none" => Check::None,
                "backward" => Check::Backward,
                _ => Check::Both,
            },
            all_versions: params.choice(VERSIONS)? == "all",
            reader_first: params.choice(RELEASE)? == "reader-first",
            partner: params.choice(READER)? == "partner",
            payments: u32::try_from(params.quantity(PAYMENTS)?)
                .map_err(|_| Error::AmountOverflow)?,
            gap: params.duration(GAP)?,
            amount,
            fee: same(FEE, true)?,
            discount: same(DISCOUNT, matches!(change, "reuse-number" | "add-field"))?,
            latency: params.duration(LATENCY)?,
            retry_after: params.duration(RETRY_AFTER)?,
            schemas: versions(change, fee_default, id_text),
            decided: None,
            service: Status::new(ActorId::new(SERVICE)?, "idle")?,
            fees: Status::new(ActorId::new(FEES)?, "idle")?,
            registry: Table::new(ActorId::new(REGISTRY)?, "schemas")?,
            log_table: Table::new(ActorId::new(BROKER)?, "log")?,
            log: Vec::new(),
            event: Table::new(ActorId::new(FEES)?, "event")?,
            records: Table::new(ActorId::new(RECORDS)?, "fees")?,
            known: Vec::new(),
            waiting: Vec::new(),
            ids: Vec::new(),
            posted: Vec::new(),
            finished: Vec::new(),
            holds: Vec::new(),
        })
    }

    fn message(state: &State, edge: &str, op: &str, data: Msg) -> Result<Message<Msg>, Error> {
        Ok(Message::new(EdgeId::new(edge)?, Slug::new(op)?, data).latency(state.latency))
    }

    /// A message about the event of `payment`.
    fn event_message(
        state: &State,
        edge: &str,
        op: &str,
        payment: u32,
        data: Msg,
    ) -> Result<Message<Msg>, Error> {
        Ok(Self::message(state, edge, op, data)?
            .reference(Text::new(&format!("pay-{payment}"))?)
            .key(Text::new(&payment_key(payment))?))
    }

    // ---- The payments service and the registry ----

    /// Sends the new schema, and again until there is an answer. With no answer after the last
    /// send, the change is not released.
    fn register(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        attempt: u16,
        wait: Duration,
    ) -> Result<(), Error> {
        if state.decided.is_some() {
            return Ok(());
        }
        if attempt > MAX_ATTEMPTS {
            return Self::decide(state, ctx, false);
        }
        state.service.set(ctx, "waiting", Annotations::NONE)?;
        let marker = ctx.marker("change-sent")?;
        ctx.send(
            Self::message(state, PAYMENTS_TO_REGISTRY, "reg", Msg::Register)?
                .attempt(attempt)
                .on_send(marker),
        )?;
        ctx.set_timer(
            state.service.actor().clone(),
            wait,
            Msg::RegisterDue {
                attempt: attempt.saturating_add(1),
                wait: longer(wait)?,
            },
        )?;
        Ok(())
    }

    /// The registry compares the last schema with the versions before it.
    fn check(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let Some((candidate, kept)) = state.schemas.split_last() else {
            return Ok(());
        };
        let accepted = accepts(
            state.format,
            state.check,
            state.all_versions,
            kept,
            candidate,
        );
        let key = format!("v{}", candidate.version);
        if state.registry.get(&key).is_none() {
            let (status, marker) = if accepted {
                ("accepted", "change-accepted")
            } else {
                ("rejected", "change-refused")
            };
            let marker = ctx.marker(marker)?;
            let fields = row(&[("status", word(status)?)])?;
            state.registry.insert(ctx, &key, fields, marker)?;
        }
        ctx.send(Self::message(
            state,
            REGISTRY_TO_PAYMENTS,
            if accepted { "yes" } else { "no" },
            Msg::Answer { accepted },
        )?)
        .map(|_| ())
    }

    /// The change is released, or not. The events start.
    fn decide(state: &mut State, ctx: &mut Ctx<Msg>, accepted: bool) -> Result<(), Error> {
        if state.decided.is_some() {
            return Ok(());
        }
        state.decided = Some(accepted);
        for payment in 1..=state.payments {
            let after = state
                .gap
                .as_millis()
                .checked_mul(u64::from(payment.saturating_sub(1)))
                .ok_or(Error::TimeOverflow)?;
            ctx.set_timer(
                state.service.actor().clone(),
                Duration::from_millis(after)?,
                Msg::Due { payment },
            )?;
        }
        Ok(())
    }

    fn publish(state: &mut State, ctx: &mut Ctx<Msg>, payment: u32) -> Result<(), Error> {
        let to = if payment == state.payments {
            "done"
        } else {
            "sending"
        };
        let writer = state.writer()?;
        // The registry prefix of Avro: a zero byte and the schema ID in four bytes.
        let mut bytes = Vec::new();
        if state.format == Format::Avro {
            bytes.push(0);
            bytes.extend_from_slice(&writer.version.to_be_bytes());
        }
        let body = codec::encode(state.format, writer, &state.record(payment)?)
            .map_err(|_| Error::AmountOverflow)?;
        bytes.extend_from_slice(&body);
        let marker = ctx.marker("published")?;
        ctx.send(
            Self::event_message(
                state,
                PAYMENTS_TO_BROKER,
                "evt",
                payment,
                Msg::Publish { payment, bytes },
            )?
            .on_send(marker),
        )?;
        state.service.set(ctx, to, Annotations::NONE).map(|_| ())
    }

    // ---- The broker ----

    /// Appends an event to the log and delivers it. A second copy of an event is not appended.
    fn append(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        payment: u32,
        bytes: Vec<u8>,
    ) -> Result<(), Error> {
        if state.bytes(payment).is_some() {
            return Ok(());
        }
        let size = i128::try_from(bytes.len()).map_err(|_| Error::AmountOverflow)?;
        let size = Quantity::new(size, Slug::new("bytes")?);
        let version = format!("v{}", state.writer()?.version);
        let fields = row(&[
            ("version", word(&version)?),
            ("size", Value::Quantity(size)),
            ("status", word("pending")?),
        ])?;
        state
            .log_table
            .insert(ctx, &payment_key(payment), fields, Annotations::NONE)?;
        state.log.push(Logged {
            payment,
            bytes,
            settled: false,
        });
        Self::deliver(state, ctx, payment, 1, state.retry_after)
    }

    /// Delivers an event, unless the fee service has answered, and sets the timer to do so again.
    fn deliver(
        state: &State,
        ctx: &mut Ctx<Msg>,
        payment: u32,
        attempt: u16,
        wait: Duration,
    ) -> Result<(), Error> {
        let open = state.log.iter().any(|l| l.payment == payment && !l.settled);
        if !open || attempt > MAX_ATTEMPTS {
            return Ok(());
        }
        let marker = if attempt > 1 {
            ctx.marker("redelivered")?
        } else {
            Annotations::NONE
        };
        ctx.send(
            Self::event_message(
                state,
                BROKER_TO_FEES,
                "evt",
                payment,
                Msg::Event { payment },
            )?
            .attempt(attempt)
            .on_send(marker),
        )?;
        ctx.set_timer(
            ActorId::new(BROKER)?,
            wait,
            Msg::DeliveryDue {
                payment,
                attempt: attempt.saturating_add(1),
                wait: longer(wait)?,
            },
        )?;
        Ok(())
    }

    fn settle(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        payment: u32,
        finished: bool,
    ) -> Result<(), Error> {
        let Some(entry) = state.log.iter_mut().find(|l| l.payment == payment) else {
            return Ok(());
        };
        entry.settled = true;
        let status = word(if finished { "delivered" } else { "held" })?;
        let set = [("status", status)];
        state
            .log_table
            .update(ctx, &payment_key(payment), &set, Annotations::NONE)?;
        let all = usize::try_from(state.payments).ok() == Some(state.log.len())
            && state.log.iter().all(|l| l.settled)
            && state.unfinished().next().is_none();
        if all {
            ctx.record_marker(None, "done")?;
        }
        Ok(())
    }

    // ---- The fee service ----

    /// An event arrives. Avro needs the schema of the writer before it can read the bytes.
    fn receive(state: &mut State, ctx: &mut Ctx<Msg>, payment: u32) -> Result<(), Error> {
        if state.finished.contains(&payment) {
            return Self::answer(state, ctx, payment, true);
        }
        if state.holds.iter().any(|(p, _)| *p == payment) {
            return Self::answer(state, ctx, payment, false);
        }
        // A partner has the bytes and nothing else. JSON names its fields; the others do not.
        if state.partner && state.format != Format::Json {
            return Self::hold(state, ctx, payment, Hold::NoSchema);
        }
        let Some(bytes) = state.bytes(payment).map(<[u8]>::to_vec) else {
            return Ok(());
        };
        if state.format != Format::Avro {
            let writer = state.version(false)?.clone();
            return Self::read(state, ctx, payment, &writer, &bytes);
        }
        let Some(([0, id @ ..], body)) = bytes.split_first_chunk::<5>() else {
            return Self::hold(state, ctx, payment, Hold::Refused(FormatError::Malformed));
        };
        let version = u32::from_be_bytes(*id);
        if state.known.contains(&version) {
            let writer = state.schemas.iter().find(|s| s.version == version);
            let writer = writer.cloned().ok_or(Error::UnknownRow)?;
            return Self::read(state, ctx, payment, &writer, body);
        }
        if !state.waiting.contains(&payment) {
            state.waiting.push(payment);
        }
        state.fees.set(ctx, "waiting", Annotations::NONE)?;
        let marker = ctx.marker("schema-asked")?;
        ctx.send(
            Self::message(state, FEES_TO_REGISTRY, "get", Msg::GetSchema { version })?
                .on_send(marker),
        )
        .map(|_| ())
    }

    fn learn(state: &mut State, ctx: &mut Ctx<Msg>, version: u32) -> Result<(), Error> {
        if !state.known.contains(&version) {
            state.known.push(version);
        }
        for payment in core::mem::take(&mut state.waiting) {
            Self::receive(state, ctx, payment)?;
        }
        Ok(())
    }

    /// Decodes the event, shows it field by field, and posts the fee or holds the event.
    fn read(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        payment: u32,
        writer: &Schema,
        bytes: &[u8],
    ) -> Result<(), Error> {
        let reader = state.reader()?.clone();
        let mut values = match codec::decode(state.format, writer, &reader, bytes) {
            Ok(values) => values,
            Err(e) => return Self::hold(state, ctx, payment, Hold::Refused(e)),
        };
        if state.format == Format::Json {
            // This reader keeps each JSON number in double precision.
            for (name, value) in &mut values {
                if let (Some(Scalar::Int(n)), Some(Kind::Number)) =
                    (value.as_mut(), reader.by_name(name).map(|f| f.kind))
                {
                    *n = codec::double_precision(*n);
                }
            }
        }
        Self::show(state, ctx, payment, &reader, &values)?;
        let get = |wanted: &dyn Fn(&str) -> bool| {
            values
                .iter()
                .find(|(n, _)| wanted(n))
                .and_then(|(_, v)| v.clone())
        };
        let id = get(&|n| n == ID_FIELD);
        let fee = get(&is_fee);
        let (Some(id), Some(Scalar::Int(fee)), Some(_), Some(Scalar::Text(code))) =
            (id, fee, get(&|n| n == AMOUNT), get(&|n| n == CURRENCY))
        else {
            return Self::hold(state, ctx, payment, Hold::NoValue);
        };
        if state.ids.contains(&id) {
            // The reader takes this payment for one that it knows.
            state.finished.push(payment);
            ctx.record_marker(None, "payment-skipped")?;
            return Self::answer(state, ctx, payment, true);
        }
        let fee = Money::from_minor(i128::from(fee), Currency::from_code(&code)?);
        let marker = ctx.marker(if fee == state.fee {
            "fee-posted"
        } else {
            "wrong-fee"
        })?;
        let fields = row(&[
            ("fee", Value::Money(fee.to_wire())),
            ("status", word("posted")?),
        ])?;
        state
            .records
            .insert(ctx, &payment_key(payment), fields, marker)?;
        state.ids.push(id);
        state.posted.push(Posted { payment, fee });
        state.finished.push(payment);
        if state.holds.is_empty() {
            state.fees.set(ctx, "done", Annotations::NONE)?;
        }
        Self::answer(state, ctx, payment, true)
    }

    /// Writes the `event` table: each field that either side knows, but the currency.
    fn show(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        payment: u32,
        reader: &Schema,
        values: &[(&'static str, Option<Scalar>)],
    ) -> Result<(), Error> {
        let record = state.record(payment)?;
        let writer = state.writer()?.clone();
        let by_number = state.format == Format::Protobuf;
        let mut pairs: Vec<(Option<&Field>, Option<&Field>)> = writer
            .fields
            .iter()
            .map(|w| {
                let r = if by_number {
                    reader.by_number(w.number)
                } else {
                    reader.by_name(w.name)
                };
                (Some(w), r)
            })
            .collect();
        for r in &reader.fields {
            if !pairs.iter().any(|(_, seen)| *seen == Some(r)) {
                pairs.push((None, Some(r)));
            }
        }
        let currency = state.amount.currency();
        let shown = |v: Option<&Scalar>| match v {
            None => Ok(Value::Null),
            Some(Scalar::Text(t)) => word(t),
            Some(Scalar::Int(n)) => Ok(Value::Money(
                Money::from_minor(i128::from(*n), currency).to_wire(),
            )),
        };
        for (w, r) in pairs {
            let Some(field) = w.or(r) else { continue };
            if field.name == CURRENCY {
                continue;
            }
            let sent = w.and_then(|f| codec::value(&record, f.name));
            let read = r.and_then(|f| values.iter().find(|(n, _)| *n == f.name));
            let read = read.and_then(|(_, v)| v.as_ref());
            let same_meaning = match (w, r) {
                (Some(w), Some(r)) => w.name == r.name || (is_fee(w.name) && is_fee(r.name)),
                _ => false,
            };
            let status = match (r, read) {
                (None, _) => "ignored",
                // Nothing was sent, and nothing is missing: the new field is not in an old event.
                (Some(r), None) if w.is_none() && !is_fee(r.name) => "empty",
                (_, None) => "lost",
                _ if same_meaning && sent == read => "delivered",
                _ => "failed",
            };
            // An ID is not money, so a number is shown as its digits.
            let cell = |v: Option<&Scalar>| match v {
                Some(Scalar::Int(n)) if field.name == ID_FIELD => word(&n.to_string()),
                v => shown(v),
            };
            let name = |f: Option<&Field>| f.map_or(Ok(Value::Null), |f| word(f.name));
            let cells = [
                ("sent-as", name(w)?),
                ("sent", cell(sent)?),
                ("read-as", name(r)?),
                ("read", cell(read)?),
                ("status", word(status)?),
            ];
            let key = if by_number {
                field.number.to_string()
            } else {
                field.name.to_string()
            };
            let marker = ctx.marker("event-read")?;
            if state.event.get(&key).is_some() {
                state.event.update(ctx, &key, &cells, marker)?;
            } else {
                state.event.insert(ctx, &key, row(&cells)?, marker)?;
            }
        }
        Ok(())
    }

    fn hold(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        payment: u32,
        reason: Hold,
    ) -> Result<(), Error> {
        state.holds.push((payment, reason));
        if !state.fees.is("stuck") {
            let marker = ctx.marker("held")?;
            state.fees.set(ctx, "stuck", marker)?;
        }
        Self::answer(state, ctx, payment, false)
    }

    fn answer(
        state: &State,
        ctx: &mut Ctx<Msg>,
        payment: u32,
        finished: bool,
    ) -> Result<(), Error> {
        ctx.send(Self::event_message(
            state,
            FEES_TO_BROKER,
            if finished { "ack" } else { "hold" },
            payment,
            Msg::Settled { payment, finished },
        )?)
        .map(|_| ())
    }
}

impl Model for EventFormats {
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
        let mut actors = vec![actor(SERVICE, "service")?];
        if registry_use(params)?.0 {
            actors.push(actor(REGISTRY, "store")?);
        }
        actors.push(actor(BROKER, "queue")?);
        actors.push(actor(FEES, "service")?);
        actors.push(actor(RECORDS, "store")?);
        Ok(actors)
    }

    fn edges(&self, params: &Params) -> Result<Vec<Edge>, Error> {
        let (registry, asks) = registry_use(params)?;
        let mut edges = Vec::new();
        if registry {
            edges.push(edge(PAYMENTS_TO_REGISTRY, SERVICE, REGISTRY)?);
            edges.push(edge(REGISTRY_TO_PAYMENTS, REGISTRY, SERVICE)?);
        }
        edges.push(edge(PAYMENTS_TO_BROKER, SERVICE, BROKER)?);
        edges.push(edge(BROKER_TO_FEES, BROKER, FEES)?);
        edges.push(edge(FEES_TO_BROKER, FEES, BROKER)?);
        if asks {
            edges.push(edge(FEES_TO_REGISTRY, FEES, REGISTRY)?);
            edges.push(edge(REGISTRY_TO_FEES, REGISTRY, FEES)?);
        }
        Ok(edges)
    }

    fn invariants(&self, _: &Params) -> Result<Vec<Box<dyn Invariant<State>>>, Error> {
        Ok(vec![
            Box::new(FeeEqual(Slug::new(FEE_EQUAL)?)),
            Box::new(PostedOnce(Slug::new(POSTED_ONCE)?)),
        ])
    }

    fn init(&self, params: &Params, ctx: &mut Ctx<Msg>) -> Result<State, Error> {
        let mut state = Self::state(params)?;
        let registry = registry_use(params)?.0;
        if registry {
            let old = state
                .schemas
                .len()
                .saturating_sub(usize::from(state.changes()));
            for schema in state.schemas.iter().take(old) {
                let fields = row(&[("status", word("accepted")?)])?;
                let key = format!("v{}", schema.version);
                state
                    .registry
                    .insert(ctx, &key, fields, Annotations::NONE)?;
            }
        }
        if state.changes() && registry {
            let wait = state.retry_after;
            Self::register(&mut state, ctx, 1, wait)?;
        } else {
            let released = state.changes();
            Self::decide(&mut state, ctx, released)?;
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
            Msg::RegisterDue { attempt, wait } => Self::register(state, ctx, attempt, wait),
            Msg::Register => Self::check(state, ctx),
            Msg::Answer { accepted } => Self::decide(state, ctx, accepted),
            Msg::Due { payment } => Self::publish(state, ctx, payment),
            Msg::Publish { payment, bytes } => Self::append(state, ctx, payment, bytes),
            Msg::DeliveryDue {
                payment,
                attempt,
                wait,
            } => Self::deliver(state, ctx, payment, attempt, wait),
            Msg::Event { payment } => Self::receive(state, ctx, payment),
            Msg::Settled { payment, finished } => Self::settle(state, ctx, payment, finished),
            Msg::GetSchema { version } => {
                let data = Msg::Definition { version };
                let marker = ctx.marker("schema-read")?;
                ctx.send(Self::message(state, REGISTRY_TO_FEES, "def", data)?.on_send(marker))
                    .map(|_| ())
            }
            Msg::Definition { version } => Self::learn(state, ctx, version),
        }
    }
}
