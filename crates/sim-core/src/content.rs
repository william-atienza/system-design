//! Message content (trace contract 1.3, ADR-016): the payload of a message as it is on the wire.
//!
//! A [`Content`] is valid when it exists: each field goes through [`Content::with`], which
//! applies the name rules. The recorder adds the one rule that needs the message: `key` and
//! `amount` agree with the content.

use alloc::vec::Vec;

use crate::error::Error;
use crate::ids::Text;
use crate::trace::{MAX_FIELDS, Value, WireMoney};

/// Longest field name, in characters.
pub const FIELD_NAME_MAX: usize = 64;

/// The kind of message. One list for every model; a new kind needs no new contract version.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Format {
    /// `http-request`
    HttpRequest,
    /// `http-response`
    HttpResponse,
    /// `queue-message`
    QueueMessage,
    /// `file-record`
    FileRecord,
}

impl Format {
    /// The wire name.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::HttpRequest => "http-request",
            Self::HttpResponse => "http-response",
            Self::QueueMessage => "queue-message",
            Self::FileRecord => "file-record",
        }
    }
}

/// A part of the message.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Part {
    /// The request line or status line, or what names the message on its queue or in its file.
    Line,
    /// The headers. Names compare without case.
    Headers,
    /// The body. A dot in a name separates two levels.
    Body,
}

impl Part {
    /// The parts in wire order.
    pub const ALL: [Self; 3] = [Self::Line, Self::Headers, Self::Body];

    /// The wire name.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Line => "line",
            Self::Headers => "headers",
            Self::Body => "body",
        }
    }
}

/// The payload of a message: a format and three flat maps of field name to value.
///
/// A name is a literal in the model, so a run copies no names. Each map stays in ascending order
/// of name, which gives one trace one spelling.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Content {
    format: Format,
    line: Vec<(&'static str, Value)>,
    headers: Vec<(&'static str, Value)>,
    body: Vec<(&'static str, Value)>,
}

impl Content {
    /// A message of `format` with no field yet.
    #[must_use]
    pub const fn new(format: Format) -> Self {
        Self {
            format,
            line: Vec::new(),
            headers: Vec::new(),
            body: Vec::new(),
        }
    }

    /// The kind of message.
    #[must_use]
    pub const fn format(&self) -> Format {
        self.format
    }

    /// The fields of `part`, in ascending order of name.
    #[must_use]
    pub fn fields(&self, part: Part) -> &[(&'static str, Value)] {
        match part {
            Part::Line => &self.line,
            Part::Headers => &self.headers,
            Part::Body => &self.body,
        }
    }

    /// Adds the field `name` to `part`.
    ///
    /// # Errors
    /// [`Error::InvalidFieldName`] if `name` breaks the name rule, [`Error::DuplicateField`] if
    /// the part has the name, a header that differs only in case, or a body field that makes
    /// one name both a value and a level, or [`Error::TooMany`] after [`MAX_FIELDS`] fields.
    pub fn with(mut self, part: Part, name: &'static str, value: Value) -> Result<Self, Error> {
        if !is_field_name(name) {
            return Err(Error::InvalidFieldName);
        }
        let fields = match part {
            Part::Line => &mut self.line,
            Part::Headers => &mut self.headers,
            Part::Body => &mut self.body,
        };
        if fields.iter().any(|(have, _)| clash(part, have, name)) {
            return Err(Error::DuplicateField);
        }
        if fields.len() >= MAX_FIELDS {
            return Err(Error::TooMany);
        }
        let place = fields.partition_point(|(have, _)| *have < name);
        fields.insert(place, (name, value));
        Ok(self)
    }

    /// `true` when `key` and `amount` of the message are equal to the same fields here: the
    /// header `Idempotency-Key`, and the body fields `key` and `amount`. A field that is on one
    /// side only is not compared.
    pub(crate) fn agrees(&self, key: Option<&Text>, amount: Option<&WireMoney>) -> bool {
        let key_agrees = |v: &Value| key.is_none_or(|k| matches!(v, Value::Text(t) if t == k));
        self.headers
            .iter()
            .filter(|(name, _)| name.eq_ignore_ascii_case("idempotency-key"))
            .all(|(_, v)| key_agrees(v))
            && self.body.iter().all(|(name, v)| match *name {
                "key" => key_agrees(v),
                "amount" => amount.is_none_or(|a| matches!(v, Value::Money(m) if m == a)),
                _ => true,
            })
    }
}

/// `true` when one part cannot have both names.
fn clash(part: Part, a: &str, b: &str) -> bool {
    let above = |a: &str, b: &str| b.strip_prefix(a).is_some_and(|rest| rest.starts_with('.'));
    match part {
        Part::Line => a == b,
        Part::Headers => a.eq_ignore_ascii_case(b),
        Part::Body => a == b || above(a, b) || above(b, a),
    }
}

/// `^[A-Za-z][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+)*$`, at most [`FIELD_NAME_MAX`] characters.
fn is_field_name(name: &str) -> bool {
    name.len() <= FIELD_NAME_MAX
        && name.starts_with(|c: char| c.is_ascii_alphabetic())
        && name.split('.').all(|level| {
            !level.is_empty()
                && level
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
        })
}
