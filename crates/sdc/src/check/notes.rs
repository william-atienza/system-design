//! Note checks for the `kb/` vault: a closed YAML frontmatter block, no money written as a
//! number, and the shared Markdown rules on the body.
//!
//! Note types (P0-34) plug in through [`NoteType`] and [`registry`]: each type gets the raw
//! frontmatter and body of the notes whose `type:` names it, and adds its own diagnostics. The
//! CLI and the walk stay as they are when types are added.

use std::path::Path;

use super::{MAX_DEPTH, list_dir, prose, read};
use crate::diag::{Code, Diag};

/// Longest frontmatter block, in lines.
const MAX_FRONTMATTER_LINES: usize = 200;

/// A note as `sdc check` hands it to a note type.
#[expect(dead_code, reason = "the note types from P0-34 read these fields")]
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
    pub body: &'a str,
    /// The line of the first body line.
    pub body_line: usize,
}

/// A note type's own checks. P0-34 implements one per type and lists it in [`registry`].
pub trait NoteType {
    /// The `type:` value this type handles, such as `technology`.
    fn name(&self) -> &'static str;
    /// Adds diagnostics for one note of this type.
    fn check(&self, note: &Note<'_>, out: &mut Vec<Diag>);
}

/// The registered note types. Empty until P0-34; while it is empty, any `type` is accepted.
fn registry() -> Vec<Box<dyn NoteType>> {
    Vec::new()
}

/// Walks `kb/` and checks every Markdown note except `README.md` files.
pub(super) fn check_all(root: &Path, budget: &mut usize, out: &mut Vec<Diag>) {
    if !super::top_dir(root, "kb", out) {
        return;
    }
    let types = registry();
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
            }
        }
    }
}

/// Splits a note into frontmatter and body: `(frontmatter, body, body_line)`.
fn split(src: &str) -> Option<(&str, &str, usize)> {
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
    let Some((fm, body, body_line)) = split(src) else {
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
    match types.iter().find(|t| Some(t.name()) == note.kind) {
        Some(t) => t.check(&note, out),
        None => out.push(Diag::file(
            file,
            Code::UnknownNoteType,
            format!(
                "note type `{}` is not defined",
                note.kind.unwrap_or("(none)")
            ),
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn frontmatter_split() {
        let (fm, body, line) = split("---\ntype: pattern\n---\n# Title\n").unwrap();
        assert_eq!(fm, "type: pattern\n");
        assert_eq!(body, "# Title\n");
        assert_eq!(line, 4);
        assert_eq!(note_type(fm), Some("pattern"));
        assert!(split("# no frontmatter\n").is_none());
        assert!(split("---\ntype: x\n").is_none());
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
