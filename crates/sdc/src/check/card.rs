//! Card text in `steps.<lang>.md`: the step card titles and the outcome texts of the learning
//! checklist (schema 1.1; P0-82, ruling on #103), and the predict and lens texts (schema 1.2;
//! P0-83).
//!
//! A step section's heading is `## <step-id>: <card title>`; without a colon the step has no
//! title and the card shows "Step n". The outcome texts are one section, `## Outcomes`, holding
//! one bulleted list of `<outcome-id>: <text>` items. Both are read from the one parse of the
//! file ([`tree::parse`], the same parser and options as every Markdown check), and both must
//! be plain text: emphasis, code, links or raw HTML in them is an error, and the compiled
//! output carries them as plain strings that consumers set with `textContent`.
//!
//! Schema 1.2 adds two more sections of the same form. `## Predict` holds one bulleted list
//! with one `<step-id>: <question>` item per predict step, each with a nested bulleted list of
//! `<option-id>: <option text>` items and one `Reason: <text>` item. `## Lens` holds one
//! bulleted list of `<note-id>: <note text>` items, one per lens note id. Neither heading takes
//! text after a colon. A diagnostic about one item points at the item's line.
//!
//! Schema 1.4 adds `## Fields` (P1-279), of the same form: one bulleted list of
//! `<field name>: <note>` items, one per field of message content that needs a note.
//!
//! Character references decode, as everywhere in the Markdown: `&lt;b&gt;` becomes the text
//! `<b>`. These strings are text, never markup, so every consumer must set them with
//! `textContent` (or an equivalent text node), never `innerHTML`.

use std::collections::{BTreeMap, BTreeSet};

use lesson_schema::Lesson;
use lesson_schema::limits::{
    MAX_DESIGN_NAME_LEN, MAX_FIELD_NOTE_LEN, MAX_FIELD_NOTE_WORDS, MAX_FIELD_NOTES,
    MAX_LENS_NOTE_LEN, MAX_LENS_NOTE_WORDS, MAX_OUTCOME_LEN, MAX_PREDICT_OPTION_LEN,
    MAX_PREDICT_QUESTION_LEN, MAX_PREDICT_REASON_LEN, MAX_PREDICT_REASON_WORDS, MAX_STEP_TITLE_LEN,
};

use sim_core::content::FIELD_NAME_MAX;

use super::prose::word_count;

use crate::diag::{Code, Diag};
use crate::tree::{
    self, Block, DESIGNS_HEADING, Doc, FIELDS_HEADING, Inline, LENS_HEADING, OUTCOMES_HEADING,
    PREDICT_HEADING, Section,
};

