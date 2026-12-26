//! `lessons/clouds.toml` (ADR-017): the checks SDC117 to SDC121, the age of a row, and the
//! compiled lesson of each cloud. Each case is the toy lesson in a scratch root, with a cloud
//! file that has one thing changed.
#![forbid(unsafe_code)]
#![expect(
    clippy::unwrap_used,
    reason = "test helpers outside #[test] functions; a broken fixture should fail loudly"
)]

use std::path::{Path, PathBuf};
use std::process::{Command, Output};

use serde_json::Value;

const TODAY: &str = "2026-12-24";

const SERVICES: &str = r#"schema_version = "1.0"

[[services]]
job = "server"
cloud = "aws"
label = "API Gateway"
official = "Amazon API Gateway"
icon = "aws-x"
setting = "A REST API"
source = "https://docs.aws.amazon.com/x"
checked = "2026-12-01"

[[services]]
job = "server"
cloud = "azure"
label = "API Management"
official = "Azure API Management"
source = "https://learn.microsoft.com/x"
checked = "2026-12-01"

[[services]]
job = "server"
cloud = "gcp"
own_code = true
nearest = { label = "Balancer", official = "Cloud Balancer", icon = "gcp-y" }
source = "https://docs.cloud.google.com/x"
checked = "2026-12-01"
"#;

const LESSON: &str = r#"
[[lessons]]
id = "toy"
treatment = "existing-runs"
boxes = [{ actor = "service", job = "server" }]

[[lessons.behaviours]]
name = "A lost reply"
runs = ["happy-path", "naive-reply-lost", "fixed-reply-lost"]
step = "reply-lost"
aws = { claim = "differs", sentence = "API Gateway: it waits 29 seconds at most.", source = "https://docs.aws.amazon.com/y", checked = "2026-12-01" }
azure = { claim = "same", setting = "timeout", source = "https://learn.microsoft.com/y", checked = "2026-12-01" }
gcp = { claim = "same", source = "https://docs.cloud.google.com/y", checked = "2026-12-01" }

[[lessons.notes]]
cloud = "aws"
text = "A note."
source = "https://docs.aws.amazon.com/z"
checked = "2026-12-01"
"#;

const OPTIONS: &str = r#"
[[options]]
jobs = ["server"]
cloud = "aws"
lesson = true
official = "Amazon API Gateway, REST"
pro = "First pro."
con = "First con."
when = "When it fits."
source = "https://docs.aws.amazon.com/o"
checked = "2026-12-01"

[[options]]
jobs = ["server"]
cloud = "aws"
official = "Other"
pro = "Second pro."
con = "Second con."
when = "For small work."
source = "https://docs.aws.amazon.com/p"
checked = "2026-12-01"

[[options]]
jobs = ["own-code"]
cloud = "aws"
official = "Containers"
pro = "A pro."
con = "A con."
when = "When it fits."
source = "https://docs.aws.amazon.com/q"
checked = "2026-12-01"

[[options]]
jobs = ["own-code"]
cloud = "aws"
official = "Functions"
pro = "A pro."
con = "A con."
when = "When it fits."
source = "https://docs.aws.amazon.com/r"
checked = "2026-12-01"
"#;

fn with_options() -> String {
    format!("{}{OPTIONS}", file())
}

fn file() -> String {
    format!("{SERVICES}{LESSON}")
}

/// A fresh root with the toy lesson and, when it is given, the cloud file `clouds`.
fn root(name: &str, clouds: Option<&str>) -> PathBuf {
    let dir = Path::new(env!("CARGO_TARGET_TMPDIR"))
        .join("sdc-clouds")
        .join(name);
    let _ = std::fs::remove_dir_all(&dir);
    let toy = "lessons/toy-request-response";
    std::fs::create_dir_all(dir.join(toy)).unwrap();
    let repo = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .join(toy);
    for f in ["lesson.toml", "steps.en.md"] {
        std::fs::copy(repo.join(f), dir.join(toy).join(f)).unwrap();
    }
    if let Some(text) = clouds {
        std::fs::write(dir.join("lessons/clouds.toml"), text).unwrap();
    }
    dir
}

