//! Round trip of the safe entry point: the same request gives the same bytes, the bytes are
//! a trace or an error object in the contract's key order, and hostile input gets an error
//! object, never a panic. Each `*.request.json` in `fixtures/` has an `*.expected.json`
//! beside it; `tools/wasm/parity.mjs` checks the built WebAssembly module against the same
//! files, which makes native and WebAssembly output byte-identical. Set `BLESS=1` to
//! rewrite the expected files after a deliberate change.
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::panic,
    clippy::indexing_slicing,
    reason = "test code"
)]

use std::fs;
use std::path::PathBuf;

use sim_wasm::run_json;

fn fixtures() -> Vec<PathBuf> {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures");
    let mut v: Vec<PathBuf> = fs::read_dir(dir)
        .unwrap()
        .map(|e| e.unwrap().path())
        .filter(|p| p.to_string_lossy().ends_with(".request.json"))
        .collect();
    v.sort();
    v
}

fn fixture(name: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(format!("tests/fixtures/{name}.request.json"))
}

fn text(bytes: &[u8]) -> &str {
    std::str::from_utf8(bytes).unwrap()
}

fn is_error(out: &[u8]) -> bool {
    text(out).starts_with("{\"schema_version\":\"1.0\",\"error\":{")
}

fn code(out: &[u8]) -> String {
    let s = text(out);
    let from = s.find("\"code\":\"").unwrap().checked_add(8).unwrap();
    s[from..].split('"').next().unwrap().to_owned()
}

#[test]
fn fixtures_match_their_expected_output_byte_for_byte() {
    let bless = std::env::var_os("BLESS").is_some();
    assert!(fixtures().len() >= 3);
    for req in fixtures() {
        let out = run_json(&fs::read(&req).unwrap());
        let expected = PathBuf::from(req.to_string_lossy().replace(".request.", ".expected."));
        if bless {
            fs::write(&expected, &out).unwrap();
        }
        assert_eq!(
            text(&out),
            text(&fs::read(&expected).unwrap()),
            "{}",
            req.display()
        );
        assert!(!is_error(&out), "{} gave an error", req.display());
    }
}

#[test]
fn same_input_gives_same_bytes() {
    for req in fixtures() {
        let input = fs::read(&req).unwrap();
        assert_eq!(run_json(&input), run_json(&input));
    }
}

#[test]
fn trace_is_compact_and_in_contract_order() {
    let out = run_json(&fs::read(fixture("toy-happy")).unwrap());
    let s = text(&out);
    assert!(
        s.starts_with("{\"schema_version\":\"1.0\",\"model\":\"request-response\",\"scenario\":")
    );
    let order: Vec<usize> = [
        "\"seed\":",
        "\"faults\":",
        "\"actors\":",
        "\"edges\":",
        "\"events\":",
    ]
    .iter()
    .map(|k| s.find(k).unwrap())
    .collect();
    assert!(order.windows(2).all(|w| w[0] < w[1]));
    // Money is a string, never a number.
    assert!(s.contains("\"minor\":\"12000\""));
    assert!(!s.contains("\"minor\":1"));
    assert!(!s.contains(": ") && !s.contains(", ") && !s.contains('\n'));
}

#[test]
fn the_seed_is_written_as_a_string() {
    let out = run_json(&fs::read(fixture("toy-duplicate-fixed")).unwrap());
    assert!(text(&out).contains("\"seed\":\"18446744073709551615\""));
}

fn expect_error(input: &[u8], want: &str) {
    let out = run_json(input);
    assert!(is_error(&out), "{}", text(&out));
    assert_eq!(code(&out), want, "{}", text(&out));
}

