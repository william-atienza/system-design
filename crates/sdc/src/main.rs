//! `sdc`: the content compiler. `check` validates every lesson, guide and note (P0-19, P0-34,
//! P0-70); `build` compiles guides (P0-70), and lessons with their default traces (P0-20); `graph` and
//! `parity` arrive with P0-36 and the lab tasks.
#![forbid(unsafe_code)]

mod build;
mod check;
mod cli;
mod day;
mod diag;
mod graph;
mod tree;

use std::io::Write as _;
use std::process::ExitCode;

fn write_out(text: &str) {
    // A closed pipe is not worth a panic; the exit code still reports the result.
    let _ = std::io::stdout().write_all(text.as_bytes());
}

fn warn(warnings: &[check::Warning]) {
    for w in warnings {
        eprintln!("{}:{}: warning: {}", w.file, w.line, w.message);
    }
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match cli::parse(&args) {
        Ok(cli::Command::Check {
            root,
            format,
            today,
        }) => {
            let (diags, content) =
                check::run_with_content(&root, &today.unwrap_or_else(day::today));
            warn(&content.warnings);
            write_out(&diag::render(&diags, format));
            if diags.is_empty() {
                if format == diag::Format::Human {
                    eprintln!("sdc check: no problems");
                }
                ExitCode::SUCCESS
            } else {
                eprintln!("sdc check: {} problem(s)", diags.len());
                ExitCode::FAILURE
            }
        }
        Ok(cli::Command::Build { root, out, today }) => {
            let out = out.unwrap_or_else(|| root.join(build::DEFAULT_OUT));
            match build::run(&root, &out, &today.unwrap_or_else(day::today)) {
                Ok(built) => {
                    warn(&built.warnings);
                    for s in &built.sizes {
                        eprintln!(
                            "sdc build: lesson {}: {} bytes, about {} gzipped (budget {})",
                            s.lesson,
                            s.raw,
                            s.gzip,
                            build::emit::LESSON_BUDGET_BYTES
                        );
                    }
                    eprintln!(
                        "sdc build: {} lesson(s) and {} guide(s) compiled, {} file(s) written",
                        built.sizes.len(),
                        built.guides,
                        built.files.len()
                    );
                    ExitCode::SUCCESS
                }
                Err(build::Error::Check(diags)) => {
                    write_out(&diag::render(&diags, diag::Format::Human));
                    eprintln!("sdc build: stopped, {} problem(s) found", diags.len());
                    ExitCode::FAILURE
                }
                Err(build::Error::Write(path, e)) => {
                    eprintln!("sdc build: cannot write {}: {}", path.display(), e.kind());
                    ExitCode::FAILURE
                }
            }
        }
        Ok(cli::Command::Graph {
            root,
            out,
            check_only,
            today,
        }) => run_graph(&root, out, check_only, today),
        Ok(cli::Command::Stub(name)) => {
            eprintln!("sdc {name}: not implemented yet (stub from P0-01)");
            ExitCode::SUCCESS
        }
        Ok(cli::Command::Help) => {
            write_out(cli::USAGE);
            ExitCode::SUCCESS
        }
        Err(e) => {
            eprintln!("sdc: {e}\n\n{}", cli::USAGE);
            ExitCode::from(2)
        }
    }
}

/// `sdc graph`: check, and unless `--check`, write `graph.json` and `fit-matrix.json`.
fn run_graph(
    root: &std::path::Path,
    out: Option<std::path::PathBuf>,
    check_only: bool,
    today: Option<String>,
) -> ExitCode {
    let today = today.unwrap_or_else(day::today);
    match graph::run(root, &today) {
        Ok(done) => {
            warn(&done.warnings);
            if !check_only {
                let out = out.unwrap_or_else(|| root.join(build::DEFAULT_OUT));
                let files = [
                    ("graph.json", &done.graph),
                    ("fit-matrix.json", &done.matrix),
                ];
                for (name, text) in files {
                    let path = out.join(name);
                    let result =
                        std::fs::create_dir_all(&out).and_then(|()| std::fs::write(&path, text));
                    if let Err(e) = result {
                        eprintln!("sdc graph: cannot write {}: {}", path.display(), e.kind());
                        return ExitCode::FAILURE;
                    }
                }
            }
            eprintln!(
                "sdc graph: {} note(s) read, {} warning(s), no problems",
                done.notes,
                done.warnings.len()
            );
            ExitCode::SUCCESS
        }
        Err(diags) => {
            write_out(&diag::render(&diags, diag::Format::Human));
            eprintln!("sdc graph: {} problem(s)", diags.len());
            ExitCode::FAILURE
        }
    }
}
