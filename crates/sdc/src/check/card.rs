//! Schema 1.1 card text in `steps.<lang>.md` (P0-82, ruling on #103): the step card titles and
//! the outcome texts of the learning checklist.
//!
//! A step section's heading is `## <step-id>: <card title>`; without a colon the step has no
//! title and the card shows "Step n". The outcome texts are one section, `## Outcomes`, holding
//! one bulleted list of `<outcome-id>: <text>` items. Both are read from the one parse of the
//! file ([`tree::parse`], the same parser and options as every Markdown check), and both must
//! be plain text: emphasis, code, links or raw HTML in them is an error, and the compiled
//! output carries them as plain strings that consumers set with `textContent`.

use std::collections::{BTreeMap, BTreeSet};

use lesson_schema::Lesson;
use lesson_schema::limits::{MAX_OUTCOME_LEN, MAX_STEP_TITLE_LEN};

use crate::diag::{Code, Diag};
use crate::tree::{self, Block, Doc, OUTCOMES_HEADING};

/// The card text of one steps file.
#[derive(Debug, Default)]
pub struct CardText {
    /// Step id to card title.
    pub titles: BTreeMap<String, String>,
    /// Outcome id to its text.
    pub outcomes: BTreeMap<String, String>,
    /// The line of the `## Outcomes` heading, when the file has one.
    pub outcomes_line: Option<usize>,
    /// Outcome ids that have an item whose text was refused (too long, not plain). Their own
    /// diagnostic says what is wrong, so the outcome is not also reported as having no text.
    pub refused: BTreeSet<String>,
}

fn is_slug(s: &str) -> bool {
    let mut parts = s.split('-');
    let first_ok = s.chars().next().is_some_and(|c| c.is_ascii_lowercase());
    first_ok
        && s.len() <= lesson_schema::limits::MAX_SLUG_LEN
        && parts.all(|p| {
            !p.is_empty()
                && p.chars()
                    .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit())
        })
}

/// Reads the titles and outcome texts of `doc`, the parsed `file`, reporting each problem.
pub fn read(file: &str, doc: &Doc, lesson: &Lesson, out: &mut Vec<Diag>) -> CardText {
    let mut card = CardText::default();
    let v11 = lesson.schema_version.has_step_text();
    let later = "needs schema_version = \"1.1\" in lesson.toml";
    for section in &doc.sections {
        let (id, title) = tree::split_heading(&section.id);
        let at = (section.line, 1);
        if id == OUTCOMES_HEADING {
            if !v11 {
                out.push(Diag::at(
                    file,
                    at,
                    Code::SchemaVersion,
                    format!("a `## {OUTCOMES_HEADING}` section {later}"),
                ));
            } else if card.outcomes_line.is_some() {
                out.push(Diag::at(
                    file,
                    at,
                    Code::OutcomeText,
                    format!("a second `## {OUTCOMES_HEADING}` section: keep one"),
                ));
            } else {
                card.outcomes_line = Some(section.line);
                outcome_items(file, section.line, &section.blocks, &mut card, out);
            }
            continue;
        }
        let Some(title) = title else { continue };
        if !v11 {
            out.push(Diag::at(
                file,
                at,
                Code::SchemaVersion,
                format!("the card title of step `{id}` {later}"),
            ));
            continue;
        }
        let n = title.chars().count();
        let problem = if !tree::is_plain(&section.heading) {
            Some("is plain text only: no emphasis, code, link or HTML".to_owned())
        } else if n == 0 {
            Some("is empty: write a title after the colon, or drop the colon".to_owned())
        } else if n > MAX_STEP_TITLE_LEN {
            Some(format!(
                "has {n} characters; the limit is {MAX_STEP_TITLE_LEN}"
            ))
        } else {
            None
        };
        match problem {
            Some(p) => out.push(Diag::at(
                file,
                at,
                Code::StepTitle,
                format!("the card title of step `{id}` {p}"),
            )),
            None => {
                card.titles.insert(id.to_owned(), title.to_owned());
            }
        }
    }
    card
}

/// The `id: text` items of the outcomes section.
fn outcome_items(
    file: &str,
    line: usize,
    blocks: &[Block],
    card: &mut CardText,
    out: &mut Vec<Diag>,
) {
    let at = (line, 1);
    let bad = |out: &mut Vec<Diag>, what: String| {
        out.push(Diag::at(file, at, Code::OutcomeText, what));
    };
    let [
        Block::List {
            ordered: false,
            items,
            ..
        },
    ] = blocks
    else {
        bad(
            out,
            format!(
                "the `## {OUTCOMES_HEADING}` section holds one bulleted list of `<outcome-id>: <text>` items and nothing else"
            ),
        );
        return;
    };
    for item in items {
        let [Block::Paragraph(inlines)] = item.as_slice() else {
            bad(out, "an outcome item is one line of plain text".to_owned());
            continue;
        };
        let text = tree::plain_text(inlines);
        let Some((id, text)) = text.split_once(':').map(|(i, t)| (i.trim(), t.trim())) else {
            bad(out, format!("outcome item `{text}` has no `<outcome-id>:`"));
            continue;
        };
        let n = text.chars().count();
        if !is_slug(id) {
            bad(out, format!("`{id}` is not an outcome id"));
            continue;
        }
        // From here the item names an outcome: if its text is refused, that is the one report.
        if n > MAX_OUTCOME_LEN || n == 0 || !tree::is_plain(inlines) {
            card.refused.insert(id.to_owned());
        }
        if !tree::is_plain(inlines) {
            bad(
                out,
                format!(
                    "the text of outcome `{id}` is plain text only: no emphasis, code, link or HTML"
                ),
            );
        } else if n == 0 {
            bad(out, format!("outcome `{id}` has no text"));
        } else if n > MAX_OUTCOME_LEN {
            bad(
                out,
                format!(
                    "the text of outcome `{id}` has {n} characters; the limit is {MAX_OUTCOME_LEN}"
                ),
            );
        } else if card
            .outcomes
            .insert(id.to_owned(), text.to_owned())
            .is_some()
        {
            bad(out, format!("outcome `{id}` is listed twice"));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slugs() {
        for ok in ["a", "name-the-risk", "a1-b2"] {
            assert!(is_slug(ok), "{ok}");
        }
        for bad in ["", "A", "1a", "a--b", "a-", "a b", "a_b"] {
            assert!(!is_slug(bad), "{bad}");
        }
    }

    #[test]
    fn headings_split_at_the_first_colon() {
        assert_eq!(tree::split_heading("stakes"), ("stakes", None));
        assert_eq!(
            tree::split_heading(" stakes :  A retry: twice "),
            ("stakes", Some("A retry: twice"))
        );
    }
}
