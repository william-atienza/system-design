//! Text that looks like a real card number or a real token, for SDC113 (`content.rs`).
//!
//! This is a net for accidents, not a wall: a person who hides a value on purpose gets past it.
//! Each rule looks at the form of the text, so an identifier with a date, a time or a counter
//! passes for every seed, not only for the seeds that miss a check digit.

/// Why a value cannot stay.
pub(super) const CARD: &str = "looks like a card number";
/// Why a value cannot stay.
pub(super) const TOKEN: &str = "looks like a token";
/// Why a value cannot stay.
pub(super) const SECRET: &str = "holds a secret, and its value is not a placeholder";

/// How a name with a secret value ends: its last words, without case and without separators.
const SECRET_ENDS: [&str; 33] = [
    "cookie",
    "token",
    "jwt",
    "secret",
    "password",
    "passwd",
    "passphrase",
    "passcode",
    "pwd",
    "pin",
    "otp",
    "cvc",
    "cvv",
    "csc",
    "credential",
    "credentials",
    "apikey",
    "accesskey",
    "secretkey",
    "privatekey",
    "signingkey",
    "encryptionkey",
    "securitycode",
    "sessionid",
    "sessionkey",
    // These in one word, with no capital or separator to find the last word by.
    "setcookie",
    "accesstoken",
    "refreshtoken",
    "idtoken",
    "authtoken",
    "sessiontoken",
    "csrftoken",
    "clientsecret",
];

/// Names of the last level that are secret as a whole. A `card-authorization` is a business term.
const SECRET_NAMES: [&str; 2] = ["authorization", "proxyauthorization"];

/// Ends of names that have the word `token` and hold no secret.
const OPEN_ENDS: [&str; 5] = [
    "pagetoken",
    "continuationtoken",
    "synctoken",
    "idempotencytoken",
    "fencingtoken",
];

/// Ends of names that hold a card number. A masked number can stand there too.
const CARD_ENDS: [&str; 4] = ["pan", "cardnumber", "cardno", "primaryaccountnumber"];

/// Last words of names whose value is a digest or an identifier of a trace, which looks random.
const DIGEST_ENDS: [&str; 7] = [
    "digest",
    "hash",
    "checksum",
    "etag",
    "fingerprint",
    "traceparent",
    "traceid",
];

/// How known kinds of token start.
const TOKEN_STARTS: [&str; 17] = [
    "eyJ",
    "sk_live_",
    "sk_test_",
    "rk_live_",
    "rk_test_",
    "pk_live_",
    "whsec_",
    "ghp_",
    "gho_",
    "ghs_",
    "ghu_",
    "ghr_",
    "github_pat_",
    "glpat-",
    "xox",
    "AKIA",
    "AIza",
];

/// Starts that ordinary identifiers have too: the rest must look made by a machine.
const WEAK_STARTS: [&str; 3] = ["sk-", "npm_", "ASIA"];

/// Fewest characters of a token that starts as one of [`TOKEN_STARTS`].
const TOKEN_MIN: usize = 16;
/// Fewest characters of random mixed letters, in one word.
const RANDOM_MIN: usize = 24;
/// Fewest characters of a piece that counts for [`RANDOM_MIN`].
const PIECE_MIN: usize = 8;
/// Fewest characters of random letters of one case with digits, such as 16 bytes in hexadecimal.
const HEX_MIN: usize = 32;

/// `true` when `digits` pass the Luhn check of card numbers.
fn luhn(digits: &[u32]) -> bool {
    let sum: u32 = digits
        .iter()
        .rev()
        .enumerate()
        .map(|(n, d)| match (n % 2, d.saturating_mul(2)) {
            (0, _) => *d,
            (_, twice) if twice > 9 => twice.saturating_sub(9),
            (_, twice) => twice,
        })
        .sum();
    sum.is_multiple_of(10)
}

