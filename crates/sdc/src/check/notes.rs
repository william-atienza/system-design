//! Note checks for the `kb/` vault: a closed YAML frontmatter block, no money written as a
//! number, the note type's own rules, and the shared Markdown rules on the body.
//!
//! Note types plug in through [`NoteType`] and [`registry`]: each type gets the raw frontmatter
//! and body of the notes whose `type:` names it, and adds its own diagnostics. The seven types
//! of P0-34 are registered here; their rules live in `lesson-schema` (`parse_note`), so the
//! vault, the JSON Schema and `sdc` share one definition (`docs/knowledge-model.md`). The CLI
//! and the walk stay as they are when types are added.

use std::collections::BTreeMap;
use std::path::Path;

use lesson_schema::frontmatter::{self, MAX_FRONTMATTER_LINES};
use lesson_schema::{NoteKind, NoteRule, parse_note};

use super::{MAX_DEPTH, list_dir, prose, read};
use crate::diag::{Code, Diag};

/// A note as `sdc check` hands it to a note type.
pub struct Note<'a> {
    /// The file, relative to the repository root.
    pub file: &'a str,
    /// The YAML between the two `---` lines, unparsed.
    pub frontmatter: &'a str,
    /// The line of the first frontmatter line (2).
    pub frontmatter_line: usize,
    /// The value of the top-level `type:` property, if present.
    pub kind: Option<&'a str>,
    /// The Markdown after the closing `---` line.
    #[expect(
        dead_code,
        reason = "no registered type reads the body yet; P0-58 will"
    )]
    pub body: &'a str,
    /// The line of the first body line.
    #[expect(
        dead_code,
        reason = "no registered type reads the body yet; P0-58 will"
    )]
    pub body_line: usize,
}

/// A note type's own checks. One per type, listed in [`registry`].
pub trait NoteType {
    /// The `type:` value this type handles, such as `technology`.
    fn name(&self) -> &'static str;
    /// Adds diagnostics for one note of this type.
    fn check(&self, note: &Note<'_>, out: &mut Vec<Diag>);
}

/// A note type from the `lesson-schema` vocabulary (P0-34).
struct Typed(NoteKind);

/// The diagnostic code for a `lesson-schema` note rule.
fn code(rule: NoteRule) -> Code {
    match rule {
        NoteRule::Syntax => Code::FrontmatterSyntax,
        NoteRule::UnknownType => Code::UnknownNoteType,
        NoteRule::UnknownProperty => Code::UnknownProperty,
        NoteRule::MissingProperty => Code::MissingProperty,
        NoteRule::Value => Code::PropertyValue,
        NoteRule::Id => Code::NoteId,
        NoteRule::RelationTarget => Code::RelationTarget,
        NoteRule::Review => Code::ReviewFields,
    }
}

/// The note's id: its filename without `.md`.
fn note_id(file: &str) -> &str {
    let name = file.rsplit('/').next().unwrap_or(file);
    name.rfind('.').and_then(|i| name.get(..i)).unwrap_or(name)
}

impl NoteType for Typed {
    fn name(&self) -> &'static str {
        self.0.as_str()
    }

    fn check(&self, note: &Note<'_>, out: &mut Vec<Diag>) {
        let id = note_id(note.file);
        let folder = self.0.folder();
        let in_folder = note
            .file
            .strip_prefix("kb/")
            .and_then(|rest| rest.strip_prefix(folder))
            .and_then(|rest| rest.strip_prefix('/'))
            .is_some_and(|name| !name.contains('/'));
        if !in_folder {
            out.push(Diag::file(
                note.file,
                Code::NoteFolder,
                format!(
                    "a `{}` note belongs directly in kb/{folder}/",
                    self.0.as_str()
                ),
            ));
        }
        let Err(errors) = parse_note(id, note.frontmatter) else {
            return;
        };
        for e in errors {
            let at = e.pos.map_or((1, 1), |p| {
                (
                    p.line
                        .saturating_add(note.frontmatter_line)
                        .saturating_sub(1),
                    p.column,
                )
            });
            out.push(Diag::at(note.file, at, code(e.rule), e.message));
        }
    }
}

/// The registered note types: the seven types of the knowledge model.
fn registry() -> Vec<Box<dyn NoteType>> {
    NoteKind::ALL
        .iter()
        .map(|k| Box::new(Typed(*k)) as Box<dyn NoteType>)
        .collect()
}

/// Walks `kb/` and checks every Markdown note except `README.md` files.
pub(super) fn check_all(root: &Path, budget: &mut usize, out: &mut Vec<Diag>) {
    if !super::top_dir(root, "kb", out) {
        return;
    }
    let types = registry();
    // Every note file, to find ids used twice: a wikilink names a note by its filename alone.
    let mut files: Vec<String> = Vec::new();
    let mut stack = vec![("kb".to_owned(), 0usize)];
    while let Some((dir, depth)) = stack.pop() {
        for e in list_dir(root, &dir, budget, out) {
            let rel = format!("{dir}/{}", e.name);
            if e.is_dir {
                if depth >= MAX_DEPTH {
                    out.push(Diag::file(
                        &rel,
                        Code::UnsafePath,
                        format!("folder is deeper than {MAX_DEPTH} levels under kb/"),
                    ));
                } else {
                    stack.push((rel, depth.saturating_add(1)));
                }
            } else if super::is_markdown(&e.name)
                && e.name != "README.md"
                && let Some(src) = read(root, &rel, out)
            {
                check_note(&rel, &src, &types, out);
                files.push(rel);
            }
        }
    }
    files.sort();
    let mut seen: BTreeMap<&str, &str> = BTreeMap::new();
    for file in &files {
        let id = note_id(file);
        if let Some(first) = seen.get(id) {
            out.push(Diag::file(
                file,
                Code::DuplicateNoteId,
                format!("the note id `{id}` is already used by {first}"),
            ));
        } else {
            seen.insert(id, file);
        }
    }
}

