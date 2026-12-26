//! Run values (P0-82, #173): `sdc check` proves each declared literal against the default golden
//! and refuses another spelling of it in a card, and `sdc build` writes the table into
//! `lesson.json`. Each case copies lesson B1 (the lesson that declares its key) with its goldens
//! into a scratch root, changes one thing, and reads the diagnostics.
#![forbid(unsafe_code)]
#![expect(
    clippy::unwrap_used,
    reason = "test helpers outside #[test] functions; a broken fixture should fail loudly"
)]

use std::path::{Path, PathBuf};
use std::process::{Command, Output};

const B1: &str = "lessons/b1-idempotency-keys";

fn repo_b1() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../..").join(B1)
}

/// A fresh scratch root holding a copy of B1; `edit` changes its `lesson.toml` and `steps.en.md`.
fn root(name: &str, edit: impl Fn(&str, &str) -> (String, String)) -> PathBuf {
    let dir = Path::new(env!("CARGO_TARGET_TMPDIR"))
        .join("sdc-run-values")
        .join(name);
    let _ = std::fs::remove_dir_all(&dir);
    let lesson = dir.join(B1);
    std::fs::create_dir_all(lesson.join("golden")).unwrap();
    let toml = std::fs::read_to_string(repo_b1().join("lesson.toml")).unwrap();
    let steps = std::fs::read_to_string(repo_b1().join("steps.en.md")).unwrap();
    let (toml, steps) = edit(&toml, &steps);
    std::fs::write(lesson.join("lesson.toml"), toml).unwrap();
    std::fs::write(lesson.join("steps.en.md"), steps).unwrap();
    for e in std::fs::read_dir(repo_b1().join("golden")).unwrap() {
        let p = e.unwrap().path();
        if p.to_string_lossy().ends_with(".snap.json") {
            std::fs::copy(&p, lesson.join("golden").join(p.file_name().unwrap())).unwrap();
        }
    }
    dir
}

fn sdc(verb: &str, root: &Path, extra: &[&Path]) -> Output {
    Command::new(env!("CARGO_BIN_EXE_sdc"))
        .arg(verb)
        .arg("--root")
        .arg(root)
        .args(extra.iter().flat_map(|p| [Path::new("--out"), p]))
        .output()
        .unwrap()
}

fn stdout(o: &Output) -> String {
    String::from_utf8(o.stdout.clone()).unwrap()
}

/// The text `sdc check` prints for a broken B1; asserts it fails.
fn fails(name: &str, edit: impl Fn(&str, &str) -> (String, String)) -> String {
    let root = root(name, edit);
    let result = sdc("check", &root, &[]);
    assert_eq!(result.status.code(), Some(1), "{}", stdout(&result));
    stdout(&result)
}

#[test]
fn b1_declares_its_key_and_passes() {
    let root = root("ok", |t, s| (t.to_owned(), s.to_owned()));
    let result = sdc("check", &root, &[]);
    assert_eq!(result.status.code(), Some(0), "{}", stdout(&result));
}

#[test]
fn a_literal_the_golden_does_not_carry_fails() {
    let text = fails("literal", |t, s| {
        (
            t.replace("literal = \"k-1578\"", "literal = \"k-1579\""),
            s.to_owned(),
        )
    });
    assert!(text.contains("error[SDC100]"), "{text}");
    assert!(text.contains("carries `k-1578`"), "{text}");
    assert!(text.contains("lesson.toml:"), "{text}");
}

#[test]
fn a_golden_that_cannot_say_fails() {
    let text = fails("marker", |t, s| {
        (
            t.replace(
                "marker = \"start\"\nfield",
                "marker = \"no-such-marker\"\nfield",
            ),
            s.to_owned(),
        )
    });
    assert!(text.contains("error[SDC100]"), "{text}");
    assert!(
        text.contains("no event of the golden has the marker `no-such-marker`"),
        "{text}"
    );
    let text = fails("field", |t, s| {
        (
            t.replace("field = \"key\"", "field = \"amount\""),
            s.to_owned(),
        )
    });
    assert!(text.contains("error[SDC100]"), "{text}");
    assert!(text.contains("no text field `amount`"), "{text}");
    let text = fails("scenario", |t, s| {
        (
            t.replace(
                "scenario = \"keyed-reply-lost\"\nmarker = \"start\"",
                "scenario = \"naive-reply-lost\"\nmarker = \"start\"",
            ),
            s.to_owned(),
        )
    });
    // The naive run sends no key.
    assert!(text.contains("error[SDC100]"), "{text}");
    assert!(text.contains("no text field `key`"), "{text}");
}

