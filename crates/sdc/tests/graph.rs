//! `sdc graph` (P0-36). Each case copies the seed vault `kb/` into a scratch root, changes one
//! note, and checks the diagnostic with its file and line, or the emitted files.
#![forbid(unsafe_code)]
#![expect(
    clippy::unwrap_used,
    reason = "test helpers outside #[test] functions; a broken fixture should fail loudly"
)]

use std::path::{Path, PathBuf};
use std::process::{Command, Output};

fn seed() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../kb")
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

/// A scratch root with a copy of the seed vault.
fn vault(name: &str) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR"))
        .join("sdc-graph")
        .join(name);
    let _ = std::fs::remove_dir_all(&root);
    copy_tree(&seed(), &root.join("kb"));
    root
}

fn edit(root: &Path, file: &str, change: impl Fn(&str) -> String) {
    let path = root.join(file);
    let text = std::fs::read_to_string(&path).unwrap();
    std::fs::write(path, change(&text)).unwrap();
}

fn graph(root: &Path, extra: &[&str]) -> Output {
    Command::new(env!("CARGO_BIN_EXE_sdc"))
        .args(["graph", "--today", "2026-12-01", "--root"])
        .arg(root)
        .args(extra)
        .output()
        .unwrap()
}

fn out_of(o: &Output) -> String {
    String::from_utf8(o.stdout.clone()).unwrap()
}

fn err_of(o: &Output) -> String {
    String::from_utf8(o.stderr.clone()).unwrap()
}

/// A failing run: exit 1, and the first diagnostic line.
fn fails(root: &Path) -> String {
    let o = graph(root, &["--check"]);
    assert_eq!(o.status.code(), Some(1), "{}{}", out_of(&o), err_of(&o));
    out_of(&o)
}

/// Makes the seed fit note a reviewed one, so it is published.
fn publish_fit(root: &Path) {
    edit(root, "kb/fits/idempotency-keys--postgresql.md", |t| {
        t.replacen(
            "status: draft",
            "status: sme-reviewed\nreviewed_by: fintech-sme-reviewer\nreviewed_on: 2026-06-01",
            1,
        )
    });
}

#[test]
fn the_seed_vault_passes() {
    let o = graph(&vault("clean"), &["--check"]);
    assert_eq!(o.status.code(), Some(0), "{}{}", out_of(&o), err_of(&o));
}

#[test]
fn a_broken_link_names_file_and_line() {
    let root = vault("broken");
    edit(&root, "kb/patterns/row-lock.md", |t| {
        t.replacen("[[mf-09]]", "[[mf-77]]", 1)
    });
    let text = fails(&root);
    assert!(
        text.contains("kb/patterns/row-lock.md:15:1: error[SDC080]"),
        "{text}"
    );
    assert!(
        text.contains("`mitigates: [[mf-77]]` links to no note"),
        "{text}"
    );
}

#[test]
fn deleting_a_linked_note_fails_the_check() {
    let root = vault("deleted");
    std::fs::remove_file(root.join("kb/failure-modes/mf-09.md")).unwrap();
    assert!(fails(&root).contains("error[SDC080]"));
}

#[test]
fn a_relation_to_the_wrong_type_is_refused() {
    let root = vault("type");
    // A technology may only name technologies as alternatives; the name `row-lock` is a pattern.
    edit(&root, "kb/technologies/apache-kafka.md", |t| {
        t.replacen(
            "type: technology\n",
            "type: technology\nalternatives:\n  - '[[row-lock]]'\n",
            1,
        )
    });
    let text = fails(&root);
    assert!(text.contains("error[SDC081]"), "{text}");
    assert!(
        text.contains("kb/technologies/apache-kafka.md:4:"),
        "{text}"
    );
}

#[test]
fn a_one_way_alternative_names_both_files() {
    let root = vault("oneway");
    edit(&root, "kb/patterns/row-lock.md", |t| {
        t.replacen("alternatives:\n  - '[[conditional-update]]'\n", "", 1)
    });
    let text = fails(&root);
    assert!(
        text.contains("kb/patterns/conditional-update.md:13:1: error[SDC082]"),
        "{text}"
    );
    assert!(
        text.contains("kb/patterns/row-lock.md does not list"),
        "{text}"
    );
}

