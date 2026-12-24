//! Property tests for the event format model and its codecs (P1-274): seeds 0 to 999.
//!
//! - Round trips: a value that is written and read with one schema does not change.
//! - Schema evolution: if the check accepts a pair of schemas, the reader gets what the writer
//!   sent, or the default.
//! - Input limits, and no panic on bytes that no encoder wrote.
//! - MF-132, MF-133 and MF-134: the naive design breaks and the fixed design holds.
//!
//! A failure prints the seed. The same seed gives the same case again.
#![cfg(feature = "module-d")]
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::panic,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    reason = "test code: a failure should stop the test"
)]

use std::collections::BTreeSet;

use sim_core::model::{self, Finished, Request};
use sim_core::trace::{FaultEcho, Fields, InvariantStatus, Payload, Quantity, Value};
use sim_core::{Currency, Error, Money, Rng, Slug, Text};
use sim_models::formats::codec::{
    Default, Field, Format, FormatError, Kind, MAX_DEPTH, MAX_FIELDS, MAX_MESSAGE, MAX_TEXT,
    Record, Scalar, Schema, decode, encode,
};
use sim_models::formats::{
    Check, EventFormats, FEE_EQUAL, POSTED_ONCE, State, accepts, can_read, versions,
};

const SEEDS: u64 = 1_000;
const ALL: [Format; 3] = [Format::Json, Format::Protobuf, Format::Avro];
/// A field keeps its name if it keeps its number, unless a case renames it.
const NAMES: [&str; 6] = ["a", "b", "c", "d", "e", "f"];

fn rng(seed: u64) -> Rng {
    Rng::from_seed(0x5eed_0274 ^ seed)
}

/// A number from `low` to `high`, both included.
fn pick(rng: &mut Rng, low: u64, high: u64) -> u64 {
    rng.between(low, high).unwrap()
}

fn index(rng: &mut Rng, len: usize) -> usize {
    usize::try_from(rng.below(u64::try_from(len).unwrap()).unwrap()).unwrap()
}

fn one_of<T: Copy>(rng: &mut Rng, items: &[T]) -> T {
    items[index(rng, items.len())]
}

// ---- Random schemas and records --------------------------------------------------------------

fn kind(rng: &mut Rng) -> Kind {
    one_of(rng, &[Kind::Text, Kind::Amount, Kind::Number])
}

/// A default that fits the kind: a default of zero is an integer, so a text has none.
fn default(rng: &mut Rng, kind: Kind) -> Default {
    match one_of(rng, &[Default::None, Default::Zero, Default::Null]) {
        Default::Zero if kind == Kind::Text => Default::Null,
        d => d,
    }
}

fn field(rng: &mut Rng, name: &'static str, number: u32) -> Field {
    let kind = kind(rng);
    Field {
        name,
        number,
        kind,
        default: default(rng, kind),
    }
}

fn schema(rng: &mut Rng) -> Schema {
    let fields = (0..pick(rng, 1, 5))
        .map(|n| {
            field(
                rng,
                NAMES[usize::try_from(n).unwrap()],
                u32::try_from(n).unwrap() + 1,
            )
        })
        .collect();
    Schema { version: 1, fields }
}

/// The next version: each field stays, goes, or changes its name, number, kind or default.
/// Names stay unique and numbers stay unique.
fn evolve(rng: &mut Rng, old: &Schema) -> Schema {
    let mut fields: Vec<Field> = Vec::new();
    for f in &old.fields {
        let mut f = *f;
        match pick(rng, 0, 9) {
            0 => continue,
            1 => f.name = one_of(rng, &NAMES),
            2 => f.number = u32::try_from(pick(rng, 1, 7)).unwrap(),
            3 => {
                f.kind = kind(rng);
                f.default = default(rng, f.kind);
            }
            4 => f.default = default(rng, f.kind),
            _ => {}
        }
        fields.push(f);
    }
    if pick(rng, 0, 1) == 1 {
        let number = u32::try_from(pick(rng, 1, 7)).unwrap();
        let name = one_of(rng, &NAMES);
        let added = field(rng, name, number);
        fields.push(added);
    }
    let mut names = BTreeSet::new();
    let mut numbers = BTreeSet::new();
    fields.retain(|f| names.insert(f.name) && numbers.insert(f.number));
    Schema {
        version: old.version + 1,
        fields,
    }
}

