//! `sdc build` on lessons (P0-20): scenarios run natively, every step's marker binds to the
//! trace of the scenario its part plays, and the output is deterministic. Each case copies the
//! toy lesson into a scratch root, changes one thing, and checks the diagnostic.
#![forbid(unsafe_code)]
#![expect(
    clippy::unwrap_used,
    reason = "test helpers outside #[test] functions; a broken fixture should fail loudly"
)]

use std::fmt::Write as _;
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
    // The repository's control notes, which a schema 1.2 lens note's control must name.
    let controls = dir.join("kb/controls");
    std::fs::create_dir_all(&controls).unwrap();
    let repo_controls = repo_toy().join("../../kb/controls");
    for e in std::fs::read_dir(repo_controls).unwrap() {
        let p = e.unwrap().path();
        std::fs::copy(&p, controls.join(p.file_name().unwrap())).unwrap();
    }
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

/// The scenario each step of the toy lesson plays, in step order, when no part but naive,
/// break and fix names one.
const TOY_PLAYED: [&str; 9] = [
    "fixed-reply-lost",
    "naive-reply-lost",
    "naive-reply-lost",
    "fixed-reply-lost",
    "fixed-reply-lost",
    "fixed-reply-lost",
    "fixed-reply-lost",
    "fixed-reply-lost",
    "fixed-reply-lost",
];

/// `steps[].scenario` of a compiled lesson.
fn played(doc: &serde_json::Value) -> Vec<String> {
    doc["steps"]
        .as_array()
        .unwrap()
        .iter()
        .map(|s| s["scenario"].as_str().unwrap().to_owned())
        .collect()
}

/// Builds the toy lesson with `edit` applied to its `lesson.toml`; the output tree.
fn built(name: &str, edit: impl Fn(&str) -> String) -> (Vec<(String, Vec<u8>)>, serde_json::Value) {
    let root = root(name, |t, s| (edit(t), s.to_owned()));
    let out = root.join("out");
    let result = build(&root, &out);
    assert_eq!(result.status.code(), Some(0), "{}", stdout(&result));
    let doc = std::fs::read_to_string(out.join("lessons/toy/lesson.json")).unwrap();
    (tree(&out), serde_json::from_str(&doc).unwrap())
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
    // Schema 1.1 (P0-82, ruling on #103): titles and outcome texts by language, plain
    // strings; the step bodies stay where they were, under prose.
    let doc: serde_json::Value = serde_json::from_str(&lesson).unwrap();
    assert_eq!(doc["schema_version"], "1.1");
    let steps = doc["steps"].as_array().unwrap();
    for step in steps {
        let id = step["id"].as_str().unwrap();
        assert!(
            step.get("body").is_none() && step.get("title").is_none(),
            "{step}"
        );
        assert!(
            doc["titles"]["en"][id]
                .as_str()
                .is_some_and(|t| !t.is_empty()),
            "{id}"
        );
        assert!(doc["prose"]["en"][id].is_array(), "{id}");
    }
    assert_eq!(doc["titles"]["en"]["reply-lost"], "The reply is lost");
    assert!(doc["prose"]["en"].get("Outcomes").is_none());
    let outcomes = doc["outcomes"].as_array().unwrap();
    assert_eq!(outcomes.len(), 3);
    for o in outcomes {
        assert_eq!(o.as_object().unwrap().len(), 2, "id and step only: {o}");
        let id = o["id"].as_str().unwrap();
        assert!(doc["outcome_texts"]["en"][id].as_str().is_some(), "{id}");
        assert!(steps.iter().any(|s| s["id"] == o["step"]), "{o}");
    }
    // The build resolves the scenario each step plays (P0-82, #161, #166): the part's own, else
    // the fix scenario. The toy lesson names none for stakes, so the stakes step plays the fix
    // scenario, as it always did.
    assert_eq!(played(&doc), TOY_PLAYED, "{lesson}");
    assert_eq!(doc["default_scenario"], "fixed-reply-lost");
    let trace = std::fs::read_to_string(out.join("traces/toy/naive-reply-lost.json")).unwrap();
    assert!(trace.starts_with("{\"schema_version\":\"1.0\",\"model\":\"request-response\""));
    assert!(trace.contains("\"marker\":\"done\""));
    assert!(!trace.contains(' '), "compact JSON has no spaces here");
}

#[test]
fn a_part_that_names_a_scenario_plays_it_and_the_other_parts_play_the_same_traces() {
    // #161: the stakes part names the happy path, and the trade-offs part the naive run.
    let (named, doc) = built("named-parts", |t| {
        t.replacen(
            "[parts.stakes]\n",
            "[parts.stakes]\nscenario = \"happy-path\"\n",
            1,
        )
        .replacen(
            "[parts.trade-offs]\n",
            "[parts.trade-offs]\nscenario = \"naive-reply-lost\"\n",
            1,
        )
    });
    let mut want = TOY_PLAYED.map(str::to_owned);
    want[0] = "happy-path".to_owned();
    want[5] = "naive-reply-lost".to_owned();
    assert_eq!(played(&doc), want);
    // The page's default does not move because a part names a scenario.
    assert_eq!(doc["default_scenario"], "fixed-reply-lost");
    // A lesson that names none builds to the same traces: the new field changes no run.
    let (plain, plain_doc) = built("unnamed-parts", str::to_owned);
    assert_eq!(played(&plain_doc), TOY_PLAYED);
    for ((file, a), (_, b)) in named.iter().zip(&plain) {
        if file.starts_with("traces/") {
            assert_eq!(a, b, "{file}");
        }
    }
    // Naming the scenario the fallback would have picked is the same as naming none.
    let (same, same_doc) = built("fallback-named", |t| {
        t.replacen(
            "[parts.stakes]\n",
            "[parts.stakes]\nscenario = \"fixed-reply-lost\"\n",
            1,
        )
    });
    assert_eq!(played(&same_doc), TOY_PLAYED);
    assert_eq!(same.len(), plain.len());
}

#[test]
fn a_step_binds_to_the_scenario_its_part_names() {
    // `replayed` is only in the fix run: the stakes step passes while stakes plays the fix
    // scenario by default, and fails once the stakes part names the happy path.
    let edit = |scenario: &str| {
        let scenario = scenario.to_owned();
        move |t: &str, s: &str| {
            let t = t
                .replacen("marker = \"start\"", "marker = \"replayed\"", 1)
                .replacen(
                    "[parts.stakes]\n",
                    &format!("[parts.stakes]\nscenario = \"{scenario}\"\n"),
                    1,
                );
            (t, s.to_owned())
        }
    };
    let root = root("stakes-fix", edit("fixed-reply-lost"));
    let out = root.join("out");
    let result = build(&root, &out);
    assert_eq!(result.status.code(), Some(0), "{}", stdout(&result));
    let text = fails("stakes-happy", edit("happy-path"));
    assert!(
        text.contains("scenario `happy-path`, step `stakes`: marker `replayed`"),
        "{text}"
    );
    assert_eq!(text.matches("error[SDC071]").count(), 1, "{text}");
}

