//! The event format model (P1-270). First the codecs: each encoder gives the bytes of its test
//! vectors, and each decoder refuses hostile input. Then the runs: MF-132, MF-133 and MF-134
//! each break in a naive run and hold in the fixed run with the same seed. Snapshots (`insta`)
//! pin the teaching runs.
//!
//! # Where the vectors come from
//!
//! - From the documents: the Protobuf page "Encoding" (protobuf.dev), the Apache Avro
//!   specification ("Binary Encoding", avro.apache.org) and RFC 8259.
//! - From the official Python libraries, outside this repository: `protobuf` 7.36.1 and `avro`
//!   1.12.2, and for the money types `googleapis-common-protos` 1.76.0, all from the Python
//!   package index. Commands: `M(**values).SerializeToString(deterministic=True)` for a
//!   proto3 message `M` with the fields of the test, and `avro.io.DatumWriter(schema).write(
//!   values, avro.io.BinaryEncoder(buffer))` for the same Avro record. For JSON:
//!   `json.dumps(values, separators=(",", ":"))` of Python 3.
//!
//! Every test sits in module `formats`, so `cargo test -p sim-models formats` selects them all.
#![cfg(feature = "module-d")]
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::panic,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    reason = "test code: a failure should stop the test"
)]

mod formats {
    use std::collections::BTreeSet;
    use std::fmt::Write as _;
    use std::time::Instant;

    use sim_core::model::{self, Finished, Request};
    use sim_core::trace::{Event, FaultEcho, Fields, InvariantStatus, Payload, Quantity, Value};
    use sim_core::{Currency, Error, Money, Slug, Text, Trace};
    use sim_models::formats::codec::{
        Default, Field, Format, FormatError, Kind, MAX_DEPTH, MAX_FIELDS, MAX_MESSAGE, MAX_TEXT,
        Record, Scalar, Schema, decode, double_precision, encode,
    };
    use sim_models::formats::{
        CHANGE, CHECK, Check, EventFormats, FEE, FEE_DEFAULT, FEE_EQUAL, FIRST_ID, FORMAT, GAP,
        Hold, ID_TYPE, LATENCY, MARKERS, PAYMENTS, POSTED_ONCE, READER, RELEASE, RETRY_AFTER,
        State, VERSIONS, accepts, versions,
    };

    const SEED: u64 = 7;
    const ALL: [Format; 3] = [Format::Json, Format::Protobuf, Format::Avro];

    // ---- The codecs --------------------------------------------------------------------------

    fn hex(bytes: &[u8]) -> String {
        bytes.iter().fold(String::new(), |mut s, b| {
            write!(s, "{b:02x}").unwrap();
            s
        })
    }

    fn unhex(s: &str) -> Vec<u8> {
        let s: String = s.split_whitespace().collect();
        (0..s.len())
            .step_by(2)
            .map(|n| u8::from_str_radix(&s[n..n + 2], 16).unwrap())
            .collect()
    }

    fn field(name: &'static str, number: u32, kind: Kind, default: Default) -> Field {
        Field {
            name,
            number,
            kind,
            default,
        }
    }

    fn schema(fields: &[Field]) -> Schema {
        Schema {
            version: 1,
            fields: fields.to_vec(),
        }
    }

    fn text(s: &str) -> Scalar {
        Scalar::Text(s.to_owned())
    }

    /// The event of payment 1, with every name that some version uses.
    fn event() -> Record {
        vec![
            ("id", text("9007199254740992")),
            ("amount", Scalar::Int(12_000)),
            ("currency", text("EUR")),
            ("fee", Scalar::Int(150)),
            ("fee_amount", Scalar::Int(150)),
            ("discount", Scalar::Int(500)),
        ]
    }

    fn with(name: &str, value: Scalar) -> Record {
        let mut r = event();
        r.iter_mut().find(|(n, _)| *n == name).unwrap().1 = value;
        r
    }

    fn latest(change: &str) -> Schema {
        versions(change, Default::None, true).pop().unwrap()
    }

    #[test]
    fn json_gives_the_bytes_of_its_vectors() {
        // Python 3 `json.dumps(..., separators=(",", ":"))`.
        for (change, bytes) in [
            (
                "none",
                r#"{"id":"9007199254740992","amount":"12000","currency":"EUR","fee":"150"}"#,
            ),
            (
                "rename-fee",
                r#"{"id":"9007199254740992","amount":"12000","currency":"EUR","fee_amount":"150"}"#,
            ),
            (
                "reuse-number",
                r#"{"id":"9007199254740992","amount":"12000","currency":"EUR","discount":"500","fee":"150"}"#,
            ),
            (
                "add-field",
                r#"{"id":"9007199254740992","amount":"12000","currency":"EUR","fee":"150","discount":"500"}"#,
            ),
        ] {
            let out = encode(Format::Json, &latest(change), &event()).unwrap();
            assert_eq!(std::str::from_utf8(&out).unwrap(), bytes);
        }
        let number = &versions("none", Default::None, false)[0];
        let out = encode(Format::Json, number, &with("id", Scalar::Int(FIRST_ID + 1)));
        assert_eq!(
            std::str::from_utf8(&out.unwrap()).unwrap(),
            r#"{"id":9007199254740993,"amount":"12000","currency":"EUR","fee":"150"}"#
        );
        // RFC 8259, section 7: the quotation mark, the reverse solidus and the control
        // characters must be escaped. Other characters need no escape.
        let s = schema(&[field("t", 1, Kind::Text, Default::None)]);
        let out = encode(Format::Json, &s, &vec![("t", text("a\"\\\n\u{1}é"))]).unwrap();
        assert_eq!(
            std::str::from_utf8(&out).unwrap(),
            r#"{"t":"a\"\\\u000a\u0001é"}"#
        );
    }

    #[test]
    fn protobuf_gives_the_bytes_of_the_encoding_page() {
        // protobuf.dev/programming-guides/encoding: Test1 with a = 150, Test2 with b = "testing".
        let test1 = schema(&[field("a", 1, Kind::Number, Default::None)]);
        let out = encode(Format::Protobuf, &test1, &vec![("a", Scalar::Int(150))]).unwrap();
        assert_eq!(hex(&out), "089601");
        let test2 = schema(&[field("b", 2, Kind::Text, Default::None)]);
        let out = encode(Format::Protobuf, &test2, &vec![("b", text("testing"))]).unwrap();
        assert_eq!(hex(&out), "120774657374696e67");
    }