#[test]
fn bad_input_gets_an_error_object() {
    let ok = r#"{"schema_version":"1.0","model":"request-response","scenario":"s","seed":"1","params":{},"faults":[]}"#;
    expect_error(b"", "invalid-json");
    expect_error(b"{", "invalid-json");
    expect_error(b"\xff\xfe", "invalid-json");
    expect_error(format!("{ok} x").as_bytes(), "invalid-json");
    expect_error(br#"{"a":1,"a":2}"#, "invalid-json");
    expect_error(br#"{"__proto__":1}"#, "invalid-json");
    expect_error(br#"{"a":"\ud800"}"#, "invalid-json");
    expect_error(br#"{"a":1.5}"#, "invalid-json");
    expect_error(br#"{"a":-0}"#, "invalid-json");
    expect_error(b"[]", "invalid-request");
    expect_error(b"{}", "invalid-request");
    expect_error(
        ok.replace("\"faults\":[]", "\"faults\":[],\"x\":1")
            .as_bytes(),
        "invalid-request",
    );
    expect_error(
        ok.replace("\"seed\":\"1\"", "\"seed\":1").as_bytes(),
        "invalid-request",
    );
    expect_error(ok.replace("\"1\"", "\"01\"").as_bytes(), "invalid-request");
    expect_error(
        ok.replace("\"1\"", "\"18446744073709551616\"").as_bytes(),
        "invalid-request",
    );
    expect_error(
        ok.replace("\"1.0\"", "\"2.0\"").as_bytes(),
        "unsupported-version",
    );
    // 1.2 (the at-most bound, issue #156) is this engine's version; 1.3 is newer.
    expect_error(
        ok.replace("\"1.0\"", "\"1.3\"").as_bytes(),
        "unsupported-version",
    );
    expect_error(
        ok.replace("request-response", "saga-v9").as_bytes(),
        "unknown-model",
    );
    expect_error(
        ok.replace("\"params\":{}", "\"params\":{\"nope\":\"x\"}")
            .as_bytes(),
        "invalid-request",
    );
    expect_error(
        ok.replace(
            "\"faults\":[]",
            "\"faults\":[{\"id\":\"f\",\"kind\":\"drop\",\"target\":\"nowhere\"}]",
        )
        .as_bytes(),
        "invalid-request",
    );
}

#[test]
fn error_object_carries_a_pointer_when_the_field_is_known() {
    let out = run_json(br#"{"schema_version":"1.0","model":"saga-v9","scenario":"s","seed":"1","params":{},"faults":[]}"#);
    assert_eq!(
        text(&out),
        r#"{"schema_version":"1.0","error":{"code":"unknown-model","message":"no model with this id in this bundle","path":"/model"}}"#
    );
}

#[test]
fn nesting_deeper_than_ten_is_a_limit() {
    let deep = format!("{}{}", "[".repeat(11), "]".repeat(11));
    expect_error(deep.as_bytes(), "limit-exceeded");
    let fine = format!("{}{}", "[".repeat(10), "]".repeat(10));
    expect_error(fine.as_bytes(), "invalid-request");
}

#[test]
fn a_request_over_64_kib_is_a_limit() {
    expect_error(&vec![b' '; 64 * 1024 + 1], "limit-exceeded");
}

#[test]
fn garbage_of_any_size_is_refused_quickly() {
    let start = std::time::Instant::now();
    for len in [1, 100, 64 * 1024, 1_000_000] {
        let junk: Vec<u8> = (0..len).map(|n| u8::try_from(n % 251).unwrap()).collect();
        assert!(is_error(&run_json(&junk)));
        let braces = vec![b'{'; len];
        assert!(is_error(&run_json(&braces)));
    }
    assert!(start.elapsed().as_secs() < 5);
}

#[test]
fn many_faults_are_a_limit_not_a_trap() {
    let one = r#"{"id":"f","kind":"drop","target":"client-to-service"}"#;
    let faults = vec![one; 40].join(",");
    let req = format!(
        r#"{{"schema_version":"1.0","model":"request-response","scenario":"s","seed":"1","params":{{}},"faults":[{faults}]}}"#
    );
    expect_error(req.as_bytes(), "limit-exceeded");
}

#[test]
fn hidden_characters_in_text_are_refused_but_zwj_and_zwnj_pass_the_text_rule() {
    let ok = r#"{"schema_version":"1.0","model":"request-response","scenario":"s","seed":"1","params":{"variant":"X"},"faults":[]}"#;
    for hidden in ["\\u202e", "\\u200b", "\\u001b", "\\u2028", "\\ufeff"] {
        let out = run_json(ok.replace('X', &format!("a{hidden}b")).as_bytes());
        assert!(is_error(&out), "{hidden}");
        assert_eq!(code(&out), "invalid-request");
        assert!(
            text(&out).contains("\"path\":\"/params/variant\""),
            "{}",
            text(&out)
        );
    }
    // ZWJ and ZWNJ pass the text rule; the model then refuses the value for another reason.
    let out = run_json(ok.replace('X', "a\\u200db").as_bytes());
    assert!(!text(&out).contains("not valid text"), "{}", text(&out));
}

#[test]
fn the_fixed_answer_for_a_request_over_64_kib_is_limit_exceeded() {
    let out = sim_wasm::request_too_large();
    assert_eq!(
        text(&out),
        r#"{"schema_version":"1.0","error":{"code":"limit-exceeded","message":"request larger than 64 KiB"}}"#
    );
    assert_eq!(out, run_json(&vec![b' '; 64 * 1024 + 1]));
}