/// `true` when a card scheme gives numbers that start and are as long as `digits`.
fn has_issuer(digits: &[u32]) -> bool {
    let start = |n: usize| {
        digits
            .iter()
            .take(n)
            .fold(0_u32, |all, d| all.saturating_mul(10).saturating_add(*d))
    };
    let (two, three, four) = (start(2), start(3), start(4));
    match digits.len() {
        14 => matches!(two, 36 | 38 | 39) || matches!(three, 300..=305) || four == 3095,
        15 => matches!(two, 34 | 37),
        // A date in six digits can start a reference: 261224 is 24 December 2026.
        16 if matches!(four, 2200..=2204 | 2221..=2720) => {
            let day = start(6);
            !(matches!(day / 100 % 100, 1..=12) && matches!(day % 100, 1..=31))
        }
        16 if matches!(two, 51..=55) => true,
        13 | 16 | 19 if start(1) == 4 => true,
        16..=19 if matches!(two, 60 | 62 | 64 | 65) || matches!(four, 3528..=3589) => true,
        13..=19 => matches!(
            four,
            5018 | 5020 | 5038 | 5893 | 6304 | 6759 | 6761 | 6762 | 6763
        ),
        _ => false,
    }
}

/// A decimal digit, also in its full-width form.
fn digit(c: char) -> Option<u32> {
    match c {
        '\u{FF10}'..='\u{FF19}' => u32::from(c).checked_sub(0xFF10),
        _ => c.to_digit(10),
    }
}

/// What can stand between two groups of a card number, one to three times.
fn is_gap(c: char) -> bool {
    c.is_whitespace()
        || matches!(
            c,
            '-' | '.' | '_' | '/' | ',' | '\u{B7}' | '\u{2010}'..='\u{2015}' | '\u{2212}'
        )
}

/// The lengths of the groups in which people write a card number.
const SHAPES: [&[usize]; 6] = [
    &[4, 4, 4, 4],
    &[4, 4, 4, 4, 3],
    &[4, 4, 4, 1],
    &[4, 6, 5],
    &[4, 6, 4],
    &[6, 10],
];

/// Digits that stand together.
struct Group {
    digits: Vec<u32>,
    /// Only [`is_gap`] characters, at most three, are between this group and the one before.
    joined: bool,
}

fn groups(text: &str) -> Vec<Group> {
    let mut out: Vec<Group> = Vec::new();
    // The characters since the last digit, when each can be a gap.
    let mut gap = None;
    for c in text.chars() {
        if let Some(d) = digit(c) {
            if gap == Some(0)
                && let Some(last) = out.last_mut()
            {
                last.digits.push(d);
            } else {
                out.push(Group {
                    digits: vec![d],
                    joined: gap.is_some_and(|n| n <= 3),
                });
            }
            gap = Some(0_usize);
        } else {
            gap = gap.filter(|_| is_gap(c)).map(|n| n.saturating_add(1));
        }
    }
    out
}

/// `true` when `text` has a number of a card scheme that passes the Luhn check, in one piece or
/// in the usual groups. A group is never cut, so a longer number is not a card.
fn has_card_number(text: &str) -> bool {
    let is_card = |digits: &[u32]| {
        // Equal digits can pass the check, and no card has them.
        let varied = digits.iter().any(|d| Some(d) != digits.first());
        varied && has_issuer(digits) && luhn(digits)
    };
    let text = without_long_hex(&without_references(&without_uuids(text)));
    let groups = groups(&text);
    (0..groups.len()).any(|start| {
        let rest = groups.get(start..).unwrap_or_default();
        if rest.first().is_some_and(|g| is_card(&g.digits)) {
            return true;
        }
        SHAPES.iter().any(|shape| {
            let Some(run) = rest.get(..shape.len()) else {
                return false;
            };
            let fits = run.iter().zip(*shape).all(|(g, n)| g.digits.len() == *n)
                && run.iter().skip(1).all(|g| g.joined);
            let digits: Vec<u32> = run.iter().flat_map(|g| g.digits.iter().copied()).collect();
            fits && is_card(&digits)
        })
    })
}

/// `text` with each UUID blanked: its middle groups have four characters, as a card number has.
fn without_uuids(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(c) = rest.chars().next() {
        let uuid = rest.get(..36).filter(|word| {
            word.split('-').map(str::len).eq([8, 4, 4, 4, 12])
                && word.bytes().all(|b| b == b'-' || b.is_ascii_hexdigit())
        });
        let taken = uuid.map_or(c.len_utf8(), str::len);
        if uuid.is_some() {
            out.push('#');
        } else {
            out.push(c);
        }
        rest = rest.get(taken..).unwrap_or_default();
    }
    out
}

