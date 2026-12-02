//! Identifiers, bounded text, dates and bounded lists.

use core::fmt;
use core::marker::PhantomData;

use serde::de::{Error as _, Visitor};
use serde::{Deserialize, Deserializer, Serialize};

use crate::limits::{MAX_LESSON_ID_LEN, MAX_SLUG_LEN};

/// Reads a string and nothing else; `expecting` names the accepted form in error messages.
pub(crate) struct StrVisitor(pub(crate) &'static str);

impl Visitor<'_> for StrVisitor {
    type Value = String;

    fn expecting(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.0)
    }

    fn visit_str<E: serde::de::Error>(self, v: &str) -> Result<String, E> {
        Ok(v.to_owned())
    }
}

/// Reads a string with `visitor`, then checks it with `check`, which returns why it is wrong.
pub(crate) fn checked_str<'de, D: Deserializer<'de>>(
    d: D,
    expecting: &'static str,
    check: fn(&str) -> Result<(), String>,
) -> Result<String, D::Error> {
    let s = d.deserialize_str(StrVisitor(expecting))?;
    check(&s).map_err(D::Error::custom)?;
    Ok(s)
}

fn is_slug(s: &str) -> bool {
    let b = s.as_bytes();
    matches!(b.first(), Some(b'a'..=b'z'))
        && b.iter()
            .all(|c| matches!(c, b'a'..=b'z' | b'0'..=b'9' | b'-'))
        && !s.contains("--")
        && !s.ends_with('-')
}

pub(crate) fn check_slug(s: &str) -> Result<(), String> {
    if s.len() > MAX_SLUG_LEN {
        return Err(format!("`{s}` is longer than {MAX_SLUG_LEN} characters"));
    }
    if !is_slug(s) {
        return Err(format!(
            "`{s}` is not a slug: use lower-case letters, digits and single hyphens, starting with a letter"
        ));
    }
    Ok(())
}

/// A stable identifier: lower-case letters, digits and single hyphens, starting with a letter,
/// at most 64 characters (`client-to-api`). The same rule as the trace contract's slug.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize)]
#[serde(transparent)]
pub struct Slug(String);

impl Slug {
    /// Reads a slug; the error says what is wrong.
    pub(crate) fn parse(s: &str) -> Result<Self, String> {
        check_slug(s).map(|()| Self(s.to_owned()))
    }