#[test]
fn a_part_that_names_an_unknown_scenario_is_refused() {
    let text = fails("unknown-part-scenario", |t, s| {
        (
            t.replacen(
                "[parts.stakes]\n",
                "[parts.stakes]\nscenario = \"no-such-run\"\n",
                1,
            ),
            s.to_owned(),
        )
    });
    assert!(text.contains("parts.stakes.scenario"), "{text}");
    assert!(text.contains("no-such-run"), "{text}");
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
fn a_marker_only_in_another_parts_scenario_fails() {
    let text = fails("unbound", |t, s| {
        // `replayed` is in the fix run only; the break step plays `naive-reply-lost`.
        let t = t.replacen("marker = \"charged\"", "marker = \"replayed\"", 1);
        (t, s.to_owned())
    });
    assert!(text.contains("error[SDC071]"), "{text}");
    assert!(
        text.contains("lesson `toy`, scenario `naive-reply-lost`, step `reply-lost`: marker `replayed` is not in the trace of the scenario the step's part plays"),
        "{text}"
    );
    assert!(!text.contains("scenario `fixed-reply-lost`"), "{text}");
    assert!(!text.contains("scenario `happy-path`"), "{text}");
}

#[test]
fn a_marker_need_not_be_in_other_parts_scenarios() {
    // `replayed` is only in the fix run. The fix step plays it, and so does a trade-offs step,
    // which has no scenario of its own; neither needs the naive run or the happy path.
    let root = root("per-part", |t, s| {
        let t = t.replacen(
            "id = \"key-found\"\npart = \"fix\"\ncard = \"mechanism\"\nmarker = \"charged\"",
            "id = \"key-found\"\npart = \"fix\"\ncard = \"mechanism\"\nmarker = \"replayed\"",
            1,
        );
        let t = t.replacen(
            "id = \"costs\"\npart = \"trade-offs\"\ncard = \"trade-off\"\nmarker = \"done\"",
            "id = \"costs\"\npart = \"trade-offs\"\ncard = \"trade-off\"\nmarker = \"replayed\"",
            1,
        );
        assert_eq!(t.matches("marker = \"replayed\"").count(), 2, "{t}");
        (t, s.to_owned())
    });
    let out = root.join("out");
    let result = build(&root, &out);
    assert_eq!(result.status.code(), Some(0), "{}", stdout(&result));
}

#[test]
fn a_marker_no_run_reaches_fails_on_the_scenario_the_part_plays() {
    let text = fails("never", |t, s| {
        (
            t.replacen("marker = \"start\"", "marker = \"nowhere\"", 1),
            s.to_owned(),
        )
    });
    // The stakes part has no scenario, so it plays the fix scenario.
    assert!(
        text.contains("scenario `fixed-reply-lost`, step `stakes`"),
        "{text}"
    );
    assert_eq!(text.matches("error[SDC071]").count(), 1, "{text}");
}

/// Removes the blank-line-separated TOML block that starts with `start`.
fn drop_block(t: &str, start: &str) -> String {
    let (before, rest) = t.split_once(start).unwrap();
    let after = rest.split_once("\n\n").map_or("", |(_, a)| a);
    format!("{before}{after}")
}

/// Removes the `## <id>` section of a steps file, up to the next `## ` heading.
fn drop_section(s: &str, id: &str) -> String {
    let (before, rest) = s.split_once(&format!("## {id}:")).unwrap();
    let after = rest
        .split_once("\n## ")
        .map_or(String::new(), |(_, a)| format!("## {a}"));
    format!("{before}{after}")
}

#[test]
fn a_naive_and_a_fix_step_each_fail_on_their_own_scenario() {
    let text = fails("own-scenario", |t, s| {
        let t = t.replacen(
            "id = \"first-attempt\"\npart = \"naive\"\ncard = \"situation\"\nmarker = \"start\"",
            "id = \"first-attempt\"\npart = \"naive\"\ncard = \"situation\"\nmarker = \"replayed\"",
            1,
        );
        let t = t.replacen(
            "id = \"key-found\"\npart = \"fix\"\ncard = \"mechanism\"\nmarker = \"charged\"",
            "id = \"key-found\"\npart = \"fix\"\ncard = \"mechanism\"\nmarker = \"gave-up\"",
            1,
        );
        (t, s.to_owned())
    });
    assert!(
        text.contains("scenario `naive-reply-lost`, step `first-attempt`: marker `replayed`"),
        "{text}"
    );
    assert!(
        text.contains("scenario `fixed-reply-lost`, step `key-found`: marker `gave-up`"),
        "{text}"
    );
    assert_eq!(text.matches("error[SDC071]").count(), 2, "{text}");
    assert_eq!(text.matches("error[").count(), 2, "{text}");
}

#[test]
fn a_concept_lesson_with_no_scenario_part_plays_the_first_scenario_by_id() {
    // QA's case on #154: authored order `fixed-reply-lost`, `happy-path`, `a-naive`. The site
    // plays the first trace key, and `traces` is sorted by id, so the page plays `a-naive`.
    // A decide step bound to `replayed`, which only the fix run has, must fail there.
    let text = fails("concept-by-id", |t, s| {
        let mut t = t.replacen("kind = \"design\"", "kind = \"concept\"", 1);
        for block in [
            "[parts.naive]",
            "[parts.break]",
            "[parts.fix]",
            "[[steps]]\nid = \"first-attempt\"",
            "[[steps]]\nid = \"reply-lost\"",
            "[[steps]]\nid = \"key-found\"",
            "[[outcomes]]\nid = \"name-the-risk\"",
            "[[outcomes]]\nid = \"use-a-key\"",
        ] {
            t = drop_block(&t, block);
        }
        // Move the fix scenario first, and rename the naive one so that it sorts first.
        let head = "[[scenarios]]\nid = \"fixed-reply-lost\"";
        let (before, rest) = t.split_once(head).unwrap();
        let (body, after) = rest.split_once("\n\n").unwrap();
        let block = format!("{head}{body}\n\n");
        t = format!("{before}{after}").replacen(
            "[[scenarios]]",
            &format!("{block}[[scenarios]]"),
            1,
        );
        let t = t.replace("naive-reply-lost", "a-naive").replacen(
            "id = \"decide\"\npart = \"decide\"\ncard = \"decision\"\nmarker = \"done\"",
            "id = \"decide\"\npart = \"decide\"\ncard = \"decision\"\nmarker = \"replayed\"",
            1,
        );
        let mut s = s.to_owned();
        for id in ["first-attempt", "reply-lost", "key-found"] {
            s = drop_section(&s, id);
        }
        let s = s
            .lines()
            .filter(|l| !l.starts_with("- name-the-risk:") && !l.starts_with("- use-a-key:"))
            .collect::<Vec<_>>()
            .join("\n")
            + "\n";
        (t, s)
    });
    assert!(
        text.contains("scenario `a-naive`, step `decide`: marker `replayed`"),
        "{text}"
    );
    assert_eq!(text.matches("error[").count(), 1, "{text}");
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
    let text = fails("budget", |t, s| (as_1_0(t, s).0, noise_steps()));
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

/// The toy lesson rewritten as schema 1.0: no outcomes, no card titles, no outcome texts.
fn as_1_0(t: &str, s: &str) -> (String, String) {
    let toml = t
        .split("\n[[outcomes]]")
        .next()
        .unwrap()
        .replace("schema_version = \"1.1\"", "schema_version = \"1.0\"");
    let mut steps = String::new();
    for line in s.split("\n## Outcomes").next().unwrap().lines() {
        let line = match line.strip_prefix("## ") {
            Some(h) => format!("## {}", h.split(':').next().unwrap()),
            None => line.to_owned(),
        };
        steps.push_str(&line);
        steps.push('\n');
    }
    (format!("{}\n", toml.trim_end()), steps)
}

#[test]
fn a_1_0_lesson_builds_as_before() {
    let root = root("v1-0", as_1_0);
    let out = root.join("out");
    let result = build(&root, &out);
    assert_eq!(result.status.code(), Some(0), "{}", stdout(&result));
    let lesson = std::fs::read_to_string(out.join("lessons/toy/lesson.json")).unwrap();
    let doc: serde_json::Value = serde_json::from_str(&lesson).unwrap();
    assert_eq!(doc["schema_version"], "1.0");
    let keys: Vec<&String> = doc.as_object().unwrap().keys().collect();
    for k in ["outcomes", "titles", "outcome_texts"] {
        assert!(!keys.iter().any(|x| *x == k), "{k} in a 1.0 lesson.json");
    }
    assert!(doc["prose"]["en"]["stakes"].is_array());
}

#[test]
fn a_1_1_addition_in_a_1_0_lesson_is_refused() {
    let text = fails("v1-0-title", |t, s| {
        let (t, s) = as_1_0(t, s);
        (t, s.replacen("## stakes\n", "## stakes: Stakes\n", 1))
    });
    assert!(text.contains("error[SDC077]"), "{text}");
    assert!(text.contains("card title of step `stakes`"), "{text}");
    let text = fails("v1-0-outcomes", |t, s| {
        let (_, s) = as_1_0(t, s);
        (
            t.replace("schema_version = \"1.1\"", "schema_version = \"1.0\""),
            s,
        )
    });
    assert!(text.contains("error[SDC077]"), "{text}");
}

#[test]
fn outcomes_are_checked_in_both_directions() {
    let text = fails("outcome-step", |t, s| {
        (
            t.replacen("step = \"decide\"", "step = \"nowhere\"", 1),
            s.to_owned(),
        )
    });
    assert!(text.contains("error[SDC078]"), "{text}");
    assert!(text.contains("outcomes[2].step"), "{text}");
    let text = fails("outcome-twice", |t, s| {
        (
            t.replacen("id = \"use-a-key\"", "id = \"name-the-risk\"", 1),
            s.to_owned(),
        )
    });
    assert!(text.contains("error[SDC079]"), "{text}");
    let text = fails("outcome-no-text", |t, s| {
        (
            t.to_owned(),
            s.replacen("- use-a-key: ", "- use-the-key: ", 1),
        )
    });
    assert!(text.contains("error[SDC085]"), "{text}");
    assert!(
        text.contains("outcome `use-a-key` has no text in steps.en.md"),
        "{text}"
    );
    assert!(text.contains("error[SDC086]"), "{text}");
}

#[test]
fn titles_and_outcome_texts_are_plain_and_bounded() {
    let long = "x".repeat(81);
    let text = fails("title-long", |t, s| {
        (t.to_owned(), s.replacen("Your decision", &long, 1))
    });
    assert!(
        text.contains("error[SDC087]") && text.contains("81 characters"),
        "{text}"
    );
    let text = fails("title-markup", |t, s| {
        (
            t.to_owned(),
            s.replacen("Your decision", "Your *decision*", 1),
        )
    });
    assert!(
        text.contains("error[SDC087]") && text.contains("plain text only"),
        "{text}"
    );
    let long = "x".repeat(161);
    let text = fails("outcome-long", |t, s| {
        (
            t.to_owned(),
            s.replacen("Choose a key scope and an expiry.", &long, 1),
        )
    });
    assert!(
        text.contains("error[SDC088]") && text.contains("161 characters"),
        "{text}"
    );
    let text = fails("outcome-markup", |t, s| {
        (
            t.to_owned(),
            s.replacen("Choose a key scope", "Choose a `key` scope", 1),
        )
    });
    assert!(text.contains("error[SDC088]"), "{text}");
}

#[test]
fn raw_html_in_card_text_is_refused() {
    // Titles and outcome texts go through the same parse and the SDC034 and SDC035 checks as
    // the step prose (ruling on #103, condition 8).
    let text = fails("outcome-html", |t, s| {
        (
            t.to_owned(),
            s.replacen(
                "Choose a key scope",
                "<img src=x onerror=alert(1)> Choose a key scope",
                1,
            ),
        )
    });
    assert!(text.contains("error[SDC034]"), "{text}");
    let text = fails("title-html", |t, s| {
        (
            t.to_owned(),
            s.replacen("Your decision", "Your <b>decision</b>", 1),
        )
    });
    assert!(text.contains("error[SDC034]"), "{text}");
    let text = fails("title-link", |t, s| {
        (
            t.to_owned(),
            s.replacen("Your decision", "[Your decision](javascript:alert(1))", 1),
        )
    });
    assert!(text.contains("error[SDC035]"), "{text}");
}

#[test]
fn bidirectional_characters_are_refused() {
    // #113's list: a right-to-left override, an isolate or a zero-width space anywhere in a
    // steps file (body, title or outcome text) is SDC089.
    for (name, from, to) in [
        ("body-bidi", "Set a key scope", "Set a \u{202E}key scope"),
        ("title-bidi", "Your decision", "Your \u{2067}decision"),
        ("outcome-zwsp", "Choose a key", "Choose\u{200B} a key"),
    ] {
        let text = fails(name, |t, s| (t.to_owned(), s.replacen(from, to, 1)));
        assert!(text.contains("error[SDC089]"), "{name}: {text}");
        assert!(text.contains("hidden character U+"), "{name}: {text}");
    }
}

/// Deterministic prose of `words` words from a small vocabulary: English-like text with the
/// repetition of real lessons, neither all one word nor random letters.
fn words(seed: &mut u64, words: usize) -> String {
    const VOCAB: [&str; 48] = [
        "payment", "reply", "retry", "key", "ledger", "customer", "charge", "service", "store",
        "request", "lost", "twice", "once", "amount", "EUR", "account", "balance", "entry",
        "debit", "credit", "the", "a", "and", "then", "when", "its", "with", "without", "after",
        "before", "stores", "checks", "finds", "sends", "returns", "writes", "reads", "timeout",
        "network", "client", "server", "table", "row", "unique", "audit", "trail", "fee", "batch",
    ];
    let mut out = Vec::with_capacity(words);
    for _ in 0..words {
        *seed = seed
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1_442_695_040_888_963_407);
        // The top six bits pick a word; past the vocabulary, a common one.
        let n = usize::try_from(*seed >> 58).unwrap();
        out.push(VOCAB.get(n).copied().unwrap_or("the"));
    }
    out.join(" ")
}

#[test]
fn a_worst_case_lesson_stays_under_the_budget() {
    // Ruling on #103, condition 7: 64 steps with 60-word bodies and 80-character titles, and 8
    // outcomes with 160-character texts, must stay under SDC075 (20 KB gzipped, estimated).
    let root = root("worst-case", |t, _| {
        let mut seed = 7;
        let head = t.split("\n[[steps]]").next().unwrap();
        let mut toml = format!("{head}\n");
        let mut steps = String::from("# Worst case\n");
        let parts = [
            ("stakes", "situation"),
            ("naive", "situation"),
            ("break", "failure"),
            ("fix", "mechanism"),
            ("alternatives", "decision"),
            ("trade-offs", "trade-off"),
            ("when-not", "decision"),
            ("compliance", "evidence"),
        ];
        for n in 0..64 {
            let (part, card) = parts.get(n).copied().unwrap_or(("decide", "decision"));
            let marker = if n == 0 { "start" } else { "done" };
            write!(
                toml,
                "\n[[steps]]\nid = \"step-{n}\"\npart = \"{part}\"\ncard = \"{card}\"\nmarker = \"{marker}\"\n"
            )
            .unwrap();
            let mut title = format!("Step {n} {}", words(&mut seed, 20));
            title.truncate(80);
            let body: Vec<String> = (0..4)
                .map(|_| format!("{}.", words(&mut seed, 15)))
                .collect();
            write!(
                steps,
                "\n## step-{n}: {}\n\n{}\n",
                title.trim_end(),
                body.join(" ")
            )
            .unwrap();
        }
        steps.push_str("\n## Outcomes\n\n");
        for (n, step) in (0..64).step_by(8).enumerate() {
            write!(
                toml,
                "\n[[outcomes]]\nid = \"outcome-{n}\"\nstep = \"step-{step}\"\n"
            )
            .unwrap();
            let mut text = words(&mut seed, 40);
            text.truncate(160);
            writeln!(steps, "- outcome-{n}: {}", text.trim_end()).unwrap();
        }
        (toml, steps)
    });
    let out = root.join("out");
    let result = build(&root, &out);
    let text = format!(
        "{}{}",
        stdout(&result),
        String::from_utf8_lossy(&result.stderr)
    );
    assert_eq!(result.status.code(), Some(0), "{text}");
    // "lesson toy: <raw> bytes, about <gzip> gzipped". Measured at P0-82: 55,595 bytes raw,
    // about 10,755 gzipped. It must stay under 14 KB, the low end of the effective budget on
    // the wire (docs/sdc-errors.md), so the limits leave room for less repetitive prose.
    let gzip: usize = text
        .lines()
        .find_map(|l| l.split("about ").nth(1)?.split(' ').next()?.parse().ok())
        .unwrap();
    assert!(gzip < 14 * 1024, "{text}");
    let lesson = std::fs::read_to_string(out.join("lessons/toy/lesson.json")).unwrap();
    let doc: serde_json::Value = serde_json::from_str(&lesson).unwrap();
    assert_eq!(doc["titles"]["en"].as_object().unwrap().len(), 64);
    assert_eq!(doc["outcome_texts"]["en"].as_object().unwrap().len(), 8);
}

/// The toy lesson as schema 1.2 (P0-83), with every step companion: a stage on every playing
/// step, a predict question, app views and lens notes, and their texts in the steps file.
fn as_1_2(t: &str, s: &str) -> (String, String) {
    let add = |t: String, step: &str, lines: &str| {
        let at = format!("id = \"{step}\"\n");
        let start = t.find(&at).unwrap();
        let end = t[start..]
            .find("\n\n")
            .map_or(t.len(), |n| start.saturating_add(n));
        format!("{}\n{lines}{}", &t[..end], &t[end..])
    };
    let mut t = t.replace("schema_version = \"1.1\"", "schema_version = \"1.2\"");
    t = add(
        t,
        "stakes",
        "stage = \"request\"\napp = { screen = \"idle\" }",
    );
    t = add(
        t,
        "first-attempt",
        "stage = \"request\"\npredict = { options = [\"retry\", \"wait\"], answer = \"retry\", reveal = \"reply-lost\" }\napp = { screen = \"sending\" }",
    );
    t = add(
        t,
        "reply-lost",
        "stage = \"reply\"\napp = { screen = \"unknown\" }",
    );
    t = add(
        t,
        "key-found",
        "stage = \"retry\"\nlens = [{ kind = \"attacker\", id = \"replayed-request\" }, { kind = \"audit\", id = \"key-log\", control = \"ledger-reconciliation\" }]",
    );
    t = add(t, "compare", "stage = \"reply\"");
    t = add(
        t,
        "audit",
        "lens = [{ kind = \"audit\", id = \"key-log\", control = \"ledger-reconciliation\" }]",
    );
    let s = format!(
        "{s}\n## Predict\n\n- first-attempt: What should the app do when no reply comes?\n  - retry: Send the same payment again.\n  - wait: Wait for the reply.\n  - Reason: The key makes the second request safe, so the app retries.\n\n## Lens\n\n- replayed-request: A copied request sent again finds the stored reply, so it charges nothing.\n- key-log: The key table records each payment once, with its stored reply.\n"
    );
    (t, s)
}

#[test]
fn a_1_2_lesson_builds_its_companions_and_their_texts() {
    let root = root("v1-2", as_1_2);
    let out = root.join("out");
    let result = build(&root, &out);
    assert_eq!(result.status.code(), Some(0), "{}", stdout(&result));
    let text = std::fs::read_to_string(out.join("lessons/toy/lesson.json")).unwrap();
    let doc: serde_json::Value = serde_json::from_str(&text).unwrap();
    assert_eq!(doc["schema_version"], "1.2");
    let steps = &doc["steps"];
    assert_eq!(steps[0]["stage"], "request");
    assert_eq!(steps[0]["app"]["screen"], "idle");
    assert_eq!(steps[1]["predict"]["reveal"], "reply-lost");
    assert_eq!(steps[1]["predict"]["options"][1], "wait");
    assert_eq!(steps[3]["lens"][1]["control"], "ledger-reconciliation");
    // A step without a companion carries none of the keys.
    let costs = steps[5].as_object().unwrap();
    for k in ["stage", "predict", "app", "lens"] {
        assert!(!costs.contains_key(k), "{k} on a step without it");
    }
    let q = &doc["predict_texts"]["en"]["first-attempt"];
    assert_eq!(q["question"], "What should the app do when no reply comes?");
    assert_eq!(q["options"]["retry"], "Send the same payment again.");
    assert_eq!(
        q["reason"],
        "The key makes the second request safe, so the app retries."
    );
    assert_eq!(
        doc["lens_texts"]["en"]["key-log"],
        "The key table records each payment once, with its stored reply."
    );
    // The text sections are no step's prose.
    let prose = doc["prose"]["en"].as_object().unwrap();
    assert!(!prose.contains_key("Predict") && !prose.contains_key("Lens"));
    assert_eq!(prose.len(), 9);
    // The 1.1 parts are still there.
    assert!(doc["titles"]["en"]["stakes"].is_string());
}

#[test]
fn a_1_2_lesson_without_companions_has_empty_text_maps() {
    let root = root("v1-2-bare", |t, s| {
        (
            t.replace("schema_version = \"1.1\"", "schema_version = \"1.2\""),
            s.to_owned(),
        )
    });
    let out = root.join("out");
    let result = build(&root, &out);
    assert_eq!(result.status.code(), Some(0), "{}", stdout(&result));
    let text = std::fs::read_to_string(out.join("lessons/toy/lesson.json")).unwrap();
    let doc: serde_json::Value = serde_json::from_str(&text).unwrap();
    assert_eq!(doc["predict_texts"], serde_json::json!({ "en": {} }));
    assert_eq!(doc["lens_texts"], serde_json::json!({ "en": {} }));
}

#[test]
fn a_1_2_addition_in_a_1_1_lesson_is_refused() {
    let text = fails("v1-1-stage", |t, s| {
        let (t, _) = as_1_2(t, s);
        (
            t.replace("schema_version = \"1.2\"", "schema_version = \"1.1\""),
            s.to_owned(),
        )
    });
    assert!(text.contains("error[SDC077]"), "{text}");
    assert!(text.contains("`stage` on step `stakes`"), "{text}");
    let text = fails("v1-1-predict-text", |t, s| {
        let (_, s) = as_1_2(t, s);
        (t.to_owned(), s)
    });
    assert!(text.contains("error[SDC077]"), "{text}");
    assert!(text.contains("`## Predict` section"), "{text}");
    assert!(text.contains("`## Lens` section"), "{text}");
    assert!(!text.contains("SDC031"), "{text}");
}

/// `lesson.json` of the toy lesson after `edit`.
fn toy_json(case: &str, edit: impl Fn(&str, &str) -> (String, String)) -> String {
    let root = root(case, edit);
    let out = root.join("out");
    let result = build(&root, &out);
    assert_eq!(result.status.code(), Some(0), "{case}: {}", stdout(&result));
    std::fs::read_to_string(out.join("lessons/toy/lesson.json")).unwrap()
}

/// The toy lesson as schema 1.3, with `inspect = <value>` on `step`.
fn inspected(toml: &str, step: &str, value: &str) -> String {
    let id = format!("[[steps]]\nid = \"{step}\"\n");
    assert!(toml.contains(&id), "{step}");
    toml.replace("schema_version = \"1.1\"", "schema_version = \"1.3\"")
        .replacen(&id, &format!("{id}inspect = {value}\n"), 1)
}

#[test]
fn schema_1_3_adds_only_the_inspect_switch() {
    let as_version = |v: &'static str| {
        move |t: &str, s: &str| {
            (
                t.replace(
                    "schema_version = \"1.1\"",
                    &format!("schema_version = \"{v}\""),
                ),
                s.to_owned(),
            )
        }
    };
    let v12 = toy_json("v1-2-plain", as_version("1.2"));
    let v13 = toy_json("v1-3-plain", as_version("1.3"));
    let as_1_3 = v12.replacen(
        "\"schema_version\": \"1.2\"",
        "\"schema_version\": \"1.3\"",
        1,
    );
    assert_ne!(v12, as_1_3);
    assert_eq!(v13, as_1_3, "a 1.3 lesson with no switch");
    let off = toy_json("v1-3-off", |t, s| {
        (inspected(t, "key-found", "false"), s.to_owned())
    });
    assert_eq!(off, v13, "inspect = false is the default");

    let on = toy_json("v1-3-on", |t, s| {
        (inspected(t, "key-found", "true"), s.to_owned())
    });
    let mut doc: serde_json::Value = serde_json::from_str(&on).unwrap();
    assert_eq!(doc["steps"][3]["id"], "key-found");
    let step = doc["steps"][3].as_object_mut().unwrap();
    assert_eq!(step.remove("inspect"), Some(serde_json::json!(true)));
    let plain: serde_json::Value = serde_json::from_str(&v13).unwrap();
    assert_eq!(doc, plain, "the switch is the only change");
}