fn integer(rng: &mut Rng) -> i64 {
    match pick(rng, 0, 4) {
        0 => one_of(rng, &[0, 1, -1, i64::MAX, i64::MIN]),
        1 => i64::try_from(pick(rng, 0, 300)).unwrap() - 150,
        _ => i64::from_le_bytes(pick(rng, 0, u64::MAX - 1).to_le_bytes()),
    }
}

/// Text with the characters that need care in one of the formats.
fn text(rng: &mut Rng, max_chars: u64) -> String {
    let chars = [
        'a', 'Z', '0', ' ', '"', '\\', '/', '\n', '\u{0}', '\u{1f}', 'é', '€', '😀',
    ];
    (0..pick(rng, 0, max_chars))
        .map(|_| one_of(rng, &chars))
        .collect()
}

/// A value for each field that needs one, and for some of the fields that permit none.
fn record(rng: &mut Rng, schema: &Schema) -> Record {
    let mut record = Record::new();
    for f in &schema.fields {
        if f.default != Default::None && pick(rng, 0, 3) == 0 {
            continue;
        }
        let value = if f.kind == Kind::Text {
            Scalar::Text(text(rng, 12))
        } else {
            Scalar::Int(integer(rng))
        };
        record.push((f.name, value));
    }
    record
}

/// What a reader must get for `reader`, when `writer` wrote `record`. A field is the same field
/// if it has the same name, or the same number in Protobuf.
fn expected(format: Format, reader: &Field, writer: &Schema, record: &Record) -> Option<Scalar> {
    let same = if format == Format::Protobuf {
        writer.by_number(reader.number)
    } else {
        writer.by_name(reader.name)
    };
    let sent = same.and_then(|w| {
        let value = record.iter().find(|(n, _)| *n == w.name).map(|(_, v)| v);
        // A writer with a default of zero writes the zero.
        value
            .cloned()
            .or_else(|| (w.default == Default::Zero).then_some(Scalar::Int(0)))
    });
    // Protobuf implicit presence: a zero is not in the message.
    let sent = sent.filter(|v| {
        format != Format::Protobuf
            || *v != Scalar::Int(0)
            || same.is_none_or(|w| w.default != Default::Zero)
    });
    sent.or_else(|| (reader.default == Default::Zero).then_some(Scalar::Int(0)))
}

fn assert_reads(format: Format, writer: &Schema, reader: &Schema, record: &Record, what: &str) {
    let bytes = encode(format, writer, record).unwrap_or_else(|e| panic!("{what}: {e:?}"));
    let got = decode(format, writer, reader, &bytes).unwrap_or_else(|e| panic!("{what}: {e:?}"));
    let want: Vec<_> = reader
        .fields
        .iter()
        .map(|f| (f.name, expected(format, f, writer, record)))
        .collect();
    assert_eq!(got, want, "{what}");
}

// ---- Round trips and schema evolution ----------------------------------------------------------

#[test]
fn a_value_survives_a_round_trip_with_one_schema() {
    for seed in 0..SEEDS {
        let rng = &mut rng(seed);
        let s = schema(rng);
        let r = record(rng, &s);
        for format in ALL {
            let what = format!("seed {seed} {format:?} {s:?} {r:?}");
            assert_reads(format, &s, &s, &r, &what);
        }
    }
}

/// `can_read` is the promise of the check: if it says yes, the reader gets no error, and each
/// value is the value of the same field or the default.
#[test]
fn a_reader_that_the_check_accepts_gets_what_the_writer_sent() {
    let mut accepted = [0_u32; 3];
    for seed in 0..SEEDS {
        let rng = &mut rng(seed);
        let old = schema(rng);
        let new = evolve(rng, &old);
        for (n, format) in ALL.into_iter().enumerate() {
            for (writer, reader) in [(&old, &new), (&new, &old)] {
                if !can_read(format, reader, writer) {
                    continue;
                }
                accepted[n] += 1;
                let r = record(rng, writer);
                let what = format!("seed {seed} {format:?} {writer:?} {reader:?} {r:?}");
                assert_reads(format, writer, reader, &r, &what);
            }
        }
    }
    // The generator does not make only pairs that the check refuses.
    assert!(accepted.iter().all(|n| *n > 200), "{accepted:?}");
}

