//! The frontmatter reader: a closed subset of YAML, read fail-closed.
//!
//! Note frontmatter is YAML because Obsidian requires it (ADR-003). Full YAML has anchors,
//! tags, multi-line scalars and implicit typing, none of which a note needs, so this reader
//! accepts only the forms below and reports anything else as a syntax error. Every accepted
//! block is valid YAML with the same meaning in Obsidian.
//!
//! ```yaml
//! # a comment line
//! type: design                    # (comments only on their own line)
//! title: "Idempotency keys"
//! level: 3
//! alternatives: ["[[row-lock]]", "[[conditional-update]]"]
//! mitigates:
//!   - "[[mf-01]]"
//! requires: []
//! ```
//!
//! - One `key: value` per line; keys are lower-case letters, digits and `_`.
//! - A value is a scalar, a one-line `[a, b]` list of scalars, or a block list of `- scalar`
//!   lines. Nothing nests.
//! - A scalar is double-quoted (escapes `\"` and `\\` only), single-quoted (`''` for a quote)
//!   or plain. A plain scalar may not start with a YAML indicator or contain `: ` or ` #`.

use core::fmt;

/// Longest frontmatter block, in lines.
pub const MAX_FRONTMATTER_LINES: usize = 200;

/// Where a frontmatter problem is. Lines count from 1 at the first line after the opening
/// `---`; columns count characters from 1.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub struct Pos {
    /// The line inside the frontmatter block, from 1.
    pub line: usize,
    /// The column in characters, from 1.
    pub column: usize,
}

/// How YAML would read a plain scalar. Text properties accept only [`Plain::Text`] or a
/// quoted scalar, so a summary of `yes` or `2026` must be quoted.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Plain {
    /// A string.
    Text,
    /// A decimal integer without a sign or leading zeros.
    Integer,
    /// `true`, `false`, `yes`, `no`, `on`, `off` in any case.
    Bool,
    /// `null` or `~`.
    Null,
    /// Any other number form: a sign, a fraction, an exponent, hex, octal, `.inf`, `.nan`.
    Number,
}

/// One scalar value.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Scalar {
    /// The text, without quotes and with escapes resolved.
    pub text: String,
    /// Whether the scalar was quoted. A quoted scalar is always a string.
    pub quoted: bool,
    /// Where the scalar starts.
    pub pos: Pos,
}

impl Scalar {
    /// How YAML reads this scalar.
    #[must_use]
    pub fn plain_kind(&self) -> Plain {
        if self.quoted {
            return Plain::Text;
        }
        let t = self.text.as_str();
        let lower = t.to_ascii_lowercase();
        if matches!(lower.as_str(), "null" | "~") {
            return Plain::Null;
        }
        if matches!(
            lower.as_str(),
            "true" | "false" | "yes" | "no" | "on" | "off" | "y" | "n"
        ) {
            return Plain::Bool;
        }
        let digits = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit());
        if digits(t) {
            return if t.len() > 1 && t.starts_with('0') {
                Plain::Number
            } else {
                Plain::Integer
            };
        }
        let unsigned = t.strip_prefix(['-', '+']).unwrap_or(t);
        let numeric = matches!(lower.as_str(), ".inf" | "-.inf" | "+.inf" | ".nan")
            || unsigned
                .strip_prefix("0x")
                .or_else(|| unsigned.strip_prefix("0o"))
                .is_some_and(|h| !h.is_empty() && h.bytes().all(|b| b.is_ascii_hexdigit()))
            || is_decimal(unsigned);
        if numeric { Plain::Number } else { Plain::Text }
    }
}