    /// The identifier as text.
    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl fmt::Display for Slug {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for Slug {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        checked_str(d, "a slug string, such as \"client-to-api\"", check_slug).map(Self)
    }
}

fn check_lesson_id(s: &str) -> Result<(), String> {
    let b = s.as_bytes();
    let ok = s.len() <= MAX_LESSON_ID_LEN
        && matches!(b.first(), Some(b'a'..=b'z'))
        && b.iter().all(|c| matches!(c, b'a'..=b'z' | b'0'..=b'9'));
    if ok {
        Ok(())
    } else {
        Err(format!(
            "`{s}` is not a lesson id: use lower-case letters and digits, starting with a letter, at most {MAX_LESSON_ID_LEN} characters (\"b1\")"
        ))
    }
}

/// A lesson id in lower case, without the slug: `b1`, `i5`, `toy`. The lesson folder is
/// `<lesson-id>-<slug>`.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize)]
#[serde(transparent)]
pub struct LessonId(String);

impl LessonId {
    /// The id as text.
    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl fmt::Display for LessonId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for LessonId {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        checked_str(d, "a lesson id string, such as \"b1\"", check_lesson_id).map(Self)
    }
}

/// `true` for a character plain text may not contain (issue #89, ASP-58): control characters
/// (Cc), the bidirectional controls, every other format character (Cf) except U+200C and
/// U+200D, the separators U+2028 and U+2029, and noncharacters. This is the same list as
/// `sim_core::ids::is_forbidden_text_char` and `tools/contracts/validate.mjs`; this crate does
/// not depend on `sim-core`, so each keeps its own copy, and each has a test for it.
#[must_use]
pub fn is_forbidden_text_char(c: char) -> bool {
    let u = u32::from(c);
    matches!(
        u,
        0..=0x1F
            | 0x7F..=0x9F
            | 0xAD
            | 0x600..=0x605
            | 0x61C
            | 0x6DD
            | 0x70F
            | 0x890..=0x891
            | 0x8E2
            | 0x180E
            | 0x200B
            | 0x200E..=0x200F
            | 0x2028..=0x202E
            | 0x2060..=0x2064
            | 0x2066..=0x206F
            | 0xFDD0..=0xFDEF
            | 0xFEFF
            | 0xFFF9..=0xFFFB
            | 0x1_10BD
            | 0x1_10CD
            | 0x1_3430..=0x1_343F
            | 0x1_BCA0..=0x1_BCA3
            | 0x1_D173..=0x1_D17A
            | 0xE_0001
            | 0xE_0020..=0xE_007F
    ) || (u & 0xFFFE) == 0xFFFE
}

/// Plain text of 1 to `MAX` characters (Unicode scalar values) with no control, bidirectional,
/// invisible or noncharacter code point. Never rendered as HTML.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(transparent)]
pub struct Text<const MAX: usize>(String);

impl<const MAX: usize> Text<MAX> {
    /// The text.
    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl<'de, const MAX: usize> Deserialize<'de> for Text<MAX> {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        let s = d.deserialize_str(StrVisitor("a string"))?;
        let n = s.chars().count();
        if n == 0 || n > MAX {
            return Err(D::Error::custom(format!(
                "text must have 1 to {MAX} characters, found {n}"
            )));
        }
        if let Some(c) = s.chars().find(|c| is_forbidden_text_char(*c)) {
            return Err(D::Error::custom(format!(
                "text must not contain control, bidirectional or invisible characters (found U+{:04X})",
                u32::from(c)
            )));
        }
        Ok(Self(s))
    }
}

fn check_date(s: &str) -> Result<(), String> {
    let b = s.as_bytes();
    let digits =
        |r: core::ops::Range<usize>| b.get(r).is_some_and(|d| d.iter().all(u8::is_ascii_digit));
    let month_ok = matches!(
        (b.get(5), b.get(6)),
        (Some(b'0'), Some(b'1'..=b'9')) | (Some(b'1'), Some(b'0'..=b'2'))
    );
    let day_ok = matches!(
        (b.get(8), b.get(9)),
        (Some(b'0'), Some(b'1'..=b'9'))
            | (Some(b'1' | b'2'), Some(b'0'..=b'9'))
            | (Some(b'3'), Some(b'0' | b'1'))
    );
    let ok = b.len() == 10
        && digits(0..4)
        && b.get(4) == Some(&b'-')
        && b.get(7) == Some(&b'-')
        && month_ok
        && day_ok;
    if ok {
        Ok(())
    } else {
        Err(format!("`{s}` is not an ISO 8601 date (YYYY-MM-DD)"))
    }
}

/// A calendar date as an ISO 8601 string, `"2027-01-31"`. A quoted string, not a TOML date, so
/// the JSON form is the same text.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(transparent)]
pub struct Date(String);

impl Date {
    /// Reads a date; the error says what is wrong.
    pub(crate) fn parse(s: &str) -> Result<Self, String> {
        check_date(s).map(|()| Self(s.to_owned()))
    }

    /// The date as text.
    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl<'de> Deserialize<'de> for Date {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        checked_str(
            d,
            "a quoted date string, such as \"2027-01-31\"",
            check_date,
        )
        .map(Self)
    }
}

/// A list of `MIN` to `MAX` entries.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(transparent)]
pub struct List<T, const MIN: usize, const MAX: usize>(Vec<T>);

impl<T, const MIN: usize, const MAX: usize> List<T, MIN, MAX> {
    /// The entries, in file order.
    #[must_use]
    pub fn as_slice(&self) -> &[T] {
        &self.0
    }

    /// Iterates over the entries in file order.
    pub fn iter(&self) -> core::slice::Iter<'_, T> {
        self.0.iter()
    }

    /// How many entries there are.
    #[must_use]
    pub fn len(&self) -> usize {
        self.0.len()
    }

    /// Whether the list is empty (only possible when `MIN` is 0).
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }
}

