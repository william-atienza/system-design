//! Guide fixture tests (P0-70). Every `guides/valid/` guide parses and passes the rules; every
//! `guides/invalid/` guide fails for the reason in its `# rust:` header; every `guides/rules/`
//! guide has the right shape but breaks the rule named in its `# rule:` header, at the
//! `# path:` given. `tools/lesson-schema/check-fixtures.mjs` runs the same fixtures through
//! the emitted JSON Schema.
#![forbid(unsafe_code)]
#![expect(
    clippy::unwrap_used,
    clippy::panic,
    reason = "fixture helpers outside #[test] functions; a missing fixture should fail loudly"
)]

use std::path::{Path, PathBuf};

use lesson_schema::{GuideError, GuidePart, GuideSet, Value, parse_guide};

fn fixtures(dir: &str) -> Vec<(PathBuf, String)> {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests/guides")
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
fn valid_guides_parse() {
    for (path, src) in fixtures("valid") {
        let guide = parse_guide(&src).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
        let name = path.file_stem().unwrap().to_str().unwrap();
        assert!(name.starts_with(&guide.id.to_string()), "{name}");
        // The JSON form round-trips through the types.
        let json = serde_json::to_string(&guide).unwrap();
        let back: lesson_schema::Guide = serde_json::from_str(&json).unwrap();
        assert_eq!(back, guide, "{}", path.display());
    }
}

#[test]
fn invalid_guides_fail_for_the_stated_reason() {
    for (path, src) in fixtures("invalid") {
        let want = header(&src, "rust");
        header(&src, "reason");
        let err = parse_guide(&src).expect_err(&format!("{} parsed", path.display()));
        let text = err.to_string();
        assert!(
            text.contains(want),
            "{}: expected an error containing {want:?}, got:\n{text}",
            path.display()
        );
        if let GuideError::Rules(v) = &err {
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
        match parse_guide(&src) {
            Err(GuideError::Rules(v)) => assert!(
                v.iter().any(|x| x.rule.code() == code && x.path == at),
                "{}: expected {code} at {at}, got {v:#?}",
                path.display()
            ),
            other => panic!("{}: expected rule {code}, got {other:?}", path.display()),
        }
    }
}

#[test]
fn a_guide_reads_into_its_four_parts() {
    let src = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/guides/valid/nm1-full.toml"),
    )
    .unwrap();
    let guide = parse_guide(&src).unwrap();
    assert_eq!(guide.folder_name(), "nm1-peak-traffic");
    assert_eq!(guide.id.display_id(), "NM1");
    assert_eq!(guide.set, GuideSet::NapkinMath);
    assert_eq!(guide.schema_version.as_str(), "1.1");
    let figures = &guide.parts.worked_example.figures;
    assert_eq!(figures.len(), 3);
    let last = figures.iter().last().unwrap();
    assert!(matches!(last.value, Value::Quantity(_)));
    assert_eq!(last.check.as_ref().unwrap().as_str(), "peak-tps");
    let json = serde_json::to_value(&guide).unwrap();
    let parts: Vec<&str> = GuidePart::ALL.iter().map(|p| p.as_str()).collect();
    for p in &parts {
        assert!(json["parts"][p].is_object(), "{p}");
    }
    assert_eq!(parts, ["stakes", "worked-example", "template", "checklist"]);
}

#[test]
fn shape_errors_carry_a_span() {
    let src = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/guides/invalid/with-scenario.toml"),
    )
    .unwrap();
    let Err(GuideError::Shape(e)) = parse_guide(&src) else {
        panic!("expected a shape error");
    };
    let span = e.span().unwrap();
    assert_eq!(&src[span], "scenarios");
}

#[test]
fn guides_leave_the_lesson_schema_alone() {
    // The guide type is additive: the lesson schema holds no guide definition and keeps its
    // id. Lessons reach 1.1 (P0-82, step card text), 1.2 (P0-83, step companions) and 1.3
    // (P1-279, inspect) on their own and still accept the older ones; a guide stays exactly 1.1.
    assert_eq!(lesson_schema::SCHEMA_VERSION, "1.4");
    assert_eq!(
        lesson_schema::LESSON_SCHEMA_VERSIONS,
        ["1.0", "1.1", "1.2", "1.3", "1.4"]
    );
    assert_eq!(lesson_schema::GUIDE_SCHEMA_VERSION, "1.1");
    let lesson = lesson_schema::schema::json_schema();
    assert!(lesson["$defs"]["guide"].is_null());
    assert!(
        lesson["$id"]
            .as_str()
            .unwrap()
            .ends_with("lesson-v1.schema.json")
    );
}