/// A money run value (#267) is proved as a literal is: the same minor units and currency in a
/// money field of the golden.
#[test]
fn money_the_golden_does_not_carry_fails() {
    let first = "name = \"first-debit\"\nmoney = { minor = \"12000\", currency = \"EUR\" }";
    let case = |name: &str, from: &str, to: &str, says: &str| {
        let text = fails(name, |t, s| {
            assert!(t.contains(from), "{name}");
            (t.replacen(from, to, 1), s.to_owned())
        });
        assert!(text.contains("error[SDC100]"), "{name}: {text}");
        assert!(text.contains(says), "{name}: {text}");
    };
    case(
        "money-minor",
        first,
        &first.replace("12000", "12001"),
        "run value `first-debit` has the money `{ minor = \"12001\", currency = \"EUR\" }`, but the default golden of `naive-reply-lost` carries `{ minor = \"12000\", currency = \"EUR\" }`",
    );
    case(
        "money-currency",
        first,
        &first.replace("EUR", "USD"),
        "carries `{ minor = \"12000\", currency = \"EUR\" }`",
    );
    // A text field is not money, and money is not a literal.
    case(
        "money-text-field",
        "marker = \"charged\"\nfield = \"amount\"",
        "marker = \"charged\"\nfield = \"entry\"",
        "the event marked `charged` has no money field `entry` in its payload",
    );
    case(
        "money-marker",
        "marker = \"charged-again\"\nfield",
        "marker = \"nowhere\"\nfield",
        "no event of the golden has the marker `nowhere`",
    );
}

#[test]
fn a_missing_golden_fails() {
    let root = root("no-golden", |t, s| (t.to_owned(), s.to_owned()));
    std::fs::remove_file(root.join(B1).join("golden/keyed-reply-lost.snap.json")).unwrap();
    let result = sdc("check", &root, &[]);
    let text = stdout(&result);
    assert_eq!(result.status.code(), Some(1), "{text}");
    assert!(text.contains("error[SDC100]"), "{text}");
    assert!(text.contains("golden/keyed-reply-lost.snap.json"), "{text}");
}

#[test]
fn another_spelling_in_a_card_fails_with_its_position() {
    let text = fails("spelling", |t, s| {
        (
            t.to_owned(),
            s.replacen("such as k-1578", "such as K-1578", 1)
                .replacen("key k-1578 again", "key k1578 again", 1)
                .replacen(
                    "## reply-stored: The service",
                    "## reply-stored: The k_1578 service",
                    1,
                ),
        )
    });
    assert_eq!(text.matches("error[SDC101]").count(), 3, "{text}");
    assert!(
        text.contains(
            "`K-1578` is another spelling of run value `idempotency-key`: write `k-1578`"
        ),
        "{text}"
    );
    assert!(text.contains("`k1578`"), "{text}");
    assert!(text.contains("`k_1578`"), "{text}");
    assert!(text.contains("steps.en.md:25:"), "{text}");
}

#[test]
fn a_longer_word_is_not_another_spelling() {
    let root = root("longer", |t, s| {
        (
            t.to_owned(),
            s.replacen("such as k-1578", "such as k-15789 or k-1578-x", 1),
        )
    });
    let result = sdc("check", &root, &[]);
    assert_eq!(result.status.code(), Some(0), "{}", stdout(&result));
}

#[test]
fn emphasis_around_the_literal_is_not_another_spelling() {
    let root = root("emphasis", |t, s| {
        (
            t.to_owned(),
            s.replacen("such as k-1578", "such as _k-1578_ or __k-1578__", 1),
        )
    });
    let result = sdc("check", &root, &[]);
    assert_eq!(result.status.code(), Some(0), "{}", stdout(&result));
}

