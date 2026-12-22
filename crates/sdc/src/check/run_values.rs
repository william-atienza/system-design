//! Run values (P0-82, #173): `[[run_values]]` in `lesson.toml` names a value the cards quote and
//! the run decides, such as the random key of an idempotency lesson.
//!
//! Two checks, both on content that exists before any run:
//!
//! - **SDC100**: the literal is what the default golden carries. The golden is
//!   `golden/<scenario>.snap.json`, the trace `sdc build` writes for the scenario at its authored
//!   seed, which `crates/sdc/tests/golden.rs` holds byte for byte. The value is the text field
//!   `field` of the payload of the first event with `marker`. A run value with `money` (#267) is
//!   proved the same way against a money field: the same minor units and the same currency.
//! - **SDC101**: no card cites a declared value in another spelling. A card word is a run of
//!   letters, digits, hyphens and underscores. When two words differ only in case, hyphens and
//!   underscores (`K-1578`, `k1578`), the one that is not the literal is an error: the player
//!   swaps the literal on a re-run and would leave the other spelling at the default seed's value.
//!   Money has no such word: no card cites it, an app view shows it.
//!
//! Markdown emphasis around the exact literal (`_k-1578_`, `__k-1578__`) is not another spelling:
//! the player sees the compiled text, where the emphasis is a node of its own.
//!
//! The same word rule lives in the player (`packages/player/src/run-values.ts`).

use std::path::Path;

use lesson_schema::{Lesson, RunContent, RunValue, is_word_char, normalized_run_value};
use serde_json::Value as Json;
use toml::Spanned;
use toml::de::DeTable;

use super::lesson::locate;
use crate::diag::{Code, Diag, line_col};

/// The words of `text` with the byte offset of each: maximal runs of word characters.
fn words(text: &str) -> impl Iterator<Item = (usize, &str)> {
    let mut rest = text.char_indices().peekable();
    std::iter::from_fn(move || {
        while rest.next_if(|(_, c)| !is_word_char(*c)).is_some() {}
        let (start, _) = *rest.peek()?;
        let mut end = start;
        while let Some((i, c)) = rest.next_if(|(_, c)| is_word_char(*c)) {
            end = i.saturating_add(c.len_utf8());
        }
        text.get(start..end).map(|w| (start, w))
    })
}

/// `word` without a pair of underscores that wrap it (`_w_`, `__w__`): Markdown emphasis.
fn unemphasised(word: &str) -> &str {
    for marks in ["__", "_"] {
        if let Some(inner) = word
            .strip_prefix(marks)
            .and_then(|rest| rest.strip_suffix(marks))
            && !inner.is_empty()
        {
            return inner;
        }
    }
    word
}

/// The fields of a money value of a golden, when `value` is one.
fn money_fields(value: &Json) -> Option<(&str, &str)> {
    let field = |k| value.get(k).and_then(Json::as_str);
    Some((field("minor")?, field("currency")?))
}

/// A money amount as an author writes it.
fn money_text(minor: impl std::fmt::Display, currency: &str) -> String {
    format!("{{ minor = \"{minor}\", currency = \"{currency}\" }}")
}

/// The value of `v` as `lesson.toml` writes it.
fn declared(v: &RunValue) -> String {
    match &v.content {
        RunContent::Literal(l) => l.to_string(),
        RunContent::Money(m) => money_text(m.minor, m.currency.as_str()),
    }
}

/// What the golden carries for `v`: `payload.<field>` of the first event with the marker, as
/// `lesson.toml` writes a value of its kind (text or money), or why it cannot say.
fn carried(golden: &str, v: &RunValue) -> Result<String, String> {
    let doc: Json =
        serde_json::from_str(golden).map_err(|_| "the golden is not JSON".to_owned())?;
    let events = doc
        .get("events")
        .and_then(Json::as_array)
        .ok_or_else(|| "the golden has no events".to_owned())?;
    let event = events
        .iter()
        .find(|e| e.get("marker").and_then(Json::as_str) == Some(v.marker.as_str()))
        .ok_or_else(|| {
            format!(
                "no event of the golden has the marker `{}`: the run value cannot be read",
                v.marker
            )
        })?;
    let value = event.get("payload").and_then(|p| p.get(v.field.as_str()));
    let (kind, found) = match v.content {
        RunContent::Literal(_) => ("text", value.and_then(Json::as_str).map(str::to_owned)),
        RunContent::Money(_) => (
            "money",
            value
                .and_then(money_fields)
                .map(|(minor, currency)| money_text(minor, currency)),
        ),
    };
    found.ok_or_else(|| {
        format!(
            "the event marked `{}` has no {kind} field `{}` in its payload",
            v.marker, v.field
        )
    })
}