fn sdc(command: &str, root: &Path, today: &str) -> Output {
    Command::new(env!("CARGO_BIN_EXE_sdc"))
        .args([command, "--today", today, "--root"])
        .arg(root)
        .output()
        .unwrap()
}

fn text(bytes: &[u8]) -> String {
    String::from_utf8(bytes.to_vec()).unwrap()
}

/// The compiled file `name` of the toy lesson.
fn compiled(root: &Path, name: &str) -> Value {
    let path = root.join("target/sdc/lessons/toy").join(name);
    serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
}

fn built(name: &str, clouds: &str, today: &str) -> (PathBuf, String) {
    let root = root(name, Some(clouds));
    let out = sdc("build", &root, today);
    assert_eq!(out.status.code(), Some(0), "{}", text(&out.stdout));
    (root, text(&out.stderr))
}

fn server(doc: &Value) -> &Value {
    doc.pointer("/scene/actors")
        .and_then(Value::as_array)
        .unwrap()
        .iter()
        .find(|a| a["id"] == "service")
        .unwrap()
}

#[test]
#[expect(clippy::too_many_lines, reason = "one table of cases")]
fn each_broken_rule_has_its_code() {
    let swap = |from: &str, to: &str| {
        let f = file();
        assert!(f.contains(from), "{from}");
        f.replacen(from, to, 1)
    };
    let sentence = "API Gateway: it waits 29 seconds at most.";
    let cases = [
        ("lesson", "SDC117", swap("id = \"toy\"", "id = \"zz\"")),
        (
            "actor",
            "SDC117",
            swap("actor = \"service\"", "actor = \"nobody\""),
        ),
        ("run", "SDC117", swap("\"happy-path\"", "\"no-such-run\"")),
        (
            "step",
            "SDC117",
            swap("step = \"reply-lost\"", "step = \"nowhere\""),
        ),
        ("run-missing", "SDC118", swap("\"happy-path\", ", "")),
        (
            "no-sentence",
            "SDC118",
            swap(&format!("sentence = \"{sentence}\", "), ""),
        ),
        (
            "same-sentence",
            "SDC118",
            swap("claim = \"differs\"", "claim = \"same\""),
        ),
        (
            "no-label",
            "SDC118",
            swap(sentence, "It waits 29 seconds at most."),
        ),
        (
            "long",
            "SDC118",
            swap(
                sentence,
                &format!("API Gateway: {}", "word ".repeat(19).trim_end()),
            ),
        ),
        ("names-only", "SDC118", swap("existing-runs", "names-only")),
        (
            "same-design",
            "SDC118",
            swap("\"existing-runs\"", "\"same\""),
        ),
        (
            "no-official",
            "SDC118",
            swap("official = \"Amazon API Gateway\"\n", ""),
        ),
        (
            "own-and-name",
            "SDC118",
            swap("own_code = true", "own_code = true\nlabel = \"X\""),
        ),
        (
            "nearest-on-a-service",
            "SDC118",
            swap(
                "icon = \"aws-x\"",
                "nearest = { label = \"X\", official = \"X\", icon = \"aws-x\" }",
            ),
        ),
        (
            "nearest-of-another-cloud",
            "SDC118",
            swap("icon = \"gcp-y\"", "icon = \"aws-y\""),
        ),
        (
            "own-and-icon",
            "SDC118",
            swap("own_code = true", "own_code = true\nicon = \"gcp-x\""),
        ),
        (
            "icon-of-another-cloud",
            "SDC118",
            swap("icon = \"aws-x\"", "icon = \"azure-x\""),
        ),
        (
            "late-step",
            "SDC118",
            swap("step = \"reply-lost\"", "step = \"decide\""),
        ),
        (
            "engine-of-a-service",
            "SDC118",
            swap(
                "https://docs.aws.amazon.com/x",
                "https://www.postgresql.org/x",
            ),
        ),
        (
            "engine-with-no-path",
            "SDC118",
            swap(
                "https://docs.aws.amazon.com/x",
                "https://www.postgresql.org",
            ),
        ),
        (
            "engine-with-a-query",
            "SDC118",
            swap(
                "https://docs.aws.amazon.com/x",
                "https://www.postgresql.org?docs",
            ),
        ),
        (
            "engine-with-a-fragment",
            "SDC118",
            swap(
                "https://docs.aws.amazon.com/x",
                "https://www.postgresql.org#x",
            ),
        ),
        (
            "engine-of-a-claim",
            "SDC118",
            swap(
                "https://docs.aws.amazon.com/y",
                "https://www.postgresql.org/x",
            ),
        ),
        (
            "two-services",
            "SDC119",
            swap("cloud = \"azure\"", "cloud = \"aws\""),
        ),
        ("two-lessons", "SDC119", format!("{}{LESSON}", file())),
        (
            "two-runs",
            "SDC119",
            swap("\"happy-path\"", "\"naive-reply-lost\""),
        ),
        ("future", "SDC120", swap("2026-12-01", "2026-12-25")),
        ("no-day", "SDC120", swap("2026-12-01", "2026-02-30")),
        ("html", "SDC034", swap("A note.", "A <b>note</b>.")),
        (
            "host",
            "SDC014",
            swap("https://docs.aws.amazon.com/x", "https://example.com/x"),
        ),
        (
            "http",
            "SDC014",
            swap(
                "https://docs.aws.amazon.com/x",
                "http://docs.aws.amazon.com/x",
            ),
        ),
        (
            "field",
            "SDC012",
            swap(
                "label = \"API Gateway\"",
                "label = \"API Gateway\"\nlogo = \"x\"",
            ),
        ),
        ("syntax", "SDC010", swap("[[services]]", "[[services")),
    ];
    for (name, code, clouds) in cases {
        let root = root(&format!("bad-{name}"), Some(&clouds));
        let out = sdc("check", &root, TODAY);
        let shown = text(&out.stdout);
        assert_eq!(out.status.code(), Some(1), "{name}: {shown}");
        assert!(
            shown.contains(&format!("error[{code}]")) && shown.contains("lessons/clouds.toml:"),
            "{name}: expected {code}\n{shown}"
        );
    }
    let ok = sdc("check", &root("good", Some(&file())), TODAY);
    assert_eq!(ok.status.code(), Some(0), "{}", text(&ok.stdout));
    assert!(
        !text(&ok.stderr).contains("warning"),
        "{}",
        text(&ok.stderr)
    );
}

