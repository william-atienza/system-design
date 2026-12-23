//! Fixture tests (P0-18). Every `valid/` lesson parses and passes the rules; every `invalid/`
//! lesson fails for the reason in its `# rust:` header; every `rules/` lesson has the right
//! shape but breaks the rule named in its `# rule:` header, at the `# path:` given.
//! `tools/lesson-schema/check-fixtures.mjs` runs the same fixtures through the emitted JSON
//! Schema.
#![forbid(unsafe_code)]
#![expect(
    clippy::unwrap_used,
    clippy::panic,
    reason = "fixture helpers outside #[test] functions; a missing fixture should fail loudly"
)]

use std::path::{Path, PathBuf};

use lesson_schema::{Error, parse_lesson};

fn fixtures(dir: &str) -> Vec<(PathBuf, String)> {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests")
        .join(dir);
    let mut out: Vec<_> = std::fs::read_dir(&root)
        .unwrap()
        .map(|e| e.unwrap().path())
        .filter(|p| p.extension().is_some_and(|x| x == "toml"))
        .map(|p| {
            let src = std::fs::read_to_string(&p).unwrap();
            (p, src)
        })
        .collect();
    out.sort();
    assert!(!out.is_empty(), "no fixtures in {}", root.display());
    out
}

/// The value of a `# key: value` header line.
fn header<'a>(src: &'a str, key: &str) -> &'a str {
    src.lines()
        .take_while(|l| l.starts_with('#'))
        .find_map(|l| l.strip_prefix(&format!("# {key}: ")))
        .unwrap_or_else(|| panic!("missing `# {key}:` header"))
}

#[test]
fn valid_fixtures_parse() {
    for (path, src) in fixtures("valid") {
        let lesson = parse_lesson(&src).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
        assert!(lesson.step_count() > 0);
        // The JSON form round-trips through the types.
        let json = serde_json::to_string(&lesson).unwrap();
        let back: lesson_schema::Lesson = serde_json::from_str(&json).unwrap();
        assert_eq!(back, lesson, "{}", path.display());
    }
}

#[test]
fn invalid_fixtures_fail_for_the_stated_reason() {
    for (path, src) in fixtures("invalid") {
        let want = header(&src, "rust");
        header(&src, "reason");
        let err = parse_lesson(&src).expect_err(&format!("{} parsed", path.display()));
        let text = err.to_string();
        assert!(
            text.contains(want),
            "{}: expected an error containing {want:?}, got:\n{text}",
            path.display()
        );
        // Rules found here must be ones the JSON Schema states too.
        if let Error::Rules(v) = &err {
            assert!(
                v.iter().all(|x| x.rule.in_json_schema()),
                "{}: {text}",
                path.display()
            );
        }
    }
}

#[test]
fn rule_fixtures_break_the_stated_rule() {
    for (path, src) in fixtures("rules") {
        let (code, at) = (header(&src, "rule"), header(&src, "path"));
        match parse_lesson(&src) {
            Err(Error::Rules(v)) => assert!(
                v.iter().any(|x| x.rule.code() == code && x.path == at),
                "{}: expected {code} at {at}, got {v:#?}",
                path.display()
            ),
            other => panic!("{}: expected rule {code}, got {other:?}", path.display()),
        }
    }
}

#[test]
fn errors_carry_a_span() {
    let src = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/invalid/float-money.toml"),
    )
    .unwrap();
    let Err(Error::Shape(e)) = parse_lesson(&src) else {
        panic!("expected a shape error");
    };
    let span = e.span().unwrap();
    assert_eq!(&src[span], "120.0");
}

/// The JSON Schema states this too (`uniqueItems`), so it is not in `rules/` (P1-255).
#[test]
fn a_table_names_each_column_once() {
    let src = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/valid/table-columns.toml"),
    )
    .unwrap()
    .replace("[\"status\", \"reply\"]", "[\"status\", \"status\"]");
    let Err(Error::Rules(v)) = parse_lesson(&src) else {
        panic!("expected a rule error");
    };
    assert_eq!(v.len(), 1);
    assert!(
        v.iter()
            .all(|x| x.rule.code() == "duplicate-id" && x.path == "scene.actors[2].columns[1]")
    );
}