/// Whether `s` is an unsigned decimal number: digits (with `_`), an optional fraction and an
/// optional exponent, with at least one digit before the exponent.
fn is_decimal(s: &str) -> bool {
    let (mantissa, exponent) = match s.find(['e', 'E']) {
        Some(i) => (s.get(..i).unwrap_or_default(), s.get(i.saturating_add(1)..)),
        None => (s, None),
    };
    let digits = |p: &str| p.bytes().all(|b| b.is_ascii_digit() || b == b'_');
    let (whole, fraction) = mantissa.split_once('.').unwrap_or((mantissa, ""));
    let mantissa_ok = digits(whole)
        && digits(fraction)
        && mantissa.bytes().any(|b| b.is_ascii_digit())
        && !whole.starts_with('_');
    let exponent_ok = exponent.is_none_or(|e| {
        let e = e.strip_prefix(['-', '+']).unwrap_or(e);
        !e.is_empty() && e.bytes().all(|b| b.is_ascii_digit())
    });
    mantissa_ok && exponent_ok
}

/// A property's value.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Value {
    /// `key:` with nothing after it (YAML null).
    Empty,
    /// One scalar.
    Scalar(Scalar),
    /// A list of scalars, from `[a, b]` or `- a` lines.
    List(Vec<Scalar>),
}

/// One `key: value` property.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Entry {
    /// The key.
    pub key: String,
    /// Where the key starts.
    pub pos: Pos,
    /// Where the value starts (the key's position when the value is empty).
    pub value_pos: Pos,
    /// The value.
    pub value: Value,
}

/// Why a frontmatter block is outside the supported subset.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SyntaxError {
    /// Where the problem is.
    pub pos: Pos,
    /// What is wrong, in one line.
    pub message: String,
}

impl fmt::Display for SyntaxError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}:{}: {}", self.pos.line, self.pos.column, self.message)
    }
}

fn err<T>(line: usize, column: usize, message: impl Into<String>) -> Result<T, SyntaxError> {
    Err(SyntaxError {
        pos: Pos { line, column },
        message: message.into(),
    })
}

/// Splits a note into `(frontmatter, body, body_line)`: the text between the opening `---`
/// line and the closing one, the text after it, and the line (from 1) where the body starts.
/// `None` when the note does not start with a block that closes within
/// [`MAX_FRONTMATTER_LINES`] lines. A UTF-8 byte order mark is the caller's to strip.
#[must_use]
pub fn split(src: &str) -> Option<(&str, &str, usize)> {
    let rest = src
        .strip_prefix("---\n")
        .or_else(|| src.strip_prefix("---\r\n"))?;
    let mut offset = 0usize;
    for (n, line) in rest
        .split_inclusive('\n')
        .enumerate()
        .take(MAX_FRONTMATTER_LINES)
    {
        if line.trim_end() == "---" {
            let fm = rest.get(..offset)?;
            let body = rest.get(offset.saturating_add(line.len())..)?;
            return Some((fm, body, n.saturating_add(3)));
        }
        offset = offset.saturating_add(line.len());
    }
    None
}

/// The frontmatter as YAML reads it, in JSON: the form the emitted JSON Schema validates.
/// A number that is not a plain integer becomes `{"$number": "<text>"}`, which no schema
/// accepts, so the schema refuses it as the reader does.
#[must_use]
pub fn to_json(entries: &[Entry]) -> serde_json::Value {
    use serde_json::{Value as Json, json};
    let scalar = |s: &Scalar| match s.plain_kind() {
        Plain::Text => Json::String(s.text.clone()),
        Plain::Integer => s
            .text
            .parse::<u64>()
            .map_or_else(|_| json!({ "$number": s.text }), Json::from),
        Plain::Bool => Json::Bool(matches!(
            s.text.to_ascii_lowercase().as_str(),
            "true" | "yes" | "on" | "y"
        )),
        Plain::Null => Json::Null,
        Plain::Number => json!({ "$number": s.text }),
    };
    let map = entries
        .iter()
        .map(|e| {
            let v = match &e.value {
                Value::Empty => Json::Null,
                Value::Scalar(s) => scalar(s),
                Value::List(items) => Json::Array(items.iter().map(scalar).collect()),
            };
            (e.key.clone(), v)
        })
        .collect();
    Json::Object(map)
}

