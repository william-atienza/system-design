//! `sdc build`: compiles content into what the site reads.
//!
//! Guides (P0-70) become one `guides/<id>/guide.json` each. Lessons (P0-20) are run natively:
//! every authored scenario goes through `sim-models` with its declared faults and seed, every
//! step's marker must exist in the trace of the scenario its part plays ([`bind`]), and the
//! build writes `lessons/<id>/lesson.json` and one default trace per scenario, `traces/<id>/<scenario>.json`,
//! so the player works without WASM. The layout is documented in `docs/sdc-errors.md`.
//!
//! `build` runs every check first and stops on any problem; it writes nothing unless the whole
//! tree compiles. Output is deterministic: sorted keys, no timestamps and no absolute paths, so
//! two builds of one tree give identical bytes. `sdc` renders no SVG and builds no search index.

pub mod bind;
pub mod cloud;
pub mod emit;
#[cfg(test)]
mod emit_examples;
pub mod guide;
pub mod run;

use std::path::{Path, PathBuf};

use lesson_schema::{Cloud, Clouds};
use sim_core::Trace;

use crate::check::{self, LoadedLesson, Warning};
use crate::diag::{Code, Diag};
use crate::tree;

/// Where the compiled files go, under the root, when `--out` is not given.
pub const DEFAULT_OUT: &str = "target/sdc";

/// Why a build stopped.
#[derive(Debug)]
pub enum Error {
    /// `sdc check` or the compile found problems; nothing was written.
    Check(Vec<Diag>),
    /// A file could not be written.
    Write(PathBuf, std::io::Error),
}

/// The size of one lesson's data.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Size {
    /// The lesson id.
    pub lesson: String,
    /// Bytes of `lesson.json`.
    pub raw: usize,
    /// Gzipped bytes of `lesson.json` (see [`emit::gzip_size`]).
    pub gzip: usize,
}

/// What a build wrote.
#[derive(Debug, Default)]
pub struct Built {
    /// The files written, relative to the output folder, in order.
    pub files: Vec<String>,
    /// How many guides were compiled.
    pub guides: usize,
    /// The data size of each lesson.
    pub sizes: Vec<Size>,
    /// Problems that did not stop the build.
    pub warnings: Vec<Warning>,
}

/// One compiled lesson: its files, ready to write.
struct Compiled {
    files: Vec<(String, String)>,
    size: Size,
}

/// Runs and binds one lesson. Problems go to `diags`; the files are returned when none did.
/// With `clouds`, one more file for each cloud (ADR-017).
fn compile_lesson(
    loaded: &LoadedLesson,
    clouds: Option<(&Clouds, &str)>,
    diags: &mut Vec<Diag>,
) -> Option<Compiled> {
    let lesson = &loaded.lesson;
    let toml = format!("{}/lesson.toml", loaded.dir);
    let before = diags.len();
    for (_, file, text) in &loaded.prose {
        for p in &tree::parse(text).problems {
            diags.push(Diag::at(
                file,
                (p.line, p.column),
                Code::LessonMarkdown,
                format!("{} has no place in a lesson", p.what),
            ));
        }
    }
    let mut traces: Vec<(&str, Trace)> = Vec::new();
    for s in &lesson.scenarios {
        let at = format!("lesson `{}`, scenario `{}`", lesson.id, s.id);
        match run::scenario(s) {
            Ok(r) => traces.push((s.id.as_str(), r.trace)),
            Err(run::Failure::UnknownModel(m)) => diags.push(Diag::file(
                &toml,
                Code::UnknownModel,
                format!("{at}: no model `{m}` is built in"),
            )),
            Err(run::Failure::Run(e)) => diags.push(Diag::file(
                &toml,
                Code::RunFailed,
                format!("{at}: the run failed: {e}"),
            )),
            Err(run::Failure::UnmatchedFault(f)) => diags.push(Diag::file(
                &toml,
                Code::FaultNoEffect,
                format!("{at}: fault `{f}` took no effect in the run"),
            )),
        }
    }
    let refs: Vec<(&str, &Trace)> = traces.iter().map(|(id, t)| (*id, t)).collect();
    // A scenario that did not run has no trace to bind; its own diagnostic is enough.
    diags.extend(bind::check(&toml, lesson, &refs));
    let id = lesson.id.as_str();
    let mut files = Vec::new();
    let mut trace_files = Vec::new();
    for (scenario, trace) in &traces {
        let rel = format!("traces/{id}/{scenario}.json");
        files.push((rel.clone(), emit::trace_json(trace)));
        trace_files.push(((*scenario).to_owned(), rel));
    }
    let ages = check::app_age::ages(lesson, |scenario| {
        let (_, rel) = trace_files.iter().find(|(id, _)| id == scenario)?;
        let (_, text) = files.iter().find(|(file, _)| file == rel)?;
        Some(text.as_str())
    });
    let text = emit::lesson_json(loaded, &trace_files, &ages);
    let size = Size {
        lesson: id.to_owned(),
        raw: text.len(),
        gzip: emit::gzip_size(text.as_bytes()),
    };
    if emit::over_budget(size.gzip) {
        diags.push(Diag::file(
            &toml,
            Code::LessonBudget,
            format!(
                "lesson `{id}` has about {} bytes of data gzipped ({} raw); the budget is {}",
                size.gzip,
                size.raw,
                emit::LESSON_BUDGET_BYTES
            ),
        ));
    }
    if let Some((clouds, today)) = clouds {
        for c in Cloud::ALL {
            let view = cloud::cloud_json(&text, lesson, clouds, *c, today);
            let gzip = emit::gzip_size(view.as_bytes());
            if emit::over_budget(gzip) {
                diags.push(Diag::file(
                    check::clouds::FILE,
                    Code::LessonBudget,
                    format!(
                        "lesson `{id}` on `{c}` has about {gzip} bytes of data gzipped; the budget is {}",
                        emit::LESSON_BUDGET_BYTES
                    ),
                ));
            }
            files.push((format!("lessons/{id}/{c}.json"), view));
        }
    }
    files.insert(0, (format!("lessons/{id}/lesson.json"), text));
    (diags.len() == before).then_some(Compiled { files, size })
}