#[test]
fn a_cloud_file_names_the_boxes_and_keeps_the_general_lesson() {
    let plain = root("plain", None);
    assert_eq!(sdc("build", &plain, TODAY).status.code(), Some(0));
    let (root, _) = built("named", &file(), TODAY);
    let bytes = |r: &Path| std::fs::read(r.join("target/sdc/lessons/toy/lesson.json")).unwrap();
    assert_eq!(
        bytes(&plain),
        bytes(&root),
        "the General lesson never changes"
    );
    assert!(!plain.join("target/sdc/lessons/toy/aws.json").exists());

    let general = compiled(&root, "lesson.json");
    let aws = compiled(&root, "aws.json");
    assert_eq!(server(&aws)["name"], "API Gateway");
    assert_eq!(server(&aws)["job"], server(&general)["name"]);
    assert_eq!(server(&aws)["logo"], "aws-x");
    assert!(server(&general).get("logo").is_none(), "no logo in General");
    assert_eq!(aws["cloud"]["state"], "named");
    assert_eq!(aws["cloud"]["services"], serde_json::json!(["API Gateway"]));
    let card = aws["prose"]["en"]["reply-lost"].as_array().unwrap();
    let before = general["prose"]["en"]["reply-lost"].as_array().unwrap();
    assert_eq!(card.len(), before.len() + 1);
    assert_eq!(
        card.last().unwrap()["children"][0]["text"],
        "API Gateway: it waits 29 seconds at most."
    );
    assert_eq!(
        aws["traces"], general["traces"],
        "a cloud plays the same runs"
    );

    let azure = compiled(&root, "azure.json");
    assert_eq!(
        azure["prose"], general["prose"],
        "a claim that is same adds no text"
    );
    for part in ["jobs", "behaviours", "notes"] {
        assert_eq!(azure["cloud"][part], aws["cloud"][part], "one table");
    }

    let gcp = compiled(&root, "gcp.json");
    assert_eq!(server(&gcp)["name"], server(&general)["name"]);
    assert_eq!(server(&gcp)["job"], "Your code + Balancer");
    assert_eq!(server(&gcp)["nearest"], "gcp-y");
    assert!(server(&gcp).get("logo").is_none(), "no logo on own code");
    assert_eq!(gcp["cloud"]["services"], serde_json::json!([]));
    assert_eq!(gcp["cloud"]["jobs"][0]["cells"]["gcp"]["own_code"], true);
    assert_eq!(
        gcp["cloud"]["jobs"][0]["cells"]["gcp"]["nearest"],
        "Cloud Balancer"
    );
}