#[test]
fn the_build_writes_the_table_into_lesson_json() {
    let root = root("build", |t, s| (t.to_owned(), s.to_owned()));
    let out = root.join("out");
    let result = sdc("build", &root, &[&out]);
    assert_eq!(result.status.code(), Some(0), "{}", stdout(&result));
    let text = std::fs::read_to_string(out.join("lessons/b1/lesson.json")).unwrap();
    let doc: serde_json::Value = serde_json::from_str(&text).unwrap();
    assert_eq!(
        doc["run_values"],
        serde_json::json!([
            {
                "name": "idempotency-key",
                "literal": "k-1578",
                "scenario": "keyed-reply-lost",
                "marker": "start",
                "field": "key",
            },
            {
                "name": "first-debit",
                "money": { "minor": "12000", "currency": "EUR" },
                "scenario": "naive-reply-lost",
                "marker": "charged",
                "field": "amount",
            },
            {
                "name": "second-debit",
                "money": { "minor": "12000", "currency": "EUR" },
                "scenario": "naive-reply-lost",
                "marker": "charged-again",
                "field": "amount",
            },
        ])
    );
    // The statement of the double charge names both amounts (#267).
    let step = doc["steps"]
        .as_array()
        .unwrap()
        .iter()
        .find(|s| s["id"] == "charged-twice")
        .unwrap();
    assert_eq!(
        step["app"],
        serde_json::json!({ "screen": "statement", "amounts": ["first-debit", "second-debit"] })
    );
    // The prose keeps the literal: no template syntax, no placeholder.
    assert!(text.contains("k-1578"));
    assert!(!text.contains("{{"));
}

#[test]
fn a_lesson_with_no_run_values_builds_without_the_key() {
    let root = root("none", |t, s| {
        (
            t.split("\n# Run values").next().unwrap().replace(
                "app = { screen = \"statement\", amounts = [\"first-debit\", \"second-debit\"] }",
                "app = { screen = \"done\" }",
            ) + "\n",
            s.to_owned(),
        )
    });
    let out = root.join("out");
    let result = sdc("build", &root, &[&out]);
    assert_eq!(result.status.code(), Some(0), "{}", stdout(&result));
    let text = std::fs::read_to_string(out.join("lessons/b1/lesson.json")).unwrap();
    assert!(!text.contains("run_values"));
}

fn fixture(name: &str) -> serde_json::Value {
    let path = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../packages/player/test/fixtures/run-values")
        .join(name);
    serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
}

/// The player's run value test (`packages/player/test/run-values.test.ts`) cannot re-run B1 in
/// WASM, so it plays the compiled lesson and the seed-7 trace from fixtures. They must be what
/// the build writes, or the test would prove nothing about the real page. To refresh them, build
/// B1 (at seed 7 for the trace) and copy the files: see the test's header.
#[test]
fn the_players_fixtures_are_what_the_build_writes() {
    let root = root("fixtures", |t, s| (t.to_owned(), s.to_owned()));
    let out = root.join("out");
    let result = sdc("build", &root, &[&out]);
    assert_eq!(result.status.code(), Some(0), "{}", stdout(&result));
    let lesson = std::fs::read_to_string(out.join("lessons/b1/lesson.json")).unwrap();
    assert_eq!(
        serde_json::from_str::<serde_json::Value>(&lesson).unwrap(),
        fixture("b1-lesson.json"),
        "b1-lesson.json is out of date"
    );

    let root = root_at_seed_7("fixtures-seed-7");
    let out = root.join("out");
    let result = sdc("build", &root, &[&out]);
    assert_eq!(result.status.code(), Some(0), "{}", stdout(&result));
    let trace = std::fs::read_to_string(out.join("traces/b1/keyed-reply-lost.json")).unwrap();
    assert_eq!(
        serde_json::from_str::<serde_json::Value>(&trace).unwrap(),
        fixture("keyed-reply-lost.seed-7.json"),
        "keyed-reply-lost.seed-7.json is out of date"
    );
    // The run's key is not the default one: the cards would be wrong at this seed without the swap.
    assert!(trace.contains("\"key\":\"k-b358\""));
    assert!(!trace.contains("k-1578"));
}