impl<T, const MIN: usize, const MAX: usize> Default for List<T, MIN, MAX> {
    /// An empty list. Used only for optional lists, where `MIN` is 0.
    fn default() -> Self {
        Self(Vec::new())
    }
}

impl<'a, T, const MIN: usize, const MAX: usize> IntoIterator for &'a List<T, MIN, MAX> {
    type Item = &'a T;
    type IntoIter = core::slice::Iter<'a, T>;

    fn into_iter(self) -> Self::IntoIter {
        self.0.iter()
    }
}

struct ListVisitor<T, const MIN: usize, const MAX: usize>(PhantomData<T>);

impl<'de, T: Deserialize<'de>, const MIN: usize, const MAX: usize> Visitor<'de>
    for ListVisitor<T, MIN, MAX>
{
    type Value = Vec<T>;

    fn expecting(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "an array of {MIN} to {MAX} entries")
    }

    fn visit_seq<A: serde::de::SeqAccess<'de>>(self, mut seq: A) -> Result<Vec<T>, A::Error> {
        let mut out = Vec::new();
        while let Some(item) = seq.next_element()? {
            // Stop reading at the first entry past the limit, so a huge array costs no more.
            if out.len() >= MAX {
                return Err(A::Error::custom(format!(
                    "expected {MIN} to {MAX} entries, found more than {MAX}"
                )));
            }
            out.push(item);
        }
        if out.len() < MIN {
            return Err(A::Error::custom(format!(
                "expected {MIN} to {MAX} entries, found {}",
                out.len()
            )));
        }
        Ok(out)
    }
}

impl<'de, T: Deserialize<'de>, const MIN: usize, const MAX: usize> Deserialize<'de>
    for List<T, MIN, MAX>
{
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        d.deserialize_seq(ListVisitor::<T, MIN, MAX>(PhantomData))
            .map(Self)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slugs() {
        for ok in ["a", "client-to-api", "b1", "x9-y"] {
            assert!(check_slug(ok).is_ok(), "{ok}");
        }
        for bad in [
            "",
            "A",
            "1a",
            "a--b",
            "a-",
            "-a",
            "a_b",
            "a b",
            &"a".repeat(65),
        ] {
            assert!(check_slug(bad).is_err(), "{bad}");
        }
    }

    fn text(s: &str) -> Result<Text<40>, serde_json::Error> {
        serde_json::from_value(serde_json::Value::String(s.into()))
    }

    #[test]
    fn text_refuses_hidden_and_control_characters_but_keeps_zwnj_and_zwj() {
        for bad in [
            "\u{0}",
            "\u{1b}",
            "\u{7f}",
            "\u{85}",
            "\u{ad}",
            "\u{61c}",
            "\u{200b}",
            "\u{200e}",
            "\u{202e}",
            "\u{2028}",
            "\u{2029}",
            "\u{2066}",
            "\u{2069}",
            "\u{feff}",
            "\u{fdd0}",
            "\u{ffff}",
            "\u{1fffe}",
            "\u{10ffff}",
            "\u{e0041}",
            "\u{e007f}",
        ] {
            assert!(text(&format!("a{bad}b")).is_err(), "{bad:?}");
        }
        for ok in [
            "می\u{200c}خواهم",
            "क्\u{200d}ष",
            "é 日本 😀",
            "tab\u{a0}space",
            "\u{e000}",
        ] {
            assert!(text(ok).is_ok(), "{ok:?}");
        }
    }

    #[test]
    fn lesson_ids() {
        assert!(check_lesson_id("b1").is_ok());
        assert!(check_lesson_id("toy").is_ok());
        for bad in ["", "B1", "1b", "b-1", "abcdefghijklmnopq"] {
            assert!(check_lesson_id(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn dates() {
        for ok in ["2027-01-31", "2026-12-01", "2028-02-29", "2027-10-10"] {
            assert!(check_date(ok).is_ok(), "{ok}");
        }
        for bad in [
            "2027-1-31",
            "2027-13-01",
            "2027-00-10",
            "2027-01-32",
            "27-01-01",
            "2027/01/01",
        ] {
            assert!(check_date(bad).is_err(), "{bad}");
        }
    }
}