/// The top-level `type:` value of a frontmatter block, without quotes.
fn note_type(fm: &str) -> Option<&str> {
    fm.lines()
        .find_map(|l| l.strip_prefix("type:"))
        .map(|v| v.trim().trim_matches(|c| c == '"' || c == '\''))
        .filter(|v| !v.is_empty())
}

/// Money keys whose value must never be a bare number.
fn is_money_key(key: &str) -> bool {
    key == "minor" || key.ends_with("amount") || key.ends_with("balance")
}

/// Reports `key: <number>` for money keys, in block and inline YAML, as (line, column).
fn money_numbers(fm: &str, first_line: usize) -> Vec<(usize, usize, String)> {
    let mut found = Vec::new();
    for (n, line) in fm.lines().enumerate() {
        let mut search = 0usize;
        while let Some(pos) = line.get(search..).and_then(|s| s.find(':')) {
            let colon = search.saturating_add(pos);
            let before = line.get(..colon).unwrap_or_default();
            let key_start = before
                .rfind(|c: char| !(c.is_ascii_alphanumeric() || c == '_' || c == '-'))
                .map_or(0, |i| i.saturating_add(1));
            let key = before.get(key_start..).unwrap_or_default();
            let value = line
                .get(colon.saturating_add(1)..)
                .unwrap_or_default()
                .trim_start();
            let numeric = value
                .trim_start_matches(['-', '+'])
                .trim_start_matches('.')
                .starts_with(|c: char| c.is_ascii_digit());
            if is_money_key(key) && numeric {
                let col = before
                    .get(..key_start)
                    .unwrap_or_default()
                    .chars()
                    .count()
                    .saturating_add(1);
                found.push((n.saturating_add(first_line), col, key.to_owned()));
            }
            search = colon.saturating_add(1);
        }
    }
    found
}

fn check_note(file: &str, src: &str, types: &[Box<dyn NoteType>], out: &mut Vec<Diag>) {
    // Some editors save a UTF-8 byte order mark; it is not part of the text.
    let src = src.strip_prefix('\u{feff}').unwrap_or(src);
    let Some((fm, body, body_line)) = frontmatter::split(src) else {
        out.push(Diag::file(
            file,
            Code::Frontmatter,
            format!("the note does not start with a closed --- frontmatter block (at most {MAX_FRONTMATTER_LINES} lines)"),
        ));
        prose::check_markup(file, src, 1, out);
        return;
    };
    for (line, col, key) in money_numbers(fm, 2) {
        out.push(Diag::at(
            file,
            (line, col),
            Code::FrontmatterMoney,
            format!("`{key}` is written as a number"),
        ));
    }
    prose::check_markup(file, body, body_line, out);
    let note = Note {
        file,
        frontmatter: fm,
        frontmatter_line: 2,
        kind: note_type(fm),
        body,
        body_line,
    };
    if types.is_empty() {
        return;
    }
    if let Some(t) = types.iter().find(|t| Some(t.name()) == note.kind) {
        t.check(&note, out);
    } else if let Err(e) = frontmatter::parse(fm) {
        // The `type` line cannot be trusted when the block is not readable.
        out.push(Diag::at(
            file,
            (e.pos.line.saturating_add(1), e.pos.column),
            Code::FrontmatterSyntax,
            e.message,
        ));
    } else {
        let names: Vec<&str> = types.iter().map(|t| t.name()).collect();
        let line = fm
            .lines()
            .position(|l| l.starts_with("type:"))
            .map_or(1, |n| n.saturating_add(2));
        out.push(Diag::at(
            file,
            (line, 1),
            Code::UnknownNoteType,
            format!(
                "note type `{}` is not defined; the types are {}",
                note.kind.unwrap_or("(none)"),
                names.join(", ")
            ),
        ));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn type_and_id() {
        assert_eq!(
            note_type("status: draft\ntype: \"pattern\"\n"),
            Some("pattern")
        );
        assert_eq!(note_type("status: draft\n"), None);
        assert_eq!(note_id("kb/patterns/row-lock.md"), "row-lock");
        assert_eq!(note_id("kb/fits/a--b.MD"), "a--b");
        assert_eq!(registry().len(), 7);
    }

    #[test]
    fn money_as_number() {
        let fm = "amount: { minor: 12000, currency: EUR }\nfee_amount: 1.50\nok: { minor: \"12000\" }\ncount: 3\n";
        let got = money_numbers(fm, 2);
        assert_eq!(
            got,
            vec![(2, 11, "minor".to_owned()), (3, 1, "fee_amount".to_owned())]
        );
    }
}
