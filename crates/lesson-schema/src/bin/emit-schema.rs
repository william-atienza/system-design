//! Writes the lesson JSON Schema (P0-18). Run at build time; the output is never committed.
//!
//! ```text
//! emit-schema                      print the schema to standard output
//! emit-schema --out <file>         write the schema to <file>, creating its folder
//! emit-schema --toml-to-json <f>…  print {"<f>": <the TOML read as JSON>, …} for the
//!                                  schema parity check (tools/lesson-schema/check-fixtures.mjs)
//! emit-schema --note               print the knowledge-note schema (P0-34)
//! emit-schema --note --out <file>  write the knowledge-note schema to <file>
//! emit-schema --guide              print the guide schema (P0-70)
//! emit-schema --guide --out <file> write the guide schema to <file>
//! emit-schema --graph              print the graph and fit-matrix schema (P0-36)
//! emit-schema --graph --out <file> write it to <file>
//! emit-schema --note-to-json <f>…  print {"<f>": <the note's frontmatter read as JSON>, …}
//! ```
#![forbid(unsafe_code)]

use std::collections::BTreeMap;
use std::io::Write as _;
use std::path::Path;
use std::process::ExitCode;

fn pretty(v: &serde_json::Value) -> Result<String, String> {
    serde_json::to_string_pretty(v)
        .map(|s| s + "\n")
        .map_err(|e| e.to_string())
}

/// Each file read as TOML and converted to JSON; a file that is not TOML maps to
/// `{"$tomlError": "<message>"}`, which no schema accepts.
fn toml_to_json(files: &[String]) -> Result<serde_json::Value, String> {
    let mut out = BTreeMap::new();
    for f in files {
        let src = std::fs::read_to_string(f).map_err(|e| format!("{f}: {e}"))?;
        let v = match toml::from_str::<toml::Table>(&src) {
            Ok(t) => serde_json::to_value(t).map_err(|e| format!("{f}: {e}"))?,
            Err(e) => serde_json::json!({ "$tomlError": e.to_string() }),
        };
        out.insert(f.clone(), v);
    }
    serde_json::to_value(out).map_err(|e| e.to_string())
}

/// Each note's frontmatter converted to JSON; a note without a frontmatter block, or with
/// one outside the supported YAML subset, maps to `{"$yamlError": "<message>"}`, which no
/// schema accepts.
fn notes_to_json(files: &[String]) -> Result<serde_json::Value, String> {
    use lesson_schema::frontmatter;
    let mut out = BTreeMap::new();
    for f in files {
        let src = std::fs::read_to_string(f).map_err(|e| format!("{f}: {e}"))?;
        let v = match frontmatter::split(&src) {
            Some((fm, _, _)) => match frontmatter::parse(fm) {
                Ok(entries) => frontmatter::to_json(&entries),
                Err(e) => serde_json::json!({ "$yamlError": e.to_string() }),
            },
            None => serde_json::json!({ "$yamlError": "no frontmatter block" }),
        };
        out.insert(f.clone(), v);
    }
    serde_json::to_value(out).map_err(|e| e.to_string())
}

fn write(out: &str, schema: &serde_json::Value) -> Result<(), String> {
    let text = pretty(schema)?;
    if let Some(dir) = Path::new(out).parent() {
        std::fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    }
    std::fs::write(out, text).map_err(|e| format!("{out}: {e}"))
}

fn run(args: &[String]) -> Result<(), String> {
    let text = match args {
        [] => pretty(&lesson_schema::schema::json_schema())?,
        [flag, out] if flag == "--out" => {
            return write(out, &lesson_schema::schema::json_schema());
        }
        [flag] if flag == "--note" => pretty(&lesson_schema::schema::note_json_schema())?,
        [flag, o, out] if flag == "--note" && o == "--out" => {
            return write(out, &lesson_schema::schema::note_json_schema());
        }
        [flag] if flag == "--guide" => pretty(&lesson_schema::schema::guide_json_schema())?,
        [flag, o, out] if flag == "--guide" && o == "--out" => {
            return write(out, &lesson_schema::schema::guide_json_schema());
        }
        [flag] if flag == "--graph" => pretty(&lesson_schema::schema::graph_json_schema())?,
        [flag, o, out] if flag == "--graph" && o == "--out" => {
            return write(out, &lesson_schema::schema::graph_json_schema());
        }
        [flag, files @ ..] if flag == "--note-to-json" && !files.is_empty() => {
            pretty(&notes_to_json(files)?)?
        }
        [flag, files @ ..] if flag == "--toml-to-json" && !files.is_empty() => {
            pretty(&toml_to_json(files)?)?
        }
        _ => return Err("usage: emit-schema [--out <file> | --toml-to-json <file>... | --note [--out <file>] | --guide [--out <file>] | --graph [--out <file>] | --note-to-json <file>...]".into()),
    };
    std::io::stdout()
        .write_all(text.as_bytes())
        .map_err(|e| e.to_string())
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match run(&args) {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("emit-schema: {e}");
            ExitCode::FAILURE
        }
    }
}