/// A writer that can send null needs a reader that permits null. Protobuf has no such rule:
/// the field is then absent.
#[test]
fn a_nullable_writer_needs_a_nullable_reader() {
    for seed in 0..SEEDS {
        let rng = &mut rng(seed);
        let mut writer = schema(rng);
        writer.fields[0].default = Default::Null;
        for other in [Default::None, Default::Zero] {
            if writer.fields[0].kind == Kind::Text && other == Default::Zero {
                continue;
            }
            let mut reader = writer.clone();
            reader.fields[0].default = other;
            for format in [Format::Json, Format::Avro] {
                assert!(
                    !can_read(format, &reader, &writer),
                    "seed {seed} {format:?}"
                );
            }
            assert!(can_read(Format::Protobuf, &reader, &writer), "seed {seed}");
            // The other direction is safe.
            for format in ALL {
                assert!(can_read(format, &writer, &reader), "seed {seed} {format:?}");
            }
        }
    }
}

/// A check of both directions and all versions accepts only what each pair can read.
#[test]
fn a_check_of_both_directions_covers_each_version() {
    for seed in 0..SEEDS {
        let rng = &mut rng(seed);
        let first = schema(rng);
        let second = evolve(rng, &first);
        let third = evolve(rng, &second);
        let kept = [first, second];
        for format in ALL {
            if !accepts(format, Check::Both, true, &kept, &third) {
                continue;
            }
            for old in &kept {
                for (writer, reader) in [(old, &third), (&third, old)] {
                    let r = record(rng, writer);
                    let what = format!("seed {seed} {format:?} {writer:?} {reader:?} {r:?}");
                    assert_reads(format, writer, reader, &r, &what);
                }
            }
        }
    }
}

// ---- Input limits and hostile bytes ------------------------------------------------------------

#[test]
fn a_message_above_the_limit_is_refused() {
    for seed in 0..SEEDS {
        let rng = &mut rng(seed);
        let s = schema(rng);
        let len = MAX_MESSAGE + usize::try_from(pick(rng, 1, 2_000)).unwrap();
        let bytes = vec![u8::try_from(pick(rng, 0, 255)).unwrap(); len];
        for format in ALL {
            assert_eq!(
                decode(format, &s, &s, &bytes),
                Err(FormatError::TooLong),
                "seed {seed} {format:?}"
            );
        }
    }
}

#[test]
fn a_text_above_the_limit_is_not_written_and_not_read() {
    let s = Schema {
        version: 1,
        fields: vec![Field {
            name: "a",
            number: 1,
            kind: Kind::Text,
            default: Default::None,
        }],
    };
    for seed in 0..SEEDS {
        let len = MAX_TEXT + usize::try_from(pick(&mut rng(seed), 1, 600)).unwrap();
        let long = "x".repeat(len);
        for format in ALL {
            let r = vec![("a", Scalar::Text(long.clone()))];
            assert_eq!(encode(format, &s, &r), Err(FormatError::TooLong));
        }
        // The same bytes, made by hand.
        let varint = |mut n: usize| {
            let mut out = Vec::new();
            while n > 0x7f {
                out.push(u8::try_from(n & 0x7f).unwrap() | 0x80);
                n >>= 7;
            }
            out.push(u8::try_from(n).unwrap());
            out
        };
        for (format, mut bytes) in [
            (Format::Json, b"{\"a\":\"".to_vec()),
            (Format::Protobuf, [vec![0x0a], varint(len)].concat()),
            (Format::Avro, varint(len * 2)),
        ] {
            bytes.extend_from_slice(long.as_bytes());
            if format == Format::Json {
                bytes.extend_from_slice(b"\"}");
            }
            assert_eq!(
                decode(format, &s, &s, &bytes),
                Err(FormatError::TooLong),
                "seed {seed} {format:?}"
            );
        }
    }
}