/// The texts of one predict question (schema 1.2).
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct PredictText {
    /// The question.
    pub question: String,
    /// Option id to option text.
    pub options: BTreeMap<String, String>,
    /// Why the answer is right, shown once it is revealed: the part a `Question`'s
    /// justification plays.
    pub reason: String,
}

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
    /// Schema 1.2: step id to the texts of its predict question.
    pub predicts: BTreeMap<String, PredictText>,
    /// The line of the `## Predict` heading, when the file has one.
    pub predict_line: Option<usize>,
    /// Step ids, and `<step-id>.<option-id>` for options, whose text was refused, as `refused`.
    pub predict_refused: BTreeSet<String>,
    /// Schema 1.2: lens note id to its text.
    pub lens: BTreeMap<String, String>,
    /// The line of the `## Lens` heading, when the file has one.
    pub lens_line: Option<usize>,
    /// Lens note ids whose text was refused, as `refused`.
    pub lens_refused: BTreeSet<String>,
    /// Scenario id to the name of its design (P1-105). A lesson of any schema version.
    pub designs: BTreeMap<String, String>,
    /// The line of the `## Designs` heading, when the file has one.
    pub designs_line: Option<usize>,
    /// Schema 1.4: the name of a message field to its note and the line of the item.
    pub fields: BTreeMap<String, (String, usize)>,
    /// The line of the `## Fields` heading, when the file has one.
    pub fields_line: Option<usize>,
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
        if id == PREDICT_HEADING || id == LENS_HEADING {
            companion_section(file, section, (id, title), lesson, &mut card, out);
            continue;
        }
        if id == DESIGNS_HEADING {
            design_section(file, section, title, lesson, &mut card, out);
            continue;
        }
        if id == FIELDS_HEADING {
            field_section(file, section, title, lesson, &mut card, out);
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

/// A `## Predict` or `## Lens` section (schema 1.2): `id` is the heading before any colon, and
/// `title` what follows the colon, which the section must not have.
fn companion_section(
    file: &str,
    section: &Section,
    (id, title): (&str, Option<&str>),
    lesson: &Lesson,
    card: &mut CardText,
    out: &mut Vec<Diag>,
) {
    let at = (section.line, 1);
    let predict = id == PREDICT_HEADING;
    let code = if predict {
        Code::PredictText
    } else {
        Code::LensText
    };
    let seen = if predict {
        card.predict_line
    } else {
        card.lens_line
    };
    if !lesson.schema_version.has_companions() {
        out.push(Diag::at(
            file,
            at,
            Code::SchemaVersion,
            format!("a `## {id}` section needs schema_version = \"1.2\" in lesson.toml"),
        ));
        return;
    }
    if seen.is_some() {
        out.push(Diag::at(
            file,
            at,
            code,
            format!("a second `## {id}` section: keep one"),
        ));
        return;
    }
    if title.is_some() {
        out.push(Diag::at(
            file,
            at,
            code,
            format!(
                "write the heading as `## {id}`, with nothing after it: the section has no title"
            ),
        ));
    }
    if predict {
        card.predict_line = Some(section.line);
        predict_items(file, section, card, out);
    } else {
        card.lens_line = Some(section.line);
        lens_items(file, section, card, out);
    }
}

/// One `<id>: <text>` list item that is one paragraph: the id and text, or why it is not one.
/// `what` names the item in messages, such as "a lens item".
fn id_item<'a>(
    inlines: &'a [Inline],
    what: &str,
) -> Result<(String, String, &'a [Inline]), String> {
    let text = tree::plain_text(inlines);
    let Some((id, text)) = text.split_once(':').map(|(i, t)| (i.trim(), t.trim())) else {
        return Err(format!("{what} `{text}` has no `<id>:`"));
    };
    if !is_slug(id) {
        return Err(format!("`{id}` in {what} is not an id"));
    }
    Ok((id.to_owned(), text.to_owned(), inlines))
}

/// The length limit of a text: characters, or words with a character backstop that bounds the
/// compiled text.
#[derive(Clone, Copy)]
enum Limit {
    Chars(usize),
    Words(usize, usize),
}

/// Why a text is refused: not plain, empty or over its limit. `what` names it.
fn text_problem(inlines: &[Inline], text: &str, limit: Limit, what: &str) -> Option<String> {
    let n = text.chars().count();
    if !tree::is_plain(inlines) {
        return Some(format!(
            "{what} is plain text only: no emphasis, code, link or HTML"
        ));
    }
    if n == 0 {
        return Some(format!("{what} is empty"));
    }
    let max_chars = match limit {
        Limit::Words(max, _) if word_count(text) > max => {
            return Some(format!(
                "{what} has {} words; the limit is {max}",
                word_count(text)
            ));
        }
        Limit::Chars(max) | Limit::Words(_, max) => max,
    };
    (n > max_chars).then(|| format!("{what} has {n} characters; the limit is {max_chars}"))
}

/// How many list items `blocks` hold, at any depth: the entries they take in
/// [`tree::Section::item_lines`].
fn items_in(blocks: &[Block]) -> usize {
    blocks
        .iter()
        .map(|b| match b {
            Block::List { items, .. } => items
                .iter()
                .map(|i| items_in(i).saturating_add(1))
                .fold(0, usize::saturating_add),
            _ => 0,
        })
        .fold(0, usize::saturating_add)
}

/// The label of the reason item in a predict question's nested list. It starts with a capital,
/// so no option id (lower case) can take it.
pub const REASON_LABEL: &str = "Reason";

