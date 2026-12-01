//! `sdc check` and `sdc build` on guides (P0-70), against the trees in
//! `tests/fixtures/guides/`: `ok` holds two valid guides, `bad` holds one folder per problem,
//! and `expected/` holds the compiled JSON of one guide, byte for byte.
#![forbid(unsafe_code)]
#![expect(
    clippy::unwrap_used,
    clippy::panic,
    reason = "test helpers outside #[test] functions; a broken fixture should fail loudly"
)]

use std::path::{Path, PathBuf};
use std::process::{Command, Output};

fn fixture(case: &str) -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests/fixtures/guides")
        .join(case)
}

fn sdc(args: &[&str], root: &Path, out: Option<&Path>) -> Output {
    let mut cmd = Command::new(env!("CARGO_BIN_EXE_sdc"));
    cmd.args(args).arg("--root").arg(root);
    if let Some(out) = out {
        cmd.arg("--out").arg(out);
    }
    cmd.output().unwrap()
}

/// Runs `sdc check`; returns the exit code, the sorted (code, file, line) triples and the raw
/// output.
fn check(root: &Path) -> (i32, Vec<(String, String, usize)>, String) {
    let out = sdc(&["check"], root, None);
    let stdout = String::from_utf8(out.stdout).unwrap();
    let mut got: Vec<(String, String, usize)> = stdout
        .lines()
        .filter(|l| l.contains(": error["))
        .map(|l| {
            let mut p = l.splitn(4, ':');
            let (file, line) = (p.next().unwrap(), p.next().unwrap());
            let code = l.split("error[").nth(1).unwrap().get(..6).unwrap();
            (code.to_owned(), file.to_owned(), line.parse().unwrap())
        })
        .collect();
    got.sort();
    (out.status.code().unwrap(), got, stdout)
}

/// The first line (from 1) of `file` under the `bad` tree that contains `needle`.
fn line_of(file: &str, needle: &str) -> usize {
    let text = std::fs::read_to_string(fixture("bad").join(file)).unwrap();
    let Some(n) = text.lines().position(|l| l.contains(needle)) else {
        panic!("{file}: no line contains {needle:?}");
    };
    n.saturating_add(1)
}

