//! `sdc build` on lessons (P0-20): scenarios run natively, every step's marker binds to every
//! trace, and the output is deterministic. Each case copies the toy lesson into a scratch root,
//! changes one thing, and checks the diagnostic.
#![forbid(unsafe_code)]
#![expect(
    clippy::unwrap_used,
    reason = "test helpers outside #[test] functions; a broken fixture should fail loudly"
)]

use std::path::{Path, PathBuf};
use std::process::{Command, Output};

const TOY: &str = "lessons/toy-request-response";

fn repo_toy() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .join(TOY)
}

/// A fresh scratch root holding a copy of the toy lesson; `edit` changes its `lesson.toml`
/// and `steps.en.md` texts.
fn root(name: &str, edit: impl Fn(&str, &str) -> (String, String)) -> PathBuf {
    let dir = Path::new(env!("CARGO_TARGET_TMPDIR"))
        .join("sdc-build")
        .join(name);
    let _ = std::fs::remove_dir_all(&dir);
    let lesson = dir.join(TOY);
    std::fs::create_dir_all(&lesson).unwrap();
    let toml = std::fs::read_to_string(repo_toy().join("lesson.toml")).unwrap();
    let steps = std::fs::read_to_string(repo_toy().join("steps.en.md")).unwrap();
    let (toml, steps) = edit(&toml, &steps);
    std::fs::write(lesson.join("lesson.toml"), toml).unwrap();
    std::fs::write(lesson.join("steps.en.md"), steps).unwrap();
    dir
}

fn build(root: &Path, out: &Path) -> Output {
    Command::new(env!("CARGO_BIN_EXE_sdc"))
        .args(["build", "--root"])
        .arg(root)
        .arg("--out")
        .arg(out)
        .output()
        .unwrap()
}

fn stdout(o: &Output) -> String {
    String::from_utf8(o.stdout.clone()).unwrap()
}

fn read_tree(dir: &Path, base: &Path, out: &mut Vec<(String, Vec<u8>)>) {
    for e in std::fs::read_dir(dir).unwrap() {
        let p = e.unwrap().path();
        if p.is_dir() {
            read_tree(&p, base, out);
        } else {
            let rel = p.strip_prefix(base).unwrap().to_string_lossy().into_owned();
            out.push((rel, std::fs::read(&p).unwrap()));
        }
    }
}

fn tree(dir: &Path) -> Vec<(String, Vec<u8>)> {
    let mut out = Vec::new();
    read_tree(dir, dir, &mut out);
    out.sort();
    out
}

/// A broken build writes nothing and says what and where.
fn fails(name: &str, edit: impl Fn(&str, &str) -> (String, String)) -> String {
    let root = root(name, edit);
    let out = root.join("out");
    let result = build(&root, &out);
    assert_eq!(result.status.code(), Some(1), "{}", stdout(&result));
    assert!(!out.exists(), "a failed build must write nothing");
    stdout(&result)
}

#[test]
fn the_toy_lesson_builds() {
    let root = root("ok", |t, s| (t.to_owned(), s.to_owned()));
    let out = root.join("out");
    let result = build(&root, &out);
    assert_eq!(result.status.code(), Some(0), "{}", stdout(&result));
    let files: Vec<String> = tree(&out).into_iter().map(|(f, _)| f).collect();
    assert_eq!(
        files,
        [
            "lessons/toy/lesson.json",
            "traces/toy/fixed-reply-lost.json",
            "traces/toy/happy-path.json",
            "traces/toy/naive-reply-lost.json",
        ]
    );
    let lesson = std::fs::read_to_string(out.join("lessons/toy/lesson.json")).unwrap();
    assert!(lesson.contains("\"traces\""), "{lesson}");
    assert!(lesson.contains("\"kind\": \"paragraph\""), "{lesson}");
    let trace = std::fs::read_to_string(out.join("traces/toy/naive-reply-lost.json")).unwrap();
    assert!(trace.starts_with("{\"schema_version\":\"1.0\",\"model\":\"request-response\""));
    assert!(trace.contains("\"marker\":\"done\""));
    assert!(!trace.contains(' '), "compact JSON has no spaces here");
}

#[test]
fn two_builds_give_identical_bytes() {
    let root = root("twice", |t, s| (t.to_owned(), s.to_owned()));
    let (a, b) = (root.join("out-a"), root.join("out-b"));
    assert_eq!(build(&root, &a).status.code(), Some(0));
    assert_eq!(build(&root, &b).status.code(), Some(0));
    assert_eq!(tree(&a), tree(&b));
}