    #[test]
    fn protobuf_gives_the_bytes_of_the_official_library() {
        const START: &str = "0a103930303731393932353437343039393210e05d1a03455552";
        for (change, tail) in [
            ("none", "209601"),
            ("rename-fee", "209601"),
            ("reuse-number", "20f403289601"),
            ("add-field", "20960128f403"),
        ] {
            let out = encode(Format::Protobuf, &latest(change), &event()).unwrap();
            assert_eq!(hex(&out), format!("{START}{tail}"), "{change}");
        }
        let number = &versions("none", Default::None, false)[0];
        let out = encode(
            Format::Protobuf,
            number,
            &with("id", Scalar::Int(FIRST_ID + 1)),
        );
        assert_eq!(
            hex(&out.unwrap()),
            "08818080808080801010e05d1a03455552209601"
        );
        // A zero is not in the message with implicit presence. With `optional` it is.
        let zero = with("fee", Scalar::Int(0));
        for (default, tail) in [(Default::Zero, ""), (Default::Null, "2000")] {
            let s = &versions("none", default, true)[0];
            let out = encode(Format::Protobuf, s, &zero).unwrap();
            assert_eq!(hex(&out), format!("{START}{tail}"));
        }
        // A negative int64 has ten bytes.
        let out = encode(
            Format::Protobuf,
            &latest("none"),
            &with("fee", Scalar::Int(-150)),
        );
        assert_eq!(hex(&out.unwrap()), format!("{START}20eafeffffffffffffff01"));
    }

    /// `google.type.Money` (google/type/money.proto) and `google.type.Decimal`, from the official
    /// library. The model does not use them; the documentation of the model compares them.
    #[test]
    fn protobuf_gives_the_bytes_of_the_common_money_types() {
        let money = schema(&[
            field("currency_code", 1, Kind::Text, Default::None),
            field("units", 2, Kind::Number, Default::Zero),
            field("nanos", 3, Kind::Number, Default::Zero),
        ]);
        let of = |code: &str, units, nanos| -> Record {
            vec![
                ("currency_code", text(code)),
                ("units", Scalar::Int(units)),
                ("nanos", Scalar::Int(nanos)),
            ]
        };
        let out = encode(Format::Protobuf, &money, &of("EUR", 1, 500_000_000)).unwrap();
        assert_eq!(hex(&out), "0a0345555210011880cab5ee01");
        let out = encode(Format::Protobuf, &money, &of("USD", -1, -750_000_000)).unwrap();
        assert_eq!(
            hex(&out),
            "0a0355534410ffffffffffffffffff011880d1af9afdffffffff01"
        );
        let decimal = schema(&[field("value", 1, Kind::Text, Default::None)]);
        let out = encode(Format::Protobuf, &decimal, &vec![("value", text("1.50"))]).unwrap();
        assert_eq!(hex(&out), "0a04312e3530");
    }

    #[test]
    fn avro_gives_the_bytes_of_the_specification() {
        // "Binary Encoding": the zig-zag table.
        let long = schema(&[field("n", 1, Kind::Number, Default::None)]);
        for (n, bytes) in [
            (0, "00"),
            (-1, "01"),
            (1, "02"),
            (-2, "03"),
            (2, "04"),
            (-64, "7f"),
            (64, "8001"),
        ] {
            let out = encode(Format::Avro, &long, &vec![("n", Scalar::Int(n))]).unwrap();
            assert_eq!(hex(&out), bytes, "{n}");
        }
        // The record with a = 27 and b = "foo".
        let test = schema(&[
            field("a", 1, Kind::Number, Default::None),
            field("b", 2, Kind::Text, Default::None),
        ]);
        let r = vec![("a", Scalar::Int(27)), ("b", text("foo"))];
        let out = encode(Format::Avro, &test, &r).unwrap();
        assert_eq!(hex(&out), "3606666f6f");
        // The union ["null", "string"] with null, and with "a".
        let union = schema(&[field("u", 1, Kind::Text, Default::Null)]);
        assert_eq!(hex(&encode(Format::Avro, &union, &vec![]).unwrap()), "00");
        let out = encode(Format::Avro, &union, &vec![("u", text("a"))]).unwrap();
        assert_eq!(hex(&out), "020261");
    }

    #[test]
    fn avro_gives_the_bytes_of_the_official_library() {
        const START: &str = "2039303037313939323534373430393932c0bb0106455552";
        for (change, tail) in [
            ("none", "ac02"),
            ("rename-fee", "02ac02"),
            ("reuse-number", "02e807ac02"),
            ("add-field", "ac0202e807"),
        ] {
            let out = encode(Format::Avro, &latest(change), &event()).unwrap();
            assert_eq!(hex(&out), format!("{START}{tail}"), "{change}");
        }
        let no_discount: Record = event().into_iter().take(4).collect();
        let out = encode(Format::Avro, &latest("add-field"), &no_discount).unwrap();
        assert_eq!(hex(&out), format!("{START}ac0200"));
        let number = &versions("none", Default::None, false)[0];
        let out = encode(Format::Avro, number, &with("id", Scalar::Int(FIRST_ID + 1)));
        assert_eq!(hex(&out.unwrap()), "8280808080808020c0bb0106455552ac02");
        let out = encode(
            Format::Avro,
            &latest("none"),
            &with("fee", Scalar::Int(-150)),
        );
        assert_eq!(hex(&out.unwrap()), format!("{START}ab02"));
    }

    #[test]
    fn a_value_survives_a_round_trip_in_each_format() {
        let s = schema(&[
            field("t", 1, Kind::Text, Default::None),
            field("a", 2, Kind::Amount, Default::None),
            field("n", 3, Kind::Number, Default::Null),
        ]);
        for format in ALL {
            for n in [
                0,
                1,
                -1,
                127,
                128,
                -64,
                -65,
                FIRST_ID + 1,
                i64::MAX,
                i64::MIN,
            ] {
                for t in ["", "a", "\"\\/\n\u{0}\u{1f}", "é€😀", &"x".repeat(MAX_TEXT)] {
                    let r: Record =
                        vec![("t", text(t)), ("a", Scalar::Int(n)), ("n", Scalar::Int(n))];
                    let bytes = encode(format, &s, &r).unwrap();
                    let back = decode(format, &s, &s, &bytes).unwrap();
                    let want: Vec<_> = r.into_iter().map(|(n, v)| (n, Some(v))).collect();
                    assert_eq!(back, want, "{format:?}");
                }
            }
        }
    }