/// Characters before byte `at` of `line`, plus one: the column of that byte.
fn column(line: &str, at: usize) -> usize {
    line.get(..at)
        .unwrap_or(line)
        .chars()
        .count()
        .saturating_add(1)
}

fn is_key(s: &str) -> bool {
    let b = s.as_bytes();
    matches!(b.first(), Some(b'a'..=b'z'))
        && b.iter()
            .all(|c| matches!(c, b'a'..=b'z' | b'0'..=b'9' | b'_'))
}

const UNCLOSED: &str = "the quoted string is not closed on this line";

/// The context of one scalar: its line, the line number and the byte where it starts.
#[derive(Clone, Copy)]
struct Ctx<'a> {
    line: &'a str,
    n: usize,
    at: usize,
}

impl Ctx<'_> {
    fn pos(self) -> Pos {
        Pos {
            line: self.n,
            column: column(self.line, self.at),
        }
    }

    /// An error `offset` bytes into the scalar.
    fn err<T>(self, offset: usize, message: impl Into<String>) -> Result<T, SyntaxError> {
        err(
            self.n,
            column(self.line, self.at.saturating_add(offset)),
            message,
        )
    }

    fn quoted(self, text: String) -> Scalar {
        Scalar {
            text,
            quoted: true,
            pos: self.pos(),
        }
    }
}

/// A `"..."` scalar; `text` starts at the opening quote.
fn double_quoted<'a>(c: Ctx<'_>, text: &'a str) -> Result<(Scalar, &'a str), SyntaxError> {
    let mut out = String::new();
    let mut chars = text.char_indices().skip(1);
    while let Some((i, ch)) = chars.next() {
        match ch {
            '"' => {
                let rest = text.get(i.saturating_add(1)..).unwrap_or_default();
                return Ok((c.quoted(out), rest));
            }
            '\\' => match chars.next() {
                Some((_, e @ ('"' | '\\'))) => out.push(e),
                _ => {
                    return c.err(
                        i,
                        "only the escapes \\\" and \\\\ are supported in a quoted string",
                    );
                }
            },
            ch => out.push(ch),
        }
    }
    c.err(0, UNCLOSED)
}

/// A `'...'` scalar; `text` starts at the opening quote.
fn single_quoted<'a>(c: Ctx<'_>, text: &'a str) -> Result<(Scalar, &'a str), SyntaxError> {
    let mut out = String::new();
    let mut chars = text.char_indices().skip(1);
    while let Some((i, ch)) = chars.next() {
        if ch != '\'' {
            out.push(ch);
            continue;
        }
        let rest = text.get(i.saturating_add(1)..).unwrap_or_default();
        if rest.starts_with('\'') {
            out.push('\'');
            chars.next();
        } else {
            return Ok((c.quoted(out), rest));
        }
    }
    c.err(0, UNCLOSED)
}

/// An unquoted scalar. `flow` is true inside `[...]`, where it also ends at `,` or `]`.
fn plain<'a>(c: Ctx<'_>, text: &'a str, flow: bool) -> Result<(Scalar, &'a str), SyntaxError> {
    if let Some(first) = text.chars().next()
        && "-?:,[]{}#&*!|>%@`".contains(first)
    {
        return c.err(
            0,
            format!(
                "a value cannot start with `{first}` here: put the text in quotes (maps, nested lists, anchors, tags and multi-line text are not supported)"
            ),
        );
    }
    let end = if flow {
        text.find([',', ']']).unwrap_or(text.len())
    } else {
        text.len()
    };
    let raw = text.get(..end).unwrap_or(text);
    let rest = text.get(end..).unwrap_or_default();
    let value = raw.trim_end();
    let bad = value
        .find(": ")
        .or_else(|| value.find(" #"))
        .or_else(|| value.strip_suffix(':').map(str::len))
        .or_else(|| {
            if flow {
                value.find(['[', '{', '}'])
            } else {
                None
            }
        });
    if let Some(i) = bad {
        return c.err(
            i,
            "put this text in quotes: an unquoted value cannot contain `: `, ` #` or brackets, or end with `:`",
        );
    }
    Ok((
        Scalar {
            text: value.to_owned(),
            quoted: false,
            pos: c.pos(),
        },
        rest,
    ))
}

