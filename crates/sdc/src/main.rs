//! `sdc`: the content compiler. `check` validates every lesson, guide and note (P0-19, P0-34,
//! P0-70); `build` compiles guides (P0-70) and, with P0-20, lessons and traces; `graph` and
//! `parity` arrive with P0-36 and the lab tasks.
#![forbid(unsafe_code)]

mod build;
mod check;
mod cli;
mod diag;
mod tree;

use std::io::Write as _;
use std::process::ExitCode;

fn write_out(text: &str) {
    // A closed pipe is not worth a panic; the exit code still reports the result.
    let _ = std::io::stdout().write_all(text.as_bytes());
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match cli::parse(&args) {
        Ok(cli::Command::Check { root, format }) => {
            let diags = check::run(&root);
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
        Ok(cli::Command::Build { root, out }) => {
            let out = out.unwrap_or_else(|| root.join(build::DEFAULT_OUT));
            match build::run(&root, &out) {
                Ok(written) => {
                    eprintln!(
                        "sdc build: {} guide(s) compiled; lessons and traces are not compiled yet (P0-20)",
                        written.len()
                    );
                    ExitCode::SUCCESS
                }
                Err(build::Error::Check(diags)) => {
                    write_out(&diag::render(&diags, diag::Format::Human));
                    eprintln!(
                        "sdc build: stopped, sdc check found {} problem(s)",
                        diags.len()
                    );
                    ExitCode::FAILURE
                }
                Err(build::Error::Write(path, e)) => {
                    eprintln!("sdc build: cannot write {}: {}", path.display(), e.kind());
                    ExitCode::FAILURE
                }
            }
        }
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
