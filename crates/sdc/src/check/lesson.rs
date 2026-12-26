//! Lesson checks: `lessons/<lesson-id>-<slug>/` with `lesson.toml` and `steps.<lang>.md`.

use std::collections::{BTreeMap, BTreeSet};
use std::ops::Range;
use std::path::Path;

use lesson_schema::limits::STEP_CARD_MAX_WORDS;
use lesson_schema::{Lesson, Rule, Violation};
use toml::Spanned;
use toml::de::{DeTable, DeValue};

use super::{app_age, list_dir, prose, read, run_values};
use crate::diag::{Code, Diag, line_col};

/// Most raw bytes of `lesson.toml` and its steps files together. `sdc build` (P0-20) enforces
/// the 20 KB gzipped budget on the compiled JSON; this caps the input well above it.
pub const MAX_LESSON_BYTES: usize = 64 * 1024;

/// A lesson that has the right shape: what `sdc build` runs and compiles.
pub struct Loaded {
    /// The lesson folder, relative to the root (`lessons/b1-idempotency-keys`).
    pub dir: String,
    /// The parsed `lesson.toml`.
    pub lesson: Lesson,
    /// The Markdown of each `steps.<lang>.md`, as (language, file, text), in file-name order.
    pub prose: Vec<(String, String, String)>,
}

/// Checks every folder under `lessons/`. Plain files there (the README) are skipped. Returns
/// the lessons whose `lesson.toml` has the right shape, in folder order.
pub(super) fn check_all(root: &Path, budget: &mut usize, out: &mut Vec<Diag>) -> Vec<Loaded> {
    let mut loaded = Vec::new();
    if !super::top_dir(root, "lessons", out) {
        return loaded;
    }
    let controls = control_ids(root, budget, out);
    let mut ids: BTreeMap<String, String> = BTreeMap::new();
    for entry in list_dir(root, "lessons", budget, out) {
        if entry.is_dir {
            let dir = format!("lessons/{}", entry.name);
            if let Some(found) = check_lesson(root, &dir, &entry.name, &controls, budget, out) {
                let id = found.lesson.id.as_str().to_owned();
                loaded.push(found);
                if let Some(first) = ids.get(&id) {
                    out.push(Diag::file(
                        &format!("{dir}/lesson.toml"),
                        Code::DuplicateLesson,
                        format!("lesson id `{id}` is already used by {first}"),
                    ));
                } else {
                    ids.insert(id, dir);
                }
            }
        }
    }
    loaded
}

/// The ids of the notes in `kb/controls/`: their file names without `.md` (a note's id, as the
/// note checks define it). A lens note's control must be one of them (schema 1.2, P0-83). With
/// no such folder there are none, so every control is unknown.
fn control_ids(root: &Path, budget: &mut usize, out: &mut Vec<Diag>) -> BTreeSet<String> {
    const DIR: &str = "kb/controls";
    let is_dir = std::fs::symlink_metadata(root.join(DIR)).is_ok_and(|m| m.is_dir());
    if !super::top_dir(root, "kb", &mut Vec::new()) || !is_dir {
        return BTreeSet::new();
    }
    list_dir(root, DIR, budget, out)
        .into_iter()
        .filter(|e| !e.is_dir && super::is_markdown(&e.name) && e.name != "README.md")
        .filter_map(|e| e.name.rsplit_once('.').map(|(id, _)| id.to_owned()))
        .collect()
}