/// `text` with each long word of small hexadecimal digits blanked: a digest or a trace id can
/// have any run of digits in it.
fn without_long_hex(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for word in text.split_inclusive(|c: char| !c.is_alphanumeric()) {
        let bare = word.trim_end_matches(|c: char| !c.is_alphanumeric());
        let hex = bare.len() >= 20
            && bare.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
            && bare.bytes().any(|b| b.is_ascii_lowercase());
        if hex {
            out.push('#');
            out.push_str(word.strip_prefix(bare).unwrap_or_default());
        } else {
            out.push_str(word);
        }
    }
    out
}

/// `text` with each trace context, IBAN and creditor reference (`RF`) blanked. The last two have
/// check digits of their own, so nothing else goes. They are in one piece, or in groups of four with one space.
fn without_references(text: &str) -> String {
    let words: Vec<&str> = text
        .split(' ')
        .map(|word| if is_traceparent(word) { "#" } else { word })
        .collect();
    let mut out: Vec<&str> = Vec::new();
    let mut at = 0_usize;
    while let Some(first) = words.get(at) {
        let mut whole = String::from(*first);
        let mut end = at.saturating_add(1);
        let mut open = first.len() == 4;
        while open && let Some(next) = words.get(end) {
            if next.is_empty() || next.len() > 4 || !next.bytes().all(is_iban_byte) {
                break;
            }
            whole.push_str(next);
            open = next.len() == 4;
            end = end.saturating_add(1);
        }
        if is_iban(&whole) {
            out.push("#");
            at = end;
        } else {
            out.push(first);
            at = at.saturating_add(1);
        }
    }
    out.join(" ")
}

const fn is_iban_byte(b: u8) -> bool {
    b.is_ascii_uppercase() || b.is_ascii_digit()
}

/// `true` for two letters and two check digits that pass the check of ISO 7064 (mod 97).
fn is_iban(word: &str) -> bool {
    let bytes = word.as_bytes();
    let head = bytes.iter().take(2).all(u8::is_ascii_uppercase)
        && bytes.iter().skip(2).take(2).all(u8::is_ascii_digit);
    if !head || !(15..=34).contains(&bytes.len()) || !bytes.iter().copied().all(is_iban_byte) {
        return false;
    }
    let rest = bytes
        .iter()
        .skip(4)
        .chain(bytes.iter().take(4))
        .filter_map(|b| char::from(*b).to_digit(36))
        .fold(0_u32, |rest, d| {
            let shift = if d > 9 { 100 } else { 10 };
            rest.saturating_mul(shift).saturating_add(d) % 97
        });
    rest == 1
}

/// The number of places where the kind of character changes, without a capital letter that
/// starts a word. Random text changes at about every second character, and a name rarely.
fn changes(piece: &str) -> usize {
    let kind = |b: u8| match b {
        b'a'..=b'z' => 0_u8,
        b'A'..=b'Z' => 1,
        _ => 2,
    };
    piece
        .bytes()
        .zip(piece.bytes().skip(1))
        .map(|(a, b)| (kind(a), kind(b)))
        .filter(|(a, b)| a != b && (*a, *b) != (1, 0))
        .count()
}

fn is_mixed(piece: &str) -> bool {
    changes(piece).saturating_mul(4) >= piece.len()
}

fn has_letter_and_digit(piece: &str) -> bool {
    piece.bytes().any(|b| b.is_ascii_alphabetic()) && piece.bytes().any(|b| b.is_ascii_digit())
}