#[test]
fn a_1_3_addition_in_a_1_2_lesson_is_refused() {
    let text = fails("v1-2-inspect", |t, s| {
        let t = inspected(t, "key-found", "true");
        (
            t.replace("schema_version = \"1.3\"", "schema_version = \"1.2\""),
            s.to_owned(),
        )
    });
    assert!(text.contains("error[SDC077]"), "{text}");
    assert!(
        text.contains(
            "steps[3].inspect: `inspect` on step `key-found` needs schema_version = \"1.3\""
        ),
        "{text}"
    );
}

#[test]
fn a_marked_step_needs_a_message() {
    // `decide` shows the last marker again, so it plays nothing.
    let text = fails("inspect-no-events", |t, s| {
        (inspected(t, "decide", "true"), s.to_owned())
    });
    assert!(text.contains("error[SDC111]"), "{text}");
    assert!(
        text.contains(
            "steps[8].inspect: step `decide` has `inspect = true`, but it plays no events of its own"
        ),
        "{text}"
    );
    // `compare` starts at the last event of the run, which sends nothing.
    let text = fails("inspect-no-send", |t, s| {
        (inspected(t, "compare", "true"), s.to_owned())
    });
    assert!(text.contains("error[SDC111]"), "{text}");
    assert!(
        text.contains("but it sends no message in scenario `fixed-reply-lost`"),
        "{text}"
    );
    // The place is the switch, on the line after the step id.
    let toml = std::fs::read_to_string(
        Path::new(env!("CARGO_TARGET_TMPDIR"))
            .join("sdc-build/inspect-no-send")
            .join(TOY)
            .join("lesson.toml"),
    )
    .unwrap();
    let line = toml.lines().position(|l| l == "inspect = true").unwrap();
    let at = format!("lesson.toml:{}:11: ", line.saturating_add(1));
    assert!(text.contains(&at), "{at}: {text}");
}