/// Schema 1.2: every lens note's control names a note in `kb/controls/` (P0-83). The note is
/// the one link a lens note may hold on the lesson page (design LNS-8), so an unknown control
/// would be a broken link.
fn check_controls(
    lesson: &Lesson,
    controls: &BTreeSet<String>,
    (toml_rel, src, table): (&str, &str, &Spanned<DeTable<'_>>),
    out: &mut Vec<Diag>,
) {
    for (n, step) in lesson.steps.iter().enumerate() {
        for (m, note) in step.lens.iter().enumerate() {
            // An attacker note that names a control is reported by the lens-control rule.
            let (true, Some(control)) = (note.kind.needs_control(), &note.control) else {
                continue;
            };
            if !controls.contains(control.as_str()) {
                let path = format!("steps[{n}].lens[{m}].control");
                let at = locate(table, &path).map_or((1, 1), |s| line_col(src, s.start));
                out.push(Diag::at(
                    toml_rel,
                    at,
                    Code::LensControl,
                    format!(
                        "{path}: lens note `{}` names control `{control}`, which has no note in kb/controls/",
                        note.id
                    ),
                ));
            }
        }
    }
}

/// Whether a folder name has the form `<lesson-id>-<slug>`.
fn folder_shape_ok(name: &str) -> bool {
    let Some((id, slug)) = name.split_once('-') else {
        return false;
    };
    let id_ok = id.chars().next().is_some_and(|c| c.is_ascii_lowercase())
        && id
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit());
    let slug_ok = slug.chars().next().is_some_and(|c| c.is_ascii_lowercase())
        && slug
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
        && !slug.contains("--")
        && !slug.ends_with('-');
    id_ok && slug_ok
}

/// Checks one lesson folder. Returns the lesson when `lesson.toml` has the right shape.
fn check_lesson(
    root: &Path,
    dir: &str,
    name: &str,
    controls: &BTreeSet<String>,
    budget: &mut usize,
    out: &mut Vec<Diag>,
) -> Option<Loaded> {
    let toml_rel = format!("{dir}/lesson.toml");
    if !folder_shape_ok(name) {
        out.push(Diag::file(
            &toml_rel,
            Code::FolderName,
            format!("folder `{name}` is not named <lesson-id>-<slug> in lower case"),
        ));
    }
    let entries = list_dir(root, dir, budget, out);
    let names: BTreeSet<&str> = entries
        .iter()
        .filter(|e| !e.is_dir)
        .map(|e| e.name.as_str())
        .collect();
    let steps_files: Vec<String> = names
        .iter()
        .filter(|n| n.starts_with("steps.") && super::is_markdown(n))
        .map(|n| format!("{dir}/{n}"))
        .collect();
    if !names.contains("steps.en.md") {
        out.push(Diag::file(
            &format!("{dir}/steps.en.md"),
            Code::MissingFile,
            "the lesson has no steps.en.md",
        ));
    }
    if !names.contains("lesson.toml") {
        out.push(Diag::file(
            &toml_rel,
            Code::MissingFile,
            "the lesson folder has no lesson.toml",
        ));
        return None;
    }
    let src = read(root, &toml_rel, out)?;
    let mut total = src.len();
    let mut prose_files = Vec::new();
    // Stop reading as soon as the running total passes the cap, so one lesson folder holds at
    // most MAX_LESSON_BYTES plus one file in memory, however many steps files it has.
    for f in &steps_files {
        if total > MAX_LESSON_BYTES {
            break;
        }
        if let Some(text) = read(root, f, out) {
            total = total.saturating_add(text.len());
            prose::check_markup(f, &text, 1, out);
            prose::check_hidden(f, &text, out);
            prose_files.push((f.as_str(), text));
        }
    }
    if total > MAX_LESSON_BYTES {
        out.push(Diag::file(
            &toml_rel,
            Code::LessonDataSize,
            format!("lesson.toml and its steps files have more than {MAX_LESSON_BYTES} bytes (read so far: {total}); the limit is {MAX_LESSON_BYTES}"),
        ));
    }

    let table = match DeTable::parse(&src) {
        Ok(t) => t,
        Err(e) => {
            let pos = e.span().map_or((1, 1), |s| line_col(&src, s.start));
            out.push(Diag::at(&toml_rel, pos, Code::TomlSyntax, e.message()));
            return None;
        }
    };
    let lesson = read_lesson(&toml_rel, &src, &table, out)?;
    if let Err(violations) = lesson.validate() {
        for v in violations {
            out.push(rule_diag(&toml_rel, &src, &table, &v));
        }
    }
    check_controls(&lesson, controls, (&toml_rel, &src, &table), out);
    check_folder_matches(name, &lesson, &toml_rel, &src, &table, out);
    super::scene::check(&toml_rel, &src, &table, &lesson, out);
    super::inspect::check(&toml_rel, &src, &table, &lesson, out);
    for (file, text) in &prose_files {
        check_steps_prose(file, text, &lesson, &toml_rel, &src, &table, out);
        check_card_text(file, text, &lesson, &toml_rel, &src, &table, out);
    }
    app_age::check(root, dir, &lesson, (&toml_rel, &src, &table), out);
    run_values::check(
        root,
        dir,
        &lesson,
        (&toml_rel, &src, &table),
        &prose_files,
        out,
    );
    let prose = prose_files
        .into_iter()
        .map(|(file, text)| (steps_lang(file).to_owned(), file.to_owned(), text))
        .collect();
    Some(Loaded {
        dir: dir.to_owned(),
        lesson,
        prose,
    })
}

