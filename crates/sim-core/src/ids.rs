//! Identifiers and short text, validated against the trace contract when they are made.
//!
//! A value of these types is always valid on the wire, so the trace writer (P0-16) never
//! has to check them again.

use alloc::string::String;
use core::fmt;

use crate::error::Error;

/// Longest slug the contract allows, in characters.
pub const SLUG_MAX: usize = 64;
/// Longest free text the contract allows, in characters.
pub const TEXT_MAX: usize = 256;

/// A stable lower-case identifier: letters, digits and single hyphens, starting with a letter,
/// at most 64 characters (`^[a-z][a-z0-9]*(-[a-z0-9]+)*$`).
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Slug(String);

impl Slug {
    /// Checks `s` and wraps it.
    ///
    /// # Errors
    /// [`Error::InvalidSlug`] if `s` does not match the contract pattern.
    pub fn new(s: &str) -> Result<Self, Error> {
        if is_slug(s) {
            Ok(Self(String::from(s)))
        } else {
            Err(Error::InvalidSlug)
        }
    }

    /// The slug as a string.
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

fn is_slug(s: &str) -> bool {
    let bytes = s.as_bytes();
    if bytes.is_empty() || bytes.len() > SLUG_MAX {
        return false;
    }
    let mut after_hyphen = false;
    for (n, &c) in bytes.iter().enumerate() {
        match c {
            b'a'..=b'z' => after_hyphen = false,
            b'0'..=b'9' if n > 0 => after_hyphen = false,
            b'-' if n > 0 && !after_hyphen => after_hyphen = true,
            _ => return false,
        }
    }
    !after_hyphen
}

/// `true` for a character free text may not contain (issue #89, ASP-58): control characters
/// (Cc), the bidirectional controls, every other format character (Cf) except U+200C and
/// U+200D (which scripts such as Persian and Hindi need, and the renderer keeps), the line and
/// paragraph separators U+2028 and U+2029, and noncharacters. The same list is in
/// `tools/contracts/validate.mjs`, `crates/lesson-schema/src/ident.rs` and
/// `docs/trace-contract.md`.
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

/// Short free text, at most 256 characters, with no control, bidirectional, invisible or
/// noncharacter code points ([`is_forbidden_text_char`]). Never rendered as HTML.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Text(String);

impl Text {
    /// Checks the length and the characters of `s` and wraps it.
    ///
    /// # Errors
    /// [`Error::InvalidText`] if `s` is longer than [`TEXT_MAX`] characters or contains a
    /// character [`is_forbidden_text_char`] names.
    pub fn new(s: &str) -> Result<Self, Error> {
        if s.chars().count() <= TEXT_MAX && !s.chars().any(is_forbidden_text_char) {
            Ok(Self(String::from(s)))
        } else {
            Err(Error::InvalidText)
        }
    }

    /// The text as a string.
    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

macro_rules! slug_id {
    ($(#[$doc:meta])* $name:ident) => {
        $(#[$doc])*
        #[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
        pub struct $name(Slug);

        impl $name {
            /// Checks `s` as a slug and wraps it.
            ///
            /// # Errors
            /// [`Error::InvalidSlug`] if `s` is not a valid slug.
            pub fn new(s: &str) -> Result<Self, Error> {
                Slug::new(s).map(Self)
            }

            /// The underlying slug.
            #[must_use]
            pub fn slug(&self) -> &Slug {
                &self.0
            }

            /// The id as a string.
            #[must_use]
            pub fn as_str(&self) -> &str {
                self.0.as_str()
            }
        }

        impl From<Slug> for $name {
            fn from(slug: Slug) -> Self {
                Self(slug)
            }
        }

        impl fmt::Display for $name {
            fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
                fmt::Display::fmt(&self.0, f)
            }
        }
    };
}

slug_id!(
    /// A declared actor (client, service, store, ledger and so on).
    ActorId
);
slug_id!(
    /// A declared directed edge between two actors.
    EdgeId
);
slug_id!(
    /// A message id. Each id is sent once per run.
    MsgId
);

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slug_accepts_contract_examples() {
        for s in ["a", "client-to-api", "m1", "k-7f3a", "a1-b2-c3"] {
            assert!(Slug::new(s).is_ok(), "{s}");
        }
        assert!(Slug::new(&"a".repeat(64)).is_ok());
    }

    #[test]
    fn slug_rejects_bad_shapes() {
        for s in [
            "", "1a", "-a", "a-", "a--b", "A", "a_b", "a b", "é", "a.b", "a\n",
        ] {
            assert_eq!(Slug::new(s), Err(Error::InvalidSlug), "{s:?}");
        }
        assert_eq!(Slug::new(&"a".repeat(65)), Err(Error::InvalidSlug));
    }

    #[test]
    fn text_counts_characters_not_bytes() {
        assert!(Text::new(&"é".repeat(256)).is_ok());
        assert_eq!(Text::new(&"é".repeat(257)), Err(Error::InvalidText));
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
            assert_eq!(
                Text::new(&alloc::format!("a{bad}b")),
                Err(Error::InvalidText),
                "{bad:?}"
            );
        }
        for ok in [
            "می\u{200c}خواهم",
            "क्\u{200d}ष",
            "é 日本 😀",
            "tab\u{a0}space",
            "\u{e000}",
        ] {
            assert!(Text::new(ok).is_ok(), "{ok:?}");
        }
    }
}
