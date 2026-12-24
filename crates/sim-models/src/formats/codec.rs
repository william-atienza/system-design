//! Small encoders and decoders for one flat event in JSON, Protobuf and Avro (P1-270).
//!
//! They are not general codecs. An event has at most [`MAX_FIELDS`] fields, and each value is
//! an integer or a text. `docs/models/formats.md` names the source of each byte rule.
//!
//! # Input limits
//!
//! A decoder reads bytes that it does not trust. It refuses a message above [`MAX_MESSAGE`]
//! bytes, a text above [`MAX_TEXT`] bytes, JSON that nests deeper than [`MAX_DEPTH`], and more
//! than [`MAX_FIELDS`] fields. It compares each length prefix with the bytes that remain before
//! it reads them. It refuses a JSON object that has one name two times.

use alloc::string::String;
use alloc::vec::Vec;
use core::fmt::Write as _;

/// Largest message, in bytes.
pub const MAX_MESSAGE: usize = 1024;
/// Largest text value or field name, in bytes.
pub const MAX_TEXT: usize = 256;
/// Deepest JSON nesting. The event itself is depth 1.
pub const MAX_DEPTH: u8 = 4;
/// Most fields in one message.
pub const MAX_FIELDS: usize = 16;

/// The three formats.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Format {
    /// JSON text (RFC 8259).
    Json,
    /// The Protobuf wire format.
    Protobuf,
    /// The Avro binary encoding.
    Avro,
}

/// What a field holds. Each kind has one form in each format.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    /// A text: JSON string, Protobuf `string`, Avro `string`.
    Text,
    /// Integer minor units: JSON string of digits, Protobuf `int64`, Avro `long`.
    Amount,
    /// An integer: JSON number, Protobuf `int64`, Avro `long`.
    Number,
}

/// What a reader gets when the message has no value for a field.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Default {
    /// Nothing: the field is required. Protobuf has no such rule in proto3, so there the field
    /// is `optional` and the reader sees that it is absent.
    None,
    /// Zero. In Protobuf this is a field with implicit presence.
    Zero,
    /// An explicit "no value": Avro `["null", ...]` with the default `null`, Protobuf
    /// `optional`, an optional JSON member.
    Null,
}

/// One field of a schema.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Field {
    /// The name. JSON and Avro find a field by it.
    pub name: &'static str,
    /// The field number. Protobuf finds a field by it.
    pub number: u32,
    /// What the field holds.
    pub kind: Kind,
    /// What a reader gets when the value is not there.
    pub default: Default,
}

/// One version of the event schema. Avro writes the fields in this order.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Schema {
    /// The version, from 1. The registry also uses it as the schema ID.
    pub version: u32,
    /// The fields.
    pub fields: Vec<Field>,
}

/// A value of a field.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Scalar {
    /// An integer.
    Int(i64),
    /// A text.
    Text(String),
}

/// An event: field names and values.
pub type Record = Vec<(&'static str, Scalar)>;

/// Why bytes or a record were refused.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FormatError {
    /// The message, a text or the number of fields is above its limit.
    TooLong,
    /// JSON nests deeper than [`MAX_DEPTH`].
    TooDeep,
    /// The bytes end inside a value, or a length prefix is larger than the bytes that remain.
    Truncated,
    /// Bytes remain after the event.
    Trailing,
    /// The bytes do not follow the rules of the format.
    Malformed,
    /// A JSON object has one name two times.
    DuplicateName,
    /// A value has the wrong type for its field.
    WrongType,
    /// The record has no value for a field that needs one.
    NoValue,
}

impl Schema {
    /// The field with this name.
    #[must_use]
    pub fn by_name(&self, name: &str) -> Option<&Field> {
        self.fields.iter().find(|f| f.name == name)
    }

    /// The field with this number.
    #[must_use]
    pub fn by_number(&self, number: u32) -> Option<&Field> {
        self.fields.iter().find(|f| f.number == number)
    }
}