/// Reads `lesson.toml` into the types, naming the field a shape error is about.
fn read_lesson(
    toml_rel: &str,
    src: &str,
    table: &Spanned<DeTable<'_>>,
    out: &mut Vec<Diag>,
) -> Option<Lesson> {
    match toml::from_str(src) {
        Ok(l) => Some(l),
        Err(e) => {
            let pos = e.span().map_or((1, 1), |s| line_col(src, s.start));
            // Name the field, so a limit or type error says which list or value it is about.
            let message = match e.span().and_then(|s| path_at(table, s.start)) {
                Some(path) => format!("{path}: {}", e.message()),
                None => e.message().to_owned(),
            };
            out.push(Diag::at(toml_rel, pos, shape_code(e.message()), message));
            None
        }
    }
}

/// Reports a lesson folder whose name differs from the lesson's id and slug.
fn check_folder_matches(
    name: &str,
    lesson: &Lesson,
    toml_rel: &str,
    src: &str,
    table: &Spanned<DeTable<'_>>,
    out: &mut Vec<Diag>,
) {
    let expected = lesson.folder_name();
    if folder_shape_ok(name) && name != expected {
        let at = locate(table, "id").map_or((1, 1), |s| line_col(src, s.start));
        out.push(Diag::at(
            toml_rel,
            at,
            Code::FolderName,
            format!(
                "folder `{name}` does not match this lesson's id and slug: expected `{expected}`"
            ),
        ));
    }
}

/// Schema 1.1: the card titles and outcome texts of one steps file, and the match between its
/// outcome texts and `[[outcomes]]`, in both directions, as for steps.
fn check_card_text(
    file: &str,
    text: &str,
    lesson: &Lesson,
    toml_rel: &str,
    src: &str,
    table: &Spanned<DeTable<'_>>,
    out: &mut Vec<Diag>,
) {
    let card = super::card::read(file, &crate::tree::parse(text), lesson, out);
    super::fields::check(file, &card.fields, lesson, out);
    let lang = file.rsplit('/').next().unwrap_or(file);
    for (n, o) in lesson.outcomes.iter().enumerate() {
        if !card.outcomes.contains_key(o.id.as_str()) && !card.refused.contains(o.id.as_str()) {
            let at = locate(table, &format!("outcomes[{n}].id"))
                .map_or((1, 1), |s| line_col(src, s.start));
            out.push(Diag::at(
                toml_rel,
                at,
                Code::OutcomeWithoutText,
                format!("outcome `{}` has no text in {lang}", o.id),
            ));
        }
    }
    let line = card.outcomes_line.unwrap_or(1);
    for id in card.outcomes.keys() {
        if !lesson.outcomes.iter().any(|o| o.id.as_str() == id) {
            out.push(Diag::at(
                file,
                (line, 1),
                Code::TextWithoutOutcome,
                format!("outcome `{id}` is not declared in [[outcomes]] in lesson.toml"),
            ));
        }
    }
    check_companion_text(file, lang, &card, lesson, (toml_rel, src, table), out);
}