/// The toy model writes no content. A 1.3 lesson can still mark its steps; a 1.4 lesson cannot.
#[test]
fn a_marked_step_of_a_1_4_lesson_needs_content() {
    let text = fails("inspect-no-content", |t, s| {
        let t = inspected(t, "key-found", "true");
        (
            t.replace("schema_version = \"1.3\"", "schema_version = \"1.4\""),
            s.to_owned(),
        )
    });
    assert!(text.contains("error[SDC116]"), "{text}");
    assert!(
        text.contains(
            "steps[3].inspect: step `key-found` has `inspect = true`, but it sends no message with content in scenario `fixed-reply-lost`"
        ),
        "{text}"
    );
    assert!(!text.contains("SDC111"), "{text}");
}

#[test]
fn a_missing_marker_is_reported_as_such_on_a_marked_step() {
    let text = fails("inspect-no-marker", |t, s| {
        (
            inspected(t, "compare", "true").replace(
                "card = \"decision\"\nmarker = \"done\"",
                "card = \"decision\"\nmarker = \"nowhere\"",
            ),
            s.to_owned(),
        )
    });
    assert!(text.contains("error[SDC071]"), "{text}");
    assert!(!text.contains("SDC111"), "{text}");
}

/// Field notes are schema 1.4 (P1-279, slice 2). A `## Fields` section in an older lesson is an
/// error, so no reader sees half a feature.
#[test]
fn a_fields_section_is_not_in_schema_1_3() {
    let text = fails("v1-3-fields", |t, s| {
        (
            inspected(t, "key-found", "true"),
            format!("{s}\n## Fields\n\n- key: The app makes this key one time.\n"),
        )
    });
    assert!(text.contains("error[SDC077]"), "{text}");
    assert!(
        text.contains("a `## Fields` section needs schema_version = \"1.4\""),
        "{text}"
    );
    assert!(!text.contains("error[SDC031]"), "{text}");
}