#[test]
fn an_orphan_is_reported() {
    let root = vault("orphan");
    std::fs::write(
        root.join("kb/patterns/lonely.md"),
        "---\ntype: pattern\nstatus: unreviewed\ntitle: 'Lonely'\nsummary: 'A pattern nobody links.'\npros:\n  - 'It exists.'\ncons:\n  - 'Nobody uses it.'\n---\n\n# Lonely\n",
    )
    .unwrap();
    let text = fails(&root);
    assert!(
        text.contains("kb/patterns/lonely.md:1:1: error[SDC083]"),
        "{text}"
    );
    // A draft with no edge is checked but not an orphan: it is not published.
    edit(&root, "kb/patterns/lonely.md", |t| {
        t.replacen("unreviewed", "draft", 1)
    });
    assert_eq!(graph(&root, &["--check"]).status.code(), Some(0));
}

#[test]
fn a_fit_without_evidence_is_refused_with_its_line() {
    let root = vault("evidence");
    let file = "kb/fits/idempotency-keys--postgresql.md";
    edit(&root, file, |t| {
        let start = t.find("evidence:").unwrap();
        let end = t.find("ops_cost:").unwrap();
        format!(
            "{}evidence: []\n{}",
            t.get(..start).unwrap(),
            t.get(end..).unwrap()
        )
    });
    // The note reader (SDC045) refuses empty evidence before the graph runs; SDC084 is the
    // backstop for a reader that ever lets one through.
    let text = fails(&root);
    let line = std::fs::read_to_string(root.join(file))
        .unwrap()
        .lines()
        .position(|l| l.starts_with("evidence:"))
        .unwrap()
        + 1;
    assert!(text.contains(&format!("{file}:{line}:")), "{text}");
    assert!(text.contains("error[SDC045]"), "{text}");
}

#[test]
fn a_bad_today_is_a_usage_error() {
    let root = vault("today");
    for bad in ["garbage", "2026-13-01"] {
        let o = Command::new(env!("CARGO_BIN_EXE_sdc"))
            .args(["graph", "--check", "--today", bad, "--root"])
            .arg(&root)
            .output()
            .unwrap();
        assert_eq!(o.status.code(), Some(2), "{bad}");
        assert!(
            err_of(&o).contains("--today takes a date"),
            "{}",
            err_of(&o)
        );
    }
}

#[test]
fn a_stale_fit_is_a_warning_not_an_error() {
    let root = vault("stale");
    publish_fit(&root);
    edit(&root, "kb/fits/idempotency-keys--postgresql.md", |t| {
        t.replacen("2026-06-01", "2025-11-30", 1)
    });
    let o = graph(&root, &["--check"]);
    assert_eq!(o.status.code(), Some(0), "{}", err_of(&o));
    let err = err_of(&o);
    assert!(
        err.contains("kb/fits/idempotency-keys--postgresql.md:")
            && err.contains("warning: reviewed on 2025-11-30"),
        "{err}"
    );
    // Exactly twelve months old is not "older than twelve months": quiet.
    let edge = vault("edge");
    publish_fit(&edge);
    edit(&edge, "kb/fits/idempotency-keys--postgresql.md", |t| {
        t.replacen("2026-06-01", "2025-12-01", 1)
    });
    assert!(!err_of(&graph(&edge, &["--check"])).contains("twelve months"));
    // A review inside twelve months is quiet.
    let fresh = vault("fresh");
    publish_fit(&fresh);
    assert!(!err_of(&graph(&fresh, &["--check"])).contains("twelve months"));
}

#[test]
fn a_published_fit_reaches_the_matrix_and_graph() {
    let root = vault("matrix");
    publish_fit(&root);
    let out = root.join("out");
    let o = graph(&root, &["--out", out.to_str().unwrap()]);
    assert_eq!(o.status.code(), Some(0), "{}", err_of(&o));
    let matrix = std::fs::read_to_string(out.join("fit-matrix.json")).unwrap();
    assert!(
        matrix.contains("\"source\": \"idempotency-keys--postgresql\""),
        "{matrix}"
    );
    assert!(
        matrix.contains("\"reviewed_by\": \"fintech-sme-reviewer\""),
        "{matrix}"
    );
    let graph_json = std::fs::read_to_string(out.join("graph.json")).unwrap();
    assert!(graph_json.contains("\"relation\": \"fit\""), "{graph_json}");
}