/// Schema 1.2: the match between the predict and lens texts of one steps file and the step
/// companions of `lesson.toml`, in both directions, as for outcomes. A text whose own diagnostic
/// refused it is not also reported as missing.
fn check_companion_text(
    file: &str,
    lang: &str,
    card: &super::card::CardText,
    lesson: &Lesson,
    (toml_rel, src, table): (&str, &str, &Spanned<DeTable<'_>>),
    out: &mut Vec<Diag>,
) {
    let at = |path: &str| locate(table, path).map_or((1, 1), |s| line_col(src, s.start));
    let mut notes = BTreeSet::new();
    for (n, step) in lesson.steps.iter().enumerate() {
        let id = step.id.as_str();
        if let Some(p) = &step.predict {
            match card.predicts.get(id) {
                None if !card.predict_refused.contains(id) => out.push(Diag::at(
                    toml_rel,
                    at(&format!("steps[{n}].predict")),
                    Code::PredictText,
                    format!("the predict question of step `{id}` has no text in {lang}"),
                )),
                None => {}
                Some(text) => {
                    for (m, o) in p.options.iter().enumerate() {
                        let refused = card.predict_refused.contains(&format!("{id}.{o}"));
                        if !text.options.contains_key(o.as_str()) && !refused {
                            out.push(Diag::at(
                                toml_rel,
                                at(&format!("steps[{n}].predict.options[{m}]")),
                                Code::PredictText,
                                format!(
                                    "option `{o}` of the predict question of step `{id}` has no text in {lang}"
                                ),
                            ));
                        }
                    }
                    for o in text.options.keys() {
                        if !p.options.iter().any(|x| x.as_str() == o) {
                            out.push(Diag::at(
                                file,
                                (card.predict_line.unwrap_or(1), 1),
                                Code::PredictText,
                                format!(
                                    "option `{o}` is not an option of the predict question of step `{id}` in lesson.toml"
                                ),
                            ));
                        }
                    }
                }
            }
        }
        for (m, l) in step.lens.iter().enumerate() {
            let note = l.id.as_str();
            if notes.insert(note)
                && !card.lens.contains_key(note)
                && !card.lens_refused.contains(note)
            {
                out.push(Diag::at(
                    toml_rel,
                    at(&format!("steps[{n}].lens[{m}].id")),
                    Code::LensText,
                    format!("lens note `{note}` has no text in {lang}"),
                ));
            }
        }
    }
    for id in card.predicts.keys() {
        if !lesson
            .steps
            .iter()
            .any(|s| s.id.as_str() == id && s.predict.is_some())
        {
            out.push(Diag::at(
                file,
                (card.predict_line.unwrap_or(1), 1),
                Code::PredictText,
                format!("`{id}` is not a step with a predict question in lesson.toml"),
            ));
        }
    }
    for id in card.lens.keys() {
        if !notes.contains(id.as_str()) {
            out.push(Diag::at(
                file,
                (card.lens_line.unwrap_or(1), 1),
                Code::LensText,
                format!("lens note `{id}` is on no step in lesson.toml"),
            ));
        }
    }
}

/// The language of a steps file path: `en` for `lessons/x/steps.en.md`.
fn steps_lang(file: &str) -> &str {
    file.rsplit('/')
        .next()
        .and_then(|n| n.strip_prefix("steps."))
        .and_then(|n| n.rsplit_once('.'))
        .map_or("", |(lang, _)| lang)
}

/// Matches the sections of one steps file with the lesson's steps, in both directions, and
/// checks each card's length.
fn check_steps_prose(
    file: &str,
    text: &str,
    lesson: &Lesson,
    toml_rel: &str,
    src: &str,
    table: &Spanned<DeTable<'_>>,
    out: &mut Vec<Diag>,
) {
    let sections = prose::sections(text);
    let steps: BTreeSet<&str> = lesson.steps.iter().map(|s| s.id.as_str()).collect();
    let mut seen = BTreeSet::new();
    for s in &sections {
        if !seen.insert(s.id.as_str()) {
            out.push(Diag::at(
                file,
                (s.line, 1),
                Code::DuplicateSection,
                format!("section `{}` appears twice", s.id),
            ));
        }
        if !steps.contains(s.id.as_str()) {
            out.push(Diag::at(
                file,
                (s.line, 1),
                Code::ProseWithoutStep,
                format!("section `{}` matches no step in lesson.toml", s.id),
            ));
        }
        if s.words > STEP_CARD_MAX_WORDS {
            out.push(Diag::at(
                file,
                (s.line, 1),
                Code::StepTooLong,
                format!(
                    "step `{}` has {} words; the limit is {STEP_CARD_MAX_WORDS}",
                    s.id, s.words
                ),
            ));
        }
    }
    let lang = file.rsplit('/').next().unwrap_or(file);
    for (n, step) in lesson.steps.iter().enumerate() {
        if !seen.contains(step.id.as_str()) {
            let at =
                locate(table, &format!("steps[{n}].id")).map_or((1, 1), |s| line_col(src, s.start));
            out.push(Diag::at(
                toml_rel,
                at,
                Code::StepWithoutProse,
                format!(
                    "step `{}` has no \"## {}\" section in {lang}",
                    step.id, step.id
                ),
            ));
        }
    }
}

/// The code for a shape error, from the reader's message.
pub(super) fn shape_code(msg: &str) -> Code {
    const MONEY: [&str; 5] = [
        "minor units",
        "struct Money",
        "ISO 4217",
        "money is {",
        "money {",
    ];
    const LIMIT: [&str; 5] = [
        "entries, found",
        "off the grid",
        "out of range",
        "at most",
        "invalid value: integer",
    ];
    if msg.contains("unknown field") {
        Code::UnknownField
    } else if MONEY.iter().any(|m| msg.contains(m)) && !msg.contains("never a bare number") {
        Code::MoneyFormat
    } else if LIMIT.iter().any(|m| msg.contains(m)) {
        Code::Limit
    } else {
        Code::Shape
    }
}

fn rule_code(rule: Rule) -> Code {
    match rule {
        Rule::MissingPart => Code::MissingPart,
        Rule::NaiveForm => Code::NaiveForm,
        Rule::VerifiedDate => Code::VerifiedDate,
        Rule::DuplicateId => Code::DuplicateId,
        Rule::UnknownReference => Code::UnknownReference,
        Rule::SelfEdge => Code::SelfEdge,
        Rule::UnsupportedFault => Code::UnsupportedFault,
        Rule::EmptyPart => Code::EmptyPart,
        Rule::StepOrder => Code::StepOrder,
        Rule::SchemaVersion => Code::SchemaVersion,
        Rule::OutcomeStep => Code::OutcomeStep,
        Rule::DuplicateOutcome => Code::DuplicateOutcome,
        Rule::PredictCount => Code::PredictCount,
        Rule::PredictReveal => Code::PredictReveal,
        Rule::PredictOverlap => Code::PredictOverlap,
        Rule::StageCoverage => Code::StageCoverage,
        Rule::LensControl => Code::LensControl,
        Rule::AppAmounts => Code::AppAmounts,
        Rule::LensOrder => Code::LensOrder,
        _ => Code::OtherRule,
    }
}

fn rule_diag(file: &str, src: &str, table: &Spanned<DeTable<'_>>, v: &Violation) -> Diag {
    let at = locate(table, &v.path).map_or((1, 1), |s| line_col(src, s.start));
    Diag::at(
        file,
        at,
        rule_code(v.rule),
        format!("{}: {} [{}]", v.path, v.message, v.rule.code()),
    )
}

/// The rule-style path (`scene.actors[9].x`) of the deepest key or value whose span holds
/// byte `offset`, or `None` when no key or value holds it. Table headers such as `[scene]` do
/// not span their keys, so tables and arrays are searched even when their own span misses.
pub(super) fn path_at(table: &Spanned<DeTable<'_>>, offset: usize) -> Option<String> {
    fn in_value(v: &Spanned<DeValue<'_>>, offset: usize, depth: usize) -> Option<String> {
        // The TOML reader already bounds nesting; this keeps the walk bounded on its own.
        if depth > 64 {
            return None;
        }
        let inner = match v.get_ref() {
            DeValue::Table(t) => in_table(t, offset, depth.saturating_add(1)),
            DeValue::Array(a) => a.iter().enumerate().find_map(|(n, item)| {
                in_value(item, offset, depth.saturating_add(1)).map(|rest| format!("[{n}]{rest}"))
            }),
            _ => None,
        };
        inner.or_else(|| v.span().contains(&offset).then(String::new))
    }
    fn in_table(t: &DeTable<'_>, offset: usize, depth: usize) -> Option<String> {
        t.iter().find_map(|(k, v)| {
            in_value(v, offset, depth)
                .or_else(|| k.span().contains(&offset).then(String::new))
                .map(|rest| format!(".{}{rest}", k.get_ref()))
        })
    }
    in_table(table.get_ref(), offset, 0).map(|p| p.trim_start_matches('.').to_owned())
}

/// One step of a rule path: a key or an array index.
enum Seg<'a> {
    Key(&'a str),
    Index(usize),
}

fn segments(path: &str) -> Vec<Seg<'_>> {
    let mut out = Vec::new();
    for part in path.split('.') {
        let mut pieces = part.split('[');
        if let Some(key) = pieces.next().filter(|k| !k.is_empty()) {
            out.push(Seg::Key(key));
        }
        for idx in pieces {
            if let Ok(n) = idx.trim_end_matches(']').parse() {
                out.push(Seg::Index(n));
            }
        }
    }
    out
}

