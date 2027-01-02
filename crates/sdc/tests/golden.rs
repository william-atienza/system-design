//! Golden traces (P0-42). Every authored scenario's trace is compared, byte for byte, with the
//! file committed under `lessons/<lesson>/golden/`. The build runs through the real `sdc build`,
//! so a golden is exactly what the player loads. A pending `.snap.new` file or a different byte
//! fails; nothing is ever accepted here (docs/golden-traces.md has the change workflow).
#![forbid(unsafe_code)]
#![expect(
    clippy::unwrap_used,
    reason = "test helpers outside #[test] functions; a broken fixture should fail loudly"
)]

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::OnceLock;

use serde_json::Value;

fn repo() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../..")
}

/// Builds every lesson of the repository and returns the scratch output directory.
fn build_all() -> PathBuf {
    static BUILT: OnceLock<PathBuf> = OnceLock::new();
    BUILT.get_or_init(build_once).clone()
}

fn build_once() -> PathBuf {
    let out = Path::new(env!("CARGO_TARGET_TMPDIR")).join("golden-build");
    let _ = std::fs::remove_dir_all(&out);
    let run = Command::new(env!("CARGO_BIN_EXE_sdc"))
        .args(["build", "--root"])
        .arg(repo())
        .arg("--out")
        .arg(&out)
        .output()
        .unwrap();
    assert!(
        run.status.success(),
        "sdc build failed:\n{}",
        String::from_utf8_lossy(&run.stdout)
    );
    out
}

/// The lesson folders under `lessons/` that author scenarios, as (folder name, lesson id).
fn lessons() -> Vec<(String, String)> {
    let mut found = Vec::new();
    for e in std::fs::read_dir(repo().join("lessons")).unwrap() {
        let dir = e.unwrap().path();
        let Ok(toml) = std::fs::read_to_string(dir.join("lesson.toml")) else {
            continue;
        };
        let id = toml
            .lines()
            .find_map(|l| l.strip_prefix("id = \""))
            .and_then(|l| l.strip_suffix('"'))
            .unwrap()
            .to_owned();
        found.push((dir.file_name().unwrap().to_string_lossy().into_owned(), id));
    }
    found.sort();
    found
}

/// Names of the entries of `dir` (empty when it does not exist).
fn names(dir: &Path) -> Vec<String> {
    let Ok(rd) = std::fs::read_dir(dir) else {
        return Vec::new();
    };
    rd.map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
        .collect()
}

fn has_ext(name: &str, ext: &str) -> bool {
    Path::new(name)
        .extension()
        .is_some_and(|e| e.eq_ignore_ascii_case(ext))
}

/// Prints the first segment (header, or one event) where the committed golden and the new
/// trace differ. The insta snapshot of a binary file shows no diff of its own.
fn explain(name: &str, old: &[u8], new: &[u8]) {
    if old == new {
        return;
    }
    let (old, new) = (String::from_utf8_lossy(old), String::from_utf8_lossy(new));
    let a: Vec<&str> = old.split("{\"seq\":").collect();
    let b: Vec<&str> = new.split("{\"seq\":").collect();
    let at = a
        .iter()
        .zip(&b)
        .position(|(x, y)| x != y)
        .unwrap_or(a.len().min(b.len()));
    eprintln!(
        "golden `{name}` changed at segment {at} ({} old, {} new segments; 0 is the header)\n  golden: {}\n  new:    {}",
        a.len(),
        b.len(),
        a.get(at).unwrap_or(&"<none>"),
        b.get(at).unwrap_or(&"<none>")
    );
}

fn json_files(dir: &Path) -> BTreeSet<String> {
    names(dir)
        .into_iter()
        .filter(|n| has_ext(n, "json"))
        .collect()
}

/// A money object (`minor` key) whose amount is not a string, anywhere in the value.
fn numeric_money(v: &Value) -> bool {
    match v {
        Value::Object(o) => {
            o.get("minor").is_some_and(|m| !m.is_string()) || o.values().any(numeric_money)
        }
        Value::Array(a) => a.iter().any(numeric_money),
        _ => false,
    }
}

#[test]
fn every_scenario_trace_matches_its_golden_byte_for_byte() {
    let out = build_all();
    let mut checked = 0_u32;
    for (folder, id) in lessons() {
        let traces = out.join("traces").join(&id);
        let golden_dir = repo().join("lessons").join(&folder).join("golden");
        for name in json_files(&traces) {
            let bytes = std::fs::read(traces.join(&name)).unwrap();
            if let Ok(old) = std::fs::read(
                golden_dir.join(format!("{}.snap.json", name.trim_end_matches(".json"))),
            ) {
                explain(&name, &old, &bytes);
            }
            let mut settings = insta::Settings::clone_current();
            settings.set_snapshot_path(&golden_dir);
            settings.set_prepend_module_to_snapshot(false);
            settings.set_omit_expression(true);
            settings.bind(|| {
                insta::assert_binary_snapshot!(name.as_str(), bytes);
            });
            checked = checked.saturating_add(1);
        }
    }
    assert!(checked >= 3, "no scenario traces were compared");
}

