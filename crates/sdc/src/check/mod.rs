//! `sdc check`: validates every lesson under `lessons/`, every guide under `guides/` and every
//! note under `kb/`.
//!
//! Content is untrusted data. Files are read only from directory listings under the root
//! (no path from content is ever opened), symbolic links are refused (the top-level `lessons/`
//! and `kb/` folders included), every path must stay under the canonical root, folders are
//! walked to a bounded depth and entry budget, and each file is read through a size bound. Diagnostics are sorted, so
//! the output is the same bytes for the same tree.

pub(crate) mod app_age;
pub(crate) mod card;
pub(crate) mod clouds;
mod content;
mod fields;
mod guide;
mod inspect;
mod lesson;
mod notes;
mod prose;
mod run_values;
mod scene;
mod secrets;

pub use guide::Loaded as LoadedGuide;
pub use lesson::Loaded as LoadedLesson;
pub(crate) use prose::options as prose_options;

use std::path::Path;

use lesson_schema::Clouds;

use crate::diag::{Code, Diag};

/// A problem that does not stop a check or a build: a review or a source check that is too old.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub struct Warning {
    /// The file.
    pub file: String,
    /// The line, from 1.
    pub line: usize,
    /// What is wrong.
    pub message: String,
}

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

/// The text for an I/O error: its kind only, so the bytes are the same on every platform.
fn io_text(e: &std::io::Error) -> String {
    e.kind().to_string()
}

/// Whether the top-level folder `name` (`lessons`, `guides` or `kb`) exists under `root` as a real
/// folder. A symbolic link there is reported (SDC003) and not followed.
pub(crate) fn top_dir(root: &Path, name: &str, out: &mut Vec<Diag>) -> bool {
    match std::fs::symlink_metadata(root.join(name)) {
        Ok(m) if m.file_type().is_symlink() => {
            out.push(Diag::file(
                name,
                Code::UnsafePath,
                "symbolic links are not allowed in content: this folder is a link",
            ));
            false
        }
        Ok(m) => m.is_dir(),
        Err(_) => false,
    }
}

/// Whether `path` resolves to a place under `root` (already canonical). Checked before every
/// folder is listed and every file is opened, so nothing outside the root is ever read.
fn inside(root: &Path, path: &Path) -> bool {
    std::fs::canonicalize(path).is_ok_and(|p| p.starts_with(root))
}

/// Lists `rel` under `root`, sorted by name. Hidden entries (a leading `.`, such as
/// `.obsidian/`) are skipped, after they are counted against the entry budget; symbolic links
/// and names that are not UTF-8 are reported.
pub(crate) fn list_dir(
    root: &Path,
    rel: &str,
    budget: &mut usize,
    out: &mut Vec<Diag>,
) -> Vec<Entry> {
    let dir = root.join(rel);
    let is_link = std::fs::symlink_metadata(&dir).map_or(true, |m| m.file_type().is_symlink());
    if is_link || !inside(root, &dir) {
        out.push(Diag::file(
            rel,
            Code::UnsafePath,
            "symbolic links are not allowed in content, and nothing outside the root is read",
        ));
        return Vec::new();
    }
    let read = match std::fs::read_dir(&dir) {
        Ok(r) => r,
        Err(e) => {
            out.push(Diag::file(
                rel,
                Code::Unreadable,
                format!("cannot list `{rel}`: {}", io_text(&e)),
            ));
            return Vec::new();
        }
    };
    let mut entries = Vec::new();
    for item in read.flatten() {
        if *budget == 0 {
            out.push(Diag::file(
                rel,
                Code::UnsafePath,
                format!("more than {MAX_ENTRIES} files: stopped reading"),
            ));
            break;
        }
        *budget = budget.saturating_sub(1);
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
                format!("cannot read: {}", io_text(&e)),
            )),
        }
    }
    entries.sort_by(|a, b| a.name.cmp(&b.name));
    entries
}

/// Whether the opened file is the one `lstat` saw: same device and inode, so a link swapped
/// in between is not followed.
#[cfg(unix)]
fn same_file(before: &std::fs::Metadata, after: &std::fs::Metadata) -> bool {
    use std::os::unix::fs::MetadataExt as _;
    before.dev() == after.dev() && before.ino() == after.ino()
}

#[cfg(not(unix))]
fn same_file(_: &std::fs::Metadata, _: &std::fs::Metadata) -> bool {
    true
}