/// The span of the deepest value along a rule path such as `scenarios[1].faults[0].target`.
/// When the path ends at something absent (a missing part), the span of the nearest present
/// parent is returned; `None` when not even the first key exists.
pub(super) fn locate(table: &Spanned<DeTable<'_>>, path: &str) -> Option<Range<usize>> {
    let segs = segments(path);
    let mut iter = segs.iter();
    let Some(Seg::Key(first)) = iter.next() else {
        return None;
    };
    let mut cur: &Spanned<DeValue<'_>> = table.get_ref().get(*first)?;
    let mut best = cur.span();
    for seg in iter {
        let next = match seg {
            Seg::Key(k) => cur.get_ref().get(*k),
            Seg::Index(n) => cur.get_ref().get(*n),
        };
        match next {
            Some(v) => {
                cur = v;
                if !v.span().is_empty() {
                    best = v.span();
                }
            }
            None => break,
        }
    }
    Some(best)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn folder_names() {
        for ok in ["b1-idempotency-keys", "toy-request-response", "a10-x"] {
            assert!(folder_shape_ok(ok), "{ok}");
        }
        for bad in [
            "b1",
            "B1-keys",
            "b1_keys",
            "b1--keys",
            "b1-keys-",
            "-keys",
            "b-1-keys-",
        ] {
            assert!(!folder_shape_ok(bad), "{bad}");
        }
    }

    #[test]
    fn locates_paths() {
        let src = "a = 1\n[[s]]\nid = \"x\"\nf = [{ t = \"y\" }, { t = \"z\" }]\n";
        let t = DeTable::parse(src).unwrap();
        let at = |p: &str| locate(&t, p).map(|r| line_col(src, r.start));
        assert_eq!(at("a"), Some((1, 5)));
        assert_eq!(at("s[0].id"), Some((3, 6)));
        assert_eq!(at("s[0].f[1].t"), Some((4, 25)));
        assert_eq!(at("s[0].missing"), at("s[0]"));
        assert_eq!(at("nothing"), None);
    }

    #[test]
    fn shape_codes() {
        assert_eq!(
            shape_code("unknown field `x`, expected one of `a`"),
            Code::UnknownField
        );
        assert_eq!(
            shape_code(
                "invalid type: floating point `120.0`, expected a string of integer minor units, such as minor = \"12000\" (never a number)"
            ),
            Code::MoneyFormat
        );
        assert_eq!(
            shape_code("expected 1 to 9 entries, found more than 9"),
            Code::Limit
        );
        assert_eq!(
            shape_code("unknown variant `robot`, expected one of"),
            Code::Shape
        );
    }
}