fn root_at_seed_7(name: &str) -> PathBuf {
    root(name, |t, s| {
        (t.replace("seed = \"42\"", "seed = \"7\""), s.to_owned())
    })
}

/// B1 with the view `app` on its step `charged-twice`, which plays `naive-reply-lost`: the debits
/// are at 55 ms (`charged`) and 2 055 ms (`charged-again`).
fn with_balance(app: &str) -> impl Fn(&str, &str) -> (String, String) {
    let app = format!("app = {{ screen = \"balance\", {app} }}");
    move |t, s| {
        let old = "app = { screen = \"statement\", amounts = [\"first-debit\", \"second-debit\"] }";
        assert!(t.contains(old));
        (t.replace(old, &app), s.to_owned())
    }
}

#[test]
fn the_age_of_a_balance_comes_from_the_run() {
    for (name, app, age) in [
        (
            "age-old",
            "amounts = [\"second-debit\"], as_of = \"charged\"",
            Some(2000),
        ),
        (
            "age-now",
            "amounts = [\"second-debit\"], as_of = \"charged-again\"",
            Some(0),
        ),
        ("age-none", "amounts = [\"second-debit\"]", None),
    ] {
        let root = root(name, with_balance(app));
        let out = root.join("out");
        let result = sdc("build", &root, &[&out]);
        assert_eq!(result.status.code(), Some(0), "{}", stdout(&result));
        let text = std::fs::read_to_string(out.join("lessons/b1/lesson.json")).unwrap();
        let doc: serde_json::Value = serde_json::from_str(&text).unwrap();
        let steps = doc["steps"].as_array().unwrap();
        let step = steps.iter().find(|s| s["id"] == "charged-twice").unwrap();
        assert_eq!(
            step["app"]
                .get("age_ms")
                .and_then(serde_json::Value::as_u64),
            age
        );
        assert!(steps.iter().all(|s| s["id"] == "charged-twice"
            || s.get("app").is_none_or(|a| a.get("age_ms").is_none())));
    }
}

#[test]
fn an_age_the_run_cannot_give_fails() {
    let case = |name: &str, app: &str, says: &str| {
        let text = fails(name, with_balance(app));
        assert!(text.contains("error[SDC122]"), "{name}: {text}");
        assert!(text.contains(says), "{name}: {text}");
    };
    case(
        "age-no-marker",
        "amounts = [\"second-debit\"], as_of = \"cache-filled\"",
        "no event of the run `naive-reply-lost` has the marker `cache-filled`",
    );
    case(
        "age-no-amount",
        "amounts = [\"second-debit\"], as_of = \"captured\"",
        "the event marked `captured` does not have the amount of run value `second-debit`",
    );
    case(
        "age-after",
        "amounts = [\"first-debit\"], as_of = \"charged-again\"",
        "is at 2055 ms, after the event of run value `first-debit` at 55 ms",
    );
    // An age belongs to the run that the step plays. A balance of this moment does not.
    let on_replayed = |as_of: &'static str| {
        move |t: &str, s: &str| {
            let at = t.find("id = \"replayed\"").unwrap();
            let (head, tail) = t.split_at(at);
            let app = format!(
                "app = {{ screen = \"balance\", amounts = [\"second-debit\"], as_of = \"{as_of}\" }}"
            );
            let tail = tail.replacen("app = { screen = \"done\" }", &app, 1);
            (format!("{head}{tail}"), s.to_owned())
        }
    };
    let text = fails("age-other-run", on_replayed("charged"));
    assert!(
        text.contains(
            "the age is from the run `naive-reply-lost`, but the step plays `keyed-reply-lost`"
        ),
        "{text}"
    );
    let root = root("age-other-run-now", on_replayed("charged-again"));
    let result = sdc("check", &root, &[]);
    assert_eq!(result.status.code(), Some(0), "{}", stdout(&result));
}

#[test]
fn a_literal_is_not_a_balance() {
    let text = fails(
        "balance-literal",
        with_balance("amounts = [\"idempotency-key\"]"),
    );
    assert!(text.contains("error[SDC108]"), "{text}");
    assert!(
        text.contains("a balance is a run value with money"),
        "{text}"
    );
}