/// `true` when `word` (no spaces) has text that a machine made at random: base64 with 24 or more
/// characters, or 32 or more letters of one case with digits.
fn is_random(word: &str) -> bool {
    let pieces = || word.split(|c: char| !c.is_ascii_alphanumeric());
    let one_case = pieces().any(|p| {
        let hex = p.bytes().all(|b| b.is_ascii_hexdigit());
        p.len() >= HEX_MIN && has_letter_and_digit(p) && (hex || is_mixed(p))
    });
    let both = pieces().filter(|p| {
        p.len() >= PIECE_MIN
            && p.bytes().any(|b| b.is_ascii_lowercase())
            && p.bytes().any(|b| b.is_ascii_uppercase())
            && is_mixed(p)
    });
    one_case
        || (both.map(str::len).sum::<usize>() >= RANDOM_MIN
            && word.bytes().any(|b| b.is_ascii_digit()))
}

/// `true` for the W3C trace context: `00-<32>-<16>-01` in hexadecimal.
fn is_traceparent(word: &str) -> bool {
    word.split('-').map(str::len).eq([2, 32, 16, 2])
        && word.bytes().all(|b| b == b'-' || b.is_ascii_hexdigit())
}

/// `true` when `word` starts as a known kind of token.
fn is_known(word: &str) -> bool {
    word.len() >= TOKEN_MIN
        && (TOKEN_STARTS.iter().any(|start| word.starts_with(start))
            || WEAK_STARTS
                .iter()
                .filter_map(|start| word.strip_prefix(start))
                .any(|rest| {
                    rest.split(['-', '_'])
                        .any(|p| p.len() >= 12 && has_letter_and_digit(p))
                }))
}

/// `true` when `text` has `Bearer` or `Basic` with a value after it that can be a credential.
fn has_credential(text: &str) -> bool {
    let words: Vec<&str> = text.split_whitespace().collect();
    words.windows(2).any(|pair| {
        let &[scheme, value] = pair else { return false };
        let scheme = scheme.trim_start_matches(|c: char| !c.is_ascii_alphabetic());
        // `Bearer realm="api"`, as a server asks for a token.
        let parameter = value
            .split_once('=')
            .is_some_and(|(_, v)| !v.trim_matches('=').is_empty());
        if parameter || value.starts_with('(') {
            return false;
        }
        if scheme == "Bearer" && words.len() == 2 {
            return true;
        }
        let inner_capital = value.bytes().any(|b| b.is_ascii_lowercase())
            && value.bytes().skip(1).any(|b| b.is_ascii_uppercase());
        (scheme.eq_ignore_ascii_case("bearer") || scheme.eq_ignore_ascii_case("basic"))
            && (value.len() >= 4 && value.ends_with('=')
                || value.len() >= 6 && (has_letter_and_digit(value) || inner_capital)
                || value.len() >= 20)
    })
}

/// `true` when `text` has a word that looks like a token, a private key, or a scheme with a
/// credential. With `digest`, random text can stand: the field holds a digest.
fn has_token(text: &str, digest: bool) -> bool {
    let lower = text.to_ascii_lowercase();
    let digest = digest
        || ["sha-", "sha2", "sha3", "sha5", "md5"]
            .iter()
            .any(|s| lower.starts_with(s));
    text.contains("PRIVATE KEY")
        || has_credential(text)
        || text
            .split(|c: char| !(c.is_ascii_alphanumeric() || matches!(c, '_' | '-')))
            .any(is_known)
        || (!digest
            && text
                .split(|c: char| c.is_whitespace() || matches!(c, '"' | '\'' | ',' | ';' | '&'))
                .any(|word| !is_traceparent(word) && is_random(word)))
}

/// `true` for a placeholder: text in round brackets, after at most a scheme (`Bearer (token)`)
/// or a name (`session=(id)`).
fn is_placeholder(text: &str) -> bool {
    text.split_once('(').is_some_and(|(before, rest)| {
        let word = before.trim_end_matches([' ', '=']);
        (word.is_empty() || word.len() < before.len())
            && word.len() <= 16
            && word.bytes().all(|b| b.is_ascii_alphabetic() || b == b'-')
            && rest.strip_suffix(')').is_some_and(|inside| {
                !inside.is_empty()
                    && inside
                        .bytes()
                        .all(|b| b.is_ascii_lowercase() || matches!(b, b' ' | b'-'))
            })
    })
}