#[test]
fn json_depth_and_field_count_have_their_limits() {
    let s = versions("none", Default::None, true).remove(0);
    let read = |text: &str| decode(Format::Json, &s, &s, text.as_bytes());
    for seed in 0..SEEDS {
        let rng = &mut rng(seed);
        let depth = usize::try_from(pick(rng, 1, 40)).unwrap();
        let nested = format!("{{\"x\":{}{}}}", "[".repeat(depth), "]".repeat(depth));
        // The object is depth 1.
        let too_deep = depth + 1 > usize::from(MAX_DEPTH);
        assert_eq!(
            read(&nested) == Err(FormatError::TooDeep),
            too_deep,
            "seed {seed} {depth}"
        );
        let count = usize::try_from(pick(rng, 1, 40)).unwrap();
        let members: Vec<String> = (0..count).map(|n| format!("\"x{n}\":0")).collect();
        let many = read(&format!("{{{}}}", members.join(",")));
        assert_eq!(
            many == Err(FormatError::TooLong),
            count > MAX_FIELDS,
            "seed {seed} {count}"
        );
    }
}

/// Random bytes, random bytes that start like a message, and damaged good messages. A decoder
/// returns a value or an error; a panic stops the test.
#[test]
fn no_bytes_stop_a_decoder() {
    for seed in 0..SEEDS {
        let rng = &mut rng(seed);
        let writer = schema(rng);
        let reader = evolve(rng, &writer);
        let good = record(rng, &writer);
        for format in ALL {
            let mut damaged = encode(format, &writer, &good).unwrap();
            for _ in 0..pick(rng, 1, 8) {
                let byte = u8::try_from(pick(rng, 0, 255)).unwrap();
                match pick(rng, 0, 2) {
                    0 if !damaged.is_empty() => {
                        let at = index(rng, damaged.len());
                        damaged[at] = byte;
                    }
                    1 => damaged.truncate(index(rng, damaged.len() + 1)),
                    _ => damaged.insert(index(rng, damaged.len() + 1), byte),
                }
            }
            let len = pick(rng, 0, 80);
            let noise: Vec<u8> = (0..len)
                .map(|_| u8::try_from(pick(rng, 0, 255)).unwrap())
                .collect();
            let opened = [b"{\"a\":".as_slice(), &noise].concat();
            for bytes in [&damaged, &noise, &opened] {
                if let Ok(values) = decode(format, &writer, &reader, bytes) {
                    assert_eq!(values.len(), reader.fields.len(), "seed {seed} {format:?}");
                }
            }
        }
    }
}

// ---- The runs ----------------------------------------------------------------------------------

fn slug(s: &str) -> Slug {
    Slug::new(s).unwrap()
}

fn word(s: &str) -> Value {
    Value::Text(Text::new(s).unwrap())
}

fn qty(n: u64, unit: &str) -> Value {
    Value::Quantity(Quantity {
        qty: i128::from(n),
        unit: slug(unit),
    })
}

fn money(minor: u64, currency: &str) -> Value {
    let currency = Currency::from_code(currency).unwrap();
    Value::Money(Money::from_minor(i128::from(minor), currency).to_wire())
}

type Params = Vec<(&'static str, Value)>;

/// Money, times and the number of payments. The fee is not zero and not the discount, so that
/// a wrong value cannot look right.
fn any_payments(rng: &mut Rng) -> Params {
    let currency = one_of(rng, &["EUR", "PHP", "JPY", "KWD"]);
    let fee = pick(rng, 1, 10_000);
    vec![
        ("payments", qty(pick(rng, 2, 4), "payments")),
        ("gap", qty(pick(rng, 1, 900), "milliseconds")),
        ("latency", qty(pick(rng, 1, 100), "milliseconds")),
        ("retry-after", qty(pick(rng, 50, 500), "milliseconds")),
        ("amount", money(pick(rng, 1, 1_000_000), currency)),
        ("fee", money(fee, currency)),
        ("discount", money(fee + pick(rng, 1, 10_000), currency)),
    ]
}

fn any_format(rng: &mut Rng) -> &'static str {
    one_of(rng, &["json", "protobuf", "avro"])
}