#[test]
fn an_old_or_missing_row_gives_the_general_names() {
    // 2026-12-01 and 180 days is 2027-05-30.
    let (root, warned) = built("day-180", &file(), "2027-05-30");
    assert_eq!(compiled(&root, "aws.json")["cloud"]["state"], "named");
    assert!(warned.contains("too old in 1 days"), "{warned}");
    let (root, warned) = built("day-181", &file(), "2027-05-31");
    assert!(warned.contains("shows the General names"), "{warned}");
    let aws = compiled(&root, "aws.json");
    assert_eq!(aws["cloud"]["state"], "general");
    assert_eq!(aws["scene"], compiled(&root, "lesson.json")["scene"]);
    assert_eq!(aws["cloud"]["jobs"][0]["cells"], serde_json::json!({}));

    // One claim that is not there takes the names of that cloud only.
    let line = "gcp = { claim = \"same\", source = \"https://docs.cloud.google.com/y\", checked = \"2026-12-01\" }\n";
    let (root, warned) = built("no-claim", &file().replace(line, ""), TODAY);
    assert!(warned.contains("no claim for `gcp`"), "{warned}");
    assert_eq!(compiled(&root, "gcp.json")["cloud"]["state"], "general");
    assert_eq!(compiled(&root, "aws.json")["cloud"]["state"], "named");
}

#[test]
fn the_other_treatments() {
    let same = format!("{SERVICES}\n[[lessons]]\nid = \"toy\"\ntreatment = \"same\"\n");
    let (root, _) = built("same", &same, TODAY);
    assert_eq!(compiled(&root, "aws.json")["cloud"]["state"], "same");
    // A lesson with no row makes no statement about a cloud.
    let (root, _) = built("no-row", SERVICES, TODAY);
    assert_eq!(compiled(&root, "aws.json")["cloud"]["state"], "general");
    let names = file().replace("existing-runs", "names-only").replace(
        "claim = \"differs\", sentence = \"API Gateway: it waits 29 seconds at most.\"",
        "claim = \"same\"",
    );
    let (root, _) = built("names", &names, TODAY);
    assert_eq!(server(&compiled(&root, "aws.json"))["name"], "API Gateway");
}

#[test]
fn a_build_of_one_day_is_deterministic() {
    let (a, _) = built("one", &file(), TODAY);
    let (b, _) = built("two", &file(), TODAY);
    for f in ["aws.json", "azure.json", "gcp.json"] {
        let read = |r: &Path| std::fs::read(r.join("target/sdc/lessons/toy").join(f)).unwrap();
        assert_eq!(read(&a), read(&b), "{f}");
    }
}

