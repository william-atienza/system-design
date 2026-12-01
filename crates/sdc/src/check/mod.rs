//! `sdc check`: validates every lesson under `lessons/` and every note under `kb/`.
//!
//! Content is untrusted data. Files are read only from directory listings under the root
//! (no path from content is ever opened), symbolic links are refused, folders are walked to a
//! bounded depth, and each file is size-checked before it is read. Diagnostics are sorted, so
//! the output is the same bytes for the same tree.

mod lesson;
mod notes;
mod prose;

use std::path::Path;

use crate::diag::{Code, Diag};

/// Largest content file read, in bytes.
pub const MAX_FILE_BYTES: u64 = 256 * 1024;
/// Deepest folder walked under `kb/`, counted from `kb/` itself.
pub const MAX_DEPTH: usize = 8;
/// Most entries listed in one walk; a larger tree is reported, not read.
pub const MAX_ENTRIES: usize = 20_000;

/// Whether a file name ends in `.md`, in any case.
pub(crate) fn is_markdown(name: &str) -> bool {
    Path::new(name)
        .extension()
        .is_some_and(|e| e.eq_ignore_ascii_case("md"))
}

/// One directory entry: its name and whether it is a folder.
pub(crate) struct Entry {
    pub name: String,
    pub is_dir: bool,
}

/// Lists `rel` under `root`, sorted by name. Hidden entries (a leading `.`, such as
/// `.obsidian/`) are skipped; symbolic links and names that are not UTF-8 are reported.
pub(crate) fn list_dir(
    root: &Path,
    rel: &str,
    budget: &mut usize,
    out: &mut Vec<Diag>,
) -> Vec<Entry> {
    let Ok(read) = std::fs::read_dir(root.join(rel)) else {
        out.push(Diag::file(
            rel,
            Code::Unreadable,
            format!("cannot list `{rel}`"),
        ));
        return Vec::new();
    };
    let mut entries = Vec::new();
    for item in read.flatten() {
        let Some(name) = item.file_name().to_str().map(str::to_owned) else {
            out.push(Diag::file(
                rel,
                Code::UnsafePath,
                "a file name in this folder is not UTF-8",
            ));
            continue;
        };
        if name.starts_with('.') {
            continue;
        }
        if *budget == 0 {
            out.push(Diag::file(
                rel,
                Code::UnsafePath,
                format!("more than {MAX_ENTRIES} files: stopped reading"),
            ));
            break;
        }
        *budget = budget.saturating_sub(1);
        let path = format!("{rel}/{name}");
        match item.file_type() {
            Ok(t) if t.is_symlink() => {
                out.push(Diag::file(
                    &path,
                    Code::UnsafePath,
                    "symbolic links are not allowed in content",
                ));
            }
            Ok(t) => entries.push(Entry {
                name,
                is_dir: t.is_dir(),
            }),
            Err(e) => out.push(Diag::file(
                &path,
                Code::Unreadable,
                format!("cannot read: {e}"),
            )),
        }
    }
    entries.sort_by(|a, b| a.name.cmp(&b.name));
    entries
}

/// Reads `rel` under `root` as UTF-8 text, within the size limit.
pub(crate) fn read(root: &Path, rel: &str, out: &mut Vec<Diag>) -> Option<String> {
    let path = root.join(rel);
    match std::fs::symlink_metadata(&path) {
        Ok(m) if m.file_type().is_symlink() => {
            out.push(Diag::file(
                rel,
                Code::UnsafePath,
                "symbolic links are not allowed in content",
            ));
            return None;
        }
        Ok(m) if m.len() > MAX_FILE_BYTES => {
            out.push(Diag::file(
                rel,
                Code::TooLarge,
                format!(
                    "the file has {} bytes; the limit is {MAX_FILE_BYTES}",
                    m.len()
                ),
            ));
            return None;
        }
        Ok(_) => {}
        Err(e) => {
            out.push(Diag::file(
                rel,
                Code::Unreadable,
                format!("cannot read: {e}"),
            ));
            return None;
        }
    }
    match std::fs::read_to_string(&path) {
        Ok(s) => Some(s),
        Err(e) => {
            out.push(Diag::file(
                rel,
                Code::Unreadable,
                format!("cannot read as UTF-8 text: {e}"),
            ));
            None
        }
    }
}

/// Runs every check under `root` and returns the diagnostics, sorted and without duplicates.
pub fn run(root: &Path) -> Vec<Diag> {
    let mut out = Vec::new();
    let mut budget = MAX_ENTRIES;
    lesson::check_all(root, &mut budget, &mut out);
    notes::check_all(root, &mut budget, &mut out);
    out.sort();
    out.dedup();
    out
}