/// Reads one scalar at the start of `text` (which begins at byte `at` of `line`). Returns the
/// scalar and the unread rest.
fn scalar<'a>(
    line: &str,
    n: usize,
    at: usize,
    text: &'a str,
    flow: bool,
) -> Result<(Scalar, &'a str), SyntaxError> {
    let c = Ctx { line, n, at };
    match text.chars().next() {
        Some('"') => double_quoted(c, text),
        Some('\'') => single_quoted(c, text),
        Some(_) => plain(c, text, flow),
        None => c.err(0, "a value is missing"),
    }
}

/// Reads `[a, b]` starting after the `[`.
fn flow_list(line: &str, n: usize, open: usize) -> Result<Vec<Scalar>, SyntaxError> {
    let mut items = Vec::new();
    let mut at = open.saturating_add(1);
    loop {
        let text = line.get(at..).unwrap_or_default();
        let trimmed = text.trim_start();
        at = at.saturating_add(text.len().saturating_sub(trimmed.len()));
        if let Some(after) = trimmed.strip_prefix(']') {
            if !items.is_empty() {
                return err(n, column(line, at), "remove the comma before `]`");
            }
            return end_of_list(line, n, at, after).map(|()| items);
        }
        let (item, rest) = scalar(line, n, at, trimmed, true)?;
        items.push(item);
        at = line.len().saturating_sub(rest.len());
        let after = rest.trim_start();
        at = at.saturating_add(rest.len().saturating_sub(after.len()));
        if let Some(tail) = after.strip_prefix(']') {
            return end_of_list(line, n, at, tail).map(|()| items);
        }
        if after.starts_with(',') {
            at = at.saturating_add(1);
        } else {
            return err(
                n,
                column(line, at),
                "expected `,` or `]`: a list is written on one line, or as `- item` lines",
            );
        }
    }
}

fn end_of_list(line: &str, n: usize, close: usize, after: &str) -> Result<(), SyntaxError> {
    if after.trim().is_empty() {
        Ok(())
    } else {
        err(
            n,
            column(line, close.saturating_add(1)),
            "nothing may follow the closing `]`",
        )
    }
}

fn whole_scalar(line: &str, n: usize, at: usize, text: &str) -> Result<Scalar, SyntaxError> {
    let (s, rest) = scalar(line, n, at, text, false)?;
    if rest.trim().is_empty() {
        Ok(s)
    } else {
        err(
            n,
            column(line, line.len().saturating_sub(rest.len())),
            "nothing may follow the closing quote (comments go on their own line)",
        )
    }
}

/// The state between lines: the entries so far and the block list being read, if any.
#[derive(Default)]
struct State {
    entries: Vec<Entry>,
    /// Whether the last key had no value on its line, so `- item` lines may follow.
    open: bool,
    /// The indent of those item lines, once the first is seen.
    block: Option<usize>,
}

/// A `- item` line under the last key.
fn item_line(st: &mut State, line: &str, n: usize, indent: usize) -> Result<(), SyntaxError> {
    let col = column(line, indent);
    let Some(last) = st.entries.last_mut().filter(|_| st.open) else {
        return err(
            n,
            col,
            "a `- item` line must follow a `key:` line with no value",
        );
    };
    if st.block.is_some_and(|b| b != indent) {
        return err(
            n,
            col,
            "list items under one key must share the same indent",
        );
    }
    st.block = Some(indent);
    let text = line.get(indent.saturating_add(1)..).unwrap_or_default();
    let item = text.trim_start();
    let at = line.len().saturating_sub(item.len());
    let s = whole_scalar(line, n, at, item)?;
    match &mut last.value {
        Value::List(v) => v.push(s),
        v => {
            last.value_pos = s.pos;
            *v = Value::List(vec![s]);
        }
    }
    Ok(())
}