#[test]
fn a_group_of_options_has_its_rules() {
    let swap = |from: &str, to: &str| {
        let f = with_options();
        assert!(f.contains(from), "{from}");
        f.replacen(from, to, 1)
    };
    let second = OPTIONS.split("\n\n").nth(1).unwrap();
    let own = "jobs = [\"own-code\"]";
    let cases = [
        (
            "job",
            "SDC117",
            swap("jobs = [\"server\"]", "jobs = [\"nothing\"]"),
        ),
        (
            "long-pro",
            "SDC118",
            swap("First pro.", "word ".repeat(21).trim_end()),
        ),
        ("when", "SDC118", swap("For small work.", "Select it.")),
        (
            "two-names",
            "SDC119",
            swap("\"Other\"", "\"Amazon API Gateway, REST\""),
        ),
        (
            "two-groups",
            "SDC119",
            swap(own, "jobs = [\"server\", \"own-code\"]"),
        ),
        (
            "future-option",
            "SDC120",
            with_options().replace(
                "/p\"\nchecked = \"2026-12-01",
                "/p\"\nchecked = \"2027-12-01",
            ),
        ),
        ("one-row", "SDC121", with_options().replace(second, "")),
        ("no-lesson", "SDC121", swap("lesson = true\n", "")),
        (
            "second-lesson",
            "SDC121",
            swap(
                "official = \"Other\"",
                "lesson = true\nofficial = \"Other\"",
            ),
        ),
        (
            "own-lesson",
            "SDC121",
            swap(
                "official = \"Containers\"",
                "lesson = true\nofficial = \"Containers\"",
            ),
        ),
        (
            "not-the-box",
            "SDC121",
            swap("\"Amazon API Gateway, REST\"", "\"Balancer\""),
        ),
    ];
    for (name, code, clouds) in cases {
        let out = sdc(
            "check",
            &root(&format!("option-{name}"), Some(&clouds)),
            TODAY,
        );
        let shown = text(&out.stdout);
        assert_eq!(out.status.code(), Some(1), "{name}: {shown}");
        assert!(
            shown.contains(&format!("error[{code}]")),
            "{name}: expected {code}\n{shown}"
        );
    }
}

#[test]
fn a_cloud_page_has_the_options_of_its_cloud() {
    let (root, _) = built("options", &with_options(), TODAY);
    let options = compiled(&root, "aws.json")["cloud"]["options"].clone();
    let general = compiled(&root, "lesson.json");
    assert_eq!(options.as_array().unwrap().len(), 2);
    assert_eq!(
        options[0]["names"],
        serde_json::json!([server(&general)["name"]])
    );
    assert_eq!(options[0]["rows"][0]["lesson"], true);
    assert_eq!(options[0]["rows"][1]["con"], "Second con.");
    assert!(options[0]["rows"][1].get("lesson").is_none());
    // The group for the code of the team is last and has no box.
    assert_eq!(options[1]["names"], serde_json::json!([]));
    assert_eq!(
        compiled(&root, "azure.json")["cloud"]["options"],
        serde_json::json!([])
    );

    // One old row takes its group away, and the names on the boxes stay.
    let old = with_options().replace(
        "/p\"\nchecked = \"2026-12-01",
        "/p\"\nchecked = \"2026-01-01",
    );
    let (root, warned) = built("options-old", &old, TODAY);
    assert!(warned.contains("do not show this group"), "{warned}");
    let aws = compiled(&root, "aws.json");
    assert_eq!(aws["cloud"]["state"], "named");
    assert_eq!(aws["cloud"]["options"].as_array().unwrap().len(), 1);

    // A lesson that is the same on each cloud has only that last group.
    let same = format!("{SERVICES}{OPTIONS}\n[[lessons]]\nid = \"toy\"\ntreatment = \"same\"\n");
    let (root, _) = built("options-same", &same, TODAY);
    let options = compiled(&root, "aws.json")["cloud"]["options"].clone();
    assert_eq!(options.as_array().unwrap().len(), 1);
}
