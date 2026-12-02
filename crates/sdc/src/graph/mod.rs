//! `sdc graph`: the canonical typed graph and the fit matrices (P0-36, ADR-004).
//!
//! Input is the frontmatter of the notes under `kb/`, nothing else: body links, Graphify output
//! and any inferred data are never read. `graph --check` runs every check and writes nothing;
//! `graph` also writes `graph.json` and `fit-matrix.json` under the output folder. Output is
//! deterministic, so two runs on one tree give identical bytes. Only notes whose status is not
//! `draft` are emitted; draft notes are checked all the same.

mod check;
mod emit;
mod load;
mod matrix;
mod resolve;

use std::path::Path;

pub use check::Warning;

use crate::check as content;
use crate::diag::Diag;

/// The compiled graph files, as text.
pub struct Outcome {
    /// `graph.json`.
    pub graph: String,
    /// `fit-matrix.json`.
    pub matrix: String,
    /// Problems that do not stop the build.
    pub warnings: Vec<Warning>,
    /// How many notes were read.
    pub notes: usize,
}

/// Checks the content under `root`, then builds the graph. `today` is `YYYY-MM-DD`; a fit
/// reviewed twelve months or more before it is reported as a warning.
///
/// # Errors
///
/// The diagnostics, sorted, when any content check or graph check fails.
pub fn run(root: &Path, today: &str) -> Result<Outcome, Vec<Diag>> {
    let mut diags = content::run(root);
    if !diags.is_empty() {
        return Err(diags);
    }
    let Ok(root) = std::fs::canonicalize(root) else {
        return Err(diags);
    };
    let notes = load::notes(&root, &mut diags);
    let count = notes.len();
    let vault = resolve::resolve(notes, &mut diags);
    let mut warnings = Vec::new();
    let stale = check::cutoff(today).unwrap_or_default();
    check::run(&vault, &stale, &mut diags, &mut warnings);
    if !diags.is_empty() {
        diags.sort();
        diags.dedup();
        return Err(diags);
    }
    let graph = emit::pretty(&emit::graph(&vault, &mut warnings));
    let matrix = emit::pretty(&matrix::fit_matrix(&vault));
    warnings.sort();
    warnings.dedup();
    Ok(Outcome {
        graph,
        matrix,
        warnings,
        notes: count,
    })
}

/// Today's date, `YYYY-MM-DD`, from the system clock. Only the staleness warning reads it;
/// the output files never do.
#[must_use]
#[expect(
    clippy::arithmetic_side_effects,
    reason = "calendar arithmetic on values bounded by the seconds of a u64 clock: no overflow"
)]
pub fn today() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs());
    // Days since 1970-01-01 to a civil date (proleptic Gregorian), after Howard Hinnant.
    let z = i64::try_from(secs / 86_400)
        .unwrap_or(0)
        .saturating_add(719_468);
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!("{year:04}-{month:02}-{day:02}")
}