/// Reads `rel` under `root` as UTF-8 text, within the size limit. The path must be a regular
/// file (not a link, folder, FIFO or device) under the root, both before and after opening,
/// and at most `MAX_FILE_BYTES + 1` bytes are ever read.
pub(crate) fn read(root: &Path, rel: &str, out: &mut Vec<Diag>) -> Option<String> {
    use std::io::Read as _;
    let path = root.join(rel);
    let too_large = |out: &mut Vec<Diag>, len: u64| {
        out.push(Diag::file(
            rel,
            Code::TooLarge,
            format!("the file has {len} bytes or more; the limit is {MAX_FILE_BYTES}"),
        ));
    };
    let unreadable = |out: &mut Vec<Diag>, why: String| {
        out.push(Diag::file(
            rel,
            Code::Unreadable,
            format!("cannot read: {why}"),
        ));
    };
    let before = match std::fs::symlink_metadata(&path) {
        Ok(m) if m.file_type().is_symlink() || !inside(root, &path) => {
            out.push(Diag::file(
                rel,
                Code::UnsafePath,
                "symbolic links are not allowed in content",
            ));
            return None;
        }
        Ok(m) if !m.is_file() => {
            unreadable(out, "not a regular file".to_owned());
            return None;
        }
        Ok(m) if m.len() > MAX_FILE_BYTES => {
            too_large(out, m.len());
            return None;
        }
        Ok(m) => m,
        Err(e) => {
            unreadable(out, io_text(&e));
            return None;
        }
    };
    let file = match std::fs::File::open(&path) {
        Ok(f) => f,
        Err(e) => {
            unreadable(out, io_text(&e));
            return None;
        }
    };
    match file.metadata() {
        Ok(m) if m.is_file() && same_file(&before, &m) => {}
        Ok(_) => {
            out.push(Diag::file(
                rel,
                Code::UnsafePath,
                "the file changed while it was opened",
            ));
            return None;
        }
        Err(e) => {
            unreadable(out, io_text(&e));
            return None;
        }
    }
    let mut bytes = Vec::new();
    if let Err(e) = file
        .take(MAX_FILE_BYTES.saturating_add(1))
        .read_to_end(&mut bytes)
    {
        unreadable(out, io_text(&e));
        return None;
    }
    if u64::try_from(bytes.len()).map_or(true, |n| n > MAX_FILE_BYTES) {
        too_large(out, MAX_FILE_BYTES.saturating_add(1));
        return None;
    }
    let text = String::from_utf8(bytes).ok();
    if text.is_none() {
        out.push(Diag::file(
            rel,
            Code::Unreadable,
            "cannot read as UTF-8 text",
        ));
    }
    text
}

/// Runs every check under `root` and returns the diagnostics, sorted and without duplicates.
/// The root is made canonical once; every folder listed and file opened must stay under it.
/// `today` is `YYYY-MM-DD`, for the age of the cloud rows.
pub fn run(root: &Path, today: &str) -> Vec<Diag> {
    run_with_content(root, today).0
}

/// What `sdc build` compiles: the guides and lessons that have the right shape. Only
/// meaningful when no diagnostic was reported.
#[derive(Default)]
pub struct Content {
    /// Guides, in folder order.
    pub guides: Vec<LoadedGuide>,
    /// Lessons, in folder order.
    pub lessons: Vec<LoadedLesson>,
    /// `lessons/clouds.toml`, when the tree has one (ADR-017).
    pub clouds: Option<Clouds>,
    /// Problems that do not stop a build.
    pub warnings: Vec<Warning>,
}

/// [`run`], and the content that has the right shape, for `sdc build` to compile.
pub fn run_with_content(root: &Path, today: &str) -> (Vec<Diag>, Content) {
    let mut out = Vec::new();
    let root = match std::fs::canonicalize(root) {
        Ok(r) => r,
        Err(e) => {
            out.push(Diag::file(
                ".",
                Code::Unreadable,
                format!("cannot open the root folder: {}", io_text(&e)),
            ));
            return (out, Content::default());
        }
    };
    let mut budget = MAX_ENTRIES;
    let lessons = lesson::check_all(&root, &mut budget, &mut out);
    let mut warnings = Vec::new();
    let clouds = clouds::check(&root, &lessons, today, &mut out, &mut warnings);
    let guides = guide::check_all(&root, &mut budget, &mut out);
    notes::check_all(&root, &mut budget, &mut out);
    out.sort();
    out.dedup();
    (
        out,
        Content {
            guides,
            lessons,
            clouds,
            warnings,
        },
    )
}
