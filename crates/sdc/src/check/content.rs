//! Content safety of the messages that a lesson shows (trace contract 1.3, ADR-016): SDC113.
//!
//! Each value in message content is made up, and a secret shows as a placeholder in round
//! brackets, such as `Bearer (token)`. This check reads the `content` of each `send` in a run and
//! reports a text value that looks like a real card number or a real token. The engine applies
//! the other rules of the content when the model records it.

use std::collections::BTreeSet;

use sim_core::Trace;
use sim_core::content::Part;
use sim_core::trace::{Payload, Value};

use crate::diag::{Code, Diag};

/// Names whose value is a secret: only a placeholder or null can stand there. They compare
/// without case and without `-` and `_`. A name with levels counts by its last level.
const SECRET_NAMES: [&str; 20] = [
    "authorization",
    "proxyauthorization",
    "cookie",
    "setcookie",
    "apikey",
    "xapikey",
    "accesstoken",
    "refreshtoken",
    "idtoken",
    "token",
    "secret",
    "clientsecret",
    "password",
    "passcode",
    "pin",
    "otp",
    "cvc",
    "cvv",
    "securitycode",
    "privatekey",
];

/// How known kinds of token start.
const TOKEN_STARTS: [&str; 13] = [
    "eyJ",
    "sk_live_",
    "sk_test_",
    "rk_live_",
    "pk_live_",
    "sk-",
    "ghp_",
    "gho_",
    "ghs_",
    "github_pat_",
    "xox",
    "AKIA",
    "AIza",
];

/// Fewest characters of a token that starts as one of [`TOKEN_STARTS`].
const TOKEN_MIN: usize = 16;
/// Fewest characters of a run of mixed letters and digits that looks random.
const RANDOM_MIN: usize = 24;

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

/// `true` when `text` has 13 to 19 digits that pass the Luhn check, together or in groups with
/// one space or hyphen between them. A group is never cut, so a longer number is not a card.
fn has_card_number(text: &str) -> bool {
    // The groups of digits, and whether each one continues the group before it.
    let mut groups: Vec<(Vec<u32>, bool)> = Vec::new();
    let mut gap = usize::MAX;
    let mut in_group = false;
    for c in text.chars() {
        if let Some(d) = c.to_digit(10) {
            if !in_group {
                groups.push((Vec::new(), gap == 1));
            }
            if let Some((digits, _)) = groups.last_mut() {
                digits.push(d);
            }
            in_group = true;
            gap = 0;
        } else {
            in_group = false;
            gap = if matches!(c, ' ' | '-') {
                gap.saturating_add(1)
            } else {
                usize::MAX
            };
        }
    }
    (0..groups.len()).any(|start| {
        let mut digits = Vec::new();
        for (n, (group, joined)) in groups.iter().skip(start).enumerate() {
            if n > 0 && !joined {
                break;
            }
            digits.extend(group);
            // Nineteen equal digits or zeros pass the check, and no card has them.
            let varied = digits.iter().any(|d| Some(d) != digits.first());
            if (13..=19).contains(&digits.len()) && varied && luhn(&digits) {
                return true;
            }
        }
        false
    })
}

/// `true` when `text` has a word that looks like a token: a known start, a private key, or a
/// long run that mixes small letters, capital letters and digits.
fn has_token(text: &str) -> bool {
    text.contains("PRIVATE KEY")
        || text
            .split(|c: char| !(c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '+' | '/')))
            .any(|word| {
                let known = word.len() >= TOKEN_MIN
                    && TOKEN_STARTS.iter().any(|start| word.starts_with(start));
                let random = word.len() >= RANDOM_MIN
                    && word.bytes().any(|b| b.is_ascii_lowercase())
                    && word.bytes().any(|b| b.is_ascii_uppercase())
                    && word.bytes().any(|b| b.is_ascii_digit());
                known || random
            })
}