#[test]
fn draft_notes_are_checked_but_not_emitted() {
    let root = vault("draft");
    let out = root.join("out");
    assert_eq!(
        graph(&root, &["--out", out.to_str().unwrap()])
            .status
            .code(),
        Some(0)
    );
    let g = std::fs::read_to_string(out.join("graph.json")).unwrap();
    assert!(
        !g.contains("\"relation\": \"fit\""),
        "the seed fits are drafts"
    );
}

#[test]
fn two_runs_give_identical_bytes() {
    let root = vault("twice");
    publish_fit(&root);
    let (a, b) = (root.join("a"), root.join("b"));
    for d in [&a, &b] {
        assert_eq!(
            graph(&root, &["--out", d.to_str().unwrap()]).status.code(),
            Some(0)
        );
    }
    for f in ["graph.json", "fit-matrix.json"] {
        assert_eq!(
            std::fs::read(a.join(f)).unwrap(),
            std::fs::read(b.join(f)).unwrap()
        );
    }
}

fn fit_copy(root: &Path, id: &str, design: &str, target: &str) {
    let text =
        std::fs::read_to_string(root.join("kb/fits/idempotency-keys--postgresql.md")).unwrap();
    let text = text
        .replacen("[[postgresql]]", &format!("[[{target}]]"), 1)
        .replacen("[[idempotency-keys]]", &format!("[[{design}]]"), 1);
    std::fs::write(root.join(format!("kb/fits/{id}.md")), text).unwrap();
}

#[test]
fn a_fit_to_a_missing_design_names_the_line() {
    let root = vault("fit-missing");
    fit_copy(&root, "ghost--postgresql", "ghost", "postgresql");
    let text = fails(&root);
    assert!(
        text.contains("kb/fits/ghost--postgresql.md:4:1: error[SDC080]"),
        "{text}"
    );
    assert!(
        text.contains("`design: [[ghost]]` links to no note"),
        "{text}"
    );
}

#[test]
fn a_fit_between_the_wrong_types_is_refused() {
    let root = vault("fit-type");
    // The design is a technology, and the target a pattern.
    fit_copy(&root, "postgresql--row-lock", "postgresql", "row-lock");
    let text = fails(&root);
    assert!(
        text.contains("kb/fits/postgresql--row-lock.md:4:1: error[SDC081]"),
        "{text}"
    );
    assert!(
        text.contains("`design` of a fit must be a `design` note"),
        "{text}"
    );
    assert!(
        text.contains("kb/fits/postgresql--row-lock.md:5:1: error[SDC081]"),
        "{text}"
    );
}

#[test]
fn a_draft_knowledge_note_is_checked_but_not_emitted() {
    let root = vault("draft-node");
    edit(&root, "kb/patterns/row-lock.md", |t| {
        t.replacen("status: unreviewed", "status: draft", 1)
    });
    let out = root.join("out");
    let o = graph(&root, &["--out", out.to_str().unwrap()]);
    assert_eq!(o.status.code(), Some(0), "{}", err_of(&o));
    let g = std::fs::read_to_string(out.join("graph.json")).unwrap();
    assert!(!g.contains("\"id\": \"row-lock\""), "{g}");
    assert!(g.contains("\"id\": \"conditional-update\""), "{g}");
    // The edge from the published note to the draft is left out, with a warning.
    assert!(!g.contains("\"to\": \"row-lock\""), "{g}");
    assert!(
        err_of(&o).contains("is not shipped: one end is still a draft"),
        "{}",
        err_of(&o)
    );
    // A broken link in a draft still fails.
    edit(&root, "kb/patterns/row-lock.md", |t| {
        t.replacen("[[mf-09]]", "[[mf-77]]", 1)
    });
    assert!(fails(&root).contains("error[SDC080]"));
}