#[test]
fn companion_rules_have_their_codes() {
    let case = |name: &str, from: &str, to: &str, code: &str| {
        let text = fails(name, |t, s| {
            let (t, s) = as_1_2(t, s);
            assert!(t.contains(from), "{name}: {from}");
            (t.replacen(from, to, 1), s)
        });
        assert!(text.contains(&format!("error[{code}]")), "{name}: {text}");
    };
    case(
        "reveal-earlier",
        "reveal = \"reply-lost\"",
        "reveal = \"stakes\"",
        "SDC103",
    );
    case(
        "reveal-other-scenario",
        "reveal = \"reply-lost\"",
        "reveal = \"key-found\"",
        "SDC103",
    );
    // The question of `first-attempt` is open until `reply-lost`, which asks one of its own.
    case(
        "predict-overlap",
        "stage = \"reply\"\napp",
        "stage = \"reply\"\npredict = { options = [\"a\", \"b\"], answer = \"a\", reveal = \"key-found\" }\napp",
        "SDC110",
    );
    case(
        "stage-missing",
        "stage = \"reply\"\napp = { screen = \"unknown\" }",
        "app = { screen = \"unknown\" }",
        "SDC104",
    );
    case(
        "scope-without-control",
        "{ kind = \"attacker\", id = \"replayed-request\" }",
        "{ kind = \"scope\", id = \"replayed-request\" }",
        "SDC105",
    );
    case(
        "two-amounts-on-idle",
        "app = { screen = \"idle\" }",
        "app = { screen = \"idle\", amounts = [\"a\", \"b\"] }",
        "SDC108",
    );
    case(
        "pending-off-a-statement",
        "app = { screen = \"idle\" }",
        "app = { screen = \"idle\", amounts = [{ value = \"a\", pending = true }] }",
        "SDC108",
    );
    case(
        "answer-not-an-option",
        "answer = \"retry\"",
        "answer = \"refund\"",
        "SDC024",
    );
    let text = fails("four-predicts", |t, s| {
        let (mut t, s) = as_1_2(t, s);
        for (step, marker) in [
            ("stakes", "start"),
            ("reply-lost", "charged"),
            ("key-found", "charged"),
        ] {
            let _ = marker;
            t = t.replacen(
                &format!("id = \"{step}\"\n"),
                &format!(
                    "id = \"{step}\"\npredict = {{ options = [\"a\", \"b\"], answer = \"a\", reveal = \"compare\" }}\n"
                ),
                1,
            );
        }
        (t, s)
    });
    assert!(text.contains("error[SDC102]"), "{text}");
}