/// `true` for a card number with most digits hidden, such as `**** 4242`.
fn is_masked(text: &str) -> bool {
    let hidden = text
        .chars()
        .filter(|c| matches!(c, '*' | '\u{2022}'))
        .count();
    let shown = text.chars().filter(|c| digit(*c).is_some()).count();
    hidden >= 4
        && shown <= 10
        && text
            .chars()
            .all(|c| matches!(c, '*' | '\u{2022}') || digit(c).is_some() || is_gap(c))
}

/// `true` when the last words of `name` are one of `ends`. A word ends at a separator, at a
/// capital letter after a small one, and before a number (`cvv2`, `token.0`).
fn ends_with(name: &str, ends: &[&str]) -> bool {
    let name = name.trim_end_matches(|c: char| !c.is_ascii_alphabetic());
    let mut before = '.';
    let mut starts = Vec::new();
    for (at, c) in name.char_indices() {
        let camel = c.is_ascii_uppercase() && !before.is_ascii_uppercase();
        if c.is_ascii_alphanumeric() && (camel || !before.is_ascii_alphanumeric()) {
            starts.push(at);
        }
        before = c;
    }
    starts
        .into_iter()
        .any(|at| ends.contains(&plain(name.get(at..).unwrap_or_default()).as_str()))
}

/// `name` without case and without separators.
fn plain(name: &str) -> String {
    name.chars()
        .filter(char::is_ascii_alphanumeric)
        .map(|c| c.to_ascii_lowercase())
        .collect()
}

/// `true` for a name whose value is a secret.
pub(super) fn is_secret_name(name: &str) -> bool {
    let last = plain(name.rsplit('.').next().unwrap_or(name));
    SECRET_NAMES.contains(&last.as_str())
        || (ends_with(name, &SECRET_ENDS) && !ends_with(name, &OPEN_ENDS))
}

/// Why `text` cannot stay as the value of `name`, or `None` when it can.
pub(super) fn problem(name: &str, text: &str) -> Option<&'static str> {
    if is_placeholder(text) {
        None
    } else if has_card_number(text) {
        Some(CARD)
    } else if is_secret_name(name) || (is_card_name(name) && !is_masked(text)) {
        Some(SECRET)
    } else if has_token(text, ends_with(name, &DIGEST_ENDS)) {
        Some(TOKEN)
    } else {
        None
    }
}