/// The value of `name` in a record.
#[must_use]
pub fn value<'a>(record: &'a Record, name: &str) -> Option<&'a Scalar> {
    record.iter().find(|(n, _)| *n == name).map(|(_, v)| v)
}

/// Encodes `record` with `schema`. The result has no registry prefix.
///
/// # Errors
/// [`FormatError::NoValue`] if a field with no default has no value,
/// [`FormatError::WrongType`] if a value does not fit its field, and
/// [`FormatError::TooLong`] above a limit.
pub fn encode(format: Format, schema: &Schema, record: &Record) -> Result<Vec<u8>, FormatError> {
    let mut out = Vec::new();
    if format == Format::Json {
        out.push(b'{');
    }
    for field in &schema.fields {
        let found = match (value(record, field.name), field.default) {
            (None, Default::None) => return Err(FormatError::NoValue),
            (None, Default::Zero) => Some(Scalar::Int(0)),
            (v, _) => v.cloned(),
        };
        match (&found, field.kind) {
            (Some(Scalar::Text(t)), Kind::Text) if t.len() > MAX_TEXT => {
                return Err(FormatError::TooLong);
            }
            (None | Some(Scalar::Text(_)), Kind::Text)
            | (None | Some(Scalar::Int(_)), Kind::Amount | Kind::Number) => {}
            _ => return Err(FormatError::WrongType),
        }
        match format {
            Format::Json => json_member(&mut out, field, found.as_ref()),
            Format::Protobuf => protobuf_field(&mut out, field, found.as_ref()),
            Format::Avro => avro_field(&mut out, field, found.as_ref()),
        }
    }
    if format == Format::Json {
        out.push(b'}');
    }
    if out.len() > MAX_MESSAGE {
        return Err(FormatError::TooLong);
    }
    Ok(out)
}

/// Decodes a message for `reader`: one entry for each field of the reader's schema. `None`
/// means that the message has no value and the field has no default to use.
///
/// Avro needs `writer`, the schema that wrote the bytes. JSON and Protobuf do not look at it.
///
/// # Errors
/// A [`FormatError`] for bytes that break the format or a limit.
pub fn decode(
    format: Format,
    writer: &Schema,
    reader: &Schema,
    bytes: &[u8],
) -> Result<Vec<(&'static str, Option<Scalar>)>, FormatError> {
    if bytes.len() > MAX_MESSAGE {
        return Err(FormatError::TooLong);
    }
    let mut input = Input { rest: bytes };
    let mut found: Vec<Option<Scalar>> = alloc::vec![None; reader.fields.len()];
    match format {
        Format::Json => {
            let members = input.json_document()?;
            for (slot, field) in found.iter_mut().zip(&reader.fields) {
                let member = members.iter().find(|(name, _)| name == field.name);
                *slot = match member {
                    Some((_, node)) => json_scalar(node, field.kind)?,
                    None => None,
                };
            }
        }
        Format::Protobuf => input.protobuf_message(reader, &mut found)?,
        Format::Avro => {
            for field in &writer.fields {
                let v = input.avro_field(field)?;
                let place = reader.fields.iter().position(|f| f.name == field.name);
                if let Some(n) = place {
                    let want = reader.fields.get(n);
                    let text = want.is_some_and(|f| f.kind == Kind::Text);
                    let nullable = want.is_some_and(|f| f.default == Default::Null);
                    // A null fits only a reader field that permits null.
                    if text != (field.kind == Kind::Text) || (v.is_none() && !nullable) {
                        return Err(FormatError::WrongType);
                    }
                    if let Some(slot) = found.get_mut(n) {
                        *slot = v;
                    }
                }
            }
            if !input.rest.is_empty() {
                return Err(FormatError::Trailing);
            }
        }
    }
    Ok(reader
        .fields
        .iter()
        .zip(found)
        .map(|(f, v)| {
            let zero = (f.default == Default::Zero).then_some(Scalar::Int(0));
            (f.name, v.or(zero))
        })
        .collect())
}