#[test]
fn predict_and_lens_texts_are_checked_in_both_directions() {
    let case = |name: &str, from: &str, to: &str, code: &str, says: &str| {
        let text = fails(name, |t, s| {
            let (t, s) = as_1_2(t, s);
            assert!(s.contains(from), "{name}: {from}");
            (t, s.replacen(from, to, 1))
        });
        assert!(text.contains(&format!("error[{code}]")), "{name}: {text}");
        assert!(text.contains(says), "{name}: {text}");
    };
    case(
        "no-question",
        "- first-attempt: What should the app do when no reply comes?\n  - retry: Send the same payment again.\n  - wait: Wait for the reply.\n  - Reason: The key makes the second request safe, so the app retries.\n",
        "",
        "SDC106",
        "the predict question of step `first-attempt` has no text in steps.en.md",
    );
    case(
        "no-option-text",
        "  - wait: Wait for the reply.\n",
        "",
        "SDC106",
        "option `wait` of the predict question of step `first-attempt` has no text in steps.en.md",
    );
    case(
        "text-for-no-predict",
        "- first-attempt:",
        "- stakes:",
        "SDC106",
        "`stakes` is not a step with a predict question",
    );
    case(
        "extra-option",
        "  - wait: Wait for the reply.\n",
        "  - wait: Wait for the reply.\n  - refund: Refund it.\n",
        "SDC106",
        "option `refund` is not an option",
    );
    case(
        "question-with-emphasis",
        "when no reply comes?",
        "when *no* reply comes?",
        "SDC106",
        "plain text only",
    );
    case(
        "question-too-long",
        "What should the app do when no reply comes?",
        &"long ".repeat(29),
        "SDC106",
        "has 144 characters; the limit is 140",
    );
    case(
        "option-without-list",
        "  - retry: Send the same payment again.\n  - wait: Wait for the reply.\n  - Reason: The key makes the second request safe, so the app retries.\n",
        "",
        "SDC106",
        "each with a bulleted list",
    );
    case(
        "no-lens-text",
        "- key-log: The key table records each payment once, with its stored reply.\n",
        "",
        "SDC107",
        "lens note `key-log` has no text in steps.en.md",
    );
    case(
        "lens-text-for-no-note",
        "- key-log:",
        "- key-book:",
        "SDC107",
        "lens note `key-book` is on no step",
    );
    case(
        "lens-text-with-link",
        "records each payment once, with its stored reply.",
        "records each payment once, with [its stored reply](https://example.org).",
        "SDC107",
        "plain text only",
    );
    case(
        "lens-twice",
        "## Lens\n",
        "## Lens\n\n- key-log: Once.\n\n## Lens\n",
        "SDC107",
        "a second `## Lens` section",
    );
}

/// Bounds (the parser lessons: every new list is capped, and a lesson at the caps is refused
/// cleanly or built, never half read). A list over its cap is a shape error with its path.
#[test]
fn companion_lists_over_their_caps_are_refused_with_the_field() {
    let text = fails("four-lens-notes", |t, s| {
        let (t, s) = as_1_2(t, s);
        let four = (0..4)
            .map(|n| format!("{{ kind = \"attacker\", id = \"n{n}\" }}"))
            .collect::<Vec<_>>()
            .join(", ");
        (
            t.replacen(
                "lens = [{ kind = \"audit\", id = \"key-log\", control = \"ledger-reconciliation\" }]",
                &format!("lens = [{four}]"),
                1,
            ),
            s,
        )
    });
    assert!(text.contains("error[SDC013]"), "{text}");
    assert!(text.contains("steps[7].lens"), "{text}");
    let text = fails("six-options", |t, s| {
        let (t, s) = as_1_2(t, s);
        (
            t.replacen(
                "options = [\"retry\", \"wait\"]",
                "options = [\"a\", \"b\", \"c\", \"d\", \"e\", \"f\"]",
                1,
            ),
            s,
        )
    });
    assert!(text.contains("error[SDC013]"), "{text}");
    assert!(text.contains("steps[1].predict.options"), "{text}");
}

/// Three predict questions of five options and twelve lens notes (one of each kind on four
/// steps), every text at its limit, still build under the lesson data budget.
#[test]
fn a_1_2_lesson_at_the_text_limits_stays_under_the_budget() {
    let root = root("v1-2-limits", |t, s| {
        let mut seed = 11;
        let (mut t, s) = as_1_2(t, s);
        let mut s = s.split("\n## Predict").next().unwrap().to_owned();
        let options = "options = [\"o1\", \"o2\", \"o3\", \"o4\", \"o5\"]";
        t = t.replacen("options = [\"retry\", \"wait\"]", options, 1);
        t = t.replacen("answer = \"retry\"", "answer = \"o1\"", 1);
        // Two more predict steps on the fix run, one after the other (PRD-25): key-found (charged)
        // revealed by compare, and costs revealed by when-not. The later parts bind to markers of
        // their own, so that they play.
        for (step, marker, stage) in [
            ("compare", "timeout", ""),
            ("costs", "retry", "stage = \"retry\"\n"),
            ("when-not", "replayed", "stage = \"reply\"\n"),
            ("audit", "done", "stage = \"reply\"\n"),
        ] {
            let id = format!("id = \"{step}\"\n");
            let (before, rest) = t.split_once(&id).unwrap();
            let rest = rest.replacen("marker = \"done\"", &format!("marker = \"{marker}\""), 1);
            t = format!("{before}{id}{stage}{rest}");
        }
        t = t.replacen(
            "id = \"costs\"\n",
            &format!("id = \"costs\"\npredict = {{ {options}, answer = \"o2\", reveal = \"when-not\" }}\n"),
            1,
        );
        t = t.replacen(
            "id = \"key-found\"\n",
            &format!("id = \"key-found\"\npredict = {{ {options}, answer = \"o3\", reveal = \"compare\" }}\n"),
            1,
        );
        let mut notes = Vec::new();
        for step in ["stakes", "first-attempt", "reply-lost", "compare"] {
            let ids: Vec<String> = (0..3).map(|n| format!("{step}-note-{n}")).collect();
            let lens = format!(
                "{{ kind = \"attacker\", id = \"{}\" }}, {{ kind = \"scope\", id = \"{}\", control = \"maker-checker\" }}, {{ kind = \"audit\", id = \"{}\", control = \"ledger-reconciliation\" }}",
                ids[0], ids[1], ids[2]
            );
            t = t.replacen(
                &format!("id = \"{step}\"\n"),
                &format!("id = \"{step}\"\nlens = [{lens}]\n"),
                1,
            );
            notes.extend(ids);
        }
        notes.extend(["replayed-request".to_owned(), "key-log".to_owned()]);
        // `chars` characters at most, or `n` words when that is shorter.
        let mut text = |chars: usize, n: usize| {
            let mut w = words(&mut seed, n);
            w.truncate(chars);
            w.trim_end().to_owned()
        };
        s.push_str("\n## Predict\n\n");
        for step in ["first-attempt", "key-found", "costs"] {
            writeln!(s, "- {step}: {}", text(140, 140)).unwrap();
            for o in 1..=5 {
                writeln!(s, "  - o{o}: {}", text(80, 80)).unwrap();
            }
            writeln!(s, "  - Reason: {}", text(320, 40)).unwrap();
        }
        s.push_str("\n## Lens\n\n");
        for id in &notes {
            writeln!(s, "- {id}: {}", text(400, 50)).unwrap();
        }
        (t, s)
    });
    let out = root.join("out");
    let result = build(&root, &out);
    assert_eq!(result.status.code(), Some(0), "{}", stdout(&result));
    let doc: serde_json::Value = serde_json::from_str(
        &std::fs::read_to_string(out.join("lessons/toy/lesson.json")).unwrap(),
    )
    .unwrap();
    assert_eq!(doc["predict_texts"]["en"].as_object().unwrap().len(), 3);
    assert_eq!(doc["lens_texts"]["en"].as_object().unwrap().len(), 14);
}