/// The items of the `## Predict` section (schema 1.2). Each diagnostic about one item points at
/// the item's line.
fn predict_items(file: &str, section: &Section, card: &mut CardText, out: &mut Vec<Diag>) {
    let line_of = |n: usize| section.item_lines.get(n).copied().unwrap_or(section.line);
    let bad = |out: &mut Vec<Diag>, line: usize, what: String| {
        out.push(Diag::at(file, (line, 1), Code::PredictText, what));
    };
    let form = format!(
        "the `## {PREDICT_HEADING}` section holds one bulleted list of `<step-id>: <question>` items, each with a bulleted list of `<option-id>: <option text>` items and one `{REASON_LABEL}: <text>` item, and nothing else"
    );
    let [
        Block::List {
            ordered: false,
            items,
            ..
        },
    ] = section.blocks.as_slice()
    else {
        bad(out, section.line, form);
        return;
    };
    let mut next = 0usize;
    for item in items {
        let start = next;
        next = next.saturating_add(1).saturating_add(items_in(item));
        let line = line_of(start);
        let [
            Block::Paragraph(inlines),
            Block::List {
                ordered: false,
                items: options,
                ..
            },
        ] = item.as_slice()
        else {
            bad(out, line, form.clone());
            continue;
        };
        let (step, question, inl) = match id_item(inlines, "a predict item") {
            Ok(x) => x,
            Err(e) => {
                bad(out, line, e);
                continue;
            }
        };
        if card.predicts.contains_key(&step) {
            bad(
                out,
                line,
                format!("the predict question of step `{step}` is listed twice"),
            );
            continue;
        }
        let mut text = PredictText::default();
        if let Some(p) = text_problem(
            inl,
            &question,
            Limit::Chars(MAX_PREDICT_QUESTION_LEN),
            &format!("the predict question of step `{step}`"),
        ) {
            bad(out, line, p);
            card.predict_refused.insert(step.clone());
        } else {
            text.question = question;
        }
        let reason_seen = predict_options(
            file,
            (&step, options),
            &line_of,
            start,
            &mut text,
            card,
            out,
        );
        if !reason_seen {
            bad(
                out,
                line,
                format!(
                    "the predict question of step `{step}` has no reason: add a `{REASON_LABEL}: <text>` item to its list, which the card shows once the answer is revealed"
                ),
            );
        }
        card.predicts.insert(step, text);
    }
}

/// The nested items of the predict question of `step`: its options and its reason, into
/// `text`. `start` is the question item's entry in the section's item lines. Returns whether a
/// reason item was found.
fn predict_options(
    file: &str,
    (step, options): (&str, &[Vec<Block>]),
    line_of: &dyn Fn(usize) -> usize,
    start: usize,
    text: &mut PredictText,
    card: &mut CardText,
    out: &mut Vec<Diag>,
) -> bool {
    let bad = |out: &mut Vec<Diag>, line: usize, what: String| {
        out.push(Diag::at(file, (line, 1), Code::PredictText, what));
    };
    let mut reason_seen = false;
    let mut o = start.saturating_add(1);
    for option in options {
        let option_line = line_of(o);
        o = o.saturating_add(1).saturating_add(items_in(option));
        let [Block::Paragraph(inlines)] = option.as_slice() else {
            bad(
                out,
                option_line,
                format!(
                    "an option or the reason of the predict question of step `{step}` is one line of plain text"
                ),
            );
            continue;
        };
        if let Some(reason) = tree::plain_text(inlines)
            .trim_start()
            .strip_prefix(REASON_LABEL)
            .and_then(|r| r.trim_start().strip_prefix(':'))
        {
            let reason = reason.trim().to_owned();
            if reason_seen {
                bad(
                    out,
                    option_line,
                    format!(
                        "the predict question of step `{step}` has a second `{REASON_LABEL}:` item: keep one"
                    ),
                );
            } else if let Some(p) = text_problem(
                inlines,
                &reason,
                Limit::Words(MAX_PREDICT_REASON_WORDS, MAX_PREDICT_REASON_LEN),
                &format!("the reason of the predict question of step `{step}`"),
            ) {
                bad(out, option_line, p);
            } else {
                text.reason = reason;
            }
            reason_seen = true;
            continue;
        }
        let (id, t, inl) = match id_item(inlines, "a predict option") {
            Ok(x) => x,
            Err(e) => {
                bad(out, option_line, e);
                continue;
            }
        };
        if let Some(p) = text_problem(
            inl,
            &t,
            Limit::Chars(MAX_PREDICT_OPTION_LEN),
            &format!("option `{id}` of the predict question of step `{step}`"),
        ) {
            bad(out, option_line, p);
            card.predict_refused.insert(format!("{step}.{id}"));
        } else if text.options.insert(id.clone(), t).is_some() {
            bad(
                out,
                option_line,
                format!("option `{id}` of the predict question of step `{step}` is listed twice"),
            );
        }
    }
    reason_seen
}