/// The integer that a reader gets when it converts `n` to IEEE 754 double precision: 53
/// significant bits, round half to even. Whole numbers only, so there is no float here.
#[must_use]
pub fn double_precision(n: i64) -> i64 {
    let magnitude = n.unsigned_abs();
    let bits = u64::BITS.saturating_sub(magnitude.leading_zeros());
    let lost = bits.saturating_sub(53);
    if lost == 0 {
        return n;
    }
    let kept = magnitude.checked_shr(lost).unwrap_or(0);
    let step = 1_u64.checked_shl(lost).unwrap_or(0);
    let floor = kept.saturating_mul(step);
    let rest = magnitude.saturating_sub(floor);
    let up = match rest.cmp(&(step >> 1)) {
        core::cmp::Ordering::Less => false,
        core::cmp::Ordering::Equal => kept & 1 == 1,
        core::cmp::Ordering::Greater => true,
    };
    let rounded = if up {
        floor.saturating_add(step)
    } else {
        floor
    };
    let result = i64::try_from(rounded).unwrap_or(i64::MAX);
    if n < 0 {
        result.saturating_neg()
    } else {
        result
    }
}

// ---- Encoders ----

fn json_text(out: &mut String, text: &str) {
    out.push('"');
    for c in text.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            c if u32::from(c) < 0x20 => {
                // Writing to a string cannot fail.
                let _ = write!(out, "\\u{:04x}", u32::from(c));
            }
            c => out.push(c),
        }
    }
    out.push('"');
}

/// `"name":value`, with a comma before it unless it is the first. A value that is not there
/// gives no member.
fn json_member(out: &mut Vec<u8>, field: &Field, value: Option<&Scalar>) {
    let Some(value) = value else { return };
    let mut text = String::new();
    if out.len() > 1 {
        text.push(',');
    }
    json_text(&mut text, field.name);
    text.push(':');
    match value {
        Scalar::Text(t) => json_text(&mut text, t),
        Scalar::Int(n) if field.kind == Kind::Amount => {
            let _ = write!(text, "\"{n}\"");
        }
        Scalar::Int(n) => {
            let _ = write!(text, "{n}");
        }
    }
    out.extend_from_slice(text.as_bytes());
}

/// Seven bits in each byte, the low bits first; the high bit says that more bytes follow.
fn varint(out: &mut Vec<u8>, mut n: u64) {
    while n > 0x7f {
        out.push((n & 0x7f) as u8 | 0x80);
        n >>= 7;
    }
    out.push((n & 0x7f) as u8);
}

/// An Avro `long`: zig-zag, then a varint.
fn avro_long(out: &mut Vec<u8>, n: i64) {
    varint(out, (n.cast_unsigned() << 1) ^ (n >> 63).cast_unsigned());
}

/// The tag `(number << 3) | wire type`, then the value. A field with implicit presence and the
/// value 0 is not in the message.
fn protobuf_field(out: &mut Vec<u8>, field: &Field, value: Option<&Scalar>) {
    let tag = u64::from(field.number) << 3;
    match value {
        None => {}
        Some(Scalar::Int(0)) if field.default == Default::Zero => {}
        Some(Scalar::Int(n)) => {
            varint(out, tag);
            varint(out, n.cast_unsigned());
        }
        Some(Scalar::Text(t)) => {
            varint(out, tag | 2);
            varint(out, t.len() as u64);
            out.extend_from_slice(t.as_bytes());
        }
    }
}

/// The value only. A `["null", ...]` union has the index of its branch before the value.
fn avro_field(out: &mut Vec<u8>, field: &Field, value: Option<&Scalar>) {
    if field.default == Default::Null {
        avro_long(out, i64::from(value.is_some()));
    }
    match value {
        None => {}
        Some(Scalar::Int(n)) => avro_long(out, *n),
        Some(Scalar::Text(t)) => {
            avro_long(out, i64::try_from(t.len()).unwrap_or(i64::MAX));
            out.extend_from_slice(t.as_bytes());
        }
    }
}

// ---- Decoders ----

/// A JSON value, as far as the reader needs it.
enum Node {
    Null,
    Int(i64),
    Text(String),
    /// A valid value that no field of the event can hold.
    Other,
}

