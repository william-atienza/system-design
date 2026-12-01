//! `sdc build`: compiles content into what the site reads.
//!
//! Guides are compiled here (P0-70): one `guides/<id>/guide.json` per guide, and nothing else,
//! because a guide has no scenario and no trace. Lessons and default traces arrive with P0-20,
//! which adds its own module beside [`guide`] and keeps this entry point.
//!
//! `build` runs every check first and stops on any problem. Output is deterministic: sorted
//! keys, no timestamps and no absolute paths, so two builds of one tree give identical bytes.

pub mod guide;

use std::path::{Path, PathBuf};

use crate::check;
use crate::diag::Diag;

/// Where the compiled files go, under the root, when `--out` is not given.
pub const DEFAULT_OUT: &str = "target/sdc";

/// Why a build stopped.
#[derive(Debug)]
pub enum Error {
    /// `sdc check` found problems; nothing was written.
    Check(Vec<Diag>),
    /// A file could not be written.
    Write(PathBuf, std::io::Error),
}

/// Checks the tree under `root`, then writes the compiled guides under `out`. Returns the
/// files written, relative to `out`, in order.
///
/// # Errors
///
/// [`Error::Check`] when any check fails, [`Error::Write`] when a file cannot be written.
pub fn run(root: &Path, out: &Path) -> Result<Vec<String>, Error> {
    let (diags, guides) = check::run_with_guides(root);
    if !diags.is_empty() {
        return Err(Error::Check(diags));
    }
    let mut written = Vec::new();
    for g in &guides {
        let rel = format!("guides/{}/guide.json", g.guide.id);
        let path = out.join(&rel);
        let text = guide::render(g);
        let result = path
            .parent()
            .map_or(Ok(()), std::fs::create_dir_all)
            .and_then(|()| std::fs::write(&path, text));
        if let Err(e) = result {
            return Err(Error::Write(path, e));
        }
        written.push(rel);
    }
    Ok(written)
}