    #[test]
    fn an_encoder_refuses_a_record_that_does_not_fit() {
        for format in ALL {
            let s = latest("none");
            let short: Record = event().into_iter().take(3).collect();
            assert_eq!(encode(format, &s, &short), Err(FormatError::NoValue));
            assert_eq!(
                encode(format, &s, &with("fee", text("1.50"))),
                Err(FormatError::WrongType)
            );
            let long = with("id", text(&"x".repeat(MAX_TEXT + 1)));
            assert_eq!(encode(format, &s, &long), Err(FormatError::TooLong));
        }
    }

    // ---- Hostile input -----------------------------------------------------------------------

    fn read(
        format: Format,
        bytes: &[u8],
    ) -> Result<Vec<(&'static str, Option<Scalar>)>, FormatError> {
        let s = latest("none");
        decode(format, &s, &s, bytes)
    }

    fn json(s: &str) -> Result<Vec<(&'static str, Option<Scalar>)>, FormatError> {
        read(Format::Json, s.as_bytes())
    }

    #[test]
    fn json_refuses_one_name_two_times() {
        // RFC 8259, section 4: the behaviour of receivers is unpredictable, so refuse it.
        assert_eq!(
            json(r#"{"fee":"150","fee":"0"}"#),
            Err(FormatError::DuplicateName)
        );
        // An escape does not hide it, and a nested object has the same rule.
        assert_eq!(
            json(r#"{"fee":"150","\u0066ee":"0"}"#),
            Err(FormatError::DuplicateName)
        );
        assert_eq!(
            json(r#"{"x":{"a":1,"a":2}}"#),
            Err(FormatError::DuplicateName)
        );
    }

    #[test]
    fn json_has_a_depth_limit() {
        let nest = |n: usize| format!("{{\"x\":{}1{}}}", "[".repeat(n), "]".repeat(n));
        let most = usize::from(MAX_DEPTH) - 1;
        assert!(json(&nest(most)).is_ok());
        assert_eq!(json(&nest(most + 1)), Err(FormatError::TooDeep));
        assert_eq!(
            json(&format!("{{\"x\":{}", "[".repeat(900))),
            Err(FormatError::TooDeep)
        );
    }

    #[test]
    fn json_refuses_bad_text() {
        for bad in [
            "",
            "[]",
            "{",
            "{\"fee\"}",
            "{\"fee\":}",
            "{\"fee\":\"1\",}",
            "{\"fee\":01}",
            "{\"fee\":-}",
            "{\"fee\":1.}",
            "{\"fee\":1e}",
            "{\"fee\":+1}",
            "{\"fee\":nul}",
            "{\"fee\":\"\\x\"}",
            "{\"fee\":\"\\ud800\"}",
            "{\"fee\":\"\\ud800\\u0041\"}",
            "{\"fee\":\"\\udc00\"}",
            "{\"fee\":\"\n\"}",
            "{} x",
            "{\"fee\":[1,]}",
        ] {
            assert!(json(bad).is_err(), "{bad}");
        }
        assert_eq!(
            read(Format::Json, b"{\"fee\":\"\xff\"}"),
            Err(FormatError::Malformed)
        );
        // Correct JSON, but not an amount in minor units.
        for bad in [
            "150", "1.5", "true", "[]", "{}", "\"1.50\"", "\"+1\"", "\"\"", "\"-\"",
        ] {
            assert_eq!(
                json(&format!("{{\"fee\":{bad}}}")),
                Err(FormatError::WrongType),
                "{bad}"
            );
        }
        // An unknown field is ignored, and an escape gives its character.
        let ok =
            json(" { \"x\" : [ 1.5e+3 , { } , null , -0 ] , \"id\" : \"\\ud83d\\ude00\\/\" } ");
        assert_eq!(ok.unwrap()[0], ("id", Some(text("😀/"))));
    }

    #[test]
    fn a_length_prefix_is_checked_before_the_read() {
        // Protobuf: field 1 says that 2^64 - 1 bytes follow, and then 5 where 1 follows.
        for bytes in [
            "0a ff ff ff ff ff ff ff ff ff 01 41",
            "0a 05 41",
            "0a",
            "2a 05 41",
        ] {
            assert_eq!(
                read(Format::Protobuf, &unhex(bytes)),
                Err(FormatError::Truncated),
                "{bytes}"
            );
        }
        // Avro: a length of 2^62, a length of 5, and a negative length.
        for (bytes, error) in [
            ("80 80 80 80 80 80 80 80 80 01 41", FormatError::Truncated),
            ("0a 41", FormatError::Truncated),
            ("01 41", FormatError::Malformed),
        ] {
            assert_eq!(read(Format::Avro, &unhex(bytes)), Err(error), "{bytes}");
        }
    }

    #[test]
    fn a_varint_has_at_most_ten_bytes_and_64_bits() {
        for bytes in [
            "20 80 80 80 80 80 80 80 80 80 80 01",
            "20 ff ff ff ff ff ff ff ff ff 02",
        ] {
            assert_eq!(
                read(Format::Protobuf, &unhex(bytes)),
                Err(FormatError::Malformed)
            );
        }
        let max = read(Format::Protobuf, &unhex("20 ff ff ff ff ff ff ff ff 7f"));
        assert_eq!(max.unwrap()[3], ("fee", Some(Scalar::Int(i64::MAX))));
    }

    #[test]
    fn protobuf_skips_what_it_does_not_know_and_the_last_value_wins() {
        // Unknown fields 6 to 9, one of each wire type; then `fee` two times.
        let bytes = unhex("30 01 39 0102030405060708 42 02 4142 4d 01020304 20 01 20 02");
        let got = read(Format::Protobuf, &bytes).unwrap();
        assert_eq!(got[3], ("fee", Some(Scalar::Int(2))));
        assert_eq!(got[0], ("id", None));
        // Field number 0, a group and wire type 7.
        for (bytes, error) in [
            ("00 01", FormatError::Malformed),
            ("33", FormatError::Malformed),
            ("37", FormatError::Malformed),
        ] {
            assert_eq!(read(Format::Protobuf, &unhex(bytes)), Err(error), "{bytes}");
        }
    }

    /// A known number with another wire type is an unknown field: the reader skips it.
    /// `protobuf` 7.36.1 (`FromString`) reads each of these bytes the same way.
    #[test]
    fn protobuf_skips_a_known_field_with_another_wire_type() {
        // `fee` as a text, `id` as a varint, then `fee` as fixed64.
        for bytes in ["22 01 41", "08 01", "21 0102030405060708"] {
            let got = read(Format::Protobuf, &unhex(bytes)).unwrap();
            assert!(got.iter().all(|(_, v)| v.is_none()), "{bytes}");
        }
        // It does not replace a value that came before it.
        let got = read(Format::Protobuf, &unhex("20 05 22 01 41")).unwrap();
        assert_eq!(got[3], ("fee", Some(Scalar::Int(5))));
    }

    #[test]
    fn avro_refuses_a_bad_branch_and_bytes_that_remain() {
        let s = schema(&[field("u", 1, Kind::Number, Default::Null)]);
        for (bytes, error) in [
            ("04", FormatError::Malformed),
            ("01", FormatError::Malformed),
            ("00 00", FormatError::Trailing),
            ("02", FormatError::Truncated),
        ] {
            assert_eq!(
                decode(Format::Avro, &s, &s, &unhex(bytes)),
                Err(error),
                "{bytes}"
            );
        }
        // A null does not fit a reader field with no null branch.
        let plain = schema(&[field("u", 1, Kind::Number, Default::Zero)]);
        assert_eq!(
            decode(Format::Avro, &s, &plain, &[0]),
            Err(FormatError::WrongType)
        );
    }

    #[test]
    fn a_message_has_a_size_limit_and_a_field_limit() {
        for format in ALL {
            assert_eq!(
                read(format, &vec![b' '; MAX_MESSAGE + 1]),
                Err(FormatError::TooLong)
            );
        }
        let many = |n: usize| {
            let members: Vec<String> = (0..n).map(|n| format!("\"x{n}\":0")).collect();
            format!("{{{}}}", members.join(","))
        };
        assert!(json(&many(MAX_FIELDS)).is_ok());
        assert_eq!(json(&many(MAX_FIELDS + 1)), Err(FormatError::TooLong));
        let long = format!("{{\"x\":\"{}\"}}", "a".repeat(MAX_TEXT + 1));
        assert_eq!(json(&long), Err(FormatError::TooLong));
        assert!(read(Format::Protobuf, &[0x30, 1].repeat(MAX_FIELDS)).is_ok());
        assert_eq!(
            read(Format::Protobuf, &[0x30, 1].repeat(MAX_FIELDS + 1)),
            Err(FormatError::TooLong)
        );
    }

    /// Each prefix and each changed byte of a good message gives a value or an error.
    #[test]
    fn damaged_bytes_never_stop_the_decoder() {
        for format in ALL {
            let good = encode(format, &latest("none"), &event()).unwrap();
            for n in 0..good.len() {
                let _ = read(format, &good[..n]);
                for b in 0..=u8::MAX {
                    let mut bad = good.clone();
                    bad[n] = b;
                    let _ = read(format, &bad);
                }
            }
        }
    }

    #[test]
    fn double_precision_matches_ieee_754() {
        // The right side is `int(float(n))` of Python 3.
        for (n, double) in [
            (0, 0),
            (FIRST_ID - 1, FIRST_ID - 1),
            (FIRST_ID, FIRST_ID),
            (FIRST_ID + 1, FIRST_ID),
            (FIRST_ID + 2, FIRST_ID + 2),
            (FIRST_ID + 3, FIRST_ID + 4),
            (123_456_789_012_345_678, 123_456_789_012_345_680),
        ] {
            assert_eq!(double_precision(n), double);
            assert_eq!(double_precision(-n), -double);
        }
        // 2^63 does not fit in the result, so it stops at the largest integer.
        assert_eq!(double_precision(i64::MAX), i64::MAX);
        assert_eq!(double_precision(i64::MIN), -i64::MAX);
    }

    // ---- The check ---------------------------------------------------------------------------

    fn check(format: Format, change: &str, default: Default, check: Check, all: bool) -> bool {
        let mut kept = versions(change, default, true);
        let candidate = kept.pop().unwrap();
        accepts(format, check, all, &kept, &candidate)
    }

    #[test]
    fn the_check_needs_both_directions_to_refuse_a_rename() {
        for format in [Format::Json, Format::Avro] {
            for (default, both) in [
                (Default::None, false),
                // A default of null or zero lets the rename pass.
                (Default::Null, true),
                (Default::Zero, true),
            ] {
                let run = |c| check(format, "rename-fee", default, c, true);
                assert!(run(Check::None));
                assert!(run(Check::Backward));
                assert_eq!(run(Check::Both), both, "{format:?} {default:?}");
            }
        }
        // The Protobuf rule is strict: a number keeps its name.
        for c in [Check::Backward, Check::Both] {
            assert!(!check(
                Format::Protobuf,
                "rename-fee",
                Default::None,
                c,
                true
            ));
        }
    }

    #[test]
    fn the_check_needs_all_versions_to_refuse_a_reused_number() {
        for (format, all) in [
            (Format::Protobuf, false),
            (Format::Json, true),
            (Format::Avro, true),
        ] {
            let run = |every| check(format, "reuse-number", Default::None, Check::Both, every);
            assert!(run(false), "{format:?}");
            assert_eq!(run(true), all, "{format:?}");
        }
    }

    #[test]
    fn the_check_accepts_an_added_field() {
        for format in ALL {
            for default in [Default::None, Default::Null, Default::Zero] {
                assert!(check(format, "add-field", default, Check::Both, true));
            }
        }
    }

    // ---- The runs ----------------------------------------------------------------------------

    type Params<'a> = &'a [(&'a str, &'a str)];

    fn slug(s: &str) -> Slug {
        Slug::new(s).unwrap()
    }

    fn word(s: &str) -> Value {
        Value::Text(Text::new(s).unwrap())
    }

    fn qty(n: i128, unit: &str) -> Value {
        Value::Quantity(Quantity {
            qty: n,
            unit: slug(unit),
        })
    }

    fn ms(n: i128) -> Value {
        qty(n, "milliseconds")
    }

    fn eur(minor: i128) -> Money {
        Money::from_minor(minor, Currency::from_code("EUR").unwrap())
    }

    fn fault(kind: &str, target: &str, params: &[(&str, Value)]) -> FaultEcho {
        let mut fields = Fields::new();
        for (k, v) in params {
            fields.insert(slug(k), v.clone()).unwrap();
        }
        FaultEcho {
            id: slug("fault"),
            kind: slug(kind),
            target: slug(target),
            params: (!params.is_empty()).then_some(fields),
        }
    }

    /// The registry is down before the first event arrives.
    fn registry_down(millis: i128) -> FaultEcho {
        fault(
            "dependency-down",
            "registry",
            &[("at", ms(50)), ("for", ms(millis))],
        )
    }

    fn try_run(
        words: Params,
        more: &[(&str, Value)],
        faults: &[FaultEcho],
    ) -> Result<Finished<State>, Error> {
        let mut r = Request::new(slug("test"), SEED);
        for (k, v) in words {
            r.params.insert(slug(k), word(v)).unwrap();
        }
        for (k, v) in more {
            r.params.insert(slug(k), v.clone()).unwrap();
        }
        for f in faults {
            r.faults.push(f.clone()).unwrap();
        }
        model::run(&EventFormats, &r)
    }

    fn run(words: Params, faults: &[FaultEcho]) -> Finished<State> {
        try_run(words, &[], faults).unwrap()
    }

    fn broken(f: &Finished<State>) -> BTreeSet<&str> {
        f.run
            .trace
            .events()
            .iter()
            .filter_map(|e| match &e.payload {
                Payload::Invariant(p) if p.status == InvariantStatus::Violated => {
                    Some(p.id.as_str())
                }
                _ => None,
            })
            .collect()
    }

    fn markers(t: &Trace) -> Vec<&str> {
        t.events()
            .iter()
            .filter_map(|e| e.annotations.marker.as_ref().map(Slug::as_str))
            .collect()
    }

    fn posted(f: &Finished<State>) -> Vec<(u32, i128)> {
        f.state.posted().map(|(p, m)| (p, m.minor())).collect()
    }

    fn size(f: &Finished<State>) -> usize {
        f.state.bytes(1).unwrap().len()
    }

    /// One row of the `event` table: `sent`, `read` and `status`.
    fn cells(f: &Finished<State>, key: &str) -> (Value, Value, String) {
        let row = f.state.event().get(key).unwrap();
        let cell = |name: &str| row.get(&slug(name)).unwrap().clone();
        let Value::Text(status) = cell("status") else {
            panic!("no status")
        };
        (cell("sent"), cell("read"), status.as_str().to_owned())
    }

    fn cash(minor: i128) -> Value {
        Value::Money(eur(minor).to_wire())
    }

    const RIGHT: [(u32, i128); 2] = [(1, 150), (2, 150)];

    // The teaching runs. The lesson uses the same parameters.
    const JSON_RENAME: Params = &[
        (FORMAT, "json"),
        (CHANGE, "rename-fee"),
        (CHECK, "none"),
        (FEE_DEFAULT, "zero"),
    ];
    const JSON_CHECKED: Params = &[(FORMAT, "json"), (CHANGE, "rename-fee")];
    const AVRO_CHECKED: Params = &[(FORMAT, "avro"), (CHANGE, "rename-fee")];
    const AVRO_ONE_WAY: Params = &[
        (FORMAT, "avro"),
        (CHANGE, "rename-fee"),
        (CHECK, "backward"),
    ];
    const PROTO_REUSE: Params = &[
        (FORMAT, "protobuf"),
        (CHANGE, "reuse-number"),
        (CHECK, "none"),
    ];
    const PROTO_LATEST: Params = &[
        (FORMAT, "protobuf"),
        (CHANGE, "reuse-number"),
        (VERSIONS, "latest"),
    ];
    const PROTO_ALL: Params = &[(FORMAT, "protobuf"), (CHANGE, "reuse-number")];
    const PROTO_RENAME: Params = &[
        (FORMAT, "protobuf"),
        (CHANGE, "rename-fee"),
        (CHECK, "none"),
    ];
    const JSON_NUMBER: Params = &[(FORMAT, "json"), (CHANGE, "none"), (ID_TYPE, "number")];
    const JSON_TEXT: Params = &[(FORMAT, "json"), (CHANGE, "none")];
    const JSON_PARTNER: Params = &[(FORMAT, "json"), (CHANGE, "none"), (READER, "partner")];
    const AVRO_REPLAY: Params = &[
        (FORMAT, "avro"),
        (CHANGE, "add-field"),
        (RELEASE, "reader-first"),
    ];
    const AVRO_ADD: Params = &[(FORMAT, "avro"), (CHANGE, "add-field")];

    #[test]
    fn each_format_works_with_no_change() {
        for (format, bytes) in [("json", 71), ("protobuf", 29), ("avro", 31)] {
            let f = run(&[(FORMAT, format), (CHANGE, "none")], &[]);
            assert_eq!(broken(&f), BTreeSet::new());
            assert_eq!(posted(&f), RIGHT);
            assert_eq!(size(&f), bytes, "{format}");
            assert_eq!(markers(&f.run.trace).last(), Some(&"done"));
        }
    }

    /// The size table of `docs/models/formats.md`. The order is JSON, Protobuf, Avro.
    #[test]
    fn message_sizes() {
        for (change, id, sizes) in [
            ("none", "text", [71, 29, 31]),
            ("rename-fee", "text", [78, 29, 32]),
            ("reuse-number", "text", [88, 32, 34]),
            ("add-field", "text", [88, 32, 34]),
            ("none", "number", [69, 20, 22]),
        ] {
            let got = ["json", "protobuf", "avro"].map(|format| {
                size(&run(
                    &[
                        (FORMAT, format),
                        (CHANGE, change),
                        (CHECK, "none"),
                        (ID_TYPE, id),
                    ],
                    &[],
                ))
            });
            assert_eq!(got, sizes, "{change} {id}");
        }
    }

    // MF-133

    #[test]
    fn mf_133_a_renamed_fee_is_read_as_zero() {
        let f = run(JSON_RENAME, &[]);
        assert_eq!(broken(&f), BTreeSet::from([FEE_EQUAL]));
        assert_eq!(posted(&f), [(1, 0), (2, 0)]);
        assert_eq!(cells(&f, "fee"), (Value::Null, cash(0), "failed".into()));
        assert_eq!(
            cells(&f, "fee_amount"),
            (cash(150), Value::Null, "ignored".into())
        );
        // No service sees an error: each event is finished.
        assert_eq!(f.state.unfinished().count(), 0);

        for fixed in [JSON_CHECKED, AVRO_CHECKED] {
            let f = run(fixed, &[]);
            assert_eq!(f.state.accepted(), Some(false));
            assert_eq!(broken(&f), BTreeSet::new());
            assert_eq!(posted(&f), RIGHT);
        }
    }

    /// Protobuf with implicit presence gives the same zero. An `optional` field lets the reader
    /// stop. Here a new reader reads an old event, in which number 5 does not exist.
    #[test]
    fn mf_133_protobuf_presence() {
        let old_event = |default| {
            run(
                &[
                    (FORMAT, "protobuf"),
                    (CHANGE, "reuse-number"),
                    (CHECK, "none"),
                    (RELEASE, "reader-first"),
                    (FEE_DEFAULT, default),
                ],
                &[],
            )
        };
        let naive = old_event("zero");
        assert_eq!(broken(&naive), BTreeSet::from([FEE_EQUAL]));
        assert_eq!(posted(&naive), [(1, 0), (2, 0)]);
        let stops = old_event("none");
        assert_eq!(broken(&stops), BTreeSet::new());
        assert_eq!(
            stops.state.holds(),
            [(1, Hold::NoValue), (2, Hold::NoValue)]
        );
        assert_eq!(stops.state.unfinished().collect::<Vec<_>>(), [1, 2]);
    }

    /// The first direction alone accepts the rename. An Avro reader with no default then stops,
    /// and one with a default of zero posts zero, whatever the check covers.
    #[test]
    fn a_check_of_one_direction_accepts_the_rename() {
        let f = run(AVRO_ONE_WAY, &[]);
        assert_eq!(f.state.accepted(), Some(true));
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(posted(&f), []);
        assert_eq!(f.state.holds().len(), 2);
        assert_eq!(cells(&f, "fee"), (Value::Null, Value::Null, "lost".into()));

        for check in ["backward", "both"] {
            let f = run(
                &[
                    (CHANGE, "rename-fee"),
                    (CHECK, check),
                    (FEE_DEFAULT, "zero"),
                ],
                &[],
            );
            assert_eq!(f.state.accepted(), Some(true));
            assert_eq!(posted(&f), [(1, 0), (2, 0)]);
        }
    }

    // MF-132

    #[test]
    fn mf_132_a_reused_number_posts_the_discount_as_the_fee() {
        for naive in [PROTO_REUSE, PROTO_LATEST] {
            let f = run(naive, &[]);
            assert_eq!(f.state.accepted(), Some(true));
            assert_eq!(broken(&f), BTreeSet::from([FEE_EQUAL]));
            assert_eq!(posted(&f), [(1, 500), (2, 500)]);
            // The decoder has no error: the number and the wire type are right.
            assert_eq!(f.state.holds(), []);
            assert_eq!(cells(&f, "4"), (cash(500), cash(500), "failed".into()));
            assert_eq!(cells(&f, "5"), (cash(150), Value::Null, "ignored".into()));
        }
        let f = run(PROTO_ALL, &[]);
        assert_eq!(f.state.accepted(), Some(false));
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(posted(&f), RIGHT);
    }

    /// JSON and Avro find the fee by its name, so the same change is safe there.
    #[test]
    fn the_reused_number_does_not_matter_to_json_and_avro() {
        for format in ["json", "avro"] {
            for check in ["none", "both"] {
                let f = run(
                    &[(FORMAT, format), (CHANGE, "reuse-number"), (CHECK, check)],
                    &[],
                );
                assert_eq!(f.state.accepted(), Some(true));
                assert_eq!(broken(&f), BTreeSet::new());
                assert_eq!(posted(&f), RIGHT);
            }
        }
    }

    // MF-134

    #[test]
    fn mf_134_two_long_ids_become_one() {
        let f = run(JSON_NUMBER, &[]);
        assert_eq!(broken(&f), BTreeSet::from([POSTED_ONCE]));
        assert_eq!(posted(&f), [(1, 150)]);
        assert!(markers(&f.run.trace).contains(&"payment-skipped"));
        assert_eq!(
            cells(&f, "id"),
            (
                word("9007199254740993"),
                word("9007199254740992"),
                "failed".into()
            )
        );

        let f = run(JSON_TEXT, &[]);
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(posted(&f), RIGHT);
        // Protobuf and Avro have a 64-bit integer.
        for format in ["protobuf", "avro"] {
            let f = run(
                &[(FORMAT, format), (CHANGE, "none"), (ID_TYPE, "number")],
                &[],
            );
            assert_eq!(broken(&f), BTreeSet::new());
            assert_eq!(posted(&f), RIGHT);
        }
    }

    // One run where each format is the best, and one where it fails

    #[test]
    fn a_partner_with_no_schema_reads_json_only() {
        let f = run(JSON_PARTNER, &[]);
        assert_eq!(posted(&f), RIGHT);
        for format in ["protobuf", "avro"] {
            let f = run(
                &[(FORMAT, format), (CHANGE, "none"), (READER, "partner")],
                &[],
            );
            assert_eq!(broken(&f), BTreeSet::new());
            assert_eq!(posted(&f), []);
            assert_eq!(
                f.state.holds(),
                [(1, Hold::NoSchema), (2, Hold::NoSchema)],
                "{format}"
            );
        }
    }

    #[test]
    fn a_rename_is_safe_in_protobuf_binary() {
        let f = run(PROTO_RENAME, &[]);
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(posted(&f), RIGHT);
        assert_eq!(cells(&f, "4"), (cash(150), cash(150), "delivered".into()));
    }

    #[test]
    fn an_added_field_and_a_replay_of_old_events_are_safe() {
        for format in ["json", "protobuf", "avro"] {
            for release in ["writer-first", "reader-first"] {
                let f = run(
                    &[(FORMAT, format), (CHANGE, "add-field"), (RELEASE, release)],
                    &[],
                );
                assert_eq!(f.state.accepted(), Some(true));
                assert_eq!(broken(&f), BTreeSet::new());
                assert_eq!(posted(&f), RIGHT, "{format} {release}");
                let key = if format == "protobuf" {
                    "5"
                } else {
                    "discount"
                };
                let want = if release == "reader-first" {
                    (Value::Null, Value::Null, "empty".to_owned())
                } else {
                    (cash(500), Value::Null, "ignored".to_owned())
                };
                assert_eq!(cells(&f, key), want, "{format} {release}");
            }
        }
    }

    #[test]
    fn avro_waits_for_the_registry_and_loses_no_payment() {
        // The outage ends: the events that wait are read.
        let f = run(AVRO_ADD, &[registry_down(500)]);
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(posted(&f).len(), 2);
        assert!(markers(&f.run.trace).contains(&"redelivered"));
        // The outage is longer than all deliveries: the events stay in the log.
        let f = run(AVRO_ADD, &[registry_down(86_400_000)]);
        assert_eq!(broken(&f), BTreeSet::new());
        assert_eq!(posted(&f), []);
        assert_eq!(f.state.unfinished().collect::<Vec<_>>(), [1, 2]);
        // JSON and Protobuf do not ask the registry.
        for format in ["json", "protobuf"] {
            let f = run(
                &[(FORMAT, format), (CHANGE, "add-field")],
                &[registry_down(86_400_000)],
            );
            assert_eq!(posted(&f), RIGHT);
        }
    }

    /// The registry keeps an ID for each version that it accepted, and nothing for the others.
    #[test]
    fn the_registry_keeps_only_accepted_versions() {
        let rows = |f: &Finished<State>| -> Vec<(String, Vec<(String, Value)>)> {
            let cells = |r: &Fields| {
                r.iter()
                    .map(|(n, v)| (n.as_str().to_owned(), v.clone()))
                    .collect()
            };
            f.state
                .registry()
                .rows()
                .map(|(k, r)| (k.as_str().to_owned(), cells(r)))
                .collect()
        };
        let version = |n: &str| (format!("v{n}"), vec![("id".to_owned(), word(n))]);
        let refused = run(AVRO_CHECKED, &[]);
        assert_eq!(rows(&refused), [version("1")]);
        assert!(refused.run.trace.events().iter().any(|e| {
            matches!(&e.payload, Payload::Send(p) if p.op.as_str() == "no")
                && e.annotations.marker == Some(slug("change-refused"))
        }));
        let accepted = run(AVRO_ONE_WAY, &[]);
        assert_eq!(rows(&accepted), [version("1"), version("2")]);
        assert!(markers(&accepted.run.trace).contains(&"change-accepted"));
    }

    /// A record of the log has no status: no row changes after the append.
    #[test]
    fn a_log_row_never_changes() {
        for words in [JSON_RENAME, AVRO_CHECKED, AVRO_ONE_WAY] {
            let f = run(words, &[]);
            let logs = |e: &&Event| match &e.payload {
                Payload::RowInsert(p) => {
                    assert!(p.table.as_str() != "log" || p.row.get(&slug("status")).is_none());
                    false
                }
                Payload::RowUpdate(p) => p.table.as_str() == "log",
                _ => false,
            };
            assert_eq!(f.run.trace.events().iter().filter(logs).count(), 0);
        }
    }

    /// With no answer from the registry, the change is not released.
    #[test]
    fn a_change_waits_for_the_check() {
        let down = fault("dependency-down", "registry", &[("for", ms(86_400_000))]);
        let f = run(JSON_CHECKED, std::slice::from_ref(&down));
        assert_eq!(f.state.accepted(), Some(false));
        assert_eq!(posted(&f), RIGHT);
        let down = fault("dependency-down", "registry", &[("for", ms(300))]);
        let f = run(&[(FORMAT, "json"), (CHANGE, "add-field")], &[down]);
        assert_eq!(f.state.accepted(), Some(true));
        assert_eq!(posted(&f), RIGHT);
    }

    // ---- Every combination -------------------------------------------------------------------

    /// If the check covers both directions and all versions, and no fee has a default of zero,
    /// then no fee is wrong and no payment is skipped, in each format and each release order.
    #[test]
    fn the_full_check_gives_no_wrong_fee() {
        let mut runs = 0;
        for format in ["json", "protobuf", "avro"] {
            for change in ["none", "rename-fee", "reuse-number", "add-field"] {
                for release in ["writer-first", "reader-first"] {
                    for default in ["none", "null"] {
                        for reader in ["service", "partner"] {
                            let f = run(
                                &[
                                    (FORMAT, format),
                                    (CHANGE, change),
                                    (RELEASE, release),
                                    (FEE_DEFAULT, default),
                                    (READER, reader),
                                ],
                                &[],
                            );
                            assert_eq!(broken(&f), BTreeSet::new(), "{format} {change} {release}");
                            // Each payment is posted or is still in the log.
                            assert_eq!(f.state.posted().count() + f.state.unfinished().count(), 2);
                            runs += 1;
                        }
                    }
                }
            }
        }
        assert_eq!(runs, 96);
    }

    #[test]
    fn repeated_and_late_messages_post_each_fee_once() {
        for format in ["json", "protobuf", "avro"] {
            for edge in [
                "payments-to-registry",
                "registry-to-payments",
                "payments-to-broker",
                "broker-to-fees",
                "fees-to-broker",
            ] {
                for f in [
                    fault("duplicate", edge, &[("after", ms(30))]),
                    fault("delay", edge, &[("by", ms(700))]),
                ] {
                    let f = run(&[(FORMAT, format)], &[f]);
                    assert_eq!(broken(&f), BTreeSet::new(), "{format} {edge}");
                    let mut fees = posted(&f);
                    fees.sort_unstable();
                    assert_eq!(fees, RIGHT, "{format} {edge}");
                }
            }
        }
        for edge in ["fees-to-registry", "registry-to-fees"] {
            for f in [
                fault("duplicate", edge, &[("after", ms(30))]),
                fault("delay", edge, &[("by", ms(700))]),
            ] {
                let f = run(&[], &[f]);
                assert_eq!(broken(&f), BTreeSet::new(), "{edge}");
                assert_eq!(f.state.posted().count(), 2, "{edge}");
            }
        }
    }

    #[test]
    fn the_extremes_run() {
        for (name, unit, max) in [
            (PAYMENTS, "payments", 4),
            (GAP, "milliseconds", 60_000),
            (LATENCY, "milliseconds", 60_000),
            (RETRY_AFTER, "milliseconds", 60_000),
        ] {
            for bad in [0, max + 1] {
                let r = try_run(&[], &[(name, qty(bad, unit))], &[]);
                assert!(matches!(r, Err(Error::Param(_))), "{name} {bad}");
            }
            for good in [1, max] {
                for format in ["json", "protobuf", "avro"] {
                    let f = try_run(&[(FORMAT, format)], &[(name, qty(good, unit))], &[]).unwrap();
                    assert_eq!(broken(&f), BTreeSet::new(), "{format} {name} {good}");
                }
            }
        }
        // A fee of zero is a correct fee, also when the message does not carry it.
        for default in ["none", "null", "zero"] {
            for format in ["json", "protobuf", "avro"] {
                let words = [(FORMAT, format), (CHANGE, "none"), (FEE_DEFAULT, default)];
                let f = try_run(&words, &[(FEE, cash(0))], &[]).unwrap();
                assert_eq!(broken(&f), BTreeSet::new());
                assert_eq!(posted(&f), [(1, 0), (2, 0)]);
            }
        }
    }

    #[test]
    fn a_run_declares_only_the_parts_that_it_uses() {
        let shape = |words: Params| {
            let f = run(words, &[]);
            (f.run.trace.actors().len(), f.run.trace.edges().len())
        };
        assert_eq!(shape(JSON_RENAME), (4, 3));
        assert_eq!(shape(JSON_CHECKED), (5, 5));
        assert_eq!(shape(AVRO_CHECKED), (5, 7));
        assert_eq!(shape(&[(READER, "partner")]), (5, 5));
        assert!(try_run(JSON_RENAME, &[], &[registry_down(1)]).is_err());
    }

    #[test]
    fn every_marker_is_reachable() {
        let runs = [
            run(AVRO_CHECKED, &[]),
            run(AVRO_ONE_WAY, &[]),
            run(AVRO_ADD, &[registry_down(500)]),
            run(JSON_RENAME, &[]),
            run(JSON_NUMBER, &[]),
        ];
        let seen: BTreeSet<&str> = runs.iter().flat_map(|f| markers(&f.run.trace)).collect();
        let declared: BTreeSet<&str> = MARKERS.iter().copied().collect();
        assert_eq!(seen, declared);
        assert_eq!(declared.len(), MARKERS.len());
    }

    #[test]
    fn runs_are_deterministic_small_and_fast() {
        for words in [
            JSON_RENAME,
            AVRO_CHECKED,
            PROTO_REUSE,
            JSON_NUMBER,
            AVRO_REPLAY,
        ] {
            let start = Instant::now();
            let f = run(words, &[]);
            assert!(start.elapsed().as_millis() < 50);
            assert!(f.run.trace.events().len() <= 70);
            assert_eq!(f.run, run(words, &[]).run);
        }
    }

    #[test]
    fn the_registry_finds_the_model() {
        let m = sim_models::find("event-formats").unwrap();
        assert_eq!(m.info().markers, MARKERS);
    }

    // ---- Snapshots ---------------------------------------------------------------------------

    /// One line per event, then the bytes of each event in the log: the snapshot form.
    fn render(f: &Finished<State>) -> String {
        let mut out = String::new();
        for e in f.run.trace.events() {
            let actor = e.actor.as_ref().map_or("-", |a| a.as_str());
            let via = e
                .edge
                .as_ref()
                .map_or(String::new(), |x| format!(" via {}", x.as_str()));
            let marker = e
                .annotations
                .marker
                .as_ref()
                .map_or(String::new(), |m| format!(" [{}]", m.as_str()));
            writeln!(
                out,
                "{:>4} {:>5}ms {} {actor}{via}{marker} {:?}",
                e.seq,
                e.t.as_millis(),
                e.payload.kind().as_str(),
                e.payload
            )
            .unwrap();
        }
        for p in 1..=4 {
            if let Some(bytes) = f.state.bytes(p) {
                writeln!(out, "p{p}: {} bytes {}", bytes.len(), hex(bytes)).unwrap();
            }
        }
        out
    }

    #[test]
    fn snapshot_json_rename_naive() {
        insta::assert_snapshot!(render(&run(JSON_RENAME, &[])));
    }

    #[test]
    fn snapshot_json_rename_checked() {
        insta::assert_snapshot!(render(&run(JSON_CHECKED, &[])));
    }

    #[test]
    fn snapshot_json_long_id() {
        insta::assert_snapshot!(render(&run(JSON_NUMBER, &[])));
    }

    #[test]
    fn snapshot_protobuf_reused_number() {
        insta::assert_snapshot!(render(&run(PROTO_REUSE, &[])));
    }

    #[test]
    fn snapshot_protobuf_reused_number_checked() {
        insta::assert_snapshot!(render(&run(PROTO_ALL, &[])));
    }

    #[test]
    fn snapshot_avro_rename_checked() {
        insta::assert_snapshot!(render(&run(AVRO_CHECKED, &[])));
    }

    #[test]
    fn snapshot_avro_one_direction() {
        insta::assert_snapshot!(render(&run(AVRO_ONE_WAY, &[])));
    }

    #[test]
    fn snapshot_avro_replay() {
        insta::assert_snapshot!(render(&run(AVRO_REPLAY, &[])));
    }

    #[test]
    fn snapshot_avro_registry_down() {
        insta::assert_snapshot!(render(&run(AVRO_ADD, &[registry_down(500)])));
    }
}