fn json_scalar(node: &Node, kind: Kind) -> Result<Option<Scalar>, FormatError> {
    match (node, kind) {
        (Node::Null, _) => Ok(None),
        (Node::Text(t), Kind::Text) => Ok(Some(Scalar::Text(t.clone()))),
        (Node::Text(t), Kind::Amount) => {
            // Digits only: `parse` alone accepts a plus sign.
            let digits = t.strip_prefix('-').unwrap_or(t);
            if !digits.bytes().all(|b| b.is_ascii_digit()) {
                return Err(FormatError::WrongType);
            }
            t.parse()
                .map(|n| Some(Scalar::Int(n)))
                .map_err(|_| FormatError::WrongType)
        }
        (Node::Int(n), Kind::Number) => Ok(Some(Scalar::Int(*n))),
        _ => Err(FormatError::WrongType),
    }
}

struct Input<'a> {
    rest: &'a [u8],
}

impl<'a> Input<'a> {
    fn byte(&mut self) -> Result<u8, FormatError> {
        let (first, rest) = self.rest.split_first().ok_or(FormatError::Truncated)?;
        self.rest = rest;
        Ok(*first)
    }

    /// The next `len` bytes. The length is checked against the bytes that remain.
    fn take(&mut self, len: u64) -> Result<&'a [u8], FormatError> {
        let len = usize::try_from(len).map_err(|_| FormatError::Truncated)?;
        let (taken, rest) = self
            .rest
            .split_at_checked(len)
            .ok_or(FormatError::Truncated)?;
        self.rest = rest;
        Ok(taken)
    }

    fn text(&mut self, len: u64) -> Result<String, FormatError> {
        let bytes = self.take(len)?;
        if bytes.len() > MAX_TEXT {
            return Err(FormatError::TooLong);
        }
        core::str::from_utf8(bytes)
            .map(String::from)
            .map_err(|_| FormatError::Malformed)
    }

    /// At most ten bytes, and at most 64 bits.
    fn varint(&mut self) -> Result<u64, FormatError> {
        let mut n = 0_u64;
        for shift in (0..64).step_by(7) {
            let byte = self.byte()?;
            let bits = u64::from(byte & 0x7f);
            if shift == 63 && byte > 1 {
                return Err(FormatError::Malformed);
            }
            n |= bits.checked_shl(shift).unwrap_or(0);
            if byte & 0x80 == 0 {
                return Ok(n);
            }
        }
        Err(FormatError::Malformed)
    }

    // ---- Protobuf ----

    /// Reads each field. An unknown field is skipped, and the last value of a repeated field
    /// wins, as the Protobuf documentation says. A known number with another wire type is also
    /// an unknown field, as in the official library.
    fn protobuf_message(
        &mut self,
        reader: &Schema,
        found: &mut [Option<Scalar>],
    ) -> Result<(), FormatError> {
        let mut count = 0_usize;
        while !self.rest.is_empty() {
            count = count.saturating_add(1);
            if count > MAX_FIELDS {
                return Err(FormatError::TooLong);
            }
            let tag = u32::try_from(self.varint()?).map_err(|_| FormatError::Malformed)?;
            let number = tag >> 3;
            if number == 0 {
                return Err(FormatError::Malformed);
            }
            let place = reader.fields.iter().position(|f| f.number == number);
            let is_text = place.and_then(|n| reader.fields.get(n)).map(|f| f.kind);
            let scalar = match (tag & 7, is_text) {
                (0, Some(Kind::Amount | Kind::Number)) => Scalar::Int(self.varint()?.cast_signed()),
                (2, Some(Kind::Text)) => {
                    let len = self.varint()?;
                    Scalar::Text(self.text(len)?)
                }
                (wire, _) => {
                    match wire {
                        0 => self.varint().map(|_| ())?,
                        1 => self.take(8).map(|_| ())?,
                        2 => {
                            let len = self.varint()?;
                            self.take(len)?;
                        }
                        5 => self.take(4).map(|_| ())?,
                        // Groups are not in use, and 6 and 7 do not exist.
                        _ => return Err(FormatError::Malformed),
                    }
                    continue;
                }
            };
            if let Some(slot) = place.and_then(|n| found.get_mut(n)) {
                *slot = Some(scalar);
            }
        }
        Ok(())
    }

    // ---- Avro ----

    fn avro_long(&mut self) -> Result<i64, FormatError> {
        let n = self.varint()?;
        Ok((n >> 1).cast_signed() ^ (n & 1).cast_signed().wrapping_neg())
    }

    fn avro_field(&mut self, field: &Field) -> Result<Option<Scalar>, FormatError> {
        if field.default == Default::Null {
            match self.avro_long()? {
                0 => return Ok(None),
                1 => {}
                _ => return Err(FormatError::Malformed),
            }
        }
        if field.kind != Kind::Text {
            return self.avro_long().map(|n| Some(Scalar::Int(n)));
        }
        // A negative length is not legal.
        let len = u64::try_from(self.avro_long()?).map_err(|_| FormatError::Malformed)?;
        self.text(len).map(|t| Some(Scalar::Text(t)))
    }

    // ---- JSON ----

    fn space(&mut self) {
        while let Some((b' ' | b'\t' | b'\n' | b'\r', rest)) = self.rest.split_first() {
            self.rest = rest;
        }
    }

    /// Takes `byte` if it is next.
    fn eat(&mut self, byte: u8) -> bool {
        let found = self.rest.first() == Some(&byte);
        if found {
            self.rest = self.rest.get(1..).unwrap_or_default();
        }
        found
    }

    fn json_document(&mut self) -> Result<Vec<(String, Node)>, FormatError> {
        self.space();
        if !self.eat(b'{') {
            return Err(FormatError::Malformed);
        }
        let members = self.json_members(1)?;
        self.space();
        if self.rest.is_empty() {
            Ok(members)
        } else {
            Err(FormatError::Trailing)
        }
    }

    /// The members of an object after its `{`, and the `}`.
    fn json_members(&mut self, depth: u8) -> Result<Vec<(String, Node)>, FormatError> {
        let mut members: Vec<(String, Node)> = Vec::new();
        self.space();
        if self.eat(b'}') {
            return Ok(members);
        }
        loop {
            self.space();
            if self.byte()? != b'"' {
                return Err(FormatError::Malformed);
            }
            let name = self.json_string()?;
            if members.iter().any(|(n, _)| *n == name) {
                return Err(FormatError::DuplicateName);
            }
            if members.len() >= MAX_FIELDS {
                return Err(FormatError::TooLong);
            }
            self.space();
            if self.byte()? != b':' {
                return Err(FormatError::Malformed);
            }
            let node = self.json_value(depth)?;
            members.push((name, node));
            self.space();
            match self.byte()? {
                b',' => {}
                b'}' => return Ok(members),
                _ => return Err(FormatError::Malformed),
            }
        }
    }

    /// One value inside a container of depth `depth`.
    fn json_value(&mut self, depth: u8) -> Result<Node, FormatError> {
        self.space();
        let deeper = depth.saturating_add(1);
        let first = self.byte()?;
        match first {
            b'"' => self.json_string().map(Node::Text),
            b'{' | b'[' if deeper > MAX_DEPTH => Err(FormatError::TooDeep),
            b'{' => self.json_members(deeper).map(|_| Node::Other),
            b'[' => {
                self.space();
                if self.eat(b']') {
                    return Ok(Node::Other);
                }
                loop {
                    self.json_value(deeper)?;
                    self.space();
                    match self.byte()? {
                        b',' => {}
                        b']' => return Ok(Node::Other),
                        _ => return Err(FormatError::Malformed),
                    }
                }
            }
            b'n' => self.json_word(b"ull", Node::Null),
            b't' => self.json_word(b"rue", Node::Other),
            b'f' => self.json_word(b"alse", Node::Other),
            b'-' | b'0'..=b'9' => self.json_number(first),
            _ => Err(FormatError::Malformed),
        }
    }

    fn json_word(&mut self, tail: &[u8], node: Node) -> Result<Node, FormatError> {
        self.rest = self.rest.strip_prefix(tail).ok_or(FormatError::Malformed)?;
        Ok(node)
    }

    /// Takes the digits that are next.
    fn digits(&mut self) -> &'a [u8] {
        let end = self.rest.iter().take_while(|b| b.is_ascii_digit()).count();
        let (digits, rest) = self.rest.split_at_checked(end).unwrap_or_default();
        self.rest = rest;
        digits
    }

    /// `first` is the byte that was read: a digit or the minus sign.
    fn json_number(&mut self, first: u8) -> Result<Node, FormatError> {
        let negative = first == b'-';
        let lead = if negative { self.byte()? } else { first };
        if !lead.is_ascii_digit() {
            return Err(FormatError::Malformed);
        }
        let more = self.digits();
        if lead == b'0' && !more.is_empty() {
            return Err(FormatError::Malformed);
        }
        let mut whole = true;
        if self.eat(b'.') {
            whole = false;
            if self.digits().is_empty() {
                return Err(FormatError::Malformed);
            }
        }
        if self.eat(b'e') || self.eat(b'E') {
            whole = false;
            if !self.eat(b'+') {
                self.eat(b'-');
            }
            if self.digits().is_empty() {
                return Err(FormatError::Malformed);
            }
        }
        if !whole {
            return Ok(Node::Other);
        }
        // Count down for a negative number, so that the lowest integer fits.
        let mut n = 0_i64;
        for digit in core::iter::once(&lead).chain(more) {
            let d = i64::from(digit & 0x0f);
            n = n
                .checked_mul(10)
                .and_then(|n| {
                    if negative {
                        n.checked_sub(d)
                    } else {
                        n.checked_add(d)
                    }
                })
                .ok_or(FormatError::TooLong)?;
        }
        Ok(Node::Int(n))
    }

    /// The text after its opening quote.
    fn json_string(&mut self) -> Result<String, FormatError> {
        let mut out = Vec::new();
        loop {
            if out.len() > MAX_TEXT {
                return Err(FormatError::TooLong);
            }
            match self.byte()? {
                b'"' => return String::from_utf8(out).map_err(|_| FormatError::Malformed),
                b'\\' => {
                    let c = match self.byte()? {
                        c @ (b'"' | b'\\' | b'/') => char::from(c),
                        b'b' => '\u{8}',
                        b'f' => '\u{c}',
                        b'n' => '\n',
                        b'r' => '\r',
                        b't' => '\t',
                        b'u' => self.json_escape()?,
                        _ => return Err(FormatError::Malformed),
                    };
                    out.extend_from_slice(c.encode_utf8(&mut [0; 4]).as_bytes());
                }
                b if b < 0x20 => return Err(FormatError::Malformed),
                b => out.push(b),
            }
        }
    }

    fn hex4(&mut self) -> Result<u32, FormatError> {
        let mut n = 0_u32;
        for _ in 0..4 {
            let digit = char::from(self.byte()?)
                .to_digit(16)
                .ok_or(FormatError::Malformed)?;
            n = (n << 4) | digit;
        }
        Ok(n)
    }

    /// `\uXXXX`, or two of them for a character above U+FFFF. Half of a pair is refused.
    fn json_escape(&mut self) -> Result<char, FormatError> {
        let high = self.hex4()?;
        let code = if (0xd800..0xdc00).contains(&high) {
            if self.byte()? != b'\\' || self.byte()? != b'u' {
                return Err(FormatError::Malformed);
            }
            let low = self.hex4()?;
            if !(0xdc00..0xe000).contains(&low) {
                return Err(FormatError::Malformed);
            }
            0x1_0000_u32.saturating_add(((high & 0x3ff) << 10) | (low & 0x3ff))
        } else {
            high
        };
        char::from_u32(code).ok_or(FormatError::Malformed)
    }
}