/// Up to three faults. The engine refuses two outages of one actor, so there is one at most.
fn any_faults(rng: &mut Rng, avro: bool) -> Vec<FaultEcho> {
    let mut faults: Vec<FaultEcho> = Vec::new();
    for n in 0..pick(rng, 0, 3) {
        let edge = one_of(
            rng,
            &["payments-to-broker", "broker-to-fees", "fees-to-broker"],
        );
        let (kind, target, params) = match pick(rng, 0, 2) {
            0 => (
                "delay",
                edge,
                vec![("by", qty(pick(rng, 1, 800), "milliseconds"))],
            ),
            1 => ("duplicate", edge, vec![]),
            _ => (
                "dependency-down",
                if avro { "registry" } else { "broker" },
                vec![
                    ("at", qty(pick(rng, 0, 900), "milliseconds")),
                    ("for", qty(pick(rng, 1, 90_000), "milliseconds")),
                ],
            ),
        };
        if kind == "dependency-down" && faults.iter().any(|f| f.kind.as_str() == kind) {
            continue;
        }
        let mut fields = Fields::new();
        for (k, v) in params {
            fields.insert(slug(k), v).unwrap();
        }
        faults.push(FaultEcho {
            id: slug(&format!("f{n}")),
            kind: slug(kind),
            target: slug(target),
            params: (kind != "duplicate").then_some(fields),
        });
    }
    faults
}

fn try_run(seed: u64, params: &Params, faults: &[FaultEcho]) -> Result<Finished<State>, Error> {
    let mut r = Request::new(slug("properties"), seed);
    for (k, v) in params {
        r.params.insert(slug(k), v.clone()).unwrap();
    }
    for f in faults {
        r.faults.push(f.clone()).unwrap();
    }
    model::run(&EventFormats, &r)
}

fn run(seed: u64, params: &Params, faults: &[FaultEcho]) -> Finished<State> {
    try_run(seed, params, faults)
        .unwrap_or_else(|e| panic!("seed {seed} {params:?} {faults:?}: {e:?}"))
}

fn broken(f: &Finished<State>) -> BTreeSet<&str> {
    f.run
        .trace
        .events()
        .iter()
        .filter_map(|e| match &e.payload {
            Payload::Invariant(p) if p.status == InvariantStatus::Violated => Some(p.id.as_str()),
            _ => None,
        })
        .collect()
}