fn write(out: &Path, rel: &str, text: &str) -> Result<(), Error> {
    let path = out.join(rel);
    // Never write through a symbolic link: the output folder and every folder below it that
    // already exists must be real folders.
    let mut at = out.to_path_buf();
    let below = path.strip_prefix(out).unwrap_or(&path);
    for part in std::iter::once(None).chain(below.components().map(Some)) {
        if let Some(c) = part {
            at.push(c);
        }
        if std::fs::symlink_metadata(&at).is_ok_and(|m| m.file_type().is_symlink()) {
            let e = std::io::Error::new(std::io::ErrorKind::InvalidInput, "symbolic link");
            return Err(Error::Write(at, e));
        }
    }
    path.parent()
        .map_or(Ok(()), std::fs::create_dir_all)
        .and_then(|()| std::fs::write(&path, text))
        .map_err(|e| Error::Write(path, e))
}

/// Checks the tree under `root`, runs and binds every lesson, then writes the compiled files
/// under `out`. `today` is `YYYY-MM-DD`: a cloud row whose check is too old on that day gives the
/// General names (ADR-017 rule 9), so the same tree and the same day give the same bytes.
///
/// # Errors
///
/// [`Error::Check`] when any check or compile step fails, [`Error::Write`] when a file cannot
/// be written.
pub fn run(root: &Path, out: &Path, today: &str) -> Result<Built, Error> {
    let (mut diags, content) = check::run_with_content(root, today);
    if !diags.is_empty() {
        return Err(Error::Check(diags));
    }
    let clouds = content.clouds.as_ref().map(|c| (c, today));
    let mut compiled = Vec::new();
    for l in &content.lessons {
        compiled.extend(compile_lesson(l, clouds, &mut diags));
    }
    if !diags.is_empty() {
        diags.sort();
        diags.dedup();
        return Err(Error::Check(diags));
    }
    let mut built = Built {
        warnings: content.warnings,
        ..Built::default()
    };
    for g in &content.guides {
        let rel = format!("guides/{}/guide.json", g.guide.id);
        write(out, &rel, &guide::render(g))?;
        built.files.push(rel);
        built.guides = built.guides.saturating_add(1);
    }
    for c in compiled {
        for (rel, text) in c.files {
            write(out, &rel, &text)?;
            built.files.push(rel);
        }
        built.sizes.push(c.size);
    }
    Ok(built)
}