/// `true` for a placeholder: text in round brackets, after at most a scheme (`Bearer (token)`)
/// or a name (`session=(id)`).
fn is_placeholder(text: &str) -> bool {
    text.split_once('(').is_some_and(|(before, rest)| {
        let word = before.trim_end_matches([' ', '=']);
        word.len() <= 16
            && word.bytes().all(|b| b.is_ascii_alphabetic() || b == b'-')
            && rest.strip_suffix(')').is_some_and(|inside| {
                !inside.is_empty()
                    && inside
                        .bytes()
                        .all(|b| b.is_ascii_lowercase() || matches!(b, b' ' | b'-'))
            })
    })
}

fn is_secret_name(part: Part, name: &str) -> bool {
    let last = match part {
        Part::Body => name.rsplit('.').next().unwrap_or(name),
        Part::Line | Part::Headers => name,
    };
    let plain: String = last
        .chars()
        .filter(|c| !matches!(c, '-' | '_'))
        .map(|c| c.to_ascii_lowercase())
        .collect();
    SECRET_NAMES.contains(&plain.as_str())
}

/// Why the value of a field cannot stay, or `None` when it can.
fn problem(part: Part, name: &str, value: &Value) -> Option<&'static str> {
    if is_secret_name(part, name) {
        return match value {
            Value::Null => None,
            Value::Text(t) if is_placeholder(t.as_str()) => None,
            _ => Some("holds a secret, and its value is not a placeholder"),
        };
    }
    let Value::Text(t) = value else { return None };
    if has_card_number(t.as_str()) {
        Some("looks like a card number")
    } else if has_token(t.as_str()) {
        Some("looks like a token")
    } else {
        None
    }
}