#[test]
fn an_unbound_step_fails_the_build_naming_lesson_scenario_and_step() {
    let text = fails("unbound", |t, s| {
        // The `retry` marker is in two scenarios, not in the happy path.
        let t = t.replacen("marker = \"done\"", "marker = \"retry\"", 1);
        (t, s.to_owned())
    });
    assert!(text.contains("error[SDC071]"), "{text}");
    assert!(
        text.contains("lesson `toy`, scenario `happy-path`, step `key-found`: marker `retry` is not in the trace"),
        "{text}"
    );
    assert!(!text.contains("scenario `naive-reply-lost`"), "{text}");
}

#[test]
fn a_marker_no_run_reaches_fails_every_scenario() {
    let text = fails("never", |t, s| {
        (
            t.replacen("marker = \"start\"", "marker = \"nowhere\"", 1),
            s.to_owned(),
        )
    });
    for scenario in ["happy-path", "naive-reply-lost", "fixed-reply-lost"] {
        assert!(
            text.contains(&format!("scenario `{scenario}`, step `stakes`")),
            "{text}"
        );
    }
}

#[test]
fn an_unknown_model_names_the_scenario() {
    let text = fails("model", |t, s| {
        (
            t.replacen("model = \"request-response\"", "model = \"ledger\"", 1),
            s.to_owned(),
        )
    });
    assert!(text.contains("error[SDC072]"), "{text}");
    assert!(
        text.contains("scenario `happy-path`: no model `ledger`"),
        "{text}"
    );
}

#[test]
fn a_refused_run_is_reported() {
    let text = fails("params", |t, s| {
        (
            t.replacen("variant = \"fixed\"", "variant = \"bogus\"", 1),
            s.to_owned(),
        )
    });
    assert!(text.contains("error[SDC073]"), "{text}");
    assert!(
        text.contains("scenario `happy-path`: the run failed"),
        "{text}"
    );
}

#[test]
fn a_fault_that_never_happens_is_reported() {
    let text = fails("nofault", |t, s| {
        (
            t.replacen(
                "kind = \"drop\", target = \"service-to-client\"",
                "kind = \"drop\", target = \"service-to-client\", params = { nth = { qty = \"9\", unit = \"messages\" } }",
                1,
            ),
            s.to_owned(),
        )
    });
    assert!(text.contains("error[SDC074]"), "{text}");
    assert!(text.contains("fault `lose-reply` took no effect"), "{text}");
}

#[test]
fn markdown_with_no_node_is_refused() {
    let text = fails("image", |t, s| {
        (
            t.to_owned(),
            s.replacen("The app sends", "![chart](x.png) The app sends", 1),
        )
    });
    assert!(text.contains("error[SDC076]"), "{text}");
    assert!(text.contains("steps.en.md:"), "{text}");
}

#[test]
fn a_check_error_stops_the_build_before_any_run() {
    let text = fails("check", |t, s| {
        (
            t.replacen("slug = \"request-response\"", "slug = \"other\"", 1),
            s.to_owned(),
        )
    });
    assert!(text.contains("error[SDC004]"), "{text}");
}

/// Pseudo-random lower-case and digit words from a fixed seed: they hardly compress.
fn noise_steps() -> String {
    let mut state: u64 = 0x2545_f491_4f6c_dd1d;
    let mut next = move || {
        state = state
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1_442_695_040_888_963_407);
        state >> 33
    };
    let alphabet = b"abcdefghijklmnopqrstuvwxyz0123456789";
    let mut out = String::new();
    for id in [
        "stakes",
        "first-attempt",
        "reply-lost",
        "key-found",
        "compare",
        "costs",
        "when-not",
        "audit",
        "decide",
    ] {
        out.push_str("## ");
        out.push_str(id);
        out.push_str("\n\n");
        for _ in 0..40 {
            for _ in 0..110 {
                let i = usize::try_from(next() % 36).unwrap();
                out.push(char::from(*alphabet.get(i).unwrap()));
            }
            out.push(' ');
        }
        out.push_str("\n\n");
    }
    out
}

#[test]
fn a_lesson_over_the_size_budget_fails_the_build() {
    let text = fails("budget", |t, _| (t.to_owned(), noise_steps()));
    assert!(text.contains("error[SDC075]"), "{text}");
    assert!(text.contains("lesson `toy` has about"), "{text}");
    assert!(text.contains("the budget is 20480"), "{text}");
}

#[cfg(unix)]
#[test]
fn output_is_not_written_through_a_symlink() {
    let root = root("symlink", |t, s| (t.to_owned(), s.to_owned()));
    let real = root.join("real");
    std::fs::create_dir_all(&real).unwrap();
    let link = root.join("link");
    std::os::unix::fs::symlink(&real, &link).unwrap();
    let result = build(&root, &link);
    assert_eq!(result.status.code(), Some(1));
    assert_eq!(std::fs::read_dir(&real).unwrap().count(), 0);
}