/// A `key: value` or `key:` line.
fn key_line(st: &mut State, line: &str, n: usize) -> Result<(), SyntaxError> {
    let Some(colon) = line.find(':') else {
        return err(n, 1, "expected `key: value`");
    };
    let key = line.get(..colon).unwrap_or_default();
    if !is_key(key) {
        return err(
            n,
            1,
            format!("`{key}` is not a property name: use lower-case letters, digits and `_`"),
        );
    }
    if st.entries.iter().any(|e| e.key == key) {
        return err(n, 1, format!("property `{key}` is written twice"));
    }
    let after = line.get(colon.saturating_add(1)..).unwrap_or_default();
    let pos = Pos { line: n, column: 1 };
    st.block = None;
    st.open = after.trim().is_empty();
    let (value_pos, value) = if st.open {
        (pos, Value::Empty)
    } else {
        if !after.starts_with(' ') {
            return err(
                n,
                column(line, colon.saturating_add(1)),
                "put a space after the `:`",
            );
        }
        let text = after.trim_start();
        let at = line.len().saturating_sub(text.len());
        let value = if text.starts_with('[') {
            Value::List(flow_list(line, n, at)?)
        } else {
            Value::Scalar(whole_scalar(line, n, at, text)?)
        };
        let value_pos = Pos {
            line: n,
            column: column(line, at),
        };
        (value_pos, value)
    };
    st.entries.push(Entry {
        key: key.to_owned(),
        pos,
        value_pos,
        value,
    });
    Ok(())
}

