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
const TOY: &str = "lessons/toy-request-response/lesson.toml";
const BYPASS: &str = "kb/patterns/bypass.md";

/// Each case: the fixture and every diagnostic it must produce, as (code, file, needle on the
/// expected line, or "" for line 1). Nothing else may be reported.
type Expected = (&'static str, &'static str, &'static str);

const CASES: &[(&str, &[Expected])] = &[
    ("ok", &[]),
    // The scene lint (P0-19, #166 item 2): one failing fixture per rule. `scene-ok` is the
    // toy lesson with a layout that keeps every rule; each other fixture breaks one.
    ("scene-ok", &[]),
    // Three nodes with a pair between each two: one pair may have one bend.
    ("scene-bent-pair", &[]),
    // A single edge to a store with a pair on its top enters the side. SDC094 judges that route.
    ("scene-side-entry", &[]),
    (
        "scene-side-entry-through-node",
        &[("SDC094", TOY, "id = \"guard-to-store\"")],
    ),
    ("scene-margin", &[("SDC090", TOY, "x = 1008")]),
    ("scene-zone-gap", &[("SDC091", TOY, "x = 1000, y = 504")]),
    (
        "scene-edge-pair",
        &[("SDC092", TOY, "id = \"service-to-client\"")],
    ),
    (
        "scene-name",
        &[("SDC093", TOY, "Payments API gateway service")],
    ),
    (
        "scene-through-node",
        &[
            ("SDC094", TOY, "id = \"client-to-service\""),
            ("SDC094", TOY, "id = \"service-to-client\""),
        ],
    ),
    (
        "scene-columns",
        &[("SDC096", TOY, "columns = "), ("SDC096", TOY, "columns = ")],
    ),
    ("float-money", &[("SDC011", LESSON, "minor = 120.0")]),
    ("toml-syntax", &[("SDC010", LESSON, "title = ")]),
    ("unknown-field", &[("SDC012", LESSON, "colour = ")]),
    ("ten-nodes", &[("SDC013", LESSON, "actors = [")]),
    ("missing-part", &[("SDC020", LESSON, "[parts.stakes]")]),
    ("fault-target", &[("SDC024", LESSON, "api-to-ledger")]),
    // Schema 1.2 (P0-83): the toy lesson with every step companion, and the same lesson whose
    // audit notes name a control that has no note in kb/controls/.
    ("companions", &[]),
    // Schema 1.3 (P1-279): the toy lesson with the payload inspector on for one step.
    ("inspect", &[]),
    (
        "unknown-control",
        &[
            (
                "SDC105",
                TOY,
                "id = \"replayed-request\" }, { kind = \"audit\"",
            ),
            ("SDC105", TOY, "lens = [{ kind = \"audit\""),
        ],
    ),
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
        "markup-bypass",
        &[
            ("SDC035", BYPASS, "Entity colon"),
            ("SDC035", BYPASS, "Hex entity"),
            ("SDC035", BYPASS, "Named entity"),
            ("SDC035", BYPASS, "Backslash escape"),
            ("SDC035", BYPASS, "Next-line destination"),
            ("SDC035", BYPASS, "[d1]:"),
            ("SDC035", BYPASS, "> [d2]"),
            ("SDC035", BYPASS, "- [d3]"),
            ("SDC035", BYPASS, "Unmatched backtick"),
            ("SDC035", BYPASS, "Double run"),
            ("SDC034", BYPASS, "Escaped backtick"),
            ("SDC034", BYPASS, "Not a fence"),
            ("SDC035", BYPASS, "Not a fence"),
        ],
    ),
    (
        "notes",
        &[
            ("SDC040", "kb/patterns/no-frontmatter.md", ""),
            ("SDC041", "kb/technologies/money-number.md", "fee_amount"),
            ("SDC044", "kb/technologies/money-number.md", "fee_amount"),
            ("SDC034", "kb/technologies/money-number.md", "<b>"),
            ("SDC034", "kb/technologies/money-number.md", "<b>"),
        ],
    ),
    (
        "note-types",
        &[
            ("SDC042", "kb/patterns/unknown-type.md", "type: recipe"),
            ("SDC043", "kb/patterns/outside-the-subset.md", "[[mf-01]]"),
            ("SDC044", "kb/designs/invented-relation.md", "satisfies"),
            ("SDC045", "kb/designs/no-cons.md", ""),
            ("SDC046", "kb/fits/saga--postgresql.md", "level: 7"),
            ("SDC047", "kb/failure-modes/double-charge.md", ""),
            ("SDC048", "kb/patterns/misfiled.md", ""),
            (
                "SDC049",
                "kb/designs/mitigates-a-pattern.md",
                "[[row-lock]]",
            ),
            (
                "SDC050",
                "kb/controls/verified-without-reviewer.md",
                "status: verified",
            ),
            ("SDC051", "kb/patterns/same-id.md", ""),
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

/// SDC096 needs the rows of every run. When one scenario cannot run, `sdc build` reports it.
#[test]
fn a_scenario_that_cannot_run_gives_no_column_error() {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("columns-no-run");
    let from = fixture("scene-columns").join(Path::new(TOY).parent().unwrap());
    let to = root.join(Path::new(TOY).parent().unwrap());
    std::fs::create_dir_all(&to).unwrap();
    for f in ["lesson.toml", "steps.en.md"] {
        let text = std::fs::read_to_string(from.join(f)).unwrap();
        // The last scenario takes a model that does not exist.
        let text = match text.rsplit_once("model = \"request-response\"") {
            Some((a, b)) => format!("{a}model = \"no-such-model\"{b}"),
            None => text,
        };
        std::fs::write(to.join(f), text).unwrap();
    }
    let out = Command::new(env!("CARGO_BIN_EXE_sdc"))
        .args(["check", "--root"])
        .arg(&root)
        .output()
        .unwrap();
    let text = String::from_utf8(out.stdout).unwrap();
    assert!(!text.contains("SDC096"), "{text}");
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

// Tests that build their tree at run time, in a scratch folder under the target directory:
// symbolic links, oversized and non-UTF-8 files, deep and wide folders, and lesson rule
// variants of the `ok` fixture. Together with CASES they reach every code that can fire.
// SDC029 (a lesson rule with no dedicated code) cannot fire yet: every current rule has its
// own code.

/// A fresh, empty scratch folder for one test.
fn scratch(name: &str) -> PathBuf {
    let dir = Path::new(env!("CARGO_TARGET_TMPDIR"))
        .join("sdc-check")
        .join(name);
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

fn copy_tree(from: &Path, to: &Path) {
    std::fs::create_dir_all(to).unwrap();
    for e in std::fs::read_dir(from).unwrap() {
        let e = e.unwrap();
        let dst = to.join(e.file_name());
        if e.file_type().unwrap().is_dir() {
            copy_tree(&e.path(), &dst);
        } else {
            std::fs::copy(e.path(), dst).unwrap();
        }
    }
}

/// Runs `sdc check` on `root`; returns the exit code, the sorted (code, file) pairs and the
/// raw output.
fn check_root(root: &Path) -> (i32, Vec<(String, String)>, String) {
    let out = Command::new(env!("CARGO_BIN_EXE_sdc"))
        .args(["check", "--root"])
        .arg(root)
        .output()
        .unwrap();
    let stdout = String::from_utf8(out.stdout).unwrap();
    let mut got: Vec<(String, String)> = stdout
        .lines()
        .filter(|l| l.contains(": error["))
        .map(|l| {
            let file = l.split(':').next().unwrap().to_owned();
            let code = l
                .split("error[")
                .nth(1)
                .unwrap()
                .get(..6)
                .unwrap()
                .to_owned();
            (code, file)
        })
        .collect();
    got.sort();
    (out.status.code().unwrap(), got, stdout)
}

fn pairs(want: &[(&str, &str)]) -> Vec<(String, String)> {
    let mut v: Vec<(String, String)> = want
        .iter()
        .map(|(c, f)| ((*c).to_owned(), (*f).to_owned()))
        .collect();
    v.sort();
    v
}

#[cfg(unix)]
#[test]
fn symlinked_top_level_folders_are_refused_and_not_read() {
    let base = scratch("symlinked-roots");
    let outside = base.join("outside");
    std::fs::create_dir_all(outside.join("lesson-x")).unwrap();
    std::fs::write(
        outside.join("secret.md"),
        "---\ntype: x\n---\n<b>SECRET-TOKEN</b>\n",
    )
    .unwrap();
    let root = base.join("root");
    std::fs::create_dir_all(&root).unwrap();
    std::os::unix::fs::symlink(&outside, root.join("kb")).unwrap();
    std::os::unix::fs::symlink(&outside, root.join("lessons")).unwrap();
    let (code, got, out) = check_root(&root);
    assert_eq!(
        got,
        pairs(&[("SDC003", "kb"), ("SDC003", "lessons")]),
        "{out}"
    );
    assert_eq!(code, 1);
    assert!(!out.contains("SECRET"), "{out}");
}

#[cfg(unix)]
#[test]
fn symlinks_inside_content_are_refused() {
    let root = scratch("symlink-inside");
    copy_tree(&fixture("ok"), &root);
    let outside = scratch("symlink-inside-outside");
    std::fs::write(outside.join("s.md"), "<b>SECRET-TOKEN</b>\n").unwrap();
    std::os::unix::fs::symlink(outside.join("s.md"), root.join("kb/patterns/link.md")).unwrap();
    std::os::unix::fs::symlink(&outside, root.join("kb/linked-folder")).unwrap();
    let (_, got, out) = check_root(&root);
    assert_eq!(
        got,
        pairs(&[
            ("SDC003", "kb/linked-folder"),
            ("SDC003", "kb/patterns/link.md")
        ]),
        "{out}"
    );
    assert!(!out.contains("SECRET"), "{out}");
}

#[test]
fn unreadable_and_oversized_files() {
    let root = scratch("files");
    std::fs::create_dir_all(root.join("kb")).unwrap();
    std::fs::write(root.join("kb/latin1.md"), b"---\ntype: x\n---\ncaf\xe9\n").unwrap();
    let mut big = b"---\ntype: x\n---\n".to_vec();
    big.resize(256 * 1024 + 1, b'a');
    std::fs::write(root.join("kb/big.md"), big).unwrap();
    let (code, got, out) = check_root(&root);
    assert_eq!(
        got,
        pairs(&[("SDC001", "kb/latin1.md"), ("SDC002", "kb/big.md")]),
        "{out}"
    );
    assert_eq!(code, 1);
}

#[test]
fn byte_order_mark_before_frontmatter_is_accepted() {
    let root = scratch("bom");
    std::fs::create_dir_all(root.join("kb/failure-modes")).unwrap();
    std::fs::write(
        root.join("kb/failure-modes/mf-01.md"),
        "\u{feff}---\ntype: failure-mode\nstatus: draft\ntitle: \"T\"\nsummary: \"S\"\n---\nText.\n",
    )
    .unwrap();
    assert_eq!(check_root(&root).1, pairs(&[]));
}

#[test]
fn folders_deeper_than_the_limit_are_not_walked() {
    let root = scratch("deep");
    let mut dir = root.join("kb");
    for n in 0..10 {
        dir = dir.join(format!("d{n}"));
    }
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join("n.md"), "<b>deep</b>\n").unwrap();
    let (_, got, out) = check_root(&root);
    assert_eq!(
        got,
        pairs(&[("SDC003", "kb/d0/d1/d2/d3/d4/d5/d6/d7/d8")]),
        "{out}"
    );
}

#[test]
fn entry_budget_counts_hidden_entries() {
    let root = scratch("wide");
    let kb = root.join("kb");
    std::fs::create_dir_all(&kb).unwrap();
    for n in 0..=20_000 {
        std::fs::write(kb.join(format!(".hidden-{n}")), "").unwrap();
    }
    let (code, got, out) = check_root(&root);
    assert_eq!(got, pairs(&[("SDC003", "kb")]), "{out}");
    assert!(out.contains("more than 20000 files"), "{out}");
    assert_eq!(code, 1);
}

/// The `ok` fixture with one replacement in `lesson.toml` and text added to `steps.en.md`.
fn lesson_variant(name: &str, from: &str, to: &str, steps_extra: &str) -> PathBuf {
    let root = scratch(name);
    copy_tree(&fixture("ok"), &root);
    let toml = root.join(LESSON);
    let src = std::fs::read_to_string(&toml).unwrap();
    assert!(src.contains(from), "{name}: {from:?}");
    std::fs::write(&toml, src.replacen(from, to, 1)).unwrap();
    if !steps_extra.is_empty() {
        let steps = root.join(STEPS);
        let mut text = std::fs::read_to_string(&steps).unwrap();
        text.push_str(steps_extra);
        std::fs::write(&steps, text).unwrap();
    }
    root
}

#[test]
fn lesson_rules_each_have_a_code() {
    let cases: &[(&str, &str, &str, &str, &[&str])] = &[
        (
            "shape",
            "duration_minutes = 12",
            "duration_minutes = \"12\"",
            "",
            &["SDC014"],
        ),
        (
            "naive-form",
            "[parts.naive]\nscenario = \"naive-happy\"",
            "[parts.naive]\nlink = \"a1\"",
            "",
            &["SDC021"],
        ),
        (
            "verified-date",
            "status = \"draft\"",
            "status = \"verified\"",
            "",
            &["SDC022"],
        ),
        (
            "duplicate-id",
            "id = \"balanced\"",
            "id = \"charged-once\"",
            "",
            &["SDC023"],
        ),
        (
            "self-edge",
            "from = \"api\", to = \"keys\"",
            "from = \"api\", to = \"api\"",
            "",
            &["SDC025"],
        ),
        (
            "unsupported-fault",
            "supported_faults = [\"drop\", \"duplicate\", \"delay\"]",
            "supported_faults = [\"drop\", \"duplicate\"]",
            "",
            &["SDC026"],
        ),
        (
            "empty-part",
            "id = \"decide\"\npart = \"decide\"",
            "id = \"decide\"\npart = \"compliance\"",
            "",
            &["SDC027"],
        ),
        (
            "step-order",
            "marker = \"key-found\"\n",
            "marker = \"key-found\"\n\n[[steps]]\nid = \"recap\"\npart = \"stakes\"\ncard = \"situation\"\nmarker = \"start\"\n",
            "\n## recap\n\nOne more card.\n",
            &["SDC028"],
        ),
    ];
    for (name, from, to, extra, want) in cases {
        let root = lesson_variant(name, from, to, extra);
        let (code, got, out) = check_root(&root);
        let want: Vec<(&str, &str)> = want.iter().map(|c| (*c, LESSON)).collect();
        assert_eq!(got, pairs(&want), "{name}:\n{out}");
        assert_eq!(code, 1, "{name}");
    }
}

#[test]
fn lesson_data_cap_stops_reading() {
    // 70 KiB in a code block before the first section: no other rule fires.
    let padding = format!("```\n{}\n```\n", "x".repeat(70 * 1024));
    let root = scratch("lesson-cap");
    copy_tree(&fixture("ok"), &root);
    let steps = root.join(STEPS);
    let text = std::fs::read_to_string(&steps).unwrap();
    std::fs::write(&steps, format!("{padding}{text}")).unwrap();
    let (code, got, out) = check_root(&root);
    assert_eq!(got, pairs(&[("SDC007", LESSON)]), "{out}");
    assert_eq!(code, 1);
}

#[test]
fn limit_errors_name_the_field() {
    let (_, out) = run("ten-nodes", "human");
    assert!(out.contains("error[SDC013]: scene.actors"), "{out}");
}

#[test]
fn note_diagnostics_point_at_the_property() {
    let (_, out) = run("note-types", "human");
    let file = "kb/designs/mitigates-a-pattern.md";
    let line = line_of("note-types", file, "[[row-lock]]");
    assert!(
        out.contains(&format!("{file}:{line}:5: error[SDC049]: `mitigates` on a `design` note links to failure-mode notes")),
        "{out}"
    );
    assert!(
        out.contains("error[SDC044]: `satisfies` is not a property or relation in the vocabulary"),
        "{out}"
    );
    assert!(
        out.contains("kb/patterns/same-id.md:1:1: error[SDC051]: the note id `same-id` is already used by kb/designs/same-id.md"),
        "{out}"
    );
}

#[test]
fn the_repository_vault_passes() {
    // The seed notes of P0-34: `sdc check` on the repository's own kb/ reports nothing there.
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let (_, got, out) = check_root(&root);
    assert!(
        got.iter().all(|(_, file)| !file.starts_with("kb/")),
        "{out}"
    );
}

/// #150: an outcome text that is refused (too long, empty or not plain) is reported as SDC088
/// only. It is not also reported as an outcome with no text (SDC085).
#[test]
fn a_refused_outcome_text_reports_sdc088_only() {
    let long = "x".repeat(161);
    for (name, from, to) in [
        (
            "long",
            "Choose a key scope and an expiry for your own payment API.",
            long.as_str(),
        ),
        ("markup", "Choose a key scope", "Choose a `key` scope"),
        (
            "empty",
            " Choose a key scope and an expiry for your own payment API.",
            "",
        ),
    ] {
        let root = scratch(&format!("outcome-{name}"));
        copy_tree(&fixture("scene-ok"), &root);
        let steps = root.join("lessons/toy-request-response/steps.en.md");
        let text = std::fs::read_to_string(&steps).unwrap();
        assert!(text.contains(from), "{name}");
        std::fs::write(&steps, text.replacen(from, to, 1)).unwrap();
        let (code, got, out) = check_root(&root);
        assert_eq!(code, 1, "{name}: {out}");
        assert_eq!(
            got,
            pairs(&[("SDC088", "lessons/toy-request-response/steps.en.md")]),
            "{name}: {out}"
        );
    }
}
