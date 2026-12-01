//! Note fixture tests (P0-34). Every `fixtures/notes/valid/` note and every seed note in the
//! repository's `kb/` parses; every `fixtures/notes/invalid/` note fails with the rule in its
//! `# rule:` header. The filename is the note id, so it is part of each fixture.
//! `tools/lesson-schema/check-fixtures.mjs` runs the same fixtures through the emitted JSON
//! Schema, using the `# schema:` header.
#![forbid(unsafe_code)]
#![expect(
    clippy::unwrap_used,
    clippy::panic,
    reason = "fixture helpers outside #[test] functions; a missing fixture should fail loudly"
)]

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use lesson_schema::{
    Content, FitLevel, NoteKind, NoteRule, Relation, ReviewState, frontmatter, parse_note,
};

/// Every `.md` file under `dir`, sorted, as (path, text).
fn notes(dir: &Path) -> Vec<(PathBuf, String)> {
    let mut out = Vec::new();
    let mut stack = vec![dir.to_path_buf()];
    while let Some(d) = stack.pop() {
        for e in std::fs::read_dir(&d).unwrap() {
            let p = e.unwrap().path();
            if p.is_dir() {
                stack.push(p);
            } else if p.extension().is_some_and(|x| x == "md")
                && p.file_name().is_some_and(|n| n != "README.md")
            {
                let src = std::fs::read_to_string(&p).unwrap();
                out.push((p, src));
            }
        }
    }
    out.sort();
    assert!(!out.is_empty(), "no notes in {}", dir.display());
    out
}

fn fixtures(sub: &str) -> Vec<(PathBuf, String)> {
    notes(
        &Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tests/fixtures/notes")
            .join(sub),
    )
}

fn id(path: &Path) -> &str {
    path.file_stem().unwrap().to_str().unwrap()
}

fn fm(path: &Path, src: &str) -> String {
    let Some((fm, _, _)) = frontmatter::split(src) else {
        panic!("{}: no frontmatter", path.display());
    };
    fm.to_owned()
}

/// The value of a `# key: value` comment line in the frontmatter.
fn header<'a>(src: &'a str, key: &str) -> &'a str {
    src.lines()
        .find_map(|l| l.strip_prefix(&format!("# {key}: ")))
        .unwrap_or_else(|| panic!("missing `# {key}:` header"))
}

#[test]
fn valid_fixtures_parse() {
    let mut kinds = BTreeMap::new();
    for (path, src) in fixtures("valid") {
        let note = parse_note(id(&path), &fm(&path, &src)).unwrap_or_else(|e| {
            panic!("{}: {e:#?}", path.display());
        });
        assert_eq!(note.id.as_str(), id(&path));
        *kinds.entry(note.kind).or_insert(0usize) += 1;
    }
    for &k in NoteKind::ALL {
        assert!(kinds.contains_key(&k), "no valid fixture of type {k}");
    }
}

#[test]
fn invalid_fixtures_fail_with_the_stated_rule() {
    let mut seen = Vec::new();
    for (path, src) in fixtures("invalid") {
        let want = header(&src, "rule");
        header(&src, "reason");
        assert!(
            matches!(header(&src, "schema"), "accept" | "reject"),
            "{}",
            path.display()
        );
        let errors = parse_note(id(&path), &fm(&path, &src))
            .expect_err(&format!("{} parsed", path.display()));
        assert!(
            errors.iter().any(|e| e.rule.code() == want),
            "{}: expected {want}, got {errors:#?}",
            path.display()
        );
        // One fixture, one rule: nothing else may be wrong with it.
        assert!(
            errors.iter().all(|e| e.rule.code() == want),
            "{}: more than {want}: {errors:#?}",
            path.display()
        );
        seen.push(want.to_owned());
    }
    for rule in NoteRule::ALL {
        assert!(
            seen.iter().any(|s| s == rule.code()),
            "no invalid fixture for rule {}",
            rule.code()
        );
    }
}