/// Checks every run value of `lesson` against its golden (`dir` is the lesson folder) and every
/// steps file of `prose` for other spellings of a literal.
pub(super) fn check(
    root: &Path,
    dir: &str,
    lesson: &Lesson,
    toml: (&str, &str, &Spanned<DeTable<'_>>),
    prose: &[(&str, String)],
    out: &mut Vec<Diag>,
) {
    let (toml_rel, src, table) = toml;
    for (n, v) in lesson.run_values.iter().enumerate() {
        let key = match v.content {
            RunContent::Literal(_) => "literal",
            RunContent::Money(_) => "money",
        };
        let at = locate(table, &format!("run_values[{n}].{key}"))
            .map_or((1, 1), |s| line_col(src, s.start));
        // A scenario the lesson does not declare is a rule violation already.
        if lesson.scenarios.iter().any(|s| s.id == v.scenario) {
            let rel = format!("{dir}/golden/{}.snap.json", v.scenario);
            let before = out.len();
            if let Some(golden) = super::read(root, &rel, out) {
                match carried(&golden, v) {
                    Ok(value) if value == declared(v) => {}
                    Ok(value) => out.push(Diag::at(
                        toml_rel,
                        at,
                        Code::RunValueLiteral,
                        format!(
                            "run value `{}` has the {key} `{}`, but the default golden of `{}` carries `{value}`",
                            v.name,
                            declared(v),
                            v.scenario
                        ),
                    )),
                    Err(why) => out.push(Diag::at(
                        toml_rel,
                        at,
                        Code::RunValueLiteral,
                        format!("run value `{}`: {why}", v.name),
                    )),
                }
            } else if out.len() > before {
                out.push(Diag::at(
                    toml_rel,
                    at,
                    Code::RunValueLiteral,
                    format!(
                        "run value `{}` needs the golden `{rel}`, which could not be read",
                        v.name
                    ),
                ));
            }
        }
        let Some(literal) = v.literal() else {
            continue;
        };
        let want = normalized_run_value(literal.as_str());
        for (file, text) in prose {
            for (offset, raw) in words(text) {
                let word = unemphasised(raw);
                if word != literal.as_str() && normalized_run_value(word) == want {
                    out.push(Diag::at(
                        file,
                        line_col(
                            text,
                            offset.saturating_add(raw.len().saturating_sub(word.len()) / 2),
                        ),
                        Code::RunValueSpelling,
                        format!(
                            "`{word}` is another spelling of run value `{}`: write `{literal}`",
                            v.name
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

    fn all(text: &str) -> Vec<&str> {
        words(text).map(|(_, w)| w).collect()
    }

    #[test]
    fn words_split_on_everything_but_word_characters() {
        assert_eq!(
            all("such as k-1578. Next, `K_1578`!"),
            ["such", "as", "k-1578", "Next", "K_1578"]
        );
        assert_eq!(all(""), Vec::<&str>::new());
        assert_eq!(all("é-12 é"), ["-12"]);
    }

    #[test]
    fn emphasis_around_a_word_is_not_part_of_it() {
        assert_eq!(unemphasised("_k-1578_"), "k-1578");
        assert_eq!(unemphasised("__k-1578__"), "k-1578");
        assert_eq!(unemphasised("k_1578"), "k_1578");
        assert_eq!(unemphasised("_k_1578"), "_k_1578");
        assert_eq!(unemphasised("__"), "__");
        assert_eq!(unemphasised("_K-1578_"), "K-1578");
    }

    #[test]
    fn offsets_point_at_the_word() {
        let text = "a  k-1";
        assert_eq!(words(text).map(|(i, _)| i).collect::<Vec<_>>(), [0, 3]);
    }
}