/// The line of the first line of `s` that contains `needle`, from 1.
fn line_in(s: &str, needle: &str) -> usize {
    s.lines()
        .position(|l| l.contains(needle))
        .unwrap()
        .saturating_add(1)
}

/// Review of #263: each predict question has a reason, the lens and predict limits are the
/// design's (LNS-4, PRD-2), a text section's heading takes no text after a colon, and a
/// diagnostic about one item points at that item's line.
#[test]
fn predict_reasons_lens_limits_and_item_lines() {
    let case = |name: &str, from: &str, to: &str, code: &str, says: &str| {
        let text = fails(name, |t, s| {
            let (t, s) = as_1_2(t, s);
            assert!(s.contains(from), "{name}: {from}");
            (t, s.replacen(from, to, 1))
        });
        assert!(text.contains(&format!("error[{code}]")), "{name}: {text}");
        assert!(text.contains(says), "{name}: {text}");
        text
    };
    let reason = "  - Reason: The key makes the second request safe, so the app retries.\n";
    let text = case(
        "no-reason",
        reason,
        "",
        "SDC106",
        "the predict question of step `first-attempt` has no reason",
    );
    // On the question's own line, not the section heading's.
    let (_, s) = as_1_2(
        &std::fs::read_to_string(repo_toy().join("lesson.toml")).unwrap(),
        &std::fs::read_to_string(repo_toy().join("steps.en.md")).unwrap(),
    );
    let item = line_in(&s, "- first-attempt:");
    assert!(
        text.contains(&format!("steps.en.md:{item}:1: error[SDC106]")),
        "{text}"
    );
    case(
        "reason-too-long",
        reason,
        &format!("  - Reason: {}\n", "word ".repeat(41)),
        "SDC106",
        "the reason of the predict question of step `first-attempt` has 41 words; the limit is 40",
    );
    case(
        "two-reasons",
        reason,
        &format!("{reason}{reason}"),
        "SDC106",
        "a second `Reason:` item",
    );
    case(
        "reason-with-code",
        "so the app retries.",
        "so the app `retries`.",
        "SDC106",
        "plain text only",
    );
    let text = case(
        "lens-too-long",
        "- key-log: The key table records each payment once, with its stored reply.",
        &format!("- key-log: {}", "word ".repeat(51)),
        "SDC107",
        "the text of lens note `key-log` has 51 words; the limit is 50",
    );
    let item = line_in(&s, "- key-log:");
    assert!(
        text.contains(&format!("steps.en.md:{item}:1: error[SDC107]")),
        "{text}"
    );
    case(
        "predict-heading-text",
        "## Predict\n",
        "## Predict: questions\n",
        "SDC106",
        "write the heading as `## Predict`, with nothing after it",
    );
    case(
        "lens-heading-text",
        "## Lens\n",
        "## Lens: notes\n",
        "SDC107",
        "write the heading as `## Lens`, with nothing after it",
    );
}

#[test]
fn lens_notes_are_one_of_each_kind_in_order_and_name_a_kb_control() {
    let case = |name: &str, from: &str, to: &str, code: &str, says: &str| {
        let text = fails(name, |t, s| {
            let (t, s) = as_1_2(t, s);
            assert!(t.contains(from), "{name}: {from}");
            (t.replacen(from, to, 1), s)
        });
        assert!(text.contains(&format!("error[{code}]")), "{name}: {text}");
        assert!(text.contains(says), "{name}: {text}");
    };
    let key_found = "lens = [{ kind = \"attacker\", id = \"replayed-request\" }, { kind = \"audit\", id = \"key-log\", control = \"ledger-reconciliation\" }]";
    case(
        "lens-out-of-order",
        key_found,
        "lens = [{ kind = \"audit\", id = \"key-log\", control = \"ledger-reconciliation\" }, { kind = \"attacker\", id = \"replayed-request\" }]",
        "SDC109",
        "lens note `replayed-request` on step `key-found` is an `attacker` note after an `audit` note",
    );
    case(
        "lens-two-of-a-kind",
        key_found,
        "lens = [{ kind = \"attacker\", id = \"replayed-request\" }, { kind = \"attacker\", id = \"key-log\" }]",
        "SDC109",
        "is a second note of kind `attacker`",
    );
    case(
        "unknown-control",
        "\"ledger-reconciliation\" }]\n\n",
        "\"audit-trail\" }]\n\n",
        "SDC105",
        "names control `audit-trail`, which has no note in kb/controls/",
    );
    // One note of each kind, in order, builds.
    let root = root("lens-all-kinds", |t, s| {
        let (t, s) = as_1_2(t, s);
        (
            t.replacen(
                key_found,
                "lens = [{ kind = \"attacker\", id = \"replayed-request\" }, { kind = \"scope\", id = \"key-data\", control = \"maker-checker\" }, { kind = \"audit\", id = \"key-log\", control = \"ledger-reconciliation\" }]",
                1,
            ),
            s.replacen(
                "- key-log:",
                "- key-data: The key table holds no card data, only the key and the reply.\n- key-log:",
                1,
            ),
        )
    });
    let out = root.join("out");
    let result = build(&root, &out);
    assert_eq!(result.status.code(), Some(0), "{}", stdout(&result));
}

/// Character references decode into the plain strings, so `&lt;script&gt;` is the text
/// `<script>`. The strings are text: consumers set them with `textContent` (docs/lesson-format.md).
#[test]
fn character_references_in_companion_texts_decode_to_plain_text() {
    let root = root("v1-2-entities", |t, s| {
        let (t, s) = as_1_2(t, s);
        (
            t,
            s.replacen(
                "- key-log: The key table records each payment once, with its stored reply.",
                "- key-log: The key table records each payment once, with its &lt;script&gt; reply &amp; key.",
                1,
            )
            .replacen("Wait for the reply.", "Wait for the &quot;reply&quot;.", 1),
        )
    });
    let out = root.join("out");
    let result = build(&root, &out);
    assert_eq!(result.status.code(), Some(0), "{}", stdout(&result));
    let doc: serde_json::Value = serde_json::from_str(
        &std::fs::read_to_string(out.join("lessons/toy/lesson.json")).unwrap(),
    )
    .unwrap();
    assert_eq!(
        doc["lens_texts"]["en"]["key-log"],
        "The key table records each payment once, with its <script> reply & key."
    );
    assert_eq!(
        doc["predict_texts"]["en"]["first-attempt"]["options"]["wait"],
        "Wait for the \"reply\"."
    );
}

