//! Command-line arguments. Hand-written: four subcommands and three flags need no parser crate.

use std::path::PathBuf;

use crate::diag::Format;

/// What to run.
#[derive(Debug, PartialEq, Eq)]
pub enum Command {
    /// `sdc check [--root <dir>] [--format human|json] [--today <date>]`.
    Check {
        /// The repository root; `lessons/` and `kb/` are read under it.
        root: PathBuf,
        /// How to print diagnostics.
        format: Format,
        /// The date for the age of the cloud rows, `YYYY-MM-DD`; the system date when not given.
        today: Option<String>,
    },
    /// `sdc build [--root <dir>] [--out <dir>] [--today <date>]`.
    Build {
        /// The repository root; content is read under it.
        root: PathBuf,
        /// Where the compiled files go; `<root>/target/sdc` when not given.
        out: Option<PathBuf>,
        /// The date for the age of the cloud rows, `YYYY-MM-DD`; the system date when not given.
        today: Option<String>,
    },
    /// `sdc graph [--check] [--root <dir>] [--out <dir>] [--today <date>]`.
    Graph {
        /// The repository root; `kb/` is read under it.
        root: PathBuf,
        /// Where `graph.json` and `fit-matrix.json` go; `<root>/target/sdc` when not given.
        out: Option<PathBuf>,
        /// Check only: write nothing.
        check_only: bool,
        /// The date for the staleness warning, `YYYY-MM-DD`; the system date when not given.
        today: Option<String>,
    },
    /// A subcommand whose task has not landed yet (`parity`).
    Stub(String),
    /// `sdc --help`.
    Help,
}

/// The usage text.
pub const USAGE: &str = "usage: sdc <command> [options]

commands:
  check [--root <dir>] [--format human|json] [--today <date>]
                                               validate every lesson, guide and note
  build [--root <dir>] [--out <dir>] [--today <date>]
                                               check, then run every scenario and compile
                                               lessons, traces and guides to JSON
  graph [--check] [--root <dir>] [--out <dir>] [--today <date>]
                                               build graph.json and fit-matrix.json from kb/
  parity <lab>                                 compare a lab with the simulation (not yet)

exit status: 0 no problems, 1 problems found, 2 usage error
";

/// Whether `s` is `YYYY-MM-DD` with a month of 1 to 12 and a day of 1 to 31.
fn is_date(s: &str) -> bool {
    let parts: Vec<&str> = s.split('-').collect();
    let [y, m, d] = parts.as_slice() else {
        return false;
    };
    let num = |p: &str, len: usize| {
        (p.len() == len && p.bytes().all(|b| b.is_ascii_digit()))
            .then(|| p.parse::<u32>().ok())
            .flatten()
    };
    num(y, 4).is_some()
        && num(m, 2).is_some_and(|m| (1..=12).contains(&m))
        && num(d, 2).is_some_and(|d| (1..=31).contains(&d))
}

/// The date after `--today`.
fn date_after<'a>(it: &mut impl Iterator<Item = &'a String>) -> Result<String, String> {
    let date = it.next().ok_or("--today needs a date")?;
    if is_date(date) {
        Ok(date.clone())
    } else {
        Err(format!(
            "--today takes a date such as 2026-12-01, not `{date}`"
        ))
    }
}

/// Reads the arguments after the program name.
///
/// # Errors
///
/// A message for the user when the arguments are not valid.
pub fn parse(args: &[String]) -> Result<Command, String> {
    let Some((cmd, rest)) = args.split_first() else {
        return Err("missing command".into());
    };
    match cmd.as_str() {
        "check" => {
            let mut root = PathBuf::from(".");
            let mut format = Format::Human;
            let mut today = None;
            let mut it = rest.iter();
            while let Some(flag) = it.next() {
                match flag.as_str() {
                    "--root" => {
                        root = it.next().ok_or("--root needs a directory")?.into();
                    }
                    "--format" => {
                        format = match it.next().map(String::as_str) {
                            Some("human") => Format::Human,
                            Some("json") => Format::Json,
                            _ => return Err("--format takes human or json".into()),
                        };
                    }
                    "--today" => today = Some(date_after(&mut it)?),
                    other => return Err(format!("unknown option for check: {other}")),
                }
            }
            Ok(Command::Check {
                root,
                format,
                today,
            })
        }
        "build" => {
            let mut root = PathBuf::from(".");
            let mut out = None;
            let mut today = None;
            let mut it = rest.iter();
            while let Some(flag) = it.next() {
                match flag.as_str() {
                    "--root" => root = it.next().ok_or("--root needs a directory")?.into(),
                    "--out" => out = Some(it.next().ok_or("--out needs a directory")?.into()),
                    "--today" => today = Some(date_after(&mut it)?),
                    other => return Err(format!("unknown option for build: {other}")),
                }
            }
            Ok(Command::Build { root, out, today })
        }
        "graph" => {
            let (mut root, mut out, mut check_only, mut today) =
                (PathBuf::from("."), None, false, None);
            let mut it = rest.iter();
            while let Some(flag) = it.next() {
                match flag.as_str() {
                    "--check" => check_only = true,
                    "--root" => root = it.next().ok_or("--root needs a directory")?.into(),
                    "--out" => out = Some(it.next().ok_or("--out needs a directory")?.into()),
                    "--today" => today = Some(date_after(&mut it)?),
                    other => return Err(format!("unknown option for graph: {other}")),
                }
            }
            Ok(Command::Graph {
                root,
                out,
                check_only,
                today,
            })
        }
        "parity" => Ok(Command::Stub(cmd.clone())),
        "-h" | "--help" | "help" => Ok(Command::Help),
        other => Err(format!("unknown command: {other}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(s: &str) -> Vec<String> {
        s.split_whitespace().map(String::from).collect()
    }

    #[test]
    fn check_flags() {
        assert_eq!(
            parse(&args("check --format json --root x")),
            Ok(Command::Check {
                root: "x".into(),
                format: Format::Json,
                today: None
            })
        );
        assert_eq!(
            parse(&args("check")),
            Ok(Command::Check {
                root: ".".into(),
                format: Format::Human,
                today: None
            })
        );
        assert!(parse(&args("check --format xml")).is_err());
        assert!(parse(&args("check --root")).is_err());
        assert!(parse(&args("check --verbose")).is_err());
        assert!(parse(&args("")).is_err());
        assert_eq!(
            parse(&args("build")),
            Ok(Command::Build {
                root: ".".into(),
                out: None,
                today: None
            })
        );
        assert_eq!(
            parse(&args("build --out o --root r")),
            Ok(Command::Build {
                root: "r".into(),
                out: Some("o".into()),
                today: None
            })
        );
        assert!(parse(&args("build --today 2026-12-24")).is_ok());
        assert!(parse(&args("check --today 24-12-2026")).is_err());
        assert!(parse(&args("build --out")).is_err());
        assert!(parse(&args("build --format json")).is_err());
        assert_eq!(
            parse(&args("graph --check --root r")),
            Ok(Command::Graph {
                root: "r".into(),
                out: None,
                check_only: true,
                today: None
            })
        );
        assert!(parse(&args("graph --today")).is_err());
        for bad in [
            "garbage",
            "2026-13-01",
            "2026-1-01",
            "2026-12-32",
            "20261201",
            "",
        ] {
            assert!(
                parse(&["graph".into(), "--today".into(), bad.into()]).is_err(),
                "{bad}"
            );
        }
        assert!(parse(&args("graph --today 2026-12-01")).is_ok());
        assert_eq!(parse(&args("parity x")), Ok(Command::Stub("parity".into())));
    }
}
