//! Reads the vault for `sdc graph`: frontmatter only. The Markdown body is never read, so a
//! link in the body can never become an edge (ADR-004 rule 2).

use std::path::Path;

use lesson_schema::frontmatter;
use lesson_schema::{Note, parse_note};

use crate::check::{MAX_DEPTH, is_markdown, list_dir, read};
use crate::diag::Diag;

/// One note: where it is, its frontmatter text for line lookups, and the checked note.
pub struct Loaded {
    /// The file, relative to the root.
    pub file: String,
    /// The frontmatter text; its first line is line 2 of the file.
    pub frontmatter: String,
    /// The checked frontmatter.
    pub note: Note,
}

impl Loaded {
    /// The line of the `[[target]]` link written under `key`, or the line of `key` itself, or
    /// line 1. Frontmatter starts on line 2.
    pub fn line_of(&self, key: &str, target: &str) -> usize {
        let wanted = format!("[[{target}]]");
        let mut current = "";
        let mut key_line = None;
        for (n, line) in self.frontmatter.lines().enumerate() {
            let at = n.saturating_add(2);
            if !line.starts_with([' ', '-']) {
                current = line.split(':').next().unwrap_or("");
                if current == key {
                    key_line.get_or_insert(at);
                }
            }
            if current == key && line.contains(&wanted) {
                return at;
            }
        }
        key_line.unwrap_or(1)
    }
}

/// Every note under `kb/`, sorted by id. A note that does not parse is skipped: `sdc check`
/// reports it, and the graph command stops on any check problem before it gets here.
pub fn notes(root: &Path, out: &mut Vec<Diag>) -> Vec<Loaded> {
    let mut budget = crate::check::MAX_ENTRIES;
    let mut found = Vec::new();
    let mut stack = vec![("kb".to_owned(), 0usize)];
    while let Some((dir, depth)) = stack.pop() {
        for e in list_dir(root, &dir, &mut budget, out) {
            let rel = format!("{dir}/{}", e.name);
            if e.is_dir {
                if depth < MAX_DEPTH {
                    stack.push((rel, depth.saturating_add(1)));
                }
            } else if is_markdown(&e.name)
                && e.name != "README.md"
                && let Some(src) = read(root, &rel, out)
                && let Some(note) = load(&rel, &src)
            {
                found.push(note);
            }
        }
    }
    found.sort_by(|a, b| a.note.id.cmp(&b.note.id));
    found
}

fn load(file: &str, src: &str) -> Option<Loaded> {
    let src = src.strip_prefix('\u{feff}').unwrap_or(src);
    let (fm, _, _) = frontmatter::split(src)?;
    let name = file.rsplit('/').next().unwrap_or(file);
    let id = name.rfind('.').and_then(|i| name.get(..i)).unwrap_or(name);
    let note = parse_note(id, fm).ok()?;
    Some(Loaded {
        file: file.to_owned(),
        frontmatter: fm.to_owned(),
        note,
    })
}