/// `true` for a name whose value is a card number.
pub(super) fn is_card_name(name: &str) -> bool {
    ends_with(name, &CARD_ENDS)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn note(text: &str) -> Option<&'static str> {
        problem("note", text)
    }

    /// Numbers with no chance in them: the same list in every run of the tests.
    fn random(seed: u64) -> impl Iterator<Item = u64> {
        std::iter::successors(Some(seed), |n| {
            Some(
                n.wrapping_mul(6_364_136_223_846_793_005)
                    .wrapping_add(1_442_695_040_888_963_407),
            )
        })
        .skip(1)
        .map(|n| n ^ (n >> 31))
    }

    // Test card numbers that card schemes publish. No account has them.
    #[test]
    fn a_card_number_fails() {
        for bad in [
            "4111111111111111",
            "4111 1111 1111 1111",
            "4111-1111-1111-1111",
            "378282246310005",
            "3782 822463 10005",
            "3056 930902 5904",
            "4222222222222",
            "4222 2222 2222 2",
            "2223003122003222",
            "2222400070000005",
            "6011111111111117",
            "3530111333300000",
            "6304000000000000000",
            "card 5555555555554444 ok",
            "PAN5555555555554444",
            "CC4111111111111111",
            "2026-12-24 4111 1111 1111 1111",
            "4111 1111 1111 1111 12-29",
            "/cards/4111111111111111/limits",
            "4111111111111111D29121010000012300000",
        ] {
            assert_eq!(note(bad), Some(CARD), "{bad}");
        }
    }

    #[test]
    fn a_card_number_fails_with_each_separator() {
        for gap in [
            "  ", ".", "_", "/", ",", ", ", " - ", "\u{A0}", "\u{202F}", "\u{2011}", "\u{2013}",
            "\u{B7}",
        ] {
            let bad = ["4111", "1111", "1111", "1111"].join(gap);
            assert_eq!(note(&bad), Some(CARD), "{bad}");
        }
        let wide: String = "4111111111111111"
            .chars()
            .filter_map(|c| char::from_u32(u32::from(c) - 0x30 + 0xFF10))
            .collect();
        assert_eq!(note(&wide), Some(CARD));
    }

    #[test]
    fn other_numbers_pass() {
        for ok in [
            "4111111111111112",
            "411111111111",
            "41111111111111110000",
            "4111    1111    1111    1111",
            "4111 1111",
            "0000000000000000",
            "4444444444444444",
            "120.00",
            "9007199254740992",
            "9007199254740993",
            "2026-12-24T10:00:00Z",
            "2026-12-24T10:00:00.000000Z",
            "PAY-20261224-000123",
            "**** **** **** 4242",
            "NL91ABNA0417164300",
            "DE89 3704 0044 0532 0130 00",
            "GB29NWBK60161331926819",
            "RF18 5390 0754 7034",
            "",
        ] {
            assert_eq!(note(ok), None, "{ok}");
        }
    }

    /// The first rule reported about one in ten of these, so a new seed could stop a lesson.
    #[test]
    fn no_time_and_no_reference_fails_by_chance() {
        for n in 0..10_000_u64 {
            for ok in [
                format!("{}", 1_797_000_000_000 + n * 7_919),
                format!("{}", 1_797_000_000_000_000 + n * 7_919),
                format!("{}", 1_797_000_000_000_000_000 + n * 7_919),
                format!("PAY-20261224-{n:06}"),
                format!("PAY-20261224-{n:08}"),
                format!("PAY-2026-12-24-{n:08}"),
                format!("PAY20261224{n:08}"),
                format!("PAY-261224{n:010}"),
                format!("42-20261224-{n:06}"),
                format!("20261224100000{n:04}"),
            ] {
                assert_eq!(note(&ok), None, "{ok}");
            }
        }
    }

    #[test]
    fn no_uuid_and_no_trace_context_fails_by_chance() {
        let mut numbers = random(1);
        for draw in 0..20_000 {
            let (a, b) = (numbers.next().unwrap(), numbers.next().unwrap());
            let (a, b) = (format!("{a:016x}"), format!("{b:016x}"));
            let uuid = format!(
                "{}-{}-{}-{}-{}",
                &a[..8],
                &a[8..12],
                &a[12..],
                &b[..4],
                &b[4..]
            );
            let upper = uuid.to_ascii_uppercase();
            for (form, ok) in [
                format!("TXN-{uuid}"),
                upper,
                uuid,
                format!("00-{a}{b}-{a}-01"),
            ]
            .iter()
            .enumerate()
            {
                // The draws are the same in each run, so the two numbers find the value.
                assert_eq!(note(ok), None, "draw {draw}, form {form}");
            }
        }
    }

    // Each token is made here from parts, so no file of the repository holds one.
    #[test]
    fn a_token_fails() {
        let tail = "a1B2c3D4e5F6g7H8";
        let hex = "0a1b2c3d4e5f6071";
        for bad in [
            format!("eyJ{tail}.eyJ{tail}.{tail}"),
            format!("Bearer eyJ{tail}"),
            format!("sk{}{tail}", "_live_"),
            format!("/keys/sk{}{tail}", "_test_"),
            format!("sk{}{tail}", "-"),
            format!("gh{}{tail}", "p_"),
            format!("whs{}{tail}", "ec_"),
            format!("glp{}{tail}", "at-"),
            format!("np{}{tail}", "m_"),
            format!("AK{}IOSFODNN7ABCDEFG", "IA"),
            format!("AS{}IOSFODNN7ABCDEFG", "IA"),
            format!("{tail}{tail}"),
            format!("id={tail}/{tail}+=="),
            format!("{tail}-{tail}_x"),
            format!("{hex}{hex}"),
            format!("{hex}{hex}").to_ascii_uppercase(),
            format!("sid={hex}{hex};"),
            format!("-----BEGIN PRIVATE {}-----", "KEY"),
        ] {
            assert_eq!(note(&bad), Some(TOKEN), "{bad}");
        }
    }

    #[test]
    fn a_scheme_with_a_value_fails() {
        for bad in [
            "Bearer opaque-value",
            "Bearer opaquevalue",
            "bearer abc123",
            "Authorization: Bearer abc123",
            "Basic dTpw=",
            "Basic dXNlcjpwYXNz",
        ] {
            assert_eq!(note(bad), Some(TOKEN), "{bad}");
        }
        for ok in [
            "Bearer",
            "Bearer (token)",
            "Basic (credentials)",
            "Bearer realm=\"payments\"",
            "bearer instrument",
            "Basic payment account",
            "the bearer token is missing",
        ] {
            assert_eq!(note(ok), None, "{ok}");
        }
    }

    #[test]
    fn made_up_identifiers_pass() {
        for ok in [
            "k-7f3a",
            "c-481",
            "acc-merchant-7",
            "/payments/p-1",
            "/v1/accounts/ACC481/payments/P1",
            "https://api.example/v1/accounts/ACC481/payments/P1",
            "payments/createPaymentIntentV2Handler",
            "PaymentInitiationRequest-2026-12-24-000123",
            "sk-payments-settlement",
            "npm_config_registry_url",
            "ASIA-PACIFIC-REGION-1",
            "application/json",
            "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01",
            "550e8400-e29b-41d4-a716-446655440000",
            "01ARZ3NDEKTSV4RRFFQ69G5FAV",
            "eyJ",
        ] {
            assert_eq!(note(ok), None, "{ok}");
        }
    }

    #[test]
    fn a_digest_can_look_random_and_a_token_cannot() {
        let hex = "0a1b2c3d4e5f60710a1b2c3d4e5f6071";
        for name in ["Content-Digest", "request-hash", "ETag", "trace_id"] {
            assert_eq!(problem(name, hex), None, "{name}");
        }
        assert_eq!(note(&format!("sha-256={hex}")), None);
        let known = format!("gh{}a1B2c3D4e5F6g7H8", "p_");
        assert_eq!(problem("request-hash", &known), Some(TOKEN));
    }

    #[test]
    fn a_secret_name_needs_a_placeholder() {
        for name in [
            "Authorization",
            "authorization",
            "X-Api-Key",
            "Set-Cookie",
            "X-Auth-Token",
            "jwt",
            "session_id",
            "session_token",
            "sessionToken",
            "passwd",
            "password",
            "user_password",
            "webhook_secret",
            "api.key",
            "token.0",
            "cvv2",
            "card.cvc",
            "card.pan",
            "card_number",
            "access_token",
            "client-secret",
            "clientsecret",
        ] {
            assert_eq!(problem(name, "123"), Some(SECRET), "{name}");
            assert_eq!(problem(name, "(value)"), None, "{name}");
        }
        for name in [
            "pin.required",
            "token_type",
            "next_page_token",
            "fencing-token",
            "Idempotency-Key",
            "key",
            "card-authorization",
            "company",
            "spin",
            "tokens",
        ] {
            assert_eq!(problem(name, "123"), None, "{name}");
        }
    }

    #[test]
    fn a_card_field_can_have_a_masked_number() {
        for ok in ["**** **** **** 4242", "411111******1111"] {
            assert_eq!(problem("card.pan", ok), None, "{ok}");
        }
        for bad in ["4242", "****", "**** 42424242424"] {
            let why = (bad != "****").then_some(SECRET);
            assert_eq!(problem("card.pan", bad), why, "{bad}");
        }
        assert_eq!(problem("password", "****1234"), Some(SECRET));
    }

    #[test]
    fn a_placeholder_is_only_words_in_round_brackets() {
        for ok in ["Bearer (token)", "session=(id)", "(card number)"] {
            assert_eq!(problem("Authorization", ok), None, "{ok}");
        }
        for bad in [
            "()",
            "Bearer abc (token)",
            "Bearer (token) abc",
            "Bearer (Ab1)",
            "Bearer",
            "hidden(token)",
            "averylongsecretvalue (token)",
        ] {
            assert_eq!(problem("Authorization", bad), Some(SECRET), "{bad}");
        }
    }
}