/// The toy steps file with a `## Designs` section that holds `items`.
fn with_designs(items: &str) -> impl Fn(&str, &str) -> (String, String) + '_ {
    move |t, s| (t.to_owned(), format!("{s}\n## Designs\n\n{items}"))
}

/// P1-105: a steps file can name the design of a scenario. A lesson of each schema version may
/// do so, and a lesson with no name keeps its bytes.
#[test]
fn a_design_name_goes_into_lesson_json() {
    let items = "- happy-path: the naive design\n- fixed-reply-lost: JSON with a schema\n";
    let root = root("design-names", with_designs(items));
    let out = root.join("out");
    let result = build(&root, &out);
    assert_eq!(result.status.code(), Some(0), "{}", stdout(&result));
    let text = std::fs::read_to_string(out.join("lessons/toy/lesson.json")).unwrap();
    let doc: serde_json::Value = serde_json::from_str(&text).unwrap();
    assert_eq!(
        doc["design_names"],
        serde_json::json!({ "en": {
            "happy-path": "the naive design",
            "fixed-reply-lost": "JSON with a schema",
        } })
    );
    // The section belongs to no step: it is not prose, and no step loses its text.
    assert!(doc["prose"]["en"].get("Designs").is_none());
    let (plain, plain_doc) = built("design-names-none", str::to_owned);
    assert!(plain_doc.get("design_names").is_none());
    let traces = |t: &[(String, Vec<u8>)]| -> Vec<(String, Vec<u8>)> {
        t.iter()
            .filter(|f| f.0.starts_with("traces/"))
            .cloned()
            .collect()
    };
    assert_eq!(traces(&tree(&out)), traces(&plain));
    // A 1.0 lesson may name a design too.
    let old = root_of_1_0_with_designs();
    let out = old.join("out");
    let result = build(&old, &out);
    assert_eq!(result.status.code(), Some(0), "{}", stdout(&result));
    let text = std::fs::read_to_string(out.join("lessons/toy/lesson.json")).unwrap();
    let doc: serde_json::Value = serde_json::from_str(&text).unwrap();
    assert_eq!(doc["schema_version"], "1.0");
    assert_eq!(doc["design_names"]["en"]["happy-path"], "The good day");
}

fn root_of_1_0_with_designs() -> PathBuf {
    root("design-names-1-0", |t, s| {
        let (t, s) = as_1_0(t, s);
        (
            t,
            format!("{s}\n## Designs\n\n- happy-path: The good day\n"),
        )
    })
}

#[test]
fn design_names_are_checked() {
    let case = |name: &str, items: &str, message: &str| {
        let text = fails(name, with_designs(items));
        assert!(text.contains("SDC112"), "{name}: {text}");
        assert!(text.contains(message), "{name}: {text}");
    };
    case(
        "design-no-scenario",
        "- no-such-run: Protobuf\n",
        "no scenario has the id `no-such-run`",
    );
    case(
        "design-twice",
        "- happy-path: One\n- happy-path: Two\n",
        "scenario `happy-path` is listed twice",
    );
    case(
        "design-not-plain",
        "- happy-path: the `fast` design\n",
        "plain text only",
    );
    case("design-empty", "- happy-path:\n", "is empty");
    case(
        "design-long",
        "- happy-path: a name that has more characters than the limit\n",
        "the limit is 40",
    );
    case(
        "design-full-stop",
        "- happy-path: the naive design.\n",
        "ends with a full stop",
    );
    case("design-not-a-list", "Some words.\n", "one bulleted list");
    case(
        "design-second-section",
        "- happy-path: One\n\n## Designs\n\n- fixed-reply-lost: Two\n",
        "a second `## Designs` section",
    );
    let text = fails("design-heading-title", |t, s| {
        (
            t.to_owned(),
            format!("{s}\n## Designs: names\n\n- happy-path: One\n"),
        )
    });
    assert!(text.contains("SDC112"), "{text}");
    assert!(text.contains("the section has no title"), "{text}");
}

/// The toy lesson as schema `version`, with a `## Fields` section that holds `items`.
fn with_fields(version: &str, items: &str) -> impl Fn(&str, &str) -> (String, String) {
    let new = format!("schema_version = \"{version}\"");
    let section = format!("\n## Fields\n\n{items}");
    move |t, s| {
        (
            t.replace("schema_version = \"1.1\"", &new),
            format!("{s}{section}"),
        )
    }
}

/// Schema 1.4 (P1-279): the version alone changes nothing but the version.
#[test]
fn schema_1_4_adds_only_the_field_notes() {
    let version = |v: &'static str| {
        move |t: &str| {
            t.replace(
                "schema_version = \"1.1\"",
                &format!("schema_version = \"{v}\""),
            )
        }
    };
    let (_, mut v13) = built("v1-3-no-notes", version("1.3"));
    let (_, v14) = built("v1-4-no-notes", version("1.4"));
    assert!(v14.get("field_notes").is_none());
    v13["schema_version"] = serde_json::json!("1.4");
    assert_eq!(v13, v14);
}

#[test]
fn field_notes_are_checked() {
    let case = |name: &str, items: &str, code: &str, message: &str| {
        let text = fails(name, with_fields("1.4", items));
        assert!(text.contains(code), "{name}: {text}");
        assert!(text.contains(message), "{name}: {text}");
    };
    // The messages of the toy lesson carry no content, so no name is a field of the lesson.
    case(
        "field-unknown",
        "- amount: The amount to pay.\n",
        "SDC115",
        "no message of the lesson has the field `amount`",
    );
    case(
        "field-too-long",
        &format!("- amount: {}\n", "word ".repeat(31)),
        "SDC114",
        "the note of field `amount` has 31 words; the limit is 30",
    );
    case(
        "field-too-many-characters",
        &format!("- amount: {}\n", "w".repeat(241)),
        "SDC114",
        "has 241 characters; the limit is 240",
    );
    case(
        "field-not-plain",
        "- amount: The `amount` to pay.\n",
        "SDC114",
        "plain text only",
    );
    case("field-empty", "- amount:\n", "SDC114", "is empty");
    case(
        "field-no-colon",
        "- amount\n",
        "SDC114",
        "has no `<field name>:`",
    );
    case(
        "field-bad-name",
        "- the amount: One\n",
        "SDC114",
        "`the amount` is not the name of a field",
    );
    case(
        "field-twice",
        "- amount: One\n- amount: Two\n",
        "SDC114",
        "field `amount` is listed twice",
    );
    case(
        "field-too-many",
        &(0..33).fold(String::new(), |all, n| all + &format!("- f{n}: One\n")),
        "SDC114",
        "the lesson has 33 field notes; the limit is 32",
    );
    case(
        "field-nested",
        "- amount: One\n  - more\n",
        "SDC114",
        "one line of plain text",
    );
    case(
        "field-not-a-list",
        "Some words.\n",
        "SDC114",
        "one bulleted list",
    );
    case(
        "field-second-section",
        "- amount: One\n\n## Fields\n\n- key: Two\n",
        "SDC114",
        "a second `## Fields` section",
    );
    let text = fails("field-heading-title", |t, s| {
        let (t, s) = with_fields("1.4", "- amount: One\n")(t, s);
        (t, s.replace("## Fields\n", "## Fields: notes\n"))
    });
    assert!(text.contains("SDC114"), "{text}");
    assert!(text.contains("the section has no title"), "{text}");
    // A note of 30 words is in the limit: only the unknown field is reported.
    let text = fails(
        "field-30-words",
        with_fields("1.4", &format!("- amount: {}\n", "word ".repeat(30))),
    );
    assert!(!text.contains("SDC114"), "{text}");
}