/// A fresh, empty scratch folder for one test.
fn scratch(name: &str) -> PathBuf {
    let dir = Path::new(env!("CARGO_TARGET_TMPDIR"))
        .join("sdc-guides")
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

#[test]
fn valid_guides_pass() {
    let (code, got, out) = check(&fixture("ok"));
    assert_eq!(got, vec![], "{out}");
    assert_eq!(code, 0);
}

/// Every diagnostic of the `bad` tree: the code, the file under `guides/`, and a needle on the
/// expected line ("" for line 1). Nothing else may be reported.
const BAD: &[(&str, &str, &str)] = &[
    // The TOML and money rules of lessons apply to guide.toml with their own codes.
    ("SDC010", "tk3-syntax/guide.toml", "title = "),
    ("SDC011", "tk3-money/guide.toml", "minor = 120.0"),
    // The Markdown rules of lessons and notes apply to guide prose with their own codes.
    ("SDC034", "tk5-prose/guide.en.md", "<div"),
    ("SDC035", "tk5-prose/guide.en.md", "javascript:"),
    ("SDC060", "NM2_shape/guide.toml", ""),
    ("SDC060", "nm3-wrong-slug/guide.toml", "id = "),
    ("SDC061", "tk1-no-prose/guide.en.md", ""),
    ("SDC061", "tk1-no-toml/guide.toml", ""),
    ("SDC062", "nm1-second/guide.toml", ""),
    // A guide with a scenario, and one with steps.
    ("SDC063", "tk2-with-scenario/guide.toml", "[scenario]"),
    ("SDC063", "tk2-with-steps/guide.toml", "[[steps]]"),
    // A bad id, and a wrong type.
    ("SDC064", "nm4-bad-id/guide.toml", "id = "),
    ("SDC064", "tk3-shape/guide.toml", "duration_minutes = "),
    // A missing part table, and a missing part section.
    ("SDC065", "tk4-missing-part/guide.toml", "[parts.stakes]"),
    ("SDC065", "tk5-prose/guide.en.md", ""),
    ("SDC066", "tk5-prose/guide.en.md", "## summary"),
    ("SDC067", "tk6-rules/guide.toml", "set = "),
    ("SDC067", "tk6-rules/guide.toml", "status = "),
    ("SDC067", "tk6-rules/guide.toml", "prerequisites = "),
    ("SDC068", "tk5-prose/guide.en.md", "![chart]"),
    ("SDC068", "tk5-prose/guide.en.md", "> A quoted line."),
    // A list nine deep: one past the limit of eight.
    ("SDC068", "tk5-prose/guide.en.md", "Nine lists deep"),
    ("SDC069", "tk5-prose/guide.en.md", "## stakes"),
    ("SDC069", "tk5-prose/guide.en.md", "## checklist"),
];

#[test]
fn every_bad_guide_reports_exactly_its_code_file_and_line() {
    let (code, got, out) = check(&fixture("bad"));
    let mut want: Vec<(String, String, usize)> = BAD
        .iter()
        .map(|(c, f, needle)| {
            let file = format!("guides/{f}");
            let line = if needle.is_empty() {
                1
            } else {
                line_of(&file, needle)
            };
            ((*c).to_owned(), file, line)
        })
        .collect();
    want.sort();
    assert_eq!(got, want, "{out}");
    assert_eq!(code, 1);
    // Every diagnostic carries a hint line.
    assert_eq!(
        out.lines().filter(|l| l.starts_with("  hint: ")).count(),
        got.len()
    );
}

#[test]
fn messages_name_the_problem() {
    let (_, _, out) = check(&fixture("bad"));
    for needle in [
        "error[SDC063]: `scenario`: a guide has no simulation",
        "error[SDC064]: id: `NM9` is not a guide id",
        "error[SDC065]: the guide has no [parts.template] table",
        "error[SDC065]: guide.en.md has no \"## template\" section",
        "error[SDC062]: guide id `nm1` is already used by guides/nm1-first",
        "error[SDC067]: set: guide `tk6` belongs to set `tk`, not `nm`",
    ] {
        assert!(out.contains(needle), "{needle}\n{out}");
    }
}

#[test]
fn data_cap_stops_reading() {
    let root = scratch("cap");
    copy_tree(&fixture("ok"), &root);
    let prose = root.join("guides/nm1-peak-traffic/guide.en.md");
    let text = std::fs::read_to_string(&prose).unwrap();
    // 70 KiB in a code block at the end of the checklist: no other rule fires.
    let padding = format!("\n```\n{}\n```\n", "x".repeat(70 * 1024));
    std::fs::write(&prose, format!("{text}{padding}")).unwrap();
    let (code, got, out) = check(&root);
    let want = (
        "SDC070".to_owned(),
        "guides/nm1-peak-traffic/guide.toml".to_owned(),
        1,
    );
    assert_eq!(got, vec![want], "{}", out.get(..400).unwrap_or(&out));
    assert_eq!(code, 1);
}

#[test]
fn build_emits_guide_json_and_nothing_else() {
    let out = scratch("build");
    let run = sdc(&["build"], &fixture("ok"), Some(&out));
    assert_eq!(run.status.code(), Some(0));
    let mut files = Vec::new();
    for set in std::fs::read_dir(out.join("guides")).unwrap() {
        let dir = set.unwrap().path();
        for f in std::fs::read_dir(&dir).unwrap() {
            let f = f.unwrap().path();
            files.push(f.strip_prefix(&out).unwrap().to_str().unwrap().to_owned());
        }
    }
    files.sort();
    assert_eq!(files, ["guides/nm1/guide.json", "guides/tk6/guide.json"]);
    assert_eq!(std::fs::read_dir(&out).unwrap().count(), 1);

    let got = std::fs::read_to_string(out.join("guides/nm1/guide.json")).unwrap();
    let want = std::fs::read_to_string(fixture("expected/nm1.guide.json")).unwrap();
    assert_eq!(got, want, "the compiled guide changed");
    // Prose is typed nodes: no Markdown source and no simulation field reaches the output.
    let json: serde_json::Value = serde_json::from_str(&got).unwrap();
    let parts: Vec<&String> = json["prose"]["en"].as_object().unwrap().keys().collect();
    assert_eq!(parts, ["checklist", "stakes", "template", "worked-example"]);
    for absent in ["scenario", "scene", "steps", "trace", "marker", "**", "## "] {
        assert!(!got.contains(absent), "{absent}");
    }
    assert_eq!(
        json["parts"]["worked-example"]["figures"][2]["check"],
        "peak-tps"
    );
}

#[test]
fn list_nesting_is_capped_for_check_and_build_alike() {
    let (_, _, out) = check(&fixture("bad"));
    let file = "guides/tk5-prose/guide.en.md";
    let line = line_of(file, "Nine lists deep");
    // The ninth list starts after eight "- " markers: column 17.
    let want = format!(
        "{file}:{line}:17: error[SDC068]: a list nested more than 8 levels deep has no place in a guide"
    );
    assert!(out.contains(&want), "{want}\n{out}");

    // A valid guide whose checklist is one line of deeply nested lists, well under the size
    // cap: check refuses it, build writes nothing, and neither crashes.
    for depth in [9, 8_000, 20_000] {
        let root = scratch(&format!("deep-{depth}"));
        copy_tree(&fixture("ok"), &root);
        let prose = root.join("guides/tk6-review-your-own-system/guide.en.md");
        let text = std::fs::read_to_string(&prose).unwrap();
        std::fs::write(&prose, format!("{text}\n{}x\n", "- ".repeat(depth))).unwrap();
        let (code, got, _) = check(&root);
        assert_eq!(code, 1, "depth {depth}");
        let codes: Vec<&str> = got.iter().map(|(c, _, _)| c.as_str()).collect();
        assert_eq!(codes, ["SDC068"], "depth {depth}");
        let out = scratch(&format!("deep-{depth}-out"));
        assert_eq!(sdc(&["build"], &root, Some(&out)).status.code(), Some(1));
        assert_eq!(std::fs::read_dir(&out).unwrap().count(), 0);
    }
}

#[test]
fn the_limit_itself_builds() {
    let out = scratch("at-limit");
    assert_eq!(
        sdc(&["build"], &fixture("ok"), Some(&out)).status.code(),
        Some(0)
    );
    let text = std::fs::read_to_string(out.join("guides/tk6/guide.json")).unwrap();
    assert!(text.contains("Eight lists deep: the limit."), "{text}");
    assert!(text.len() < 32 * 1024, "{}", text.len());
    let json: serde_json::Value = serde_json::from_str(&text).unwrap();
    let lists = json["prose"]["en"]["checklist"].as_array().unwrap();
    assert_eq!(lists.last().unwrap()["start"], 3);
}

#[test]
fn build_is_deterministic() {
    let (a, b) = (scratch("twice-a"), scratch("twice-b"));
    for out in [&a, &b] {
        assert_eq!(
            sdc(&["build"], &fixture("ok"), Some(out)).status.code(),
            Some(0)
        );
    }
    for id in ["nm1", "tk6"] {
        let rel = format!("guides/{id}/guide.json");
        assert_eq!(
            std::fs::read(a.join(&rel)).unwrap(),
            std::fs::read(b.join(&rel)).unwrap(),
            "{rel}"
        );
    }
}

#[test]
fn build_stops_on_a_check_problem_and_writes_nothing() {
    let out = scratch("build-bad");
    let run = sdc(&["build"], &fixture("bad"), Some(&out));
    assert_eq!(run.status.code(), Some(1));
    let stdout = String::from_utf8(run.stdout).unwrap();
    assert!(stdout.contains("error[SDC063]"), "{stdout}");
    assert_eq!(std::fs::read_dir(&out).unwrap().count(), 0);
}

#[test]
fn the_repository_checks_and_builds() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let (_, got, out) = check(&root);
    assert!(
        got.iter().all(|(_, file, _)| !file.starts_with("guides/")),
        "{out}"
    );
    let run = sdc(&["build"], &root, Some(&scratch("repo")));
    assert_eq!(run.status.code(), Some(0));
}