/// Reports each field of message content in `trace` whose value looks real, one time for each
/// field and reason. The message does not repeat the value.
pub(super) fn check(
    toml_rel: &str,
    at: (usize, usize),
    scenario: &str,
    trace: &Trace,
    out: &mut Vec<Diag>,
) {
    let mut seen = BTreeSet::new();
    for event in trace.events() {
        let Payload::Send(p) = &event.payload else {
            continue;
        };
        let Some(content) = &p.content else { continue };
        for part in Part::ALL {
            for (name, value) in content.fields(part) {
                if let Some(why) = problem(part, name, value)
                    && seen.insert((part.as_str(), *name, why))
                {
                    out.push(Diag::at(
                        toml_rel,
                        at,
                        Code::ContentSecret,
                        format!(
                            "scenario `{scenario}`: field `{name}` in the {} of message `{}` {why}",
                            part.as_str(),
                            p.msg
                        ),
                    ));
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use sim_core::content::{Content, Format};
    use sim_core::trace::{
        Actor, Annotations, CurrencyCode, Edge, Header, Recorder, SendPayload, WireMoney,
    };
    use sim_core::{MsgId, Slug, Text, Time};

    fn text(s: &str) -> Value {
        Value::Text(Text::new(s).unwrap())
    }

    /// The problem of a text value in an ordinary body field.
    fn body(s: &str) -> Option<&'static str> {
        problem(Part::Body, "note", &text(s))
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
            "4222222222222",
            "6304000000000000000",
            "card 5555555555554444 ok",
            "PAN5555555555554444",
            "2026-12-24 4111 1111 1111 1111",
            "4111 1111 1111 1111 12-29",
        ] {
            assert_eq!(body(bad), Some("looks like a card number"), "{bad}");
        }
    }

    #[test]
    fn other_numbers_pass() {
        for ok in [
            "4111111111111112",
            "411111111111",
            "41111111111111110000",
            "4111  1111  1111  1111",
            "0000000000000000",
            "120.00",
            "2026-12-24T10:00:00Z",
            "NL91ABNA0417164300",
            "",
        ] {
            assert_eq!(body(ok), None, "{ok}");
        }
    }

    // Each token is made here from parts, so no file of the repository holds one.
    #[test]
    fn a_token_fails() {
        let tail = "a1B2c3D4e5F6g7H8";
        for bad in [
            format!("eyJ{tail}.eyJ{tail}.{tail}"),
            format!("Bearer eyJ{tail}"),
            format!("sk{}{tail}", "_live_"),
            format!("gh{}{tail}", "p_"),
            format!("AK{}IOSFODNN7ABCDEFG", "IA"),
            format!("{tail}{tail}"),
            format!("id={tail}/{tail}+=="),
            format!("-----BEGIN PRIVATE {}-----", "KEY"),
        ] {
            assert_eq!(body(&bad), Some("looks like a token"), "{bad}");
        }
    }

    #[test]
    fn made_up_identifiers_pass() {
        for ok in [
            "k-7f3a",
            "c-481",
            "acc-merchant-7",
            "/payments/p-1",
            "application/json",
            "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01",
            "550e8400-e29b-41d4-a716-446655440000",
            "01ARZ3NDEKTSV4RRFFQ69G5FAV",
            "eyJ",
        ] {
            assert_eq!(body(ok), None, "{ok}");
        }
    }

    #[test]
    fn a_secret_field_has_a_placeholder() {
        let why = Some("holds a secret, and its value is not a placeholder");
        for name in ["Authorization", "authorization", "X-Api-Key", "Set-Cookie"] {
            assert_eq!(problem(Part::Headers, name, &text("abc")), why, "{name}");
            assert_eq!(problem(Part::Headers, name, &text("Bearer (token)")), None);
        }
        for name in ["password", "card.cvc", "access_token", "client-secret"] {
            assert_eq!(problem(Part::Body, name, &text("123")), why, "{name}");
            assert_eq!(problem(Part::Body, name, &Value::Bool(true)), why, "{name}");
            assert_eq!(problem(Part::Body, name, &Value::Null), None, "{name}");
            assert_eq!(problem(Part::Body, name, &text("(secret)")), None);
        }
        for bad in [
            "()",
            "Bearer abc (token)",
            "Bearer (token) abc",
            "Bearer (Ab1)",
            "Bearer",
        ] {
            assert_eq!(problem(Part::Headers, "Authorization", &text(bad)), why);
        }
        assert_eq!(
            problem(Part::Headers, "Cookie", &text("session=(id)")),
            None
        );
        // A longer name is a different field.
        assert_eq!(problem(Part::Body, "pin.required", &text("yes")), None);
        assert_eq!(problem(Part::Body, "token_type", &text("bearer")), None);
    }

    /// One message with `body`, as a run.
    fn trace(content: &Content) -> Trace {
        let slug = |s: &str| Slug::new(s).unwrap();
        let header = Header {
            model: slug("toy"),
            scenario: slug("content"),
            seed: 1,
        };
        let mut r = Recorder::new(header, 10).unwrap();
        for id in ["app", "api"] {
            r.declare_actor(Actor {
                id: slug(id).into(),
                kind: slug("service"),
            })
            .unwrap();
        }
        r.declare_edge(Edge {
            id: slug("app-to-api").into(),
            from: slug("app").into(),
            to: slug("api").into(),
        })
        .unwrap();
        for id in ["m1", "m2"] {
            let mut p = SendPayload::new(MsgId::new(id).unwrap(), slug("pay"));
            p.content = Some(Box::new(content.clone()));
            r.record(
                Time::ZERO,
                Some(slug("app").into()),
                Some(slug("app-to-api").into()),
                Annotations::NONE,
                Payload::Send(p),
            )
            .unwrap();
        }
        r.finish().unwrap()
    }

    fn run(content: &Content) -> Vec<Diag> {
        let mut out = Vec::new();
        check("lesson.toml", (3, 1), "happy", &trace(content), &mut out);
        out
    }

    #[test]
    fn a_run_reports_a_field_one_time_and_not_its_value() {
        let eur = CurrencyCode::new("EUR").unwrap();
        let safe = Content::new(Format::HttpRequest)
            .with(Part::Headers, "Authorization", text("Bearer (token)"))
            .and_then(|c| {
                // A money value is an integer of the engine, not text.
                let amount = WireMoney::new(4_111_111_111_111_111, eur);
                c.with(Part::Body, "amount", Value::Money(amount))
            })
            .unwrap();
        assert_eq!(run(&safe).len(), 0);
        let bad = safe
            .with(Part::Body, "card.number", text("4111 1111 1111 1111"))
            .unwrap();
        let found = run(&bad);
        assert_eq!(found.len(), 1);
        let d = found.first().unwrap();
        assert_eq!(d.code.as_str(), "SDC113");
        assert_eq!(
            d.message,
            "scenario `happy`: field `card.number` in the body of message `m1` looks like a card number"
        );
    }
}
