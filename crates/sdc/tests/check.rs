//! `sdc check` against the fixture trees in `tests/fixtures/` (P0-19). Each fixture is a small
//! repository root. Expected lines are found by searching the fixture for a needle, so editing
//! a fixture does not silently shift the expectations.
#![forbid(unsafe_code)]
#![expect(
    clippy::unwrap_used,
    clippy::panic,
    reason = "test helpers outside #[test] functions; a broken fixture should fail loudly"
)]

use std::path::{Path, PathBuf};
use std::process::Command;

fn fixture(case: &str) -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests/fixtures")
        .join(case)
}

/// Runs `sdc check` on a fixture; returns the exit code and standard output.
fn run(case: &str, format: &str) -> (i32, String) {
    let out = Command::new(env!("CARGO_BIN_EXE_sdc"))
        .args(["check", "--format", format, "--root"])
        .arg(fixture(case))
        .output()
        .unwrap();
    (
        out.status.code().unwrap(),
        String::from_utf8(out.stdout).unwrap(),
    )
}

/// The first line (from 1) of `file` in `case` that contains `needle`.
fn line_of(case: &str, file: &str, needle: &str) -> usize {
    let text = std::fs::read_to_string(fixture(case).join(file)).unwrap();
    let Some(n) = text.lines().position(|l| l.contains(needle)) else {
        panic!("{case}/{file}: no line contains {needle:?}");
    };
    n.saturating_add(1)
}

const LESSON: &str = "lessons/b1-idempotency-keys/lesson.toml";
const STEPS: &str = "lessons/b1-idempotency-keys/steps.en.md";

/// Each case: the fixture and every diagnostic it must produce, as (code, file, needle on the
/// expected line, or "" for line 1). Nothing else may be reported.
/// (code, file, needle on the expected line, or "" for line 1).
type Expected = (&'static str, &'static str, &'static str);

const CASES: &[(&str, &[Expected])] = &[
    ("ok", &[]),
    ("float-money", &[("SDC011", LESSON, "minor = 120.0")]),
    ("toml-syntax", &[("SDC010", LESSON, "title = ")]),
    ("unknown-field", &[("SDC012", LESSON, "colour = ")]),
    ("ten-nodes", &[("SDC013", LESSON, "actors = [")]),
    ("missing-part", &[("SDC020", LESSON, "[parts.stakes]")]),
    ("fault-target", &[("SDC024", LESSON, "api-to-ledger")]),
    (
        "folder-mismatch",
        &[(
            "SDC004",
            "lessons/b1-idempotency/lesson.toml",
            "id = \"b1\"",
        )],
    ),
    (
        "folder-shape",
        &[("SDC004", "lessons/B1_keys/lesson.toml", "")],
    ),
    (
        "missing-steps-file",
        &[("SDC005", "lessons/b1-idempotency-keys/steps.en.md", "")],
    ),
    (
        "duplicate-lesson",
        &[("SDC006", "lessons/b1-keys-again/lesson.toml", "")],
    ),
    (
        "prose",
        &[
            ("SDC030", LESSON, "id = \"decide\""),
            ("SDC031", STEPS, "## bonus"),
            ("SDC032", STEPS, "## audit\n"),
            ("SDC033", STEPS, "## costs"),
            ("SDC034", STEPS, "<span>"),
            ("SDC034", STEPS, "<span>"),
            ("SDC035", STEPS, "javascript:"),
        ],
    ),
    (
        "notes",
        &[
            ("SDC040", "kb/patterns/no-frontmatter.md", ""),
            ("SDC041", "kb/technologies/money-number.md", "fee_amount"),
            ("SDC034", "kb/technologies/money-number.md", "<b>"),
            ("SDC034", "kb/technologies/money-number.md", "<b>"),
        ],
    ),
];

/// The second `## audit` heading: `line_of` finds the first, so this case looks for the last.
fn last_line_of(case: &str, file: &str, needle: &str) -> usize {
    let text = std::fs::read_to_string(fixture(case).join(file)).unwrap();
    text.lines()
        .collect::<Vec<_>>()
        .iter()
        .rposition(|l| *l == needle)
        .map(|n| n.saturating_add(1))
        .unwrap()
}

#[test]
fn every_case_reports_exactly_the_expected_codes_files_and_lines() {
    for (case, want) in CASES {
        let (code, stdout) = run(case, "human");
        let got: Vec<(String, String, usize)> = stdout
            .lines()
            .filter(|l| !l.starts_with("  hint: "))
            .map(|l| {
                let mut p = l.splitn(4, ':');
                let (file, line) = (p.next().unwrap(), p.next().unwrap());
                let rest = l.split("error[").nth(1).unwrap();
                (
                    rest.get(..6).unwrap().to_owned(),
                    file.to_owned(),
                    line.parse().unwrap(),
                )
            })
            .collect();
        let mut expected: Vec<(String, String, usize)> = want
            .iter()
            .map(|(c, f, needle)| {
                let line = match *needle {
                    "" => 1,
                    "## audit\n" => last_line_of(case, f, "## audit"),
                    n => line_of(case, f, n),
                };
                ((*c).to_owned(), (*f).to_owned(), line)
            })
            .collect();
        let mut got_sorted = got.clone();
        got_sorted.sort();
        expected.sort();
        assert_eq!(got_sorted, expected, "{case}:\n{stdout}");
        assert_eq!(code, i32::from(!want.is_empty()), "{case}: exit code");
        // Every diagnostic carries a hint line.
        assert_eq!(
            stdout.lines().filter(|l| l.starts_with("  hint: ")).count(),
            got.len(),
            "{case}"
        );
    }
}

#[test]
fn float_money_names_file_line_and_correct_form() {
    let (_, out) = run("float-money", "human");
    let line = line_of("float-money", LESSON, "minor = 120.0");
    assert!(
        out.starts_with(&format!("{LESSON}:{line}:20: error[SDC011]: ")),
        "{out}"
    );
    assert!(out.contains("minor = \"12000\""), "{out}");
}

#[test]
fn json_format_is_an_array_of_objects() {
    let (code, out) = run("float-money", "json");
    assert_eq!(code, 1);
    assert!(
        out.starts_with("[\n  {\"file\": \"lessons/b1-idempotency-keys/lesson.toml\", \"line\": "),
        "{out}"
    );
    assert!(out.contains("\"code\": \"SDC011\""), "{out}");
    assert!(out.contains("\"hint\": \"write money as"), "{out}");
    assert!(out.ends_with("}\n]\n"), "{out}");
    assert_eq!(run("ok", "json"), (0, "[]\n".to_owned()));
}

#[test]
fn output_is_deterministic() {
    assert_eq!(run("prose", "json"), run("prose", "json"));
}

#[test]
fn usage_errors_exit_2() {
    let out = Command::new(env!("CARGO_BIN_EXE_sdc"))
        .args(["check", "--format", "xml"])
        .output()
        .unwrap();
    assert_eq!(out.status.code(), Some(2));
    let out = Command::new(env!("CARGO_BIN_EXE_sdc")).output().unwrap();
    assert_eq!(out.status.code(), Some(2));
}