/// The items of the `## Lens` section (schema 1.2). Each diagnostic about one item points at the
/// item's line.
fn lens_items(file: &str, section: &Section, card: &mut CardText, out: &mut Vec<Diag>) {
    let line_of = |n: usize| section.item_lines.get(n).copied().unwrap_or(section.line);
    let bad = |out: &mut Vec<Diag>, line: usize, what: String| {
        out.push(Diag::at(file, (line, 1), Code::LensText, what));
    };
    let [
        Block::List {
            ordered: false,
            items,
            ..
        },
    ] = section.blocks.as_slice()
    else {
        bad(
            out,
            section.line,
            format!(
                "the `## {LENS_HEADING}` section holds one bulleted list of `<note-id>: <text>` items and nothing else"
            ),
        );
        return;
    };
    let mut next = 0usize;
    for item in items {
        let line = line_of(next);
        next = next.saturating_add(1).saturating_add(items_in(item));
        let [Block::Paragraph(inlines)] = item.as_slice() else {
            bad(
                out,
                line,
                "a lens item is one line of plain text".to_owned(),
            );
            continue;
        };
        let (id, text, inl) = match id_item(inlines, "a lens item") {
            Ok(x) => x,
            Err(e) => {
                bad(out, line, e);
                continue;
            }
        };
        if let Some(p) = text_problem(
            inl,
            &text,
            Limit::Words(MAX_LENS_NOTE_WORDS, MAX_LENS_NOTE_LEN),
            &format!("the text of lens note `{id}`"),
        ) {
            bad(out, line, p);
            card.lens_refused.insert(id);
        } else if card.lens.insert(id.clone(), text).is_some() {
            bad(out, line, format!("lens note `{id}` is listed twice"));
        }
    }
}

/// The `## Designs` section (P1-105): one bulleted list of `<scenario-id>: <name>` items. A name
/// replaces the name that the player makes from the place of the run in the lesson. Each
/// diagnostic about one item points at the item's line.
fn design_section(
    file: &str,
    section: &Section,
    title: Option<&str>,
    lesson: &Lesson,
    card: &mut CardText,
    out: &mut Vec<Diag>,
) {
    let line_of = |n: usize| section.item_lines.get(n).copied().unwrap_or(section.line);
    let bad = |out: &mut Vec<Diag>, line: usize, what: String| {
        out.push(Diag::at(file, (line, 1), Code::DesignName, what));
    };
    if card.designs_line.is_some() {
        bad(
            out,
            section.line,
            format!("a second `## {DESIGNS_HEADING}` section: keep one"),
        );
        return;
    }
    card.designs_line = Some(section.line);
    if title.is_some() {
        bad(
            out,
            section.line,
            format!(
                "write the heading as `## {DESIGNS_HEADING}`, with nothing after it: the section has no title"
            ),
        );
    }
    let [
        Block::List {
            ordered: false,
            items,
            ..
        },
    ] = section.blocks.as_slice()
    else {
        bad(
            out,
            section.line,
            format!(
                "the `## {DESIGNS_HEADING}` section holds one bulleted list of `<scenario-id>: <name>` items and nothing else"
            ),
        );
        return;
    };
    let mut next = 0usize;
    for item in items {
        let line = line_of(next);
        next = next.saturating_add(1).saturating_add(items_in(item));
        let [Block::Paragraph(inlines)] = item.as_slice() else {
            bad(
                out,
                line,
                "a design item is one line of plain text".to_owned(),
            );
            continue;
        };
        let (id, text, inl) = match id_item(inlines, "a design item") {
            Ok(x) => x,
            Err(e) => {
                bad(out, line, e);
                continue;
            }
        };
        let what = format!("the name of the design of scenario `{id}`");
        if !lesson.scenarios.iter().any(|s| s.id.as_str() == id) {
            bad(out, line, format!("no scenario has the id `{id}`"));
        } else if let Some(p) = text_problem(inl, &text, Limit::Chars(MAX_DESIGN_NAME_LEN), &what) {
            bad(out, line, p);
        } else if text.ends_with('.') {
            bad(out, line, format!("{what} ends with a full stop"));
        } else if card.designs.insert(id.clone(), text).is_some() {
            bad(out, line, format!("scenario `{id}` is listed twice"));
        }
    }
}

