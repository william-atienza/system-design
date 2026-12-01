//! The JSON boundary of the `wasm` feature: one request in, one response out, never a panic.
#![forbid(unsafe_code)]

use napkin::wasm::{MAX_REQUEST, run};

fn ask(request: &str) -> String {
    run(request.as_bytes())
}

#[test]
fn availability_round_trip_matches_the_manual_check() {
    let out = ask(r#"{"sheet":"availability","inputs":{"stages":[
            {"label":"API","availability":{"rate":"0.999"},"replicas":"1"},
            {"label":"Ledger","availability":{"rate":"0.999"},"replicas":"1"}]}}"#);
    assert!(
        out.starts_with(r#"{"sheet":"availability","lines":["#),
        "{out}"
    );
    assert!(
        out.contains(r#"{"kind":"result","label":"Availability","value":{"rate":"99.8001"},"unit":"percent","rounding":null}"#),
        "{out}"
    );
    assert!(out.contains(r#""rounding":"toward-zero""#), "{out}");
}

#[test]
fn every_sheet_answers() {
    let requests = [
        r#"{"sheet":"peak-tps","inputs":{"daily_transactions":"8640000","peak_hour_factor":{"rate":"2.5"},"payday_factor":{"rate":"3"},"cutoff_factor":{"rate":"1.2"}}}"#,
        r#"{"sheet":"storage-growth","inputs":{"records_per_day":"1000000","bytes_per_record":"500","retention_days":"365","overhead":{"rate":"0.3"},"copies":"3"}}"#,
        r#"{"sheet":"latency-budget","inputs":{"budget_ms":"300","hops":[{"label":"Gateway","ms":"20","calls":"1"}]}}"#,
        r#"{"sheet":"cost-per-transaction","inputs":{"currency":"EUR","monthly_transactions":"300000","fixed_monthly":[{"label":"Hosting","amount":{"minor":"1000000","currency":"EUR"}}],"per_transaction":[],"percentage":[{"label":"Interchange","rate":{"rate":"0.002"}}],"average_amount":{"minor":"5000","currency":"EUR"}}}"#,
        r#"{"sheet":"runtime-efficiency","inputs":{"requests_per_second":{"low":"500","high":"800"},"cpu_ms_per_request":{"low":"2","high":"5"},"memory_mib_at_rest":{"low":"60","high":"250"},"instances":{"low":"3","high":"6"},"cold_start_ms":{"low":"50","high":"4000"}}}"#,
    ];
    let expected = [
        r#""label":"Provision for (peak, rounded up to a whole TPS)","value":{"qty":"900"}"#,
        r#""value":{"qty":"711750000000"},"unit":"bytes""#,
        r#""label":"Headroom (budget − spent; negative is over budget)","value":{"qty":"280"}"#,
        r#""label":"Cost per transaction","value":{"minor":"14","currency":"EUR"}"#,
        r#""value":{"low":"1","high":"4"},"unit":"cores""#,
    ];
    for (request, want) in requests.iter().zip(expected) {
        let out = ask(request);
        assert!(out.contains(want), "{request}\n→ {out}");
    }
}

#[test]
fn bad_requests_get_a_coded_error() {
    let cases = [
        ("", r#"{"error":{"code":"invalid-json","field":null}}"#),
        ("{", r#"{"error":{"code":"invalid-json","field":null}}"#),
        (
            r#"{"sheet":"x","inputs":{}}"#,
            r#"{"error":{"code":"unknown-sheet","field":"sheet"}}"#,
        ),
        (
            r#"{"sheet":"peak-tps","sheet":"peak-tps"}"#,
            r#"{"error":{"code":"invalid-json","field":null}}"#,
        ),
        // Numbers are refused: integers, rates and money are strings.
        (
            r#"{"sheet":"latency-budget","inputs":{"budget_ms":300,"hops":[]}}"#,
            r#"{"error":{"code":"invalid-request","field":null}}"#,
        ),
        (
            r#"{"sheet":"latency-budget","inputs":{"budget_ms":"0300","hops":[]}}"#,
            r#"{"error":{"code":"invalid-request","field":"budget_ms"}}"#,
        ),
        (
            r#"{"sheet":"latency-budget","inputs":{"budget_ms":"0","hops":[]}}"#,
            r#"{"error":{"code":"invalid-input","field":"budget_ms"}}"#,
        ),
        (
            r#"{"sheet":"latency-budget","inputs":{"budget_ms":"1","hops":[],"extra":"1"}}"#,
            r#"{"error":{"code":"invalid-request","field":"inputs"}}"#,
        ),
        (
            r#"{"sheet":"runtime-efficiency","inputs":{"requests_per_second":{"low":"9","high":"1"},"cpu_ms_per_request":{"low":"2","high":"5"},"memory_mib_at_rest":{"low":"60","high":"250"},"instances":{"low":"3","high":"6"},"cold_start_ms":{"low":"50","high":"4000"}}}"#,
            r#"{"error":{"code":"invalid-range","field":"requests_per_second"}}"#,
        ),
        (
            r#"{"sheet":"cost-per-transaction","inputs":{"currency":"EUR","monthly_transactions":"1","fixed_monthly":[],"per_transaction":[{"label":"x","amount":{"minor":"5","currency":"JPY"}}],"percentage":[],"average_amount":{"minor":"1","currency":"EUR"}}}"#,
            r#"{"error":{"code":"currency-mismatch","field":null}}"#,
        ),
        (
            r#"{"sheet":"storage-growth","inputs":{"records_per_day":"18446744073709551615","bytes_per_record":"18446744073709551615","retention_days":"4294967295","overhead":{"rate":"1"},"copies":"4294967295"}}"#,
            r#"{"error":{"code":"overflow","field":null}}"#,
        ),
        (
            r#"{"sheet":"storage-growth","inputs":{"records_per_day":"18446744073709551616","bytes_per_record":"1","retention_days":"1","overhead":{"rate":"0"},"copies":"1"}}"#,
            r#"{"error":{"code":"invalid-input","field":"records_per_day"}}"#,
        ),
    ];
    for (request, want) in cases {
        assert_eq!(ask(request), want, "{request}");
    }
    let deep = format!("{}{}", "[".repeat(20), "]".repeat(20));
    assert_eq!(
        ask(&deep),
        r#"{"error":{"code":"limit-exceeded","field":null}}"#
    );
    let big = " ".repeat(MAX_REQUEST + 1);
    assert_eq!(
        ask(&big),
        r#"{"error":{"code":"limit-exceeded","field":null}}"#
    );
    assert_eq!(
        run(&[0xff, 0xfe]),
        r#"{"error":{"code":"invalid-json","field":null}}"#
    );
}

#[test]
fn labels_are_escaped_on_the_way_out() {
    let out = ask(
        r#"{"sheet":"latency-budget","inputs":{"budget_ms":"10","hops":[{"label":"Say \"hi\" \\ é 😀","ms":"1","calls":"1"}]}}"#,
    );
    assert!(
        out.contains(r#""label":"Say \"hi\" \\ é 😀 (1 ms × 1 calls)""#),
        "{out}"
    );
    let control = ask(
        r#"{"sheet":"latency-budget","inputs":{"budget_ms":"10","hops":[{"label":"a\nb","ms":"1","calls":"1"}]}}"#,
    );
    assert_eq!(
        control,
        r#"{"error":{"code":"invalid-request","field":"label"}}"#
    );
}

/// Arbitrary bytes never panic and always produce a JSON object.
#[test]
fn noise_never_panics() {
    let mut rng = sim_core::Rng::from_seed(80);
    let alphabet = br#"{}[]":,\ abcdefghijklmnopqrstuvwxyz0123456789-.eE"#;
    let seed_request = br#"{"sheet":"availability","inputs":{"stages":[{"label":"A","availability":{"rate":"0.9"},"replicas":"2"}]}}"#;
    for _ in 0..2_000 {
        let mut bytes = seed_request.to_vec();
        for _ in 0..=rng.below(6).unwrap_or(0) {
            let at = usize::try_from(rng.below(bytes.len() as u64).unwrap_or(0)).unwrap_or(0);
            let pick = usize::try_from(rng.below(alphabet.len() as u64).unwrap_or(0)).unwrap_or(0);
            if let (Some(slot), Some(&b)) = (bytes.get_mut(at), alphabet.get(pick)) {
                *slot = b;
            }
        }
        let out = run(&bytes);
        assert!(out.starts_with('{') && out.ends_with('}'), "{out}");
    }
}