/// Reads a frontmatter block (the text between the two `---` lines).
///
/// # Errors
///
/// The first place where the text leaves the supported subset.
pub fn parse(src: &str) -> Result<Vec<Entry>, SyntaxError> {
    let mut st = State::default();
    for (i, raw) in src.split('\n').enumerate() {
        let n = i.saturating_add(1);
        let line = raw.strip_suffix('\r').unwrap_or(raw);
        if n > MAX_FRONTMATTER_LINES.saturating_add(1) {
            return err(
                n,
                1,
                format!("frontmatter is longer than {MAX_FRONTMATTER_LINES} lines"),
            );
        }
        let body = line.trim_start_matches(' ');
        let indent = line.len().saturating_sub(body.len());
        if body.starts_with('\t') {
            return err(
                n,
                column(line, indent),
                "tabs are not allowed: indent with spaces",
            );
        }
        if body.trim_end().is_empty() || body.starts_with('#') {
            continue;
        }
        if body == "-" || body.starts_with("- ") {
            item_line(&mut st, line, n, indent)?;
        } else if indent > 0 {
            return err(
                n,
                column(line, indent),
                "nested and multi-line values are not supported: write `key: value` at the start of the line",
            );
        } else {
            key_line(&mut st, line, n)?;
        }
    }
    Ok(st.entries)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn texts(v: &Value) -> Vec<&str> {
        match v {
            Value::List(items) => items.iter().map(|s| s.text.as_str()).collect(),
            Value::Scalar(s) => vec![s.text.as_str()],
            Value::Empty => vec![],
        }
    }

    #[test]
    fn reads_the_subset() {
        let src = "# comment\ntype: design\ntitle: \"A \\\"b\\\" c\"\nsummary: 'it''s here'\nlevel: 3\nalternatives: [\"[[a]]\", \"[[b]]\" ]\nrequires: []\nmitigates:\n  - \"[[mf-01]]\"\n  - \"[[mf-18]]\"\ncons:\n";
        let e = parse(src).unwrap();
        let keys: Vec<_> = e.iter().map(|x| x.key.as_str()).collect();
        assert_eq!(
            keys,
            [
                "type",
                "title",
                "summary",
                "level",
                "alternatives",
                "requires",
                "mitigates",
                "cons"
            ]
        );
        assert_eq!(texts(&e[1].value), ["A \"b\" c"]);
        assert_eq!(texts(&e[2].value), ["it's here"]);
        assert_eq!(texts(&e[4].value), ["[[a]]", "[[b]]"]);
        assert_eq!(e[5].value, Value::List(vec![]));
        assert_eq!(texts(&e[6].value), ["[[mf-01]]", "[[mf-18]]"]);
        assert_eq!(e[7].value, Value::Empty);
        assert_eq!(e[6].value_pos, Pos { line: 9, column: 5 });
        assert_eq!(
            e[4].value_pos,
            Pos {
                line: 6,
                column: 15
            }
        );
    }

    #[test]
    fn refuses_everything_else() {
        for (src, line, column) in [
            ("a: [[x]]\n", 1, 5),        // an unquoted wikilink is a nested list in YAML
            ("a: { minor: 1 }\n", 1, 4), // maps
            ("a: |\n  text\n", 1, 4),    // block scalars
            ("a: &x 1\n", 1, 4),         // anchors
            ("a: !!str 1\n", 1, 4),      // tags
            ("a:\n  b: 1\n", 2, 3),      // nesting
            ("a: \"x\n", 1, 4),          // open quote
            ("a: \"x\\n\"\n", 1, 6),     // other escapes
            ("a: x # c\n", 1, 5),        // trailing comment
            ("a: x: y\n", 1, 5),         // colon in plain text
            ("a: [x, ]\n", 1, 8),        // trailing comma
            ("a: [x] y\n", 1, 7),        // text after a list
            ("a: \"x\" y\n", 1, 7),      // text after a quote
            ("a: 1\na: 2\n", 2, 1),      // duplicate key
            ("A: 1\n", 1, 1),            // key form
            ("a:1\n", 1, 3),             // no space
            ("- x\n", 1, 1),             // item without a key
            ("a: 1\n  - x\n", 2, 3),     // item after a value
            ("a:\n  - x\n - y\n", 3, 2), // uneven indent
            ("\ta: 1\n", 1, 1),          // tab
            ("just text\n", 1, 1),       // no key
            ("a: [x\n", 1, 6),           // open list
        ] {
            let e = parse(src).expect_err(src);
            assert_eq!((e.pos.line, e.pos.column), (line, column), "{src:?}: {e}");
        }
    }

    #[test]
    fn plain_kinds() {
        let kind = |t: &str| {
            Scalar {
                text: t.into(),
                quoted: false,
                pos: Pos { line: 1, column: 1 },
            }
            .plain_kind()
        };
        for t in [
            "design",
            "sme-reviewed",
            "2026-12-01",
            "1 retry",
            "v1.2",
            "e5",
        ] {
            assert_eq!(kind(t), Plain::Text, "{t}");
        }
        for t in ["0", "3", "12000"] {
            assert_eq!(kind(t), Plain::Integer, "{t}");
        }
        for t in ["true", "No", "ON", "y"] {
            assert_eq!(kind(t), Plain::Bool, "{t}");
        }
        for t in ["null", "~", "NULL"] {
            assert_eq!(kind(t), Plain::Null, "{t}");
        }
        for t in [
            "1.5", "-3", "+3", "1e3", ".5", "0x1F", "007", ".inf", ".NaN", "1_000",
        ] {
            assert_eq!(kind(t), Plain::Number, "{t}");
        }
    }

    #[test]
    fn splits_a_note() {
        let (fm, body, line) = split("---\ntype: pattern\n---\n# Title\n").unwrap();
        assert_eq!(fm, "type: pattern\n");
        assert_eq!(body, "# Title\n");
        assert_eq!(line, 4);
        assert!(split("# no frontmatter\n").is_none());
        assert!(split("---\ntype: x\n").is_none());
    }
}