#[test]
fn seed_vault_parses_with_two_notes_per_type() {
    let kb = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../kb");
    let mut kinds: BTreeMap<NoteKind, usize> = BTreeMap::new();
    for (path, src) in notes(&kb) {
        let note = parse_note(id(&path), &fm(&path, &src)).unwrap_or_else(|e| {
            panic!("{}: {e:#?}", path.display());
        });
        // The folder is the type's folder.
        let folder = path
            .parent()
            .unwrap()
            .file_name()
            .unwrap()
            .to_str()
            .unwrap();
        assert_eq!(folder, note.kind.folder(), "{}", path.display());
        // Seed notes are not past the SME gate (P0-34, definition of done).
        assert!(
            matches!(note.status, ReviewState::Draft | ReviewState::Unreviewed),
            "{}",
            path.display()
        );
        *kinds.entry(note.kind).or_default() += 1;
    }
    for &k in NoteKind::ALL {
        assert!(
            kinds.get(&k).copied().unwrap_or(0) >= 2,
            "fewer than two {k} seed notes"
        );
    }
}

#[test]
fn a_note_reads_into_typed_relations() {
    let src = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tests/fixtures/notes/valid/transactional-outbox.md"),
    )
    .unwrap();
    let (fm, _, _) = frontmatter::split(&src).unwrap();
    let note = parse_note("transactional-outbox", fm).unwrap();
    let edges: Vec<(Relation, &str)> = note
        .edges()
        .into_iter()
        .map(|(r, id)| (r, id.as_str()))
        .collect();
    assert_eq!(
        edges,
        [
            (Relation::ComposesWith, "idempotency-keys"),
            (Relation::ComposesWith, "inbox-dedup"),
            (Relation::Mitigates, "mf-21"),
            (Relation::ExposesTo, "mf-04"),
        ]
    );
    let json = serde_json::to_value(&note).unwrap();
    assert_eq!(json["type"], "design");
    assert_eq!(json["relations"]["exposes_to"][0], "mf-04");
    assert_eq!(json["reviewed_by"], "sme-verifier");
    let Content::Knowledge(k) = &note.content else {
        panic!("not a knowledge note");
    };
    assert_eq!(
        k.summary,
        "Write the event row with the ledger change; it's one transaction."
    );
}

#[test]
fn fit_levels_map_to_the_rubric_names() {
    let names: Vec<(u8, &str)> = FitLevel::ALL
        .iter()
        .map(|l| (l.number(), l.name()))
        .collect();
    assert_eq!(
        names,
        [
            (0, "avoid"),
            (1, "fights you"),
            (2, "workable"),
            (3, "good"),
            (4, "native")
        ]
    );
    let src = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tests/fixtures/notes/valid/saga--postgresql.md"),
    )
    .unwrap();
    let (fm, _, _) = frontmatter::split(&src).unwrap();
    let note = parse_note("saga--postgresql", fm).unwrap();
    let Content::Fit(fit) = &note.content else {
        panic!("not a fit");
    };
    assert_eq!(fit.level, FitLevel::Avoid);
    assert_eq!(serde_json::to_value(&note).unwrap()["level"], 0);
}

#[test]
fn errors_carry_the_position_of_the_value() {
    let fm = "type: design\nstatus: draft\ntitle: \"T\"\nsummary: \"S\"\npros: [\"p\"]\ncons: [\"c\"]\nmitigates:\n  - \"[[mf-01]]\"\n  - \"[[saga]]\"\n";
    let errors = parse_note("x", fm).unwrap_err();
    assert_eq!(errors.len(), 1, "{errors:#?}");
    let e = &errors[0];
    assert_eq!(e.rule, NoteRule::RelationTarget);
    let p = e.pos.unwrap();
    assert_eq!((p.line, p.column), (9, 5));
}

#[test]
fn note_schema_emit_is_deterministic() {
    let a = serde_json::to_string_pretty(&lesson_schema::schema::note_json_schema()).unwrap();
    let b = serde_json::to_string_pretty(&lesson_schema::schema::note_json_schema()).unwrap();
    assert_eq!(a, b);
    assert!(a.contains("note-v1.schema.json"));
}
