//! The payment router as its parts (P1-291, docs/plan/research/payment-router-parts.md). The app
//! and the regions must get the same events at the same times as with the router in one box.
//!
//! `fixtures/router-parts/` has the 11 goldens of G3 and G4 from before the change. Each golden of today,
//! without the events of the control path and of the route table, must give the same events: order,
//! time, kind, actor, edge, marker and payload. Do not update these files: when a later task changes
//! a run of G3 or G4 on purpose, it removes the file of that run.
#![forbid(unsafe_code)]
#![allow(
    clippy::expect_used,
    clippy::unwrap_used,
    clippy::indexing_slicing,
    reason = "test code: a failure should stop the test"
)]

use std::path::Path;

use serde_json::Value;

const RUNS: [(&str, &str, &[&str]); 2] = [
    (
        "g3",
        "g3-active-passive-disaster-recovery",
        &[
            "good",
            "long-wait",
            "long-wait-one",
            "long-wait-slow",
            "region-back",
            "slow-fenced",
            "slow-unfenced",
        ],
    ),
    (
        "g4",
        "g4-active-active-regions",
        &["good", "home-down", "home-region", "two-debits"],
    ),
];

fn read(path: &str) -> Value {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join(path);
    let text = std::fs::read_to_string(&path).expect("each fixture and golden is a file");
    serde_json::from_str(&text).unwrap()
}

/// The control path and the route table: what the router in one box did not show.
fn is_inside(event: &Value) -> bool {
    let text = |name: &str| event[name].as_str().unwrap_or_default();
    ["controller", "lease-store"].contains(&text("actor"))
        || text("edge").contains("controller")
        || event["payload"]["table"] == "routes"
}

/// The events that the app and the regions see, with `router` as the name of the forwarder.
fn outside(trace: &Value) -> Vec<Value> {
    let events = trace["events"].as_array().unwrap();
    let kept = events.iter().filter(|e| !is_inside(e)).cloned();
    kept.enumerate()
        .map(|(n, mut event)| {
            event["seq"] = n.into();
            for name in ["actor", "edge"] {
                if let Some(id) = event[name].as_str() {
                    event[name] = id.replace("forwarder", "router").into();
                }
            }
            event
        })
        .collect()
}

#[test]
fn the_app_and_the_regions_see_no_change() {
    for (id, folder, runs) in RUNS {
        for run in runs {
            let before = read(&format!("tests/fixtures/router-parts/{id}/{run}.json"));
            let after = read(&format!("../../lessons/{folder}/golden/{run}.snap.json"));
            assert_eq!(
                outside(&after),
                *before["events"].as_array().unwrap(),
                "{id} {run}"
            );
            // The parts are in the trace: this test did not compare two old files.
            let parts = after["events"].as_array().unwrap();
            assert!(parts.iter().any(is_inside), "{id} {run}");
        }
    }
}

#[test]
fn a_change_of_one_millisecond_is_found() {
    let before = read("tests/fixtures/router-parts/g3/slow-fenced.json");
    let mut after =
        read("../../lessons/g3-active-passive-disaster-recovery/golden/slow-fenced.snap.json");
    let last = after["events"].as_array_mut().unwrap().last_mut().unwrap();
    last["t"] = last["t"].as_u64().unwrap().saturating_add(1).into();
    assert_ne!(outside(&after), *before["events"].as_array().unwrap());
}