/// `true` for a name that a field of message content can have (trace contract 1.3).
fn is_field_name(s: &str) -> bool {
    s.len() <= FIELD_NAME_MAX
        && s.starts_with(|c: char| c.is_ascii_alphabetic())
        && s.split('.').all(|level| {
            !level.is_empty()
                && level
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))
        })
}

/// The `## Fields` section (schema 1.4): one bulleted list of `<field name>: <note>` items. Each
/// diagnostic about one item points at the item's line. [`super::fields`] checks that a message
/// of the lesson has the field.
fn field_section(
    file: &str,
    section: &Section,
    title: Option<&str>,
    lesson: &Lesson,
    card: &mut CardText,
    out: &mut Vec<Diag>,
) {
    let line_of = |n: usize| section.item_lines.get(n).copied().unwrap_or(section.line);
    let bad = |out: &mut Vec<Diag>, line: usize, what: String| {
        out.push(Diag::at(file, (line, 1), Code::FieldNote, what));
    };
    if !lesson.schema_version.has_field_notes() {
        out.push(Diag::at(
            file,
            (section.line, 1),
            Code::SchemaVersion,
            format!(
                "a `## {FIELDS_HEADING}` section needs schema_version = \"1.4\" in lesson.toml"
            ),
        ));
        return;
    }
    if card.fields_line.is_some() {
        bad(
            out,
            section.line,
            format!("a second `## {FIELDS_HEADING}` section: keep one"),
        );
        return;
    }
    card.fields_line = Some(section.line);
    if title.is_some() {
        bad(
            out,
            section.line,
            format!(
                "write the heading as `## {FIELDS_HEADING}`, with nothing after it: the section has no title"
            ),
        );
    }
    let [
        Block::List {
            ordered: false,
            items,
            ..
        },
    ] = section.blocks.as_slice()
    else {
        bad(
            out,
            section.line,
            format!(
                "the `## {FIELDS_HEADING}` section holds one bulleted list of `<field name>: <note>` items and nothing else"
            ),
        );
        return;
    };
    if items.len() > MAX_FIELD_NOTES {
        bad(
            out,
            section.line,
            format!(
                "the lesson has {} field notes; the limit is {MAX_FIELD_NOTES}",
                items.len()
            ),
        );
    }
    let mut next = 0usize;
    for item in items {
        let line = line_of(next);
        next = next.saturating_add(1).saturating_add(items_in(item));
        let [Block::Paragraph(inlines)] = item.as_slice() else {
            bad(
                out,
                line,
                "a field note is one line of plain text".to_owned(),
            );
            continue;
        };
        let text = tree::plain_text(inlines);
        let Some((name, note)) = text.split_once(':').map(|(n, t)| (n.trim(), t.trim())) else {
            bad(
                out,
                line,
                format!("field note `{text}` has no `<field name>:`"),
            );
            continue;
        };
        let limit = Limit::Words(MAX_FIELD_NOTE_WORDS, MAX_FIELD_NOTE_LEN);
        if !is_field_name(name) {
            bad(out, line, format!("`{name}` is not the name of a field"));
        } else if let Some(p) =
            text_problem(inlines, note, limit, &format!("the note of field `{name}`"))
        {
            bad(out, line, p);
        } else if card.fields.contains_key(name) {
            bad(out, line, format!("field `{name}` is listed twice"));
        } else {
            card.fields.insert(name.to_owned(), (note.to_owned(), line));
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
    fn field_names() {
        for ok in [
            "amount",
            "X-Customer-Id",
            "creditor.account",
            "legs.0.account",
            "ce_id",
        ] {
            assert!(is_field_name(ok), "{ok}");
        }
        let long = "a".repeat(65);
        for bad in [
            "",
            "1a",
            "a.",
            ".a",
            "a..b",
            "a b",
            "-a",
            "\u{430}mount",
            &long,
        ] {
            assert!(!is_field_name(bad), "{bad}");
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