#[test]
fn no_golden_is_orphaned_or_missing() {
    let out = build_all();
    for (folder, id) in lessons() {
        let built = json_files(&out.join("traces").join(&id));
        let golden_dir = repo().join("lessons").join(&folder).join("golden");
        let committed: BTreeSet<String> = names(&golden_dir)
            .iter()
            .filter_map(|n| n.strip_suffix(".snap.json").map(|s| format!("{s}.json")))
            .collect();
        let headers: BTreeSet<String> = names(&golden_dir)
            .iter()
            .filter_map(|n| n.strip_suffix(".snap").map(|s| format!("{s}.json")))
            .collect();
        assert_eq!(
            headers, committed,
            "lesson `{id}`: a `.snap` header and its `.snap.json` trace must come in pairs"
        );
        assert_eq!(
            built, committed,
            "lesson `{id}`: scenarios and committed goldens differ (a golden for a removed \
             scenario, or a scenario with no golden)"
        );
        let pending: Vec<_> = names(&golden_dir)
            .into_iter()
            .filter(|n| n.ends_with(".snap.new") || n.starts_with(".pending-snap"))
            .collect();
        assert!(
            pending.is_empty(),
            "pending snapshots in {golden_dir:?}: {pending:?}"
        );
    }
}

#[test]
fn goldens_carry_a_schema_version_and_string_money() {
    for (folder, _) in lessons() {
        let golden_dir = repo().join("lessons").join(&folder).join("golden");
        for name in json_files(&golden_dir) {
            let text = std::fs::read_to_string(golden_dir.join(&name)).unwrap();
            let v: Value = serde_json::from_str(&text).unwrap();
            assert!(
                v.get("schema_version").is_some_and(Value::is_string),
                "{name}: no schema_version"
            );
            assert!(!numeric_money(&v), "{name}: a numeric amount");
        }
    }
}

/// The lowest contract version a trace needs: 1.3 for message content or a link, 1.2 for an `"at-most"` bound, 1.1 for a
/// quantity amount in an invariant, otherwise 1.0 (ADR-002 rule 7, issue #156).
fn needed_version(v: &Value) -> &'static str {
    let wire_view = v["events"].as_array().unwrap().iter().any(|e| {
        ["reply_to", "made_from", "content"]
            .iter()
            .any(|f| e["payload"].get(f).is_some())
    });
    if wire_view {
        return "1.3";
    }
    let invariants: Vec<&Value> = v["events"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|e| e["kind"] == "invariant")
        .map(|e| &e["payload"])
        .collect();
    if invariants.iter().any(|p| p.get("bound").is_some()) {
        "1.2"
    } else if invariants
        .iter()
        .any(|p| p["measured"].get("qty").is_some())
    {
        "1.1"
    } else {
        "1.0"
    }
}

/// Every golden says the lowest version it needs, so a minor version adds no byte to a trace
/// that does not use it: the toy goldens still say 1.0 (and the byte-for-byte test above shows
/// them unchanged). Only the lessons with the payload inspector have message content, and each of
/// their messages has it (P1-285). They say 1.3, and so does D4, which has a link. In E3
/// only the refusal has content, so its two runs with a refusal say 1.3.
#[test]
fn every_golden_is_stamped_with_the_lowest_version_it_needs() {
    let mut seen = BTreeSet::new();
    for (folder, _) in lessons() {
        let golden_dir = repo().join("lessons").join(&folder).join("golden");
        for name in json_files(&golden_dir) {
            let text = std::fs::read_to_string(golden_dir.join(&name)).unwrap();
            let v: Value = serde_json::from_str(&text).unwrap();
            let stamped = v["schema_version"].as_str().unwrap();
            assert_eq!(stamped, needed_version(&v), "{folder}/{name}");
            if folder.starts_with("toy-") {
                assert_eq!(stamped, "1.0", "{folder}/{name}");
            }
            let inspected = ["a1-", "a2-", "b1-"].iter().any(|l| folder.starts_with(l));
            // D4 has no content. Its answer has a link to the read (`reply_to`).
            let linked = folder.starts_with("d4-");
            // E3 shows the content of one message only: the refusal.
            let refuses = folder.starts_with("e3-")
                && v["events"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|e| e["payload"]["op"] == "try-later");
            assert_eq!(
                stamped == "1.3",
                inspected || linked || refuses,
                "{folder}/{name}"
            );
            for e in v["events"].as_array().unwrap() {
                let has = e["payload"].get("content").is_some();
                let shown = (inspected && e["kind"] == "send")
                    || (refuses && e["payload"]["op"] == "try-later");
                assert_eq!(has, shown, "{folder}/{name}");
            }
            seen.insert(stamped.to_owned());
        }
    }
    assert!(seen.contains("1.0") && seen.contains("1.3"), "{seen:?}");
}

#[test]
fn a_numeric_amount_is_rejected() {
    let bad: Value =
        serde_json::from_str(r#"{"a":[{"amount":{"minor":12000,"currency":"EUR"}}]}"#).unwrap();
    let good: Value =
        serde_json::from_str(r#"{"a":[{"amount":{"minor":"12000","currency":"EUR"}}]}"#).unwrap();
    assert!(numeric_money(&bad));
    assert!(!numeric_money(&good));
}