fn with(mut params: Params, more: &[(&'static str, &str)]) -> Params {
    params.extend(more.iter().map(|(k, v)| (*k, word(v))));
    params
}

/// The fix: the check covers both directions and all versions, and a money field has no
/// default of zero. Then no run posts a wrong fee, for each change, release order, reader and
/// fault.
#[test]
fn the_fixed_check_posts_no_wrong_fee_and_loses_no_payment() {
    for seed in 0..SEEDS {
        let rng = &mut rng(seed);
        let format = any_format(rng);
        let params = with(
            any_payments(rng),
            &[
                ("format", format),
                (
                    "change",
                    one_of(rng, &["none", "rename-fee", "reuse-number", "add-field"]),
                ),
                ("release", one_of(rng, &["writer-first", "reader-first"])),
                ("reader", one_of(rng, &["service", "partner"])),
                ("fee-default", one_of(rng, &["none", "null"])),
            ],
        );
        let faults = any_faults(rng, format == "avro");
        let done = run(seed, &params, &faults);
        assert_eq!(
            broken(&done),
            BTreeSet::new(),
            "seed {seed} {params:?} {faults:?}"
        );
    }
}

/// MF-132: a removed number is used again. With no check, the discount is posted as the fee.
/// The check of all versions refuses the change.
#[test]
fn mf_132_a_reused_number() {
    for seed in 0..SEEDS {
        let base = with(
            any_payments(&mut rng(seed)),
            &[("format", "protobuf"), ("change", "reuse-number")],
        );
        let naive = run(seed, &with(base.clone(), &[("check", "none")]), &[]);
        assert_eq!(broken(&naive), BTreeSet::from([FEE_EQUAL]), "seed {seed}");
        let fixed = run(seed, &base, &[]);
        assert_eq!(broken(&fixed), BTreeSet::new(), "seed {seed}");
        assert_eq!(fixed.state.accepted(), Some(false), "seed {seed}");
        assert!(fixed.state.posted().next().is_some(), "seed {seed}");
    }
}

/// MF-133: a renamed money field with a default of zero is posted as zero. The check of both
/// directions, with no default of zero, refuses the rename.
#[test]
fn mf_133_a_renamed_fee() {
    for seed in 0..SEEDS {
        let rng = &mut rng(seed);
        let format = one_of(rng, &["json", "avro"]);
        let base = with(any_payments(rng), &[("format", format)]);
        let naive = with(base.clone(), &[("check", "none"), ("fee-default", "zero")]);
        let naive = run(seed, &naive, &[]);
        assert_eq!(broken(&naive), BTreeSet::from([FEE_EQUAL]), "seed {seed}");
        assert!(
            naive.state.posted().all(|(_, fee)| fee.minor() == 0),
            "seed {seed}"
        );
        let fixed = run(seed, &base, &[]);
        assert_eq!(broken(&fixed), BTreeSet::new(), "seed {seed}");
        assert_eq!(fixed.state.accepted(), Some(false), "seed {seed}");
    }
}

/// MF-134: two IDs that are numbers become one in double precision. As texts they stay two.
#[test]
fn mf_134_a_long_id() {
    for seed in 0..SEEDS {
        let base = with(
            any_payments(&mut rng(seed)),
            &[("format", "json"), ("change", "none")],
        );
        let naive = run(seed, &with(base.clone(), &[("id-type", "number")]), &[]);
        assert_eq!(broken(&naive), BTreeSet::from([POSTED_ONCE]), "seed {seed}");
        let fixed = run(seed, &base, &[]);
        assert_eq!(broken(&fixed), BTreeSet::new(), "seed {seed}");
        let payments = fixed
            .state
            .posted()
            .map(|(p, _)| p)
            .collect::<BTreeSet<_>>();
        assert_eq!(payments.len(), fixed.state.posted().count(), "seed {seed}");
        assert_eq!(fixed.state.unfinished().count(), 0, "seed {seed}");
    }
}

/// A reader that stops holds the event. Each event in the log is posted, or it waits there.
#[test]
fn a_reader_that_stops_loses_no_payment() {
    let mut stopped = 0;
    for seed in 0..SEEDS {
        let rng = &mut rng(seed);
        let params = with(
            any_payments(rng),
            &[("format", "avro"), ("change", "add-field")],
        );
        let mut faults = any_faults(rng, true);
        let mut fields = Fields::new();
        fields.insert(slug("at"), qty(0, "milliseconds")).unwrap();
        fields
            .insert(slug("for"), qty(pick(rng, 100, 90_000), "milliseconds"))
            .unwrap();
        faults.retain(|f| f.kind.as_str() != "dependency-down");
        faults.push(FaultEcho {
            id: slug("down"),
            kind: slug("dependency-down"),
            target: slug("registry"),
            params: Some(fields),
        });
        let done = run(seed, &params, &faults);
        assert_eq!(broken(&done), BTreeSet::new(), "seed {seed} {faults:?}");
        let posted: BTreeSet<u32> = done.state.posted().map(|(p, _)| p).collect();
        for payment in 1..=4 {
            if done.state.bytes(payment).is_some() {
                let waits = done.state.unfinished().any(|p| p == payment);
                assert!(posted.contains(&payment) != waits, "seed {seed} {payment}");
                stopped += u32::from(waits);
            }
        }
    }
    assert!(stopped > 0);
}

/// A fee or a discount in another currency is not read as an amount of this currency.
#[test]
fn money_in_another_currency_is_refused() {
    for seed in 0..SEEDS {
        let rng = &mut rng(seed);
        let currencies = ["EUR", "PHP", "JPY", "KWD"];
        let first = index(rng, 4);
        let other = currencies[(first + 1 + index(rng, 3)) % 4];
        let currency = currencies[first];
        let minor = pick(rng, 1, 10_000);
        let params = |fee: Value, discount: Value, change: &str| -> Params {
            vec![
                ("amount", money(12_000, currency)),
                ("fee", fee),
                ("discount", discount),
                ("change", word(change)),
            ]
        };
        let right = money(minor, currency);
        let wrong = money(minor, other);
        for bad in [
            params(wrong.clone(), right.clone(), "none"),
            params(right.clone(), wrong.clone(), "add-field"),
            params(right.clone(), wrong.clone(), "reuse-number"),
        ] {
            assert_eq!(
                try_run(seed, &bad, &[]).err(),
                Some(Error::CurrencyMismatch),
                "seed {seed} {bad:?}"
            );
        }
        // A zero fee, and a discount that the run does not send, lose no currency.
        for good in [
            params(money(0, other), right.clone(), "add-field"),
            params(right.clone(), wrong.clone(), "rename-fee"),
        ] {
            assert!(try_run(seed, &good, &[]).is_ok(), "seed {seed} {good:?}");
        }
    }
}
